/** A short slice of a recording, about 100 ms long. */
export interface AudioSlice {
  endSeconds: number;
  /** In dB; only the difference between two slices means something. */
  loudness: number;
}

/** Enough words to read a play from. */
const MIN_PART_SECONDS = 4;
/** Longer than the gaps between the words of one play. */
const PAUSE_SLICES = 5;
/** How much quieter than the loudest speech a pause is. */
const PAUSE_DROP_DB = 15;
/** Without a pause for this long, such as in strong wind, the quietest moment has to do. */
const MAX_PART_SECONDS = 8;
const QUIET_MOMENT_SLICES = 3;

const SPEECH_RISE_DB = 10;
const MIN_SPEECH_SLICES = 3;

export function getLoudness(samples: Int16Array): number {
  const energy = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length;
  return 10 * Math.log10(energy + 1);
}

/**
 * Where to end the next part of a recording to read, away from any word: in the latest pause, or
 * else at a quiet moment. Null while it is better to wait for more.
 */
export function findNextCut(slices: AudioSlice[], lastCutSeconds: number): number | null {
  const uncut = slices.slice(
    slices.findLastIndex((slice) => slice.endSeconds <= lastCutSeconds) + 1,
  );
  const pause = findLatestPause(uncut);
  if (pause != null && pause - lastCutSeconds >= MIN_PART_SECONDS) return pause;
  const uncutSeconds = slices[slices.length - 1].endSeconds - lastCutSeconds;
  return uncutSeconds < MAX_PART_SECONDS ? null : findQuietestMoment(uncut, lastCutSeconds);
}

/** Whether anyone seems to speak in a stretch, compared with the whole recording so far. */
export function hasSpeech(slices: AudioSlice[], fromSeconds: number, toSeconds: number): boolean {
  const levels = slices.map(({ loudness }) => loudness).sort((a, b) => a - b);
  const loudest = levels[levels.length - 1];
  // A few slices are quieter than the background, such as the first ones.
  const background = levels[Math.floor(levels.length / 10)];
  const speechSlices = slices.filter(
    ({ endSeconds, loudness }) =>
      endSeconds > fromSeconds &&
      endSeconds <= toSeconds &&
      loudness > loudest - PAUSE_DROP_DB &&
      loudness > background + SPEECH_RISE_DB,
  );
  return speechSlices.length >= MIN_SPEECH_SLICES;
}

/** The middle of the latest pause that comes after speech. */
function findLatestPause(slices: AudioSlice[]): number | null {
  const loudest = Math.max(...slices.map(({ loudness }) => loudness));
  const isQuiet = ({ loudness }: AudioSlice) => loudness < loudest - PAUSE_DROP_DB;

  let end = slices.length;
  while (end > 0) {
    const lastQuiet = slices.findLastIndex((slice, index) => index < end && isQuiet(slice));
    const lastLoud = slices.findLastIndex((slice, index) => index < lastQuiet && !isQuiet(slice));
    if (lastLoud === -1) return null;
    if (lastQuiet - lastLoud >= PAUSE_SLICES) {
      return slices[Math.floor((lastLoud + lastQuiet) / 2)].endSeconds;
    }
    end = lastLoud;
  }
  return null;
}

function findQuietestMoment(slices: AudioSlice[], lastCutSeconds: number): number {
  const candidates = slices.flatMap(({ endSeconds }, index) => {
    const moment = slices.slice(index - 1, index - 1 + QUIET_MOMENT_SLICES);
    const isTooEarly = endSeconds - lastCutSeconds < MIN_PART_SECONDS;
    if (isTooEarly || moment.length < QUIET_MOMENT_SLICES) return [];
    return [{ endSeconds, loudness: Math.max(...moment.map(({ loudness }) => loudness)) }];
  });
  return candidates.reduce((best, next) => (next.loudness < best.loudness ? next : best))
    .endSeconds;
}
