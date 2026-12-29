import { File, FileMode, Paths } from 'expo-file-system';

import { buildWavHeader, SAMPLE_BYTES, WAV_HEADER_BYTES } from './wav';

/** Speech recognition reads 16 kHz, so more adds nothing. */
export const NARRATION_SAMPLE_RATE = 16000;

export const getNarrationAudioFile = (fileName: string) => new File(Paths.document, fileName);

export interface NarrationAudioWriter {
  append: (samples: Int16Array<ArrayBuffer>) => void;
  /** The recording can be played only after this. */
  finish: () => void;
}

/** Writes a recording while it is being made, so its first parts can be read before the end. */
export function createNarrationAudio(fileName: string): NarrationAudioWriter {
  const file = getNarrationAudioFile(fileName);
  file.create();
  const handle = file.open(FileMode.ReadWrite);
  handle.writeBytes(buildWavHeader(0, NARRATION_SAMPLE_RATE));
  let samplesByteLength = 0;

  return {
    append: (samples) => {
      handle.writeBytes(new Uint8Array(samples.buffer));
      samplesByteLength += samples.byteLength;
    },
    finish: () => {
      handle.offset = 0;
      handle.writeBytes(buildWavHeader(samplesByteLength, NARRATION_SAMPLE_RATE));
      handle.close();
    },
  };
}

interface NarrationAudioPart {
  /** Parts for the two can be uploaded at the same time, so each has its own file. */
  readFor: 'plays' | 'words';
  startSeconds: number;
  /** By default the end of the recording. */
  endSeconds?: number;
}

/** Copies a stretch of a recording into a file that can be uploaded. */
export function createNarrationAudioPart(
  fileName: string,
  { readFor, startSeconds, endSeconds }: NarrationAudioPart,
): File {
  const recording = getNarrationAudioFile(fileName);
  const start = WAV_HEADER_BYTES + getByteLength(startSeconds);
  const end = endSeconds == null ? recording.size : WAV_HEADER_BYTES + getByteLength(endSeconds);

  const handle = recording.open(FileMode.ReadOnly);
  handle.offset = start;
  const samples = handle.readBytes(end - start);
  handle.close();

  const bytes = new Uint8Array(WAV_HEADER_BYTES + samples.byteLength);
  bytes.set(buildWavHeader(samples.byteLength, NARRATION_SAMPLE_RATE));
  bytes.set(samples, WAV_HEADER_BYTES);
  // In the cache, because it is only needed for one upload.
  const part = new File(Paths.cache, `narration-${readFor}.wav`);
  part.write(bytes);
  return part;
}

const getByteLength = (seconds: number) =>
  Math.round(seconds * NARRATION_SAMPLE_RATE) * SAMPLE_BYTES;

export function deleteNarrationAudio(fileName: string) {
  getNarrationAudioFile(fileName).delete();
}
