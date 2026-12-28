import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { useNow } from '@/hooks/useTimer';
import { computeCapState, getCapThresholdMinutes } from '@/lib/advancedTracking/capUtils';
import { getLivePlayState } from '@/lib/advancedTracking/livePlayState';
import {
  getGameClockElapsedMs,
  formatPointTime,
} from '@/lib/advancedTracking/trackingDisplayHelpers';
import { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { useTrackedSettingsStore } from '@/store/settingsStore';
import { Fonts, Palette } from '@/theme/theme';

interface TrackerCapBarProps {
  onMenuPress?: () => void;
  onHelpPress?: () => void;
  game: AdvancedTrackedGame;
  /** Drops the accent and warning colors, which are hard to see on `recordingBg`. */
  isOnRecordingBg?: boolean;
}

export const TrackerCapBar = ({
  onMenuPress,
  onHelpPress,
  game,
  isOnRecordingBg = false,
}: TrackerCapBarProps) => {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const { activeGameClockPause } = getLivePlayState(game);
  const gameStartedAt = game.points[0]?.startedAt ?? null;
  const now = useNow(gameStartedAt !== null && activeGameClockPause === null);
  const gameElapsedMs = getGameClockElapsedMs(game, now);
  const { hardCapMins, advancedSoftCapAtMins } = useTrackedSettingsStore();
  const capThresholds = getCapThresholdMinutes(game, {
    softCapAtMinutes: advancedSoftCapAtMins,
    hardCapAtMinutes: hardCapMins,
  });
  const capState = computeCapState({
    gameElapsedMs,
    gameStarted: gameStartedAt !== null,
    ...capThresholds,
  });
  const styles = createStyles(sizeClass);
  const capDisplayLabel = activeGameClockPause !== null ? 'CAP PAUSED' : capState?.capLabel;
  const capColors = getCapColors(palette, {
    isWarning: capState?.capIsWarning ?? false,
    isOnRecordingBg,
  });

  return (
    <View style={styles.container}>
      {onMenuPress && (
        <Pressable
          testID="tracker-menu-button"
          onPress={onMenuPress}
          hitSlop={12}
          style={styles.menuBtn}>
          <MaterialCommunityIcons
            name="menu"
            size={scaleBySizeClass(28, sizeClass)}
            color={palette.text}
          />
        </Pressable>
      )}
      {capState !== null && (
        <View style={styles.center} testID="tracker-cap-bar">
          <View style={styles.labelRow}>
            <ThemedText
              style={[styles.label, { color: capColors.text }]}
              testID="tracker-cap-label">
              {capDisplayLabel}
            </ThemedText>
            <ThemedText style={[styles.timeLeft, { color: capColors.text }]}>
              {gameStartedAt !== null ? `${formatPointTime(capState.capTimeLeftMs)} left` : '—'}
            </ThemedText>
          </View>
          <View style={[styles.barTrack, { backgroundColor: capColors.track }]}>
            <View
              style={[
                styles.barFill,
                { width: `${capState.capProgress * 100}%`, backgroundColor: capColors.fill },
              ]}
            />
          </View>
        </View>
      )}
      {onHelpPress && (
        <Pressable
          testID="tracker-help-button"
          accessibilityRole="button"
          accessibilityLabel="Open tracker help"
          onPress={onHelpPress}
          hitSlop={12}
          style={({ pressed }) => [styles.helpButton, pressed && { opacity: 0.7 }]}>
          <MaterialCommunityIcons
            name="help-circle-outline"
            size={scaleBySizeClass(24, sizeClass)}
            color={palette.text}
          />
        </Pressable>
      )}
    </View>
  );
};

function getCapColors(
  palette: Palette,
  { isWarning, isOnRecordingBg }: { isWarning: boolean; isOnRecordingBg: boolean },
) {
  if (isOnRecordingBg) {
    return {
      text: palette.textOnAccent,
      fill: palette.textOnAccent,
      track: palette.overlayDark40,
    };
  }
  return {
    text: isWarning ? palette.danger : palette.textMuted,
    fill: isWarning ? palette.danger : palette.accent,
    track: palette.overlay10,
  };
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      // Keeps what is below in place when the menu button is hidden.
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingTop: 6,
      paddingHorizontal: 14,
      paddingBottom: 4,
      gap: 10,
    },
    menuBtn: {
      minWidth: 30,
      minHeight: 30,
      alignItems: 'center',
      justifyContent: 'center',
      paddingLeft: 2,
      paddingRight: 8,
    },
    center: {
      flex: 1,
    },
    helpButton: {
      marginLeft: 'auto',
      minWidth: 30,
      minHeight: 30,
      alignItems: 'center',
      justifyContent: 'center',
    },
    labelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    label: {
      fontSize: scaleBySizeClass(10, sizeClass),
      fontFamily: Fonts.black,
      letterSpacing: 1.5,
    },
    timeLeft: {
      fontSize: scaleBySizeClass(10, sizeClass),
      fontFamily: Fonts.black,
    },
    barTrack: {
      borderRadius: 999,
      overflow: 'hidden',
      height: 5,
    },
    barFill: {
      height: '100%',
      borderRadius: 999,
    },
  });
}
