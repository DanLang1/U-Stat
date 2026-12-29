import { useState } from 'react';

import { useNarrationRecorder } from '@/hooks/advancedTracking/useNarrationRecorder';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import type { NarrationPlayer } from '@/lib/advancedTracking/narration/narratedEvents';
import { saveNarrationAudio } from '@/lib/advancedTracking/narration/narrationAudioFile';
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
  toggleRecording: () => Promise<void>;
}

interface UseNarrationCaptureInput {
  game: AdvancedTrackedGame;
  pointId: string;
  activePlayers: NarrationPlayer[];
}

/** Records a possession, keeps the recording on the phone, and has its plays read. */
export function useNarrationCapture({
  game,
  pointId,
  activePlayers,
}: UseNarrationCaptureInput): NarrationCaptureControls {
  const [recordingState, setRecordingState] = useState<RecordingState>(IDLE);
  const recorder = useNarrationRecorder();
  const { addPendingNarration, readPendingNarration } = useTrackedPendingNarrationsStore();

  const createNarration = (): Omit<PendingNarration, 'waveform'> => {
    const { activeSideId, holderFor } = getLivePlayState(game);
    const holder = holderFor(game.focusSideId);
    const holderName =
      holder?.refType === 'participant'
        ? activePlayers.find((player) => player.id === holder.participantId)?.name
        : undefined;
    const id = generateId();
    return {
      id,
      pointId,
      audioFileName: `narration-${id}.m4a`,
      recordingStartedAt: Date.now(),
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
    await recorder.prepare();

    const narration = createNarration();
    const startedAt = narration.recordingStartedAt;
    setRecordingState({ phase: 'recording', startedAt });
    const { uri, waveform } = await recorder.recordUntilStopped();
    if (Date.now() - startedAt < MIN_NARRATION_SECONDS * 1000) {
      setRecordingState(IDLE);
      return;
    }

    // The time limit ends it without a tap.
    setRecordingState({ phase: 'stopping', startedAt });
    await saveNarrationAudio(narration.audioFileName, uri);
    addPendingNarration({ ...narration, waveform });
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
        await recorder.stop();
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
    toggleRecording,
  };
}
