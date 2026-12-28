import { readFileSync } from 'node:fs';

import { produce } from 'immer';

import type { AdvancedTrackedGame } from '@/lib/advancedTracking/types';
import {
  ADVANCED_TEST_FOCUS_SIDE_ID,
  ADVANCED_TEST_PARTICIPANTS,
  createAdvancedGameScenario,
  participantRef,
  UNTRACKED_PLAYER,
} from '@/test/fixtures/advancedGameBuilder';

import {
  applyNarratedPoint,
  type HeldPlay,
  NARRATED_RESULTS,
  type NarratedEvent,
  type NarrationStep,
} from '../narratedEvents';

const RECORDING_STARTED_AT = 1_800_000_000_000;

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

function narrate(
  game: AdvancedTrackedGame,
  events: NarratedEvent[],
  heldPlay: HeldPlay | null = null,
) {
  let nextId = 0;
  let steps: NarrationStep[] = [];
  const narratedGame = produce(game, (draft) => {
    steps = applyNarratedPoint(
      draft,
      {
        events,
        heldPlay,
        activePlayers: ADVANCED_TEST_PARTICIPANTS,
        recordingStartedAt: RECORDING_STARTED_AT,
      },
      {
        newId: () => `narrated-${(nextId += 1)}`,
        capTiming: { softCapAtMinutes: 75, hardCapAtMinutes: 90 },
      },
    ).steps;
  });
  const point = narratedGame.points.at(-1);
  if (point == null) throw new Error('The scenario has no point.');
  return { steps, possessions: point.possessions };
}

function arrangeReceivedPull() {
  return createAdvancedGameScenario().startPoint({ puller: UNTRACKED_PLAYER }).build();
}

