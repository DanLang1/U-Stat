import { renderHook } from '@testing-library/react-native';

import { useExclusivePlayback } from '../useExclusivePlayback';

const FIRST = { id: 'first' };
const SECOND = { id: 'second' };

describe('useExclusivePlayback', () => {
  it('pauses the recording that was playing when another one starts', async () => {
    const pauseFirst = jest.fn();
    const pauseSecond = jest.fn();
    const { result } = await renderHook(() => useExclusivePlayback([FIRST, SECOND]));

    result.current.pauseOthers(FIRST.id, pauseFirst);
    result.current.pauseOthers(SECOND.id, pauseSecond);

    expect(pauseFirst).toHaveBeenCalledTimes(1);
    expect(pauseSecond).not.toHaveBeenCalled();
  });

  it('leaves the closed player of a recording that left the list alone', async () => {
    const pauseFirst = jest.fn();
    const { result, rerender } = await renderHook(useExclusivePlayback, {
      initialProps: [FIRST, SECOND],
    });
    result.current.pauseOthers(FIRST.id, pauseFirst);

    await rerender([SECOND]);
    result.current.pauseOthers(SECOND.id, jest.fn());

    expect(pauseFirst).not.toHaveBeenCalled();
  });
});
