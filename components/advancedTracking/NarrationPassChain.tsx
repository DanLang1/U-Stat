import { StyleSheet, View } from 'react-native';

import { NarrationHeardText } from '@/components/advancedTracking/NarrationHeardText';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { HeardText } from '@/lib/advancedTracking/narration/heardPossessions';
import { Fonts } from '@/theme/theme';

interface NarrationPassChainProps {
  players: HeardText[];
  isPlaying: (player: HeardText) => boolean;
  onPlay: (seconds: number) => void;
}

export function NarrationPassChain({ players, isPlaying, onPlay }: NarrationPassChainProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View style={styles.chain}>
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
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    chain: {
      flexShrink: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    player: {
      flexDirection: 'row',
      alignItems: 'center',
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
  });
}
