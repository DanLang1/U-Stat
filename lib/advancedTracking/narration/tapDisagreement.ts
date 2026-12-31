import { hasItems } from '@/lib/utils';

import { getLivePlayState } from '../livePlayState';
import type { AdvancedTrackingUndoEntry } from '../persistenceTypes';
import type { AdvancedTrackedGame } from '../types';
import type { TapDisagreement } from './narratedEvents';

/** Only until the game goes on, because changing how the possession ended would undo what followed. */
export function canSettleDisagreement(
  game: AdvancedTrackedGame,
  lastUndoEntry: AdvancedTrackingUndoEntry | undefined,
  { addedActionIds }: TapDisagreement,
): boolean {
  const { point, possession, isPlayPaused } = getLivePlayState(game);
  const tappedActionId = addedActionIds.at(-1);
  const isLastAction = possession?.actions.at(-1)?.id === tappedActionId;
  const isLastOperation =
    lastUndoEntry?.kind === 'action' && lastUndoEntry.actionId === tappedActionId;
  const hasTimeoutSince = hasItems(point?.transitionsAfter);
  return isLastAction && isLastOperation && !hasTimeoutSince && !isPlayPaused;
}
