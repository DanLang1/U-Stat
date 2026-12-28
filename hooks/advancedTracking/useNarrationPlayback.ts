import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useRef } from 'react';

import { getNarrationAudioFile } from '@/lib/advancedTracking/narration/narrationAudioFile';
import { reportError } from '@/lib/sentry';

const PROGRESS_INTERVAL_MS = 100;

export interface NarrationPlayback {
  isPlaying: boolean;
  currentSeconds: number;
  /** 0 until the recording is loaded. */
  durationSeconds: number;
  playFrom: (seconds: number) => Promise<void>;
  pause: () => void;
}

export function useNarrationPlayback(audioFileName: string): NarrationPlayback {
  const player = useAudioPlayer(getNarrationAudioFile(audioFileName).uri, {
    updateInterval: PROGRESS_INTERVAL_MS,
  });
  const { playing, currentTime, duration } = useAudioPlayerStatus(player);
  const lastRequest = useRef(0);

  const playFrom = async (seconds: number) => {
    lastRequest.current += 1;
    const request = lastRequest.current;
    try {
      // The iPhone's silent switch mutes playback otherwise.
      await setAudioModeAsync({ playsInSilentMode: true });
      await player.seekTo(Math.max(0, seconds));
      // The user can pause, or jump somewhere else, before the seek is done.
      if (request === lastRequest.current) player.play();
    } catch (error) {
      reportError('narration-playback', error);
    }
  };

  const pause = () => {
    lastRequest.current += 1;
    player.pause();
  };

  return {
    isPlaying: playing,
    currentSeconds: currentTime,
    durationSeconds: duration,
    playFrom,
    pause,
  };
}
