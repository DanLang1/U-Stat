import { renderHook } from '@testing-library/react-native';

import { MAX_NARRATION_SECONDS } from '@/lib/constants';
import { audioStream, hear } from '@/test/mocks/expoAudio';

import { useNarrationRecorder } from '../useNarrationRecorder';

const mockWriter = { append: jest.fn(), finish: jest.fn() };
jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  NARRATION_SAMPLE_RATE: 16000,
  createNarrationAudio: () => mockWriter,
}));

describe('useNarrationRecorder', () => {
  it('saves the audio as it comes in, and tells how loud it was', async () => {
    const { result } = await renderHook(() => useNarrationRecorder());
    const onAudio = jest.fn();

    const { finished } = await result.current.start('point.wav', onAudio);
    hear('speech', 1);
    hear('silence', 1);
    expect(mockWriter.append).toHaveBeenCalledTimes(20);
    expect(onAudio.mock.lastCall[0]).toHaveLength(20);
    expect(onAudio.mock.lastCall[0].at(-1).endSeconds).toBe(2);
    result.current.stop();

    const { waveform } = await finished;
    expect(waveform).toEqual([...Array(10).fill(1), ...Array(10).fill(0)]);
    expect(mockWriter.finish).toHaveBeenCalledTimes(1);

    hear('speech', 1);
    expect(mockWriter.append).toHaveBeenCalledTimes(20);
  });

  it('stops by itself at the time limit', async () => {
    const { result } = await renderHook(() => useNarrationRecorder());

    const { finished } = await result.current.start('point.wav', () => {});
    hear('silence', MAX_NARRATION_SECONDS - 1);
    expect(audioStream.stop).not.toHaveBeenCalled();
    hear('silence', 1);

    await expect(finished).resolves.toBeDefined();
  });
});
