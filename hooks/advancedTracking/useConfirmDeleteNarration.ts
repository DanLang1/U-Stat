import { useAlert } from '@/components/ui/AlertProvider';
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
      message: "Its plays won't be saved.",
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
