import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { scaleBySizeClass, useLayout } from '@/hooks/useLayout';
import type { Participant } from '@/lib/advancedTracking/types';
import { Fonts } from '@/theme/theme';

const SMALLEST_NAME_SIZE = 22;
const LINE_HEIGHT_RATIO = 1.35;

interface NarrationPlayerNamesProps {
  players: Participant[];
  color: string;
}

/** Big enough to read at a glance while narrating, but small enough that nobody is cut off. */
export function NarrationPlayerNames({ players, color }: NarrationPlayerNamesProps) {
  const { sizeClass, isCompactHeight } = useLayout();
  const [listHeight, setListHeight] = useState(Infinity);

  const paddingTop = scaleBySizeClass(isCompactHeight ? 12 : 24, sizeClass);
  const largestSize = scaleBySizeClass(isCompactHeight ? 28 : 36, sizeClass);
  const lineHeightThatFits = (listHeight - paddingTop) / players.length;
  const sizeThatFits = Math.floor(lineHeightThatFits / LINE_HEIGHT_RATIO);
  const nameSize = Math.min(largestSize, Math.max(SMALLEST_NAME_SIZE, sizeThatFits));
  const styles = createStyles(nameSize, paddingTop);

  return (
    <ScrollView
      alwaysBounceVertical={false}
      onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}
      contentContainerStyle={styles.players}>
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

function createStyles(nameSize: number, paddingTop: number) {
  return StyleSheet.create({
    players: {
      paddingTop,
      paddingHorizontal: 24,
    },
    name: {
      fontSize: nameSize,
      lineHeight: Math.floor(nameSize * LINE_HEIGHT_RATIO),
      fontFamily: Fonts.extraBold,
    },
  });
}
