import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { NarrationStep } from '@/lib/advancedTracking/narration/narratedEvents';
import { Fonts, Palette } from '@/theme/theme';

interface NarrationPlayRowProps {
  step: NarrationStep;
}

export function NarrationPlayRow({ step }: NarrationPlayRowProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const noteColor = getNoteColor(step, palette);
  const isRejected = step.kind === 'rejected';

  return (
    <View style={styles.play}>
      <View style={[styles.dot, { backgroundColor: noteColor }]} />
      <View style={styles.playText}>
        <ThemedText style={[styles.label, isRejected && { color: palette.textMuted }]}>
          {step.label}
        </ThemedText>
        {step.note != null && (
          <ThemedText style={[styles.note, { color: noteColor }]}>
            {isRejected ? `Not saved. ${step.note}` : step.note}
          </ThemedText>
        )}
      </View>
    </View>
  );
}

function getNoteColor(step: NarrationStep, palette: Palette): string {
  if (step.kind === 'rejected') return palette.danger;
  return step.note == null ? palette.textMuted : palette.warning;
}

function createStyles(sizeClass: SizeClass) {
  const labelLineHeight = scaleBySizeClass(24, sizeClass);
  const dotSize = scaleBySizeClass(8, sizeClass);

  return StyleSheet.create({
    play: {
      flexDirection: 'row',
      gap: 14,
    },
    dot: {
      width: dotSize,
      height: dotSize,
      marginTop: (labelLineHeight - dotSize) / 2,
      borderRadius: dotSize / 2,
    },
    playText: {
      flex: 1,
      gap: 2,
    },
    label: {
      fontSize: scaleBySizeClass(18, sizeClass),
      lineHeight: labelLineHeight,
      fontFamily: Fonts.semiBold,
    },
    note: {
      fontSize: scaleBySizeClass(14, sizeClass),
      lineHeight: scaleBySizeClass(20, sizeClass),
    },
  });
}
