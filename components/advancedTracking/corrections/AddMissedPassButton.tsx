import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';

interface AddMissedPassButtonProps {
  testID: string;
  throwerName: string;
  isSelected: boolean;
  disabled: boolean;
  onPress: () => void;
}

export function AddMissedPassButton({
  testID,
  throwerName,
  isSelected,
  disabled,
  onPress,
}: AddMissedPassButtonProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Add a missed pass after ${throwerName}`}
      accessibilityState={{ selected: isSelected, disabled }}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: isSelected ? palette.accent : palette.overlay10 },
        pressed && styles.pressed,
      ]}>
      <MaterialCommunityIcons
        name="plus"
        size={scaleBySizeClass(16, sizeClass)}
        color={isSelected ? palette.textOnAccent : palette.textMuted}
      />
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  const size = scaleBySizeClass(28, sizeClass);

  return StyleSheet.create({
    button: {
      width: size,
      height: size,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: size / 2,
    },
    pressed: {
      opacity: 0.8,
    },
  });
}
