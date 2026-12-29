import { jsonResponse, requestUrl } from '@/test/fetch';

import { startLiveNarration } from '../liveNarration';
import type { NarratedEvent } from '../narratedEvents';
import type { AudioSlice } from '../narrationCuts';
import type { NarrationWord } from '../narrationRequest';

const mockCreatePart = jest.fn();
jest.mock('../narrationAudioFile', () => ({
  createNarrationAudioPart: (...part: unknown[]) => {
    mockCreatePart(...part);
    return 'audio';
  },
}));

const PASS: NarratedEvent = {
  side: 'us',
  result: 'complete',
  thrower: 'Alex',
  receiver: 'Blair',
  defender: null,
  huck: false,
  confidence: 'high',
  note: null,
  atSeconds: 1.2,
};

/** One silent second, then four of talking and one of silence, over and over. */
function narrateFor(seconds: number): AudioSlice[] {
  return Array.from({ length: seconds * 10 }, (_, index) => ({
    endSeconds: (index + 1) / 10,
    loudness: index % 50 < 10 ? 30 : 55,
  }));
}

const say = (text: string, atSeconds: number): NarrationWord => ({ atSeconds, text });

function arrangeNarration() {
  const wordAnswers: (() => Promise<Response>)[] = [];
  const playAnswers: (() => Promise<Response>)[] = [];
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation((input) => {
    const answers = requestUrl(input).endsWith('/words') ? wordAnswers : playAnswers;
    return answers.shift()?.() ?? new Promise(() => {});
  });
  const onHeard = jest.fn();
  const narration = startLiveNarration({
    audioFileName: 'point.wav',
    lineup: { startingSide: 'us', holder: null, players: ['Alex', 'Blair'] },
    deviceId: 'device',
    onHeard,
  });

  return {
    narration,
    onHeard,
    fetchMock,
    hearFor: async (seconds: number) => {
      narration.onAudio(narrateFor(seconds));
      await new Promise((resolve) => setImmediate(resolve));
    },
    willHear: (...words: NarrationWord[]) => wordAnswers.push(async () => jsonResponse({ words })),
    willFailToHear: (failure: () => Promise<Response>) => wordAnswers.push(failure),
    willRead: (...events: NarratedEvent[]) =>
      playAnswers.push(async () => jsonResponse({ events })),
  };
}

describe('startLiveNarration', () => {
  beforeEach(() => mockCreatePart.mockClear());

  it('corrects the latest words until there is a pause', async () => {
    const { narration, onHeard, hearFor, willHear } = arrangeNarration();

    willHear(say('Alec', 1.2));
    await hearFor(2);
    expect(onHeard).toHaveBeenLastCalledWith({
      events: [],
      unreadWords: [{ atSeconds: 1.2, text: 'Alec', isSettled: false }],
    });

    willHear(say('Alex', 1.2), say('throws', 1.9));
    await hearFor(6);
    expect(mockCreatePart).toHaveBeenCalledWith('point.wav', {
      readFor: 'words',
      startSeconds: 0,
      endSeconds: 5.5,
    });

    willHear(say('to', 0.7));
    await hearFor(8);
    expect(narration.stop().unreadWords).toEqual([
      { atSeconds: 1.2, text: 'Alex', isSettled: true },
      { atSeconds: 1.9, text: 'throws', isSettled: true },
      { atSeconds: 6.2, text: 'to', isSettled: false },
    ]);
  });

  it('puts plays in the place of their words, and keeps words that led to none', async () => {
    const { narration, onHeard, hearFor, willHear, willRead } = arrangeNarration();
    const words = [say('Alex', 1.2), say('to', 1.5), say('Blair', 1.7)];

    willHear(...words);
    willRead();
    await hearFor(6);
    expect(onHeard).toHaveBeenLastCalledWith({
      events: [],
      unreadWords: words.map((word) => ({ ...word, isSettled: true })),
    });

    willHear(say('Nice', 1));
    willRead(PASS);
    await hearFor(11);
    expect(onHeard).toHaveBeenLastCalledWith({ events: [PASS], unreadWords: [] });
    expect(narration.stop()).toEqual({
      progress: { seconds: 0, events: [PASS] },
      unreadWords: [],
    });
  });

  it('asks for no words while nobody speaks', async () => {
    const { narration, fetchMock } = arrangeNarration();

    narration.onAudio(narrateFor(1));
    narration.onAudio(
      Array.from({ length: 60 }, (_, index) => ({ endSeconds: (index + 1) / 10, loudness: 30 })),
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('goes on after a lost connection, but not after the limit is reached', async () => {
    const { hearFor, willFailToHear } = arrangeNarration();
    const countWordRequests = () =>
      mockCreatePart.mock.calls.filter(([, { readFor }]) => readFor === 'words').length;

    willFailToHear(() => Promise.reject(new Error('Failed to connect')));
    await hearFor(2);
    willFailToHear(async () => jsonResponse({ error: 'device_limit' }, 429));
    await hearFor(4);
    expect(countWordRequests()).toBe(2);

    await hearFor(6);
    expect(countWordRequests()).toBe(2);
  });
});
