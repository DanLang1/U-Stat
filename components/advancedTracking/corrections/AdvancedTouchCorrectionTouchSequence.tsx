import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ThemedText';
import { useTheme } from '@/context/ThemeContext';
import { scaleBySizeClass, SizeClass, useLayout } from '@/hooks/useLayout';
import type { AdvancedTouchOccurrence } from '@/lib/advancedTracking/advancedTouchCorrectionUtils';
import { canAddPassAfter } from '@/lib/advancedTracking/missedPassUtils';
import { getParticipantNameFromRef } from '@/lib/advancedTracking/participantUtils';
import type { Participant } from '@/lib/advancedTracking/types';
import { Fonts } from '@/theme/theme';

import { AddedCatcherChip } from './AddedCatcherChip';
import { AddMissedPassButton } from './AddMissedPassButton';
import { AdvancedTouchCorrectionTouchOption } from './AdvancedTouchCorrectionTouchOption';

interface AdvancedTouchCorrectionTouchSequenceProps {
  touches: AdvancedTouchOccurrence[];
  participants: Participant[];
  selectedTouchId: string | null;
  /** The touch a missed pass is being added after. */
  addingAfterTouchId: string | null;
  selectedParticipant: Participant | undefined;
  isSaving: boolean;
  onSelectTouch: (touch: AdvancedTouchOccurrence) => void;
  onAddPassAfter: (touch: AdvancedTouchOccurrence) => void;
}

export function AdvancedTouchCorrectionTouchSequence({
  touches,
  participants,
  selectedTouchId,
  addingAfterTouchId,
  selectedParticipant,
  isSaving,
  onSelectTouch,
  onAddPassAfter,
}: AdvancedTouchCorrectionTouchSequenceProps) {
  const { palette } = useTheme();
  const { sizeClass } = useLayout();
  const styles = createStyles(sizeClass);

  return (
    <View style={styles.section}>
      <ThemedText style={[styles.sectionLabel, { color: palette.textMuted }]}>
        SELECT A TOUCH
      </ThemedText>
      <View style={styles.touchRow}>
        {touches.map((touch, index) => {
          const isAddingHere = touch.touchId === addingAfterTouchId;
          return (
            <Fragment key={touch.touchId}>
              <AdvancedTouchCorrectionTouchOption
                index={index}
                touch={touch}
                participants={participants}
                selectedTouchId={selectedTouchId}
                selectedParticipant={selectedParticipant}
                isSaving={isSaving}
                onPress={() => onSelectTouch(touch)}
              />
              {canAddPassAfter(touch) && (
                <AddMissedPassButton
                  testID={`add-missed-pass-${touch.touchId}`}
                  throwerName={getParticipantNameFromRef(touch.currentRef, participants)}
                  isSelected={isAddingHere}
                  disabled={isSaving}
                  onPress={() => onAddPassAfter(touch)}
                />
              )}
              {isAddingHere && selectedParticipant != null && (
                <AddedCatcherChip name={selectedParticipant.name} />
              )}
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

function createStyles(sizeClass: SizeClass) {
  return StyleSheet.create({
    section: {
      gap: 10,
    },
    sectionLabel: {
      fontSize: scaleBySizeClass(10, sizeClass),
      fontFamily: Fonts.bold,
      letterSpacing: 0.8,
    },
    touchRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
    },
  });
}
