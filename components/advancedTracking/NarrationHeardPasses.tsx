import { StyleSheet } from 'react-native';

import { HEARD_LINE_HEIGHT } from '@/components/advancedTracking/NarrationHeardLines';
import { ThemedText } from '@/components/ThemedText';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { HeardPossession } from '@/lib/advancedTracking/narration/heardPossessions';
import { previewHeardPossessions } from '@/lib/advancedTracking/narration/livePreview';
import type {
  NarratedEvent,
  NarrationPlayer,
} from '@/lib/advancedTracking/narration/narratedEvents';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { Fonts } from '@/theme/theme';

interface NarrationHeardPassesProps {
  /** Without the plays in it. */
  game: AdvancedTrackedGame;
  events: NarratedEvent[];
  activePlayers: NarrationPlayer[];
  color: string;
}

export function NarrationHeardPasses({
  game,
  events,
  activePlayers,
  color,
}: NarrationHeardPassesProps) {
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return previewHeardPossessions(game, events, activePlayers).map((possession) => (
    <ThemedText key={possession.possessionId} style={[styles.possession, { color }]}>
      {describePossession(possession)}
    </ThemedText>
  ));
}

function describePossession({ players, ending }: HeardPossession): string {
  const passes = players.map(({ text }) => text).join(' → ');
  return [passes, ending?.text].filter(Boolean).join(' · ');
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    possession: {
      fontSize: scaleBySizeClass(20, sizeClass),
      lineHeight: scaleBySizeClass(HEARD_LINE_HEIGHT, sizeClass),
      fontFamily: Fonts.semiBold,
    },
  });
}
