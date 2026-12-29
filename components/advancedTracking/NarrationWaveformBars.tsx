import { StyleSheet, View } from 'react-native';

import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';

interface NarrationWaveformBarsProps {
  /** Bar heights from 0 to 1. */
  waveform: number[];
  getBarColor: (index: number) => string;
}

const MIN_BAR_HEIGHT_PERCENT = 6;

export function NarrationWaveformBars({ waveform, getBarColor }: NarrationWaveformBarsProps) {
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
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
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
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
  });
}
