import { reportError } from '@/lib/sentry';

import { createNarrationAudioPart } from './narrationAudioFile';
import { type AudioSlice, findNextCut, hasSpeech } from './narrationCuts';
import {
  getNarrationFailure,
  isConnectionFailure,
  type NarrationLineup,
  requestNarrationWords,
} from './narrationRequest';

const UPDATE_SECONDS = 1.5;

export interface HeardWord {
  /** From the start of the recording. */
  atSeconds: number;
  text: string;
  /** False until the next pause, because what follows a word can change how it is heard. */
  isSettled: boolean;
}

interface LiveWordsInput {
  audioFileName: string;
  lineup: NarrationLineup;
  deviceId: string;
  /** Gets every word heard so far. */
  onWordsHeard: (words: HeardWord[]) => void;
}

export interface LiveWords {
  /** Takes every slice recorded so far, each time there is a new one. */
  onAudio: (slices: AudioSlice[]) => void;
  stop: () => void;
}

/** Has the words of a recording written down while the user is still talking. */
export function startLiveWords({
  audioFileName,
  lineup,
  deviceId,
  onWordsHeard,
}: LiveWordsInput): LiveWords {
  let settledWords: HeardWord[] = [];
  let settledUntil = 0;
  let checkedUntil = 0;
  let phase: 'listening' | 'hearing' | 'stopped' = 'listening';

  const hear = async (startSeconds: number, endSeconds: number, isSettled: boolean) => {
    phase = 'hearing';
    try {
      const audio = createNarrationAudioPart(audioFileName, {
        readFor: 'words',
        startSeconds,
        endSeconds,
      });
      const words = await requestNarrationWords(audio, lineup, deviceId);
      if (phase !== 'hearing') return;
      phase = 'listening';
      const newWords = words.map(({ atSeconds, text }) => ({
        atSeconds: startSeconds + atSeconds,
        text,
        isSettled,
      }));
      const heardWords = [...settledWords, ...newWords];
      if (isSettled) settledWords = heardWords;
      onWordsHeard(heardWords);
    } catch (error) {
      if (getNarrationFailure(error).shouldReport) reportError('narration-live-words', error);
      if (phase === 'hearing') phase = isConnectionFailure(error) ? 'listening' : 'stopped';
    }
  };

  return {
    onAudio: (slices) => {
      if (phase !== 'listening') return;
      const startSeconds = settledUntil;
      const cutSeconds = findNextCut(slices, startSeconds);
      const endSeconds = cutSeconds ?? slices[slices.length - 1].endSeconds;
      if (cutSeconds == null && endSeconds - checkedUntil < UPDATE_SECONDS) return;

      checkedUntil = endSeconds;
      if (cutSeconds != null) settledUntil = cutSeconds;
      // Speech recognition makes up words for silence.
      if (hasSpeech(slices, startSeconds, endSeconds)) {
        void hear(startSeconds, endSeconds, cutSeconds != null);
      }
    },
    stop: () => {
      phase = 'stopped';
    },
  };
}
