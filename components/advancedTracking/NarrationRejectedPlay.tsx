import { StyleSheet, View } from 'react-native';

import { NarrationHeardText } from '@/components/advancedTracking/NarrationHeardText';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { NarrationStep } from '@/lib/advancedTracking/narration/narratedEvents';
import { Fonts } from '@/theme/theme';

interface NarrationRejectedPlayProps {
  step: NarrationStep;
  isPlaying: boolean;
  onPlay: (seconds: number) => void;
}

/** A play that was heard but does not fit the game. */
export function NarrationRejectedPlay({ step, isPlaying, onPlay }: NarrationRejectedPlayProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View>
      <View style={styles.play}>
        <NarrationHeardText
          heard={{ text: step.label, saidAtSeconds: step.saidAtSeconds, needsCheck: false }}
          color={palette.textMuted}
          textStyle={styles.label}
          isPlaying={isPlaying}
          onPlay={onPlay}
        />
      </View>
      <ThemedText style={[styles.note, { color: palette.danger }]}>
        {`Not saved. ${step.note}`}
      </ThemedText>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    play: {
      flexDirection: 'row',
      // Lines the text up with everything else in the sheet.
      marginHorizontal: -6,
    },
    label: {
      fontSize: scaleBySizeClass(18, sizeClass),
      lineHeight: scaleBySizeClass(26, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    note: {
      fontSize: scaleBySizeClass(14, sizeClass),
      lineHeight: scaleBySizeClass(20, sizeClass),
    },
  });
}
