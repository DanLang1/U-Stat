import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FOOTER_PADDING } from '@/components/advancedTracking/bottomCard/constants';
import { DefenseActions } from '@/components/advancedTracking/bottomCard/DefenseActions';
import { LastActionCardFrame } from '@/components/advancedTracking/bottomCard/LastActionCardFrame';
import { LandscapeUnsupported } from '@/components/advancedTracking/LandscapeUnsupported';
import { NarrationUnreadStatus } from '@/components/advancedTracking/NarrationUnreadStatus';
import { TrackerCapBar } from '@/components/advancedTracking/TrackerCapBar';
import { TrackerPlayerGrid } from '@/components/advancedTracking/TrackerPlayerGrid';
import {
  getScoreBarCardInsets,
  TrackerScoreBar,
} from '@/components/advancedTracking/TrackerScoreBar';
import { ThemedText } from '@/components/ThemedText';
import { ThemedView } from '@/components/ThemedView';
import { useAlert } from '@/components/ui/AlertProvider';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { HeldPlayIntent } from '@/lib/advancedTracking/narration/narratedEvents';
import { getPointTimer } from '@/lib/advancedTracking/pointClock';
import type { AdvancedTrackedGame, Participant, PlayerRef } from '@/lib/advancedTracking/types';
import {
  type PendingNarration,
  useTrackedPendingNarrationsStore,
} from '@/store/advancedTracking/pendingNarrationsStore';
import { Fonts } from '@/theme/theme';

interface NarrationDefenseProps {
  game: AdvancedTrackedGame;
  activePlayers: Participant[];
  narration: PendingNarration;
}

/**
 * Takes the opponent's possession while our recording is being read. Laid out like the tap tracker,
 * which replaces it once the plays are in, so the buttons stay where the user is tapping.
 */
export function NarrationDefense({ game, activePlayers, narration }: NarrationDefenseProps) {
  const { palette } = useTheme();
  const { isLandscape, sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const { showAlert } = useAlert();
  const { holdPlay } = useTrackedPendingNarrationsStore();
  const [gridHeight, setGridHeight] = useState<number | null>(null);
  const pointTimer = getPointTimer(game);

  const hold = (intent: HeldPlayIntent) => holdPlay(narration.id, intent);
  const holdBlock = (defender: PlayerRef) => hold({ kind: 'block', defender });

  if (sizeClass === 'small' && isLandscape) {
    return <LandscapeUnsupported />;
  }

  return (
    <ThemedView testID="narration-defense" style={styles.container}>
      <NarrationUnreadStatus narration={narration} />
      <TrackerCapBar game={game} />
      <View style={isLandscape && styles.landscapeHeader}>
        {/* A timeout or red zone would go into the game ahead of the plays being read. */}
        <View pointerEvents="none" style={isLandscape && styles.landscapeScoreBar}>
          <TrackerScoreBar
            isHalfWidth={isLandscape}
            pointTimerBase={pointTimer?.base ?? null}
            pointTimerPausedAt={pointTimer?.frozenAt ?? null}
            hideRedZoneControl
          />
        </View>
        <View style={isLandscape && styles.landscapeCard}>
          <LastActionCardFrame
            accentColor={palette.neutral}
            buttonMode={{ kind: 'none' }}
            fillHeight={isLandscape}>
            <ThemedText style={[styles.cardLabel, { color: palette.textMuted }]}>
              DEFENSE
            </ThemedText>
          </LastActionCardFrame>
        </View>
      </View>

      <View
        style={styles.grid}
        onLayout={(event) => setGridHeight(Math.floor(event.nativeEvent.layout.height))}>
        <TrackerPlayerGrid
          activeParticipants={activePlayers}
          discHolderRef={null}
          oppHasDisc
          canDropOpeningPull={false}
          canDropCaughtPass={false}
          passModifier={null}
          handlers={{
            onPlayerTap: holdBlock,
            onDrop: () => {},
            onPullDrop: () => {},
            onGoal: () => {},
            onThrowaway: () => {},
          }}
          onLineChangePress={() =>
            showAlert({
              title: 'Reading your recording',
              message: 'You can change the line once its plays are saved.',
            })
          }
          canChangeLine
          availableHeight={gridHeight}
        />
      </View>

      <View style={styles.footer}>
        <DefenseActions
          onOppScored={() => hold({ kind: 'anonymous-opponent-goal' })}
          onOppTurnover={() => hold({ kind: 'anonymous-opponent-turnover' })}
        />
      </View>
    </ThemedView>
  );
}

function createStyles(sizeClass: SizeClass) {
  const scoreBarCardInsets = getScoreBarCardInsets(sizeClass);

  return StyleSheet.create({
    container: {
      flex: 1,
    },
    landscapeHeader: {
      flexDirection: 'row',
    },
    landscapeScoreBar: {
      flex: 1,
    },
    landscapeCard: {
      flex: 1,
      paddingTop: scoreBarCardInsets.top,
      paddingBottom: scoreBarCardInsets.bottom,
    },
    cardLabel: {
      fontSize: scaleBySizeClass(12, sizeClass),
      fontFamily: Fonts.bold,
      letterSpacing: 0.5,
    },
    grid: {
      flex: 1,
    },
    footer: {
      flexDirection: 'row',
      paddingTop: FOOTER_PADDING.top,
      paddingHorizontal: FOOTER_PADDING.horizontal,
      paddingBottom: scaleBySizeClass(FOOTER_PADDING.bottom, sizeClass),
    },
  });
}
