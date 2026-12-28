import { act, screen, userEvent } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import TrackerScreen from '@/app/(main)/advanced-tracking/tracker';
import type { NarratedEvent } from '@/lib/advancedTracking/narration/narratedEvents';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useGameSessionStore } from '@/store/gameSessionStore';
import { jsonResponse } from '@/test/fetch';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';
import { resetMockRouter, router } from '@/test/mocks/expoRouter';
import { renderScreen } from '@/test/render';

jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  saveNarrationAudio: async () => {},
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
  heardEvent({ result: 'throwaway', thrower: 'Blair', confidence: 'low', note: 'Could be Casey' }),
];

const getRecordedActions = () =>
  useAdvancedTrackingStore.getState().currentGame?.points[0].possessions[0].actions ?? [];

async function recordPossession() {
  await renderScreen(<TrackerScreen />);
  await user.press(screen.getByRole('button', { name: 'Record' }));
  await user.press(await screen.findByRole('button', { name: 'Stop' }));
}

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

  it('saves the plays it heard and hands over to tapping when we lose the disc', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    const actionsBefore = getRecordedActions();

    await recordPossession();
    expect(await screen.findByText('Alex → Blair')).toBeVisible();
    expect(screen.getByText('1 to check')).toBeVisible();
    expect(screen.getByText('Could be Casey')).toBeVisible();
    expect(getRecordedActions()).toBe(actionsBefore);

    await user.press(screen.getByRole('button', { name: 'Save 2 plays' }));

    expect(await screen.findByTestId('defense-opp-turn')).toBeVisible();
    expect(getRecordedActions()).toHaveLength(actionsBefore.length + 2);
  });

  it('cannot save a recording whose plays do not fit the game', async () => {
    const opponentGoal = heardEvent({ side: 'opponent', result: 'goal' });
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: [opponentGoal] }));

    await recordPossession();

    expect(await screen.findByText(/^Won't be saved\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save 0 plays' })).toBeDisabled();
  });

  it('reads a recording again after the upload fails', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('Failed to connect'))
      .mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));

    await recordPossession();
    expect(await screen.findByText('No connection. Your recording is saved.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Record' })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Read recording' }));

    expect(await screen.findByText('Alex → Blair')).toBeVisible();
  });

  it('deletes a recording only after the user confirms', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events: PASS_THEN_THROWAWAY }));
    const actionsBefore = getRecordedActions();
    await recordPossession();

    await user.press(await screen.findByRole('button', { name: 'Delete recording' }));
    await user.press(screen.getByText('Cancel'));
    expect(screen.getByText('Alex → Blair')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Delete recording' }));
    await user.press(screen.getAllByText('Delete recording').at(-1)!);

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
    await user.press(screen.getAllByText('Stop').at(-1)!);
    expect(await screen.findByText('Alex → Blair')).toBeVisible();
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
