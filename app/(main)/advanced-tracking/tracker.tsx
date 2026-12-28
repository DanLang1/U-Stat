import { router, Stack } from 'expo-router';

import { NarrationTracker } from '@/components/advancedTracking/NarrationTracker';
import { TapTracker } from '@/components/advancedTracking/TapTracker';
import { useAndroidBackPress } from '@/hooks/useAndroidBackPress';
import { useTrackedGameSessionStore } from '@/store/gameSessionStore';

export default function AdvancedTrackerScreen() {
  const { captureMethod } = useTrackedGameSessionStore();

  useAndroidBackPress(() => router.dismissTo('/dashboard'));

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {captureMethod === 'narrate' ? <NarrationTracker /> : <TapTracker />}
    </>
  );
}
