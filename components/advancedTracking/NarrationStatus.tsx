import { NarrationSavedStatus } from '@/components/advancedTracking/NarrationSavedStatus';
import { NarrationUnreadStatus } from '@/components/advancedTracking/NarrationUnreadStatus';
import { useUnreadNarrations } from '@/hooks/advancedTracking/useUnreadNarrations';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';

interface NarrationStatusProps {
  game: AdvancedTrackedGame;
}

/** Shows an earlier point that is not read yet, or else the plays that are. */
export function NarrationStatus({ game }: NarrationStatusProps) {
  const { finished } = useUnreadNarrations(game);
  if (finished.length === 0) return <NarrationSavedStatus game={game} />;

  const [narration] = finished;
  const pointNumber = game.points.findIndex(({ id }) => id === narration.pointId) + 1;
  return <NarrationUnreadStatus narration={narration} finishedPointNumber={pointNumber} />;
}
