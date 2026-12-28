import { useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlaysGroup } from '@/components/advancedTracking/NarrationPlaysGroup';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useTheme } from '@/context/ThemeContext';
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

  const getTitle = ({ pointId }: ReadNarration) =>
    `Point ${game.points.findIndex((point) => point.id === pointId) + 1}`;
  const stopOthers = (stop: () => void) => {
    stopPlaying.current();
    stopPlaying.current = stop;
  };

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
          <NarrationPlaysGroup
            key={narration.id}
            game={game}
            narration={narration}
            title={narrations.length > 1 ? getTitle(narration) : null}
            onPlay={stopOthers}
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
