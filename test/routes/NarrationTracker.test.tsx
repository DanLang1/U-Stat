import { act, screen, userEvent, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import TrackerScreen from '@/app/(main)/advanced-tracking/tracker';
import type { NarratedEvent } from '@/lib/advancedTracking/narration/narratedEvents';
import { usePendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import { useSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useGameSessionStore } from '@/store/gameSessionStore';
import { jsonResponse, requestUrl } from '@/test/fetch';
import { participantRef } from '@/test/fixtures/advancedGameBuilder';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';
import { audioPlayer, hear } from '@/test/mocks/expoAudio';
import { resetMockRouter, router } from '@/test/mocks/expoRouter';
import { renderScreen } from '@/test/render';
import { setWindow } from '@/test/window';

jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  NARRATION_SAMPLE_RATE: 16000,
  createNarrationAudio: () => ({ append: () => {}, finish: () => {} }),
  createNarrationAudioPart: (name: string) => name,
  getNarrationAudioFile: (name: string) => name,
  deleteNarrationAudio: () => {},
}));

const user = userEvent.setup();

function heardEvent(event: Partial<NarratedEvent>): NarratedEvent {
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
  heardEvent({ thrower: 'Alex', receiver: 'Blair' }),
  heardEvent({
    result: 'throwaway',
    thrower: 'Blair',
    confidence: 'low',
    note: 'Could be Casey',
    atSeconds: 5,
  }),
];

const getPossessions = () =>
  useAdvancedTrackingStore.getState().currentGame?.points[0].possessions ?? [];
const getRecordedActions = () => getPossessions()[0].actions;

const mockHeard = (events: NarratedEvent[]) =>
  jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events }));

/** Leaves the recording being read until the returned function answers with its plays. */
function holdServerAnswer() {
  let answer = (_response: Response) => {};
  jest.spyOn(global, 'fetch').mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  return (events: NarratedEvent[]) => act(async () => answer(jsonResponse({ events })));
}

/** Leaves the recording being read until the returned function loses the connection. */
function holdServerFailure() {
  let fail = (_error: Error) => {};
  jest.spyOn(global, 'fetch').mockReturnValue(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  return () => act(async () => fail(new Error('Failed to connect')));
}

/** Hears the words of one pass, then the pass, in whatever is said while recording. */
function answerWithPassWhileRecording() {
  const [pass] = PASS_THEN_THROWAWAY;
  const words = [
    { atSeconds: 1.1, text: 'Alex' },
    { atSeconds: 1.3, text: 'to' },
    { atSeconds: 1.4, text: 'Blair.' },
  ];
  return jest
    .spyOn(global, 'fetch')
    .mockImplementation(async (input) =>
      jsonResponse(requestUrl(input).endsWith('/words') ? { words } : { events: [pass] }),
    );
}

const { now: getRealTime } = Date;

/** A recording stopped right away counts as an accidental tap. */
function letTimePass() {
  const offsetMs = Date.now() - getRealTime() + 5000;
  jest.spyOn(Date, 'now').mockImplementation(() => getRealTime() + offsetMs);
}

async function recordAndStop() {
  await user.press(screen.getByRole('button', { name: 'Record' }));
  const stopButton = await screen.findByRole('button', { name: 'Stop' });
  letTimePass();
  await user.press(stopButton);
}

const uploadOldestByItself = () =>
  act(async () => {
    const { pendingNarrations, readPendingNarration } = usePendingNarrationsStore.getState();
    await readPendingNarration(pendingNarrations[0].id);
  });

async function recordPossession() {
  await renderScreen(<TrackerScreen />);
  await recordAndStop();
}

const openDefense = async () => user.press(await screen.findByRole('button', { name: 'Defense' }));

/** As on Android, a press goes to the handler added last. */
function arrangeAndroidBackButton() {
  const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
  });
  return () =>
    act(async () => {
      handlers.at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 });
    });
}

async function throwItAway() {
  await act(async () => {
    useAdvancedTrackingStore.getState().recordCaptureIntent({ kind: 'throwaway' });
  });
}

