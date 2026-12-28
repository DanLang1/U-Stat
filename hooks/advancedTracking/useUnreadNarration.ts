import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

/** The point's recording whose plays the live game does not have yet. */
export function useUnreadNarration(pointId: string | undefined): PendingNarration | null {
  const { pendingNarrations, reading } = useTrackedPendingNarrationsStore();
  if (reading.phase === 'saving') return null;
  return pendingNarrations.find((narration) => narration.pointId === pointId) ?? null;
}
