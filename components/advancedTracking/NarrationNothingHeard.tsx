import { StyleSheet, View } from 'react-native';

import { NarrationListenButton } from '@/components/advancedTracking/NarrationListenButton';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlayerNames } from '@/components/advancedTracking/NarrationPlayerNames';
import { NarrationPointHeader } from '@/components/advancedTracking/NarrationPointHeader';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { ThemedView } from '@/components/ThemedView';
import { useTheme } from '@/context/ThemeContext';
import { useConfirmDeleteNarration } from '@/hooks/advancedTracking/useConfirmDeleteNarration';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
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
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { readPendingNarration, deletePendingNarration } = useTrackedPendingNarrationsStore();
  const confirmDelete = useConfirmDeleteNarration(narration);

  const startOver = () => {
    if (narration.heldPlay == null) deletePendingNarration(narration.id);
    else confirmDelete();
  };

  return (
    <ThemedView testID="narration-nothing-heard" style={styles.container}>
      <TrackerCapBar game={game} />
      <NarrationPointHeader game={game} caption="No plays were heard" />
      <NarrationPlayerNames players={activePlayers} color={palette.text} />

      <View style={styles.footer}>
        <View style={styles.sideButtons}>
          <NarrationListenButton audioFileName={narration.audioFileName} />
          <NarrationSideButton
            testID="narration-read-again"
            label="Read again"
            disabled={false}
            onPress={() => void readPendingNarration(narration.id)}
          />
        </View>
        <NarrationMainButton
          testID="narration-start-over"
          label="Start over"
          icon="restart"
          onPress={startOver}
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
      gap: 10,
    },
  });
}
