import { hasItems } from '@/lib/utils';

import { getLivePlayState } from '../livePlayState';
import { getParticipantNameFromRef } from '../participantUtils';
import type {
  AdvancedTrackedGame,
  PlayerRef,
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
  type NarratedPlays,
  type NarratedPointWriteContext,
  type NarratedPointWriteResult,
  type NarrationStep,
  splitAfterOurLastPlay,
  type TappedEnding,
} from './narratedEvents';

/**
 * The goal, throwaway or pass by unknown players that is in the game while a recording is still
 * being read, so the game can go on. With a pass, we still have the disc.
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
 * Puts the plays of a recording in the game where their stand-in is. Who has the disc after them
 * stays as the user tapped it, whatever was heard.
 */
export function replaceStandIn(
  game: AdvancedTrackedGame,
  standIn: StandInEnding,
  plays: NarratedPlays,
  ctx: NarratedPointWriteContext,
): NarratedPointWriteResult {
  const pointIndex = game.points.findIndex(({ id }) => id === standIn.pointId);
  const point = game.points[pointIndex];
  const { ending, before, actionsAfter, after } = splitAtStandIn(point, standIn);

  const isGoal = ending.result === 'goal';
  const isFinished = game.status !== 'in_progress';
  const hasGoneOn = isGoal || isFinished || hasItems(actionsAfter) || hasItems(after);
  const tappedEnding = getTappedEnding(ending, hasGoneOn);
  const isTurnover = tappedEnding.kind === 'turnover';
  if (!hasGoneOn) {
    point.possessions = before;
    return applyNarratedPoint(game, { ...plays, tappedEnding }, ctx);
  }

  const { ourEvents, opponentEvents } = splitAfterOurLastPlay(plays.events);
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
    { ...plays, events: isTurnover ? ourEvents : plays.events, tappedEnding },
    ctx,
  );
  const holder = getLivePlayState(unfinishedGame).holderFor(game.focusSideId);
  if (holder != null) nameNextThrower(actionsAfter, holder);
  unfinishedPoint.possessions.at(-1)?.actions.push(...actionsAfter);
  point.possessions = [...unfinishedPoint.possessions, ...after];

  const opponentSteps = isTurnover ? rejectOpponentPlay(game, opponentEvents, after[0]) : [];
  return {
    ...result,
    steps: [...steps, ...opponentSteps],
    disagreement: isGoal ? result.disagreement : null,
    // The tap already started a halftime break, which can be over by now.
    isHalftimeBreakActive: false,
  };
}

function getTappedEnding(
  { result, recordedAt: at, toPlayer }: SplitPoint['ending'],
  hasGoneOn: boolean,
): TappedEnding {
  if (result === 'complete') {
    return { kind: 'possession', at, holder: toPlayer ?? { refType: 'unknown' } };
  }
  return { kind: result === 'goal' ? 'goal' : 'turnover', at, hasGoneOn };
}

/** Whoever has the disc after a recording made the throw that follows it. */
function nameNextThrower(actionsAfter: PossessionAction[], holder: PlayerRef) {
  const nextPlay = actionsAfter.find(({ kind }) => kind !== 'stoppage');
  if (nextPlay?.kind === 'throw' && nextPlay.thrower.refType === 'unknown') {
    nextPlay.thrower = holder;
  }
}

interface SplitPoint {
  ending: ThrowAction & { recordedAt: number };
  before: PointPossession[];
  /**
   * The rest of the same possession. Once that has ended, these are stoppages, which are kept in it
   * until the next pickup.
   */
  actionsAfter: PossessionAction[];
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
    actionsAfter: actions.slice(endingIndex + 1),
    after: possessions.slice(possessionIndex + 1),
  };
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
