import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import type { NarrationPlayer } from '@/lib/advancedTracking/narration/narratedEvents';
import type { NarrationLineup } from '@/lib/advancedTracking/narration/narrationRequest';
import { reportHydrationError } from '@/lib/sentry';
import { generateId } from '@/lib/utils';
import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';

export interface PendingNarration {
  id: string;
  pointId: string;
  /** Its folder can move when the app updates, so no path is kept. */
  audioFileName: string;
  recordingStartedAt: number;
  activePlayers: NarrationPlayer[];
  lineup: NarrationLineup;
}

interface PendingNarrationsState {
  /** Random ID the API counts this device's daily recordings by. Reinstalling the app resets it. */
  deviceId: string;
  pendingNarrations: PendingNarration[];
  addPendingNarration: (narration: PendingNarration) => void;
  removePendingNarration: (id: string) => void;
}

export const usePendingNarrationsStore = create<PendingNarrationsState>()(
  immer(
    persist(
      (set) => ({
        deviceId: generateId(),
        pendingNarrations: [],

        addPendingNarration: (narration) => {
          set((state) => {
            state.pendingNarrations.push(narration);
          });
        },

        removePendingNarration: (id) => {
          set((state) => {
            state.pendingNarrations = state.pendingNarrations.filter(
              (narration) => narration.id !== id,
            );
          });
        },
      }),
      {
        name: 'ultimatestats-pending-narrations',
        storage: createJSONStorage(() => AsyncStorage),
        partialize: (state) => ({
          deviceId: state.deviceId,
          pendingNarrations: state.pendingNarrations,
        }),
        onRehydrateStorage: () => (_state, error) =>
          reportHydrationError('pending-narrations', error),
      },
    ),
  ),
);

export const useTrackedPendingNarrationsStore = createTrackedStoreHook(usePendingNarrationsStore);