describe('narrating a game', () => {
  beforeEach(() => {
    resetAllStores();
    resetMockRouter();
    arrangeAdvancedPickupGame({ startedAt: Date.now() });
    useGameSessionStore.getState().setCaptureMethod('narrate');
  });

  it('shows our line while we have the disc and the tap controls while they have it', async () => {
    await renderScreen(<TrackerScreen />);
    expect(screen.getByText('Alex has the disc')).toBeVisible();
    expect(screen.getByText('Blair')).toBeVisible();

    await throwItAway();
    expect(screen.queryByTestId('narration-possession')).not.toBeOnTheScreen();

    await user.press(screen.getByTestId('defense-opp-turn'));
    expect(screen.getByText('We have the disc')).toBeVisible();
  });

  it('saves the plays it heard by itself and hands over to tapping when we lose the disc', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    const actionsBefore = getRecordedActions();

    await recordPossession();

    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
    expect(screen.getByTestId('defense-opp-turn')).toBeVisible();
    expect(getRecordedActions()).toHaveLength(actionsBefore.length + 2);

    await user.press(screen.getByRole('button', { name: '1 to check' }));
    expect(screen.getAllByTestId('narration-possession-row')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Blair' })).toBeVisible();
    expect(screen.getByText('Blair throwaway: Could be Casey')).toBeVisible();
    await user.press(screen.getByRole('button', { name: 'Play the part to check' }));
    expect(audioPlayer.seekTo).toHaveBeenLastCalledWith(4.4);
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('narration-status')).not.toBeOnTheScreen();
  });

  it('shows the words, then the plays, while the user is still talking', async () => {
    const fetchMock = answerWithPassWhileRecording();
    const actionsBefore = getRecordedActions();
    await renderScreen(<TrackerScreen />);
    await user.press(screen.getByRole('button', { name: 'Record' }));
    const stopButton = await screen.findByRole('button', { name: 'Stop' });

    await act(async () => {
      hear('silence', 1);
      hear('speech', 1);
    });
    expect(await screen.findByText('Alex to Blair.')).toBeVisible();

    await act(async () => {
      hear('speech', 3);
      hear('silence', 1);
    });
    expect(await screen.findByText('Alex → Blair')).toBeVisible();
    expect(screen.queryByTestId('narration-heard-words')).not.toBeOnTheScreen();
    expect(getRecordedActions()).toBe(actionsBefore);

    fetchMock.mockRestore();
    const answerRecording = holdServerAnswer();
    letTimePass();
    await user.press(stopButton);
    expect(await screen.findByText('Recording saved')).toBeVisible();
    expect(screen.getByText('Alex → Blair')).toBeVisible();

    await answerRecording(PASS_THEN_THROWAWAY);
    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
    expect(getRecordedActions()).toHaveLength(actionsBefore.length + 2);
  });

  it('shows only the newest words once the phone is turned sideways', async () => {
    answerWithPassWhileRecording();
    await renderScreen(<TrackerScreen />);
    await user.press(screen.getByRole('button', { name: 'Record' }));
    const stopButton = await screen.findByRole('button', { name: 'Stop' });
    await setWindow('landscape');

    await act(async () => {
      hear('silence', 1);
      hear('speech', 4);
      hear('silence', 1);
    });
    expect(await screen.findByText('Alex → Blair')).toBeVisible();

    await act(async () => hear('speech', 1));
    await act(async () => hear('speech', 2));
    expect(await screen.findByText('Alex to Blair.')).toBeVisible();
    expect(screen.queryByText('Alex → Blair')).not.toBeOnTheScreen();
    await user.press(stopButton);
  });

  it('plays the recording from the start, or from a name or result', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [
          heardEvent({ thrower: 'Alex', receiver: 'Blair', atSeconds: 2 }),
          heardEvent({ result: 'throwaway', thrower: 'Blair', atSeconds: 7 }),
        ],
      }),
    );
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: 'Plays saved' }));

    await user.press(screen.getByRole('button', { name: 'Play recording' }));
    expect(audioPlayer.seekTo).toHaveBeenLastCalledWith(0);
    await user.press(screen.getByRole('button', { name: 'Pause' }));

    await user.press(screen.getByRole('button', { name: 'Blair' }));
    expect(audioPlayer.seekTo).toHaveBeenLastCalledWith(1.4);
    await user.press(screen.getByRole('button', { name: 'Throwaway' }));
    expect(audioPlayer.seekTo).toHaveBeenLastCalledWith(6.4);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();
  });

  it('fixes a player from the list, which leaves nothing to check there', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: '1 to check' }));

    await user.press(screen.getByRole('button', { name: 'Edit players' }));
    const editor = within(screen.getByTestId('advanced-touch-editor'));
    await user.press(editor.getByText('Blair'));
    await user.press(editor.getByText('Casey'));
    await user.press(screen.getByTestId('advanced-touch-save'));

    expect(await screen.findByRole('button', { name: 'Casey' })).toBeVisible();
    expect(screen.queryByTestId('advanced-touch-editor')).not.toBeOnTheScreen();
    expect(screen.queryByText(/Could be Casey/)).not.toBeOnTheScreen();
    expect(screen.getAllByText('Plays saved')).not.toHaveLength(0);
  });

  it('lets the user say who caught a pass to someone who is not on the field', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [
          heardEvent({ receiver: 'Blair' }),
          heardEvent({ thrower: 'Blair', confidence: 'low', note: 'Zed is not on the field' }),
        ],
      }),
    );
    await recordPossession();
    expect(await screen.findByText('We have the disc')).toBeVisible();
    await user.press(screen.getByRole('button', { name: '1 to check' }));
    expect(screen.getByText('Blair → Unknown: Zed is not on the field')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Edit players' }));
    const editor = within(screen.getByTestId('advanced-touch-editor'));
    expect(editor.getAllByRole('button', { name: /^Add a missed pass after/ })).toHaveLength(2);
    await user.press(editor.getByText('Unknown'));
    await user.press(editor.getByText('Casey'));
    await user.press(screen.getByTestId('advanced-touch-save'));

    expect(await screen.findByRole('button', { name: 'Casey' })).toBeVisible();
    expect(screen.queryByText(/not on the field/)).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Casey has the disc')).toBeVisible();
  });

  it('keeps a play to check when its fix cannot be saved', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: '1 to check' }));
    useSavedAdvancedGamesStore.setState({
      saveLiveSnapshot: async () => {
        throw new Error('The disk is full');
      },
    });

    await user.press(screen.getByRole('button', { name: 'Edit players' }));
    const editor = within(screen.getByTestId('advanced-touch-editor'));
    await user.press(editor.getByText('Blair'));
    await user.press(editor.getByText('Casey'));
    await user.press(screen.getByTestId('advanced-touch-save'));

    expect(await editor.findByText('Could not save the change. Try again.')).toBeVisible();
    expect(screen.getByText(/Could be Casey/)).toBeOnTheScreen();
  });

  it('keeps working after a fix takes a recording off the list', async () => {
    const pause = jest.spyOn(audioPlayer, 'pause');
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [heardEvent({ receiver: 'Blair', confidence: 'low', note: 'Could be Casey' })],
      }),
    );
    await recordPossession();
    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
    fetchMock.mockResolvedValue(
      jsonResponse({ events: [heardEvent({ result: 'throwaway', thrower: 'Blair' })] }),
    );
    await recordAndStop();
    await user.press(await screen.findByRole('button', { name: '1 to check' }));
    const sheet = within(screen.getByTestId('narration-heard'));
    expect(sheet.getAllByRole('button', { name: 'Play recording' })).toHaveLength(2);
    expect(sheet.queryByText('Point 1')).not.toBeOnTheScreen();

    await user.press(screen.getAllByRole('button', { name: 'Blair' })[0]);
    await user.press(screen.getAllByRole('button', { name: 'Edit players' })[0]);
    await user.press(within(screen.getByTestId('advanced-touch-editor')).getByText('Blair'));
    await user.press(screen.getByTestId('remove-catch'));
    expect(await screen.findByRole('button', { name: 'Alex' })).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Play recording' })).toHaveLength(1);

    pause.mockClear();
    await user.press(screen.getByRole('button', { name: 'Edit players' }));
    expect(screen.getByTestId('advanced-touch-editor')).toBeVisible();
    expect(pause).not.toHaveBeenCalled();
  });

  it('says which point each recording is from once there are several', async () => {
    const unclear = { confidence: 'low', note: 'Hard to hear' } as const;
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        jsonResponse({ events: [heardEvent({ result: 'goal', receiver: 'Blair', ...unclear })] }),
      );
    await recordPossession();
    expect(await screen.findByTestId('between-point-start-next')).toBeVisible();
    await act(async () => {
      const { currentGame, recordPull, recordCaptureIntent } = useAdvancedTrackingStore.getState();
      const { lines } = currentGame!.points[0];
      recordPull({ lines, puller: participantRef('alex'), result: 'inbound' });
      recordCaptureIntent({ kind: 'anonymous-opponent-turnover' });
    });
    fetchMock.mockResolvedValue(
      jsonResponse({ events: [heardEvent({ thrower: 'Alex', receiver: 'Casey', ...unclear })] }),
    );
    await recordAndStop();

    await user.press(await screen.findByRole('button', { name: /to check$/ }));

    const sheet = within(screen.getByTestId('narration-heard'));
    expect(sheet.getByText('Point 1')).toBeVisible();
    expect(sheet.getByText('Point 2')).toBeVisible();
  });

  it('changes how a possession ended from the list', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: '1 to check' }));

    await user.press(screen.getByRole('button', { name: 'Edit Throwaway' }));
    await user.press(screen.getByTestId('advanced-turnover-field-result'));
    await user.press(screen.getByTestId('advanced-turnover-result-stall'));
    await user.press(screen.getByTestId('advanced-turnover-save'));

    expect(await screen.findByRole('button', { name: 'Stall' })).toBeVisible();
    expect(screen.queryByText(/Could be Casey/)).not.toBeOnTheScreen();
  });

  it('leaves an unknown player to check when only the turnover is fixed', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [
          heardEvent({ thrower: 'Alex', confidence: 'low', note: 'Zed is not on the field' }),
          heardEvent({ result: 'throwaway', confidence: 'low', note: 'Could also be a drop' }),
        ],
      }),
    );
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: '2 to check' }));

    await user.press(screen.getByRole('button', { name: 'Edit Throwaway' }));
    await user.press(screen.getByTestId('advanced-turnover-field-result'));
    await user.press(screen.getByTestId('advanced-turnover-result-stall'));
    await user.press(screen.getByTestId('advanced-turnover-save'));

    expect(await screen.findByRole('button', { name: 'Stall' })).toBeVisible();
    expect(screen.getByText('Alex → Unknown: Zed is not on the field')).toBeVisible();
    expect(screen.queryByText(/Could also be a drop/)).not.toBeOnTheScreen();
  });

  it('remembers who a throwaway was meant for when it becomes a 50/50', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [heardEvent({ result: 'throwaway', thrower: 'Alex', receiver: 'Dana' })],
      }),
    );
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: 'Plays saved' }));

    await user.press(screen.getByRole('button', { name: 'Edit Throwaway' }));
    await user.press(screen.getByTestId('advanced-turnover-field-result'));
    await user.press(screen.getByTestId('advanced-turnover-result-fifty-fifty'));
    await user.press(screen.getByTestId('advanced-turnover-save'));

    expect(await screen.findByRole('button', { name: '50/50' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Dana' })).toBeVisible();
  });

  it('lets the user listen or start over when no plays were heard', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: [] }));
    await recordPossession();
    expect(await screen.findByText('No plays were heard')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Listen' }));
    expect(audioPlayer.seekTo).toHaveBeenLastCalledWith(0);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
  });

  it('can read a recording again when no plays were heard', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ events: [] }))
      .mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await recordPossession();

    await user.press(await screen.findByRole('button', { name: 'Read again' }));

    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
  });

  it('drops a play from the list once it is undone', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await recordPossession();
    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();

    await act(async () => {
      useAdvancedTrackingStore.getState().undoLastOperation();
    });

    await user.press(screen.getByRole('button', { name: 'Plays saved' }));
    expect(screen.getByRole('button', { name: 'Blair' })).toBeVisible();
    expect(screen.queryByText('Throwaway')).not.toBeOnTheScreen();
  });

  it('never shows defense for a recording that ends in our goal', async () => {
    const answerRecording = holdServerAnswer();

    await recordPossession();
    expect(await screen.findByText('Recording saved')).toBeVisible();
    expect(screen.getByText('Saving plays from point 1')).toBeVisible();
    expect(screen.queryByTestId('defense-opp-turn')).not.toBeOnTheScreen();

    await answerRecording([heardEvent({ result: 'goal', thrower: 'Alex', receiver: 'Blair' })]);

    expect(await screen.findByTestId('between-point-start-next')).toBeVisible();
    expect(screen.getByText('Plays saved')).toBeVisible();
  });

  it('lets the user go on to the next line once they say we scored', async () => {
    const answerRecording = holdServerAnswer();

    await recordPossession();
    await user.press(await screen.findByRole('button', { name: 'We scored' }));
    expect(screen.getByTestId('between-point-start-next')).toBeVisible();
    expect(screen.getByText('Saving plays from point 1')).toBeVisible();

    await answerRecording([heardEvent({ result: 'goal', thrower: 'Alex', receiver: 'Blair' })]);

    expect(await screen.findByText('Plays saved')).toBeVisible();
    expect(getRecordedActions().at(-1)).toMatchObject({ toPlayer: participantRef('blair') });
  });

  it('asks whether we scored when the recording says something else than the tap', async () => {
    const answerRecording = holdServerAnswer();
    await recordPossession();
    await openDefense();
    await answerRecording([heardEvent({ result: 'goal', thrower: 'Alex', receiver: 'Blair' })]);

    await user.press(await screen.findByRole('button', { name: 'Did we score?' }));
    expect(
      screen.getByText('You tapped "Defense", but the recording says "Goal: Alex → Blair".'),
    ).toBeVisible();
    await user.press(screen.getByText('We scored'));

    expect(await screen.findByTestId('between-point-start-next')).toBeVisible();
    expect(screen.getByText('Plays saved')).toBeVisible();
    expect(getRecordedActions().at(-1)).toMatchObject({ toPlayer: participantRef('blair') });
  });

  it('has one thing to check when we scored after a turnover that was heard', async () => {
    const answerRecording = holdServerAnswer();
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: 'We scored' }));
    await answerRecording([heardEvent({ result: 'drop', thrower: 'Alex', receiver: 'Blair' })]);

    await user.press(await screen.findByRole('button', { name: 'Did we score?' }));
    await user.press(screen.getByText('We scored'));
    await user.press(await screen.findByRole('button', { name: '1 to check' }));

    expect(screen.getByText('Opponent turnover')).toBeVisible();
    expect(
      screen.getByText('You said "Blair drops it", then tapped "We scored". Who scored?'),
    ).toBeVisible();
  });

  it('stops asking whether we scored once the user goes on', async () => {
    const answerRecording = holdServerAnswer();
    await recordPossession();
    await openDefense();
    await answerRecording([heardEvent({ result: 'goal', thrower: 'Alex', receiver: 'Blair' })]);
    expect(await screen.findByRole('button', { name: 'Did we score?' })).toBeVisible();

    await user.press(screen.getByTestId('defense-opp-goal'));

    expect(screen.getByTestId('between-point-start-next')).toBeVisible();
    expect(screen.getByRole('button', { name: '2 to check' })).toBeVisible();
  });

  it('lets the user finish a point offline and read it later', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Failed to connect'));
    await recordPossession();
    expect(await screen.findByText('No connection. Will upload once connected')).toBeVisible();
    await user.press(screen.getByRole('button', { name: 'We scored' }));
    expect(screen.getByTestId('between-point-start-next')).toBeVisible();

    jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [heardEvent({ result: 'goal', thrower: 'Alex', receiver: 'Blair' })],
      }),
    );
    expect(screen.getByRole('button', { name: "Point 1's plays aren't saved yet" })).toBeVisible();
    await uploadOldestByItself();

    expect(await screen.findByText('Plays saved')).toBeVisible();
  });

  it('fills in a possession recorded in two parts while offline', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Failed to connect'));
    await recordPossession();
    await user.press(await screen.findByRole('button', { name: 'We still have it' }));
    expect(screen.getByText('We have the disc')).toBeVisible();

    await recordAndStop();
    await user.press(await screen.findByRole('button', { name: 'We scored' }));

    mockHeard([heardEvent({ thrower: 'Alex', receiver: 'Blair' })]);
    await uploadOldestByItself();
    mockHeard([heardEvent({ result: 'goal', thrower: 'Blair', receiver: 'Casey' })]);
    await uploadOldestByItself();

    expect(await screen.findByText('Plays saved')).toBeVisible();
    expect(getRecordedActions().filter(({ kind }) => kind === 'throw')).toMatchObject([
      { result: 'complete', toPlayer: participantRef('blair') },
      { result: 'goal', thrower: participantRef('blair'), toPlayer: participantRef('casey') },
    ]);
  });

  it('lets the user track defense and set the next line while the recording is read', async () => {
    const answerRecording = holdServerAnswer();

    await recordPossession();
    await openDefense();
    expect(screen.getByText('Saving plays from point 1')).toBeVisible();
    await user.press(screen.getByTestId('defense-opp-goal'));
    expect(screen.getByTestId('between-point-start-next')).toBeVisible();

    await answerRecording(PASS_THEN_THROWAWAY);

    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
    expect(screen.getByTestId('between-point-start-next')).toBeVisible();
    expect(getRecordedActions().at(-1)).toMatchObject({ thrower: participantRef('blair') });
  });

  it('records the next possession while the last one is still unread', async () => {
    const failed = holdServerFailure();
    await recordPossession();
    await openDefense();
    await failed();
    await user.press(screen.getByTestId('defense-opp-turn'));
    expect(screen.getByRole('button', { name: "Point 1's plays aren't saved yet" })).toBeVisible();

    jest.spyOn(global, 'fetch').mockResolvedValue(
      jsonResponse({
        events: [
          heardEvent({ result: 'pickup', thrower: 'Casey' }),
          heardEvent({ result: 'goal', thrower: 'Casey', receiver: 'Alex' }),
        ],
      }),
    );
    await recordAndStop();
    expect(await screen.findByTestId('between-point-start-next')).toBeVisible();

    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    await uploadOldestByItself();

    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
    const endings = getPossessions().map(({ actions }) => actions.at(-1));
    expect(endings).toMatchObject([
      { result: 'throwaway', thrower: participantRef('blair') },
      { result: 'throwaway' },
      { result: 'goal', toPlayer: participantRef('alex') },
    ]);
  });

  it('goes back to waiting for the plays when the user undoes the turnover', async () => {
    const answerRecording = holdServerAnswer();
    await recordPossession();
    await openDefense();

    await user.press(screen.getByTestId('tracker-undo-button'));
    expect(screen.getByTestId('narration-waiting')).toBeVisible();

    await answerRecording([heardEvent({ thrower: 'Alex', receiver: 'Blair' })]);
    expect(await screen.findByText('Blair has the disc')).toBeVisible();
  });

  it('lets the user try again when more than the connection is wrong', async () => {
    const problem = "Couldn't read the narration. Your recording is saved.";
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ error: 'reading_failed' }, 502))
      .mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));

    await recordPossession();
    await user.press(await screen.findByRole('button', { name: problem }));
    await user.press(screen.getByRole('button', { name: 'Try again now' }));

    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
  });

  it('lists the recordings that upload by themselves once there is a connection', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Failed to connect'));
    await recordPossession();
    await openDefense();
    await user.press(screen.getByTestId('defense-opp-turn'));
    await recordAndStop();

    await user.press(
      await screen.findByRole('button', { name: 'No connection. Will upload once connected' }),
    );
    expect(
      screen.getByText('Plays automatically upload once internet is available.'),
    ).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Delete Point 1' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Try again now' })).not.toBeOnTheScreen();
  });

  it('deletes a recording only after the user confirms', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Failed to connect'));
    const actionsBefore = getRecordedActions();
    await recordPossession();
    await user.press(
      await screen.findByRole('button', { name: 'No connection. Will upload once connected' }),
    );

    await user.press(screen.getByRole('button', { name: 'Delete Point 1' }));
    await user.press(screen.getByText('Cancel'));
    expect(screen.getByTestId('narration-waiting')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Delete Point 1' }));
    await user.press(screen.getByText('Delete recording'));

    expect(screen.getByRole('button', { name: 'Record' })).toBeEnabled();
    expect(getRecordedActions()).toBe(actionsBefore);
  });

  it('asks before the Android back button ends a recording', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    const pressBack = arrangeAndroidBackButton();
    await renderScreen(<TrackerScreen />);
    await user.press(screen.getByRole('button', { name: 'Record' }));

    await pressBack();
    await user.press(screen.getByText('Keep recording'));
    expect(screen.getByTestId('narration-recording')).toBeVisible();

    await pressBack();
    letTimePass();
    await user.press(screen.getAllByText('Stop').at(-1)!);
    expect(await screen.findByRole('button', { name: '1 to check' })).toBeVisible();
    expect(router.dismissTo).not.toHaveBeenCalled();

    await pressBack();
    expect(router.dismissTo).toHaveBeenCalledWith('/dashboard');
  });

  it('undoes a mistaken opponent turnover from the narration screen', async () => {
    await renderScreen(<TrackerScreen />);
    await throwItAway();
    await user.press(screen.getByTestId('defense-opp-turn'));

    await user.press(screen.getByRole('button', { name: 'Undo' }));

    expect(screen.getByTestId('defense-opp-turn')).toBeVisible();
  });

  it('charges a timeout to the team the user picks', async () => {
    await renderScreen(<TrackerScreen />);

    await user.press(screen.getByRole('button', { name: 'Timeout' }));
    await user.press(screen.getByText('Opponent'));

    const possession = useAdvancedTrackingStore.getState().currentGame?.points[0].possessions[0];
    expect(possession?.actions.at(-1)).toMatchObject({
      kind: 'stoppage',
      reason: 'timeout',
      sideId: 'opponent',
    });
    expect(screen.queryByTestId('narration-possession')).not.toBeOnTheScreen();
  });

  it('opens the current game at its latest plays', async () => {
    await renderScreen(<TrackerScreen />);

    await user.press(screen.getByRole('button', { name: 'Plays' }));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/live-stats/advanced-timeline/[gameId]',
      params: { gameId: useAdvancedTrackingStore.getState().currentGameId, startAt: 'latest' },
    });
  });

  it('switches to tapping and back without changing the game', async () => {
    const game = useAdvancedTrackingStore.getState().currentGame;
    await renderScreen(<TrackerScreen />);

    await user.press(screen.getByTestId('tracker-menu-button'));
    await user.press(screen.getByText('Switch to Tapping'));
    expect(screen.getByTestId('tracker-offense-row')).toBeVisible();

    await user.press(screen.getByTestId('tracker-menu-button'));
    await user.press(screen.getByText('Switch to Narrating'));
    expect(screen.getByTestId('narration-possession')).toBeVisible();
    expect(useAdvancedTrackingStore.getState().currentGame).toBe(game);
  });
});
