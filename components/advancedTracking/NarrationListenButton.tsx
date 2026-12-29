import { NarrationSideButton } from '@/components/advancedTracking/NarrationSideButton';
import { useNarrationPlayback } from '@/hooks/advancedTracking/useNarrationPlayback';

interface NarrationListenButtonProps {
  audioFileName: string;
}

/** Plays a recording from the start. */
export function NarrationListenButton({ audioFileName }: NarrationListenButtonProps) {
  const { isPlaying, durationSeconds, playFrom, pause } = useNarrationPlayback(audioFileName);

  return (
    <NarrationSideButton
      testID="narration-listen"
      label={isPlaying ? 'Pause' : 'Listen'}
      disabled={durationSeconds === 0}
      onPress={isPlaying ? pause : () => void playFrom(0)}
    />
  );
}
