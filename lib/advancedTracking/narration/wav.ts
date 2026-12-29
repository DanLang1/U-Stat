import { BLOCK_BYTES, BLOCK_SAMPLES, CODE_BITS } from './speechCompressor';

export const WAV_HEADER_BYTES = 48;

const IMA_ADPCM_FORMAT = 0x11;
const MONO = 1;

/** The start of a WAV file that holds compressed mono speech. */
export function buildWavHeader(blocksByteLength: number, sampleRate: number) {
  const header = new Uint8Array(WAV_HEADER_BYTES);
  const view = new DataView(header.buffer);
  const writeText = (offset: number, text: string) =>
    header.set(new TextEncoder().encode(text), offset);

  writeText(0, 'RIFF');
  view.setUint32(4, WAV_HEADER_BYTES - 8 + blocksByteLength, true);
  writeText(8, 'WAVEfmt ');
  view.setUint32(16, 20, true);
  view.setUint16(20, IMA_ADPCM_FORMAT, true);
  view.setUint16(22, MONO, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, Math.round((sampleRate * BLOCK_BYTES) / BLOCK_SAMPLES), true);
  view.setUint16(32, BLOCK_BYTES, true);
  view.setUint16(34, CODE_BITS, true);
  view.setUint16(36, 2, true);
  view.setUint16(38, BLOCK_SAMPLES, true);
  writeText(40, 'data');
  view.setUint32(44, blocksByteLength, true);
  return header;
}
