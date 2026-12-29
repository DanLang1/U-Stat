import { useKeepAwake } from 'expo-keep-awake';
import { StyleSheet, View } from 'react-native';

import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { NarrationHeardLive } from '@/components/advancedTracking/NarrationHeardLive';
import { NarrationMainButton } from '@/components/advancedTracking/NarrationMainButton';
import { NarrationPlayerNames } from '@/components/advancedTracking/NarrationPlayerNames';
import { NarrationWaveformBars } from '@/components/advancedTracking/NarrationWaveformBars';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { useAlert } from '@/components/ui/AlertProvider';
import { useTheme } from '@/context/ThemeContext';
import { useAndroidBackPress } from '@/hooks/useAndroidBackPress';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { useNow } from '@/hooks/useTimer';
import type { HeardSoFar } from '@/lib/advancedTracking/narration/liveNarration';
import { formatGameScore, formatPointTime } from '@/lib/advancedTracking/trackingDisplayHelpers';
import { getFocusAndOpponentSides } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame, Participant } from '@/lib/advancedTracking/types';

interface NarrationRecordingProps {
  game: AdvancedTrackedGame;
  players: Participant[];
  startedAt: number;
  liveWaveform: number[];
  heard: HeardSoFar;
  isStopping: boolean;
  onStop: () => void;
}

export function NarrationRecording({
  game,
  players,
  startedAt,
  liveWaveform,
  heard,
  isStopping,
  onStop,
}: NarrationRecordingProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { showAlert } = useAlert();
  const now = useNow(true);
  const { focusSide, opponentSide } = getFocusAndOpponentSides(game);

  // Nobody touches the screen while narrating, and the mic goes quiet when the phone locks.
  useKeepAwake();

  // Leaving the screen loses the recording.
  useAndroidBackPress(() => {
    showAlert({
      title: 'Still recording',
      message: 'Stop to save the plays so far, or keep going.',
      buttons: [
        { text: 'Keep recording', style: 'cancel' },
        { text: 'Stop', onPress: onStop },
      ],
    });
  });

  return (
    <View
      testID="narration-recording"
      style={[styles.container, { backgroundColor: palette.recordingBg }]}>
      <TrackerCapBar game={game} isOnRecordingBg />
      <NarrationHeader
        title="Recording"
        caption={`${focusSide.label} ${formatGameScore(game)} ${opponentSide.label}`}
        figure={formatPointTime(Math.max(0, now - startedAt))}
        color={palette.textOnAccent}
        captionColor={palette.textOnAccent}
      />
      <NarrationPlayerNames players={players} color={palette.textOnAccent} />
      <View style={styles.footer}>
        <NarrationHeardLive
          game={game}
          heard={heard}
          activePlayers={players}
          color={palette.textOnAccent}
          mutedColor={palette.textOnAccentMuted}
        />
        <View testID="narration-live-waveform" style={styles.waveform}>
          <NarrationWaveformBars waveform={liveWaveform} getBarColor={() => palette.textOnAccent} />
        </View>
        <NarrationMainButton
          testID="narration-stop"
          label="Stop"
          icon="stop"
          disabled={isStopping}
          isOnRecordingBg
          onPress={onStop}
        />
      </View>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    footer: {
      gap: 12,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: scaleBySizeClass(20, sizeClass),
    },
    waveform: {
      marginHorizontal: 8,
    },
  });
}
