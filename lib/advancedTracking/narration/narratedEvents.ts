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
import { canAmendCaughtPass } from '@/lib/advancedTracking/trackerCommands';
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
import { assertNever, hasItems } from '@/lib/utils';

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
  /** Why the step needs a look; null when it was clear, or once the user has fixed it. */
  note: string | null;
  /** Where in the recording it was said; null for a play added because of a tap. */
  saidAtSeconds: number | null;
  /** The action it became in the game; null for a rejected one. */
  actionId: string | null;
  /** Who a throwaway was meant for, which the game does not keep. */
  intendedReceiverId?: string;
}

export type PossessionEndingKind = 'goal' | 'turnover';

/** What the user can tap before a recording is read. `possession` means we still have the disc. */
export type TappedEndingKind = PossessionEndingKind | 'possession';

interface TappedPossessionEnding {
  kind: PossessionEndingKind;
  /** Ms epoch. */
  at: number;
  /** Whether the user has tapped more since, so a turnover cannot have ended the point. */
  hasGoneOn: boolean;
}

interface TappedPossession {
  kind: 'possession';
  /** Ms epoch. */
  at: number;
  /** Who the plays since then say had the disc; unknown when there are none. */
  holder: PlayerRef;
}

/** How the user said a recording ended, before it was read. */
export type TappedEnding = TappedPossessionEnding | TappedPossession;

/** What one recording says. */
export interface NarratedPlays {
  events: NarratedEvent[];
  /** The players on the field, by the names the server was given. */
  activePlayers: NarrationPlayer[];
  /** When the recording started (ms epoch); event times are offsets from it. */
  recordingStartedAt: number;
}

interface NarratedPointInput extends NarratedPlays {
  /** Decides who has the disc after these plays, whatever was heard. */
  tappedEnding?: TappedEnding;
}

/** The recording says our possession ended another way than the user tapped. The game has the tap. */
export interface TapDisagreement {
  tapped: PossessionEndingKind;
  heardLabel: string;
  /** In the game only because of the tap. */
  addedActionIds: string[];
  /** Left out of the game because of the tap. */
  leftOut: NarratedPlays;
}

export interface NarratedPointWriteContext {
  newId: () => string;
  capTiming: CapTimingSettings;
}

