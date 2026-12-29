import { produce } from 'immer';

import type { CapTimingSettings } from '@/lib/advancedTracking/capUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { generateId } from '@/lib/utils';

import { getHeardRows, type HeardPossession } from './heardPossessions';
import {
  applyNarratedPoint,
  type NarratedEvent,
  type NarrationPlayer,
  type NarrationStep,
} from './narratedEvents';

/** Caps do not change what was heard. */
const NO_CAPS: CapTimingSettings = { softCapAtMinutes: Infinity, hardCapAtMinutes: Infinity };

/** What the possessions will look like once these plays are in the game. */
export function previewHeardPossessions(
  game: AdvancedTrackedGame,
  events: NarratedEvent[],
  activePlayers: NarrationPlayer[],
): HeardPossession[] {
  let steps: NarrationStep[] = [];
  const gameWithPlays = produce(game, (draft) => {
    const input = { events, heldPlay: null, activePlayers, recordingStartedAt: game.updatedAt };
    steps = applyNarratedPoint(draft, input, { newId: generateId, capTiming: NO_CAPS }).steps;
  });
  return getHeardRows(gameWithPlays, steps).filter((row) => row.kind === 'possession');
}
