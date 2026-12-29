import type { NarrationStep } from './narratedEvents';

const MAX_BARS = 56;
/** A sound this much quieter than the loudest one is drawn as silence. */
const VISIBLE_RANGE_DB = 35;

const LIVE_BARS = 70;
/** Smaller, so the background stays low next to a voice. */
const LIVE_VISIBLE_RANGE_DB = 24;
/** Keeps the background low before anyone has spoken. */
const SPEECH_DB = 55;

/** Bar heights from 0 to 1, from loudness samples (dB) taken at a steady pace. */
export function buildWaveform(loudness: number[]): number[] {
  const loudest = loudness.reduce((max, sample) => Math.max(max, sample), -Infinity);
  const barCount = Math.min(MAX_BARS, loudness.length);
  return Array.from({ length: barCount }, (_, bar) => {
    const start = Math.floor((bar * loudness.length) / barCount);
    const end = Math.floor(((bar + 1) * loudness.length) / barCount);
    const peak = Math.max(...loudness.slice(start, end));
    return getBarHeight(loudest - peak, VISIBLE_RANGE_DB);
  });
}

/** Bar heights from 0 to 1 for the last few seconds of a recording being made, the latest last. */
export function buildLiveWaveform(loudness: number[]): number[] {
  const loudest = loudness.reduce((max, sample) => Math.max(max, sample), SPEECH_DB);
  const bars = loudness
    .slice(-LIVE_BARS)
    .map((sample) => getBarHeight(loudest - sample, LIVE_VISIBLE_RANGE_DB));
  const emptyBars = Array.from({ length: LIVE_BARS - bars.length }, () => 0);
  return [...emptyBars, ...bars];
}

function getBarHeight(dbUnderLoudest: number, visibleRangeDb: number): number {
  return Math.round(Math.max(0, 1 - dbUnderLoudest / visibleRangeDb) * 100) / 100;
}

/** A stretch of the recording in which plays were said at one time, as shares of its length. */
export interface WaveformPart {
  start: number;
  end: number;
  saidAtSeconds: number;
  needsCheck: boolean;
}

export function getWaveformParts(steps: NarrationStep[], durationSeconds: number): WaveformPart[] {
  const times = steps.flatMap(({ saidAtSeconds }) => saidAtSeconds ?? []);
  const startTimes = [...new Set(times)].sort((a, b) => a - b);
  return startTimes.map((saidAtSeconds, index) => ({
    start: saidAtSeconds / durationSeconds,
    end: (startTimes[index + 1] ?? durationSeconds) / durationSeconds,
    saidAtSeconds,
    needsCheck: steps.some((step) => step.saidAtSeconds === saidAtSeconds && step.note != null),
  }));
}
