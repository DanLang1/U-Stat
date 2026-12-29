import { reportError } from '@/lib/sentry';

import type { NarratedEvent } from './narratedEvents';
import { createNarrationAudioPart } from './narrationAudioFile';
import { type AudioSlice, findNextCut } from './narrationCuts';
import {
  getNarrationFailure,
  type NarrationLineup,
  type NarrationProgress,
  NOTHING_READ,
  requestNarrationRead,
} from './narrationRequest';

interface LiveReadingInput {
  audioFileName: string;
  lineup: NarrationLineup;
  deviceId: string;
  /** Gets every play heard up to `readUntilSeconds`; the last one can still change. */
  onEventsHeard: (events: NarratedEvent[], readUntilSeconds: number) => void;
}

export interface LiveReading {
  /** Takes every slice recorded so far, each time there is a new one. */
  onAudio: (slices: AudioSlice[]) => void;
  /** Returns how far it got. A part that is still being read does not count. */
  stop: () => NarrationProgress;
}

/** Reads a recording part by part while the user is still talking. */
export function startLiveReading({
  audioFileName,
  lineup,
  deviceId,
  onEventsHeard,
}: LiveReadingInput): LiveReading {
  let progress = NOTHING_READ;
  const cuts = [0];
  let phase: 'listening' | 'reading' | 'stopped' = 'listening';

  const readUntil = async (endSeconds: number) => {
    phase = 'reading';
    try {
      const audio = createNarrationAudioPart(audioFileName, {
        readFor: 'plays',
        startSeconds: progress.seconds,
        endSeconds,
      });
      const events = await requestNarrationRead(audio, lineup, progress, deviceId);
      if (phase !== 'reading') return;
      phase = 'listening';
      cuts.push(endSeconds);
      progress = { seconds: getNextStart(cuts, events), events };
      onEventsHeard(events, endSeconds);
    } catch (error) {
      // Everything left is read once the recording ends.
      phase = 'stopped';
      if (getNarrationFailure(error).shouldReport) reportError('narration-live-reading', error);
    }
  };

  return {
    onAudio: (slices) => {
      if (phase !== 'listening') return;
      const cutSeconds = findNextCut(slices, cuts[cuts.length - 1]);
      if (cutSeconds != null) void readUntil(cutSeconds);
    },
    stop: () => {
      phase = 'stopped';
      return progress;
    },
  };
}

/**
 * The cut before the last play. What follows can change that play ("Actually, Beth drops it"), and
 * a few seconds of speech are misheard more often on their own.
 */
function getNextStart(cuts: number[], events: NarratedEvent[]): number {
  const lastSaidAt = events.at(-1)?.atSeconds ?? 0;
  return Math.max(...cuts.filter((cut) => cut <= lastSaidAt));
}
