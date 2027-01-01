import type {
  NarratedEvent,
  TappedEndingKind,
} from '@/lib/advancedTracking/narration/narratedEvents';
import { deriveAdvancedGameSummary } from '@/lib/advancedTracking/summary';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { NARRATION_READ_TIMEOUT_MS } from '@/lib/constants';
import { reportError } from '@/lib/sentry';
import {
  getNarrationReading,
  type PendingNarration,
  usePendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';
import { useSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { jsonResponse } from '@/test/fetch';
import { ADVANCED_TEST_PARTICIPANTS, participantRef } from '@/test/fixtures/advancedGameBuilder';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';

jest.mock('@/lib/sentry');

const mockAudioFiles = new Set<string>();
jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  createNarrationAudioPart: (fileName: string) => fileName,
  deleteNarrationAudio: (fileName: string) => mockAudioFiles.delete(fileName),
}));

function heard(event: Partial<NarratedEvent>): NarratedEvent {
  return {
    side: 'us',
    result: 'complete',
    thrower: null,
    receiver: null,
    defender: null,
    huck: false,
    confidence: 'high',
    note: null,
    atSeconds: 1,
    ...event,
  };
}

const PASS_THEN_THROWAWAY = [
  heard({ thrower: 'Alex', receiver: 'Blair' }),
  heard({ result: 'throwaway', thrower: 'Blair' }),
];

function addNarration(pointId: string, id = 'narration-1'): PendingNarration {
  const audioFileName = `${id}.wav`;
  const { currentGameId } = useAdvancedTrackingStore.getState();
  if (currentGameId == null) throw new Error('No game to narrate.');
  const narration: PendingNarration = {
    id,
    gameId: currentGameId,
    pointId,
    audioFileName,
    waveform: [1],
    recordingStartedAt: Date.now(),
    activePlayers: ADVANCED_TEST_PARTICIPANTS,
    lineup: {
      startingSide: 'us',
      holder: 'Alex',
      players: ADVANCED_TEST_PARTICIPANTS.map((player) => player.name),
    },
    progress: { seconds: 6, events: [] },
    unreadWords: [],
  };
  mockAudioFiles.add(audioFileName);
  usePendingNarrationsStore.getState().addPendingNarration(narration);
  return narration;
}

const mockHeardEvents = (events: NarratedEvent[]) =>
  jest.spyOn(global, 'fetch').mockImplementation(async () => jsonResponse({ events }));

const getReading = (id: string) =>
  getNarrationReading(usePendingNarrationsStore.getState().readings, id);

const getPossessions = () =>
  useAdvancedTrackingStore.getState().currentGame?.points[0].possessions ?? [];

function startAnotherGame(game: AdvancedTrackedGame): AdvancedTrackedGame {
  const anotherGame = { ...game, id: 'another-game' };
  useAdvancedTrackingStore.setState({ currentGame: anotherGame, currentGameId: anotherGame.id });
  return anotherGame;
}

