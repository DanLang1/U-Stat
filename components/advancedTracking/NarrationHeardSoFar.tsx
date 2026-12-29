import { StyleSheet, View } from 'react-native';

import { NarrationHeardLines } from '@/components/advancedTracking/NarrationHeardLines';
import { NarrationHeardPasses } from '@/components/advancedTracking/NarrationHeardPasses';
import { NarrationHeardWords } from '@/components/advancedTracking/NarrationHeardWords';
import { useLayout } from '@/hooks/useLayout';
import type { HeardSoFar } from '@/lib/advancedTracking/narration/liveNarration';
import type { NarrationPlayer } from '@/lib/advancedTracking/narration/narratedEvents';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';

interface NarrationHeardSoFarProps {
  /** Without the plays in it. */
  game: AdvancedTrackedGame;
  heard: HeardSoFar;
  activePlayers: NarrationPlayer[];
  color: string;
  /** For words that can still change. */
  mutedColor: string;
}

/** Everything heard in a stopped recording that is not fully read yet. */
export function NarrationHeardSoFar({
  game,
  heard,
  activePlayers,
  color,
  mutedColor,
}: NarrationHeardSoFarProps) {
  const { isCompactHeight } = useLayout();
  const { events, unreadWords } = heard;
  if (!hasItems(events) && !hasItems(unreadWords)) return null;

  return (
    <View style={styles.heard}>
      <NarrationHeardLines
        testID="narration-heard-so-far"
        maxLines={isCompactHeight ? 1 : 3}
        isScrollable>
        <NarrationHeardPasses
          game={game}
          events={events}
          activePlayers={activePlayers}
          color={color}
        />
        {hasItems(unreadWords) && (
          <NarrationHeardWords words={unreadWords} color={color} mutedColor={mutedColor} />
        )}
      </NarrationHeardLines>
    </View>
  );
}

const styles = StyleSheet.create({
  heard: {
    marginHorizontal: 8,
  },
});
