import MaterialCommunityIcons from '@react-native-vector-icons/material-design-icons/static';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import { Fonts } from '@/theme/theme';

interface RemoveCatchButtonProps {
  playerName: string;
  disabled: boolean;
  onPress: () => void;
}

export function RemoveCatchButton({ playerName, disabled, onPress }: RemoveCatchButtonProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <Pressable
      testID="remove-catch"
      accessibilityRole="button"
      accessibilityLabel={`Remove ${playerName} from the chain`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.dangerTint },
        pressed && styles.pressed,
      ]}>
      <MaterialCommunityIcons
        name="trash-can-outline"
        size={scaleBySizeClass(16, sizeClass)}
        color={palette.danger}
      />
      <ThemedText numberOfLines={1} style={[styles.label, { color: palette.danger }]}>
        Remove {playerName} from the chain
      </ThemedText>
    </Pressable>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    button: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 14,
      borderRadius: 12,
    },
    pressed: {
      opacity: 0.8,
    },
    label: {
      flexShrink: 1,
      fontSize: scaleBySizeClass(14, sizeClass),
      fontFamily: Fonts.semiBold,
    },
  });
}
