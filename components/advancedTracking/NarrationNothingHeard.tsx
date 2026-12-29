import { NarrationListenButton } from '@/components/advancedTracking/NarrationListenButton';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPointLayout } from '@/components/advancedTracking/NarrationPointLayout';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationSideButtonRow } from '@/components/advancedTracking/NarrationSideButtonRow';
import { useConfirmDeleteNarration } from '@/hooks/advancedTracking/useConfirmDeleteNarration';
import type { AdvancedTrackedGame, Participant } from '@/lib/advancedTracking/types';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationNothingHeardProps {
  game: AdvancedTrackedGame;
  activePlayers: Participant[];
  narration: PendingNarration;
}

/** Reading the same recording again rarely helps, so starting over comes first. */
export function NarrationNothingHeard({
  game,
  activePlayers,
  narration,
}: NarrationNothingHeardProps) {
  const { readPendingNarration, deletePendingNarration } = useTrackedPendingNarrationsStore();
  const confirmDelete = useConfirmDeleteNarration(narration);

  const startOver = () => {
    if (narration.heldPlay == null) deletePendingNarration(narration.id);
    else confirmDelete();
  };

  return (
    <NarrationPointLayout
      testID="narration-nothing-heard"
      game={game}
      caption="No plays were heard"
      activePlayers={activePlayers}>
      <NarrationSideButtonRow>
        <NarrationListenButton audioFileName={narration.audioFileName} />
        <NarrationSideButton
          testID="narration-read-again"
          label="Read again"
          onPress={() => void readPendingNarration(narration.id)}
        />
      </NarrationSideButtonRow>
      <NarrationMainButton
        testID="narration-start-over"
        label="Start over"
        icon="restart"
        onPress={startOver}
      />
    </NarrationPointLayout>
  );
}
