import { StyleSheet, View } from 'react-native';

import { NarrationPlaybackBar } from '@/components/advancedTracking/NarrationPlaybackBar';
import { NarrationPlayRow } from '@/components/advancedTracking/NarrationPlayRow';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useNarrationPlayback } from '@/hooks/advancedTracking/useNarrationPlayback';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getWaveformParts } from '@/lib/advancedTracking/narration/waveform';
import type { ReadNarration } from '@/store/advancedTracking/pendingNarrationsStore';
import { Fonts } from '@/theme/theme';

/** The time a play was said is approximate, so playback starts a little before it. */
const LEAD_SECONDS = 0.6;

interface NarrationPlaysGroupProps {
  narration: ReadNarration;
  /** Null when there is no other recording to tell it from. */
  title: string | null;
  /** Called before playback starts, with a way to stop it. */
  onPlay: (stop: () => void) => void;
}

/** What was heard in one recording, which can be played back. */
export function NarrationPlaysGroup({ narration, title, onPlay }: NarrationPlaysGroupProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const playback = useNarrationPlayback(narration.audioFileName);
  const { isPlaying, currentSeconds, durationSeconds } = playback;
  const parts = getWaveformParts(narration.steps, durationSeconds);
  const currentPart = isPlaying
    ? parts.findLast(({ saidAtSeconds }) => saidAtSeconds <= currentSeconds + LEAD_SECONDS)
    : undefined;

  const playFrom = (seconds: number) => {
    onPlay(playback.pause);
    void playback.playFrom(seconds);
  };
  const playPart = (saidAtSeconds: number) => playFrom(saidAtSeconds - LEAD_SECONDS);

  return (
    <View style={styles.group}>
      {title != null && (
        <ThemedText style={[styles.title, { color: palette.textMuted }]}>{title}</ThemedText>
      )}
      <NarrationPlaybackBar
        waveform={narration.waveform}
        parts={parts}
        playback={playback}
        onPlayFrom={playFrom}
        onPlayPart={playPart}
      />
      <View>
        {narration.steps.map((step, stepIndex) => (
          <NarrationPlayRow
            // Steps have no identity beyond their place in this list.
            key={`${stepIndex}-${step.label}`}
            step={step}
            isPlaying={currentPart != null && step.saidAtSeconds === currentPart.saidAtSeconds}
            onPlay={playPart}
          />
        ))}
      </View>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    group: {
      gap: scaleBySizeClass(14, sizeClass),
    },
    title: {
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
  });
}
