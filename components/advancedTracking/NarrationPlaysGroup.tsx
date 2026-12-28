import { StyleSheet, View } from 'react-native';

import { NarrationPlayRow } from '@/components/advancedTracking/NarrationPlayRow';
import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useNarrationPlayback } from '@/hooks/advancedTracking/useNarrationPlayback';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { ReadNarration } from '@/store/advancedTracking/pendingNarrationsStore';
import { Fonts } from '@/theme/theme';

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
  const { isPlaying, playFrom, stop } = useNarrationPlayback(narration.audioFileName);

  const play = (seconds: number) => {
    onPlay(stop);
    void playFrom(seconds);
  };

  return (
    <View style={styles.group}>
      {title != null && (
        <ThemedText style={[styles.title, { color: palette.textMuted }]}>{title}</ThemedText>
      )}
      <View style={styles.playback}>
        <NarrationSideButton
          testID="narration-playback"
          label={isPlaying ? 'Stop' : 'Play recording'}
          disabled={false}
          onPress={isPlaying ? stop : () => play(0)}
        />
      </View>
      {narration.steps.map((step, stepIndex) => (
        // Steps have no identity beyond their place in this list.
        <NarrationPlayRow key={`${stepIndex}-${step.label}`} step={step} onPlay={play} />
      ))}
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
    playback: {
      flexDirection: 'row',
    },
  });
}
