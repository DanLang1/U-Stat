import { ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { Participant } from '@/lib/advancedTracking/types';
import { Fonts } from '@/theme/theme';

interface NarrationPlayerNamesProps {
  players: Participant[];
  color: string;
}

/** Big enough to read at a glance while narrating. */
export function NarrationPlayerNames({ players, color }: NarrationPlayerNamesProps) {
  const { sizeClass, isCompactHeight } = useLayout();
  const styles = createStyles(sizeClass, isCompactHeight);

  return (
    <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.players}>
      {players.map((player) => (
        <ThemedText
          key={player.id}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.name, { color }]}>
          {player.name}
        </ThemedText>
      ))}
    </ScrollView>
  );
}

function createStyles(sizeClass: SizeClass, isCompactHeight: boolean) {
  const nameSize = scaleBySizeClass(isCompactHeight ? 28 : 36, sizeClass);

  return StyleSheet.create({
    players: {
      paddingTop: scaleBySizeClass(isCompactHeight ? 12 : 24, sizeClass),
      paddingHorizontal: 24,
    },
    name: {
      fontSize: nameSize,
      lineHeight: Math.round(nameSize * 1.35),
      fontFamily: Fonts.extraBold,
    },
  });
}
