import type { RecordingStatus } from 'expo-audio';
import { useSyncExternalStore } from 'react';

const RECORDING_URI = 'file:///cache/Audio/recording.m4a';
const statusListeners = new Set<(status: RecordingStatus) => void>();

const recorder = {
  prepareToRecordAsync: jest.fn(async () => {}),
  record: jest.fn(),
  getStatus: () => ({ metering: -20 }),
  stop: jest.fn(async () => {
    const finished: RecordingStatus = {
      id: 'recorder',
      isFinished: true,
      hasError: false,
      error: null,
      url: RECORDING_URI,
    };
    [...statusListeners].forEach((listener) => listener(finished));
  }),
  addListener: (_event: string, listener: (status: RecordingStatus) => void) => {
    statusListeners.add(listener);
    return { remove: () => statusListeners.delete(listener) };
  },
};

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

export const AudioQuality = {};
export const IOSOutputFormat = {};
export const requestRecordingPermissionsAsync = jest.fn(async () => ({ granted: true }));
export const setAudioModeAsync = jest.fn(async () => {});
export const useAudioRecorder = () => recorder;
export const useAudioPlayer = () => audioPlayer;
export const useAudioPlayerStatus = () => ({
  playing: useSyncExternalStore(subscribeToPlaying, () => isPlaying),
  currentTime: 0,
  duration: 10,
});
