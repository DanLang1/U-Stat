import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import { useAlert } from '@/components/ui/AlertProvider';
import { getHeldPlayLabel } from '@/lib/advancedTracking/narration/narratedEvents';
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
  const { reading, readPendingNarration, deletePendingNarration } =
    useTrackedPendingNarrationsStore();

  if (reading.phase !== 'idle') {
    return <NarrationStatusBar kind="busy" label="Reading your recording" />;
  }

  const message = reading.errorMessage ?? "Your last recording hasn't been read yet.";

  const confirmDelete = () => {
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
  };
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

function getDeleteMessage({ heldPlay, activePlayers }: PendingNarration): string {
  if (heldPlay == null) return "Its plays won't be saved.";
  return `Its plays and your tap (${getHeldPlayLabel(heldPlay, activePlayers)}) won't be saved.`;
}
