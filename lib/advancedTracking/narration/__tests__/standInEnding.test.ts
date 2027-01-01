import { produce } from 'immer';

import { getGameScore } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame, PointPossession } from '@/lib/advancedTracking/types';
import {
  ADVANCED_TEST_PARTICIPANTS,
  createAdvancedGameScenario,
  participantRef,
  UNKNOWN_PLAYER,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import type { NarratedEvent, NarrationStep, TapDisagreement } from '../narratedEvents';
import { replaceStandIn, type StandInEnding } from '../standInEnding';

const RECORDING_STARTED_AT = 1_800_000_000_000;
const TAPPED_AT = RECORDING_STARTED_AT + 20_000;
const STAND_IN: StandInEnding = {
  pointId: 'narrated-point',
  throwId: 'stand-in-throw',
  pickupId: 'stand-in-pickup',
};

function heard(event: Partial<NarratedEvent>): NarratedEvent {
  return {
    side: 'us',
    result: 'complete',
    thrower: null,
    receiver: null,
    defender: null,
    huck: false,
    confidence: 'high',
    note: null,
    atSeconds: 1,
    ...event,
  };
}

const ALEX_TO_BLAIR = heard({ thrower: 'Alex', receiver: 'Blair', atSeconds: 4 });
const BLAIR_THROWAWAY = heard({ result: 'throwaway', thrower: 'Blair', atSeconds: 8 });

/** We received, the user tapped that we scored, and the next point is on with its clock paused. */
function arrangeNextPoint() {
  return createAdvancedGameScenario({
    gameClockPauses: [{ id: 'pause', reason: 'weather', pausedAt: TAPPED_AT + 60_000 }],
  })
    .startPoint({ id: STAND_IN.pointId, puller: UNTRACKED_PLAYER })
    .pickup(UNKNOWN_PLAYER, { id: STAND_IN.pickupId! })
    .goal(UNKNOWN_PLAYER, { id: STAND_IN.throwId, recordedAt: TAPPED_AT })
    .transitionAfterPoint({
      transitionType: 'timeout',
      sideId: 'focus',
      startedAt: TAPPED_AT + 1000,
    })
    .startPoint({ puller: participantRef('alex') })
    .build();
}

function read(game: AdvancedTrackedGame, events: NarratedEvent[]) {
  let nextId = 0;
  let steps: NarrationStep[] = [];
  let disagreement: TapDisagreement | null = null;
  const gameWithPlays = produce(game, (draft) => {
    ({ steps, disagreement } = replaceStandIn(
      draft,
      STAND_IN,
      {
        events,
        activePlayers: ADVANCED_TEST_PARTICIPANTS,
        recordingStartedAt: RECORDING_STARTED_AT,
      },
      {
        newId: () => `narrated-${(nextId += 1)}`,
        capTiming: { softCapAtMinutes: 75, hardCapAtMinutes: 90 },
      },
    ));
  });
  const [{ possessions }] = gameWithPlays.points;
  const actions = possessions.flatMap((possession) => possession.actions);
  return { gameWithPlays, steps, disagreement, possessions, goal: actions.at(-1), actions };
}

describe('a goal the user tapped', () => {
  it('puts the plays in their own point and leaves the rest of the game alone', () => {
    const game = arrangeNextPoint();

    const { gameWithPlays, actions } = read(game, [
      ALEX_TO_BLAIR,
      heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey', atSeconds: 9 }),
    ]);

    expect(actions.map(({ kind }) => kind)).toEqual(['pull', 'disc_pickup', 'throw', 'throw']);
    expect(actions.at(-1)).toMatchObject({
      result: 'goal',
      thrower: participantRef('blair'),
      toPlayer: participantRef('casey'),
      recordedAt: RECORDING_STARTED_AT + 9000,
    });
    const [point, nextPoint] = game.points;
    const withoutPoints = { ...gameWithPlays, points: [] };
    expect(withoutPoints).toEqual({ ...game, points: [] });
    expect(gameWithPlays.points[0].transitionsAfter).toEqual(point.transitionsAfter);
    expect(gameWithPlays.points[1]).toEqual(nextPoint);
  });

  it('takes the last catch for the goal when nobody said it scored', () => {
    const { goal, steps, disagreement } = read(arrangeNextPoint(), [ALEX_TO_BLAIR]);

    expect(goal).toMatchObject({
      result: 'goal',
      thrower: participantRef('alex'),
      toPlayer: participantRef('blair'),
      recordedAt: TAPPED_AT,
    });
    expect(steps.at(-1)).toMatchObject({ note: 'You tapped that we scored', saidAtSeconds: 4 });
    expect(disagreement).toBeNull();
  });

  it('still scores for us when the recording ends without the disc', () => {
    const { gameWithPlays, possessions, goal, steps, disagreement } = read(arrangeNextPoint(), [
      ALEX_TO_BLAIR,
      BLAIR_THROWAWAY,
    ]);

    expect(possessions).toHaveLength(3);
    expect(goal).toMatchObject({ result: 'goal', toPlayer: UNKNOWN_PLAYER });
    expect(steps.slice(-3).map(({ label, note }) => [label, note])).toEqual([
      ['Opponent turnover', null],
      ['Unknown picks up', null],
      ['Goal', 'You said "Blair throwaway", then tapped "We scored". Who scored?'],
    ]);
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 1, opponent: 0 });
    expect(disagreement).toMatchObject({ tapped: 'goal', heardLabel: 'Blair throwaway' });
  });

  it('asks for a check instead of giving the opponent the point', () => {
    const { gameWithPlays, steps } = read(arrangeNextPoint(), [
      BLAIR_THROWAWAY,
      heard({ side: 'opponent', result: 'goal', atSeconds: 12 }),
    ]);

    expect(steps).toContainEqual(
      expect.objectContaining({ kind: 'rejected', label: 'Opponent goal' }),
    );
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 1, opponent: 0 });
  });
});

