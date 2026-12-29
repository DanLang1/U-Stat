import { jsonResponse } from '@/test/fetch';

import { startLiveReading } from '../liveReading';
import type { NarratedEvent } from '../narratedEvents';
import type { AudioSlice } from '../narrationCuts';

const mockCreatePart = jest.fn();
jest.mock('../narrationAudioFile', () => ({
  createNarrationAudioPart: (...part: unknown[]) => {
    mockCreatePart(...part);
    return 'audio';
  },
}));

const LINEUP = { startingSide: 'us', holder: null, players: ['Alex', 'Blair'] } as const;
const PASS: NarratedEvent = {
  side: 'us',
  result: 'complete',
  thrower: 'Alex',
  receiver: 'Blair',
  defender: null,
  huck: false,
  confidence: 'high',
  note: null,
  atSeconds: 1,
};
const LATER_PASS = { ...PASS, thrower: 'Blair', receiver: 'Alex', atSeconds: 6 };

/** Four seconds of talking and one of silence, over and over. */
function narrateFor(seconds: number): AudioSlice[] {
  return Array.from({ length: seconds * 10 }, (_, index) => ({
    endSeconds: (index + 1) / 10,
    loudness: index % 50 < 40 ? 55 : 30,
  }));
}

function arrangeReading() {
  const answers: ((response: Response) => void)[] = [];
  const fetchMock = jest
    .spyOn(global, 'fetch')
    .mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  const onEventsHeard = jest.fn();
  const reading = startLiveReading({
    audioFileName: 'point.wav',
    lineup: { ...LINEUP, players: [...LINEUP.players] },
    deviceId: 'device',
    onEventsHeard,
  });
  const answer = async (response: Response) => {
    answers.shift()?.(response);
    await new Promise((resolve) => setImmediate(resolve));
  };
  const getSentProgress = () => {
    const body = fetchMock.mock.lastCall?.[1]?.body as FormData;
    return JSON.parse(body.get('progress') as string);
  };
  return { reading, onEventsHeard, answer, fetchMock, getSentProgress };
}

describe('startLiveReading', () => {
  it('reads one part at a time, each from the pause before the last play', async () => {
    const { reading, onEventsHeard, answer, fetchMock, getSentProgress } = arrangeReading();

    reading.onAudio(narrateFor(5));
    reading.onAudio(narrateFor(10));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mockCreatePart).toHaveBeenLastCalledWith('point.wav', {
      readFor: 'plays',
      startSeconds: 0,
      endSeconds: 4.5,
    });
    await answer(jsonResponse({ events: [PASS] }));
    expect(onEventsHeard).toHaveBeenLastCalledWith([PASS], 4.5);

    reading.onAudio(narrateFor(10));
    expect(mockCreatePart).toHaveBeenLastCalledWith('point.wav', {
      readFor: 'plays',
      startSeconds: 0,
      endSeconds: 9.5,
    });
    await answer(jsonResponse({ events: [PASS, LATER_PASS] }));

    reading.onAudio(narrateFor(15));
    expect(mockCreatePart).toHaveBeenLastCalledWith('point.wav', {
      readFor: 'plays',
      startSeconds: 4.5,
      endSeconds: 14.5,
    });
    expect(getSentProgress()).toEqual({ seconds: 4.5, events: [PASS, LATER_PASS] });
  });

  it('leaves a part that is still being read when it stops for the last read', async () => {
    const { reading, onEventsHeard, answer } = arrangeReading();
    reading.onAudio(narrateFor(5));

    const progress = reading.stop();
    await answer(jsonResponse({ events: [PASS] }));

    expect(progress).toEqual({ seconds: 0, events: [] });
    expect(onEventsHeard).not.toHaveBeenCalled();
  });

  it('gives up for the rest of the recording when a part cannot be read', async () => {
    const { reading, answer, fetchMock } = arrangeReading();
    reading.onAudio(narrateFor(5));
    await answer(jsonResponse({ events: [PASS] }));
    fetchMock.mockRejectedValue(new Error('Failed to connect'));
    reading.onAudio(narrateFor(10));
    await new Promise((resolve) => setImmediate(resolve));

    reading.onAudio(narrateFor(15));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(reading.stop()).toMatchObject({ events: [PASS] });
  });
});
