import { NarrationSavedStatus } from '@/components/advancedTracking/NarrationSavedStatus';
import { NarrationUnsavedStatus } from '@/components/advancedTracking/NarrationUnsavedStatus';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';

interface NarrationFinishedStatusProps {
  game: AdvancedTrackedGame;
}

/** What is left to do for the narrated plays of a game that is over, if anything. */
export function NarrationFinishedStatus({ game }: NarrationFinishedStatusProps) {
  return (
    <>
      <NarrationUnsavedStatus game={game} />
      <NarrationSavedStatus game={game} isHiddenWhenClear />
    </>
  );
}
