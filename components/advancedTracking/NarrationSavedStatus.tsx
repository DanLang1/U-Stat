import { useState } from 'react';
import { Modal } from 'react-native';

import { NarrationPlaysSheet } from '@/components/advancedTracking/NarrationPlaysSheet';
import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import { getStepsInGame } from '@/lib/advancedTracking/narration/heardPossessions';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems, pluralize } from '@/lib/utils';
import {
  countPlaysToCheck,
  type ReadNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationSavedStatusProps {
  game: AdvancedTrackedGame;
}

/** The plays put in this game since the user last checked them. */
export function NarrationSavedStatus({ game }: NarrationSavedStatusProps) {
  const { readNarrations, clearReadNarrations } = useTrackedPendingNarrationsStore();
  const [isCheckingPlays, setIsCheckingPlays] = useState(false);

  const narrations = readNarrations
    .filter(({ pointId }) => game.points.some((point) => point.id === pointId))
    .map((narration) => ({ ...narration, steps: getStepsInGame(game, narration.steps) }))
    .filter(({ steps }) => hasItems(steps));
  if (narrations.length === 0) return null;

  const isClear = narrations.every((narration) => countPlaysToCheck(narration) === 0);
  const label = getLabel(narrations);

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
            clearReadNarrations();
          }}
        />
      </Modal>
    </>
  );
}

function getLabel(narrations: ReadNarration[]): string {
  const steps = narrations.flatMap((narration) => narration.steps);
  const toCheckCount = narrations.reduce(
    (count, narration) => count + countPlaysToCheck(narration),
    0,
  );
  if (toCheckCount > 0) return `${toCheckCount} to check`;
  return `${steps.length} ${pluralize(steps.length, 'play', 'plays')} saved`;
}
