import { NarrationHeardSoFar } from '@/components/advancedTracking/NarrationHeardSoFar';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPointLayout } from '@/components/advancedTracking/NarrationPointLayout';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationSideButtonRow } from '@/components/advancedTracking/NarrationSideButtonRow';
import { NarrationUnreadStatus } from '@/components/advancedTracking/NarrationUnreadStatus';
import { useTheme } from '@/context/ThemeContext';
import { getHeldPlayLabel } from '@/lib/advancedTracking/narration/narratedEvents';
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
  onDefensePress: () => void;
}

/** Until the recording is read, the app cannot tell whether we scored or lost the disc. */
export function NarrationWaiting({
  game,
  activePlayers,
  narration,
  onDefensePress,
}: NarrationWaitingProps) {
  const { palette } = useTheme();
  const { readings, readPendingNarration, undoHeldPlay, recordStandInGoal } =
    useTrackedPendingNarrationsStore();
  const { heldPlay, progress, unreadWords } = narration;
  const isReading = getNarrationReading(readings, narration.id).phase !== 'idle';
  const caption =
    heldPlay == null ? 'Waiting for plays' : getHeldPlayLabel(heldPlay, narration.activePlayers);

  return (
    <NarrationPointLayout
      testID="narration-waiting"
      game={game}
      caption={caption}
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
        {heldPlay == null ? (
          <>
            <NarrationSideButton
              testID="narration-we-scored"
              label="We scored"
              onPress={() => recordStandInGoal(narration.id)}
            />
            <NarrationSideButton
              testID="narration-defense-button"
              label="Defense"
              onPress={onDefensePress}
            />
          </>
        ) : (
          <NarrationSideButton
            testID="narration-undo"
            label="Undo"
            onPress={() => undoHeldPlay(narration.id)}
          />
        )}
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