describe('reading a pending narration', () => {
  let pointId: string;

  beforeEach(() => {
    resetAllStores();
    mockAudioFiles.clear();
    pointId = arrangeAdvancedPickupGame({ startedAt: Date.now() }).points[0].id;
  });

  it('puts the plays ahead of one tapped while they were being read', async () => {
    let answer = (_response: Response) => {};
    jest.spyOn(global, 'fetch').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { id } = addNarration(pointId);
    const { readPendingNarration, recordTappedEnding } = usePendingNarrationsStore.getState();

    const read = readPendingNarration(id);
    recordTappedEnding(id, 'turnover');
    useAdvancedTrackingStore
      .getState()
      .recordCaptureIntent({ kind: 'block', defender: participantRef('casey') });
    answer(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await read;

    const [ourPossession, theirPossession] = getPossessions();
    expect(ourPossession.actions.at(-1)).toMatchObject({ result: 'throwaway' });
    expect(theirPossession.actions.at(-1)).toMatchObject({
      result: 'block',
      defender: participantRef('casey'),
    });
    const { pendingNarrations, readNarrations } = usePendingNarrationsStore.getState();
    expect(pendingNarrations).toEqual([]);
    expect(readNarrations).toMatchObject([{ id, pointId, steps: [{}, {}] }]);
  });

  it('keeps the recording when the upload fails, and can read it again', async () => {
    const fetchMock = mockHeardEvents(PASS_THEN_THROWAWAY);
    fetchMock.mockRejectedValueOnce(new Error('Failed to connect'));
    const { id } = addNarration(pointId);
    const { readPendingNarration } = usePendingNarrationsStore.getState();

    await readPendingNarration(id);
    expect(getReading(id)).toMatchObject({
      phase: 'idle',
      failure: { message: 'No connection. Will upload once connected' },
    });
    expect(mockAudioFiles.size).toBe(1);

    await readPendingNarration(id);
    expect(getPossessions()[0].actions.at(-1)).toMatchObject({ result: 'throwaway' });
  });

  it('keeps the recording when no plays were heard', async () => {
    mockHeardEvents([]);
    const { id } = addNarration(pointId);

    await usePendingNarrationsStore.getState().readPendingNarration(id);

    expect(getReading(id)).toEqual({ phase: 'nothing-heard' });
    expect(mockAudioFiles.size).toBe(1);
  });

  it('stops waiting for a stalled upload and offers the recording again', async () => {
    const abort = new AbortController();
    const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(abort.signal);
    jest.spyOn(global, 'fetch').mockImplementation(
      (_url, request) =>
        new Promise((_resolve, reject) => {
          request?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    );
    const { id } = addNarration(pointId);

    const read = usePendingNarrationsStore.getState().readPendingNarration(id);
    abort.abort();
    await read;

    expect(timeout).toHaveBeenCalledWith(NARRATION_READ_TIMEOUT_MS);
    expect(getReading(id).phase).toBe('idle');
    expect(usePendingNarrationsStore.getState().pendingNarrations).toHaveLength(1);
  });

  it('keeps the recording unread until the game with its plays is on disk', async () => {
    let finishGameSave = () => {};
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration(pointId);
    useSavedAdvancedGamesStore.setState({
      saveLiveSnapshot: ({ game }) =>
        new Promise((resolve) => {
          finishGameSave = () => resolve(deriveAdvancedGameSummary(game));
        }),
    });

    const read = usePendingNarrationsStore.getState().readPendingNarration(id);
    await new Promise((resolve) => setImmediate(resolve));
    expect(getReading(id).phase).toBe('saving');
    expect(usePendingNarrationsStore.getState().pendingNarrations).toHaveLength(1);

    finishGameSave();
    await read;
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
  });

  it('does not offer to read a recording again once its plays are in the live game', async () => {
    const saveError = new Error('The disk is full');
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration(pointId);
    useSavedAdvancedGamesStore.setState({
      saveLiveSnapshot: async () => {
        throw saveError;
      },
    });

    await usePendingNarrationsStore.getState().readPendingNarration(id);

    expect(reportError).toHaveBeenCalledWith('narration-save', saveError);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
  });

  it('is deleted, with nothing written, when its game was thrown away for another one', async () => {
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration(pointId);
    const { currentGame, resetCurrentGame } = useAdvancedTrackingStore.getState();
    resetCurrentGame();
    const anotherGame = startAnotherGame(currentGame!);

    await usePendingNarrationsStore.getState().readPendingNarration(id);

    expect(useAdvancedTrackingStore.getState().currentGame).toEqual(anotherGame);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
    expect(mockAudioFiles.size).toBe(0);
  });

  it('puts its plays in once when it is asked for twice', async () => {
    mockHeardEvents([heard({ thrower: 'Alex', receiver: 'Blair' })]);
    const { id } = addNarration(pointId);
    const { readPendingNarration } = usePendingNarrationsStore.getState();

    await Promise.all([readPendingNarration(id), readPendingNarration(id)]);

    const [{ actions }] = getPossessions();
    expect(actions.map(({ kind }) => kind)).toEqual(['pull', 'disc_pickup', 'throw']);
  });

  it('writes nothing when the user deletes it while it is being read', async () => {
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration(pointId);
    const possessionsBefore = getPossessions();
    const { readPendingNarration, deletePendingNarration } = usePendingNarrationsStore.getState();

    const read = readPendingNarration(id);
    deletePendingNarration(id);
    await read;

    expect(getPossessions()).toEqual(possessionsBefore);
    expect(usePendingNarrationsStore.getState().readNarrations).toEqual([]);
  });

  it('has nothing left to check once a later recording names the unknown player', async () => {
    const { readPendingNarration } = usePendingNarrationsStore.getState();
    mockHeardEvents([
      heard({ thrower: 'Alex', confidence: 'low', note: 'Zed is not on the field' }),
    ]);
    addNarration(pointId, 'misnamed');
    await readPendingNarration('misnamed');
    mockHeardEvents([heard({ thrower: 'Blair', receiver: 'Casey' })]);
    addNarration(pointId, 'corrected');

    await readPendingNarration('corrected');

    const { readNarrations } = usePendingNarrationsStore.getState();
    expect(readNarrations.map(({ id }) => id)).toEqual(['corrected']);
    expect([...mockAudioFiles]).toEqual(['corrected.wav']);
  });

  it('leaves only the plays the user did not fix to check', async () => {
    mockHeardEvents([
      heard({ thrower: 'Alex', receiver: 'Blair', confidence: 'low', note: 'Could be Casey' }),
      heard({ result: 'throwaway', thrower: 'Blair' }),
      heard({ side: 'opponent', result: 'throwaway', confidence: 'low', note: 'Hard to hear' }),
    ]);
    const { id } = addNarration(pointId);
    await usePendingNarrationsStore.getState().readPendingNarration(id);

    const fixedActionIds = getPossessions()[0].actions.map((action) => action.id);
    usePendingNarrationsStore.getState().markPlaysChecked(fixedActionIds);

    const [{ steps }] = usePendingNarrationsStore.getState().readNarrations;
    expect(steps.map(({ note }) => note)).toEqual([null, null, 'Hard to hear']);
  });

  it('keeps earlier recordings that still need a check, and drops ones that were clear', async () => {
    const { readPendingNarration, clearReadNarrations } = usePendingNarrationsStore.getState();
    const readEvents = async (id: string, events: NarratedEvent[]) => {
      mockHeardEvents(events);
      addNarration(pointId, id);
      await readPendingNarration(id);
    };

    await readEvents('unclear', [
      heard({ thrower: 'Alex', receiver: 'Blair', confidence: 'low', note: 'Could be Casey' }),
    ]);
    await readEvents('clear', [heard({ thrower: 'Blair', receiver: 'Casey' })]);
    await readEvents('latest', [heard({ thrower: 'Casey', receiver: 'Alex' })]);

    const { readNarrations } = usePendingNarrationsStore.getState();
    expect(readNarrations.map(({ id }) => id)).toEqual(['unclear', 'latest']);
    expect([...mockAudioFiles]).toEqual(['unclear.wav', 'latest.wav']);

    clearReadNarrations('another-game');
    expect(mockAudioFiles.size).toBe(2);
    clearReadNarrations(useAdvancedTrackingStore.getState().currentGameId!);
    expect(mockAudioFiles.size).toBe(0);
  });

  it('deletes every recording of a deleted game and keeps those of other games', async () => {
    const { readPendingNarration } = usePendingNarrationsStore.getState();
    const { currentGame } = useAdvancedTrackingStore.getState();
    mockHeardEvents([heard({ thrower: 'Alex', receiver: 'Blair' })]);
    addNarration(pointId, 'read');
    await readPendingNarration('read');
    addNarration(pointId, 'waiting');
    startAnotherGame(currentGame!);
    addNarration(pointId, 'other-game');

    await useSavedAdvancedGamesStore.getState().deleteGame(currentGame!.id);

    const { pendingNarrations, readNarrations } = usePendingNarrationsStore.getState();
    expect(pendingNarrations.map(({ id }) => id)).toEqual(['other-game']);
    expect(readNarrations).toEqual([]);
    expect([...mockAudioFiles]).toEqual(['other-game.wav']);
  });

  it('fills in a point the user said we scored, after the next one has started', async () => {
    mockHeardEvents([
      heard({ thrower: 'Alex', receiver: 'Blair' }),
      heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey' }),
    ]);
    const { id } = addNarration(pointId);
    const { recordTappedEnding, readPendingNarration } = usePendingNarrationsStore.getState();
    const { recordPull, undoLastOperation } = useAdvancedTrackingStore.getState();
    const [{ lines }] = useAdvancedTrackingStore.getState().currentGame!.points;

    recordTappedEnding(id, 'goal');
    recordPull({ lines, puller: participantRef('alex'), result: 'inbound' });
    await readPendingNarration(id);

    const getLastResults = () =>
      getPossessions()[0].actions.flatMap((action) =>
        action.kind === 'throw' ? [action.result] : [],
      );
    expect(getLastResults()).toEqual(['complete', 'goal']);
    expect(useAdvancedTrackingStore.getState().currentGame?.points).toHaveLength(2);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);

    undoLastOperation();
    undoLastOperation();
    expect(getLastResults()).toEqual(['complete']);
  });

  it.each([
    ['first', 'second', 'third'],
    ['first', 'third', 'second'],
    ['second', 'first', 'third'],
    ['second', 'third', 'first'],
    ['third', 'first', 'second'],
    ['third', 'second', 'first'],
  ] as const)('puts the parts of a possession in order when read %s, %s, %s', async (...order) => {
    const { recordTappedEnding, readPendingNarration } = usePendingNarrationsStore.getState();
    const partEvents = {
      first: heard({ thrower: 'Alex', receiver: 'Blair' }),
      second: heard({ thrower: 'Blair', receiver: 'Casey' }),
      third: heard({ result: 'goal', thrower: 'Casey', receiver: 'Alex' }),
    };
    addNarration(pointId, 'first');
    recordTappedEnding('first', 'possession');
    addNarration(pointId, 'second');
    recordTappedEnding('second', 'possession');
    addNarration(pointId, 'third');
    recordTappedEnding('third', 'goal');

    for (const part of order) {
      mockHeardEvents([partEvents[part]]);
      await readPendingNarration(part);
    }

    const [alex, blair, casey] = ['alex', 'blair', 'casey'].map(participantRef);
    expect(getPossessions()).toHaveLength(1);
    expect(getPossessions()[0].actions.filter(({ kind }) => kind === 'throw')).toMatchObject([
      { result: 'complete', thrower: alex, toPlayer: blair },
      { result: 'complete', thrower: blair, toPlayer: casey },
      { result: 'goal', thrower: casey, toPlayer: alex },
    ]);
  });

  it('can still undo a goal that the plays before it moved to another possession', async () => {
    addNarration(pointId, 'first-part');
    const { recordTappedEnding, readPendingNarration } = usePendingNarrationsStore.getState();
    recordTappedEnding('first-part', 'possession');
    addNarration(pointId, 'second-part');
    recordTappedEnding('second-part', 'goal');

    mockHeardEvents([
      ...PASS_THEN_THROWAWAY,
      heard({ side: 'opponent', result: 'throwaway' }),
      heard({ result: 'pickup', thrower: 'Casey' }),
    ]);
    await readPendingNarration('first-part');
    expect(getPossessions()).toHaveLength(3);
    expect(getPossessions()[2].actions.at(-1)).toMatchObject({
      result: 'goal',
      thrower: participantRef('casey'),
    });

    expect(useAdvancedTrackingStore.getState().undoLastOperation()).toBe(true);
    expect(getPossessions()[2].actions).toHaveLength(1);
  });

  it('saves the plays as usual once the user has undone the goal they tapped', async () => {
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration(pointId);
    usePendingNarrationsStore.getState().recordTappedEnding(id, 'goal');
    useAdvancedTrackingStore.getState().undoLastOperation();

    await usePendingNarrationsStore.getState().readPendingNarration(id);

    expect(getPossessions()[0].actions.at(-1)).toMatchObject({ result: 'throwaway' });
  });

  it('keeps one recording waiting while another is read', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('Failed to connect'));
    const { recordTappedEnding, readPendingNarration } = usePendingNarrationsStore.getState();
    addNarration(pointId, 'offline');
    recordTappedEnding('offline', 'goal');
    await readPendingNarration('offline');

    addNarration(pointId, 'reading');
    jest.spyOn(global, 'fetch').mockReturnValue(new Promise(() => {}));
    void readPendingNarration('reading');

    expect(getReading('offline').phase).toBe('idle');
    expect(getReading('reading').phase).toBe('reading');
  });
});