export interface NarratedPointWriteResult {
  steps: NarrationStep[];
  /** Actions whose unknown player these events named, some of them from an earlier recording. */
  identifiedActionIds: string[];
  disagreement: TapDisagreement | null;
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
const UNKNOWN_PLAYER: PlayerRef = { refType: 'unknown' };
const MISSING_THROWER_NOTE = 'Not clear who threw it';
const NOT_NARRATED_NOTE = 'Not narrated; added to fit the game';
const TAPPED_ENDING_NOTES: Record<TappedEndingKind, string> = {
  goal: 'You tapped that we scored',
  turnover: 'You tapped that we lost the disc',
  possession: 'You tapped that we still had the disc',
};

export const isLeftOutForTap = (
  { actionId, note }: NarrationStep,
  { tapped }: TapDisagreement,
): boolean => actionId == null && note === TAPPED_ENDING_NOTES[tapped];

function contradictsTap({ side, result }: NarratedEvent, tapped: TappedEnding): boolean {
  if (result !== 'goal' && result !== 'callahan') return false;
  if (tapped.kind === 'possession') return true;
  const isOurPoint = (side === 'us') === (result === 'goal');
  if (tapped.kind === 'goal') return !isOurPoint;
  // A Callahan against us loses the disc too.
  return isOurPoint || tapped.hasGoneOn;
}

export function splitAfterOurLastPlay(events: NarratedEvent[]) {
  const lastIndex = events.findLastIndex(({ side }) => side === 'us');
  return { ourEvents: events.slice(0, lastIndex + 1), opponentEvents: events.slice(lastIndex + 1) };
}

function getThrowResult(result: NarratedResult): ThrowResult | null {
  if (result === 'pickup') return null;
  return result === 'fifty-fifty' ? 'drop' : result;
}

type NameOf = (ref: PlayerRef | null) => string;

export const withHuck = (label: string, isHuck: boolean) => (isHuck ? `${label} (huck)` : label);

interface NarratedPlay {
  label: string;
  /** Has the unknown player where nobody was named. */
  intent: CaptureIntent;
}

function planOurPlay(
  result: Exclude<NarratedResult, 'pressure'>,
  thrower: PlayerRef,
  receiver: PlayerRef | null,
  nameOf: NameOf,
): NarratedPlay {
  const catcher = receiver ?? UNKNOWN_PLAYER;
  const throwerName = nameOf(thrower);
  const receiverName = nameOf(catcher);
  const pass = `${throwerName} → ${receiverName}`;

  switch (result) {
    case 'pickup':
      return { label: `${throwerName} picks up`, intent: { kind: 'pickup', player: thrower } };
    case 'complete':
      return { label: pass, intent: { kind: 'pass', receiver: catcher } };
    case 'goal':
      return { label: `Goal: ${pass}`, intent: { kind: 'goal', scorer: catcher } };
    case 'drop':
      return { label: `${receiverName} drops it`, intent: { kind: 'drop', receiver: catcher } };
    case 'fifty-fifty':
      return { label: `50/50: ${pass}`, intent: { kind: 'fifty-fifty', receiver: catcher } };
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
  const creditedPlayer = defender ?? UNKNOWN_PLAYER;
  const defenderName = nameOf(creditedPlayer);

  switch (result) {
    case 'goal':
      return { label: 'Opponent goal', intent: { kind: 'anonymous-opponent-goal' } };
    case 'drop':
    case 'fifty-fifty':
    case 'throwaway':
      return { label: 'Opponent turnover', intent: { kind: 'anonymous-opponent-turnover' } };
    case 'block':
      return {
        label: `${defenderName} block`,
        intent: { kind: 'block', defender: creditedPlayer },
      };
    case 'pressure':
      return {
        label: `${defenderName} pressure`,
        intent: { kind: 'pressure', defender: creditedPlayer },
      };
    case 'stall':
      return defender == null
        ? { label: 'Opponent stalled', intent: { kind: 'stall' } }
        : { label: `${defenderName} stall`, intent: { kind: 'stall', defender } };
    case 'callahan':
      return {
        label: `Callahan: ${defenderName}`,
        intent: { kind: 'callahan', scorer: creditedPlayer },
      };
    default:
      return assertNever(result, 'Unsupported narrated result');
  }
}

/** Null for a play that leaves the opponent with the disc. */
export function getNarratedEndingLabel({ result, defender }: NarratedEvent): string | null {
  if (result === 'pickup' || result === 'complete') return null;
  const player = defender == null ? null : UNKNOWN_PLAYER;
  return planOpponentPlay(result, player, () => defender ?? 'Unknown').label;
}

/** Names nobody, because our players are listed next to it. */
const OUR_ENDING_LABELS: Record<EndingThrow['result'], string> = {
  goal: 'Goal',
  drop: 'Drop',
  throwaway: 'Throwaway',
  block: 'Opponent block',
  pressure: 'Opponent pressure',
  stall: 'Stall',
  callahan: 'Opponent Callahan',
};

export function getOurEndingLabel({ result, splitAttribution, details }: EndingThrow): string {
  const label = splitAttribution ? '50/50' : OUR_ENDING_LABELS[result];
  return withHuck(label, details?.type === 'huck');
}

export function getOpponentEndingLabel(ending: EndingThrow, nameOf: NameOf): string {
  // The game saves the scorer of our Callahan as the receiver.
  const player = ending.defender ?? ending.toPlayer ?? null;
  return planOpponentPlay(ending.result, player, nameOf).label;
}

/**
 * An event the game state does not allow is skipped and reported as `rejected`. What the user
 * tapped is added unless it was heard.
 */
export function applyNarratedPoint(
  game: AdvancedTrackedGame,
  input: NarratedPointInput,
  ctx: NarratedPointWriteContext,
): NarratedPointWriteResult {
  const { tappedEnding, ...plays } = input;
  const steps: NarrationStep[] = [];
  const undoEntries: ActionUndoEntry[] = [];
  const identifiedActionIds: string[] = [];
  const leftOutEvents: NarratedEvent[] = [];
  let disagreement: TapDisagreement | null = null;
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

  /**
   * Whoever is named with the disc next is who an unknown holder was, unless they threw it to
   * that holder. Returns whether the holder was identified.
   */
  const identifyUnknownHolder = (player: PlayerRef): boolean => {
    if (getHolder()?.refType !== 'unknown') return false;
    const lastPlay = getLivePlayState(game).possession?.actions.findLast(
      ({ kind }) => kind === 'disc_pickup' || kind === 'throw',
    );
    if (lastPlay?.kind === 'disc_pickup') {
      lastPlay.player = player;
    } else if (lastPlay?.kind === 'throw' && !isSamePlayerRef(lastPlay.thrower, player)) {
      lastPlay.toPlayer = player;
    } else {
      return false;
    }
    identifiedActionIds.push(lastPlay.id);
    return true;
  };

  const replay = (event: NarratedEvent, tapped?: TappedEnding) => {
    saidAt = Math.max(saidAt, input.recordingStartedAt + Math.round(event.atSeconds * 1000));

    const addStep = (step: Omit<NarrationStep, 'saidAtSeconds'>) => {
      steps.push({ ...step, saidAtSeconds: event.atSeconds });
    };
    const rejectPlay = (label: string, note: string) => {
      addStep({ kind: 'rejected', label, note, actionId: null });
    };
    const recordPlay = (label: string, intent: CaptureIntent) => {
      if (tapped != null && contradictsTap(event, tapped)) {
        leftOutEvents.push(event);
        return rejectPlay(label, TAPPED_ENDING_NOTES[tapped.kind]);
      }
      const outcome = capture(intent);
      if (!outcome.ok) return rejectPlay(label, REJECTION_NOTES[outcome.reason]);

      const throwResult = getThrowResult(event.result);
      const canBeHuck =
        event.side === 'us' &&
        throwResult != null &&
        getEligibleThrowTypes(throwResult).includes('huck');
      const isHuck = event.huck && canBeHuck;
      if (isHuck) markAsHuck(outcome.actionId);
      const isPlayerMissing = Object.values<unknown>(intent).includes(UNKNOWN_PLAYER);
      const defaultNote = isPlayerMissing ? MISSING_PLAYER_NOTE : 'Not heard clearly';
      const isUnclear = isPlayerMissing || event.confidence === 'low';
      const intendedReceiver = intent.kind === 'throwaway' ? findPlayer(event.receiver) : null;
      addStep({
        kind: 'recorded',
        label: withHuck(label, isHuck),
        note: isUnclear ? (event.note ?? defaultNote) : null,
        actionId: outcome.actionId,
        ...(intendedReceiver?.refType === 'participant' && {
          intendedReceiverId: intendedReceiver.participantId,
        }),
      });
    };
    const addMissingPlay = (label: string, intent: CaptureIntent) => {
      const outcome = capture(intent);
      if (!outcome.ok) return false;
      addStep({
        kind: 'added',
        label,
        note: NOT_NARRATED_NOTE,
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
      if (identifyUnknownHolder(thrower)) return true;
      return addMissingPlay(`${nameOf(currentHolder)} → ${nameOf(thrower)}`, {
        kind: 'pass',
        receiver: thrower,
      });
    };

    const replayOpponentPlay = () => {
      // The opponent's passes are not tracked.
      if (event.result === 'pickup' || event.result === 'complete') return;
      const defender = findPlayer(event.defender);
      // Only a player we know can be credited with pressure.
      const result = event.result === 'pressure' && defender == null ? 'throwaway' : event.result;
      const play = planOpponentPlay(result, defender, nameOf);
      if (ourTeamHasDisc()) return rejectPlay(play.label, REJECTION_NOTES['possession-over']);
      recordPlay(play.label, play.intent);
    };

    const replayOurPlay = () => {
      // The opponent's pressure is not tracked, so the throw counts as our throwaway.
      const result = event.result === 'pressure' ? 'throwaway' : event.result;
      const namedThrower = event.thrower == null ? getHolder() : findPlayer(event.thrower);
      const thrower = namedThrower ?? UNKNOWN_PLAYER;
      const receiver = findPlayer(event.receiver);
      const play = planOurPlay(result, thrower, receiver, nameOf);

      // An unnamed thrower is taken to be the holder, who can also be the named receiver.
      const isThrowerTheReceiver = receiver != null && isSamePlayerRef(thrower, receiver);
      if (result === 'fifty-fifty' && isThrowerTheReceiver)
        return rejectPlay(play.label, MISSING_THROWER_NOTE);

      const currentHolder = getHolder();
      if (result === 'pickup' && currentHolder != null) {
        // Naming the holder again, as after a stoppage, changes nothing.
        if (isSamePlayerRef(currentHolder, thrower) || identifyUnknownHolder(thrower)) return;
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
  };

  const addPlay = (label: string, intent: CaptureIntent, note: string | null = null) => {
    const outcome = capture(intent);
    if (!outcome.ok) throw new Error(`Cannot add "${label}": ${outcome.reason}.`);
    const { actionId } = outcome;
    const saidAtSeconds =
      steps.findLast((step) => step.actionId === actionId)?.saidAtSeconds ?? null;
    steps.push({ kind: 'added', label, note, saidAtSeconds, actionId });
  };

  const addTappedEnding = ({ kind, at }: TappedPossessionEnding, endingNote: string) => {
    saidAt = Math.max(saidAt, at);
    if (!ourTeamHasDisc()) addPlay('Opponent turnover', { kind: 'anonymous-opponent-turnover' });
    const holder = getHolder();
    if (holder == null) addPlay('Unknown picks up', { kind: 'pickup', player: UNKNOWN_PLAYER });
    if (kind === 'turnover') {
      addPlay(`${nameOf(holder)} throwaway`, { kind: 'throwaway' }, endingNote);
      return;
    }
    // The last catch heard was most likely the goal.
    const isCaughtForGoal = holder != null && canAmendCaughtPass(game).ok;
    addPlay(
      'Goal',
      isCaughtForGoal
        ? { kind: 'goal', scorer: holder, onCaughtPass: true }
        : { kind: 'goal', scorer: UNKNOWN_PLAYER },
      endingNote,
    );
  };

  const settleTappedPossession = ({ at, holder }: TappedPossession) => {
    saidAt = Math.max(saidAt, at);
    if (!ourTeamHasDisc()) {
      const note = TAPPED_ENDING_NOTES.possession;
      addPlay('Opponent turnover', { kind: 'anonymous-opponent-turnover' }, note);
    }
    const heardHolder = getHolder();
    if (heardHolder == null) {
      addPlay(`${nameOf(holder)} picks up`, { kind: 'pickup', player: holder });
      return;
    }
    const isHolderRight = holder.refType === 'unknown' || isSamePlayerRef(heardHolder, holder);
    if (isHolderRight || identifyUnknownHolder(holder)) return;
    addPlay(
      `${nameOf(heardHolder)} → ${nameOf(holder)}`,
      { kind: 'pass', receiver: holder },
      NOT_NARRATED_NOTE,
    );
  };

  const settleTappedEnding = (tapped: TappedPossessionEnding) => {
    const { pointIsOver } = getLivePlayState(game);
    const isHeard = pointIsOver || (tapped.kind === 'turnover' && !ourTeamHasDisc());
    if (isHeard) return;

    const isContradicted = hasItems(leftOutEvents) || !ourTeamHasDisc();
    const isGoalContradicted = isContradicted && tapped.kind === 'goal';
    const heardStep = steps[steps.length - 1];
    const note = isGoalContradicted
      ? `You said "${heardStep.label}", then tapped "We scored". Who scored?`
      : TAPPED_ENDING_NOTES[tapped.kind];
    const heardEntryCount = undoEntries.length;
    addTappedEnding(tapped, note);
    if (!isContradicted) return;
    disagreement = {
      tapped: tapped.kind,
      heardLabel: heardStep.label,
      addedActionIds: undoEntries.slice(heardEntryCount).map(({ actionId }) => actionId),
      leftOut: { ...plays, events: leftOutEvents },
    };
  };

  if (tappedEnding?.kind === 'turnover') {
    const { ourEvents, opponentEvents } = splitAfterOurLastPlay(input.events);
    ourEvents.forEach((event) => replay(event, tappedEnding));
    settleTappedEnding(tappedEnding);
    opponentEvents.forEach((event) => replay(event));
  } else {
    input.events.forEach((event) => replay(event, tappedEnding));
    if (tappedEnding?.kind === 'goal') settleTappedEnding(tappedEnding);
    if (tappedEnding?.kind === 'possession') settleTappedPossession(tappedEnding);
  }

  return { steps, identifiedActionIds, disagreement, undoEntries, isHalftimeBreakActive };
}
