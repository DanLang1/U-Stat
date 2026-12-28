import {
  type CaptureIntent,
  type CaptureIntentRejection,
  planCaptureIntent,
} from '@/lib/advancedTracking/captureIntentUtils';
import { applyCapture, applyThrowType } from '@/lib/advancedTracking/captureWrites';
import { type CapTimingSettings } from '@/lib/advancedTracking/capUtils';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import { isSamePlayerRef } from '@/lib/advancedTracking/participantUtils';
import type { ActionUndoEntry } from '@/lib/advancedTracking/persistenceTypes';
import {
  type AdvancedTrackedGame,
  getEligibleThrowTypes,
  type PlayerRef,
  type PossessionAction,
  THROW_RESULT_SPECS,
  THROW_RESULTS,
  type ThrowAction,
  type ThrowResult,
} from '@/lib/advancedTracking/types';
import { assertNever } from '@/lib/utils';

/** The API keeps its own copy in `play_results.txt`; a test compares the two. */
export const NARRATED_RESULTS = ['pickup', 'fifty-fifty', ...THROW_RESULTS] as const;

type NarratedResult = (typeof NARRATED_RESULTS)[number];

type EndingThrow = ThrowAction & { result: Exclude<ThrowResult, 'complete'> };

/** Whether it ends its possession. */
export const isEndingThrow = (action: PossessionAction): action is EndingThrow =>
  action.kind === 'throw' && action.result !== 'complete';

/** Names are our players. */
export interface NarratedEvent {
  /** The team that had the disc. */
  side: 'us' | 'opponent';
  result: NarratedResult;
  /** Who had the disc, or picked it up, when our team has it. */
  thrower: string | null;
  receiver: string | null;
  defender: string | null;
  huck: boolean;
  confidence: 'high' | 'low';
  note: string | null;
  atSeconds: number;
}

export interface NarrationPlayer {
  id: string;
  name: string;
}

type NarrationStepKind =
  | 'recorded'
  /** An event nobody narrated that the game needs before the next narrated one. */
  | 'added'
  | 'rejected';

export interface NarrationStep {
  kind: NarrationStepKind;
  label: string;
  /** Why the step needs a look; null when it was heard clearly and fits the game. */
  note: string | null;
  /** Where in the recording it was said; null for the held play, which was tapped. */
  saidAtSeconds: number | null;
  /** The action it became in the game; null for a rejected one. */
  actionId: string | null;
}

export type HeldPlayIntent = Extract<
  CaptureIntent,
  { kind: 'block' | 'anonymous-opponent-goal' | 'anonymous-opponent-turnover' }
>;

/** What the user tapped while the recording before it was still being read. */
export interface HeldPlay {
  intent: HeldPlayIntent;
  tappedAt: number;
}

export interface NarratedPointInput {
  events: NarratedEvent[];
  /** Goes into the game after the events. */
  heldPlay: HeldPlay | null;
  /** The players on the field, by the names the server was given. */
  activePlayers: NarrationPlayer[];
  /** When the recording started (ms epoch); event times are offsets from it. */
  recordingStartedAt: number;
}

export interface NarratedPointWriteContext {
  newId: () => string;
  capTiming: CapTimingSettings;
}

export interface NarratedPointWriteResult {
  steps: NarrationStep[];
  undoEntries: ActionUndoEntry[];
  isHalftimeBreakActive: boolean;
}

const REJECTION_NOTES: Record<CaptureIntentRejection, string> = {
  'point-not-started': 'The point has not started',
  'point-over': 'The point is already over',
  'play-paused': 'Play is paused',
  'possession-over': 'The opponent does not have the disc',
  'holder-required': 'Nobody on that team has the disc',
  'no-caught-pass': 'There is no caught pass to change',
};

const MISSING_PLAYER_NOTE = 'Player not named or not on the field';
const MISSING_THROWER_NOTE = 'Not clear who threw it';

function getThrowResult(result: NarratedResult): ThrowResult | null {
  if (result === 'pickup') return null;
  return result === 'fifty-fifty' ? 'drop' : result;
}

