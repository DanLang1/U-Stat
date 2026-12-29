import { isStandInGoalInGame } from '@/lib/advancedTracking/narration/standInGoal';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  getNarrationReading,
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

interface UnreadNarrations {
  /** The current point cannot go on until this one is read, or the user taps how it ended. */
  current: PendingNarration | null;
  /** The game went on without the plays in these. */
  finished: PendingNarration[];
}

/** The recordings whose plays the live game does not have yet. */
export function useUnreadNarrations(game: AdvancedTrackedGame | undefined): UnreadNarrations {
  const { pendingNarrations, readings } = useTrackedPendingNarrationsStore();
  if (game == null) return { current: null, finished: [] };

  const hasGoneOn = ({ standInGoal }: PendingNarration) =>
    standInGoal != null && isStandInGoalInGame(game, standInGoal);
  const unread = pendingNarrations.filter(
    ({ id }) => getNarrationReading(readings, id).phase !== 'saving',
  );
  const currentPointId = game.points.at(-1)?.id;

  return {
    current:
      unread.find((narration) => narration.pointId === currentPointId && !hasGoneOn(narration)) ??
      null,
    finished: unread.filter(hasGoneOn),
  };
}
