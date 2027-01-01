import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import type { CaptureIntent } from '@/lib/advancedTracking/captureIntentUtils';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import type { HeardWord } from '@/lib/advancedTracking/narration/liveWords';
import {
  isLeftOutForTap,
  type NarratedEvent,
  type NarratedPlays,
  type NarrationPlayer,
  type NarrationStep,
  type TapDisagreement,
  type TappedEndingKind,
} from '@/lib/advancedTracking/narration/narratedEvents';
import {
  createNarrationAudioPart,
  deleteNarrationAudio,
} from '@/lib/advancedTracking/narration/narrationAudioFile';
import {
  getNarrationFailure,
  type NarrationFailure,
  type NarrationLineup,
  type NarrationProgress,
  requestNarrationRead,
} from '@/lib/advancedTracking/narration/narrationRequest';
import {
  isStandInInGame,
  type StandInEnding,
} from '@/lib/advancedTracking/narration/standInEnding';
import { getCurrentPoint } from '@/lib/advancedTracking/trackingUtils';
import type { PlayerRef } from '@/lib/advancedTracking/types';
import { reportError, reportHydrationError } from '@/lib/sentry';
import { generateId } from '@/lib/utils';
import { useSavedAdvancedGamesStore } from '@/store/advancedTracking/savedGamesStore';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import type { NarratedPointRecord } from '@/store/advancedTracking/trackingStore.types';
import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';

/** A recording whose plays are not in the game yet. */
export interface PendingNarration {
  id: string;
  gameId: string;
  pointId: string;
  /** Its folder can move when the app updates, so no path is kept. */
  audioFileName: string;
  /** Bar heights from 0 to 1. */
  waveform: number[];
  recordingStartedAt: number;
  activePlayers: NarrationPlayer[];
  lineup: NarrationLineup;
  /** What was heard while it was still being recorded. */
  progress: NarrationProgress;
  /** Said while it was still being recorded, with no plays from them yet. */
  unreadWords: HeardWord[];
  /** In the game since the user tapped how the possession ended. */
  standIn?: StandInEnding;
}

/** What was heard in a recording whose plays are in the game. */
export interface ReadNarration {
  id: string;
  gameId: string;
  pointId: string;
  /** Kept so the user can listen to it while checking the plays. */
  audioFileName: string;
  waveform: number[];
  steps: NarrationStep[];
  /** Null when the tap and the recording agree, or once the user has said which is right. */
  disagreement: TapDisagreement | null;
}

export type NarrationReading =
  /** `failure` is from the last attempt. */
  | { phase: 'idle'; failure: NarrationFailure | null }
  | { phase: 'reading' }
  | { phase: 'nothing-heard' }
  /** The plays are in the live game, which is still being written to disk. */
  | { phase: 'saving' };

interface PendingNarrationsState {
  /** Random ID the API counts this device's daily recordings by. Reinstalling the app resets it. */
  deviceId: string;
  pendingNarrations: PendingNarration[];
  readNarrations: ReadNarration[];
  /** By narration ID. Not persisted, because a restart ends the requests. */
  readings: Record<string, NarrationReading>;
  addPendingNarration: (narration: PendingNarration) => void;
  /** Puts the plays in the game. Does nothing while the recording is already being read. */
  readPendingNarration: (id: string) => Promise<void>;
  deletePendingNarration: (id: string) => void;
  /** Lets the game go on while the recording is being read. */
  recordTappedEnding: (id: string, ending: TappedEndingKind) => void;
  /** Keeps the user's tap or puts in what the recording says, whichever fits their answer. */
  settleDisagreement: (id: string, didWeScore: boolean) => Promise<void>;
  markPlaysChecked: (actionIds: string[]) => void;
  /** Deletes their recordings too. */
  clearReadNarrations: (gameId: string) => void;
  /** For a game that is deleted. Recordings that are not read yet go too. */
  deleteGameNarrations: (gameId: string) => void;
}

const IDLE: NarrationReading = { phase: 'idle', failure: null };

export const getNarrationReading = (
  readings: Record<string, NarrationReading>,
  id: string,
): NarrationReading => readings[id] ?? IDLE;

export function getUnreadMessage(reading: NarrationReading): string {
  if (reading.phase === 'nothing-heard') return 'No plays were heard.';
  const failure = reading.phase === 'idle' ? reading.failure : null;
  return failure?.message ?? "This recording hasn't been read yet.";
}

/** More than a missing connection, which solves itself. */
export function hasReadingProblem(reading: NarrationReading): boolean {
  if (reading.phase === 'nothing-heard') return true;
  const failure = reading.phase === 'idle' ? reading.failure : null;
  return failure != null && failure.reason !== 'no-connection';
}

