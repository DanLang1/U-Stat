import { router, Stack, useFocusEffect } from 'expo-router';
import { BackHandler } from 'react-native';

import { NarrationTracker } from '@/components/advancedTracking/NarrationTracker';
import { TapTracker } from '@/components/advancedTracking/TapTracker';
import { useTrackedGameSessionStore } from '@/store/gameSessionStore';

export default function AdvancedTrackerScreen() {
  const { captureMethod } = useTrackedGameSessionStore();

  useFocusEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.dismissTo('/dashboard');
      return true;
    });

    return () => subscription.remove();
  });

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {captureMethod === 'narrate' ? <NarrationTracker /> : <TapTracker />}
    </>
  );
}