describe('reading a recording after its game is finished', () => {
  const PASS_THEN_GOAL = [
    heard({ thrower: 'Alex', receiver: 'Blair' }),
    heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey' }),
  ];
  let game: AdvancedTrackedGame;

  beforeEach(async () => {
    resetAllStores();
    game = arrangeAdvancedPickupGame({ startedAt: Date.now() });
    useAdvancedTrackingStore.setState((state) => {
      state.currentGame!.settings.format!.gameTo = 1;
    });
    addNarration(game.points[0].id, 'winning-point');
    usePendingNarrationsStore.getState().recordTappedEnding('winning-point', 'goal');
    await useAdvancedTrackingStore.getState().finalizeGame();
  });

  const readWinningPoint = () =>
    usePendingNarrationsStore.getState().readPendingNarration('winning-point');
  const loadSavedGame = () => useSavedAdvancedGamesStore.getState().loadGame(game.id);
  const getThrows = (savedGame: AdvancedTrackedGame | null) =>
    savedGame?.points[0].possessions
      .flatMap(({ actions }) => actions)
      .filter((action) => action.kind === 'throw');

  it('fills in the saved game and leaves the one started since alone', async () => {
    mockHeardEvents(PASS_THEN_GOAL);
    const anotherGame = startAnotherGame(game);

    await readWinningPoint();

    const savedGame = await loadSavedGame();
    expect(savedGame?.status).toBe('final');
    expect(getThrows(savedGame)).toMatchObject([
      { result: 'complete', toPlayer: participantRef('blair') },
      { result: 'goal', thrower: participantRef('blair'), toPlayer: participantRef('casey') },
    ]);
    expect(useAdvancedTrackingStore.getState().currentGame).toEqual(anotherGame);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
  });

  it('keeps the recording when the game cannot be saved, and can read it again', async () => {
    mockHeardEvents(PASS_THEN_GOAL);
    const { saveGame } = useSavedAdvancedGamesStore.getState();
    useSavedAdvancedGamesStore.setState({
      saveGame: async () => {
        throw new Error('The disk is full');
      },
    });

    await readWinningPoint();
    expect(getReading('winning-point')).toMatchObject({
      phase: 'idle',
      failure: { message: "Couldn't save the plays. Your recording is saved." },
    });
    expect(getThrows(await loadSavedGame())).toHaveLength(1);

    useSavedAdvancedGamesStore.setState({ saveGame });
    mockHeardEvents(PASS_THEN_GOAL);
    await readWinningPoint();
    expect(getThrows(await loadSavedGame())).toHaveLength(2);
  });
});

