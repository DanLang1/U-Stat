import MaterialCommunityIcons, {
  type MaterialDesignIconsIconName,
} from '@react-native-vector-icons/material-design-icons/static';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface NarrationMainButtonProps {
  testID: string;
  label: string;
  icon?: MaterialDesignIconsIconName;
  /** Swaps the icon for a spinner. */
  isBusy?: boolean;
  disabled?: boolean;
  /** Stands out against `recordingBg` instead of the normal background. */
  isOnRecordingBg?: boolean;
  onPress: () => void;
}

export function NarrationMainButton({
  testID,
  label,
  icon,
  isBusy = false,
  disabled = false,
  isOnRecordingBg = false,
  onPress,
}: NarrationMainButtonProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const backgroundColor = isOnRecordingBg ? palette.textOnAccent : palette.accent;
  const contentColor = isOnRecordingBg ? palette.recordingBg : palette.textOnAccent;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: isBusy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor },
        pressed && styles.pressed,
        disabled && !isBusy && styles.disabled,
      ]}>
      {isBusy && <ActivityIndicator color={contentColor} />}
      {!isBusy && icon != null && (
        <MaterialCommunityIcons
          name={icon}
          size={scaleBySizeClass(26, sizeClass)}
          color={contentColor}
        />
      )}
      <ThemedText
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.label, { color: contentColor }]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    button: {
      height: scaleBySizeClass(88, sizeClass),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingHorizontal: 16,
      borderRadius: 28,
      borderCurve: 'continuous',
    },
    pressed: {
      opacity: 0.7,
    },
    disabled: {
      opacity: 0.45,
    },
    label: {
      flexShrink: 1,
      fontSize: scaleBySizeClass(22, sizeClass),
      fontFamily: Fonts.extraBold,
    },
  });
}
