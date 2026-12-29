import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import { useAlert } from '@/components/ui/AlertProvider';
import { useConfirmDeleteNarration } from '@/hooks/advancedTracking/useConfirmDeleteNarration';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationUnreadStatusProps {
  narration: PendingNarration;
}

/** A recording being read, or one that could not be and is waiting to be read again or deleted. */
export function NarrationUnreadStatus({ narration }: NarrationUnreadStatusProps) {
  const { showAlert } = useAlert();
  const { reading, readPendingNarration } = useTrackedPendingNarrationsStore();
  const confirmDelete = useConfirmDeleteNarration(narration);

  if (reading.phase !== 'idle') {
    return <NarrationStatusBar kind="busy" label="Reading your recording" />;
  }

  const message = reading.errorMessage ?? "Your last recording hasn't been read yet.";

  const showOptions = () => {
    showAlert({
      title: 'Recording not read',
      message,
      buttons: [
        { text: 'Read recording', onPress: () => void readPendingNarration(narration.id) },
        { text: 'Delete recording', style: 'destructive', onPress: confirmDelete },
      ],
    });
  };

  return <NarrationStatusBar kind="warning" label={message} onPress={showOptions} />;
}
