import { StyleSheet } from 'react-native';

import { HEARD_LINE_HEIGHT } from '@/components/advancedTracking/NarrationHeardLines';
import { ThemedText } from '@/components/ThemedText';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { HeardWord } from '@/lib/advancedTracking/narration/liveWords';
import { hasItems } from '@/lib/utils';

interface NarrationHeardWordsProps {
  words: HeardWord[];
  color: string;
  /** For words that can still change. */
  mutedColor: string;
}

export function NarrationHeardWords({ words, color, mutedColor }: NarrationHeardWordsProps) {
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const settledWords = words.filter((word) => word.isSettled);
  const changingWords = words.filter((word) => !word.isSettled);

  return (
    <ThemedText testID="narration-heard-words" style={[styles.words, { color }]}>
      {joinWords(settledWords)}
      {hasItems(settledWords) && ' '}
      <ThemedText style={[styles.words, { color: mutedColor }]}>
        {joinWords(changingWords)}
      </ThemedText>
    </ThemedText>
  );
}

const joinWords = (words: HeardWord[]) => words.map(({ text }) => text).join(' ');

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    words: {
      fontSize: scaleBySizeClass(18, sizeClass),
      lineHeight: scaleBySizeClass(HEARD_LINE_HEIGHT, sizeClass),
    },
  });
}
