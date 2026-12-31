import { AppState } from 'react-native';

import type { NarratedEvent } from '@/lib/advancedTracking/narration/narratedEvents';
import { MAX_NARRATION_RETRIES } from '@/lib/constants';
import { startNarrationRetries } from '@/store/advancedTracking/narrationRetries';
import { usePendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import { jsonResponse } from '@/test/fetch';
import { ADVANCED_TEST_PARTICIPANTS } from '@/test/fixtures/advancedGameBuilder';
import { arrangeAdvancedPickupGame } from '@/test/fixtures/domain';
import { resetAllStores } from '@/test/fixtures/resetStores';

jest.mock('@/lib/sentry');

const mockTriedRecordings: string[] = [];
jest.mock('@/lib/advancedTracking/narration/narrationAudioFile', () => ({
  createNarrationAudioPart: (fileName: string) => {
    mockTriedRecordings.push(fileName);
    return fileName;
  },
  deleteNarrationAudio: () => {},
}));

const PASS: NarratedEvent = {
  side: 'us',
  result: 'complete',
  thrower: null,
  receiver: 'Blair',
  defender: null,
  huck: false,
  confidence: 'high',
  note: null,
  atSeconds: 1,
};

let returnToApp = () => {};
const loseConnection = () =>
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Failed to connect'));
const answerWith = (status: number, body: object) =>
  jest.spyOn(global, 'fetch').mockImplementation(async () => jsonResponse(body, status));
const connect = () => answerWith(200, { events: [PASS] });

function addRecordings(...ids: string[]) {
  const { id: gameId, points } = arrangeAdvancedPickupGame({ startedAt: Date.now() });
  ids.forEach((id) =>
    usePendingNarrationsStore.getState().addPendingNarration({
      id,
      gameId,
      pointId: points[0].id,
      audioFileName: id,
      waveform: [1],
      recordingStartedAt: Date.now(),
      activePlayers: ADVANCED_TEST_PARTICIPANTS,
      lineup: { startingSide: 'us', holder: 'Alex', players: ['Alex', 'Blair'] },
      progress: { seconds: 0, events: [] },
      unreadWords: [],
    }),
  );
}

const read = (id: string) => usePendingNarrationsStore.getState().readPendingNarration(id);
const waitSeconds = (seconds: number) => jest.advanceTimersByTimeAsync(seconds * 1000);

function takeTriedRecordings() {
  return mockTriedRecordings.splice(0);
}

describe('recordings that could not be read', () => {
  beforeAll(() => {
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      returnToApp = () => listener('active');
      return { remove: () => {} };
    });
    startNarrationRetries();
  });

  beforeEach(() => {
    jest.useFakeTimers();
    resetAllStores();
    returnToApp();
    takeTriedRecordings();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('are tried less and less often without a connection, the oldest standing in for all', async () => {
    loseConnection();
    addRecordings('older', 'newer');
    await read('newer');
    takeTriedRecordings();

    await waitSeconds(29);
    expect(takeTriedRecordings()).toEqual([]);
    await waitSeconds(1);
    expect(takeTriedRecordings()).toEqual(['older']);
    await waitSeconds(59);
    expect(takeTriedRecordings()).toEqual([]);
    await waitSeconds(1);
    expect(takeTriedRecordings()).toEqual(['older']);
    await waitSeconds(2 * 60 + 5 * 60 + 5 * 60);
    expect(takeTriedRecordings()).toEqual(['older', 'older', 'older']);
  });

  it('are all read, oldest first, as soon as another one gets through', async () => {
    loseConnection();
    addRecordings('first', 'second', 'third');
    await read('first');
    await read('second');
    takeTriedRecordings();

    connect();
    await read('third');
    await waitSeconds(0);

    expect(takeTriedRecordings()).toEqual(['third', 'first', 'second']);
    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
  });

  it('are tried when the user comes back to the app', async () => {
    addRecordings('left-behind');
    connect();

    returnToApp();
    await waitSeconds(0);

    expect(usePendingNarrationsStore.getState().pendingNarrations).toEqual([]);
  });

  it('are left to the user once the server keeps failing', async () => {
    answerWith(502, { error: 'reading_failed' });
    addRecordings('failing', 'other');
    await read('failing');
    takeTriedRecordings();

    await waitSeconds(60 * 60);
    returnToApp();
    await waitSeconds(60 * 60);

    const triedRecordings = takeTriedRecordings();
    expect(triedRecordings.slice(0, 2)).toEqual(['failing', 'other']);
    expect(triedRecordings).toHaveLength(2 * MAX_NARRATION_RETRIES);
  });

  it('are not tried again once the daily limit is reached', async () => {
    answerWith(429, { error: 'device_limit' });
    addRecordings('over-the-limit');
    await read('over-the-limit');
    takeTriedRecordings();

    await waitSeconds(60 * 60);

    expect(takeTriedRecordings()).toEqual([]);
  });
});
