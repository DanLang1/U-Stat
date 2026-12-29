import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface NarrationSideButtonProps {
  testID: string;
  label: string;
  /** For a label too short to make sense on its own. */
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress: () => void;
}

export function NarrationSideButton({
  testID,
  label,
  accessibilityLabel = label,
  disabled = false,
  onPress,
}: NarrationSideButtonProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.overlay10 },
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <ThemedText numberOfLines={1} adjustsFontSizeToFit style={styles.label}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    button: {
      flex: 1,
      height: scaleBySizeClass(52, sizeClass),
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderRadius: 18,
      borderCurve: 'continuous',
    },
    pressed: {
      opacity: 0.7,
    },
    disabled: {
      opacity: 0.45,
    },
    label: {
      fontSize: scaleBySizeClass(16, sizeClass),
      fontFamily: Fonts.bold,
    },
  });
}
