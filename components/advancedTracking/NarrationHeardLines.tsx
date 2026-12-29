import { type ReactNode, useRef } from 'react';
import { ScrollView } from 'react-native';

import { scaleBySizeClass, useLayout } from '@/hooks/useLayout';

/** The same for passes and words, so that no line shows in part. */
export const HEARD_LINE_HEIGHT = 28;

interface NarrationHeardLinesProps {
  maxLines: number;
  isScrollable: boolean;
  children: ReactNode;
  testID?: string;
}

/** Shows the last lines of text that keeps growing. */
export function NarrationHeardLines({
  maxLines,
  isScrollable,
  children,
  testID,
}: NarrationHeardLinesProps) {
  const { sizeClass } = useLayout();
  const scrollView = useRef<ScrollView>(null);
  const maxHeight = scaleBySizeClass(HEARD_LINE_HEIGHT, sizeClass) * maxLines;

  return (
    <ScrollView
      ref={scrollView}
      testID={testID}
      scrollEnabled={isScrollable}
      alwaysBounceVertical={false}
      onContentSizeChange={() => scrollView.current?.scrollToEnd({ animated: false })}
      style={{ flexGrow: 0, maxHeight }}>
      {children}
    </ScrollView>
  );
}