describe('applyNarratedPoint', () => {
  it('writes each event at the time it was said and marks a narrated huck', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex', atSeconds: 2 }),
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair', atSeconds: 5.5 }),
      heard({ result: 'goal', thrower: 'Blair', receiver: 'Casey', huck: true, atSeconds: 9 }),
    ]);

    expect(steps.map((step) => [step.kind, step.label])).toEqual([
      ['recorded', 'Alex picks up'],
      ['recorded', 'Alex → Blair'],
      ['recorded', 'Goal: Blair → Casey (huck)'],
    ]);
    const [, pickup, pass, goal] = possessions[0].actions;
    expect(pickup).toMatchObject({ kind: 'disc_pickup', recordedAt: RECORDING_STARTED_AT + 2000 });
    expect(pass).toMatchObject({ result: 'complete', recordedAt: RECORDING_STARTED_AT + 5500 });
    expect(goal).toMatchObject({
      result: 'goal',
      thrower: participantRef('blair'),
      toPlayer: participantRef('casey'),
      details: { type: 'huck' },
      recordedAt: RECORDING_STARTED_AT + 9000,
    });
  });

  it('adds the pickup and the pass that narration skipped', () => {
    const { steps } = narrate(arrangeReceivedPull(), [
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair' }),
      heard({ result: 'complete', thrower: 'Casey', receiver: 'Dana' }),
    ]);

    expect(steps.map((step) => [step.kind, step.label])).toEqual([
      ['added', 'Alex picks up'],
      ['recorded', 'Alex → Blair'],
      ['added', 'Blair → Casey'],
      ['recorded', 'Casey → Dana'],
    ]);
  });

  it('adds an opponent turnover when our player picks up a disc the opponent had', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ result: 'pickup', thrower: 'Blair' }),
    ]);

    expect(steps.map((step) => [step.kind, step.label])).toEqual([
      ['recorded', 'Alex picks up'],
      ['recorded', 'Alex throwaway'],
      ['added', 'Opponent turnover'],
      ['recorded', 'Blair picks up'],
    ]);
    expect(possessions.map((possession) => possession.sideId)).toEqual([
      ADVANCED_TEST_FOCUS_SIDE_ID,
      'opponent',
      ADVANCED_TEST_FOCUS_SIDE_ID,
    ]);
  });

  it('credits our player whose pressure forced the opponent turnover', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'pressure', defender: 'Blair' }),
      heard({ result: 'pickup', thrower: 'Casey' }),
    ]);

    expect(steps.map((step) => [step.kind, step.label])).toEqual([
      ['recorded', 'Alex picks up'],
      ['recorded', 'Alex throwaway'],
      ['recorded', 'Blair pressure'],
      ['recorded', 'Casey picks up'],
    ]);
    expect(possessions[1].actions.at(-1)).toMatchObject({
      result: 'pressure',
      defender: participantRef('blair'),
    });
  });

  it('saves a throw the opponent pressured as our throwaway', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'pressure', thrower: 'Alex', receiver: 'Blair' }),
    ]);

    expect(steps.at(-1)).toMatchObject({
      kind: 'recorded',
      label: 'Alex throwaway to Blair',
    });
    expect(possessions[0].actions.at(-1)).toMatchObject({
      result: 'throwaway',
      thrower: participantRef('alex'),
    });
  });

  it('credits a stall to our marker, or to our thrower when we are stalled', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'stall', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'stall', defender: 'Blair' }),
      heard({ result: 'pickup', thrower: 'Casey' }),
      heard({ result: 'stall' }),
      heard({ side: 'opponent', result: 'stall' }),
    ]);

    expect(steps.map((step) => [step.kind, step.label])).toEqual([
      ['recorded', 'Alex picks up'],
      ['recorded', 'Alex stalled'],
      ['recorded', 'Blair stall'],
      ['recorded', 'Casey picks up'],
      ['recorded', 'Casey stalled'],
      ['recorded', 'Opponent stalled'],
    ]);
    const stalls = possessions.slice(0, 4).map((possession) => possession.actions.at(-1));
    expect(stalls).toMatchObject([
      { result: 'stall', thrower: participantRef('alex') },
      { result: 'stall', thrower: UNTRACKED_PLAYER, defender: participantRef('blair') },
      { result: 'stall', thrower: participantRef('casey') },
      { result: 'stall', thrower: UNTRACKED_PLAYER },
    ]);
  });

  it('rejects a stall on our player while the opponent has the disc', () => {
    const { steps } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ result: 'stall', thrower: 'Blair' }),
    ]);

    expect(steps.at(-1)).toMatchObject({ kind: 'rejected', label: 'Blair stalled' });
  });

  it('splits a 50/50 between the thrower and the receiver', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'fifty-fifty', thrower: 'Alex', receiver: 'Blair', huck: true }),
    ]);

    expect(steps.at(-1)).toMatchObject({ kind: 'recorded', label: '50/50: Alex → Blair (huck)' });
    expect(possessions[0].actions.at(-1)).toMatchObject({
      result: 'drop',
      thrower: participantRef('alex'),
      toPlayer: participantRef('blair'),
      splitAttribution: true,
      details: { type: 'huck' },
    });
  });

  it('does not guess the thrower of an incomplete pass to the player holding the disc', () => {
    const incompleteToHolder = (result: NarratedEvent['result']) =>
      narrate(arrangeReceivedPull(), [
        heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair' }),
        heard({ result, receiver: 'Blair' }),
      ]);

    const drop = incompleteToHolder('drop');
    expect(drop.steps.at(-1)).toMatchObject({ kind: 'recorded' });
    expect(drop.possessions[0].actions.at(-1)).toMatchObject({
      result: 'drop',
      thrower: participantRef('alex'),
      toPlayer: participantRef('blair'),
    });

    const fiftyFifty = incompleteToHolder('fifty-fifty');
    expect(fiftyFifty.steps.at(-1)).toMatchObject({
      kind: 'rejected',
      note: 'Not clear who threw it',
    });
    expect(fiftyFifty.possessions[0].actions.at(-1)).toMatchObject({
      result: 'complete',
      toPlayer: participantRef('blair'),
    });
  });

  it('keeps a huck that was only narrated with the drop of a pass already written as caught', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Blair' }),
      heard({ result: 'drop', receiver: 'Blair', huck: true }),
    ]);

    expect(steps.at(-1)).toMatchObject({ kind: 'recorded', label: 'Blair drops it (huck)' });
    expect(possessions[0].actions.at(-1)).toMatchObject({
      result: 'drop',
      thrower: participantRef('alex'),
      details: { type: 'huck' },
    });
  });

  it('says who has the disc when someone else picks it up, and ignores the holder doing so', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'pickup', thrower: 'Blair' }),
    ]);

    expect(steps.map((step) => [step.kind, step.label, step.note])).toEqual([
      ['recorded', 'Alex picks up', null],
      ['rejected', 'Blair picks up', 'Alex already has the disc'],
    ]);
    expect(possessions[0].actions).toHaveLength(2);
  });

  it('ends the point on a Callahan by either team', () => {
    const ours = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'callahan', defender: 'Blair' }),
      heard({ result: 'pickup', thrower: 'Casey' }),
    ]);
    const theirs = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'callahan', thrower: 'Alex' }),
      heard({ result: 'pickup', thrower: 'Casey' }),
    ]);

    expect(ours.steps.slice(-2)).toMatchObject([
      { kind: 'recorded', label: 'Callahan: Blair' },
      { kind: 'rejected', label: 'Casey picks up' },
    ]);
    expect(ours.possessions.at(-1)?.actions.at(-1)).toMatchObject({
      result: 'callahan',
      toPlayer: participantRef('blair'),
    });
    expect(theirs.steps.slice(-2)).toMatchObject([
      { kind: 'recorded', label: 'Alex throws an opponent Callahan' },
      { kind: 'rejected', label: 'Casey picks up' },
    ]);
    expect(theirs.possessions.at(-1)?.actions.at(-1)).toMatchObject({
      result: 'callahan',
      thrower: participantRef('alex'),
      defender: UNTRACKED_PLAYER,
    });
  });

  it('rejects an event the game does not allow and writes nothing for it', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'block', defender: 'Blair' }),
      heard({ result: 'complete', thrower: 'Alex', receiver: 'Zed' }),
    ]);

    expect(steps.map((step) => [step.kind, step.note])).toEqual([
      ['recorded', null],
      ['rejected', 'The opponent does not have the disc'],
      ['rejected', 'Player not named or not on the field'],
    ]);
    expect(possessions[0].actions).toHaveLength(2);
  });

  it('credits our thrower when the opponent blocks a throw nobody said was caught', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'block', thrower: 'Blair', receiver: 'Casey', huck: true }),
    ]);

    expect(steps.map((step) => [step.kind, step.label])).toEqual([
      ['recorded', 'Alex picks up'],
      ['added', 'Alex → Blair'],
      ['recorded', 'Opponent block (huck)'],
    ]);
    expect(possessions[0].actions.at(-1)).toMatchObject({
      result: 'block',
      thrower: participantRef('blair'),
      details: { type: 'huck' },
    });
  });

  it('ignores opponent passes and ends the point on an opponent goal', () => {
    const { steps } = narrate(arrangeReceivedPull(), [
      heard({ result: 'pickup', thrower: 'Alex' }),
      heard({ result: 'throwaway', thrower: 'Alex' }),
      heard({ side: 'opponent', result: 'pickup' }),
      heard({ side: 'opponent', result: 'complete' }),
      heard({ side: 'opponent', result: 'goal' }),
    ]);

    expect(steps.map((step) => step.label)).toEqual([
      'Alex picks up',
      'Alex throwaway',
      'Opponent goal',
    ]);
  });

  it('says when an event was heard and why it was not clear', () => {
    const { steps, possessions } = narrate(arrangeReceivedPull(), [
      heard({
        result: 'pickup',
        thrower: 'Alex',
        confidence: 'low',
        note: 'garbled name',
        atSeconds: 4,
      }),
    ]);

    expect(steps).toEqual([
      {
        kind: 'recorded',
        label: 'Alex picks up',
        note: 'garbled name',
        saidAtSeconds: 4,
        actionId: possessions[0].actions.at(-1)?.id,
      },
    ]);
  });
});

