import { StyleSheet, View } from 'react-native';

import { NarrationHeardText } from '@/components/advancedTracking/NarrationHeardText';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type {
  HeardEnding,
  HeardPossession,
  HeardText,
} from '@/lib/advancedTracking/narration/heardPossessions';
import { hasItems } from '@/lib/utils';
import { Fonts, type Palette } from '@/theme/theme';

interface NarrationPossessionRowProps {
  possession: HeardPossession;
  /** When the plays being heard were said; null while nothing plays. */
  playingSaidAt: number | null;
  onPlay: (seconds: number) => void;
}

/** Everyone who had the disc in a possession, then how it ended. */
export function NarrationPossessionRow({
  possession: { ending, players, notes },
  playingSaidAt,
  onPlay,
}: NarrationPossessionRowProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const isPlaying = ({ saidAtSeconds }: HeardText) =>
    saidAtSeconds != null && saidAtSeconds === playingSaidAt;

  return (
    <View testID="narration-possession-row">
      {hasItems(players) && (
        <View style={styles.line}>
          {players.map((player, index) => (
            // A player can have the disc more than once.
            <View key={index} style={styles.player}>
              <NarrationHeardText
                heard={player}
                color={palette.text}
                textStyle={styles.name}
                isPlaying={isPlaying(player)}
                onPlay={onPlay}
              />
              {index < players.length - 1 && (
                <ThemedText
                  accessible={false}
                  importantForAccessibility="no"
                  style={[styles.arrow, { color: palette.textMuted }]}>
                  →
                </ThemedText>
              )}
            </View>
          ))}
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
      flexWrap: 'wrap',
      alignItems: 'center',
      // Lines the text up with everything else in the sheet.
      marginHorizontal: -6,
    },
    player: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    ending: {
      fontSize: scaleBySizeClass(15, sizeClass),
      lineHeight: scaleBySizeClass(21, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    name: {
      fontSize: scaleBySizeClass(18, sizeClass),
      lineHeight: scaleBySizeClass(26, sizeClass),
      fontFamily: Fonts.semiBold,
    },
    arrow: {
      paddingHorizontal: 1,
      fontSize: scaleBySizeClass(15, sizeClass),
    },
    note: {
      fontSize: scaleBySizeClass(14, sizeClass),
      lineHeight: scaleBySizeClass(20, sizeClass),
    },
  });
}
