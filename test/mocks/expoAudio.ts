import type { AudioStreamBuffer, AudioStreamStatus } from 'expo-audio';
import { useSyncExternalStore } from 'react';

const SAMPLE_RATE = 16000;
const LOUD_SAMPLE = 8000;

const bufferListeners = new Set<(buffer: AudioStreamBuffer) => void>();
const statusListeners = new Set<(status: AudioStreamStatus) => void>();

/** Every recording is made with this one. */
export const audioStream = {
  start: jest.fn(async () => {}),
  stop: jest.fn(() => {
    [...statusListeners].forEach((listener) => listener({ isStreaming: false }));
  }),
  addListener: (
    event: 'audioStreamBuffer' | 'audioStreamStatus',
    listener: (value: never) => void,
  ) => {
    const listeners: Set<(value: never) => void> =
      event === 'audioStreamBuffer' ? bufferListeners : statusListeners;
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
};

/** Records a tenth of a second at a time, as phones do. */
export function hear(sound: 'speech' | 'silence', seconds: number) {
  const samples = new Int16Array(SAMPLE_RATE / 10).fill(sound === 'speech' ? LOUD_SAMPLE : 0);
  Array.from({ length: seconds * 10 }).forEach(() => {
    [...bufferListeners].forEach((listener) =>
      listener({ data: samples.buffer, sampleRate: SAMPLE_RATE, channels: 1, timestamp: 0 }),
    );
  });
}

const playingListeners = new Set<() => void>();
let isPlaying = false;

function setPlaying(playing: boolean) {
  isPlaying = playing;
  playingListeners.forEach((listener) => listener());
}

function subscribeToPlaying(listener: () => void) {
  playingListeners.add(listener);
  return () => {
    playingListeners.delete(listener);
    // Closing the screen releases the player.
    isPlaying = false;
  };
}

/** Every player is this one. */
export const audioPlayer = {
  seekTo: jest.fn(async (_seconds: number) => {}),
  play: () => setPlaying(true),
  pause: () => setPlaying(false),
};

export const requestRecordingPermissionsAsync = jest.fn(async () => ({ granted: true }));
export const setAudioModeAsync = jest.fn(async () => {});
export const useAudioStream = () => ({ stream: audioStream, isStreaming: false });
export const useAudioPlayer = () => audioPlayer;
export const useAudioPlayerStatus = () => ({
  playing: useSyncExternalStore(subscribeToPlaying, () => isPlaying),
  currentTime: 0,
  duration: 10,
});
