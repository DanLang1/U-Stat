import { StyleSheet, View } from 'react-native';

import {
  HEARD_LINE_HEIGHT,
  NarrationHeardLines,
} from '@/components/advancedTracking/NarrationHeardLines';
import { NarrationHeardPasses } from '@/components/advancedTracking/NarrationHeardPasses';
import { NarrationHeardWords } from '@/components/advancedTracking/NarrationHeardWords';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { HeardSoFar } from '@/lib/advancedTracking/narration/liveNarration';
import type { NarrationPlayer } from '@/lib/advancedTracking/narration/narratedEvents';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';

interface NarrationHeardLiveProps {
  /** Without the plays in it. */
  game: AdvancedTrackedGame;
  heard: HeardSoFar;
  activePlayers: NarrationPlayer[];
  color: string;
  /** For words that can still change. */
  mutedColor: string;
}

/** The latest passes and words while recording. Its height is fixed so that nothing else moves. */
export function NarrationHeardLive({
  game,
  heard,
  activePlayers,
  color,
  mutedColor,
}: NarrationHeardLiveProps) {
  const { sizeClass, isCompactHeight } = useLayout();
  const hasRoomForBoth = !isCompactHeight;
  const linesEach = hasRoomForBoth ? 2 : 1;
  const visibleLines = hasRoomForBoth ? linesEach * 2 : linesEach;
  const styles = createStyles(sizeClass, visibleLines);
  const { events, unreadWords } = heard;
  const showsWords = hasItems(unreadWords);
  const showsPasses = hasItems(events) && (hasRoomForBoth || !showsWords);

  return (
    <View testID="narration-heard-live" style={styles.heard}>
      {showsPasses && (
        <NarrationHeardLines maxLines={linesEach} isScrollable={false}>
          <NarrationHeardPasses
            game={game}
            events={events}
            activePlayers={activePlayers}
            color={color}
          />
        </NarrationHeardLines>
      )}
      {showsWords && (
        <NarrationHeardLines maxLines={linesEach} isScrollable={false}>
          <NarrationHeardWords words={unreadWords} color={color} mutedColor={mutedColor} />
        </NarrationHeardLines>
      )}
    </View>
  );
}

function createStyles(sizeClass: SizeClass, visibleLines: number) {
  return StyleSheet.create({
    heard: {
      height: scaleBySizeClass(HEARD_LINE_HEIGHT, sizeClass) * visibleLines,
      marginHorizontal: 8,
    },
  });
}
