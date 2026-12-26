import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { reportHydrationError } from '@/lib/sentry';
import { createTrackedStoreHook } from '@/store/createTrackedStoreHook';

type ActiveGameType = 'advanced' | 'basic';
export type CaptureMethod = 'tap' | 'narrate';

interface GameSessionState {
  activeGameType: ActiveGameType | null;
  /** Only advanced games offer a choice. */
  captureMethod: CaptureMethod;
  setActiveGameType: (type: ActiveGameType) => void;
  setCaptureMethod: (method: CaptureMethod) => void;
  clearActiveGame: () => void;
}

export const useGameSessionStore = create<GameSessionState>()(
  persist(
    (set) => ({
      activeGameType: null,
      captureMethod: 'tap',
      setActiveGameType: (type) => set({ activeGameType: type }),
      setCaptureMethod: (method) => set({ captureMethod: method }),
      clearActiveGame: () => set({ activeGameType: null }),
    }),
    {
      name: 'ultimatestats-game-session',
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (_state, error) => reportHydrationError('game-session', error),
    },
  ),
);

export const useTrackedGameSessionStore = createTrackedStoreHook(useGameSessionStore);
