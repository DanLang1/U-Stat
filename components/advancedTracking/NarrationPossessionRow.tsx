import { StyleSheet, View } from 'react-native';

import { NarrationEditButton } from '@/components/advancedTracking/NarrationEditButton';
import { NarrationHeardText } from '@/components/advancedTracking/NarrationHeardText';
import { NarrationPassChain } from '@/components/advancedTracking/NarrationPassChain';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type {
  HeardEnding,
  HeardPossession,
  HeardText,
} from '@/lib/advancedTracking/narration/heardPossessions';
import {
  getPossessionCorrections,
  type PossessionCorrection,
} from '@/lib/advancedTracking/possessionCorrections';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';
import { Fonts, type Palette } from '@/theme/theme';

interface NarrationPossessionRowProps {
  game: AdvancedTrackedGame;
  possession: HeardPossession;
  /** When the plays being heard were said; null while nothing plays. */
  playingSaidAt: number | null;
  onPlay: (seconds: number) => void;
  onEdit: (correction: PossessionCorrection) => void;
}

/** Everyone who had the disc in a possession, then how it ended. */
export function NarrationPossessionRow({
  game,
  possession: { possessionId, ending, players, notes },
  playingSaidAt,
  onPlay,
  onEdit,
}: NarrationPossessionRowProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { players: playersCorrection, ending: endingCorrection } = getPossessionCorrections(
    game,
    possessionId,
  );
  const isPlaying = ({ saidAtSeconds }: HeardText) =>
    saidAtSeconds != null && saidAtSeconds === playingSaidAt;

  return (
    <View testID="narration-possession-row">
      {hasItems(players) && (
        <View style={styles.line}>
          <NarrationPassChain players={players} isPlaying={isPlaying} onPlay={onPlay} />
          {playersCorrection != null && (
            <NarrationEditButton label="Edit players" onPress={() => onEdit(playersCorrection)} />
          )}
        </View>
      )}
      {ending != null && (
        <View style={styles.line}>
          <NarrationHeardText
            heard={ending}
            color={getEndingColor(ending, palette)}
            textStyle={styles.ending}
            isPlaying={isPlaying(ending)}
            onPlay={onPlay}
          />
          {endingCorrection != null && (
            <NarrationEditButton
              label={`Edit ${ending.text}`}
              onPress={() => onEdit(endingCorrection)}
            />
          )}
        </View>
      )}
      {notes.map((note, index) => (
        <ThemedText key={index} style={[styles.note, { color: palette.warning }]}>
          {note}
        </ThemedText>
      ))}
    </View>
  );
}

function getEndingColor({ tone }: HeardEnding, palette: Palette): string {
  return tone === 'muted' ? palette.textMuted : palette[tone];
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      // Lines the text up with everything else in the sheet.
      marginHorizontal: -6,
    },
    ending: {
      fontSize: scaleBySizeClass(15, sizeClass),
      lineHeight: scaleBySizeClass(21, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    note: {
      fontSize: scaleBySizeClass(14, sizeClass),
      lineHeight: scaleBySizeClass(20, sizeClass),
    },
  });
}
