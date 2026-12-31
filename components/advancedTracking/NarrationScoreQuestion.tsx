import { useState } from 'react';
import { Modal } from 'react-native';

import { NarrationScoreSheet } from '@/components/advancedTracking/NarrationScoreSheet';
import { NarrationStatusBar } from '@/components/advancedTracking/NarrationStatusBar';
import type { TapDisagreement } from '@/lib/advancedTracking/narration/narratedEvents';
import { useTrackedPendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';

interface NarrationScoreQuestionProps {
  narrationId: string;
  disagreement: TapDisagreement;
}

/** The user's tap is in the game, so leaving this unanswered keeps it. */
export function NarrationScoreQuestion({ narrationId, disagreement }: NarrationScoreQuestionProps) {
  const { settleDisagreement } = useTrackedPendingNarrationsStore();
  const [isAsking, setIsAsking] = useState(false);

  return (
    <>
      <NarrationStatusBar kind="warning" label="Did we score?" onPress={() => setIsAsking(true)} />
      <Modal
        visible={isAsking}
        transparent
        animationType="fade"
        supportedOrientations={['portrait', 'landscape']}
        onRequestClose={() => setIsAsking(false)}>
        <NarrationScoreSheet
          disagreement={disagreement}
          onDismiss={() => setIsAsking(false)}
          onAnswer={(didWeScore) => {
            setIsAsking(false);
            void settleDisagreement(narrationId, didWeScore);
          }}
        />
      </Modal>
    </>
  );
}
