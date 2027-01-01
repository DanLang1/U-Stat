import { act, screen, userEvent, waitFor } from '@testing-library/react-native';

import AdvancedGameScreen from '@/app/(main)/(hub)/(analytics)/advanced-tracking/analytics/[gameId]';
import TrackerGameCompleteScreen from '@/app/(main)/advanced-tracking/tracker-game-complete';
import type { NarratedEvent } from '@/lib/advancedTracking/narration/narratedEvents';
import { usePendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import { useSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { jsonResponse } from '@/test/fetch';
import { ADVANCED_TEST_PARTICIPANTS, participantRef } from '@/test/fixtures/advancedGameBuilder';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';
import { resetMockRouter, setMockSearchParams } from '@/test/mocks/expoRouter';
import { renderScreen } from '@/test/render';

jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  createNarrationAudioPart: (name: string) => name,
  getNarrationAudioFile: (name: string) => name,
  deleteNarrationAudio: () => {},
}));

const user = userEvent.setup();

const GOAL_FROM_ALEX_TO_BLAIR: NarratedEvent = {
  side: 'us',
  result: 'goal',
  thrower: 'Alex',
  receiver: 'Blair',
  defender: null,
  huck: false,
  confidence: 'high',
  note: null,
  atSeconds: 1,
};

const mockHeardEvents = (events: NarratedEvent[]) =>
  jest.spyOn(global, 'fetch').mockImplementation(async () => jsonResponse({ events }));

function addRecording(id: string) {
  const { currentGame } = useAdvancedTrackingStore.getState();
  if (currentGame == null) throw new Error('No game to narrate.');
  usePendingNarrationsStore.getState().addPendingNarration({
    id,
    gameId: currentGame.id,
    pointId: currentGame.points[0].id,
    audioFileName: `${id}.wav`,
    waveform: [1],
    recordingStartedAt: Date.now(),
    activePlayers: ADVANCED_TEST_PARTICIPANTS,
    lineup: {
      startingSide: 'us',
      holder: 'Alex',
      players: ADVANCED_TEST_PARTICIPANTS.map((player) => player.name),
    },
    progress: { seconds: 0, events: [] },
    unreadWords: [],
  });
}

async function openSavedGame() {
  const { currentGameId, finalizeGame } = useAdvancedTrackingStore.getState();
  await finalizeGame();
  setMockSearchParams({ gameId: currentGameId! });
  await renderScreen(<AdvancedGameScreen />);
}

const openRecordings = async () =>
  user.press(await screen.findByRole('button', { name: "Point 1's plays aren't saved yet" }));

const uploadByItself = () =>
  act(async () => usePendingNarrationsStore.getState().readPendingNarration('winning-point'));

describe('a finished game with an unread recording', () => {
  beforeEach(() => {
    resetAllStores();
    resetMockRouter();
    arrangeAdvancedPickupGame({ startedAt: Date.now() });
    useAdvancedTrackingStore.setState((state) => {
      state.currentGame!.settings.format!.gameTo = 1;
    });
    addRecording('winning-point');
    usePendingNarrationsStore.getState().recordTappedEnding('winning-point', 'goal');
  });

  it('puts the plays in the last play on Game Complete', async () => {
    mockHeardEvents([GOAL_FROM_ALEX_TO_BLAIR]);
    await renderScreen(<TrackerGameCompleteScreen />);
    expect(screen.queryByText('Blair')).not.toBeOnTheScreen();

    await openRecordings();
    await uploadByItself();

    expect(await screen.findByText('Blair')).toBeVisible();
    expect(screen.queryByTestId('narration-unsaved')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('narration-status')).not.toBeOnTheScreen();
  });

  it('puts the plays in the saved game', async () => {
    mockHeardEvents([GOAL_FROM_ALEX_TO_BLAIR]);
    await openSavedGame();

    await openRecordings();
    await uploadByItself();

    await waitFor(() => expect(screen.queryByTestId('narration-status')).not.toBeOnTheScreen());
    const [savedGame] = Object.values(useSavedAdvancedGamesStore.getState().gamesById);
    expect(savedGame.points[0].possessions[0].actions.at(-1)).toMatchObject({
      result: 'goal',
      toPlayer: participantRef('blair'),
    });
  });

  it('can be deleted from the saved game when it has no plays', async () => {
    mockHeardEvents([]);
    await openSavedGame();
    await openRecordings();
    await uploadByItself();
    expect(await screen.findByText('No plays were heard.')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Delete Point 1' }));
    await user.press(screen.getByText('Delete recording'));

    expect(screen.queryByTestId('narration-unsaved')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('narration-status')).not.toBeOnTheScreen();
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
  });
});