describe('a turnover the user tapped', () => {
  const arrangeTurnover = () =>
    createAdvancedGameScenario()
      .startPoint({ id: STAND_IN.pointId, puller: UNTRACKED_PLAYER })
      .pickup(UNKNOWN_PLAYER, { id: STAND_IN.pickupId! })
      .turnover('throwaway', { id: STAND_IN.throwId, recordedAt: TAPPED_AT });
  const arrangeOpponentTurnover = () =>
    arrangeTurnover()
      .startPossession('opponent')
      .pickup(UNTRACKED_PLAYER)
      .turnover('throwaway')
      .build();
  const getResults = (possessions: PointPossession[]) =>
    possessions.map(({ actions }) =>
      actions.flatMap((action) => (action.kind === 'throw' ? [action.result] : [])),
    );

  it('disagrees with a recording that says we scored', () => {
    const { gameWithPlays, possessions, disagreement } = read(arrangeTurnover().build(), [
      ALEX_TO_BLAIR,
      heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey', atSeconds: 9 }),
    ]);

    expect(getResults(possessions)).toEqual([['complete', 'throwaway']]);
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 0, opponent: 0 });
    expect(disagreement).toMatchObject({
      tapped: 'turnover',
      heardLabel: 'Goal: Blair → Casey',
      addedActionIds: [possessions[0].actions.at(-1)?.id],
    });
  });

  it('is put ahead of what the opponent did next when nobody said we lost the disc', () => {
    const { gameWithPlays, possessions, disagreement } = read(arrangeTurnover().build(), [
      ALEX_TO_BLAIR,
      heard({ side: 'opponent', result: 'goal', atSeconds: 12 }),
    ]);

    expect(getResults(possessions)).toEqual([['complete', 'throwaway'], ['goal']]);
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 0, opponent: 1 });
    expect(disagreement).toBeNull();
  });

  it('is not added again once the recording has the disc back with us', () => {
    const { possessions } = read(arrangeTurnover().build(), [
      BLAIR_THROWAWAY,
      heard({ side: 'opponent', result: 'throwaway', atSeconds: 12 }),
    ]);

    expect(getResults(possessions)).toEqual([['throwaway'], ['throwaway']]);
  });

  it('agrees with a Callahan against us', () => {
    const { gameWithPlays, disagreement } = read(arrangeTurnover().build(), [
      heard({ result: 'callahan', thrower: 'Alex' }),
    ]);

    expect(getGameScore(gameWithPlays)).toEqual({ focus: 0, opponent: 1 });
    expect(disagreement).toBeNull();
  });

  it('puts the plays ahead of what the user tapped since, which counts once', () => {
    const { possessions, steps } = read(arrangeOpponentTurnover(), [
      ALEX_TO_BLAIR,
      BLAIR_THROWAWAY,
      heard({ side: 'opponent', result: 'throwaway', atSeconds: 12 }),
    ]);

    expect(getResults(possessions)).toEqual([['complete', 'throwaway'], ['throwaway']]);
    expect(steps.map(({ label }) => label)).toEqual([
      'Alex picks up',
      'Alex → Blair',
      'Blair throwaway',
    ]);
  });

  it('is kept, for the user to check, when the recording never lost the disc', () => {
    const { possessions, steps } = read(arrangeOpponentTurnover(), [ALEX_TO_BLAIR]);

    expect(getResults(possessions)).toEqual([['complete', 'throwaway'], ['throwaway']]);
    expect(steps.at(-1)).toMatchObject({
      label: 'Blair throwaway',
      note: 'You tapped that we lost the disc',
    });
  });

  it('is kept when the recording says we scored', () => {
    const game = arrangeTurnover()
      .startPossession('opponent')
      .pickup(UNTRACKED_PLAYER)
      .goal()
      .build();

    const { gameWithPlays, steps } = read(game, [
      heard({ result: 'goal', thrower: 'Alex', receiver: 'Blair' }),
    ]);

    expect(getGameScore(gameWithPlays)).toEqual({ focus: 0, opponent: 1 });
    expect(steps).toContainEqual(
      expect.objectContaining({ kind: 'rejected', label: 'Goal: Alex → Blair' }),
    );
  });

  it('asks for a check when the user tapped another play than was heard', () => {
    const { possessions, steps } = read(arrangeOpponentTurnover(), [
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'block', defender: 'Casey', atSeconds: 12 }),
    ]);

    expect(getResults(possessions)).toEqual([['throwaway'], ['throwaway']]);
    expect(steps.at(-1)).toMatchObject({
      kind: 'rejected',
      label: 'Casey block',
      note: 'You tapped "Opponent turnover"',
    });
  });

  it('keeps the score of a game that was ended before the recording was read', () => {
    const game: AdvancedTrackedGame = { ...arrangeTurnover().build(), status: 'terminated' };

    const { gameWithPlays, possessions, steps } = read(game, [
      ALEX_TO_BLAIR,
      BLAIR_THROWAWAY,
      heard({ side: 'opponent', result: 'goal', atSeconds: 12 }),
    ]);

    expect(getResults(possessions)).toEqual([['complete', 'throwaway']]);
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 0, opponent: 0 });
    expect(steps.at(-1)).toMatchObject({
      kind: 'rejected',
      label: 'Opponent goal',
      note: 'Not added, since the game had moved on',
    });
  });

  it('leaves a timeout called since then after the plays', () => {
    const game = arrangeTurnover().stoppage('timeout', { sideId: 'opponent' }).build();

    const { actions } = read(game, [ALEX_TO_BLAIR, BLAIR_THROWAWAY]);

    expect(actions.map(({ kind }) => kind)).toEqual([
      'pull',
      'disc_pickup',
      'throw',
      'throw',
      'stoppage',
    ]);
  });

  it('leaves out an opponent play heard before a timeout, for the user to check', () => {
    const game = arrangeTurnover().stoppage('timeout', { sideId: 'opponent' }).build();

    const { possessions, steps } = read(game, [
      ALEX_TO_BLAIR,
      BLAIR_THROWAWAY,
      heard({ side: 'opponent', result: 'throwaway', atSeconds: 12 }),
    ]);

    expect(getResults(possessions)).toEqual([['complete', 'throwaway']]);
    expect(steps.at(-1)).toMatchObject({
      kind: 'rejected',
      label: 'Opponent turnover',
      note: 'Not added, since the game had moved on',
    });
  });
});

