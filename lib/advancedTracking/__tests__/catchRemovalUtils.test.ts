import {
  ADVANCED_TEST_FOCUS_SIDE_ID,
  type AdvancedGameScenarioBuilder,
  createAdvancedGameScenario,
  participantRef,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import {
  type AdvancedTouchOccurrence,
  getCorrectableAdvancedTouchSegments,
} from '../advancedTouchCorrectionUtils';
import { canRemoveCatch, removeCatch } from '../catchRemovalUtils';
import { addMissedPass } from '../missedPassUtils';
import type { AdvancedTrackedGame, PlayerRef } from '../types';

const nameOf = (ref: PlayerRef | undefined) =>
  ref?.refType === 'participant' ? ref.participantId : '-';

const alexPicksUp = () =>
  createAdvancedGameScenario()
    .startPoint({ puller: UNTRACKED_PLAYER, receiver: participantRef('alex') })
    .pickup(participantRef('alex'));

const makeGame = (play: (scenario: AdvancedGameScenarioBuilder) => AdvancedGameScenarioBuilder) =>
  play(alexPicksUp()).buildUnsafe();

const getSegment = (game: AdvancedTrackedGame) => getCorrectableAdvancedTouchSegments(game)[0];

const toInput = (
  game: AdvancedTrackedGame,
  { touchId, currentParticipantId }: AdvancedTouchOccurrence,
) => ({
  pointId: game.points[0].id,
  possessionId: game.points[0].possessions[0].id,
  touchId,
  participantId: currentParticipantId,
});

function getLastTouchOf(game: AdvancedTrackedGame, name: string) {
  const touch = getSegment(game).touches.findLast(({ currentRef }) => nameOf(currentRef) === name);
  if (touch == null) throw new Error(`Missing touch of ${name}`);
  return touch;
}

const describePlays = (game: AdvancedTrackedGame) =>
  game.points[0].possessions[0].actions.flatMap((action) => {
    if (action.kind === 'disc_pickup') return [`${nameOf(action.player)} picks up`];
    if (action.kind !== 'throw') return [];
    return [`${nameOf(action.thrower)} → ${nameOf(action.toPlayer)}: ${action.result}`];
  });

const removeLastTouchOf = (game: AdvancedTrackedGame, name: string) =>
  describePlays(removeCatch(game, toInput(game, getLastTouchOf(game, name))).game);

const makeGoal = () =>
  makeGame((scenario) =>
    scenario
      .complete(participantRef('blair'))
      .complete(participantRef('casey'))
      .goal(participantRef('dana')),
  );

describe('removing a catch', () => {
  it('joins the throws on either side of it', () => {
    expect(removeLastTouchOf(makeGoal(), 'blair')).toEqual([
      'alex picks up',
      'alex → casey: complete',
      'casey → dana: goal',
    ]);
  });

  it('moves the result back when the last player is removed', () => {
    expect(removeLastTouchOf(makeGoal(), 'dana')).toEqual([
      'alex picks up',
      'alex → blair: complete',
      'blair → casey: goal',
    ]);
  });

  it('gives the disc back when the last player of an open possession is removed', () => {
    const game = makeGame((scenario) =>
      scenario.complete(participantRef('blair')).complete(participantRef('casey')),
    );

    expect(removeLastTouchOf(game, 'casey')).toEqual(['alex picks up', 'alex → blair: complete']);
  });

  it('has the next player pick up when the first is removed', () => {
    expect(removeLastTouchOf(makeGoal(), 'alex')).toEqual([
      'blair picks up',
      'blair → casey: complete',
      'casey → dana: goal',
    ]);
  });

  it('hands a throwaway to the player before', () => {
    const game = makeGame((scenario) =>
      scenario.complete(participantRef('blair')).turnover('throwaway'),
    );

    expect(removeLastTouchOf(game, 'blair')).toEqual(['alex picks up', 'alex → -: throwaway']);
  });

  it('does not call the throw before a removed huck goal a huck', () => {
    const game = makeGame((scenario) =>
      scenario
        .complete(participantRef('blair'))
        .goal(participantRef('casey'), { details: { type: 'huck' } }),
    );

    const { actions } = removeCatch(game, toInput(game, getLastTouchOf(game, 'casey'))).game
      .points[0].possessions[0];

    expect(actions.at(-1)).toMatchObject({ result: 'goal', toPlayer: participantRef('blair') });
    expect(actions.at(-1)).not.toHaveProperty('details');
  });

  it('removes one player when a failed save is tried again', () => {
    const game = makeGoal();
    const input = toInput(game, getLastTouchOf(game, 'dana'));
    const { game: changedGame } = removeCatch(game, input);

    expect(() => removeCatch(changedGame, input)).toThrow('belongs to another player');
  });

  it('takes back a missed pass wherever it was added, huck label included', () => {
    const game = makeGame((scenario) =>
      scenario
        .complete(participantRef('blair'))
        .goal(participantRef('casey'), { details: { type: 'huck' } }),
    );
    const { actions } = game.points[0].possessions[0];

    for (const touch of getSegment(game).touches) {
      const added = addMissedPass(
        game,
        { ...toInput(game, touch), participantId: 'eli' },
        'missed-pass',
      ).game;
      const removed = removeCatch(added, toInput(added, getLastTouchOf(added, 'eli'))).game;
      expect(removed.points[0].possessions[0].actions).toEqual(actions);
    }
  });

  it.each([
    {
      name: 'the scorer of a goal with no pass before it',
      play: (scenario: AdvancedGameScenarioBuilder) => scenario.goal(participantRef('blair')),
      removed: 'blair',
    },
    {
      name: 'the only player who had the disc',
      play: (scenario: AdvancedGameScenarioBuilder) => scenario.turnover('throwaway'),
      removed: 'alex',
    },
    {
      name: 'the middle of a give-and-go',
      play: (scenario: AdvancedGameScenarioBuilder) =>
        scenario.complete(participantRef('blair')).goal(participantRef('alex')),
      removed: 'blair',
    },
    {
      name: 'a catch before the thrower to it was subbed out',
      play: (scenario: AdvancedGameScenarioBuilder) =>
        scenario
          .complete(participantRef('blair'))
          .stoppage('injury')
          .injurySub({ sideId: ADVANCED_TEST_FOCUS_SIDE_ID, inIds: ['hana'], outIds: ['alex'] })
          .goal(participantRef('casey')),
      removed: 'blair',
    },
  ])('is not possible for $name', ({ play, removed }) => {
    const game = makeGame(play);
    const touch = getLastTouchOf(game, removed);

    expect(canRemoveCatch(getSegment(game), touch)).toBe(false);
    expect(() => removeCatch(game, toInput(game, touch))).toThrow('cannot be removed');
  });
});
