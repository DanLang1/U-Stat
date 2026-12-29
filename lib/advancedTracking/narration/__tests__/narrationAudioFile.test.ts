import {
  createNarrationAudio,
  createNarrationAudioPart,
  NARRATION_SAMPLE_RATE,
} from '../narrationAudioFile';

const mockFiles = new Map<string, Uint8Array>();

jest.mock('expo-file-system', () => {
  class MockFile {
    private readonly path: string;
    constructor(folder: string, name: string) {
      this.path = `${folder}/${name}`;
    }
    get size() {
      return mockFiles.get(this.path)!.length;
    }
    create() {
      mockFiles.set(this.path, new Uint8Array());
    }
    write(bytes: Uint8Array) {
      mockFiles.set(this.path, bytes);
    }
    open() {
      const { path } = this;
      return {
        offset: 0,
        writeBytes(bytes: Uint8Array) {
          const before = mockFiles.get(path)!;
          const after = new Uint8Array(Math.max(before.length, this.offset + bytes.length));
          after.set(before);
          after.set(bytes, this.offset);
          mockFiles.set(path, after);
          this.offset += bytes.length;
        },
        readBytes(length: number) {
          return mockFiles.get(path)!.slice(this.offset, this.offset + length);
        },
        close() {},
      };
    }
  }
  return {
    File: MockFile,
    FileMode: { ReadWrite: 'rw', ReadOnly: 'r' },
    Paths: { document: 'document', cache: 'cache' },
  };
});

/** One second of audio in which every sample is `value`. */
const second = (value: number) => new Int16Array(NARRATION_SAMPLE_RATE).fill(value);

function readWav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samplesByteLength = view.getUint32(40, true);
  return {
    seconds: samplesByteLength / 2 / view.getUint32(24, true),
    isComplete: bytes.length === 44 + samplesByteLength,
    firstSample: view.getInt16(44, true),
    lastSample: view.getInt16(bytes.length - 2, true),
  };
}

describe('a recording that is still being made', () => {
  it('can be read in parts, and is a playable file once finished', () => {
    const audio = createNarrationAudio('point.wav');
    [1, 2, 3].forEach((value) => audio.append(second(value)));

    createNarrationAudioPart('point.wav', { readFor: 'plays', startSeconds: 1, endSeconds: 3 });
    expect(readWav(mockFiles.get('cache/narration-plays.wav')!)).toEqual({
      seconds: 2,
      isComplete: true,
      firstSample: 2,
      lastSample: 3,
    });

    audio.append(second(4));
    audio.finish();
    expect(readWav(mockFiles.get('document/point.wav')!)).toEqual({
      seconds: 4,
      isComplete: true,
      firstSample: 1,
      lastSample: 4,
    });

    createNarrationAudioPart('point.wav', { readFor: 'plays', startSeconds: 3 });
    expect(readWav(mockFiles.get('cache/narration-plays.wav')!)).toMatchObject({
      seconds: 1,
      firstSample: 4,
    });
  });
});
