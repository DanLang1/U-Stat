import { produce } from 'immer';

import { getCorrectableAdvancedTouchSegments } from '@/lib/advancedTracking/advancedTouchCorrectionUtils';
import { correctAdvancedTurnover } from '@/lib/advancedTracking/advancedTurnoverCorrectionUtils';
import { removeCatch } from '@/lib/advancedTracking/catchRemovalUtils';
import { addMissedPass } from '@/lib/advancedTracking/missedPassUtils';
import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  ADVANCED_TEST_PARTICIPANTS,
  createAdvancedGameScenario,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import { getHeardRows, getStepsInGame } from '../heardPossessions';
import { applyNarratedPoint, type NarratedEvent, type NarrationStep } from '../narratedEvents';

function heard(event: Partial<NarratedEvent> & Pick<NarratedEvent, 'result'>): NarratedEvent {
  return {
    side: 'us',
    thrower: null,
    receiver: null,
    defender: null,
    huck: false,
    confidence: 'high',
    note: null,
    atSeconds: 0,
    ...event,
  };
}

function narrate(events: NarratedEvent[]) {
  let nextId = 0;
  let steps: NarrationStep[] = [];
  const received = createAdvancedGameScenario().startPoint({ puller: UNTRACKED_PLAYER }).build();
  const game = produce(received, (draft) => {
    steps = applyNarratedPoint(
      draft,
      {
        events,
        heldPlay: null,
        activePlayers: ADVANCED_TEST_PARTICIPANTS,
        recordingStartedAt: 0,
      },
      {
        newId: () => `narrated-${(nextId += 1)}`,
        capTiming: { softCapAtMinutes: 75, hardCapAtMinutes: 90 },
      },
    ).steps;
  });
  return { game, steps };
}

const TURNOVER_THEN_GOAL = [
  heard({ result: 'pickup', thrower: 'Alex', atSeconds: 1 }),
  heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair', huck: true, atSeconds: 2 }),
  heard({
    result: 'throwaway',
    thrower: 'Blair',
    receiver: 'Dana',
    confidence: 'low',
    note: 'Could also be a drop',
    atSeconds: 4,
  }),
  heard({ side: 'opponent', result: 'block', defender: 'Casey', atSeconds: 6 }),
  heard({ result: 'pickup', thrower: 'Casey', atSeconds: 7 }),
  heard({
    result: 'goal',
    thrower: 'Casey',
    receiver: 'Dana',
    confidence: 'low',
    note: 'Could be Alex',
    atSeconds: 8,
  }),
];

const getTexts = (game: AdvancedTrackedGame, steps: NarrationStep[]) =>
  getHeardRows(game, steps).map((row) =>
    row.kind === 'rejected'
      ? row.step.label
      : [row.ending?.text, ...row.players.map(({ text }) => text)],
  );

describe('getHeardRows', () => {
  it('has one row per possession, with each name and result at the time it was said', () => {
    const { game, steps } = narrate(TURNOVER_THEN_GOAL);

    expect(getHeardRows(game, steps)).toMatchObject([
      {
        ending: {
          text: 'Throwaway',
          tone: 'danger',
          saidAtSeconds: 4,
          needsCheck: true,
        },
        players: [
          { text: 'Alex', saidAtSeconds: 1, needsCheck: false },
          { text: 'Blair (huck)', saidAtSeconds: 2, needsCheck: false },
        ],
        notes: ['Blair throwaway to Dana: Could also be a drop'],
      },
      { ending: { text: 'Casey block', tone: 'muted', saidAtSeconds: 6 }, players: [] },
      {
        ending: {
          text: 'Goal',
          tone: 'success',
          saidAtSeconds: 8,
          needsCheck: true,
        },
        players: [
          { text: 'Casey', saidAtSeconds: 7, needsCheck: false },
          { text: 'Dana', saidAtSeconds: 8, needsCheck: true },
        ],
        notes: ['Goal: Casey → Dana: Could be Alex'],
      },
    ]);
  });

  it.each<[string, NarratedEvent]>([
    ['50/50', heard({ result: 'fifty-fifty', thrower: 'Alex', receiver: 'Blair' })],
    ['Opponent block (huck)', heard({ result: 'block', thrower: 'Alex', huck: true })],
    ['Stall', heard({ result: 'stall', thrower: 'Alex' })],
    ['Opponent Callahan', heard({ result: 'callahan', thrower: 'Alex' })],
  ])('calls our lost possession "%s"', (label, turnover) => {
    const { game, steps } = narrate([heard({ result: 'pickup', thrower: 'Alex' }), turnover]);

    expect(getHeardRows(game, steps)).toMatchObject([{ ending: { text: label, tone: 'danger' } }]);
  });

  it.each<[string, NarratedEvent]>([
    ['Blair pressure', heard({ side: 'opponent', result: 'pressure', defender: 'Blair' })],
    ['Blair stall', heard({ side: 'opponent', result: 'stall', defender: 'Blair' })],
    ['Opponent stalled', heard({ side: 'opponent', result: 'stall' })],
    ['Callahan: Blair', heard({ side: 'opponent', result: 'callahan', defender: 'Blair' })],
    ['Opponent goal', heard({ side: 'opponent', result: 'goal' })],
  ])('calls the end of an opponent possession "%s"', (label, ending) => {
    const { game, steps } = narrate([heard({ result: 'throwaway', thrower: 'Alex' }), ending]);

    expect(getTexts(game, steps).at(-1)).toEqual([label]);
  });

  it('leaves an unfinished possession without a result', () => {
    const { game, steps } = narrate([
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'throwaway' }),
      heard({ result: 'pickup', thrower: 'Casey' }),
    ]);

    expect(getTexts(game, steps).slice(1)).toEqual([['Opponent turnover'], [undefined, 'Casey']]);
  });

  it('plays the catch from the name and the drop from the result when both were said', () => {
    const { game, steps } = narrate([
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair', atSeconds: 2 }),
      heard({ result: 'drop', receiver: 'Blair', atSeconds: 5 }),
    ]);

    expect(getHeardRows(game, steps)).toMatchObject([
      {
        ending: { text: 'Drop', saidAtSeconds: 5 },
        players: [{ text: 'Alex' }, { text: 'Blair', saidAtSeconds: 2 }],
      },
    ]);
  });

  it('shows only the part of a possession that the recording said', () => {
    const { game, steps } = narrate([
      heard({ result: 'pickup', thrower: 'Alex', atSeconds: 1 }),
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair', atSeconds: 2 }),
      heard({ result: 'complete', thrower: 'Blair', receiver: 'Casey', atSeconds: 3 }),
      heard({ result: 'goal', thrower: 'Casey', receiver: 'Dana', atSeconds: 4 }),
    ]);

    expect(getTexts(game, steps.slice(0, 2))).toEqual([[undefined, 'Alex', 'Blair']]);
    const [rest] = getHeardRows(game, steps.slice(2));
    expect(rest).toMatchObject({
      ending: { text: 'Goal' },
      players: [
        { text: 'Blair', saidAtSeconds: 3 },
        { text: 'Casey', saidAtSeconds: 3 },
        { text: 'Dana', saidAtSeconds: 4 },
      ],
    });
  });

  it('keeps a rejected play after the possession it was said in', () => {
    const { game, steps } = narrate([
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'block', defender: 'Blair' }),
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'throwaway' }),
    ]);

    expect(getTexts(game, steps)).toEqual([
      ['Throwaway', 'Alex'],
      'Blair block',
      ['Opponent turnover'],
    ]);
  });
});