describe('a possession the user tapped that we kept', () => {
  const arrangeKeptDisc = (nextHolder = UNKNOWN_PLAYER) =>
    createAdvancedGameScenario()
      .startPoint({ id: STAND_IN.pointId, puller: UNTRACKED_PLAYER })
      .pickup(UNKNOWN_PLAYER, { id: STAND_IN.pickupId! })
      .complete(nextHolder, { id: STAND_IN.throwId, recordedAt: TAPPED_AT });
  const CASEY = participantRef('casey');

  it('has its plays followed by a timeout and a goal, thrown by whoever had the disc', () => {
    const game = arrangeKeptDisc().stoppage('timeout').goal(UNKNOWN_PLAYER).build();

    const { possessions, actions, goal, steps } = read(game, [ALEX_TO_BLAIR]);

    expect(possessions).toHaveLength(1);
    expect(actions.map(({ kind }) => kind)).toEqual([
      'pull',
      'disc_pickup',
      'throw',
      'stoppage',
      'throw',
    ]);
    expect(goal).toMatchObject({ result: 'goal', thrower: participantRef('blair') });
    expect(steps.map(({ label }) => label)).toEqual(['Alex picks up', 'Alex → Blair']);
  });

  it('goes on in a new possession when the recording ends without the disc', () => {
    const game = arrangeKeptDisc().goal(UNKNOWN_PLAYER).build();

    const { gameWithPlays, possessions, steps } = read(game, [ALEX_TO_BLAIR, BLAIR_THROWAWAY]);

    expect(possessions.map(({ sideId }) => sideId)).toEqual(['focus', 'opponent', 'focus']);
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 1, opponent: 0 });
    expect(steps).toContainEqual(
      expect.objectContaining({
        label: 'Opponent turnover',
        note: 'You tapped that we still had the disc',
      }),
    );
  });

  it('leaves out a goal that was heard, for the user to check', () => {
    const { gameWithPlays, steps } = read(arrangeKeptDisc().build(), [
      ALEX_TO_BLAIR,
      heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey', atSeconds: 9 }),
    ]);

    expect(getGameScore(gameWithPlays)).toEqual({ focus: 0, opponent: 0 });
    expect(steps.at(-1)).toMatchObject({
      kind: 'rejected',
      label: 'Goal: Blair → Casey',
      note: 'You tapped that we still had the disc',
    });
  });

  it('adds the pass to whoever a later recording, read first, had with the disc', () => {
    const game = arrangeKeptDisc(CASEY).goal(participantRef('alex')).build();

    const { steps, goal } = read(game, [ALEX_TO_BLAIR]);

    expect(steps.at(-1)).toMatchObject({ kind: 'added', label: 'Blair → Casey' });
    expect(goal).toMatchObject({ thrower: CASEY, toPlayer: participantRef('alex') });
  });

  it('takes a catcher nobody heard for whoever had the disc next', () => {
    const game = arrangeKeptDisc(CASEY).goal(participantRef('alex')).build();

    const { actions, steps } = read(game, [heard({ thrower: 'Alex' })]);

    expect(actions.at(-2)).toMatchObject({ thrower: participantRef('alex'), toPlayer: CASEY });
    expect(steps).toHaveLength(2);
  });
});
