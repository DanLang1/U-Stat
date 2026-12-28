import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface AddedCatcherChipProps {
  name: string;
}

/** Shows where the catcher will go in the chain once the missed pass is saved. */
export function AddedCatcherChip({ name }: AddedCatcherChipProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View
      testID="added-catcher"
      style={[styles.chip, { backgroundColor: palette.accentTintStrong }]}>
      <ThemedText style={[styles.name, { color: palette.accent }]}>{name}</ThemedText>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    chip: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
    },
    name: {
      fontSize: scaleBySizeClass(12, sizeClass),
      fontFamily: Fonts.semiBold,
    },
  });
}
