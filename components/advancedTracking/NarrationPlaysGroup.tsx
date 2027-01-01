import { StyleSheet, View } from 'react-native';

import { NarrationPlaybackBar } from '@/components/advancedTracking/NarrationPlaybackBar';
import { NarrationPossessionRow } from '@/components/advancedTracking/NarrationPossessionRow';
import { NarrationRejectedPlay } from '@/components/advancedTracking/NarrationRejectedPlay';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { useNarrationPlayback } from '@/hooks/advancedTracking/useNarrationPlayback';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { getHeardRows } from '@/lib/advancedTracking/narration/heardPossessions';
import { getWaveformParts } from '@/lib/advancedTracking/narration/waveform';
import type { PossessionCorrection } from '@/lib/advancedTracking/possessionCorrections';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import type { ReadNarration } from '@/store/advancedTracking/pendingNarrationsStore';
import { Fonts } from '@/theme/theme';

/** The time a play was said is approximate, so playback starts a little before it. */
const LEAD_SECONDS = 0.6;

interface NarrationPlaysGroupProps {
  game: AdvancedTrackedGame;
  narration: ReadNarration;
  /** Null when it is clear which point the recording is from. */
  title: string | null;
  /** Called before playback starts, with a way to pause it. */
  onPlay: (pause: () => void) => void;
  onEdit: (correction: PossessionCorrection) => void;
}

/** What was heard in one recording, which can be played back. */
export function NarrationPlaysGroup({
  game,
  narration,
  title,
  onPlay,
  onEdit,
}: NarrationPlaysGroupProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const playback = useNarrationPlayback(narration.audioFileName);
  const { isPlaying, currentSeconds, durationSeconds } = playback;
  const parts = getWaveformParts(narration.steps, durationSeconds);
  const currentPart = parts.findLast(
    ({ saidAtSeconds }) => saidAtSeconds <= currentSeconds + LEAD_SECONDS,
  );
  const playingSaidAt = isPlaying && currentPart != null ? currentPart.saidAtSeconds : null;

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
      {getHeardRows(game, narration.steps).map((row, rowIndex) =>
        row.kind === 'possession' ? (
          <NarrationPossessionRow
            key={row.possessionId}
            game={game}
            possession={row}
            playingSaidAt={playingSaidAt}
            onPlay={playPart}
            onEdit={onEdit}
          />
        ) : (
          <NarrationRejectedPlay
            // Rejected plays have no identity beyond their place in this list.
            key={rowIndex}
            step={row.step}
            isPlaying={playingSaidAt != null && row.step.saidAtSeconds === playingSaidAt}
            onPlay={playPart}
          />
        ),
      )}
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
