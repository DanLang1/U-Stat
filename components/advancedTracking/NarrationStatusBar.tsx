import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface NarrationStatusBarProps {
  kind: 'busy' | 'warning' | 'done';
  label: string;
  onPress?: () => void;
}

/** Keeps one height in every state, so the buttons below it do not move while the user taps. */
export function NarrationStatusBar({ kind, label, onPress }: NarrationStatusBarProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const isWarning = kind === 'warning';
  const color = isWarning ? palette.warning : palette.textMuted;
  const iconSize = scaleBySizeClass(20, sizeClass);

  return (
    <Pressable
      testID="narration-status"
      accessibilityRole={onPress == null ? 'text' : 'button'}
      accessibilityLabel={label}
      accessibilityState={{ busy: kind === 'busy' }}
      disabled={onPress == null}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bar,
        { backgroundColor: isWarning ? palette.warningTintStrong : palette.overlay05 },
        pressed && styles.pressed,
      ]}>
      {kind === 'busy' ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <MaterialCommunityIcons
          name={isWarning ? 'alert-circle-outline' : 'check'}
          size={iconSize}
          color={color}
        />
      )}
      <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color }]}>
        {label}
      </ThemedText>
      {onPress != null && (
        <MaterialCommunityIcons name="chevron-right" size={iconSize} color={color} />
      )}
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    bar: {
      height: scaleBySizeClass(44, sizeClass),
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 4,
      marginHorizontal: 12,
      paddingHorizontal: 14,
      borderRadius: 14,
      borderCurve: 'continuous',
    },
    pressed: {
      opacity: 0.7,
    },
    label: {
      flex: 1,
      fontSize: scaleBySizeClass(15, sizeClass),
      fontFamily: Fonts.semiBold,
    },
  });
}
