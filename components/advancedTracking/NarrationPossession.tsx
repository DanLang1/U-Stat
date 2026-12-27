import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LandscapeUnsupported } from '@/components/advancedTracking/LandscapeUnsupported';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { TrackerHomeMenu } from '@/components/advancedTracking/TrackerHomeMenu';
import { TrackerLineChangeMenu } from '@/components/advancedTracking/TrackerLineChangeMenu';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { useAlert } from '@/components/ui/AlertProvider';
import { useTheme } from '@/context/ThemeContext';
import { useLiveRosterParticipants } from '@/hooks/advancedTracking/useLiveRosterParticipants';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getActiveLineIds } from '@/lib/advancedTracking/lineup';
import { getParticipantNameFromRef } from '@/lib/advancedTracking/participantUtils';
import { planTimeout } from '@/lib/advancedTracking/trackerCommands';
import type { TrackerSessionView } from '@/lib/advancedTracking/trackerSessionView';
import { getSideScore } from '@/lib/advancedTracking/trackingUtils';
import type { TrackedPoint } from '@/lib/advancedTracking/types';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { Fonts } from '@/theme/theme';

interface NarrationPossessionProps {
  session: TrackerSessionView;
  point: TrackedPoint;
}

export function NarrationPossession({ session, point }: NarrationPossessionProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass, isCompactHeight } = useLayout();
  const styles = createStyles(sizeClass, isCompactHeight);
  const { showAlert } = useAlert();
  const { recordStoppage, undoLastOperation } = useTrackedAdvancedTrackingStore();
  const [showHomeMenu, setShowHomeMenu] = useState(false);
  const [showLineChangeMenu, setShowLineChangeMenu] = useState(false);

  const { game, discHolderRef, commands } = session;
  const participants = useLiveRosterParticipants(game.participants);
  const activeIds = getActiveLineIds(point, game.focusSideId);
  const activePlayers = participants.filter((participant) => activeIds.includes(participant.id));

  const ourSide = game.sides.find((side) => side.id === game.focusSideId);
  const opponentSide = game.sides.find((side) => side.id !== game.focusSideId);
  if (ourSide == null || opponentSide == null) {
    throw new Error(`Game ${game.id} must have two sides.`);
  }
  const discStatus =
    discHolderRef == null
      ? 'We have the disc'
      : `${getParticipantNameFromRef(discHolderRef, participants)} has the disc`;
  const sidesWithTimeout = [ourSide, opponentSide].filter((side) => planTimeout(game, side.id).ok);

  if (sizeClass === 'small' && isLandscape) {
    return <LandscapeUnsupported />;
  }

  const handleTimeout = () => {
    showAlert({
      title: 'Who called timeout?',
      buttons: sidesWithTimeout.map((side) => ({
        text: side.label,
        onPress: () => recordStoppage({ reason: 'timeout', sideId: side.id }),
      })),
    });
  };

  return (
    <ThemedView testID="narration-possession" style={styles.container}>
      <TrackerCapBar game={game} onMenuPress={() => setShowHomeMenu(true)} />

      <View style={styles.header}>
        <View style={styles.headerColumn}>
          <ThemedText style={styles.headline}>Point {game.points.length}</ThemedText>
          <ThemedText numberOfLines={1} style={[styles.caption, { color: palette.textMuted }]}>
            {discStatus}
          </ThemedText>
        </View>
        <View style={[styles.headerColumn, styles.scoreColumn]}>
          <ThemedText style={styles.headline}>
            {`${getSideScore(game, ourSide.id)}\u2009–\u2009${getSideScore(game, opponentSide.id)}`}
          </ThemedText>
          <ThemedText numberOfLines={1} style={[styles.caption, { color: palette.textMuted }]}>
            {`${ourSide.label} – ${opponentSide.label}`}
          </ThemedText>
        </View>
      </View>

      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.players}>
        {activePlayers.map((player) => (
          <ThemedText
            key={player.id}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.playerName}>
            {player.name}
          </ThemedText>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.sideButtons}>
          <NarrationSideButton
            testID="narration-undo"
            label="Undo"
            disabled={!commands.undo}
            onPress={undoLastOperation}
          />
          <NarrationSideButton
            testID="narration-timeout"
            label="Timeout"
            disabled={sidesWithTimeout.length === 0}
            onPress={handleTimeout}
          />
          <NarrationSideButton
            testID="narration-change-line"
            label="Change line"
            disabled={!commands.changeLine}
            onPress={() => setShowLineChangeMenu(true)}
          />
        </View>
        <Pressable
          testID="narration-record"
          accessibilityRole="button"
          accessibilityLabel="Record"
          accessibilityState={{ disabled: true }}
          disabled
          style={[styles.recordButton, { backgroundColor: palette.overlay10 }]}>
          <MaterialCommunityIcons
            name="microphone"
            size={scaleBySizeClass(26, sizeClass)}
            color={palette.textMuted}
          />
          <ThemedText style={[styles.recordText, { color: palette.textMuted }]}>Record</ThemedText>
        </Pressable>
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

function createStyles(sizeClass: SizeClass, isCompactHeight: boolean) {
  const playerNameSize = scaleBySizeClass(isCompactHeight ? 28 : 36, sizeClass);

  return StyleSheet.create({
    container: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 16,
      paddingTop: 12,
      paddingHorizontal: 24,
    },
    headerColumn: {
      flexShrink: 1,
      gap: 2,
    },
    scoreColumn: {
      alignItems: 'flex-end',
    },
    headline: {
      fontSize: scaleBySizeClass(32, sizeClass),
      lineHeight: scaleBySizeClass(40, sizeClass),
      fontFamily: Fonts.extraBold,
      fontVariant: ['tabular-nums'],
    },
    caption: {
      fontSize: scaleBySizeClass(16, sizeClass),
      lineHeight: scaleBySizeClass(23, sizeClass),
    },
    players: {
      paddingTop: scaleBySizeClass(isCompactHeight ? 12 : 24, sizeClass),
      paddingHorizontal: 24,
    },
    playerName: {
      fontSize: playerNameSize,
      lineHeight: Math.round(playerNameSize * 1.35),
      fontFamily: Fonts.extraBold,
    },
    footer: {
      gap: 10,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: scaleBySizeClass(20, sizeClass),
    },
    sideButtons: {
      flexDirection: 'row',
      gap: 10,
    },
    recordButton: {
      height: scaleBySizeClass(88, sizeClass),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      borderRadius: 28,
      borderCurve: 'continuous',
    },
    recordText: {
      fontSize: scaleBySizeClass(22, sizeClass),
      fontFamily: Fonts.extraBold,
    },
  });
}
