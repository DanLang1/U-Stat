import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';

import { getNarrationAudioFile } from '@/lib/advancedTracking/narration/narrationAudioFile';
import { reportError } from '@/lib/sentry';

/** The time a play was said is approximate, so playback starts a little before it. */
const LEAD_SECONDS = 0.5;

export interface NarrationPlayback {
  isPlaying: boolean;
  playFrom: (seconds: number) => Promise<void>;
  stop: () => void;
}

export function useNarrationPlayback(audioFileName: string): NarrationPlayback {
  const player = useAudioPlayer(getNarrationAudioFile(audioFileName).uri);
  const { playing } = useAudioPlayerStatus(player);

  const playFrom = async (seconds: number) => {
    try {
      // The iPhone's silent switch mutes playback otherwise.
      await setAudioModeAsync({ playsInSilentMode: true });
      await player.seekTo(Math.max(0, seconds - LEAD_SECONDS));
      player.play();
    } catch (error) {
      reportError('narration-playback', error);
    }
  };

  return { isPlaying: playing, playFrom, stop: () => player.pause() };
}
