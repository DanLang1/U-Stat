import { StyleSheet, View } from 'react-native';

import { NarrationHeardSoFar } from '@/components/advancedTracking/NarrationHeardSoFar';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlayerNames } from '@/components/advancedTracking/NarrationPlayerNames';
import { NarrationPointHeader } from '@/components/advancedTracking/NarrationPointHeader';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationUnreadStatus } from '@/components/advancedTracking/NarrationUnreadStatus';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { ThemedView } from '@/components/ThemedView';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getHeldPlayLabel } from '@/lib/advancedTracking/narration/narratedEvents';
import type { AdvancedTrackedGame, Participant } from '@/lib/advancedTracking/types';
import {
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
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { reading, readPendingNarration, undoHeldPlay } = useTrackedPendingNarrationsStore();
  const { heldPlay, progress, unreadWords } = narration;
  const isReading = reading.phase !== 'idle';
  const caption =
    heldPlay == null ? 'Waiting for plays' : getHeldPlayLabel(heldPlay, narration.activePlayers);

  return (
    <ThemedView testID="narration-waiting" style={styles.container}>
      {!isReading && <NarrationUnreadStatus narration={narration} />}
      <TrackerCapBar game={game} />
      <NarrationPointHeader game={game} caption={caption} />
      <NarrationPlayerNames players={activePlayers} color={palette.text} />

      <View style={styles.footer}>
        <NarrationHeardSoFar
          game={game}
          heard={{ events: progress.events, unreadWords }}
          activePlayers={narration.activePlayers}
          color={palette.text}
          mutedColor={palette.textMuted}
        />
        <View style={styles.sideButtons}>
          {heldPlay == null ? (
            <NarrationSideButton
              testID="narration-defense-button"
              label="Defense"
              disabled={false}
              onPress={onDefensePress}
            />
          ) : (
            <NarrationSideButton
              testID="narration-undo"
              label="Undo"
              disabled={false}
              onPress={() => undoHeldPlay(narration.id)}
            />
          )}
        </View>
        <NarrationMainButton
          testID="narration-read"
          label={isReading ? 'Reading your recording' : 'Read recording'}
          icon="refresh"
          isBusy={isReading}
          disabled={isReading}
          onPress={() => readPendingNarration(narration.id)}
        />
      </View>
    </ThemedView>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    footer: {
      gap: 10,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: scaleBySizeClass(20, sizeClass),
    },
    sideButtons: {
      flexDirection: 'row',
    },
  });
}
