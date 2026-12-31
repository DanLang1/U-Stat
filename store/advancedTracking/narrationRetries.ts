import { AppState } from 'react-native';

import { MAX_NARRATION_RETRIES, NARRATION_RETRY_DELAYS_MS } from '@/lib/constants';
import {
  getNarrationReading,
  usePendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

/** Has recordings that could not be read tried again, so the user need not ask for it. */
export function startNarrationRetries() {
  const { getState, subscribe, persist } = usePendingNarrationsStore;
  const failedRetryCounts = new Map<string, number>();
  let isRetrying = false;
  let nextRetry: ReturnType<typeof setTimeout> | null = null;
  let waitCount = 0;

  const getFailureReason = (id: string) => {
    const reading = getNarrationReading(getState().readings, id);
    return reading.phase === 'idle' ? reading.failure?.reason : undefined;
  };

  const canRetry = (id: string) => {
    const { pendingNarrations, readings } = getState();
    const isWaiting =
      pendingNarrations.some((narration) => narration.id === id) &&
      getNarrationReading(readings, id).phase === 'idle';
    const hasFailedTooOften = (failedRetryCounts.get(id) ?? 0) >= MAX_NARRATION_RETRIES;
    return isWaiting && !hasFailedTooOften && getFailureReason(id) !== 'limit-reached';
  };

  const retryLater = () => {
    const delay = NARRATION_RETRY_DELAYS_MS[waitCount] ?? NARRATION_RETRY_DELAYS_MS.at(-1);
    waitCount += 1;
    nextRetry = setTimeout(retry, delay);
  };

  /** Oldest first, and one at a time to leave room for what is being narrated now. */
  const retry = async () => {
    if (isRetrying) return;
    isRetrying = true;
    if (nextRetry != null) clearTimeout(nextRetry);
    nextRetry = null;

    for (const { id } of getState().pendingNarrations) {
      if (!canRetry(id)) continue;
      await getState().readPendingNarration(id);
      const reason = getFailureReason(id);
      if (reason === 'unexpected') {
        failedRetryCounts.set(id, (failedRetryCounts.get(id) ?? 0) + 1);
      }
      if (reason === 'no-connection') break;
    }

    isRetrying = false;
    if (getState().pendingNarrations.some(({ id }) => canRetry(id))) retryLater();
  };

  const retryNow = () => {
    waitCount = 0;
    void retry();
  };

  subscribe((state, previous) => {
    const wasOneRead = state.readNarrations.length > previous.readNarrations.length;
    if (wasOneRead) {
      retryNow();
      return;
    }
    const hasFailedOne = state.pendingNarrations.some(
      ({ id }) => getFailureReason(id) != null && canRetry(id),
    );
    if (hasFailedOne && !isRetrying && nextRetry == null) retryLater();
  });
  persist.onFinishHydration(retryNow);
  AppState.addEventListener('change', (appState) => {
    if (appState === 'active') retryNow();
  });
}
