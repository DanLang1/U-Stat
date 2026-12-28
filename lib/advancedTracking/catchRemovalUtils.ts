import {
  type AdvancedTouchCorrectionSegment,
  type AdvancedTouchLocator,
  type AdvancedTouchOccurrence,
  findSegmentTouch,
  mapPossessionActions,
} from './advancedTouchCorrectionUtils';
import { getActiveLineIds } from './lineup';
import {
  type AdvancedTrackedGame,
  type DiscPickupAction,
  getEligibleThrowTypes,
  type PlayerRef,
  type ThrowAction,
} from './types';

export type RemoveCatchInput = AdvancedTouchLocator & {
  /** Who the user saw there; null when unknown. */
  participantId: string | null;
};

interface CatchRemoval {
  removedActionId: string;
  /** The play on the other side of the catch, which takes over from the removed one. */
  keptAction: DiscPickupAction | ThrowAction;
}

function getThrow({ possession }: AdvancedTouchCorrectionSegment, actionId: string): ThrowAction {
  const action = possession.actions.find(({ id }) => id === actionId);
  if (action?.kind !== 'throw') throw new Error(`Action "${actionId}" is not a throw.`);
  return action;
}

function getPickup(
  { possession }: AdvancedTouchCorrectionSegment,
  actionId: string,
): DiscPickupAction {
  const action = possession.actions.find(({ id }) => id === actionId);
  if (action?.kind !== 'disc_pickup') throw new Error(`Action "${actionId}" is not a pickup.`);
  return action;
}

/** The second throw keeps its result, and is made by whoever made the first. */
function mergeThrows(first: ThrowAction, second: ThrowAction, receiver?: PlayerRef): ThrowAction {
  const { details: _details, toPlayer: _toPlayer, ...result } = second;
  const eligibleTypes = getEligibleThrowTypes(second.result);
  const details = [first.details, second.details].find(
    (candidate) => candidate != null && eligibleTypes.includes(candidate.type),
  );
  return {
    ...result,
    thrower: first.thrower,
    ...(receiver == null ? {} : { toPlayer: receiver }),
    ...(details == null ? {} : { details }),
  };
}

function planCatchRemoval(
  segment: AdvancedTouchCorrectionSegment,
  touch: AdvancedTouchOccurrence,
): CatchRemoval | null {
  const touchIndex = segment.touches.findIndex(({ touchId }) => touchId === touch.touchId);
  const previousTouch = segment.touches[touchIndex - 1];
  const nextTouch = segment.touches[touchIndex + 1];

  if (touch.kind === 'pickup') {
    if (nextTouch?.kind !== 'pass-receiver') return null;
    return {
      removedActionId: nextTouch.incomingActionId,
      keptAction: { ...getPickup(segment, touch.incomingActionId), player: nextTouch.currentRef },
    };
  }

  const incomingThrow = getThrow(segment, touch.incomingActionId);
  if (touch.outgoingActionId != null) {
    const outgoingThrow = getThrow(segment, touch.outgoingActionId);
    return {
      removedActionId: incomingThrow.id,
      keptAction: mergeThrows(incomingThrow, outgoingThrow, outgoingThrow.toPlayer),
    };
  }

  // The result moves back to the player before, who must have caught a pass to score or drop it.
  if (previousTouch?.kind !== 'pass-receiver') return null;
  const previousThrow = getThrow(segment, previousTouch.incomingActionId);
  // A huck label described the throw to the removed player; a backfield one describes the turnover.
  const { details, ...unlabeledThrow } = incomingThrow;
  const result = details?.type === 'huck' ? unlabeledThrow : incomingThrow;
  return {
    removedActionId: previousThrow.id,
    keptAction: mergeThrows(previousThrow, result, previousThrow.toPlayer),
  };
}

const getParticipantId = (ref: PlayerRef | undefined) =>
  ref?.refType === 'participant' ? ref.participantId : null;

/**
 * Rules out players who were off the field, and self-passes: those are legal, but here one is
 * nearly always left over from a give-and-go.
 */
function isPossiblePlay(
  { point, sideId }: AdvancedTouchCorrectionSegment,
  action: CatchRemoval['keptAction'],
): boolean {
  const refs = action.kind === 'throw' ? [action.thrower, action.toPlayer] : [action.player];
  const participantIds = refs.map(getParticipantId).filter((id) => id != null);
  const activeIds = getActiveLineIds(point, sideId, action.id);
  return (
    new Set(participantIds).size === participantIds.length &&
    participantIds.every((id) => activeIds.includes(id))
  );
}

function getPossibleRemoval(
  segment: AdvancedTouchCorrectionSegment,
  touch: AdvancedTouchOccurrence,
): CatchRemoval | null {
  const removal = planCatchRemoval(segment, touch);
  return removal != null && isPossiblePlay(segment, removal.keptAction) ? removal : null;
}

export const canRemoveCatch = (
  segment: AdvancedTouchCorrectionSegment,
  touch: AdvancedTouchOccurrence,
) => getPossibleRemoval(segment, touch) != null;

export interface CatchRemovalResult {
  game: AdvancedTrackedGame;
  removedActionId: string;
}

/** Takes a touch out of its chain, so the plays before and after it become one. */
export function removeCatch(
  game: AdvancedTrackedGame,
  input: RemoveCatchInput,
): CatchRemovalResult {
  const { segment, touch } = findSegmentTouch(game, input);
  // Trying again after a failed save finds a neighbor there, because the live game already changed.
  if (touch.currentParticipantId !== input.participantId) {
    throw new Error(`Touch "${input.touchId}" belongs to another player.`);
  }
  const removal = getPossibleRemoval(segment, touch);
  if (removal == null) throw new Error(`Touch "${input.touchId}" cannot be removed.`);

  const { removedActionId, keptAction } = removal;
  return {
    game: mapPossessionActions(game, input.pointId, input.possessionId, (action) => {
      if (action.id === removedActionId) return [];
      return action.id === keptAction.id ? keptAction : action;
    }),
    removedActionId,
  };
}
