import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { AdvancedGameNoteModal } from '@/components/advancedTracking/AdvancedGameNoteModal';
import { ThemedText } from '@/components/ThemedText';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { BottomSheetActionRow } from '@/components/ui/BottomSheetActionRow';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { TrackerSessionView } from '@/lib/advancedTracking/trackerSessionView';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';
import { useTrackedGameSessionStore } from '@/store/gameSessionStore';
import { Fonts } from '@/theme/theme';

interface TrackerHomeMenuProps {
  session: TrackerSessionView;
  visible: boolean;
  onClose: () => void;
}

export const TrackerHomeMenu = ({ session, visible, onClose }: TrackerHomeMenuProps) => {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { startGameClockPause, triggerHalftimeEarly, updateGameMetadata } =
    useTrackedAdvancedTrackingStore();
  const { captureMethod, setCaptureMethod } = useTrackedGameSessionStore();
  const [showGameNote, setShowGameNote] = useState(false);
  const { game, commands, tracksBothSides } = session;
  const isNarrating = captureMethod === 'narrate';

  const handleGoHome = () => {
    onClose();
    router.dismissTo('/dashboard');
  };

  const handleViewStats = () => {
    onClose();
    router.push('/live-stats');
  };

  const handleSwitchCaptureMethod = () => {
    onClose();
    setCaptureMethod(isNarrating ? 'tap' : 'narrate');
  };

  const handleGameFormat = () => {
    onClose();
    router.push('/game-format');
  };

  const handleGameClockPause = () => {
    onClose();
    startGameClockPause('manual');
  };

  const handleGameNote = () => {
    onClose();
    setShowGameNote(true);
  };

  const handleStartSecondHalfEarly = () => {
    onClose();
    triggerHalftimeEarly();
  };

  const handleEndGameEarly = () => {
    onClose();
    router.push({
      pathname: '/advanced-tracking/tracker-game-complete',
      params: { mode: 'earlyEnd' },
    });
  };

  const handleSaveGameNote = async (note: string) => {
    await updateGameMetadata({ ...game.metadata, notes: note });
  };

  return (
    <>
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={onClose}>
        <BottomSheet
          onDismiss={onClose}
          overlayColor={palette.overlayDark88}
          sheetStyle={[styles.sheet, { backgroundColor: palette.background }]}
          minBottomPadding={12}>
          <View accessible={false} style={styles.content}>
            <View
              accessible={false}
              style={[styles.handle, { backgroundColor: palette.overlay20 }]}
            />

            <View
              accessible={false}
              style={[styles.header, { borderBottomColor: palette.overlay10 }]}>
              <ThemedText style={[styles.title, { color: palette.textMuted }]}>MENU</ThemedText>
              <Pressable onPress={onClose} hitSlop={12}>
                <MaterialCommunityIcons
                  name="close"
                  size={scaleBySizeClass(22, sizeClass)}
                  color={palette.textMuted}
                />
              </Pressable>
            </View>

            <BottomSheetActionRow
              testID="tracker-menu-home"
              icon="home-outline"
              label="Home"
              onPress={handleGoHome}
            />

            <BottomSheetActionRow
              testID="tracker-menu-view-stats"
              icon="chart-bar"
              label="View Stats"
              onPress={handleViewStats}
            />

            {!tracksBothSides && (
              <BottomSheetActionRow
                testID="tracker-menu-switch-capture-method"
                icon={isNarrating ? 'gesture-tap' : 'microphone-outline'}
                label={isNarrating ? 'Switch to Tapping' : 'Switch to Narrating'}
                badge={isNarrating ? undefined : 'Beta'}
                onPress={handleSwitchCaptureMethod}
              />
            )}

            <View style={[styles.section, { borderTopColor: palette.overlay10 }]}>
              <ThemedText style={[styles.sectionTitle, { color: palette.textMuted }]}>
                GAME MANAGEMENT
              </ThemedText>
              <BottomSheetActionRow
                testID="tracker-menu-game-note"
                icon="note-edit-outline"
                label="Game Notes"
                badge={game.metadata?.notes ? 'Added' : undefined}
                onPress={handleGameNote}
              />
              <BottomSheetActionRow
                testID="tracker-menu-game-pause"
                disabled={!commands.pauseGameClock}
                icon="pause-circle-outline"
                label="Pause Game"
                onPress={handleGameClockPause}
              />
              <BottomSheetActionRow
                testID="tracker-menu-game-format"
                icon="clipboard-text-outline"
                label="Game Format"
                onPress={handleGameFormat}
              />
              {commands.startSecondHalfEarly && (
                <BottomSheetActionRow
                  testID="tracker-menu-start-second-half-early"
                  icon="skip-next-circle-outline"
                  label="Start 2nd Half Early"
                  tone="warning"
                  onPress={handleStartSecondHalfEarly}
                />
              )}
              <BottomSheetActionRow
                testID="tracker-menu-end-game"
                icon="stop-circle-outline"
                label="End Game"
                tone="danger"
                onPress={handleEndGameEarly}
              />
            </View>
          </View>
        </BottomSheet>
      </Modal>
      {showGameNote && (
        <AdvancedGameNoteModal
          initialNote={game.metadata?.notes}
          onClose={() => setShowGameNote(false)}
          onSave={handleSaveGameNote}
        />
      )}
    </>
  );
};

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    sheet: {
      maxHeight: '82%',
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 8,
      gap: 14,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 999,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: 12,
      borderBottomWidth: 1,
    },
    title: {
      fontSize: scaleBySizeClass(12, sizeClass),
      fontFamily: Fonts.bold,
      letterSpacing: 1,
    },
    section: {
      borderTopWidth: 1,
      paddingTop: 12,
      gap: 12,
    },
    sectionTitle: {
      fontSize: scaleBySizeClass(11, sizeClass),
      fontFamily: Fonts.bold,
      letterSpacing: 1,
    },
  });
}
