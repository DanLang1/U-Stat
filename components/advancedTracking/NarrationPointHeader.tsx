import { NarrationHeader } from '@/components/advancedTracking/NarrationHeader';
import { useTheme } from '@/context/ThemeContext';
import { formatGameScore } from '@/lib/advancedTracking/trackingDisplayHelpers';
import { getFocusAndOpponentSides } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';

interface NarrationPointHeaderProps {
  game: AdvancedTrackedGame;
  caption: string;
}

export function NarrationPointHeader({ game, caption }: NarrationPointHeaderProps) {
  const { palette } = useTheme();
  const { focusSide, opponentSide } = getFocusAndOpponentSides(game);

  return (
    <NarrationHeader
      title={`Point ${game.points.length}`}
      caption={caption}
      figure={formatGameScore(game)}
      figureCaption={`${focusSide.label} – ${opponentSide.label}`}
      color={palette.text}
      captionColor={palette.textMuted}
    />
  );
}