describe('a play tapped before the recording was read', () => {
  const blockByCasey: HeldPlay = {
    intent: { kind: 'block', defender: participantRef('casey') },
    tappedAt: RECORDING_STARTED_AT + 20_000,
  };

  it('goes into the game after the narrated plays', () => {
    const { steps, possessions } = narrate(
      arrangeReceivedPull(),
      [
        heard({ result: 'pickup', thrower: 'Alex' }),
        heard({ result: 'throwaway', thrower: 'Alex', atSeconds: 8 }),
      ],
      blockByCasey,
    );

    expect(steps.map((step) => step.label)).toEqual(['Alex picks up', 'Alex throwaway']);
    expect(possessions[1].actions.at(-1)).toMatchObject({
      result: 'block',
      defender: participantRef('casey'),
      recordedAt: blockByCasey.tappedAt,
    });
  });

  it('is left for the user to check when the recording never lost the disc', () => {
    const { steps, possessions } = narrate(
      arrangeReceivedPull(),
      [heard({ result: 'pickup', thrower: 'Alex' })],
      blockByCasey,
    );

    expect(steps.at(-1)).toMatchObject({
      kind: 'rejected',
      label: 'Casey block',
      note: 'You tapped this. The opponent does not have the disc',
      saidAtSeconds: null,
    });
    expect(possessions).toHaveLength(1);
    expect(possessions[0].actions.at(-1)).toMatchObject({ kind: 'disc_pickup' });
  });
});

describe('a play both narrated and tapped', () => {
  it('counts once and needs no check', () => {
    const { steps, possessions } = narrate(
      arrangeReceivedPull(),
      [
        heard({ result: 'pickup', thrower: 'Alex' }),
        heard({ result: 'throwaway', thrower: 'Alex' }),
        heard({ side: 'opponent', result: 'goal' }),
      ],
      {
        intent: { kind: 'anonymous-opponent-goal' },
        tappedAt: RECORDING_STARTED_AT + 20_000,
      },
    );

    expect(steps.map((step) => step.label)).toEqual([
      'Alex picks up',
      'Alex throwaway',
      'Opponent goal',
    ]);
    expect(possessions).toHaveLength(2);
  });
});

describe('narrated results', () => {
  it('match the results the API can return', () => {
    const apiResults = readFileSync('backend/internal/narration/play_results.txt', 'utf8')
      .trim()
      .split('\n');

    expect(apiResults.toSorted()).toEqual([...NARRATED_RESULTS].sort());
  });
});
