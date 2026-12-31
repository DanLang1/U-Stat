import type { TapDisagreement } from '@/lib/advancedTracking/narration/narratedEvents';
import { canSettleDisagreement } from '@/lib/advancedTracking/narration/tapDisagreement';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { useTrackedPendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';

interface OpenDisagreement {
  narrationId: string;
  disagreement: TapDisagreement;
}

export function useOpenDisagreement(game: AdvancedTrackedGame): OpenDisagreement | null {
  const { readNarrations } = useTrackedPendingNarrationsStore();
  const lastUndoEntry = useAdvancedTrackingStore((state) => state.undoStack.at(-1));

  for (const { id, disagreement } of readNarrations) {
    if (disagreement != null && canSettleDisagreement(game, lastUndoEntry, disagreement)) {
      return { narrationId: id, disagreement };
    }
  }
  return null;
}
