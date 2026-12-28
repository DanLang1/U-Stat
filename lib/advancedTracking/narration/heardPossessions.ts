import { getParticipantNameFromRef } from '../participantUtils';
import type { AdvancedTrackedGame, PlayerRef, PointPossession, PossessionAction } from '../types';
import { getEndingLabel, isEndingThrow, type NarrationStep, withHuck } from './narratedEvents';

/** A player or a result in a possession. */
export interface HeardText {
  text: string;
  /** Null when its play is not from this recording, such as a pass the user added. */
  saidAtSeconds: number | null;
  needsCheck: boolean;
}

export interface HeardEnding extends HeardText {
  tone: 'success' | 'danger' | 'muted';
}

/** A possession as it is in the game now, with all its plays, even ones from another recording. */
export interface HeardPossession {
  kind: 'possession';
  possessionId: string;
  /** Null while the possession is still open. */
  ending: HeardEnding | null;
  /** Our players in the order the disc went to them; empty for an opponent possession. */
  players: HeardText[];
  /** What was heard and why it needs a look, for each unclear play. */
  notes: string[];
}

interface RejectedPlay {
  kind: 'rejected';
  step: NarrationStep;
}

export type HeardRow = HeardPossession | RejectedPlay;

/** Leaves out plays the user has undone or removed since. */
export function getStepsInGame(game: AdvancedTrackedGame, steps: NarrationStep[]): NarrationStep[] {
  const actionIds = new Set(
    game.points.flatMap(({ possessions }) =>
      possessions.flatMap(({ actions }) => actions.map(({ id }) => id)),
    ),
  );
  return steps.filter(({ actionId }) => actionId == null || actionIds.has(actionId));
}

/** One row for each possession the recording has a play in, and one for each rejected play. */
export function getHeardRows(game: AdvancedTrackedGame, steps: NarrationStep[]): HeardRow[] {
  const possessions = game.points.flatMap((point) => point.possessions);
  const addedIds = new Set<string>();

  return steps.flatMap((step): HeardRow[] => {
    if (step.actionId == null) return [{ kind: 'rejected', step }];

    const possession = possessions.find(({ actions }) =>
      actions.some(({ id }) => id === step.actionId),
    );
    if (possession == null || addedIds.has(possession.id)) return [];
    addedIds.add(possession.id);
    return [describePossession(game, possession, steps)];
  });
}

function describePossession(
  game: AdvancedTrackedGame,
  { id, sideId, actions }: PointPossession,
  steps: NarrationStep[],
): HeardPossession {
  const isOurs = sideId === game.focusSideId;
  const nameOf = (ref: PlayerRef | null) =>
    getParticipantNameFromRef(ref ?? undefined, game.participants);
  const getSteps = (action: PossessionAction) =>
    steps.filter(({ actionId }) => actionId === action.id);

  const describePlayers = (): HeardText[] =>
    actions.flatMap((action) => {
      const player = getNextHolder(action);
      if (player == null) return [];
      const playerSteps = getSteps(action);
      return {
        text: withHuck(nameOf(player), isHuckPass(action)),
        saidAtSeconds: playerSteps[0]?.saidAtSeconds ?? null,
        needsCheck: playerSteps.some(isUnclear),
      };
    });

  const describeEnding = (): HeardEnding | null => {
    const ending = actions.find(isEndingThrow);
    if (ending == null) return null;
    const endingSteps = getSteps(ending);
    return {
      text: getEndingLabel(ending, isOurs, nameOf),
      // A pass heard as caught and then as dropped is one throw, said twice.
      saidAtSeconds: endingSteps.at(-1)?.saidAtSeconds ?? null,
      needsCheck: endingSteps.some(isUnclear),
      tone: getTone(isOurs, ending.result === 'goal'),
    };
  };

  return {
    kind: 'possession',
    possessionId: id,
    ending: describeEnding(),
    players: isOurs ? describePlayers() : [],
    // The game does not keep who a throwaway was meant for, so notes quote the recording.
    notes: actions
      .flatMap(getSteps)
      .filter(isUnclear)
      .map(({ label, note }) => `${label}: ${note}`),
  };
}

function getNextHolder(action: PossessionAction): PlayerRef | undefined {
  if (action.kind === 'disc_pickup') return action.player;
  return action.kind === 'throw' ? action.toPlayer : undefined;
}

const isHuckPass = (action: PossessionAction) =>
  action.kind === 'throw' && action.result === 'complete' && action.details?.type === 'huck';

const isUnclear = ({ note }: NarrationStep) => note != null;

function getTone(isOurs: boolean, isGoal: boolean): HeardEnding['tone'] {
  if (!isOurs) return 'muted';
  return isGoal ? 'success' : 'danger';
}
