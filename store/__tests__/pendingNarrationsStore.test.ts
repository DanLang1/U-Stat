import type { NarratedEvent } from '@/lib/advancedTracking/narration/narratedEvents';
import { deriveAdvancedGameSummary } from '@/lib/advancedTracking/summary';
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
  const narration: PendingNarration = {
    id,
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
  jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events }));

const getReading = (id: string) =>
  getNarrationReading(usePendingNarrationsStore.getState().readings, id);

const getPossessions = () =>
  useAdvancedTrackingStore.getState().currentGame?.points[0].possessions ?? [];

describe('reading a pending narration', () => {
  let pointId: string;

  beforeEach(() => {
    resetAllStores();
    mockAudioFiles.clear();
    pointId = arrangeAdvancedPickupGame({ startedAt: Date.now() }).points[0].id;
  });

  it('saves the plays, then the play tapped while they were being read', async () => {
    let answer = (_response: Response) => {};
    jest.spyOn(global, 'fetch').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { id } = addNarration(pointId);
    const { readPendingNarration, holdPlay } = usePendingNarrationsStore.getState();

    const read = readPendingNarration(id);
    holdPlay(id, { kind: 'block', defender: participantRef('casey') });
    expect(getPossessions()).toHaveLength(1);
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

  it('keeps the recording and the tapped play when the upload fails, and can read it again', async () => {
    const fetchMock = mockHeardEvents(PASS_THEN_THROWAWAY);
    fetchMock.mockRejectedValueOnce(new Error('Failed to connect'));
    const { id } = addNarration(pointId);
    const { readPendingNarration, holdPlay } = usePendingNarrationsStore.getState();
    holdPlay(id, { kind: 'anonymous-opponent-turnover' });

    await readPendingNarration(id);
    expect(getReading(id)).toEqual({
      phase: 'idle',
      errorMessage: 'No connection. Your recording is saved.',
    });
    expect(getPossessions()).toHaveLength(1);
    expect(mockAudioFiles.size).toBe(1);

    await readPendingNarration(id);
    expect(getPossessions()).toHaveLength(2);
  });

  it('keeps the recording and the tapped play when no plays were heard', async () => {
    mockHeardEvents([]);
    const { id } = addNarration(pointId);
    const { readPendingNarration, holdPlay } = usePendingNarrationsStore.getState();
    holdPlay(id, { kind: 'anonymous-opponent-goal' });

    await readPendingNarration(id);

    const { pendingNarrations } = usePendingNarrationsStore.getState();
    expect(getReading(id)).toEqual({ phase: 'nothing-heard' });
    expect(pendingNarrations[0].heldPlay?.intent).toEqual({ kind: 'anonymous-opponent-goal' });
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

  it('writes nothing when another game was started while it was being read', async () => {
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration('point-of-another-game');
    const gameBefore = useAdvancedTrackingStore.getState().currentGame;

    await usePendingNarrationsStore.getState().readPendingNarration(id);

    expect(useAdvancedTrackingStore.getState().currentGame).toBe(gameBefore);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toHaveLength(1);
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

    clearReadNarrations();
    expect(mockAudioFiles.size).toBe(0);
  });

  it('fills in a point the user said we scored, after the next one has started', async () => {
    mockHeardEvents([
      heard({ thrower: 'Alex', receiver: 'Blair' }),
      heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey' }),
    ]);
    const { id } = addNarration(pointId);
    const { recordStandInGoal, readPendingNarration } = usePendingNarrationsStore.getState();
    const { recordPull, undoLastOperation } = useAdvancedTrackingStore.getState();
    const [{ lines }] = useAdvancedTrackingStore.getState().currentGame!.points;

    recordStandInGoal(id);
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

  it('saves the plays as usual once the user has undone the goal they tapped', async () => {
    mockHeardEvents(PASS_THEN_THROWAWAY);
    const { id } = addNarration(pointId);
    usePendingNarrationsStore.getState().recordStandInGoal(id);
    useAdvancedTrackingStore.getState().undoLastOperation();

    await usePendingNarrationsStore.getState().readPendingNarration(id);

    expect(getPossessions()[0].actions.at(-1)).toMatchObject({ result: 'throwaway' });
  });

  it('keeps one recording waiting while another is read', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('Failed to connect'));
    const { recordStandInGoal, readPendingNarration } = usePendingNarrationsStore.getState();
    addNarration(pointId, 'offline');
    recordStandInGoal('offline');
    await readPendingNarration('offline');

    addNarration(pointId, 'reading');
    jest.spyOn(global, 'fetch').mockReturnValue(new Promise(() => {}));
    void readPendingNarration('reading');

    expect(getReading('offline').phase).toBe('idle');
    expect(getReading('reading').phase).toBe('reading');
  });
});
