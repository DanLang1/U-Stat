import { useAlert } from '@/components/ui/AlertProvider';
import { getHeldPlayLabel } from '@/lib/advancedTracking/narration/narratedEvents';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

export function useConfirmDeleteNarration(narration: PendingNarration): () => void {
  const { showAlert } = useAlert();
  const { deletePendingNarration } = useTrackedPendingNarrationsStore();

  return () =>
    showAlert({
      title: 'Delete this recording?',
      message: getDeleteMessage(narration),
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete recording',
          style: 'destructive',
          onPress: () => deletePendingNarration(narration.id),
        },
      ],
    });
}

function getDeleteMessage({ heldPlay, activePlayers }: PendingNarration): string {
  if (heldPlay == null) return "Its plays won't be saved.";
  return `Its plays and your tap (${getHeldPlayLabel(heldPlay, activePlayers)}) won't be saved.`;
}
