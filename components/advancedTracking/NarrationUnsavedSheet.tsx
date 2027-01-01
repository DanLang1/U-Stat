import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationUnsavedRow } from '@/components/advancedTracking/NarrationUnsavedRow';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useTheme } from '@/context/ThemeContext';
import { getPointNumber } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { pluralize } from '@/lib/utils';
import {
  getNarrationReading,
  hasReadingProblem,
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationUnsavedSheetProps {
  game: AdvancedTrackedGame;
  narrations: PendingNarration[];
  onDismiss: () => void;
}

/** The recordings whose plays are not in the game yet. Each leaves the list once they are. */
export function NarrationUnsavedSheet({ game, narrations, onDismiss }: NarrationUnsavedSheetProps) {
  const { palette } = useTheme();
  const { readings, readPendingNarration } = useTrackedPendingNarrationsStore();
  const [isTryingAgain, setIsTryingAgain] = useState(false);
  const lastPlayed = useRef<{ id: string; stop: () => void } | null>(null);

  const hasProblem = narrations.some(({ id }) =>
    hasReadingProblem(getNarrationReading(readings, id)),
  );
  const canTryAgain = hasProblem || isTryingAgain;

  const stopOthers = (id: string, stop: () => void) => {
    // The player of a recording that left the list is closed, and can't be stopped.
    const isStillListed = narrations.some((narration) => narration.id === lastPlayed.current?.id);
    if (isStillListed) lastPlayed.current?.stop();
    lastPlayed.current = { id, stop };
  };

  const tryAgain = async () => {
    setIsTryingAgain(true);
    for (const { id } of narrations) await readPendingNarration(id);
    setIsTryingAgain(false);
  };

  return (
    <BottomSheet
      testID="narration-unsaved"
      onDismiss={onDismiss}
      overlayColor={palette.overlayDark88}
      sheetStyle={[styles.sheet, { backgroundColor: palette.background }]}>
      <NarrationHeader
        title="Not saved yet"
        caption={
          canTryAgain
            ? `Plays from ${narrations.length} ${pluralize(narrations.length, 'recording', 'recordings')}`
            : 'Plays automatically upload once internet is available.'
        }
        captionLines={2}
        color={palette.text}
        captionColor={palette.textMuted}
      />

      <ScrollView
        style={styles.scroll}
        alwaysBounceVertical={false}
        contentContainerStyle={styles.narrations}>
        {narrations.map((narration) => (
          <NarrationUnsavedRow
            key={narration.id}
            narration={narration}
            title={`Point ${getPointNumber(game, narration.pointId)}`}
            onPlay={(stop) => stopOthers(narration.id, stop)}
          />
        ))}
      </ScrollView>

      {canTryAgain && (
        <View style={styles.footer}>
          <NarrationMainButton
            testID="narration-try-again"
            label={isTryingAgain ? 'Saving plays' : 'Try again now'}
            icon="refresh"
            isBusy={isTryingAgain}
            disabled={isTryingAgain}
            onPress={() => void tryAgain()}
          />
        </View>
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
    gap: 20,
    paddingTop: 24,
    paddingBottom: 12,
    paddingHorizontal: 24,
  },
  footer: {
    paddingTop: 12,
    paddingHorizontal: 16,
  },
});
