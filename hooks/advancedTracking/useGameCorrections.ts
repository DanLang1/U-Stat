import type { CorrectAdvancedTouchInput } from '@/lib/advancedTracking/advancedTouchCorrectionUtils';
import type { CorrectAdvancedTurnoverInput } from '@/lib/advancedTracking/advancedTurnoverCorrectionUtils';
import type { RemoveCatchInput } from '@/lib/advancedTracking/catchRemovalUtils';
import type { AddMissedPassInput } from '@/lib/advancedTracking/missedPassUtils';
import { getLiveInProgressGame } from '@/lib/advancedTracking/trackingUtils';
import { useTrackedSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import {
  useAdvancedTrackingStore,
  useTrackedAdvancedTrackingStore,
} from '@/store/advancedTracking/trackingStore';

interface GameCorrections {
  correctTouch: (input: CorrectAdvancedTouchInput) => Promise<unknown>;
  addMissedPass: (input: AddMissedPassInput) => Promise<unknown>;
  removeCatch: (input: RemoveCatchInput) => Promise<unknown>;
  correctTurnover: (input: CorrectAdvancedTurnoverInput) => Promise<unknown>;
}

/** They go to the live game while it is being tracked, and to the saved one after that. */
export function useGameCorrections(gameId: string): GameCorrections {
  const live = useTrackedAdvancedTrackingStore();
  const saved = useTrackedSavedAdvancedGamesStore();
  const isLive = useAdvancedTrackingStore((state) => getLiveInProgressGame(state)?.id === gameId);

  if (isLive) {
    return {
      correctTouch: live.correctCurrentTouch,
      addMissedPass: live.addCurrentMissedPass,
      removeCatch: live.removeCurrentCatch,
      correctTurnover: live.correctCurrentTurnover,
    };
  }
  return {
    correctTouch: (input) => saved.correctTouch(gameId, input),
    addMissedPass: (input) => saved.addMissedPass(gameId, input),
    removeCatch: (input) => saved.removeCatch(gameId, input),
    correctTurnover: (input) => saved.correctTurnover(gameId, input),
  };
}
