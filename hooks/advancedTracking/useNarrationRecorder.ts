import {
  AudioQuality,
  IOSOutputFormat,
  type RecordingOptions,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';

import { buildWaveform } from '@/lib/advancedTracking/narration/waveform';
import { MAX_NARRATION_SECONDS } from '@/lib/constants';
import { reportError } from '@/lib/sentry';

/** Small enough to upload on a weak connection; Whisper reads 16 kHz mono, so more adds nothing. */
const RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac', audioSource: 'voice_recognition' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.HIGH },
  web: {},
};

const LOUDNESS_INTERVAL_MS = 100;

export interface NarrationRecording {
  uri: string;
  /** Bar heights from 0 to 1. */
  waveform: number[];
}

export interface NarrationRecorder {
  requestPermission: () => Promise<boolean>;
  prepare: () => Promise<void>;
  /** Resolves once `stop` or the time limit ends the recording. */
  recordUntilStopped: () => Promise<NarrationRecording>;
  stop: () => Promise<void>;
}

export function useNarrationRecorder(): NarrationRecorder {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);

  const recordUntilStopped = () =>
    new Promise<NarrationRecording>((resolve, reject) => {
      const loudness: number[] = [];
      const loudnessTimer = setInterval(() => {
        const { metering } = recorder.getStatus();
        if (metering != null) loudness.push(metering);
      }, LOUDNESS_INTERVAL_MS);
      const subscription = recorder.addListener('recordingStatusUpdate', (status) => {
        if (!status.isFinished) return;
        subscription.remove();
        clearInterval(loudnessTimer);
        setAudioModeAsync({ allowsRecording: false }).catch((error: unknown) =>
          reportError('narration-audio-mode', error),
        );
        if (status.hasError || status.url == null) {
          reject(new Error(status.error ?? 'The recording failed.'));
        } else {
          resolve({ uri: status.url, waveform: buildWaveform(loudness) });
        }
      });
      recorder.record({ forDuration: MAX_NARRATION_SECONDS });
    });

  return {
    requestPermission: async () => (await requestRecordingPermissionsAsync()).granted,
    prepare: async () => {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
    },
    recordUntilStopped,
    stop: () => recorder.stop(),
  };
}
