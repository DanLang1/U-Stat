import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import { useAlert } from '@/components/ui/AlertProvider';
import { useConfirmDeleteNarration } from '@/hooks/advancedTracking/useConfirmDeleteNarration';
import {
  getNarrationReading,
  type NarrationReading,
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationUnreadStatusProps {
  narration: PendingNarration;
  /** Set when the game went on without it. */
  finishedPointNumber?: number;
}

/** A recording being read, or one that could not be and is waiting to be read again or deleted. */
export function NarrationUnreadStatus({
  narration,
  finishedPointNumber,
}: NarrationUnreadStatusProps) {
  const { showAlert } = useAlert();
  const { readings, readPendingNarration } = useTrackedPendingNarrationsStore();
  const confirmDelete = useConfirmDeleteNarration(narration);

  const reading = getNarrationReading(readings, narration.id);
  const isFinished = finishedPointNumber != null;

  if (reading.phase === 'reading') {
    const label = isFinished ? `Reading point ${finishedPointNumber}` : 'Reading your recording';
    return <NarrationStatusBar kind="busy" label={label} />;
  }

  const message = getUnreadMessage(reading);
  const label = isFinished ? `Point ${finishedPointNumber} isn't read yet` : message;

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

  return <NarrationStatusBar kind="warning" label={label} onPress={showOptions} />;
}

function getUnreadMessage(reading: NarrationReading): string {
  if (reading.phase === 'nothing-heard') return 'No plays were heard.';
  const errorMessage = reading.phase === 'idle' ? reading.errorMessage : null;
  return errorMessage ?? "Your last recording hasn't been read yet.";
}
