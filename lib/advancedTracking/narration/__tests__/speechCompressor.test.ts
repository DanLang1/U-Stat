import { readFileSync } from 'fs';

import { createSpeechCompressor } from '../speechCompressor';
import { buildWavHeader } from '../wav';

const SAMPLE_RATE = 16000;

describe('createSpeechCompressor', () => {
  it('writes the file that the backend tests unpack, however the samples come in', () => {
    const tone = Int16Array.from({ length: 1010 }, (_, index) =>
      Math.round(12000 * Math.sin((2 * Math.PI * 440 * index) / SAMPLE_RATE)),
    );
    const backendFile = readFileSync('backend/internal/narration/testdata/tone.wav');

    const compressSpeech = createSpeechCompressor();
    const blocks = [0, 400, 800].flatMap((start) => [
      ...compressSpeech(tone.subarray(start, start + 400)),
    ]);

    expect(Buffer.from([...buildWavHeader(blocks.length, SAMPLE_RATE), ...blocks])).toEqual(
      backendFile,
    );
  });
});
