import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { LandscapeUnsupported } from '@/components/advancedTracking/LandscapeUnsupported';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPointLayout } from '@/components/advancedTracking/NarrationPointLayout';
import { NarrationRecording } from '@/components/advancedTracking/NarrationRecording';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { NarrationSideButtonRow } from '@/components/advancedTracking/NarrationSideButtonRow';
import { NarrationStatus } from '@/components/advancedTracking/NarrationStatus';
import { TrackerHomeMenu } from '@/components/advancedTracking/TrackerHomeMenu';
import { TrackerLineChangeMenu } from '@/components/advancedTracking/TrackerLineChangeMenu';
import { ThemedText } from '@/components/ThemedText';
import { useAlert } from '@/components/ui/AlertProvider';
import { useNarrationCapture } from '@/hooks/advancedTracking/useNarrationCapture';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getParticipantNameFromRef } from '@/lib/advancedTracking/participantUtils';
import { planTimeout } from '@/lib/advancedTracking/trackerCommands';
import type { TrackerSessionView } from '@/lib/advancedTracking/trackerSessionView';
import { getFocusAndOpponentSides } from '@/lib/advancedTracking/trackingUtils';
import type { Participant, TrackedPoint } from '@/lib/advancedTracking/types';
import { ADVANCED_TIMELINE_PATHNAME } from '@/lib/statsRouteScope';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';

interface NarrationPossessionProps {
  session: TrackerSessionView;
  point: TrackedPoint;
  activePlayers: Participant[];
}

export function NarrationPossession({ session, point, activePlayers }: NarrationPossessionProps) {
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { showAlert } = useAlert();
  const { recordStoppage, undoLastOperation } = useTrackedAdvancedTrackingStore();
  const [showHomeMenu, setShowHomeMenu] = useState(false);
  const [showLineChangeMenu, setShowLineChangeMenu] = useState(false);

  const { game, discHolderRef, commands } = session;
  const narration = useNarrationCapture({ game, pointId: point.id, activePlayers });

  const { focusSide, opponentSide } = getFocusAndOpponentSides(game);
  const discStatus =
    discHolderRef?.refType !== 'participant'
      ? 'We have the disc'
      : `${getParticipantNameFromRef(discHolderRef, activePlayers)} has the disc`;
  const sidesWithTimeout = [focusSide, opponentSide].filter(
    (side) => planTimeout(game, side.id).ok,
  );

  const handleTimeout = () => {
    showAlert({
      title: 'Who called timeout?',
      buttons: sidesWithTimeout.map((side) => ({
        text: side.label,
        onPress: () => recordStoppage({ reason: 'timeout', sideId: side.id }),
      })),
    });
  };

  if (narration.recordingStartedAt != null) {
    return (
      <NarrationRecording
        game={game}
        players={activePlayers}
        startedAt={narration.recordingStartedAt}
        liveWaveform={narration.liveWaveform}
        heard={narration.heard}
        isStopping={narration.phase === 'stopping'}
        onStop={narration.toggleRecording}
      />
    );
  }

  if (sizeClass === 'small' && isLandscape) {
    return <LandscapeUnsupported />;
  }

  const isIdle = narration.phase === 'idle';

  return (
    <>
      <NarrationPointLayout
        testID="narration-possession"
        game={game}
        caption={discStatus}
        activePlayers={activePlayers}
        status={<NarrationStatus game={game} />}
        onMenuPress={() => setShowHomeMenu(true)}>
        {narration.errorMessage != null && (
          <ThemedText style={styles.message}>{narration.errorMessage}</ThemedText>
        )}
        <NarrationSideButtonRow>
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
            label="Line"
            accessibilityLabel="Change line"
            disabled={!isIdle || !commands.changeLine}
            onPress={() => setShowLineChangeMenu(true)}
          />
          <NarrationSideButton
            testID="narration-plays"
            label="Plays"
            disabled={!isIdle}
            onPress={() =>
              router.push({
                pathname: ADVANCED_TIMELINE_PATHNAME.live,
                params: { gameId: game.id, startAt: 'latest' },
              })
            }
          />
        </NarrationSideButtonRow>
        <NarrationMainButton
          testID="narration-record"
          label="Record"
          icon="microphone"
          disabled={!isIdle}
          onPress={narration.toggleRecording}
        />
      </NarrationPointLayout>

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
    </>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    message: {
      paddingHorizontal: 8,
      paddingBottom: 4,
      fontSize: scaleBySizeClass(16, sizeClass),
      lineHeight: scaleBySizeClass(23, sizeClass),
    },
  });
}
