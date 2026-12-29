import { startLiveReading } from './liveReading';
import { type HeardWord, startLiveWords } from './liveWords';
import type { NarratedEvent } from './narratedEvents';
import type { AudioSlice } from './narrationCuts';
import type { NarrationLineup, NarrationProgress } from './narrationRequest';

/** What was heard of a recording that is not fully read yet. */
export interface HeardSoFar {
  /** The last one can still change. */
  events: NarratedEvent[];
  /** Said after the latest play. */
  unreadWords: HeardWord[];
}

export const NOTHING_HEARD: HeardSoFar = { events: [], unreadWords: [] };

interface LiveNarrationInput {
  audioFileName: string;
  lineup: NarrationLineup;
  deviceId: string;
  onHeard: (heard: HeardSoFar) => void;
}

export interface LiveNarration {
  /** Takes every slice recorded so far, each time there is a new one. */
  onAudio: (slices: AudioSlice[]) => void;
  stop: () => { progress: NarrationProgress; unreadWords: HeardWord[] };
}

/** Shows the user their words soon after they say them, then the plays in their place. */
export function startLiveNarration({ onHeard, ...recording }: LiveNarrationInput): LiveNarration {
  let events: NarratedEvent[] = [];
  let words: HeardWord[] = [];
  let playsReadUntil = 0;

  const getUnreadWords = () => words.filter(({ atSeconds }) => atSeconds >= playsReadUntil);
  const showHeard = () => onHeard({ events, unreadWords: getUnreadWords() });

  const liveReading = startLiveReading({
    ...recording,
    onEventsHeard: (heardEvents, readUntilSeconds) => {
      // Words that led to no play stay, so they don't seem lost.
      if (heardEvents.length > events.length) playsReadUntil = readUntilSeconds;
      events = heardEvents;
      showHeard();
    },
  });
  const liveWords = startLiveWords({
    ...recording,
    onWordsHeard: (heardWords) => {
      words = heardWords;
      showHeard();
    },
  });

  return {
    onAudio: (slices) => {
      liveWords.onAudio(slices);
      liveReading.onAudio(slices);
    },
    stop: () => {
      liveWords.stop();
      return { progress: liveReading.stop(), unreadWords: getUnreadWords() };
    },
  };
}