const UNKNOWN_PLAYER: PlayerRef = { refType: 'unknown' };
const STAND_IN_THROWS: Record<TappedEndingKind, CaptureIntent> = {
  goal: { kind: 'goal', scorer: UNKNOWN_PLAYER },
  turnover: { kind: 'throwaway' },
  possession: { kind: 'pass', receiver: UNKNOWN_PLAYER },
};

function recordStandIn(ending: TappedEndingKind): StandInEnding {
  const { currentGame, recordCaptureIntent } = useAdvancedTrackingStore.getState();
  const point = getCurrentPoint(currentGame);
  if (currentGame == null || point == null) throw new Error('No point to end a possession in.');
  const record = (intent: CaptureIntent) => {
    const result = recordCaptureIntent(intent);
    if (!result.ok) throw new Error(`Cannot record a stand-in ${intent.kind}: ${result.reason}.`);
    return result.actionId;
  };
  const hasHolder = getLivePlayState(currentGame).holderFor(currentGame.focusSideId) != null;
  return {
    pointId: point.id,
    pickupId: hasHolder ? null : record({ kind: 'pickup', player: UNKNOWN_PLAYER }),
    throwId: record(STAND_IN_THROWS[ending]),
  };
}

/** Null when the point has no place for them, because the user has undone it. */
function recordInLiveGame(
  { pointId, standIn }: PendingNarration,
  plays: NarratedPlays,
): NarratedPointRecord | null {
  const { currentGame, recordNarratedPoint, replaceStandIn } = useAdvancedTrackingStore.getState();
  if (currentGame == null) throw new Error('The live game is not loaded yet.');
  if (standIn != null && isStandInInGame(currentGame, standIn)) {
    return replaceStandIn(standIn, plays);
  }
  return getCurrentPoint(currentGame)?.id === pointId ? recordNarratedPoint(plays) : null;
}

/**
 * Null when the user has deleted the game or undone the stand-in, which every recording has by the
 * time its game can be finished.
 */
async function recordInSavedGame(
  { gameId, standIn }: PendingNarration,
  plays: NarratedPlays,
): Promise<NarratedPointRecord | null> {
  const { loadGame, replaceStandIn } = useSavedAdvancedGamesStore.getState();
  const game = await loadGame(gameId);
  if (game == null || standIn == null || !isStandInInGame(game, standIn)) return null;
  const { steps, identifiedActionIds, disagreement } = await replaceStandIn(gameId, standIn, plays);
  return { steps, identifiedActionIds, disagreement, saved: Promise.resolve() };
}

export const countPlaysToCheck = ({ steps }: ReadNarration) =>
  steps.filter((step) => step.note != null).length;

function findNarration(narrations: PendingNarration[], id: string): PendingNarration {
  const narration = narrations.find((pending) => pending.id === id);
  if (narration == null) throw new Error(`No pending narration "${id}".`);
  return narration;
}

function deleteAudio(audioFileName: string) {
  try {
    deleteNarrationAudio(audioFileName);
  } catch (error) {
    // A leftover file is harmless.
    reportError('narration-audio-delete', error);
  }
}

async function waitUntilSaved({ saved }: NarratedPointRecord) {
  try {
    await saved;
  } catch (error) {
    // The plays are in the live game, and its next change saves them again.
    reportError('narration-save', error);
  }
}

const deleteRecordings = (narrations: ReadNarration[]) =>
  narrations.forEach(({ audioFileName }) => deleteAudio(audioFileName));