export function getHeldPlayLabel({ intent }: HeldPlay, players: NarrationPlayer[]): string {
  switch (intent.kind) {
    case 'anonymous-opponent-goal':
      return 'Opponent goal';
    case 'anonymous-opponent-turnover':
      return 'Opponent turnover';
    case 'block': {
      const { defender } = intent;
      const player =
        defender?.refType === 'participant'
          ? players.find(({ id }) => id === defender.participantId)
          : null;
      return `${player?.name ?? 'Unknown'} block`;
    }
    default:
      return assertNever(intent, 'Unsupported held play');
  }
}

type NameOf = (ref: PlayerRef | null) => string;

export const withHuck = (label: string, isHuck: boolean) => (isHuck ? `${label} (huck)` : label);

interface NarratedPlay {
  label: string;
  /** Null when the play needs a player who was not named. */
  intent: CaptureIntent | null;
}

function planOurPlay(
  result: NarratedResult,
  thrower: PlayerRef,
  receiver: PlayerRef | null,
  nameOf: NameOf,
): NarratedPlay {
  const throwerName = nameOf(thrower);
  const receiverName = nameOf(receiver);
  const pass = `${throwerName} → ${receiverName}`;

  switch (result) {
    case 'pickup':
      return { label: `${throwerName} picks up`, intent: { kind: 'pickup', player: thrower } };
    case 'complete':
      return { label: pass, intent: receiver && { kind: 'pass', receiver } };
    case 'goal':
      return { label: `Goal: ${pass}`, intent: receiver && { kind: 'goal', scorer: receiver } };
    case 'drop':
      return { label: `${receiverName} drops it`, intent: receiver && { kind: 'drop', receiver } };
    case 'fifty-fifty':
      return { label: `50/50: ${pass}`, intent: receiver && { kind: 'fifty-fifty', receiver } };
    case 'pressure':
    case 'throwaway': {
      const intended = receiver == null ? '' : ` to ${receiverName}`;
      return { label: `${throwerName} throwaway${intended}`, intent: { kind: 'throwaway' } };
    }
    case 'block':
      return { label: 'Opponent block', intent: { kind: 'block' } };
    case 'stall':
      return { label: `${throwerName} stalled`, intent: { kind: 'stall' } };
    case 'callahan':
      return {
        label: `${throwerName} throws an opponent Callahan`,
        intent: { kind: 'callahan', scorer: { refType: 'untracked' } },
      };
    default:
      return assertNever(result, 'Unsupported narrated result');
  }
}

function planOpponentPlay(
  result: Exclude<NarratedResult, 'pickup' | 'complete'>,
  defender: PlayerRef | null,
  nameOf: NameOf,
): NarratedPlay {
  const defenderName = nameOf(defender);

  switch (result) {
    case 'goal':
      return { label: 'Opponent goal', intent: { kind: 'anonymous-opponent-goal' } };
    case 'drop':
    case 'fifty-fifty':
    case 'throwaway':
      return { label: 'Opponent turnover', intent: { kind: 'anonymous-opponent-turnover' } };
    case 'block':
      return { label: `${defenderName} block`, intent: defender && { kind: 'block', defender } };
    case 'pressure':
      return {
        label: `${defenderName} pressure`,
        intent: defender && { kind: 'pressure', defender },
      };
    case 'stall':
      return defender == null
        ? { label: 'Opponent stalled', intent: { kind: 'stall' } }
        : { label: `${defenderName} stall`, intent: { kind: 'stall', defender } };
    case 'callahan':
      return {
        label: `Callahan: ${defenderName}`,
        intent: defender && { kind: 'callahan', scorer: defender },
      };
    default:
      return assertNever(result, 'Unsupported narrated result');
  }
}

