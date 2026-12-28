import { Fragment, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import AdvancedTimelinePointCard from '@/components/advancedTracking/timeline/AdvancedTimelinePointCard';
import AdvancedTimelineTransitionDivider from '@/components/advancedTracking/timeline/AdvancedTimelineTransitionDivider';
import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type {
  AdvancedTimelineTouchEditRequest,
  AdvancedTimelineTurnoverEditRequest,
} from '@/lib/advancedTracking/advancedTimelineTouchCorrectionUtils';
import type { AdvancedTimelinePoint } from '@/lib/advancedTracking/advancedTimelineUtils';
import type { GameStatus } from '@/lib/advancedTracking/types';
import { hasItems } from '@/lib/utils';
import { Fonts } from '@/theme/theme';

interface AdvancedEventTimelineProps {
  points: AdvancedTimelinePoint[];
  gameStatus: GameStatus;
  startsAtLatestPoint?: boolean;
  focusSideId: string;
  oppSideId: string;
  sideLabels: Record<string, string>;
  editableTouchActionIds?: ReadonlySet<string>;
  onEditTouch?: (request: AdvancedTimelineTouchEditRequest) => void;
  editableTurnoverActionIds?: ReadonlySet<string>;
  onEditTurnover?: (request: AdvancedTimelineTurnoverEditRequest) => void;
  editableLinePointIds?: ReadonlySet<string>;
  onEditLineups?: (point: AdvancedTimelinePoint) => void;
  onEditPointNote?: (point: AdvancedTimelinePoint) => void;
}

export default function AdvancedEventTimeline({
  points,
  gameStatus,
  startsAtLatestPoint = false,
  focusSideId,
  oppSideId,
  sideLabels,
  editableTouchActionIds,
  onEditTouch,
  editableTurnoverActionIds,
  onEditTurnover,
  editableLinePointIds,
  onEditLineups,
  onEditPointNote,
}: AdvancedEventTimelineProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);
  const scrollViewRef = useRef<ScrollView>(null);
  const shouldScrollToLatest = useRef(startsAtLatestPoint);

  // Correcting a play also changes the content's height, which must not move the user.
  const scrollToLatestOnce = () => {
    if (!shouldScrollToLatest.current) return;
    shouldScrollToLatest.current = false;
    scrollViewRef.current?.scrollToEnd({ animated: false });
  };

  const lastPoint = points.at(-1);
  const finalScores = lastPoint?.scoreAfter ?? { [focusSideId]: 0, [oppSideId]: 0 };

  const focusScore = finalScores[focusSideId] ?? 0;
  const oppScore = finalScores[oppSideId] ?? 0;

  return (
    <View style={styles.container}>
      <View style={[styles.scoreHeader, { backgroundColor: palette.overlay05 }]}>
        <ThemedText style={[styles.headerScore, { color: palette.success }]}>
          {focusScore}
        </ThemedText>
        <ThemedText style={[styles.headerDivider, { color: palette.textMuted }]}>–</ThemedText>
        <ThemedText style={[styles.headerScore, { color: palette.danger }]}>{oppScore}</ThemedText>
        <ThemedText style={[styles.headerLabel, { color: palette.textMuted }]}>
          {gameStatus === 'in_progress' ? 'In Progress' : 'Final'}
        </ThemedText>
      </View>

      <ScrollView
        ref={scrollViewRef}
        onContentSizeChange={scrollToLatestOnce}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}>
        {points.map((point) => (
          <Fragment key={point.pointId}>
            <AdvancedTimelinePointCard
              point={point}
              focusSideId={focusSideId}
              oppSideId={oppSideId}
              sideLabels={sideLabels}
              editableTouchActionIds={editableTouchActionIds}
              onEditTouch={onEditTouch}
              editableTurnoverActionIds={editableTurnoverActionIds}
              onEditTurnover={onEditTurnover}
              onEditLineups={
                editableLinePointIds?.has(point.pointId) && onEditLineups != null
                  ? () => onEditLineups(point)
                  : undefined
              }
              onEditPointNote={onEditPointNote ? () => onEditPointNote(point) : undefined}
            />
            {hasItems(point.transitionsAfter) &&
              point.transitionsAfter.map((transition) => (
                <AdvancedTimelineTransitionDivider
                  key={transition.id}
                  transition={transition}
                  sideLabels={sideLabels}
                />
              ))}
            {hasItems(point.gameTransitionsAfter) &&
              point.gameTransitionsAfter.map((transition) => (
                <AdvancedTimelineTransitionDivider
                  key={transition.id}
                  transition={transition}
                  sideLabels={sideLabels}
                />
              ))}
          </Fragment>
        ))}
      </ScrollView>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    container: {
      flex: 1,
      gap: 12,
    },
    scoreHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
      paddingHorizontal: 20,
      marginHorizontal: 16,
      borderRadius: 12,
      gap: 10,
    },
    headerScore: {
      fontSize: scaleBySizeClass(28, sizeClass),
      fontFamily: Fonts.bold,
    },
    headerDivider: {
      fontSize: scaleBySizeClass(20, sizeClass),
    },
    headerLabel: {
      fontSize: scaleBySizeClass(11, sizeClass),
      fontFamily: Fonts.semiBold,
      marginLeft: 12,
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingBottom: 24,
      gap: 12,
    },
  });
}
