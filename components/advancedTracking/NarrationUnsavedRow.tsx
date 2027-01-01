import { StyleSheet, View } from 'react-native';

import { NarrationIconButton } from '@/components/advancedTracking/NarrationIconButton';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useConfirmDeleteNarration } from '@/hooks/advancedTracking/useConfirmDeleteNarration';
import { useNarrationPlayback } from '@/hooks/advancedTracking/useNarrationPlayback';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import {
  getNarrationReading,
  getUnreadMessage,
  hasReadingProblem,
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';
import { Fonts } from '@/theme/theme';

interface NarrationUnsavedRowProps {
  narration: PendingNarration;
  title: string;
  /** Called before playback starts, with a way to pause it. */
  onPlay: (pause: () => void) => void;
}

/** A recording to listen to, or to delete, while its plays are not in the game. */
export function NarrationUnsavedRow({ narration, title, onPlay }: NarrationUnsavedRowProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { readings } = useTrackedPendingNarrationsStore();
  const confirmDelete = useConfirmDeleteNarration(narration);
  const { isPlaying, durationSeconds, playFrom, pause } = useNarrationPlayback(
    narration.audioFileName,
  );

  const reading = getNarrationReading(readings, narration.id);

  const listen = () => {
    onPlay(pause);
    void playFrom(0);
  };

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <ThemedText style={styles.title}>{title}</ThemedText>
        {hasReadingProblem(reading) && (
          <ThemedText style={[styles.message, { color: palette.textMuted }]}>
            {getUnreadMessage(reading)}
          </ThemedText>
        )}
      </View>
      <NarrationIconButton
        icon={isPlaying ? 'pause' : 'play'}
        label={isPlaying ? 'Pause' : `Listen to ${title}`}
        color={palette.text}
        disabled={durationSeconds === 0}
        onPress={isPlaying ? pause : listen}
      />
      <NarrationIconButton
        icon="trash-can-outline"
        label={`Delete ${title}`}
        color={palette.danger}
        onPress={confirmDelete}
      />
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    text: {
      flex: 1,
      gap: 2,
    },
    title: {
      fontSize: scaleBySizeClass(18, sizeClass),
      lineHeight: scaleBySizeClass(26, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    message: {
      fontSize: scaleBySizeClass(14, sizeClass),
      lineHeight: scaleBySizeClass(20, sizeClass),
    },
  });
}
