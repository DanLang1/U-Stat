import { useState } from 'react';
import { Modal } from 'react-native';

import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import { NarrationUnsavedSheet } from '@/components/advancedTracking/NarrationUnsavedSheet';
import { useUnreadNarrations } from '@/hooks/advancedTracking/useUnreadNarrations';
import { getPointNumber } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';
import {
  getNarrationReading,
  getUnreadMessage,
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationUnsavedStatusProps {
  game: AdvancedTrackedGame;
}

/** Says why narrated plays are not in the game yet, or which points miss theirs. */
export function NarrationUnsavedStatus({ game }: NarrationUnsavedStatusProps) {
  const { readings } = useTrackedPendingNarrationsStore();
  const { current, finished } = useUnreadNarrations(game);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const narrations = current == null ? finished : [...finished, current];
  if (!hasItems(narrations)) return null;

  const unsavedLabel =
    current == null
      ? getMissingPlaysLabel(game, finished)
      : getUnreadMessage(getNarrationReading(readings, current.id));
  const savingNarration = narrations.find(
    ({ id }) => getNarrationReading(readings, id).phase === 'reading',
  );

  return (
    <>
      {savingNarration != null ? (
        <NarrationStatusBar
          kind="busy"
          label={`Saving plays from point ${getPointNumber(game, savingNarration.pointId)}`}
        />
      ) : (
        <NarrationStatusBar
          kind="warning"
          label={unsavedLabel}
          onPress={() => setIsSheetOpen(true)}
        />
      )}
      <Modal
        visible={isSheetOpen}
        transparent
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={() => setIsSheetOpen(false)}>
        <NarrationUnsavedSheet
          game={game}
          narrations={narrations}
          onDismiss={() => setIsSheetOpen(false)}
        />
      </Modal>
    </>
  );
}

function getMissingPlaysLabel(game: AdvancedTrackedGame, narrations: PendingNarration[]): string {
  const pointIds = [...new Set(narrations.map(({ pointId }) => pointId))];
  return pointIds.length === 1
    ? `Point ${getPointNumber(game, pointIds[0])}'s plays aren't saved yet`
    : `Plays from ${pointIds.length} points aren't saved yet`;
}