export const usePendingNarrationsStore = create<PendingNarrationsState>()(
  immer(
    persist(
      (set, get) => {
        /** Undefined once it has been read or deleted, which can happen while the user decides. */
        const findPendingNarration = (id: string) =>
          get().pendingNarrations.find((narration) => narration.id === id);

        const setReading = (id: string, reading: NarrationReading) => {
          set((state) => {
            state.readings[id] = reading;
          });
        };

        const removePendingNarration = (id: string) => {
          set((state) => {
            state.pendingNarrations = state.pendingNarrations.filter(
              (pending) => pending.id !== id,
            );
            delete state.readings[id];
          });
        };

        return {
          deviceId: generateId(),
          pendingNarrations: [],
          readNarrations: [],
          readings: {},

          addPendingNarration: (narration) => {
            set((state) => {
              state.pendingNarrations.push(narration);
            });
          },

          readPendingNarration: async (id) => {
            const narration = findPendingNarration(id);
            const { phase } = getNarrationReading(get().readings, id);
            if (narration == null || phase === 'reading' || phase === 'saving') return;

            const {
              audioFileName,
              waveform,
              lineup,
              progress,
              gameId,
              pointId,
              activePlayers,
              recordingStartedAt,
            } = narration;
            setReading(id, { phase: 'reading' });

            let events: NarratedEvent[];
            try {
              const unreadAudio = createNarrationAudioPart(audioFileName, {
                readFor: 'plays',
                startSeconds: progress.seconds,
              });
              events = await requestNarrationRead(unreadAudio, lineup, progress, get().deviceId);
            } catch (error) {
              const failure = getNarrationFailure(error);
              if (failure.reason === 'unexpected') reportError('narration-reading', error);
              setReading(id, { phase: 'idle', failure });
              return;
            }

            // The user can go on, finish the game or delete the recording while it is being read.
            const latestNarration = findPendingNarration(id);
            if (latestNarration == null) return;

            if (events.length === 0) {
              setReading(id, { phase: 'nothing-heard' });
              return;
            }

            const { currentGameId } = useAdvancedTrackingStore.getState();
            const isLive = currentGameId === latestNarration.gameId;
            const plays = { events, activePlayers, recordingStartedAt };
            let record: NarratedPointRecord | null;
            try {
              record = isLive
                ? recordInLiveGame(latestNarration, plays)
                : await recordInSavedGame(latestNarration, plays);
            } catch (error) {
              reportError('narration-save', error);
              setReading(id, {
                phase: 'idle',
                failure: {
                  reason: 'unexpected',
                  message: "Couldn't save the plays. Your recording is saved.",
                },
              });
              return;
            }

            if (record == null) {
              get().deletePendingNarration(id);
              return;
            }

            const { steps, identifiedActionIds, disagreement } = record;
            set((state) => {
              state.readings[id] = { phase: 'saving' };
              state.readNarrations.push({
                id,
                gameId,
                pointId,
                audioFileName,
                waveform,
                steps,
                disagreement,
              });
            });
            get().markPlaysChecked(identifiedActionIds);
            const { readNarrations } = get();
            const clearNarrations = readNarrations.filter(
              (read) => read.id !== id && countPlaysToCheck(read) === 0,
            );
            set({
              readNarrations: readNarrations.filter((read) => !clearNarrations.includes(read)),
            });
            deleteRecordings(clearNarrations);
            await waitUntilSaved(record);
            removePendingNarration(id);
          },

          deletePendingNarration: (id) => {
            const narration = findPendingNarration(id);
            if (narration == null) return;
            removePendingNarration(id);
            deleteAudio(narration.audioFileName);
          },

          recordTappedEnding: (id, ending) => {
            const standIn = recordStandIn(ending);
            set((state) => {
              findNarration(state.pendingNarrations, id).standIn = standIn;
            });
          },

          settleDisagreement: async (id, didWeScore) => {
            const narration = get().readNarrations.find((read) => read.id === id);
            const disagreement = narration?.disagreement;
            if (narration == null || disagreement == null) {
              throw new Error(`Nothing to settle in narration "${id}".`);
            }
            const settle = (steps: NarrationStep[]) =>
              set({
                readNarrations: get().readNarrations.map((read) =>
                  read.id === id ? { ...read, steps, disagreement: null } : read,
                ),
              });
            const { tapped, addedActionIds, leftOut } = disagreement;
            const stepsInGame = narration.steps.filter(
              (step) => !isLeftOutForTap(step, disagreement),
            );

            const isTapRight = didWeScore === (tapped === 'goal');
            if (isTapRight) {
              settle(stepsInGame);
              return;
            }

            const { undoLastOperation, recordNarratedPoint } = useAdvancedTrackingStore.getState();
            addedActionIds.forEach(() => undoLastOperation());
            const record = recordNarratedPoint(leftOut);
            const heardSteps = stepsInGame.filter(
              ({ actionId }) => actionId == null || !addedActionIds.includes(actionId),
            );
            settle([...heardSteps, ...record.steps]);
            await waitUntilSaved(record);
          },

          markPlaysChecked: (actionIds) => {
            set((state) => {
              state.readNarrations
                .flatMap(({ steps }) => steps)
                .filter(({ actionId }) => actionId != null && actionIds.includes(actionId))
                .forEach((step) => {
                  step.note = null;
                });
            });
          },

          clearReadNarrations: (gameId) => {
            const { readNarrations } = get();
            set({ readNarrations: readNarrations.filter((read) => read.gameId !== gameId) });
            deleteRecordings(readNarrations.filter((read) => read.gameId === gameId));
          },

          deleteGameNarrations: (gameId) => {
            const { pendingNarrations, clearReadNarrations, deletePendingNarration } = get();
            clearReadNarrations(gameId);
            pendingNarrations
              .filter((pending) => pending.gameId === gameId)
              .forEach(({ id }) => deletePendingNarration(id));
          },
        };
      },
      {
        name: 'ultimatestats-pending-narrations',
        storage: createJSONStorage(() => AsyncStorage),
        version: 6,
        partialize: ({ deviceId, pendingNarrations, readNarrations }) => ({
          deviceId,
          pendingNarrations,
          readNarrations,
        }),
        onRehydrateStorage: () => (_state, error) =>
          reportHydrationError('pending-narrations', error),
      },
    ),
  ),
);

export const useTrackedPendingNarrationsStore = createTrackedStoreHook(usePendingNarrationsStore);
