import { produce } from 'immer';
import { useState } from 'react';

import { useNarrationRecorder } from '@/hooks/advancedTracking/useNarrationRecorder';
import type { AdvancedTurnoverEditorResult } from '@/lib/advancedTracking/advancedTurnoverCorrectionUtils';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import {
  applyNarratedPoint,
  type NarratedEvent,
  type NarratedPointInput,
  type NarrationPlayer,
  type NarrationStep,
} from '@/lib/advancedTracking/narration/narratedEvents';
import {
  deleteNarrationAudio,
  getNarrationAudioFile,
  saveNarrationAudio,
} from '@/lib/advancedTracking/narration/narrationAudioFile';
import {
  getNarrationFailure,
  requestNarratedEvents,
} from '@/lib/advancedTracking/narration/narrationRequest';
import { getCurrentPoint } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { reportError } from '@/lib/sentry';
import { generateId } from '@/lib/utils';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';
import { useTrackedSettingsStore } from '@/store/settingsStore';

type NarrationState =
  /** `errorMessage` says why the last attempt failed. */
  | { phase: 'idle'; errorMessage: string | null }
  /** A second tap must not start it again. */
  | { phase: 'starting' }
  | { phase: 'recording'; startedAt: number }
  /** A second tap must not stop it again. */
  | { phase: 'stopping'; startedAt: number }
  | { phase: 'processing' }
  | { phase: 'review'; events: NarratedEvent[]; narration: PendingNarration }
  | { phase: 'saving' };

const IDLE: NarrationState = { phase: 'idle', errorMessage: null };

/** `pending` is idle with a recording of this point still waiting to be read. */
type NarrationPhase = NarrationState['phase'] | 'pending';

interface NarrationReview {
  steps: NarrationStep[];
  removeEvent: (eventIndex: number) => void;
  setIncompletePassResult: (eventIndex: number, result: AdvancedTurnoverEditorResult) => void;
  save: () => Promise<void>;
  /** Leaves the review; the recording stays on the phone and can be sent again. */
  close: () => void;
}

export interface NarrationCaptureControls {
  phase: NarrationPhase;
  errorMessage: string | null;
  /** Null once the recording has stopped. */
  recordingStartedAt: number | null;
  review: NarrationReview | null;
  toggleRecording: () => Promise<void>;
  retryPendingNarration: () => Promise<void>;
  deletePendingNarration: () => void;
}

interface UseNarrationCaptureInput {
  game: AdvancedTrackedGame;
  activePlayers: NarrationPlayer[];
  recordNarratedPoint: (input: NarratedPointInput) => Promise<void>;
}

