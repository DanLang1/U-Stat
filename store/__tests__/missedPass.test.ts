import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { participantRef } from '@/test/fixtures/advancedGameBuilder';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';

function getHolder() {
  const game = useAdvancedTrackingStore.getState().currentGame!;
  return getLivePlayState(game).holderFor(game.focusSideId);
}

describe('undoing after a missed pass was added', () => {
  beforeEach(() => resetAllStores());

  it('goes back one play at a time, the added pass included', async () => {
    const game = arrangeAdvancedPickupGame({ startedAt: Date.now() });
    const { recordCaptureIntent, addCurrentMissedPass, undoLastOperation } =
      useAdvancedTrackingStore.getState();
    recordCaptureIntent({ kind: 'pass', receiver: participantRef('blair') });
    recordCaptureIntent({ kind: 'goal', scorer: participantRef('casey') });
    const [possession] = useAdvancedTrackingStore.getState().currentGame!.points[0].possessions;
    const goalId = possession.actions.at(-1)!.id;

    await addCurrentMissedPass({
      pointId: game.points[0].id,
      possessionId: possession.id,
      touchId: `terminal-receiver:${goalId}`,
      participantId: 'dana',
    });

    undoLastOperation();
    expect(getHolder()).toEqual(participantRef('casey'));
    undoLastOperation();
    expect(getHolder()).toEqual(participantRef('blair'));
    undoLastOperation();
    expect(getHolder()).toEqual(participantRef('alex'));
  });
});