/** What a throw already in the game is called, in the words used for a narrated one. */
export function getEndingLabel(ending: EndingThrow, isOurs: boolean, nameOf: NameOf): string {
  const { thrower, toPlayer = null, defender = null, splitAttribution, details } = ending;
  const result = splitAttribution ? 'fifty-fifty' : ending.result;
  const { label } = isOurs
    ? planOurPlay(result, thrower, toPlayer, nameOf)
    : // The game saves the scorer of our Callahan as the receiver.
      planOpponentPlay(result, defender ?? toPlayer, nameOf);
  return withHuck(label, details?.type === 'huck');
}

/**
 * An event the game state does not allow is skipped and reported as `rejected`, and so is a held
 * play, unless it repeats the last narrated one.
 */
export function applyNarratedPoint(
  game: AdvancedTrackedGame,
  input: NarratedPointInput,
  ctx: NarratedPointWriteContext,
): NarratedPointWriteResult {
  const steps: NarrationStep[] = [];
  const undoEntries: ActionUndoEntry[] = [];
  let isHalftimeBreakActive = false;
  let saidAt = input.recordingStartedAt;

  const refByName = new Map<string, PlayerRef>(
    input.activePlayers.map((player) => [
      player.name,
      { refType: 'participant', participantId: player.id },
    ]),
  );
  const nameById = new Map(input.activePlayers.map((player) => [player.id, player.name]));
  const findPlayer = (name: string | null) => (name == null ? null : (refByName.get(name) ?? null));
  const nameOf: NameOf = (ref) =>
    (ref?.refType === 'participant' ? nameById.get(ref.participantId) : null) ?? 'Unknown';

  const capture = (intent: CaptureIntent) => {
    const planned = planCaptureIntent(game, intent);
    if (!planned.ok) return planned;
    const result = applyCapture(
      game,
      planned.plan,
      { at: saidAt, newId: ctx.newId },
      ctx.capTiming,
    );
    undoEntries.push(...result.undoEntries);
    isHalftimeBreakActive ||= result.isHalftimeBreakActive;
    return { ok: true, actionId: result.visibleActionId } as const;
  };

  const markAsHuck = (actionId: string) => {
    const { point, possession } = getLivePlayState(game);
    if (point == null || possession == null) throw new Error('No current possession for a huck.');
    applyThrowType(game, {
      pointId: point.id,
      possessionId: possession.id,
      actionId,
      type: 'huck',
    });
  };

  const ourTeamHasDisc = () => getLivePlayState(game).activeSideId === game.focusSideId;
  const getHolder = () => getLivePlayState(game).holderFor(game.focusSideId);

  input.events.forEach((event) => {
    saidAt = Math.max(saidAt, input.recordingStartedAt + Math.round(event.atSeconds * 1000));

    const addStep = (step: Omit<NarrationStep, 'saidAtSeconds'>) => {
      steps.push({ ...step, saidAtSeconds: event.atSeconds });
    };
    const rejectPlay = (label: string, note: string) => {
      addStep({ kind: 'rejected', label, note, actionId: null });
    };
    const recordPlay = (label: string, intent: CaptureIntent) => {
      const outcome = capture(intent);
      if (!outcome.ok) return rejectPlay(label, REJECTION_NOTES[outcome.reason]);

      const throwResult = getThrowResult(event.result);
      const canBeHuck =
        event.side === 'us' &&
        throwResult != null &&
        getEligibleThrowTypes(throwResult).includes('huck');
      const isHuck = event.huck && canBeHuck;
      if (isHuck) markAsHuck(outcome.actionId);
      addStep({
        kind: 'recorded',
        label: withHuck(label, isHuck),
        note: event.confidence === 'low' ? (event.note ?? 'Not heard clearly') : null,
        actionId: outcome.actionId,
      });
    };
    const addMissingPlay = (label: string, intent: CaptureIntent) => {
      const outcome = capture(intent);
      if (!outcome.ok) return false;
      addStep({
        kind: 'added',
        label,
        note: 'Not narrated; added to fit the game',
        actionId: outcome.actionId,
      });
      return true;
    };

    const ensureWeHaveDisc = () =>
      ourTeamHasDisc() ||
      addMissingPlay('Opponent turnover', { kind: 'anonymous-opponent-turnover' });
    const ensureHolderIs = (thrower: PlayerRef) => {
      if (!ensureWeHaveDisc()) return false;
      const currentHolder = getHolder();
      if (currentHolder == null) {
        return addMissingPlay(`${nameOf(thrower)} picks up`, { kind: 'pickup', player: thrower });
      }
      if (isSamePlayerRef(currentHolder, thrower)) return true;
      return addMissingPlay(`${nameOf(currentHolder)} → ${nameOf(thrower)}`, {
        kind: 'pass',
        receiver: thrower,
      });
    };

    const replayOpponentPlay = () => {
      // The opponent's passes are not tracked.
      if (event.result === 'pickup' || event.result === 'complete') return;
      const play = planOpponentPlay(event.result, findPlayer(event.defender), nameOf);
      if (play.intent == null) return rejectPlay(play.label, MISSING_PLAYER_NOTE);
      if (ourTeamHasDisc()) return rejectPlay(play.label, REJECTION_NOTES['possession-over']);
      recordPlay(play.label, play.intent);
    };

    const replayOurPlay = () => {
      // The opponent's pressure is not tracked, so the throw counts as our throwaway.
      const result = event.result === 'pressure' ? 'throwaway' : event.result;
      const thrower = event.thrower == null ? getHolder() : findPlayer(event.thrower);
      const receiver = findPlayer(event.receiver);
      const play = planOurPlay(result, thrower ?? { refType: 'unknown' }, receiver, nameOf);
      if (thrower == null || play.intent == null)
        return rejectPlay(play.label, MISSING_PLAYER_NOTE);

      // An unnamed thrower is taken to be the holder, who can also be the named receiver.
      const isThrowerTheReceiver = receiver != null && isSamePlayerRef(thrower, receiver);
      if (result === 'fifty-fifty' && isThrowerTheReceiver)
        return rejectPlay(play.label, MISSING_THROWER_NOTE);

      const currentHolder = getHolder();
      if (result === 'pickup' && currentHolder != null) {
        // Naming the holder again, as after a stoppage, changes nothing.
        if (isSamePlayerRef(currentHolder, thrower)) return;
        return rejectPlay(play.label, `${nameOf(currentHolder)} already has the disc`);
      }

      // A block, stall or Callahan against us while the opponent has the disc needs a look, not an
      // invented turnover.
      const throwResult = getThrowResult(result);
      const isDefensivePlay =
        throwResult != null && THROW_RESULT_SPECS[throwResult].creditedRole === 'defender';
      if (isDefensivePlay && !ourTeamHasDisc()) {
        return rejectPlay(play.label, REJECTION_NOTES['holder-required']);
      }
      const isDiscReady = result === 'pickup' ? ensureWeHaveDisc() : ensureHolderIs(thrower);
      if (!isDiscReady) return rejectPlay(play.label, REJECTION_NOTES['holder-required']);
      recordPlay(play.label, play.intent);
    };

    if (event.side === 'us') replayOurPlay();
    else replayOpponentPlay();
  });

  if (input.heldPlay != null) {
    const { intent, tappedAt } = input.heldPlay;
    saidAt = Math.max(saidAt, tappedAt);
    // Checked first because the game reads a block while we have the disc as the opponent's.
    const isOurDisc = ourTeamHasDisc() && !getLivePlayState(game).pointIsOver;
    const outcome = isOurDisc
      ? ({ ok: false, reason: 'possession-over' } as const)
      : capture(intent);
    const label = getHeldPlayLabel(input.heldPlay, input.activePlayers);
    const wasAlsoNarrated = steps.at(-1)?.label === label;
    if (!outcome.ok && !wasAlsoNarrated) {
      steps.push({
        kind: 'rejected',
        label,
        note: `You tapped this. ${REJECTION_NOTES[outcome.reason]}`,
        saidAtSeconds: null,
        actionId: null,
      });
    }
  }

  return { steps, undoEntries, isHalftimeBreakActive };
}
