import type { NarrationStep } from '../narratedEvents';
import { buildLiveWaveform, buildWaveform, getWaveformParts } from '../waveform';

describe('buildWaveform', () => {
  it('draws the loudest moment full height and anything far quieter flat', () => {
    expect(buildWaveform([-160, -10, -27.5, -45])).toEqual([0, 1, 0.5, 0]);
  });

  it('keeps the peaks of a long recording in a fixed number of bars', () => {
    const loudness = Array.from({ length: 6000 }, (_, index) => (index === 3000 ? -5 : -60));

    const waveform = buildWaveform(loudness);

    expect(waveform).toHaveLength(56);
    expect(waveform.filter((height) => height > 0)).toEqual([1]);
    expect(waveform.indexOf(1)).toBe(28);
  });
});

describe('buildLiveWaveform', () => {
  it('keeps the background low before anyone has spoken', () => {
    const waveform = buildLiveWaveform([31, 34]);

    expect(waveform).toHaveLength(70);
    expect(waveform.slice(-3)).toEqual([0, 0, 0.13]);
  });

  it('shows the last few seconds next to the loudest moment so far', () => {
    const talking = Array.from({ length: 100 }, () => 48);

    const waveform = buildLiveWaveform([60, ...talking, 60]);

    expect(waveform).toHaveLength(70);
    expect(waveform.slice(-2)).toEqual([0.5, 1]);
    expect(waveform.slice(0, 69).every((height) => height === 0.5)).toBe(true);
  });
});

describe('getWaveformParts', () => {
  const step = (saidAtSeconds: number | null, note: string | null = null): NarrationStep => ({
    kind: 'recorded',
    label: 'Alex → Blair',
    note,
    saidAtSeconds,
    actionId: 'action',
  });

  it('joins plays said at one time, and marks the ones to check', () => {
    const steps = [step(2), step(2), step(5, 'Could be Casey'), step(null, 'You tapped this.')];

    expect(getWaveformParts(steps, 10)).toEqual([
      { start: 0.2, end: 0.5, saidAtSeconds: 2, needsCheck: false },
      { start: 0.5, end: 1, saidAtSeconds: 5, needsCheck: true },
    ]);
  });
});
