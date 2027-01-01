import MaterialCommunityIcons, {
  type MaterialDesignIconsIconName,
} from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';

interface NarrationIconButtonProps {
  icon: MaterialDesignIconsIconName;
  /** Read by screen readers. */
  label: string;
  color: string;
  disabled?: boolean;
  onPress: () => void;
}

export function NarrationIconButton({
  icon,
  label,
  color,
  disabled = false,
  onPress,
}: NarrationIconButtonProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.overlay05 },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <MaterialCommunityIcons name={icon} size={scaleBySizeClass(22, sizeClass)} color={color} />
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  const size = scaleBySizeClass(44, sizeClass);

  return StyleSheet.create({
    button: {
      width: size,
      height: size,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      borderCurve: 'continuous',
    },
    pressed: {
      opacity: 0.7,
    },
    disabled: {
      opacity: 0.45,
    },
  });
}
