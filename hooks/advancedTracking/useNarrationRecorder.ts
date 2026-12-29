import {
  type AudioStreamOptions,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioStream,
} from 'expo-audio';

import {
  createNarrationAudio,
  NARRATION_SAMPLE_RATE,
} from '@/lib/advancedTracking/narration/narrationAudioFile';
import { type AudioSlice, getLoudness } from '@/lib/advancedTracking/narration/narrationCuts';
import { buildWaveform } from '@/lib/advancedTracking/narration/waveform';
import { MAX_NARRATION_SECONDS } from '@/lib/constants';
import { reportError } from '@/lib/sentry';

const STREAM_OPTIONS: AudioStreamOptions = {
  sampleRate: NARRATION_SAMPLE_RATE,
  channels: 1,
  encoding: 'int16',
};

export interface NarrationRecording {
  /** Bar heights from 0 to 1. */
  waveform: number[];
}

export interface NarrationRecorder {
  requestPermission: () => Promise<boolean>;
  /**
   * Resolves once the mic is on. `onAudio` gets every slice recorded so far, each time there is a
   * new one.
   */
  start: (
    audioFileName: string,
    onAudio: (slices: AudioSlice[]) => void,
  ) => Promise<StartedNarrationRecording>;
  stop: () => void;
}

interface StartedNarrationRecording {
  /** Resolves once `stop` or the time limit ends the recording. */
  finished: Promise<NarrationRecording>;
}

/** Saves the audio as it comes in, so parts of it can be read before the recording ends. */
export function useNarrationRecorder(): NarrationRecorder {
  const { stream } = useAudioStream(STREAM_OPTIONS);

  const recordStream = (audioFileName: string, onAudio: (slices: AudioSlice[]) => void) => {
    const audio = createNarrationAudio(audioFileName);
    const slices: AudioSlice[] = [];
    let sampleCount = 0;

    const audioSubscription = stream.addListener('audioStreamBuffer', ({ data }) => {
      const samples = new Int16Array(data);
      audio.append(samples);
      sampleCount += samples.length;
      const endSeconds = sampleCount / NARRATION_SAMPLE_RATE;
      slices.push({ endSeconds, loudness: getLoudness(samples) });
      onAudio(slices);
      if (endSeconds >= MAX_NARRATION_SECONDS) stream.stop();
    });

    return new Promise<NarrationRecording>((resolve) => {
      const statusSubscription = stream.addListener('audioStreamStatus', ({ isStreaming }) => {
        if (isStreaming) return;
        audioSubscription.remove();
        statusSubscription.remove();
        audio.finish();
        setAudioModeAsync({ allowsRecording: false }).catch((error: unknown) =>
          reportError('narration-audio-mode', error),
        );
        resolve({ waveform: buildWaveform(slices.map(({ loudness }) => loudness)) });
      });
    });
  };

  return {
    requestPermission: async () => (await requestRecordingPermissionsAsync()).granted,
    start: async (audioFileName, onAudio) => {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await stream.start();
      return { finished: recordStream(audioFileName, onAudio) };
    },
    stop: () => stream.stop(),
  };
}
