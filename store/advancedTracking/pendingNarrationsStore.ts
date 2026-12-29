import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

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
import { getCurrentPoint } from '@/lib/advancedTracking/trackingUtils';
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

type NarrationReading =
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
  /** Not persisted, because a restart ends the request. */
  reading: NarrationReading;
  addPendingNarration: (narration: PendingNarration) => void;
  /** Puts the plays in the game, then the held play. */
  readPendingNarration: (id: string) => Promise<void>;
  deletePendingNarration: (id: string) => void;
  holdPlay: (id: string, intent: HeldPlayIntent) => void;
  undoHeldPlay: (id: string) => void;
  markPlaysChecked: (actionIds: string[]) => void;
  /** Deletes their recordings too. */
  clearReadNarrations: () => void;
}

const IDLE: NarrationReading = { phase: 'idle', errorMessage: null };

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

        const removePendingNarration = (id: string) => {
          set((state) => {
            state.pendingNarrations = state.pendingNarrations.filter(
              (pending) => pending.id !== id,
            );
            state.reading = IDLE;
          });
        };

        return {
          deviceId: generateId(),
          pendingNarrations: [],
          readNarrations: [],
          reading: IDLE,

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
            set({ reading: { phase: 'reading' } });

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
              set({ reading: { phase: 'idle', errorMessage: message } });
              return;
            }

            if (events.length === 0) {
              set({ reading: { phase: 'nothing-heard' } });
              return;
            }

            // The user can leave for another game while the recording is being read.
            const { currentGame, recordNarratedPoint } = useAdvancedTrackingStore.getState();
            if (getCurrentPoint(currentGame)?.id !== pointId) {
              set({ reading: IDLE });
              return;
            }

            let record: NarratedPointRecord;
            try {
              const heldPlay = getPendingNarration(id).heldPlay ?? null;
              record = recordNarratedPoint({
                events,
                heldPlay,
                activePlayers,
                recordingStartedAt,
              });
            } catch (error) {
              reportError('narration-save', error);
              set({
                reading: {
                  phase: 'idle',
                  errorMessage: "Couldn't save the plays. Your recording is saved.",
                },
              });
              return;
            }

            const { steps, identifiedActionIds } = record;
            set((state) => {
              state.reading = { phase: 'saving' };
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
