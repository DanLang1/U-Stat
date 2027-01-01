import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { NarrationPlayerNames } from '@/components/advancedTracking/NarrationPlayerNames';
import { NarrationPointHeader } from '@/components/advancedTracking/NarrationPointHeader';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { ThemedView } from '@/components/ThemedView';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { AdvancedTrackedGame, Participant } from '@/lib/advancedTracking/types';

interface NarrationPointLayoutProps {
  testID: string;
  game: AdvancedTrackedGame;
  caption: string;
  activePlayers: Participant[];
  /** A bar above everything else. */
  status?: ReactNode;
  onMenuPress?: () => void;
  /** The buttons at the bottom, and anything right above them. */
  children: ReactNode;
}

/** Keeps the players and buttons in the same place on every screen of a narrated point. */
export function NarrationPointLayout({
  testID,
  game,
  caption,
  activePlayers,
  status,
  onMenuPress,
  children,
}: NarrationPointLayoutProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <ThemedView testID={testID} style={styles.container}>
      <View style={styles.status}>{status}</View>
      <TrackerCapBar game={game} onMenuPress={onMenuPress} />
      <NarrationPointHeader game={game} caption={caption} />
      <NarrationPlayerNames players={activePlayers} color={palette.text} />
      <View style={styles.footer}>{children}</View>
    </ThemedView>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    status: {
      paddingTop: 4,
      paddingHorizontal: 12,
    },
    footer: {
      gap: 10,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: scaleBySizeClass(20, sizeClass),
    },
  });
}
