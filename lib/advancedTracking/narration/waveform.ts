import type { NarrationStep } from './narratedEvents';

const MAX_BARS = 56;
/** A sound this much quieter than the loudest one is drawn as silence. */
const VISIBLE_RANGE_DB = 35;

/** Bar heights from 0 to 1, from loudness samples (dB) taken at a steady pace. */
export function buildWaveform(loudness: number[]): number[] {
  const loudest = loudness.reduce((max, sample) => Math.max(max, sample), -Infinity);
  const barCount = Math.min(MAX_BARS, loudness.length);
  return Array.from({ length: barCount }, (_, bar) => {
    const start = Math.floor((bar * loudness.length) / barCount);
    const end = Math.floor(((bar + 1) * loudness.length) / barCount);
    const peak = Math.max(...loudness.slice(start, end));
    const height = Math.max(0, 1 - (loudest - peak) / VISIBLE_RANGE_DB);
    return Math.round(height * 100) / 100;
  });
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
