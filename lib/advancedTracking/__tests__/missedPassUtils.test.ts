import {
  ADVANCED_TEST_FOCUS_SIDE_ID,
  createAdvancedGameScenario,
  participantRef,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import { getCorrectableAdvancedTouchSegments } from '../advancedTouchCorrectionUtils';
import { addMissedPass, getMissedPassCatchers } from '../missedPassUtils';
import type { AdvancedTrackedGame, PlayerRef } from '../types';

const nameOf = (ref: PlayerRef | undefined) =>
  ref?.refType === 'participant' ? ref.participantId : null;

/** Alex to Blair to Casey, whose throw is dropped by Dana. */
const makeDroppedPossession = () =>
  createAdvancedGameScenario()
    .startPoint({ puller: UNTRACKED_PLAYER, receiver: participantRef('alex') })
    .pickup(participantRef('alex'))
    .complete(participantRef('blair'))
    .complete(participantRef('casey'))
    .turnover('drop', { toPlayer: participantRef('dana') })
    .buildUnsafe();

function getTouchOf(game: AdvancedTrackedGame, participantId: string) {
  const [segment] = getCorrectableAdvancedTouchSegments(game);
  const touch = segment.touches.find((candidate) => nameOf(candidate.currentRef) === participantId);
  if (touch == null) throw new Error(`Missing touch of ${participantId}`);
  return { segment, touch };
}

function addPassTo(game: AdvancedTrackedGame, thrower: string, catcher: string) {
  const { segment, touch } = getTouchOf(game, thrower);
  const result = addMissedPass(
    game,
    {
      pointId: segment.point.id,
      possessionId: segment.possession.id,
      touchId: touch.touchId,
      participantId: catcher,
    },
    'missed-pass',
  );
  return result.game.points[0].possessions[0].actions.filter((action) => action.kind === 'throw');
}

const addPass = (thrower: string, catcher: string) =>
  addPassTo(makeDroppedPossession(), thrower, catcher).map(
    (action) => `${nameOf(action.thrower)} → ${nameOf(action.toPlayer)}: ${action.result}`,
  );

describe('adding a missed pass', () => {
  it('hands the next throw to the catcher', () => {
    expect(addPass('blair', 'eli')).toEqual([
      'alex → blair: complete',
      'blair → eli: complete',
      'eli → casey: complete',
      'casey → dana: drop',
    ]);
  });

  it('hands the drop to the catcher when it goes after the last player', () => {
    expect(addPass('dana', 'eli')).toEqual([
      'alex → blair: complete',
      'blair → casey: complete',
      'casey → dana: complete',
      'dana → eli: drop',
    ]);
  });

  it('leaves the huck label on the throw it was given to', () => {
    const game = createAdvancedGameScenario()
      .startPoint({ puller: UNTRACKED_PLAYER, receiver: participantRef('alex') })
      .pickup(participantRef('alex'))
      .goal(participantRef('blair'), { details: { type: 'huck' } })
      .build();

    const [huck, goal] = addPassTo(game, 'blair', 'casey');

    expect(huck).toMatchObject({ toPlayer: participantRef('blair'), details: { type: 'huck' } });
    expect(goal).toMatchObject({ toPlayer: participantRef('casey'), result: 'goal' });
    expect(goal).not.toHaveProperty('details');
  });

  it('offers a player who subbed in after the catch', () => {
    const game = createAdvancedGameScenario()
      .startPoint({ puller: UNTRACKED_PLAYER, receiver: participantRef('alex') })
      .pickup(participantRef('alex'))
      .complete(participantRef('blair'))
      .stoppage('injury')
      .injurySub({ sideId: ADVANCED_TEST_FOCUS_SIDE_ID, inIds: ['hana'], outIds: ['casey'] })
      .goal(participantRef('dana'))
      .build();
    const { segment, touch } = getTouchOf(game, 'blair');

    const catcherIds = getMissedPassCatchers(game, segment, touch).map(({ id }) => id);

    expect(catcherIds).toContain('hana');
    expect(catcherIds).not.toContain('casey');
  });

  it('leaves out the players who would throw to themselves', () => {
    const game = makeDroppedPossession();
    const { segment, touch } = getTouchOf(game, 'blair');

    const catcherIds = getMissedPassCatchers(game, segment, touch).map(({ id }) => id);

    expect(catcherIds).toContain('alex');
    expect(catcherIds).not.toContain('blair');
    expect(catcherIds).not.toContain('casey');
    expect(() => addPass('blair', 'casey')).toThrow('cannot have caught');
  });
});