/** The recording stays on the phone until its events are saved or discarded. */
export function useNarrationCapture({
  game,
  activePlayers,
  recordNarratedPoint,
}: UseNarrationCaptureInput): NarrationCaptureControls {
  const [narrationState, setNarrationState] = useState<NarrationState>(IDLE);
  const recorder = useNarrationRecorder();
  const { advancedSoftCapAtMins, hardCapMins } = useTrackedSettingsStore();
  const { deviceId, pendingNarrations, addPendingNarration, removePendingNarration } =
    useTrackedPendingNarrationsStore();

  const currentPoint = getCurrentPoint(game);
  if (currentPoint == null) throw new Error(`Game ${game.id} has no point to narrate.`);
  const pendingNarration = pendingNarrations.find(
    (narration) => narration.pointId === currentPoint.id,
  );
  const phase =
    narrationState.phase === 'idle' && pendingNarration != null ? 'pending' : narrationState.phase;

  const reportAndShowError = (area: string, error: unknown, errorMessage: string) => {
    reportError(area, error);
    setNarrationState({ phase: 'idle', errorMessage });
  };

  const sendNarration = async (narration: PendingNarration) => {
    setNarrationState({ phase: 'processing' });
    try {
      const audioFile = getNarrationAudioFile(narration.audioFileName);
      const events = await requestNarratedEvents(audioFile, narration.lineup, deviceId);
      setNarrationState({ phase: 'review', events, narration });
    } catch (error) {
      const { message, shouldReport } = getNarrationFailure(error);
      if (shouldReport) reportError('narration-reading', error);
      setNarrationState({ phase: 'idle', errorMessage: message });
    }
  };

  const deleteRecording = (narration: PendingNarration) => {
    setNarrationState(IDLE);
    removePendingNarration(narration.id);
    try {
      deleteNarrationAudio(narration.audioFileName);
    } catch (error) {
      // A leftover file is harmless, so it must not look like the events were not saved.
      reportError('narration-audio-delete', error);
    }
  };

  const createNarration = (): PendingNarration => {
    const { activeSideId, holderFor } = getLivePlayState(game);
    const holder = holderFor(game.focusSideId);
    const holderName =
      holder?.refType === 'participant'
        ? activePlayers.find((player) => player.id === holder.participantId)?.name
        : undefined;
    const id = generateId();
    return {
      id,
      pointId: currentPoint.id,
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

  const recordAndSendNarration = async () => {
    setNarrationState({ phase: 'starting' });
    if (!(await recorder.requestPermission())) {
      setNarrationState({
        phase: 'idle',
        errorMessage: 'Allow microphone access in Settings to narrate.',
      });
      return;
    }
    await recorder.prepare();

    const narration = createNarration();
    setNarrationState({ phase: 'recording', startedAt: narration.recordingStartedAt });
    const recordingUri = await recorder.recordUntilStopped();

    setNarrationState({ phase: 'processing' });
    await saveNarrationAudio(narration.audioFileName, recordingUri);
    addPendingNarration(narration);
    await sendNarration(narration);
  };

  const toggleRecording = async () => {
    try {
      if (narrationState.phase === 'recording') {
        // The time limit can end the recording while the user is still being asked about leaving.
        setNarrationState((current) =>
          current.phase === 'recording' ? { ...current, phase: 'stopping' } : current,
        );
        await recorder.stop();
      } else if (phase === 'idle') {
        await recordAndSendNarration();
      }
    } catch (error) {
      reportAndShowError('narration-recording', error, "Couldn't record. Try again.");
    }
  };

  const retryPendingNarration = async () => {
    if (pendingNarration != null) await sendNarration(pendingNarration);
  };

  const deletePendingNarration = () => {
    if (pendingNarration != null) deleteRecording(pendingNarration);
  };

  let review: NarrationReview | null = null;
  if (narrationState.phase === 'review') {
    const { events, narration } = narrationState;
    const narratedPoint: NarratedPointInput = {
      events,
      activePlayers: narration.activePlayers,
      recordingStartedAt: narration.recordingStartedAt,
    };
    let steps: NarrationStep[] = [];
    // The same write the store runs on save, on a draft that is thrown away.
    produce(game, (draft) => {
      steps = applyNarratedPoint(draft, narratedPoint, {
        newId: generateId,
        capTiming: { softCapAtMinutes: advancedSoftCapAtMins, hardCapAtMinutes: hardCapMins },
      }).steps;
    });
    review = {
      steps,
      removeEvent: (eventIndex) =>
        setNarrationState({
          phase: 'review',
          events: events.filter((_, index) => index !== eventIndex),
          narration,
        }),
      setIncompletePassResult: (eventIndex, result) =>
        setNarrationState({
          phase: 'review',
          events: events.map((event, index) =>
            index === eventIndex ? { ...event, result, confidence: 'high', note: null } : event,
          ),
          narration,
        }),
      save: async () => {
        setNarrationState({ phase: 'saving' });
        try {
          await recordNarratedPoint(narratedPoint);
          deleteRecording(narration);
        } catch (error) {
          reportAndShowError(
            'narration-save',
            error,
            "Couldn't save the plays. Your recording is saved.",
          );
        }
      },
      close: () => setNarrationState(IDLE),
    };
  }

  const isRecording = narrationState.phase === 'recording' || narrationState.phase === 'stopping';

  return {
    phase,
    errorMessage: narrationState.phase === 'idle' ? narrationState.errorMessage : null,
    recordingStartedAt: isRecording ? narrationState.startedAt : null,
    review,
    toggleRecording,
    retryPendingNarration,
    deletePendingNarration,
  };
}
