export const WAV_HEADER_BYTES = 44;
export const SAMPLE_BYTES = 2;

const PCM_FORMAT = 1;
const MONO = 1;

/** The start of a WAV file that holds 16-bit mono samples. */
export function buildWavHeader(samplesByteLength: number, sampleRate: number) {
  const header = new Uint8Array(WAV_HEADER_BYTES);
  const view = new DataView(header.buffer);
  const writeText = (offset: number, text: string) =>
    header.set(new TextEncoder().encode(text), offset);

  writeText(0, 'RIFF');
  view.setUint32(4, WAV_HEADER_BYTES - 8 + samplesByteLength, true);
  writeText(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, PCM_FORMAT, true);
  view.setUint16(22, MONO, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * SAMPLE_BYTES, true);
  view.setUint16(32, SAMPLE_BYTES, true);
  view.setUint16(34, SAMPLE_BYTES * 8, true);
  writeText(36, 'data');
  view.setUint32(40, samplesByteLength, true);
  return header;
}
