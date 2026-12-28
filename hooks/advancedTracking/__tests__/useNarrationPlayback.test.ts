import { act, renderHook } from '@testing-library/react-native';

import { audioPlayer } from '@/test/mocks/expoAudio';

import { useNarrationPlayback } from '../useNarrationPlayback';

describe('useNarrationPlayback', () => {
  it('stays paused when the user pauses before the seek is done', async () => {
    let finishSeek = () => {};
    audioPlayer.seekTo.mockReturnValueOnce(
      new Promise((resolve) => {
        finishSeek = resolve;
      }),
    );
    const { result } = await renderHook(() => useNarrationPlayback('narration-1.m4a'));

    await act(async () => {
      void result.current.playFrom(4);
    });
    await act(async () => result.current.pause());
    await act(async () => finishSeek());

    expect(result.current.isPlaying).toBe(false);
  });
});
