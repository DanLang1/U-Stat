import { act, renderHook } from '@testing-library/react-native';

import {
  type NarrationRecording,
  useNarrationRecorder,
} from '@/hooks/advancedTracking/useNarrationRecorder';
import {
  type LiveNarration,
  startLiveNarration,
} from '@/lib/advancedTracking/narration/liveNarration';
import { usePendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import {
  ADVANCED_TEST_PARTICIPANTS,
  createAdvancedGameScenario,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import { useNarrationCapture } from '../useNarrationCapture';

jest.mock('@/hooks/advancedTracking/useNarrationRecorder', () => ({
  useNarrationRecorder: jest.fn(),
}));

jest.mock('@/lib/advancedTracking/narration/liveNarration', () => ({
  startLiveNarration: jest.fn(),
}));

const mockDeleteNarrationAudio = jest.fn();
jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  deleteNarrationAudio: (fileName: string) => mockDeleteNarrationAudio(fileName),
}));

const RECORDING = { waveform: [0.2, 1] };
const HEARD_BY_STOP = {
  progress: { seconds: 4, events: [] },
  unreadWords: [{ atSeconds: 5, text: 'Alex', isSettled: true }],
};

async function arrangeCapture() {
  let finishRecording = () => {};
  let allowMic = () => {};
  const recorder = {
    requestPermission: () =>
      new Promise<boolean>((resolve) => {
        allowMic = () => resolve(true);
      }),
    start: jest.fn(async () => ({
      finished: new Promise<NarrationRecording>((resolve) => {
        finishRecording = () => resolve(RECORDING);
      }),
    })),
    stop: jest.fn(),
  };
  jest.mocked(useNarrationRecorder).mockReturnValue(recorder);
  const liveNarration: LiveNarration = { onAudio: () => {}, stop: () => HEARD_BY_STOP };
  jest.mocked(startLiveNarration).mockReturnValue(liveNarration);
  const readPendingNarration = jest.fn(async () => {});
  usePendingNarrationsStore.setState({ pendingNarrations: [], readPendingNarration });

  const game = createAdvancedGameScenario().startPoint({ puller: UNTRACKED_PLAYER }).build();
  const pointId = game.points[0].id;
  const { result } = await renderHook(() =>
    useNarrationCapture({ game, pointId, activePlayers: ADVANCED_TEST_PARTICIPANTS }),
  );
  const tap = (toggleRecording = result.current.toggleRecording) =>
    act(async () => {
      void toggleRecording();
    });

  return {
    result,
    recorder,
    readPendingNarration,
    pointId,
    tap,
    allowMic: () => act(async () => allowMic()),
    finishRecording: (seconds = 5) => {
      jest.spyOn(Date, 'now').mockReturnValueOnce(Date.now() + seconds * 1000);
      return act(async () => finishRecording());
    },
  };
}

describe('useNarrationCapture', () => {
  it('keeps the recording with who was on the field, and has the rest of it read', async () => {
    const { recorder, tap, allowMic, finishRecording, readPendingNarration, pointId } =
      await arrangeCapture();

    await tap();
    await allowMic();
    await tap();
    await finishRecording();

    const [narration] = usePendingNarrationsStore.getState().pendingNarrations;
    expect(narration).toMatchObject({
      pointId,
      waveform: RECORDING.waveform,
      ...HEARD_BY_STOP,
      lineup: {
        startingSide: 'us',
        holder: null,
        players: ADVANCED_TEST_PARTICIPANTS.map((player) => player.name),
      },
    });
    expect(recorder.start).toHaveBeenCalledWith(narration.audioFileName, expect.any(Function));
    expect(mockDeleteNarrationAudio).not.toHaveBeenCalled();
    expect(readPendingNarration).toHaveBeenCalledWith(narration.id);
  });

  it('keeps nothing when Record and Stop were tapped by accident', async () => {
    const { result, tap, allowMic, finishRecording, readPendingNarration } = await arrangeCapture();

    await tap();
    await allowMic();
    await tap();
    await finishRecording(0);

    expect(result.current).toMatchObject({ phase: 'idle', errorMessage: null });
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
    expect(readPendingNarration).not.toHaveBeenCalled();
    expect(mockDeleteNarrationAudio).toHaveBeenCalledTimes(1);
  });

  it('starts and stops the recorder once when the button is tapped twice', async () => {
    const { result, recorder, tap, allowMic } = await arrangeCapture();

    await tap();
    await tap();
    expect(result.current.phase).toBe('starting');
    await allowMic();
    expect(result.current.phase).toBe('recording');
    expect(recorder.start).toHaveBeenCalledTimes(1);

    await tap();
    await tap();
    expect(result.current.phase).toBe('stopping');
    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });

  it('ignores a Stop that comes after the time limit', async () => {
    const { result, tap, allowMic, finishRecording } = await arrangeCapture();
    await tap();
    await allowMic();
    const stopRecording = result.current.toggleRecording;
    await finishRecording();

    await tap(stopRecording);

    expect(result.current.phase).toBe('idle');
  });
});
