import { hasItems } from '@/lib/utils';

import { getParticipantNameFromRef } from '../participantUtils';
import type {
  AdvancedTrackedGame,
  PointPossession,
  PossessionAction,
  ThrowAction,
  TrackedPoint,
} from '../types';
import {
  applyNarratedPoint,
  getNarratedEndingLabel,
  getOpponentEndingLabel,
  isEndingThrow,
  type NarratedEvent,
  type NarratedPointInput,
  type NarratedPointWriteContext,
  type NarratedPointWriteResult,
  type NarrationStep,
} from './narratedEvents';

/**
 * The goal or throwaway by unknown players that ends our possession while its recording is still
 * being read, so the game can go on.
 */
export interface StandInEnding {
  pointId: string;
  throwId: string;
  /** Null when we knew who had the disc. */
  pickupId: string | null;
}

const hasAction = ({ actions }: PointPossession, actionId: string) =>
  actions.some(({ id }) => id === actionId);

/** False once the user has undone it. */
export function isStandInInGame(
  game: AdvancedTrackedGame,
  { pointId, throwId }: StandInEnding,
): boolean {
  const point = game.points.find(({ id }) => id === pointId);
  return point != null && point.possessions.some((possession) => hasAction(possession, throwId));
}

/**
 * Puts the plays of a recording in the game where their stand-in is. Once the game has gone on, how
 * the possession ended stays as the user tapped it, whatever was heard.
 */
export function replaceStandIn(
  game: AdvancedTrackedGame,
  standIn: StandInEnding,
  input: Omit<NarratedPointInput, 'tappedEnding'>,
  ctx: NarratedPointWriteContext,
): NarratedPointWriteResult {
  const pointIndex = game.points.findIndex(({ id }) => id === standIn.pointId);
  const point = game.points[pointIndex];
  const { ending, before, stoppagesAfter, after } = splitAtStandIn(point, standIn);

  const isGoal = ending.result === 'goal';
  const hasGoneOn = isGoal || hasItems(stoppagesAfter) || hasItems(after);
  if (!hasGoneOn) {
    point.possessions = before;
    return applyNarratedPoint(game, input, ctx);
  }

  const { ourEvents, opponentEvents } = splitAfterOurLastPlay(input.events);
  // Plays can only be added to the end of a game whose clock is running.
  const unfinishedPoint: TrackedPoint = {
    ...point,
    possessions: before,
    transitionsAfter: undefined,
  };
  const unfinishedGame: AdvancedTrackedGame = {
    ...game,
    points: [...game.points.slice(0, pointIndex), unfinishedPoint],
    gameClockPauses: undefined,
    gameTransitions: undefined,
  };
  const { steps, ...result } = applyNarratedPoint(
    unfinishedGame,
    {
      ...input,
      events: isGoal ? input.events : ourEvents,
      tappedEnding: { kind: isGoal ? 'goal' : 'turnover', at: ending.recordedAt },
    },
    ctx,
  );
  unfinishedPoint.possessions.at(-1)?.actions.push(...stoppagesAfter);
  point.possessions = [...unfinishedPoint.possessions, ...after];

  const opponentSteps = isGoal ? [] : rejectOpponentPlay(game, opponentEvents, after[0]);
  // The tap already started a halftime break, which can be over by now.
  return { ...result, steps: [...steps, ...opponentSteps], isHalftimeBreakActive: false };
}

interface SplitPoint {
  ending: ThrowAction & { recordedAt: number };
  before: PointPossession[];
  /** Until the next pickup, a stoppage is kept in the possession that just ended. */
  stoppagesAfter: PossessionAction[];
  after: PointPossession[];
}

function splitAtStandIn(
  { possessions }: TrackedPoint,
  { throwId, pickupId }: StandInEnding,
): SplitPoint {
  const possessionIndex = possessions.findIndex((possession) => hasAction(possession, throwId));
  const possession = possessions[possessionIndex];
  const { actions } = possession;
  const endingIndex = actions.findIndex(({ id }) => id === throwId);
  const ending = actions[endingIndex];
  if (ending.kind !== 'throw' || ending.recordedAt == null) {
    throw new Error(`Stand-in "${throwId}" is not a throw with a time.`);
  }
  const standInStart =
    pickupId == null ? endingIndex : actions.findIndex(({ id }) => id === pickupId);

  return {
    ending: { ...ending, recordedAt: ending.recordedAt },
    before: [
      ...possessions.slice(0, possessionIndex),
      { ...possession, actions: actions.slice(0, standInStart) },
    ].filter((earlier) => hasItems(earlier.actions)),
    stoppagesAfter: actions.slice(endingIndex + 1),
    after: possessions.slice(possessionIndex + 1),
  };
}

function splitAfterOurLastPlay(events: NarratedEvent[]) {
  const lastIndex = events.findLastIndex(({ side }) => side === 'us');
  return { ourEvents: events.slice(0, lastIndex + 1), opponentEvents: events.slice(lastIndex + 1) };
}

/** The user taps what the opponent did next, so what was said about it needs a look if it differs. */
function rejectOpponentPlay(
  game: AdvancedTrackedGame,
  events: NarratedEvent[],
  tappedPossession: PointPossession | undefined,
): NarrationStep[] {
  const tappedEnding = tappedPossession?.actions.find(isEndingThrow);
  const tappedLabel =
    tappedEnding == null
      ? null
      : getOpponentEndingLabel(tappedEnding, (ref) =>
          getParticipantNameFromRef(ref ?? undefined, game.participants),
        );

  return events.flatMap((event): NarrationStep[] => {
    const label = getNarratedEndingLabel(event);
    if (label == null || label === tappedLabel) return [];
    const note =
      tappedLabel == null
        ? 'Not added, since the game had moved on'
        : `You tapped "${tappedLabel}"`;
    return [{ kind: 'rejected', label, note, saidAtSeconds: event.atSeconds, actionId: null }];
  });
}
