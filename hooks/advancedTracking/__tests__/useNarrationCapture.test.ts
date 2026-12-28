import { act, renderHook } from '@testing-library/react-native';

import { useNarrationRecorder } from '@/hooks/advancedTracking/useNarrationRecorder';
import type { NarratedEvent } from '@/lib/advancedTracking/narration/narratedEvents';
import { deleteNarrationAudio } from '@/lib/advancedTracking/narration/narrationAudioFile';
import { reportError } from '@/lib/sentry';
import { usePendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import { jsonResponse, requestUrl } from '@/test/fetch';
import {
  ADVANCED_TEST_PARTICIPANTS,
  createAdvancedGameScenario,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import { useNarrationCapture } from '../useNarrationCapture';

jest.mock('@/lib/sentry');
jest.mock('@/hooks/advancedTracking/useNarrationRecorder', () => ({
  useNarrationRecorder: jest.fn(),
}));

const RECORDING_URI = 'file:///cache/Audio/recording.m4a';

const mockAudioFiles = new Map<string, string>();
jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  saveNarrationAudio: async (name: string, uri: string) => mockAudioFiles.set(name, uri),
  getNarrationAudioFile: (name: string) => mockAudioFiles.get(name),
  deleteNarrationAudio: jest.fn((name: string) => mockAudioFiles.delete(name)),
}));

const HEARD_EVENTS: NarratedEvent[] = [
  {
    side: 'us',
    result: 'complete',
    thrower: 'Alex',
    receiver: 'Blair',
    defender: null,
    huck: false,
    confidence: 'high',
    note: null,
    atSeconds: 3,
  },
  {
    side: 'opponent',
    result: 'block',
    thrower: null,
    receiver: null,
    defender: 'Casey',
    huck: false,
    confidence: 'high',
    note: null,
    atSeconds: 6,
  },
];

function getFormField(request: RequestInit | undefined, name: string): string {
  if (!(request?.body instanceof FormData)) throw new Error('The request has no form.');
  const value = request.body.get(name);
  if (typeof value !== 'string') throw new Error(`The form has no text field "${name}".`);
  return value;
}

async function arrangeNarratedPoint({
  isOffline = false,
  isStoppedByTimeLimit = false,
  events = HEARD_EVENTS,
} = {}) {
  let finishRecording = () => {};
  jest.mocked(useNarrationRecorder).mockReturnValue({
    requestPermission: async () => true,
    prepare: async () => {},
    recordUntilStopped: () =>
      new Promise((resolve) => {
        finishRecording = () => resolve(RECORDING_URI);
      }),
    stop: async () => finishRecording(),
  });
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(jsonResponse({ events }));
  if (isOffline) fetchMock.mockRejectedValueOnce(new Error('Failed to connect'));
  const recordNarratedPoint = jest.fn();
  const game = createAdvancedGameScenario().startPoint({ puller: UNTRACKED_PLAYER }).build();

  const renderCapture = () =>
    renderHook(() =>
      useNarrationCapture({ game, activePlayers: ADVANCED_TEST_PARTICIPANTS, recordNarratedPoint }),
    );
  const { result, unmount } = await renderCapture();
  await act(async () => {
    void result.current.toggleRecording();
  });
  const stopRecording = result.current.toggleRecording;
  if (isStoppedByTimeLimit) {
    await act(async () => finishRecording());
  } else {
    await act(() => stopRecording());
  }
  return { result, unmount, renderCapture, fetchMock, recordNarratedPoint, stopRecording };
}

