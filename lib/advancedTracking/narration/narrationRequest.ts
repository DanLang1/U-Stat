import type { File } from 'expo-file-system';

import { NETWORK_FAILURE_STATUS, requestUstatApiJson, UstatApiError } from '@/lib/api/ustatApi';
import { NARRATION_READ_TIMEOUT_MS, NARRATION_WORDS_TIMEOUT_MS } from '@/lib/constants';

import type { NarratedEvent } from './narratedEvents';

const RATE_LIMITED_STATUS = 429;

export interface NarrationLineup {
  startingSide: 'us' | 'opponent';
  holder: string | null;
  players: string[];
}

/** A recording to read while it is still being made. */
export interface LiveRecording {
  audioFileName: string;
  /** At the start of the recording. */
  lineup: NarrationLineup;
  deviceId: string;
}

/** What was heard in the parts of a recording read so far. */
export interface NarrationProgress {
  /** Where the next part starts. Plays said after it are heard again, now with what follows them. */
  seconds: number;
  events: NarratedEvent[];
}

export const NOTHING_READ: NarrationProgress = { seconds: 0, events: [] };

export interface NarrationAvailability {
  enabled: boolean;
  /** True once this device, or all devices together, used up today's recordings. */
  limitReached: boolean;
}

export function fetchNarrationAvailability(deviceId: string): Promise<NarrationAvailability> {
  return requestUstatApiJson('/narration', { headers: buildDeviceHeaders(deviceId) });
}

/** Reads the next part of a recording, and returns every play heard since the start. */
export async function requestNarrationRead(
  audioFile: File,
  /** At the start of the recording. */
  lineup: NarrationLineup,
  progress: NarrationProgress,
  deviceId: string,
): Promise<NarratedEvent[]> {
  const form = new FormData();
  form.append('lineup', JSON.stringify(lineup));
  form.append('progress', JSON.stringify(progress));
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

/** Times are from the start of the audio. */
export interface NarrationWord {
  atSeconds: number;
  text: string;
}

/** Turns speech into words only, which is quicker than reading the plays. */
export async function requestNarrationWords(
  audioFile: File,
  lineup: NarrationLineup,
  deviceId: string,
): Promise<NarrationWord[]> {
  const form = new FormData();
  form.append('lineup', JSON.stringify(lineup));
  form.append('audio', audioFile);
  const answer = await requestUstatApiJson<{ words: NarrationWord[] }>('/narrations/words', {
    method: 'POST',
    headers: buildDeviceHeaders(deviceId),
    body: form,
    signal: AbortSignal.timeout(NARRATION_WORDS_TIMEOUT_MS),
  });
  return answer.words;
}

export interface NarrationFailure {
  message: string;
  /** False for failures that are nobody's bug, such as being offline. */
  shouldReport: boolean;
}

export const isConnectionFailure = (error: unknown) =>
  error instanceof UstatApiError && error.status === NETWORK_FAILURE_STATUS;

export function getNarrationFailure(error: unknown): NarrationFailure {
  if (isConnectionFailure(error)) {
    return { message: 'No connection. Your recording is saved.', shouldReport: false };
  }
  if (error instanceof UstatApiError && error.status === RATE_LIMITED_STATUS) {
    return { message: 'Narration limit reached. Your recording is saved.', shouldReport: false };
  }
  return { message: "Couldn't read the narration. Your recording is saved.", shouldReport: true };
}

const buildDeviceHeaders = (deviceId: string) => ({ 'X-Device-Id': deviceId });