describe('a game changed after it was narrated', () => {
  it('follows a pass the user added after the scorer', () => {
    const { game, steps } = narrate(TURNOVER_THEN_GOAL);
    const { point, possession, touches } = getCorrectableAdvancedTouchSegments(game).at(-1)!;

    const fixed = addMissedPass(
      game,
      {
        pointId: point.id,
        possessionId: possession.id,
        touchId: touches.at(-1)!.touchId,
        participantId: 'blair',
      },
      'missed-pass',
    ).game;

    expect(getHeardRows(fixed, steps).at(-1)).toMatchObject({
      ending: { text: 'Goal' },
      players: [
        { text: 'Casey', saidAtSeconds: 7 },
        { text: 'Dana', saidAtSeconds: null },
        { text: 'Blair', saidAtSeconds: 8 },
      ],
    });
  });

  it('keeps the thrower when a pass is added where two recordings meet', () => {
    const { game, steps } = narrate([
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair', atSeconds: 1 }),
      heard({ result: 'complete', thrower: 'Blair', receiver: 'Casey', atSeconds: 3 }),
    ]);
    const { point, possession, touches } = getCorrectableAdvancedTouchSegments(game).at(-1)!;

    const fixed = addMissedPass(
      game,
      {
        pointId: point.id,
        possessionId: possession.id,
        touchId: touches[1].touchId,
        participantId: 'dana',
      },
      'missed-pass',
    ).game;

    expect(getTexts(fixed, steps.slice(-1))).toEqual([[undefined, 'Blair', 'Dana', 'Casey']]);
  });

  it('follows a corrected turnover and a removed catch', () => {
    const { game, steps } = narrate([
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair' }),
      heard({ result: 'complete', thrower: 'Blair', receiver: 'Casey' }),
      heard({ result: 'throwaway', thrower: 'Casey', atSeconds: 6 }),
    ]);
    const { point, possession, touches } = getCorrectableAdvancedTouchSegments(game).at(-1)!;
    const locator = { pointId: point.id, possessionId: possession.id };

    const corrected = correctAdvancedTurnover(game, {
      ...locator,
      actionId: possession.actions.at(-1)!.id,
      result: 'drop',
      receiverParticipantId: 'dana',
    });
    const fixed = removeCatch(corrected, {
      ...locator,
      touchId: touches[1].touchId,
      participantId: 'blair',
    }).game;

    expect(getTexts(fixed, steps)).toEqual([['Drop', 'Alex', 'Casey', 'Dana']]);
    expect(getHeardRows(fixed, steps)).toMatchObject([{ ending: { saidAtSeconds: 6 } }]);
  });

  it('leaves out plays that were undone', () => {
    const { game, steps } = narrate(TURNOVER_THEN_GOAL);
    const undone = produce(game, (draft) => {
      draft.points[0].possessions[2].actions.pop();
    });

    const remaining = getStepsInGame(undone, steps);

    expect(remaining).toHaveLength(steps.length - 1);
    expect(getTexts(undone, remaining).at(-1)).toEqual([undefined, 'Casey']);
  });
});
