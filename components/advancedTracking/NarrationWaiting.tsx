import { NarrationHeardSoFar } from '@/components/advancedTracking/NarrationHeardSoFar';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPointLayout } from '@/components/advancedTracking/NarrationPointLayout';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationSideButtonRow } from '@/components/advancedTracking/NarrationSideButtonRow';
import { NarrationUnreadStatus } from '@/components/advancedTracking/NarrationUnreadStatus';
import { useTheme } from '@/context/ThemeContext';
import type { AdvancedTrackedGame, Participant } from '@/lib/advancedTracking/types';
import {
  getNarrationReading,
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
  const { readings, readPendingNarration, endPossession } = useTrackedPendingNarrationsStore();
  const { progress, unreadWords } = narration;
  const isReading = getNarrationReading(readings, narration.id).phase !== 'idle';

  return (
    <NarrationPointLayout
      testID="narration-waiting"
      game={game}
      caption="Waiting for plays"
      activePlayers={activePlayers}
      status={!isReading && <NarrationUnreadStatus narration={narration} />}>
      <NarrationHeardSoFar
        game={game}
        heard={{ events: progress.events, unreadWords }}
        activePlayers={narration.activePlayers}
        color={palette.text}
        mutedColor={palette.textMuted}
      />
      <NarrationSideButtonRow>
        <NarrationSideButton
          testID="narration-we-scored"
          label="We scored"
          onPress={() => endPossession(narration.id, 'goal')}
        />
        <NarrationSideButton
          testID="narration-defense-button"
          label="Defense"
          onPress={() => endPossession(narration.id, 'turnover')}
        />
      </NarrationSideButtonRow>
      <NarrationMainButton
        testID="narration-read"
        label={isReading ? 'Reading your recording' : 'Read recording'}
        icon="refresh"
        isBusy={isReading}
        disabled={isReading}
        onPress={() => readPendingNarration(narration.id)}
      />
    </NarrationPointLayout>
  );
}
