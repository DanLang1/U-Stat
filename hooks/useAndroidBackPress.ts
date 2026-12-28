import { useFocusEffect } from 'expo-router';
import { BackHandler } from 'react-native';

/**
 * Replaces what Android's back button does while the screen is focused. The handler added last
 * runs, so a component shown later overrides the screen it appears on.
 */
export function useAndroidBackPress(onBackPress: () => void) {
  useFocusEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBackPress();
      return true;
    });
    return () => subscription.remove();
  });
}
