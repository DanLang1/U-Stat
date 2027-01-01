import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { NarrationCorrectionModal } from '@/components/advancedTracking/NarrationCorrectionModal';
import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlaysGroup } from '@/components/advancedTracking/NarrationPlaysGroup';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useTheme } from '@/context/ThemeContext';
import type { PossessionCorrection } from '@/lib/advancedTracking/possessionCorrections';
import { getPointNumber } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import type { ReadNarration } from '@/store/advancedTracking/pendingNarrationsStore';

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
  const stopPlaying = useRef(() => {});
  const [correction, setCorrection] = useState<PossessionCorrection | null>(null);

  const hasSeveralPoints = new Set(narrations.map(({ pointId }) => pointId)).size > 1;
  const getTitle = ({ pointId }: ReadNarration, index: number) => {
    const isFirstOfPoint = narrations[index - 1]?.pointId !== pointId;
    if (!hasSeveralPoints || !isFirstOfPoint) return null;
    return `Point ${getPointNumber(game, pointId)}`;
  };
  const stopOthers = (stop: () => void) => {
    stopPlaying.current();
    stopPlaying.current = stop;
  };
  const openEditor = (possessionCorrection: PossessionCorrection) => {
    stopPlaying.current();
    // A recording leaves the list, and its player closes, when its only play is removed.
    stopPlaying.current = () => {};
    setCorrection(possessionCorrection);
  };

  return (
    <BottomSheet
      testID="narration-heard"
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
        {narrations.map((narration, index) => (
          <NarrationPlaysGroup
            key={narration.id}
            game={game}
            narration={narration}
            title={getTitle(narration, index)}
            onPlay={stopOthers}
            onEdit={openEditor}
          />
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

      {correction != null && (
        <NarrationCorrectionModal
          game={game}
          correction={correction}
          onClose={() => setCorrection(null)}
        />
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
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
  footer: {
    paddingTop: 12,
    paddingHorizontal: 16,
  },
});
