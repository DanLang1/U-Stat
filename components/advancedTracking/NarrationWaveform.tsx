import { useState } from 'react';
import { type GestureResponderEvent, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { WaveformPart } from '@/lib/advancedTracking/narration/waveform';
import { Fonts } from '@/theme/theme';

interface NarrationWaveformProps {
  waveform: number[];
  parts: WaveformPart[];
  /** The share of the recording that has played. */
  progress: number;
  onSeek: (share: number) => void;
  onCheckPart: (part: WaveformPart) => void;
}

const MIN_BAR_HEIGHT_PERCENT = 6;

/** The recording's loudness, with a dot where plays were said and a "?" on ones to check. */
export function NarrationWaveform({
  waveform,
  parts,
  progress,
  onSeek,
  onCheckPart,
}: NarrationWaveformProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const [width, setWidth] = useState(0);
  const partsToCheck = parts.filter((part) => part.needsCheck);

  const getBarColor = (index: number) => {
    const share = index / waveform.length;
    if (partsToCheck.some((part) => part.start <= share && share < part.end)) {
      return palette.warning;
    }
    return share < progress ? palette.accent : palette.overlay20;
  };

  const seekToTouch = (event: GestureResponderEvent) => onSeek(event.nativeEvent.locationX / width);

  return (
    <View style={styles.container}>
      <View style={styles.badges}>
        {partsToCheck.map((part) => (
          <Pressable
            key={part.saidAtSeconds}
            testID="narration-waveform-check"
            accessibilityRole="button"
            accessibilityLabel="Play the part to check"
            hitSlop={10}
            onPress={() => onCheckPart(part)}
            style={[
              styles.badge,
              { left: `${part.start * 100}%`, backgroundColor: palette.warning },
            ]}>
            <ThemedText style={[styles.badgeText, { color: palette.textOnAccent }]}>?</ThemedText>
          </Pressable>
        ))}
      </View>

      <Pressable
        testID="narration-waveform"
        accessible={false}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onPress={seekToTouch}>
        {/* A touch is measured from the view it lands on, which has to be the whole waveform. */}
        <View pointerEvents="none" style={styles.bars}>
          {waveform.map((height, index) => (
            <View
              // Bars have no identity beyond their place.
              key={index}
              style={[
                styles.bar,
                {
                  height: `${Math.max(MIN_BAR_HEIGHT_PERCENT, height * 100)}%`,
                  backgroundColor: getBarColor(index),
                },
              ]}
            />
          ))}
        </View>
        <View pointerEvents="none" style={styles.dots}>
          {parts.map((part) => (
            <View
              key={part.saidAtSeconds}
              style={[
                styles.dot,
                {
                  left: `${part.start * 100}%`,
                  backgroundColor: part.needsCheck ? palette.warning : palette.textMuted,
                },
              ]}
            />
          ))}
        </View>
      </Pressable>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  const badgeSize = scaleBySizeClass(20, sizeClass);
  const dotSize = 5;

  return StyleSheet.create({
    container: {
      flex: 1,
      gap: 4,
    },
    badges: {
      height: badgeSize,
    },
    badge: {
      position: 'absolute',
      width: badgeSize,
      height: badgeSize,
      marginLeft: -badgeSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: badgeSize / 2,
    },
    badgeText: {
      fontSize: scaleBySizeClass(12, sizeClass),
      lineHeight: badgeSize,
      fontFamily: Fonts.bold,
    },
    bars: {
      height: scaleBySizeClass(44, sizeClass),
      flexDirection: 'row',
      alignItems: 'center',
      gap: 1.5,
    },
    bar: {
      flex: 1,
      borderRadius: 2,
    },
    dots: {
      height: dotSize + 6,
      justifyContent: 'flex-end',
    },
    dot: {
      position: 'absolute',
      bottom: 0,
      width: dotSize,
      height: dotSize,
      marginLeft: -dotSize / 2,
      borderRadius: dotSize / 2,
    },
  });
}
