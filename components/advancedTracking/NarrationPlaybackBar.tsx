import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { NarrationWaveform } from '@/components/advancedTracking/NarrationWaveform';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import type { NarrationPlayback } from '@/hooks/advancedTracking/useNarrationPlayback';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { WaveformPart } from '@/lib/advancedTracking/narration/waveform';
import { formatPointTime } from '@/lib/advancedTracking/trackingDisplayHelpers';

interface NarrationPlaybackBarProps {
  waveform: number[];
  parts: WaveformPart[];
  playback: NarrationPlayback;
  onPlayFrom: (seconds: number) => void;
  onPlayPart: (saidAtSeconds: number) => void;
}

const formatSeconds = (seconds: number) => formatPointTime(seconds * 1000);

export function NarrationPlaybackBar({
  waveform,
  parts,
  playback,
  onPlayFrom,
  onPlayPart,
}: NarrationPlaybackBarProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { isPlaying, currentSeconds, durationSeconds, pause } = playback;
  const isLoaded = durationSeconds > 0;
  const isAtEnd = currentSeconds >= durationSeconds;

  return (
    <View style={styles.container}>
      <Pressable
        testID="narration-playback"
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause' : 'Play recording'}
        accessibilityState={{ disabled: !isLoaded }}
        disabled={!isLoaded}
        onPress={isPlaying ? pause : () => onPlayFrom(isAtEnd ? 0 : currentSeconds)}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: palette.accent },
          pressed && styles.pressed,
        ]}>
        <MaterialCommunityIcons
          name={isPlaying ? 'pause' : 'play'}
          size={scaleBySizeClass(24, sizeClass)}
          color={palette.textOnAccent}
        />
      </Pressable>
      <View style={styles.recording}>
        <NarrationWaveform
          waveform={waveform}
          parts={isLoaded ? parts : []}
          progress={isLoaded ? currentSeconds / durationSeconds : 0}
          onSeek={(share) => onPlayFrom(share * durationSeconds)}
          onCheckPart={(part) => onPlayPart(part.saidAtSeconds)}
        />
        <View style={styles.times}>
          <ThemedText style={[styles.time, { color: palette.textMuted }]}>
            {formatSeconds(currentSeconds)}
          </ThemedText>
          <ThemedText style={[styles.time, { color: palette.textMuted }]}>
            {formatSeconds(durationSeconds)}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  const buttonSize = scaleBySizeClass(48, sizeClass);

  return StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    button: {
      width: buttonSize,
      height: buttonSize,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: buttonSize / 2,
    },
    pressed: {
      opacity: 0.7,
    },
    recording: {
      flex: 1,
      gap: 4,
    },
    times: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    time: {
      fontSize: scaleBySizeClass(12, sizeClass),
      fontVariant: ['tabular-nums'],
    },
  });
}
