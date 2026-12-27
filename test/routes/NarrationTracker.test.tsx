import { act, screen, userEvent } from '@testing-library/react-native';

import TrackerScreen from '@/app/(main)/advanced-tracking/tracker';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useGameSessionStore } from '@/store/gameSessionStore';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';
import { resetMockRouter } from '@/test/mocks/expoRouter';
import { renderScreen } from '@/test/render';

const user = userEvent.setup();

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
    expect(screen.getByRole('button', { name: 'Record' })).toBeDisabled();

    await throwItAway();
    expect(screen.queryByTestId('narration-possession')).not.toBeOnTheScreen();

    await user.press(screen.getByTestId('defense-opp-turn'));
    expect(screen.getByText('We have the disc')).toBeVisible();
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
