import { useState } from 'react';

import { useNarrationRecorder } from '@/hooks/advancedTracking/useNarrationRecorder';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import {
  type HeardSoFar,
  NOTHING_HEARD,
  startLiveNarration,
} from '@/lib/advancedTracking/narration/liveNarration';
import type { NarrationPlayer } from '@/lib/advancedTracking/narration/narratedEvents';
import { deleteNarrationAudio } from '@/lib/advancedTracking/narration/narrationAudioFile';
import { buildLiveWaveform } from '@/lib/advancedTracking/narration/waveform';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { MIN_NARRATION_SECONDS } from '@/lib/constants';
import { reportError } from '@/lib/sentry';
import { generateId } from '@/lib/utils';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';

type RecordingState =
  /** `errorMessage` says why the last attempt failed. */
  | { phase: 'idle'; errorMessage: string | null }
  /** A second tap must not start it again. */
  | { phase: 'starting' }
  | { phase: 'recording'; startedAt: number }
  /** A second tap must not stop it again. */
  | { phase: 'stopping'; startedAt: number };

const IDLE: RecordingState = { phase: 'idle', errorMessage: null };

export interface NarrationCaptureControls {
  phase: RecordingState['phase'];
  errorMessage: string | null;
  /** Null when nothing is being recorded. */
  recordingStartedAt: number | null;
  /** The last few seconds of what is being recorded, as bar heights from 0 to 1. */
  liveWaveform: number[];
  /** The plays and words heard so far in what is being recorded. */
  heard: HeardSoFar;
  toggleRecording: () => Promise<void>;
}

interface UseNarrationCaptureInput {
  game: AdvancedTrackedGame;
  pointId: string;
  activePlayers: NarrationPlayer[];
}

/** Records a possession, keeps the recording on the phone, and has it read as it is being said. */
export function useNarrationCapture({
  game,
  pointId,
  activePlayers,
}: UseNarrationCaptureInput): NarrationCaptureControls {
  const [recordingState, setRecordingState] = useState<RecordingState>(IDLE);
  const [liveWaveform, setLiveWaveform] = useState<number[]>([]);
  const [heard, setHeard] = useState<HeardSoFar>(NOTHING_HEARD);
  const recorder = useNarrationRecorder();
  const { deviceId, addPendingNarration, readPendingNarration } =
    useTrackedPendingNarrationsStore();

  const createNarration = (): Omit<
    PendingNarration,
    'waveform' | 'recordingStartedAt' | 'progress' | 'unreadWords'
  > => {
    const { activeSideId, holderFor } = getLivePlayState(game);
    const holder = holderFor(game.focusSideId);
    const holderName =
      holder?.refType === 'participant'
        ? activePlayers.find((player) => player.id === holder.participantId)?.name
        : undefined;
    const id = generateId();
    return {
      id,
      gameId: game.id,
      pointId,
      audioFileName: `narration-${id}.wav`,
      activePlayers: activePlayers.map((player) => ({ id: player.id, name: player.name })),
      lineup: {
        startingSide: activeSideId === game.focusSideId ? 'us' : 'opponent',
        holder: holderName ?? null,
        players: activePlayers.map((player) => player.name),
      },
    };
  };

  const recordNarration = async () => {
    setRecordingState({ phase: 'starting' });
    if (!(await recorder.requestPermission())) {
      setRecordingState({
        phase: 'idle',
        errorMessage: 'Allow microphone access in Settings to narrate.',
      });
      return;
    }

    const narration = createNarration();
    const { audioFileName, lineup } = narration;
    setLiveWaveform([]);
    setHeard(NOTHING_HEARD);
    const liveNarration = startLiveNarration({
      audioFileName,
      lineup,
      deviceId,
      onHeard: setHeard,
    });
    const { finished } = await recorder.start(audioFileName, (slices) => {
      setLiveWaveform(buildLiveWaveform(slices.map(({ loudness }) => loudness)));
      liveNarration.onAudio(slices);
    });
    const recordingStartedAt = Date.now();
    setRecordingState({ phase: 'recording', startedAt: recordingStartedAt });

    const { waveform } = await finished;
    const { progress, unreadWords } = liveNarration.stop();
    if (Date.now() - recordingStartedAt < MIN_NARRATION_SECONDS * 1000) {
      deleteNarrationAudio(audioFileName);
      setRecordingState(IDLE);
      return;
    }
    addPendingNarration({ ...narration, recordingStartedAt, waveform, progress, unreadWords });
    setRecordingState(IDLE);
    await readPendingNarration(narration.id);
  };

  const toggleRecording = async () => {
    try {
      if (recordingState.phase === 'recording') {
        // The time limit can end the recording while the user is still being asked about leaving.
        setRecordingState((current) =>
          current.phase === 'recording' ? { ...current, phase: 'stopping' } : current,
        );
        recorder.stop();
      } else if (recordingState.phase === 'idle') {
        await recordNarration();
      }
    } catch (error) {
      reportError('narration-recording', error);
      setRecordingState({ phase: 'idle', errorMessage: "Couldn't record. Try again." });
    }
  };

  const isRecording = recordingState.phase === 'recording' || recordingState.phase === 'stopping';

  return {
    phase: recordingState.phase,
    errorMessage: recordingState.phase === 'idle' ? recordingState.errorMessage : null,
    recordingStartedAt: isRecording ? recordingState.startedAt : null,
    liveWaveform,
    heard,
    toggleRecording,
  };
}
