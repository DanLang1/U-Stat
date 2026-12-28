import { ScrollView, StyleSheet, View } from 'react-native';

import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlayRow } from '@/components/advancedTracking/NarrationPlayRow';
import { ThemedText } from '@/components/ThemedText';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import type { ReadNarration } from '@/store/advancedTracking/pendingNarrationsStore';
import { Fonts } from '@/theme/theme';

interface NarrationPlaysSheetProps {
  game: AdvancedTrackedGame;
  narrations: ReadNarration[];
  caption: string;
  /** Closes the sheet and leaves the plays to check later. */
  onDismiss: () => void;
  onDone: () => void;
}

/** What was heard in the recordings since the user last checked. */
export function NarrationPlaysSheet({
  game,
  narrations,
  caption,
  onDismiss,
  onDone,
}: NarrationPlaysSheetProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const getPointNumber = (pointId: string) =>
    game.points.findIndex((point) => point.id === pointId) + 1;

  return (
    <BottomSheet
      testID="narration-plays"
      onDismiss={onDismiss}
      overlayColor={palette.overlayDark88}
      sheetStyle={[styles.sheet, { backgroundColor: palette.background }]}>
      <NarrationHeader
        title="What was heard"
        caption={caption}
        color={palette.text}
        captionColor={palette.textMuted}
      />

      <ScrollView
        style={styles.scroll}
        alwaysBounceVertical={false}
        contentContainerStyle={styles.narrations}>
        {narrations.map((narration) => (
          <View key={narration.id} style={styles.plays}>
            {narrations.length > 1 && (
              <ThemedText style={[styles.pointLabel, { color: palette.textMuted }]}>
                Point {getPointNumber(narration.pointId)}
              </ThemedText>
            )}
            {narration.steps.map((step, stepIndex) => (
              // Steps have no identity beyond their place in this list.
              <NarrationPlayRow key={`${stepIndex}-${step.label}`} step={step} />
            ))}
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <NarrationMainButton
          testID="narration-plays-done"
          label="Done"
          icon="check"
          onPress={onDone}
        />
      </View>
    </BottomSheet>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    sheet: {
      maxHeight: '82%',
      paddingTop: 12,
    },
    scroll: {
      flexShrink: 1,
    },
    narrations: {
      gap: 24,
      paddingTop: 24,
      paddingBottom: 12,
      paddingHorizontal: 24,
    },
    plays: {
      gap: scaleBySizeClass(14, sizeClass),
    },
    pointLabel: {
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    footer: {
      paddingTop: 12,
      paddingHorizontal: 16,
    },
  });
}
