import { NarrationEndingButtons } from '@/components/advancedTracking/NarrationEndingButtons';
import { NarrationHeardSoFar } from '@/components/advancedTracking/NarrationHeardSoFar';
import { NarrationPointLayout } from '@/components/advancedTracking/NarrationPointLayout';
import { NarrationUnsavedStatus } from '@/components/advancedTracking/NarrationUnsavedStatus';
import { useTheme } from '@/context/ThemeContext';
import type { AdvancedTrackedGame, Participant } from '@/lib/advancedTracking/types';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationWaitingProps {
  game: AdvancedTrackedGame;
  activePlayers: Participant[];
  narration: PendingNarration;
}

/**
 * Until the recording is read, only the user can say whether we scored or lost the disc. The game
 * goes on once they do.
 */
export function NarrationWaiting({ game, activePlayers, narration }: NarrationWaitingProps) {
  const { palette } = useTheme();
  const { endPossession } = useTrackedPendingNarrationsStore();
  const { progress, unreadWords } = narration;

  return (
    <NarrationPointLayout
      testID="narration-waiting"
      game={game}
      caption="Recording saved"
      activePlayers={activePlayers}
      status={<NarrationUnsavedStatus game={game} />}>
      <NarrationHeardSoFar
        game={game}
        heard={{ events: progress.events, unreadWords }}
        activePlayers={narration.activePlayers}
        color={palette.text}
        mutedColor={palette.textMuted}
      />
      <NarrationEndingButtons onPress={(ending) => endPossession(narration.id, ending)} />
    </NarrationPointLayout>
  );
}
