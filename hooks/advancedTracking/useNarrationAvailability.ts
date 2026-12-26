import { useQuery } from '@tanstack/react-query';

import {
  fetchNarrationAvailability,
  type NarrationAvailability,
} from '@/lib/advancedTracking/narration/narrationRequest';
import { useTrackedPendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';

const UNAVAILABLE: NarrationAvailability = { enabled: false, limitReached: false };

export function useNarrationAvailability(): NarrationAvailability {
  const { deviceId } = useTrackedPendingNarrationsStore();
  const { data } = useQuery({
    queryKey: ['narrationAvailability', deviceId],
    queryFn: () => fetchNarrationAvailability(deviceId),
  });
  return data ?? UNAVAILABLE;
}
