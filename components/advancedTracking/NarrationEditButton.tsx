import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, useLayout } from '@/hooks/useLayout';

interface NarrationEditButtonProps {
  /** Read by screen readers. */
  label: string;
  onPress: () => void;
}

export function NarrationEditButton({ label, onPress }: NarrationEditButtonProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ left: 12, right: 12 }}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <MaterialCommunityIcons
        name="pencil-outline"
        size={scaleBySizeClass(20, sizeClass)}
        color={palette.accent}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: 7,
    paddingHorizontal: 6,
  },
  pressed: {
    opacity: 0.7,
  },
});
