import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LandscapeUnsupported } from '@/components/advancedTracking/LandscapeUnsupported';
import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlayerNames } from '@/components/advancedTracking/NarrationPlayerNames';
import { NarrationPlays } from '@/components/advancedTracking/NarrationPlays';
import { NarrationRecording } from '@/components/advancedTracking/NarrationRecording';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { TrackerHomeMenu } from '@/components/advancedTracking/TrackerHomeMenu';
import { TrackerLineChangeMenu } from '@/components/advancedTracking/TrackerLineChangeMenu';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { useAlert } from '@/components/ui/AlertProvider';
import { useTheme } from '@/context/ThemeContext';
import { useLiveRosterParticipants } from '@/hooks/advancedTracking/useLiveRosterParticipants';
import { useNarrationCapture } from '@/hooks/advancedTracking/useNarrationCapture';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getActiveLineIds } from '@/lib/advancedTracking/lineup';
import { getParticipantNameFromRef } from '@/lib/advancedTracking/participantUtils';
import { planTimeout } from '@/lib/advancedTracking/trackerCommands';
import type { TrackerSessionView } from '@/lib/advancedTracking/trackerSessionView';
import { getSideScore } from '@/lib/advancedTracking/trackingUtils';
import type { TrackedPoint } from '@/lib/advancedTracking/types';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';

interface NarrationPossessionProps {
  session: TrackerSessionView;
  point: TrackedPoint;
}

export function NarrationPossession({ session, point }: NarrationPossessionProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { showAlert } = useAlert();
  const { recordNarratedPoint, recordStoppage, undoLastOperation } =
    useTrackedAdvancedTrackingStore();
  const [showHomeMenu, setShowHomeMenu] = useState(false);
  const [showLineChangeMenu, setShowLineChangeMenu] = useState(false);

  const { game, discHolderRef, commands } = session;
  const participants = useLiveRosterParticipants(game.participants);
  const activeIds = getActiveLineIds(point, game.focusSideId);
  const activePlayers = participants.filter((participant) => activeIds.includes(participant.id));
  const narration = useNarrationCapture({ game, activePlayers, recordNarratedPoint });

  const ourSide = game.sides.find((side) => side.id === game.focusSideId);
  const opponentSide = game.sides.find((side) => side.id !== game.focusSideId);
  if (ourSide == null || opponentSide == null) {
    throw new Error(`Game ${game.id} must have two sides.`);
  }
  const score = `${getSideScore(game, ourSide.id)}\u2009–\u2009${getSideScore(game, opponentSide.id)}`;
  const discStatus =
    discHolderRef == null
      ? 'We have the disc'
      : `${getParticipantNameFromRef(discHolderRef, participants)} has the disc`;
  const sidesWithTimeout = [ourSide, opponentSide].filter((side) => planTimeout(game, side.id).ok);

  const handleTimeout = () => {
    showAlert({
      title: 'Who called timeout?',
      buttons: sidesWithTimeout.map((side) => ({
        text: side.label,
        onPress: () => recordStoppage({ reason: 'timeout', sideId: side.id }),
      })),
    });
  };

  const confirmDeleteRecording = () => {
    showAlert({
      title: 'Delete this recording?',
      message: "Its plays won't be saved.",
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete recording',
          style: 'destructive',
          onPress: narration.deletePendingNarration,
        },
      ],
    });
  };

  if (narration.recordingStartedAt != null) {
    return (
      <NarrationRecording
        game={game}
        players={activePlayers}
        scoreLine={`${ourSide.label} ${score} ${opponentSide.label}`}
        startedAt={narration.recordingStartedAt}
        isStopping={narration.phase === 'stopping'}
        onStop={narration.toggleRecording}
      />
    );
  }

  if (sizeClass === 'small' && isLandscape) {
    return <LandscapeUnsupported />;
  }

  if (narration.review != null) {
    return (
      <NarrationPlays
        game={game}
        steps={narration.review.steps}
        onSave={narration.review.save}
        onDelete={confirmDeleteRecording}
      />
    );
  }

  const isIdle = narration.phase === 'idle';
  const isPending = narration.phase === 'pending';
  const isReading = narration.phase === 'processing';
  const pendingMessage = isPending ? "Your last recording hasn't been read yet." : null;
  const message = narration.errorMessage ?? pendingMessage;

  return (
    <ThemedView testID="narration-possession" style={styles.container}>
      <TrackerCapBar game={game} onMenuPress={() => setShowHomeMenu(true)} />

      <NarrationHeader
        title={`Point ${game.points.length}`}
        caption={discStatus}
        figure={score}
        figureCaption={`${ourSide.label} – ${opponentSide.label}`}
        color={palette.text}
        captionColor={palette.textMuted}
      />

      <NarrationPlayerNames players={activePlayers} color={palette.text} />

      <View style={styles.footer}>
        {message != null && <ThemedText style={styles.message}>{message}</ThemedText>}
        {isPending ? (
          <View style={styles.sideButtons}>
            <NarrationSideButton
              testID="narration-delete"
              label="Delete recording"
              disabled={false}
              onPress={confirmDeleteRecording}
            />
          </View>
        ) : (
          <View style={styles.sideButtons}>
            <NarrationSideButton
              testID="narration-undo"
              label="Undo"
              disabled={!isIdle || !commands.undo}
              onPress={undoLastOperation}
            />
            <NarrationSideButton
              testID="narration-timeout"
              label="Timeout"
              disabled={!isIdle || sidesWithTimeout.length === 0}
              onPress={handleTimeout}
            />
            <NarrationSideButton
              testID="narration-change-line"
              label="Change line"
              disabled={!isIdle || !commands.changeLine}
              onPress={() => setShowLineChangeMenu(true)}
            />
          </View>
        )}
        {isPending ? (
          <NarrationMainButton
            testID="narration-read"
            label="Read recording"
            icon="refresh"
            onPress={narration.retryPendingNarration}
          />
        ) : (
          <NarrationMainButton
            testID="narration-record"
            label={isReading ? 'Reading your recording' : 'Record'}
            icon="microphone"
            isBusy={isReading}
            disabled={!isIdle}
            onPress={narration.toggleRecording}
          />
        )}
      </View>

      <TrackerHomeMenu
        session={session}
        visible={showHomeMenu}
        onClose={() => setShowHomeMenu(false)}
      />
      <TrackerLineChangeMenu
        visible={showLineChangeMenu}
        onClose={() => setShowLineChangeMenu(false)}
        onCorrectLine={() => router.push('/advanced-tracking/tracker-edit-line')}
        onInjurySub={() => router.push('/advanced-tracking/tracker-injury-sub')}
      />
    </ThemedView>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    footer: {
      gap: 10,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: scaleBySizeClass(20, sizeClass),
    },
    message: {
      paddingHorizontal: 8,
      paddingBottom: 4,
      fontSize: scaleBySizeClass(16, sizeClass),
      lineHeight: scaleBySizeClass(23, sizeClass),
    },
    sideButtons: {
      flexDirection: 'row',
      gap: 10,
    },
  });
}
