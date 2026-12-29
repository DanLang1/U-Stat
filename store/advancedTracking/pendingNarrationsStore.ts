import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import type { CaptureIntent } from '@/lib/advancedTracking/captureIntentUtils';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import type { HeardWord } from '@/lib/advancedTracking/narration/liveWords';
import type {
  HeldPlay,
  HeldPlayIntent,
  NarratedEvent,
  NarrationPlayer,
  NarrationStep,
} from '@/lib/advancedTracking/narration/narratedEvents';
import {
  createNarrationAudioPart,
  deleteNarrationAudio,
} from '@/lib/advancedTracking/narration/narrationAudioFile';
import {
  getNarrationFailure,
  type NarrationLineup,
  type NarrationProgress,
  requestNarrationRead,
} from '@/lib/advancedTracking/narration/narrationRequest';
import {
  isStandInGoalInGame,
  type StandInGoal,
} from '@/lib/advancedTracking/narration/standInGoal';
import { getCurrentPoint } from '@/lib/advancedTracking/trackingUtils';
import type { PlayerRef } from '@/lib/advancedTracking/types';
import { reportError, reportHydrationError } from '@/lib/sentry';
import { generateId } from '@/lib/utils';
import { useAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import type { NarratedPointRecord } from '@/store/advancedTracking/trackingStore.types';
import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';

/** A recording whose plays are not in the game yet. */
export interface PendingNarration {
  id: string;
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
  heldPlay?: HeldPlay;
  /** In the game since the user tapped that we scored. */
  standInGoal?: StandInGoal;
}

/** What was heard in a recording whose plays are in the game. */
export interface ReadNarration {
  id: string;
  pointId: string;
  /** Kept so the user can listen to it while checking the plays. */
  audioFileName: string;
  waveform: number[];
  steps: NarrationStep[];
}

export type NarrationReading =
  /** `errorMessage` says why the last attempt failed. */
  | { phase: 'idle'; errorMessage: string | null }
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
  /** Puts the plays in the game, then the held play. */
  readPendingNarration: (id: string) => Promise<void>;
  deletePendingNarration: (id: string) => void;
  holdPlay: (id: string, intent: HeldPlayIntent) => void;
  undoHeldPlay: (id: string) => void;
  /** Ends the point for us, so the game can go on while the recording is being read. */
  recordStandInGoal: (id: string) => void;
  markPlaysChecked: (actionIds: string[]) => void;
  /** Deletes their recordings too. */
  clearReadNarrations: () => void;
}

const IDLE: NarrationReading = { phase: 'idle', errorMessage: null };

export const getNarrationReading = (
  readings: Record<string, NarrationReading>,
  id: string,
): NarrationReading => readings[id] ?? IDLE;

const UNKNOWN_PLAYER: PlayerRef = { refType: 'unknown' };

function recordUnknownGoal(): StandInGoal {
  const { currentGame, recordCaptureIntent } = useAdvancedTrackingStore.getState();
  const point = getCurrentPoint(currentGame);
  if (currentGame == null || point == null) throw new Error('No point to score in.');
  const record = (intent: CaptureIntent) => {
    const result = recordCaptureIntent(intent);
    if (!result.ok) throw new Error(`Cannot record a stand-in ${intent.kind}: ${result.reason}.`);
    return result.actionId;
  };
  const hasHolder = getLivePlayState(currentGame).holderFor(currentGame.focusSideId) != null;
  return {
    pointId: point.id,
    pickupId: hasHolder ? null : record({ kind: 'pickup', player: UNKNOWN_PLAYER }),
    goalId: record({ kind: 'goal', scorer: UNKNOWN_PLAYER }),
  };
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

const deleteRecordings = (narrations: ReadNarration[]) =>
  narrations.forEach(({ audioFileName }) => deleteAudio(audioFileName));

export const usePendingNarrationsStore = create<PendingNarrationsState>()(
  immer(
    persist(
      (set, get) => {
        const getPendingNarration = (id: string) => findNarration(get().pendingNarrations, id);

        const setHeldPlay = (id: string, heldPlay: HeldPlay | undefined) => {
          set((state) => {
            findNarration(state.pendingNarrations, id).heldPlay = heldPlay;
          });
        };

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
            const {
              audioFileName,
              waveform,
              lineup,
              progress,
              pointId,
              activePlayers,
              recordingStartedAt,
            } = getPendingNarration(id);
            setReading(id, { phase: 'reading' });

            let events: NarratedEvent[];
            try {
              const unreadAudio = createNarrationAudioPart(audioFileName, {
                readFor: 'plays',
                startSeconds: progress.seconds,
              });
              events = await requestNarrationRead(unreadAudio, lineup, progress, get().deviceId);
            } catch (error) {
              const { message, shouldReport } = getNarrationFailure(error);
              if (shouldReport) reportError('narration-reading', error);
              setReading(id, { phase: 'idle', errorMessage: message });
              return;
            }

            if (events.length === 0) {
              setReading(id, { phase: 'nothing-heard' });
              return;
            }

            const { currentGameId, currentGame, recordNarratedPoint, replaceStandInGoal } =
              useAdvancedTrackingStore.getState();
            const { heldPlay = null, standInGoal } = getPendingNarration(id);
            const isScored =
              currentGame != null &&
              standInGoal != null &&
              isStandInGoalInGame(currentGame, standInGoal);
            const isPointLive = isScored || getCurrentPoint(currentGame)?.id === pointId;
            // The user can leave for another game while the recording is being read.
            if (currentGameId == null || !isPointLive) {
              setReading(id, IDLE);
              return;
            }

            let record: NarratedPointRecord;
            try {
              const plays = { events, activePlayers, recordingStartedAt };
              record = isScored
                ? replaceStandInGoal(standInGoal, plays)
                : recordNarratedPoint({ ...plays, heldPlay });
            } catch (error) {
              reportError('narration-save', error);
              setReading(id, {
                phase: 'idle',
                errorMessage: "Couldn't save the plays. Your recording is saved.",
              });
              return;
            }

            const { steps, identifiedActionIds } = record;
            set((state) => {
              state.readings[id] = { phase: 'saving' };
              state.readNarrations.push({ id, pointId, audioFileName, waveform, steps });
            });
            get().markPlaysChecked(identifiedActionIds);
            const { readNarrations } = get();
            const clearNarrations = readNarrations.filter(
              (narration) => narration.id !== id && countPlaysToCheck(narration) === 0,
            );
            set({
              readNarrations: readNarrations.filter(
                (narration) => !clearNarrations.includes(narration),
              ),
            });
            deleteRecordings(clearNarrations);
            try {
              await record.saved;
            } catch (error) {
              // The plays are in the live game, and its next change saves them again.
              reportError('narration-save', error);
            }
            removePendingNarration(id);
          },

          deletePendingNarration: (id) => {
            const { audioFileName } = getPendingNarration(id);
            removePendingNarration(id);
            deleteAudio(audioFileName);
          },

          holdPlay: (id, intent) => setHeldPlay(id, { intent, tappedAt: Date.now() }),

          undoHeldPlay: (id) => setHeldPlay(id, undefined),

          recordStandInGoal: (id) => {
            const standInGoal = recordUnknownGoal();
            set((state) => {
              findNarration(state.pendingNarrations, id).standInGoal = standInGoal;
            });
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

          clearReadNarrations: () => {
            const { readNarrations } = get();
            set({ readNarrations: [] });
            deleteRecordings(readNarrations);
          },
        };
      },
      {
        name: 'ultimatestats-pending-narrations',
        storage: createJSONStorage(() => AsyncStorage),
        version: 5,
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
