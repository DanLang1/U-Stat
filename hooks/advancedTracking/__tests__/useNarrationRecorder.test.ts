import { renderHook } from '@testing-library/react-native';
import type { RecordingStatus } from 'expo-audio';

import { useNarrationRecorder } from '../useNarrationRecorder';

const mockListeners = new Set<(status: RecordingStatus) => void>();
const mockRecorder = {
  record: jest.fn(),
  getStatus: () => ({ metering: -20 }),
  addListener: (_event: string, listener: (status: RecordingStatus) => void) => {
    mockListeners.add(listener);
    return { remove: () => mockListeners.delete(listener) };
  },
};
jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
  useAudioRecorder: () => mockRecorder,
}));

function sendStatus(status: Partial<RecordingStatus>) {
  const finished: RecordingStatus = {
    id: 'recorder',
    isFinished: true,
    hasError: false,
    error: null,
    url: null,
  };
  [...mockListeners].forEach((listener) => listener({ ...finished, ...status }));
}

describe('useNarrationRecorder', () => {
  beforeEach(() => mockListeners.clear());

  it('hands back the file of each recording when it ends', async () => {
    const { result } = await renderHook(() => useNarrationRecorder());

    const firstRecording = result.current.recordUntilStopped();
    sendStatus({ url: 'file:///first.m4a' });
    const secondRecording = result.current.recordUntilStopped();
    sendStatus({ url: 'file:///second.m4a' });

    await expect(firstRecording).resolves.toMatchObject({ uri: 'file:///first.m4a' });
    await expect(secondRecording).resolves.toMatchObject({ uri: 'file:///second.m4a' });
    expect(mockListeners.size).toBe(0);
  });

  it('fails with the reason the recorder gives', async () => {
    const { result } = await renderHook(() => useNarrationRecorder());

    const recording = result.current.recordUntilStopped();
    sendStatus({ hasError: true, error: 'The media server has crashed' });

    await expect(recording).rejects.toThrow('The media server has crashed');
  });
});
