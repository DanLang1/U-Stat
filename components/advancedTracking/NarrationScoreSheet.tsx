import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationSideButtonRow } from '@/components/advancedTracking/NarrationSideButtonRow';
import { ThemedText } from '@/components/ThemedText';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type {
  PossessionEndingKind,
  TapDisagreement,
} from '@/lib/advancedTracking/narration/narratedEvents';
import { Fonts } from '@/theme/theme';

const TAPPED_BUTTON_LABELS: Record<PossessionEndingKind, string> = {
  goal: 'We scored',
  turnover: 'Defense',
};

interface NarrationScoreSheetProps {
  disagreement: TapDisagreement;
  onDismiss: () => void;
  onAnswer: (didWeScore: boolean) => void;
}

export function NarrationScoreSheet({
  disagreement: { tapped, heardLabel },
  onDismiss,
  onAnswer,
}: NarrationScoreSheetProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <BottomSheet
      testID="narration-score-sheet"
      onDismiss={onDismiss}
      overlayColor={palette.overlayDark88}
      sheetStyle={{ backgroundColor: palette.background }}>
      <View style={styles.content}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>Did we score?</ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onDismiss}
            hitSlop={12}>
            <MaterialCommunityIcons
              name="close"
              size={scaleBySizeClass(24, sizeClass)}
              color={palette.textMuted}
            />
          </Pressable>
        </View>
        <ThemedText style={[styles.message, { color: palette.textMuted }]}>
          {`You tapped "${TAPPED_BUTTON_LABELS[tapped]}", but the recording says "${heardLabel}".`}
        </ThemedText>
        <NarrationSideButtonRow>
          <NarrationSideButton
            testID="narration-did-not-score"
            label="We didn't score"
            onPress={() => onAnswer(false)}
          />
          <NarrationSideButton
            testID="narration-did-score"
            label="We scored"
            onPress={() => onAnswer(true)}
          />
        </NarrationSideButtonRow>
      </View>
    </BottomSheet>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    content: {
      paddingTop: 24,
      paddingHorizontal: 24,
      paddingBottom: 12,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
    },
    title: {
      flex: 1,
      fontSize: scaleBySizeClass(26, sizeClass),
      lineHeight: scaleBySizeClass(34, sizeClass),
      fontFamily: Fonts.extraBold,
    },
    message: {
      marginTop: 8,
      marginBottom: 24,
      fontSize: scaleBySizeClass(16, sizeClass),
      lineHeight: scaleBySizeClass(23, sizeClass),
    },
  });
}
