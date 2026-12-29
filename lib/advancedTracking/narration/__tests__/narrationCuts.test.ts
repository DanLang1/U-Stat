import { type AudioSlice, findNextCut, getLoudness, hasSpeech } from '../narrationCuts';

const SPEECH = 55;
const QUIET = 30;
const WIND = 48;

/** Each stretch is a loudness and how many tenths of a second it lasts. */
function buildSlices(...stretches: [loudness: number, sliceCount: number][]): AudioSlice[] {
  return stretches
    .flatMap(([loudness, sliceCount]) => Array.from({ length: sliceCount }, () => loudness))
    .map((loudness, index) => ({ loudness, endSeconds: (index + 1) / 10 }));
}

describe('findNextCut', () => {
  it('cuts in the middle of a pause as soon as it is one', () => {
    const talking = buildSlices([SPEECH, 40]);
    const pausing = buildSlices([SPEECH, 40], [QUIET, 6]);

    expect(findNextCut(talking, 0)).toBeNull();
    expect(findNextCut(pausing, 0)).toBeCloseTo(4.3);
  });

  it('waits when the pause comes after too little speech', () => {
    expect(findNextCut(buildSlices([SPEECH, 10], [QUIET, 6]), 0)).toBeNull();
  });

  it('does not take the short gap between two words for a pause', () => {
    expect(findNextCut(buildSlices([SPEECH, 40], [QUIET, 3], [SPEECH, 10]), 0)).toBeNull();
  });

  it('catches up to the latest pause after a slow read', () => {
    const slices = buildSlices([SPEECH, 40], [QUIET, 10], [SPEECH, 40], [QUIET, 10], [SPEECH, 10]);

    expect(findNextCut(slices, 0)).toBeCloseTo(9.5);
    expect(findNextCut(slices, 9.5)).toBeNull();
  });

  it('settles for the quietest moment when wind hides the pauses', () => {
    const gap = [WIND - 3, 3] as [number, number];
    const slices = buildSlices([SPEECH, 10], [WIND, 30], gap, [WIND, 32]);

    expect(findNextCut(slices, 0)).toBeNull();
    expect(findNextCut([...slices, ...buildSlices([WIND, 80]).slice(75)], 0)).toBeCloseTo(4.2);
  });
});

describe('hasSpeech', () => {
  it('hears a name after a silence, but nothing in the background itself', () => {
    const slices = buildSlices([QUIET, 20], [SPEECH, 4], [QUIET, 20]);

    expect(hasSpeech(slices, 0, 2)).toBe(false);
    expect(hasSpeech(slices, 0, 2.4)).toBe(true);
    expect(hasSpeech(slices, 2.4, 4.4)).toBe(false);
    expect(hasSpeech(buildSlices([WIND, 20]), 0, 2)).toBe(false);
  });
});

describe('getLoudness', () => {
  it('gives 6 dB more for twice the amplitude, and works for silence', () => {
    const loudness = (sample: number) => getLoudness(new Int16Array(10).fill(sample));

    expect(loudness(2000) - loudness(1000)).toBeCloseTo(6, 1);
    expect(loudness(0)).toBe(0);
  });
});
