import { NarrationSavedStatus } from '@/components/advancedTracking/NarrationSavedStatus';
import { NarrationScoreQuestion } from '@/components/advancedTracking/NarrationScoreQuestion';
import { NarrationUnreadStatus } from '@/components/advancedTracking/NarrationUnreadStatus';
import { useOpenDisagreement } from '@/hooks/advancedTracking/useOpenDisagreement';
import { useUnreadNarrations } from '@/hooks/advancedTracking/useUnreadNarrations';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';

interface NarrationStatusProps {
  game: AdvancedTrackedGame;
}

/** A question that can only be answered now comes first, then an unread point, then the plays. */
export function NarrationStatus({ game }: NarrationStatusProps) {
  const { finished } = useUnreadNarrations(game);
  const openDisagreement = useOpenDisagreement(game);
  if (openDisagreement != null) return <NarrationScoreQuestion {...openDisagreement} />;
  if (finished.length === 0) return <NarrationSavedStatus game={game} />;

  const [narration] = finished;
  const pointNumber = game.points.findIndex(({ id }) => id === narration.pointId) + 1;
  return <NarrationUnreadStatus narration={narration} finishedPointNumber={pointNumber} />;
}