describe('useNarrationCapture', () => {
  beforeEach(() => {
    mockAudioFiles.clear();
    usePendingNarrationsStore.setState({ pendingNarrations: [] });
  });

  it('tells the server which team has the disc and who is on the field', async () => {
    const { fetchMock } = await arrangeNarratedPoint();

    const [url, request] = fetchMock.mock.calls[0];
    expect(requestUrl(url)).toBe('https://api.u-stat.test/narrations');
    expect(JSON.parse(getFormField(request, 'lineup'))).toEqual({
      startingSide: 'us',
      holder: null,
      players: ADVANCED_TEST_PARTICIPANTS.map((player) => player.name),
    });
  });

  it('previews the heard events against the game before anything is saved', async () => {
    const { result, recordNarratedPoint } = await arrangeNarratedPoint();

    expect(result.current.review?.steps.map((step) => [step.kind, step.label])).toEqual([
      ['added', 'Alex picks up'],
      ['recorded', 'Alex → Blair'],
      ['rejected', 'Casey block'],
    ]);
    expect(recordNarratedPoint).not.toHaveBeenCalled();
  });

  it('reads a recording that the time limit stopped', async () => {
    const { result } = await arrangeNarratedPoint({ isStoppedByTimeLimit: true });

    expect(result.current.phase).toBe('review');
  });

  it('ignores a Stop that comes after the time limit', async () => {
    const { result, stopRecording } = await arrangeNarratedPoint({ isStoppedByTimeLimit: true });

    await act(() => stopRecording());

    expect(result.current.phase).toBe('review');
  });

  it('saves only the events left after one is removed', async () => {
    const { result, recordNarratedPoint } = await arrangeNarratedPoint();

    await act(() => result.current.review?.removeEvent(1));
    await act(() => result.current.review?.save());

    expect(recordNarratedPoint).toHaveBeenCalledWith(
      expect.objectContaining({ events: [HEARD_EVENTS[0]] }),
    );
    expect(result.current.phase).toBe('idle');
  });

  it('saves an unclear incomplete pass as the fault the user picks', async () => {
    const unclearThrowaway: NarratedEvent = {
      side: 'us',
      result: 'throwaway',
      thrower: 'Blair',
      receiver: 'Casey',
      defender: null,
      huck: false,
      confidence: 'low',
      note: 'Could also be a drop or a 50/50',
      atSeconds: 6,
    };
    const { result, recordNarratedPoint } = await arrangeNarratedPoint({
      events: [HEARD_EVENTS[0], unclearThrowaway],
    });
    expect(result.current.review?.steps.at(-1)).toMatchObject({
      label: 'Blair throwaway to Casey',
      note: 'Could also be a drop or a 50/50',
      incompletePassResult: 'throwaway',
    });

    await act(() => result.current.review?.setIncompletePassResult(1, 'drop'));

    expect(result.current.review?.steps.at(-1)).toMatchObject({
      label: 'Casey drops it',
      note: null,
      incompletePassResult: 'drop',
    });
    await act(() => result.current.review?.save());
    expect(recordNarratedPoint).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [
          HEARD_EVENTS[0],
          { ...unclearThrowaway, result: 'drop', confidence: 'high', note: null },
        ],
      }),
    );
  });

  it('keeps the recording when the upload fails and can send it again after a remount', async () => {
    const { result, unmount, renderCapture, fetchMock } = await arrangeNarratedPoint({
      isOffline: true,
    });
    expect(result.current.phase).toBe('pending');
    expect(result.current.errorMessage).toBe('No connection. Your recording is saved.');
    await unmount();

    const { result: reopened } = await renderCapture();
    expect(reopened.current.phase).toBe('pending');
    await act(() => reopened.current.retryPendingNarration());

    expect(reopened.current.phase).toBe('review');
    const [firstTry, secondTry] = fetchMock.mock.calls.map(([, request]) => request);
    expect(getFormField(secondTry, 'lineup')).toBe(getFormField(firstTry, 'lineup'));
    expect(secondTry?.headers).toEqual(firstTry?.headers);
  });

  it('keeps the recording when the review is closed without a choice', async () => {
    const { result, recordNarratedPoint } = await arrangeNarratedPoint();

    await act(() => result.current.review?.close());

    expect(result.current.phase).toBe('pending');
    expect(mockAudioFiles.size).toBe(1);
    expect(recordNarratedPoint).not.toHaveBeenCalled();
  });

  it('deletes the recording only once the game with its events is saved', async () => {
    const { result, recordNarratedPoint } = await arrangeNarratedPoint();
    let finishGameSave = () => {};
    recordNarratedPoint.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishGameSave = resolve;
      }),
    );

    await act(async () => {
      void result.current.review?.save();
    });
    expect(result.current.phase).toBe('saving');
    expect(result.current.review).toBeNull();
    expect(mockAudioFiles.size).toBe(1);

    await act(async () => finishGameSave());
    expect(result.current.phase).toBe('idle');
    expect(mockAudioFiles.size).toBe(0);
  });

  it('keeps the recording when the game cannot be saved', async () => {
    const saveError = new Error('The disk is full');
    const { result, recordNarratedPoint } = await arrangeNarratedPoint();
    recordNarratedPoint.mockRejectedValueOnce(saveError);

    await act(() => result.current.review?.save());

    expect(result.current.phase).toBe('pending');
    expect(result.current.errorMessage).toBe("Couldn't save the plays. Your recording is saved.");
    expect(reportError).toHaveBeenCalledWith('narration-save', saveError);
    expect(mockAudioFiles.size).toBe(1);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toHaveLength(1);
  });

  it('starts and stops the recorder once when the button is tapped twice', async () => {
    const recordUntilStopped = jest.fn(() => new Promise<string>(() => {}));
    const stop = jest.fn(() => new Promise<void>(() => {}));
    let allowMic = (_isAllowed: boolean) => {};
    const requestPermission = () =>
      new Promise<boolean>((resolve) => {
        allowMic = resolve;
      });
    jest.mocked(useNarrationRecorder).mockReturnValue({
      requestPermission,
      prepare: async () => {},
      recordUntilStopped,
      stop,
    });
    const game = createAdvancedGameScenario().startPoint({ puller: UNTRACKED_PLAYER }).build();
    const { result } = await renderHook(() =>
      useNarrationCapture({
        game,
        activePlayers: ADVANCED_TEST_PARTICIPANTS,
        recordNarratedPoint: jest.fn(),
      }),
    );
    const tap = () =>
      act(async () => {
        void result.current.toggleRecording();
      });

    await tap();
    await tap();
    expect(result.current.phase).toBe('starting');
    await act(async () => allowMic(true));
    expect(result.current.phase).toBe('recording');
    expect(recordUntilStopped).toHaveBeenCalledTimes(1);

    await tap();
    await tap();
    expect(result.current.phase).toBe('stopping');
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('closes the review after a save even when the recording cannot be deleted', async () => {
    const deleteError = new Error('The file does not exist');
    jest.mocked(deleteNarrationAudio).mockImplementationOnce(() => {
      throw deleteError;
    });
    const { result, recordNarratedPoint } = await arrangeNarratedPoint();

    await act(() => result.current.review?.save());

    expect(result.current.phase).toBe('idle');
    expect(result.current.review).toBeNull();
    expect(recordNarratedPoint).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledWith('narration-audio-delete', deleteError);
  });
});
