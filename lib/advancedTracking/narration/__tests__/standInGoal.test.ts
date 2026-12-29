import { produce } from 'immer';

import { getGameScore } from '@/lib/advancedTracking/trackingUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  ADVANCED_TEST_PARTICIPANTS,
  createAdvancedGameScenario,
  participantRef,
  UNKNOWN_PLAYER,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import type { NarratedEvent, NarrationStep } from '../narratedEvents';
import { replaceStandInGoal, type StandInGoal } from '../standInGoal';

const RECORDING_STARTED_AT = 1_800_000_000_000;
const TAPPED_AT = RECORDING_STARTED_AT + 20_000;
const STAND_IN: StandInGoal = {
  pointId: 'narrated-point',
  goalId: 'stand-in-goal',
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
    .goal(UNKNOWN_PLAYER, { id: STAND_IN.goalId, recordedAt: TAPPED_AT })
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
  const gameWithPlays = produce(game, (draft) => {
    ({ steps } = replaceStandInGoal(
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
  return { gameWithPlays, steps, possessions, goal: actions.at(-1), actions };
}

describe('replaceStandInGoal', () => {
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
    const { goal, steps } = read(arrangeNextPoint(), [ALEX_TO_BLAIR]);

    expect(goal).toMatchObject({
      result: 'goal',
      thrower: participantRef('alex'),
      toPlayer: participantRef('blair'),
      recordedAt: TAPPED_AT,
    });
    expect(steps.at(-1)).toMatchObject({ note: 'You tapped that we scored', saidAtSeconds: 4 });
  });

  it('still scores for us when the recording ends without the disc', () => {
    const { gameWithPlays, possessions, goal, steps } = read(arrangeNextPoint(), [
      ALEX_TO_BLAIR,
      BLAIR_THROWAWAY,
    ]);

    expect(possessions).toHaveLength(3);
    expect(goal).toMatchObject({ result: 'goal', toPlayer: UNKNOWN_PLAYER });
    expect(steps.slice(-3).map(({ label }) => label)).toEqual([
      'Opponent turnover',
      'Unknown picks up',
      'Goal',
    ]);
    expect(getGameScore(gameWithPlays)).toEqual({ focus: 1, opponent: 0 });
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
