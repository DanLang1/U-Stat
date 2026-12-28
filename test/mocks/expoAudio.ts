import type { RecordingStatus } from 'expo-audio';

const RECORDING_URI = 'file:///cache/Audio/recording.m4a';
const statusListeners = new Set<(status: RecordingStatus) => void>();

const recorder = {
  prepareToRecordAsync: jest.fn(async () => {}),
  record: jest.fn(),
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

export const AudioQuality = {};
export const IOSOutputFormat = {};
export const requestRecordingPermissionsAsync = jest.fn(async () => ({ granted: true }));
export const setAudioModeAsync = jest.fn(async () => {});
export const useAudioRecorder = () => recorder;
