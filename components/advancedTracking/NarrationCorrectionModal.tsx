import { AdvancedTouchCorrectionModal } from '@/components/advancedTracking/AdvancedTouchCorrectionModal';
import { AdvancedTurnoverCorrectionModal } from '@/components/advancedTracking/AdvancedTurnoverCorrectionModal';
import type { AdvancedTouchCorrectionLocator } from '@/lib/advancedTracking/advancedTouchCorrectionUtils';
import type { PossessionCorrection } from '@/lib/advancedTracking/possessionCorrections';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import { useTrackedPendingNarrationsStore } from '@/store/advancedTracking/pendingNarrationsStore';
import { useTrackedAdvancedTrackingStore } from '@/store/advancedTracking/trackingStore';

interface NarrationCorrectionModalProps {
  game: AdvancedTrackedGame;
  correction: PossessionCorrection;
  onClose: () => void;
}

/** Fixes a possession of the current game. The plays a fix changes no longer need a check. */
export function NarrationCorrectionModal({
  game,
  correction,
  onClose,
}: NarrationCorrectionModalProps) {
  const { correctCurrentTouch, addCurrentMissedPass, removeCurrentCatch, correctCurrentTurnover } =
    useTrackedAdvancedTrackingStore();
  const { readNarrations, markPlaysChecked } = useTrackedPendingNarrationsStore();

  if (correction.kind === 'turnover') {
    const { action, holderTouch, thrower, receiver } = correction;
    const turnoverStep = readNarrations
      .flatMap(({ steps }) => steps)
      .find(({ actionId }) => actionId === action.id);
    const intendedReceiver = receiver.eligibleParticipants.find(
      ({ id }) => id === turnoverStep?.intendedReceiverId,
    );

    return (
      <AdvancedTurnoverCorrectionModal
        context={correction}
        suggestedReceiverId={intendedReceiver?.id}
        focusSideId={game.focusSideId}
        onClose={onClose}
        onSave={async (input) => {
          await correctCurrentTurnover(input);
          const hasNewThrower =
            input.throwerParticipantId != null &&
            input.throwerParticipantId !== thrower.currentParticipantId;
          markPlaysChecked(
            hasNewThrower && holderTouch != null ? holderTouch.mutatedActionIds : [action.id],
          );
        }}
      />
    );
  }

  const getChangedActionIds = (locator: AdvancedTouchCorrectionLocator) => {
    if (correction.kind !== 'touch-segment') return [correction.action.id];
    return correction.touches
      .filter(({ touchId }) => 'touchId' in locator && locator.touchId === touchId)
      .flatMap(({ mutatedActionIds }) => mutatedActionIds);
  };

  return (
    <AdvancedTouchCorrectionModal
      game={game}
      context={correction}
      onClose={onClose}
      onSave={async (locator, participantId) => {
        await correctCurrentTouch({ ...locator, participantId });
        markPlaysChecked(getChangedActionIds(locator));
      }}
      onAddMissedPass={async (input) => {
        await addCurrentMissedPass(input);
        markPlaysChecked(getChangedActionIds(input));
      }}
      onRemoveCatch={async (input) => {
        await removeCurrentCatch(input);
        markPlaysChecked(getChangedActionIds(input));
      }}
    />
  );
}
