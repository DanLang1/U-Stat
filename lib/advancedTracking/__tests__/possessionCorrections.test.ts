import {
  ADVANCED_TEST_TIMESTAMP,
  createAdvancedGameScenario,
  participantRef,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import { getPossessionCorrections } from '../possessionCorrections';
import type { AdvancedTrackedGame } from '../types';

const startPoint = () =>
  createAdvancedGameScenario()
    .startPoint({ puller: UNTRACKED_PLAYER, receiver: participantRef('alex') })
    .pickup(participantRef('alex'));

function getCorrectionKinds(game: AdvancedTrackedGame) {
  return game.points[0].possessions.map(({ id }) => {
    const { players, ending } = getPossessionCorrections(game, id);
    return [players?.kind ?? null, ending?.kind ?? null];
  });
}

describe('getPossessionCorrections', () => {
  it('fixes a goal through its players only', () => {
    const game = startPoint()
      .throw('goal', { toPlayer: participantRef('blair') })
      .build();

    expect(getCorrectionKinds(game)).toEqual([['touch-segment', null]]);
  });

  it('fixes the players of an open possession', () => {
    const game = startPoint().complete(participantRef('blair')).build();

    expect(getCorrectionKinds(game)).toEqual([['touch-segment', null]]);
  });

  it('fixes a turnover, and has nothing to fix while the opponent has the disc', () => {
    const game = startPoint()
      .throw('throwaway')
      .startPossession('opponent')
      .pickup(UNTRACKED_PLAYER)
      .build();

    expect(getCorrectionKinds(game)).toEqual([
      ['touch-segment', 'turnover'],
      [null, null],
    ]);
  });

  it('fixes the players since the last pickup after an injury', () => {
    const game = startPoint()
      .complete(participantRef('blair'))
      .stoppage('injury', { resumedAt: ADVANCED_TEST_TIMESTAMP })
      .pickup(participantRef('casey'))
      .complete(participantRef('dana'))
      .build();

    const { players } = getPossessionCorrections(game, game.points[0].possessions[0].id);

    expect(players).toMatchObject({
      touches: [{ currentParticipantId: 'casey' }, { currentParticipantId: 'dana' }],
    });
  });

  it('fixes who scored our Callahan', () => {
    const game = startPoint()
      .throw('throwaway')
      .startPossession('opponent')
      .pickup(UNTRACKED_PLAYER)
      .throw('callahan', { toPlayer: participantRef('blair') })
      .build();

    expect(getCorrectionKinds(game).at(-1)).toEqual([null, 'callahan-scorer']);
  });
});
