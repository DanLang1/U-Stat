import type { File } from 'expo-file-system';

import { NETWORK_FAILURE_STATUS, requestUstatApiJson, UstatApiError } from '@/lib/api/ustatApi';
import { NARRATION_READ_TIMEOUT_MS } from '@/lib/constants';

import type { NarratedEvent } from './narratedEvents';

const RATE_LIMITED_STATUS = 429;

export interface NarrationLineup {
  startingSide: 'us' | 'opponent';
  holder: string | null;
  players: string[];
}

export interface NarrationAvailability {
  enabled: boolean;
  /** True once this device, or all devices together, used up today's recordings. */
  limitReached: boolean;
}

export function fetchNarrationAvailability(deviceId: string): Promise<NarrationAvailability> {
  return requestUstatApiJson('/narration', { headers: buildDeviceHeaders(deviceId) });
}

export async function requestNarratedEvents(
  audioFile: File,
  lineup: NarrationLineup,
  deviceId: string,
): Promise<NarratedEvent[]> {
  const form = new FormData();
  form.append('lineup', JSON.stringify(lineup));
  form.append('audio', audioFile);
  const answer = await requestUstatApiJson<{ events: NarratedEvent[] }>('/narrations', {
    method: 'POST',
    headers: buildDeviceHeaders(deviceId),
    body: form,
    // Phones never give up on a stalled request, and the user cannot record until this one ends.
    signal: AbortSignal.timeout(NARRATION_READ_TIMEOUT_MS),
  });
  return answer.events;
}

export interface NarrationFailure {
  message: string;
  /** False for failures that are nobody's bug, such as being offline. */
  shouldReport: boolean;
}

export function getNarrationFailure(error: unknown): NarrationFailure {
  const status = error instanceof UstatApiError ? error.status : null;
  if (status === NETWORK_FAILURE_STATUS) {
    return { message: 'No connection. Your recording is saved.', shouldReport: false };
  }
  if (status === RATE_LIMITED_STATUS) {
    return { message: 'Narration limit reached. Your recording is saved.', shouldReport: false };
  }
  return { message: "Couldn't read the narration. Your recording is saved.", shouldReport: true };
}

const buildDeviceHeaders = (deviceId: string) => ({ 'X-Device-Id': deviceId });
