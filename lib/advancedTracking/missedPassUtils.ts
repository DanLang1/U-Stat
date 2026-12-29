import {
  type AdvancedTouchCorrectionSegment,
  type AdvancedTouchLocator,
  type AdvancedTouchOccurrence,
  findSegmentTouch,
  getAdvancedEligibleParticipantsForActions,
  mapPossessionActions,
} from './advancedTouchCorrectionUtils';
import type { ActionUndoEntry } from './persistenceTypes';
import type { AdvancedTrackedGame, Participant, PlayerRef, ThrowAction } from './types';

/** The touch is the player who threw the missed pass; the participant caught it. */
export type AddMissedPassInput = AdvancedTouchLocator & { participantId: string };

export interface MissedPassResult {
  game: AdvancedTrackedGame;
  undoEntry: ActionUndoEntry;
  /** The play the pass was put in front of. */
  nextActionId: string;
}

/** After the last touch of an open possession, the next pass is recorded, not missed. */
export const canAddPassAfter = (touch: AdvancedTouchOccurrence) =>
  touch.outgoingActionId != null || touch.kind === 'terminal-receiver';

/** The play a pass missed after `touch` goes in front of. */
const getNextActionId = (touch: AdvancedTouchOccurrence) =>
  touch.outgoingActionId ?? touch.incomingActionId;

/**
 * Leaves out the players on either side. A self-pass is legal, but here it is far more likely a
 * wrong tap.
 */
export function getMissedPassCatchers(
  game: AdvancedTrackedGame,
  { point, sideId, touches }: AdvancedTouchCorrectionSegment,
  touch: AdvancedTouchOccurrence,
): Participant[] {
  const touchIndex = touches.findIndex(({ touchId }) => touchId === touch.touchId);
  const nextTouch = touches.at(touchIndex + 1);
  const playersOnField = getAdvancedEligibleParticipantsForActions(game, point, sideId, [
    getNextActionId(touch),
  ]);
  return playersOnField.filter(
    ({ id }) => id !== touch.currentParticipantId && id !== nextTouch?.currentParticipantId,
  );
}

/**
 * Puts a pass after a touch. What that player did next is now done by the catcher, so a missed pass
 * after a goal's scorer makes the catcher the scorer.
 */
export function addMissedPass(
  game: AdvancedTrackedGame,
  input: AddMissedPassInput,
  passId: string,
): MissedPassResult {
  const { segment, touch } = findSegmentTouch(game, input);
  if (!getMissedPassCatchers(game, segment, touch).some(({ id }) => id === input.participantId)) {
    throw new Error(`Participant "${input.participantId}" cannot have caught the missed pass.`);
  }

  const { pointId, possessionId } = input;
  const catcher: PlayerRef = { refType: 'participant', participantId: input.participantId };
  const isLastTouch = touch.outgoingActionId == null;
  const nextActionId = getNextActionId(touch);

  const insertPassBefore = (nextThrow: ThrowAction): ThrowAction[] => {
    const missedPass: ThrowAction = {
      id: passId,
      kind: 'throw',
      sideId: nextThrow.sideId,
      thrower: nextThrow.thrower,
      toPlayer: isLastTouch ? touch.currentRef : catcher,
      result: 'complete',
      recordedAt: nextThrow.recordedAt,
    };
    if (!isLastTouch) return [missedPass, { ...nextThrow, thrower: catcher }];

    const finalThrow = { ...nextThrow, thrower: touch.currentRef, toPlayer: catcher };
    if (nextThrow.details?.type !== 'huck') return [missedPass, finalThrow];
    // The throw that was called a huck is the pass now.
    const { details, ...finalThrowWithoutHuck } = finalThrow;
    return [{ ...missedPass, details }, finalThrowWithoutHuck];
  };

  return {
    game: mapPossessionActions(game, pointId, possessionId, (action) =>
      action.kind === 'throw' && action.id === nextActionId ? insertPassBefore(action) : action,
    ),
    undoEntry: { kind: 'action', pointId, possessionId, actionId: passId },
    nextActionId,
  };
}
