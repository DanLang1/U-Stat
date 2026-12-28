import { ScrollView, StyleSheet, View } from 'react-native';

import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { NarrationStep } from '@/lib/advancedTracking/narration/narratedEvents';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { pluralize } from '@/lib/utils';
import { Fonts, Palette } from '@/theme/theme';

interface NarrationPlaysProps {
  game: AdvancedTrackedGame;
  steps: NarrationStep[];
  onSave: () => void;
  onDelete: () => void;
}

/** What was heard in a recording, for the user to accept or throw away. */
export function NarrationPlays({ game, steps, onSave, onDelete }: NarrationPlaysProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  const savedCount = steps.filter((step) => step.kind !== 'rejected').length;
  const uncertainCount = steps.filter((step) => step.note != null).length;

  return (
    <ThemedView testID="narration-plays" style={styles.container}>
      <TrackerCapBar game={game} />
      <NarrationHeader
        title="Check the plays"
        caption={getCaption(steps.length, uncertainCount)}
        color={palette.text}
        captionColor={uncertainCount > 0 ? palette.warning : palette.textMuted}
      />

      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.plays}>
        {steps.map((step, stepIndex) => {
          const noteColor = getNoteColor(step, palette);
          return (
            <View
              // Steps have no identity beyond their place in this list.
              key={`${stepIndex}-${step.label}`}
              style={styles.play}>
              <View style={[styles.dot, { backgroundColor: noteColor }]} />
              <View style={styles.playText}>
                <ThemedText
                  style={[styles.label, step.kind === 'rejected' && { color: palette.textMuted }]}>
                  {step.label}
                </ThemedText>
                {step.note != null && (
                  <ThemedText style={[styles.note, { color: noteColor }]}>
                    {step.kind === 'rejected' ? `Won't be saved. ${step.note}` : step.note}
                  </ThemedText>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.sideButtons}>
          <NarrationSideButton
            testID="narration-delete"
            label="Delete recording"
            disabled={false}
            onPress={onDelete}
          />
        </View>
        <NarrationMainButton
          testID="narration-save"
          label={`Save ${savedCount} ${pluralize(savedCount, 'play', 'plays')}`}
          icon="check"
          disabled={savedCount === 0}
          onPress={onSave}
        />
      </View>
    </ThemedView>
  );
}

function getCaption(stepCount: number, uncertainCount: number): string {
  if (stepCount === 0) return 'No plays were heard';
  return uncertainCount === 0 ? 'Everything was heard clearly' : `${uncertainCount} to check`;
}

function getNoteColor(step: NarrationStep, palette: Palette): string {
  if (step.kind === 'rejected') return palette.danger;
  return step.note == null ? palette.textMuted : palette.warning;
}

function createStyles(sizeClass: SizeClass) {
  const labelLineHeight = scaleBySizeClass(24, sizeClass);
  const dotSize = scaleBySizeClass(8, sizeClass);

  return StyleSheet.create({
    container: {
      flex: 1,
    },
    plays: {
      gap: scaleBySizeClass(14, sizeClass),
      paddingTop: 24,
      paddingBottom: 12,
      paddingHorizontal: 24,
    },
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
    footer: {
      gap: 10,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: scaleBySizeClass(20, sizeClass),
    },
    sideButtons: {
      flexDirection: 'row',
    },
  });
}
