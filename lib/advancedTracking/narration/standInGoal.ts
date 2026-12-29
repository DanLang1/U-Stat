import { removeActionById } from '../gameMutations';
import type { AdvancedTrackedGame, TrackedPoint } from '../types';
import {
  applyNarratedPoint,
  type NarratedPointInput,
  type NarratedPointWriteContext,
  type NarratedPointWriteResult,
} from './narratedEvents';

/**
 * The goal by unknown players that ends a point while its recording is still being read, so the
 * game can go on.
 */
export interface StandInGoal {
  pointId: string;
  goalId: string;
  /** Null when we knew who had the disc. */
  pickupId: string | null;
}

const findPossessionWith = (point: TrackedPoint, actionId: string) =>
  point.possessions.find(({ actions }) => actions.some(({ id }) => id === actionId));

/** False once the user has undone it. */
export function isStandInGoalInGame(
  game: AdvancedTrackedGame,
  { pointId, goalId }: StandInGoal,
): boolean {
  const point = game.points.find(({ id }) => id === pointId);
  return point != null && findPossessionWith(point, goalId) != null;
}

/** Puts the plays of a recording in its point, in place of the goal that stood in for them. */
export function replaceStandInGoal(
  game: AdvancedTrackedGame,
  { pointId, goalId, pickupId }: StandInGoal,
  input: Omit<NarratedPointInput, 'heldPlay' | 'scoredAt'>,
  ctx: NarratedPointWriteContext,
): NarratedPointWriteResult {
  const pointIndex = game.points.findIndex(({ id }) => id === pointId);
  const point = game.points[pointIndex];
  const goal = point.possessions.flatMap(({ actions }) => actions).find(({ id }) => id === goalId);
  if (goal?.recordedAt == null) throw new Error(`No stand-in goal "${goalId}".`);

  // Plays can only be added to the last point of a game whose clock is running.
  const unfinishedPoint: TrackedPoint = { ...point, transitionsAfter: undefined };
  const unfinishedGame: AdvancedTrackedGame = {
    ...game,
    points: [...game.points.slice(0, pointIndex), unfinishedPoint],
    gameClockPauses: undefined,
    gameTransitions: undefined,
  };
  for (const actionId of [goalId, pickupId]) {
    if (actionId == null) continue;
    const possession = findPossessionWith(unfinishedPoint, actionId);
    if (possession == null) continue;
    removeActionById(unfinishedGame, pointId, possession.id, actionId);
  }

  const result = applyNarratedPoint(
    unfinishedGame,
    { ...input, heldPlay: null, scoredAt: goal.recordedAt },
    ctx,
  );
  point.possessions = unfinishedPoint.possessions;
  return result;
}
