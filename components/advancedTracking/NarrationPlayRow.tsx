import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { NarrationStep } from '@/lib/advancedTracking/narration/narratedEvents';
import { Fonts, Palette } from '@/theme/theme';

interface NarrationPlayRowProps {
  step: NarrationStep;
  /** Whether playback has reached it. */
  isPlaying: boolean;
  /** Plays the recording from a moment in it. */
  onPlay: (seconds: number) => void;
}

export function NarrationPlayRow({ step, isPlaying, onPlay }: NarrationPlayRowProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const noteColor = getNoteColor(step, palette);
  const isRejected = step.kind === 'rejected';
  const { saidAtSeconds } = step;
  const wasSaid = saidAtSeconds != null;

  return (
    <Pressable
      accessibilityRole={wasSaid ? 'button' : 'text'}
      accessibilityHint={wasSaid ? 'Plays the recording from here' : undefined}
      disabled={!wasSaid}
      onPress={wasSaid ? () => onPlay(saidAtSeconds) : undefined}
      style={({ pressed }) => [
        styles.play,
        isPlaying && { backgroundColor: palette.accentTint },
        pressed && styles.pressed,
      ]}>
      <View style={styles.marker}>
        {wasSaid ? (
          <MaterialCommunityIcons name="play" size={styles.marker.width} color={noteColor} />
        ) : (
          <View style={[styles.dot, { backgroundColor: noteColor }]} />
        )}
      </View>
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
    </Pressable>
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
      marginHorizontal: -8,
      paddingVertical: scaleBySizeClass(7, sizeClass),
      paddingHorizontal: 8,
      borderRadius: 10,
    },
    pressed: {
      opacity: 0.7,
    },
    marker: {
      width: scaleBySizeClass(20, sizeClass),
      height: labelLineHeight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dot: {
      width: dotSize,
      height: dotSize,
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