describe('settling a tap that disagrees with the recording', () => {
  let pointId: string;
  const PASS_THEN_GOAL = [
    heard({ thrower: 'Alex', receiver: 'Blair' }),
    heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey' }),
  ];

  beforeEach(() => {
    resetAllStores();
    pointId = arrangeAdvancedPickupGame({ startedAt: Date.now() }).points[0].id;
  });

  async function readAfterTap(tapped: TappedEndingKind, events: NarratedEvent[]) {
    mockHeardEvents(events);
    const { id } = addNarration(pointId);
    const { recordTappedEnding, readPendingNarration } = usePendingNarrationsStore.getState();
    recordTappedEnding(id, tapped);
    await readPendingNarration(id);
    return id;
  }
  const getResults = () =>
    getPossessions().map(({ actions }) =>
      actions.flatMap((action) => (action.kind === 'throw' ? [action.result] : [])),
    );
  const getReadNarration = () => usePendingNarrationsStore.getState().readNarrations[0];

  it('puts in the goal that was heard instead of the turnover', async () => {
    const id = await readAfterTap('turnover', PASS_THEN_GOAL);
    expect(getResults()).toEqual([['complete', 'throwaway']]);

    await usePendingNarrationsStore.getState().settleDisagreement(id, true);

    expect(getResults()).toEqual([['complete', 'goal']]);
    const { steps, disagreement } = getReadNarration();
    expect(steps.map(({ label, note }) => [label, note])).toEqual([
      ['Alex → Blair', null],
      ['Goal: Blair → Casey', null],
    ]);
    expect(disagreement).toBeNull();
  });

  it('keeps the turnover and forgets the goal that was heard', async () => {
    const id = await readAfterTap('turnover', PASS_THEN_GOAL);

    await usePendingNarrationsStore.getState().settleDisagreement(id, false);

    expect(getResults()).toEqual([['complete', 'throwaway']]);
    const { steps, disagreement } = getReadNarration();
    expect(steps.map(({ label }) => label)).toEqual(['Alex → Blair', 'Blair throwaway']);
    expect(disagreement).toBeNull();
  });

  it('puts in the turnover and the opponent goal that were heard instead of our goal', async () => {
    const id = await readAfterTap('goal', [
      ...PASS_THEN_THROWAWAY,
      heard({ side: 'opponent', result: 'goal' }),
    ]);
    expect(getResults()).toEqual([['complete', 'throwaway'], ['throwaway'], ['goal']]);

    await usePendingNarrationsStore.getState().settleDisagreement(id, false);

    expect(getResults()).toEqual([['complete', 'throwaway'], ['goal']]);
    expect(getReadNarration().steps.at(-1)).toMatchObject({ label: 'Opponent goal', note: null });
  });
});
