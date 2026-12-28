import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface NarrationHeaderProps {
  title: string;
  caption: string;
  /** The large number on the right, such as the score. */
  figure?: string;
  figureCaption?: string;
  color: string;
  captionColor: string;
}

export function NarrationHeader({
  title,
  caption,
  figure,
  figureCaption,
  color,
  captionColor,
}: NarrationHeaderProps) {
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View style={styles.header}>
      <View style={styles.titleColumn}>
        <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.headline, { color }]}>
          {title}
        </ThemedText>
        <ThemedText numberOfLines={1} style={[styles.caption, { color: captionColor }]}>
          {caption}
        </ThemedText>
      </View>
      {figure != null && (
        <View style={styles.figureColumn}>
          <ThemedText numberOfLines={1} style={[styles.headline, { color }]}>
            {figure}
          </ThemedText>
          {figureCaption != null && (
            <ThemedText numberOfLines={1} style={[styles.caption, { color: captionColor }]}>
              {figureCaption}
            </ThemedText>
          )}
        </View>
      )}
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row',
      gap: 16,
      paddingTop: 12,
      paddingHorizontal: 24,
    },
    titleColumn: {
      flex: 1,
      gap: 2,
    },
    figureColumn: {
      maxWidth: '55%',
      alignItems: 'flex-end',
      gap: 2,
    },
    headline: {
      fontSize: scaleBySizeClass(32, sizeClass),
      lineHeight: scaleBySizeClass(40, sizeClass),
      fontFamily: Fonts.extraBold,
      fontVariant: ['tabular-nums'],
    },
    caption: {
      fontSize: scaleBySizeClass(16, sizeClass),
      lineHeight: scaleBySizeClass(23, sizeClass),
    },
  });
}
