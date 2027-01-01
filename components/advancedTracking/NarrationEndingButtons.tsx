import { StyleSheet, View } from 'react-native';

import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationSideButtonRow } from '@/components/advancedTracking/NarrationSideButtonRow';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { TappedEndingKind } from '@/lib/advancedTracking/narration/narratedEvents';
import { Fonts } from '@/theme/theme';

interface NarrationEndingButtonsProps {
  onPress: (ending: TappedEndingKind) => void;
}

export function NarrationEndingButtons({ onPress }: NarrationEndingButtonsProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View style={styles.container}>
      <ThemedText style={[styles.prompt, { color: palette.textMuted }]}>
        Tap what happened to keep playing
      </ThemedText>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <NarrationMainButton
            testID="narration-we-scored"
            label="We scored"
            onPress={() => onPress('goal')}
          />
        </View>
        <View style={styles.button}>
          <NarrationMainButton
            testID="narration-defense-button"
            label="Defense"
            onPress={() => onPress('turnover')}
          />
        </View>
      </View>
      <NarrationSideButtonRow>
        <NarrationSideButton
          testID="narration-still-have-it"
          label="We still have it"
          onPress={() => onPress('possession')}
        />
      </NarrationSideButtonRow>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      gap: 12,
    },
    prompt: {
      textAlign: 'center',
      fontSize: scaleBySizeClass(16, sizeClass),
      lineHeight: scaleBySizeClass(23, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    buttons: {
      flexDirection: 'row',
      gap: 10,
    },
    button: {
      flex: 1,
    },
  });
}
