import { useState } from 'react';
import { Modal } from 'react-native';

import { NarrationPlaysSheet } from '@/components/advancedTracking/NarrationPlaysSheet';
import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import { getStepsInGame } from '@/lib/advancedTracking/narration/heardPossessions';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';
import {
  countPlaysToCheck,
  type ReadNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationSavedStatusProps {
  game: AdvancedTrackedGame;
  /** Leaves out the bar when there are no plays to check. */
  isHiddenWhenClear?: boolean;
}

/** The plays put in this game since the user last checked them. */
export function NarrationSavedStatus({
  game,
  isHiddenWhenClear = false,
}: NarrationSavedStatusProps) {
  const { readNarrations, clearReadNarrations } = useTrackedPendingNarrationsStore();
  const [isCheckingPlays, setIsCheckingPlays] = useState(false);

  const narrations = readNarrations
    .filter(({ pointId }) => game.points.some((point) => point.id === pointId))
    .map((narration) => ({ ...narration, steps: getStepsInGame(game, narration.steps) }))
    .filter(({ steps }) => hasItems(steps));
  if (narrations.length === 0) return null;

  const isClear = narrations.every((narration) => countPlaysToCheck(narration) === 0);
  const label = getLabel(narrations);
  // Fixing the last play to check should not close the list.
  if (isHiddenWhenClear && isClear && !isCheckingPlays) return null;

  return (
    <>
      <NarrationStatusBar
        kind={isClear ? 'done' : 'warning'}
        label={label}
        onPress={() => setIsCheckingPlays(true)}
      />
      <Modal
        visible={isCheckingPlays}
        transparent
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={() => setIsCheckingPlays(false)}>
        <NarrationPlaysSheet
          game={game}
          narrations={narrations}
          caption={label}
          onDismiss={() => setIsCheckingPlays(false)}
          onDone={() => {
            setIsCheckingPlays(false);
            clearReadNarrations(game.id);
          }}
        />
      </Modal>
    </>
  );
}

function getLabel(narrations: ReadNarration[]): string {
  const toCheckCount = narrations.reduce(
    (count, narration) => count + countPlaysToCheck(narration),
    0,
  );
  return toCheckCount > 0 ? `${toCheckCount} to check` : 'Plays saved';
}
