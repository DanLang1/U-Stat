import { NarrationSavedStatus } from '@/components/advancedTracking/NarrationSavedStatus';
import { NarrationScoreQuestion } from '@/components/advancedTracking/NarrationScoreQuestion';
import { NarrationUnsavedStatus } from '@/components/advancedTracking/NarrationUnsavedStatus';
import { useOpenDisagreement } from '@/hooks/advancedTracking/useOpenDisagreement';
import { useUnreadNarrations } from '@/hooks/advancedTracking/useUnreadNarrations';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';

interface NarrationStatusProps {
  game: AdvancedTrackedGame;
}

/** A question that can only be answered now comes first, then unread points, then the plays. */
export function NarrationStatus({ game }: NarrationStatusProps) {
  const { finished } = useUnreadNarrations(game);
  const openDisagreement = useOpenDisagreement(game);
  if (openDisagreement != null) return <NarrationScoreQuestion {...openDisagreement} />;
  if (hasItems(finished)) return <NarrationUnsavedStatus game={game} />;
  return <NarrationSavedStatus game={game} />;
}
