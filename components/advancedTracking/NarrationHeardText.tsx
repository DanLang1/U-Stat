import { Pressable, StyleSheet, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import type { HeardText } from '@/lib/advancedTracking/narration/heardPossessions';

interface NarrationHeardTextProps {
  heard: HeardText;
  /** Used while it is not playing and needs no check. */
  color: string;
  textStyle: TextStyle;
  /** Whether playback has reached it. */
  isPlaying: boolean;
  /** Plays the recording from a moment in it. */
  onPlay: (seconds: number) => void;
}

/** A name or a result, which plays the moment it was said when tapped. */
export function NarrationHeardText({
  heard,
  color,
  textStyle,
  isPlaying,
  onPlay,
}: NarrationHeardTextProps) {
  const { palette } = useTheme();
  const { text, saidAtSeconds, needsCheck } = heard;
  const wasSaid = saidAtSeconds != null;
  const restingColor = needsCheck ? palette.warning : color;

  return (
    <Pressable
      accessibilityRole={wasSaid ? 'button' : 'text'}
      accessibilityHint={wasSaid ? 'Plays the recording from here' : undefined}
      disabled={!wasSaid}
      hitSlop={4}
      onPress={wasSaid ? () => onPlay(saidAtSeconds) : undefined}
      style={({ pressed }) => [
        styles.container,
        isPlaying && { backgroundColor: palette.accent },
        pressed && styles.pressed,
      ]}>
      <ThemedText style={[textStyle, { color: isPlaying ? palette.textOnAccent : restingColor }]}>
        {text}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexShrink: 1,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 7,
  },
  pressed: {
    opacity: 0.7,
  },
});
