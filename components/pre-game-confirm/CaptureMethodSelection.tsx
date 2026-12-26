import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { CaptureMethod } from '@/store/gameSessionStore';

interface CaptureMethodSelectionProps {
  captureMethod: CaptureMethod;
  onChange: (method: CaptureMethod) => void;
}

export function CaptureMethodSelection({ captureMethod, onChange }: CaptureMethodSelectionProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View style={styles.container}>
      <SegmentedControl
        label="HOW WILL YOU TRACK?"
        options={[
          { value: 'tap', label: 'Tap', testID: 'capture-method-tap' },
          { value: 'narrate', label: 'Narrate', badge: 'BETA', testID: 'capture-method-narrate' },
        ]}
        value={captureMethod}
        onChange={onChange}
      />
      {captureMethod === 'narrate' && (
        <ThemedText style={[styles.narrateNote, { color: palette.textMuted }]}>
          Narrate the plays and it will translate them into passes. Requires internet, works best
          for taking stats from film.
        </ThemedText>
      )}
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      gap: 8,
    },
    narrateNote: {
      fontSize: scaleBySizeClass(13, sizeClass),
      lineHeight: scaleBySizeClass(19, sizeClass),
    },
  });
}
