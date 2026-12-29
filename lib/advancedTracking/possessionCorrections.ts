import {
  type AdvancedStandaloneCorrectionContext,
  type AdvancedTouchCorrectionSegment,
  getCorrectableAdvancedStandaloneContexts,
  getCorrectableAdvancedTouchSegments,
} from './advancedTouchCorrectionUtils';
import {
  type AdvancedTurnoverCorrectionContext,
  getCorrectableAdvancedTurnoverContexts,
} from './advancedTurnoverCorrectionUtils';
import type { AdvancedTrackedGame } from './types';

/** What an editor needs to fix part of a possession. */
export type PossessionCorrection =
  | AdvancedTouchCorrectionSegment
  | AdvancedTurnoverCorrectionContext
  | AdvancedStandaloneCorrectionContext;

/** Null for a part that has nothing to fix. */
interface PossessionCorrections {
  players: PossessionCorrection | null;
  /** The turnover or Callahan; a goal is fixed through its players. */
  ending: PossessionCorrection | null;
}

export function getPossessionCorrections(
  game: AdvancedTrackedGame,
  possessionId: string,
): PossessionCorrections {
  const isInPossession = ({ possession }: PossessionCorrection) => possession.id === possessionId;
  const callahans = getCorrectableAdvancedStandaloneContexts(game).filter(
    ({ kind }) => kind === 'callahan-scorer',
  );
  const endings = [...getCorrectableAdvancedTurnoverContexts(game), ...callahans];

  return {
    // A pickup after an injury starts a new segment.
    players: getCorrectableAdvancedTouchSegments(game).findLast(isInPossession) ?? null,
    ending: endings.find(isInPossession) ?? null,
  };
}
