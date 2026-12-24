// Why a shift was lost, in at most two short sentences: they must fit on two lines of a small phone. Everything here is read from the facts the rules wrote down.
import type { Point } from './room.ts';
import { pointAlong, lengthOf } from './route.ts';
import { DOORS } from './room.ts';
import { STAFF } from './staff.ts';
import { wayOf } from './jobs.ts';
import { standsOf } from './plan.ts';
import { canReach } from './shooting.ts';
import { replay, whatToMove } from './advice.ts';
import { TICKS, type Shift } from './shift.ts';

export type Cause =
  | 'still-waiting'
  | 'left-early'
  | 'went-down'
  | 'still-walking'
  | 'untouched'
  | 'alone'
  | 'too-many'
  | 'out-of-time'
  | 'manager-untouched'
  | 'manager-saw-it-all'
  | 'manager-half-done';

export type Verdict = {
  cause: Cause;
  sentence: string;
  /** The first checkpoint to look at, and whose it is. -1 if that elf has none: then it is the elf itself. */
  who: number;
  stop: number;
  door: number;
  /** Only if the elf left its post too soon or too late: the checkpoint where it waited. Another place may be needed too. */
  waited?: number;
};

const OPEN_FLOOR = 1.5;

/** Whether an elf standing at a spot can reach any part of the way a crowd takes. */
export function coversWay(who: number, spot: Point, shift: Shift, crowd: number): boolean {
  const way = wayOf(shift.job.crowds[crowd]);
  const length = lengthOf(way);
  for (let along = OPEN_FLOOR; along < length; along += 0.5) {
    if (canReach(who, spot, pointAlong(way, along))) return true;
  }
  return false;
}

const total = (numbers: number[]) => numbers.reduce((sum, number) => sum + number, 0);

/** Everybody, whoever has done least first. */
function byWork(shift: Shift): number[] {
  const work = (who: number) => total(shift.facts.damage[who]);
  return STAFF.map((_, who) => who).sort((a, b) => work(a) - work(b));
}

function aboutManager(shift: Shift, crowd: number): Verdict {
  const { managerHurt, managerBlocked, damage } = shift.facts;
  const door = shift.job.crowds[crowd].door;
  const { who, stop } = whatToMove(shift, crowd, byWork(shift));
  const advice = `Get ${STAFF[who].name} behind him.`;
  if (managerHurt + managerBlocked === 0) {
    const sentence = `Nobody hit the manager. ${advice}`;
    return { cause: 'manager-untouched', sentence, who, stop, door };
  }
  if (managerHurt === 0) {
    const sentence = `He saw every shot coming. ${advice}`;
    return { cause: 'manager-saw-it-all', sentence, who, stop, door };
  }
  const left = Math.max(1, Math.floor((1 - managerHurt / shift.job.managerHealth) * 100));
  const hitters = STAFF.filter((_, one) => damage[one][crowd] > 0);
  let sentence = `The manager left at ${left}%.`;
  if (managerBlocked > managerHurt) sentence = 'He saw most shots coming.';
  else if (hitters.length === 1) sentence = `Only ${hitters[0].name} hurt him.`;
  return { cause: 'manager-half-done', sentence: `${sentence} ${advice}`, who, stop, door };
}

/** One elf whose own orders explain it: waited too long, left too soon, fell, or was on the way. */
function aboutOneElf(shift: Shift, crowd: number): Verdict | null {
  const { escapes, falls, arrived, sentOn } = shift.facts;
  const { door, from } = shift.job.crowds[crowd];
  const letter = DOORS[door].name;
  const opens = from * TICKS;
  const mine = escapes.filter((escape) => escape.crowd === crowd);
  const first = mine[0].tick;
  const last = mine[mine.length - 1].tick;
  const covers = (who: number, spot: Point) => coversWay(who, spot, shift, crowd);
  const coversFrom = (who: number, stop: number) => covers(who, shift.plan[who].stops[stop]);
  const say = (
    cause: Cause,
    who: number,
    stop: number,
    what: string,
    waited?: number,
  ): Verdict => ({
    cause,
    sentence: `${STAFF[who].name} ${what}`,
    who,
    stop,
    door,
    waited,
  });

  const stands = shift.plan.map(standsOf);
  for (const { who, doing, at, stop } of shift.workers) {
    if (doing !== 'waiting' || covers(who, at)) continue;
    if (!stands[who].some((later) => later > stop && coversFrom(who, later))) continue;
    const what = `was still waiting when door ${letter}'s crowd came.`;
    return say('still-waiting', who, stop, what, stop);
  }
  for (const { who, doing } of shift.workers) {
    if (doing === 'down') continue;
    for (const stop of stands[who].slice(0, -1).reverse()) {
      const leftAt = sentOn[who][stop];
      if (leftAt < 0 || leftAt > last || !coversFrom(who, stop)) continue;
      const later = stands[who].filter((one) => one > stop);
      if (later.some((one) => coversFrom(who, one))) continue;
      const when =
        leftAt < opens
          ? `before door ${letter} had opened`
          : `while door ${letter}'s crowd was still coming`;
      return say('left-early', who, later[0], `left ${when}.`, stop);
    }
  }
  for (const fall of falls) {
    if (fall.tick > last || !covers(fall.who, fall.at)) continue;
    // Only if it decided the shift: with this elf on its feet, it would have been covered.
    if (replay(shift, shift.plan, fall.who).outcome !== 'covered') continue;
    const { stop } = shift.workers[fall.who];
    return say('went-down', fall.who, stop, `went down, and door ${letter}'s crowd walked on.`);
  }
  for (const { who, doing } of shift.workers) {
    if (doing === 'down') continue;
    for (const [i, stop] of stands[who].entries()) {
      if (!coversFrom(who, stop)) continue;
      const gotThere = arrived[who][stop];
      if (gotThere >= 0 && gotThere < first) continue;
      const setOff = i === 0 ? 0 : sentOn[who][stands[who][i - 1]];
      // On the way for most of the time between the door opening and the first one getting out.
      if (setOff < 0 || first - Math.max(setOff, opens) < (first - opens) / 2) continue;
      return say('still-walking', who, stop, `was still walking when door ${letter}'s crowd came.`);
    }
  }
  return null;
}

function aboutCrowd(shift: Shift, crowd: number): Verdict {
  const oneElf = aboutOneElf(shift, crowd);
  if (oneElf) return oneElf;
  const { damage } = shift.facts;
  const door = shift.job.crowds[crowd].door;
  const theirs = `door ${DOORS[door].name}'s crowd`;
  const helpers = STAFF.map((_, one) => one).filter((one) => damage[one][crowd] > 0);
  const spare = byWork(shift).filter((one) => helpers.length !== 1 || one !== helpers[0]);
  const { who, stop } = whatToMove(shift, crowd, spare);
  const advice = `Move ${STAFF[who].name}.`;
  const names = helpers.map((one) => STAFF[one].name);
  if (!helpers.length) {
    return { cause: 'untouched', sentence: `Nobody touched ${theirs}. ${advice}`, who, stop, door };
  }
  if (helpers.length === 1) {
    const sentence = `${names[0]} was alone against ${theirs}. ${advice}`;
    return { cause: 'alone', sentence, who, stop, door };
  }
  const beaten = helpers.length < STAFF.length ? names.join(' and ') : 'all three';
  const sentence = `D${theirs.slice(1)} beat ${beaten}. ${advice}`;
  return { cause: 'too-many', sentence, who, stop, door };
}

export function explain(shift: Shift): Verdict {
  const { escapes } = shift.facts;
  const manager = escapes.find((escape) => shift.job.crowds[escape.crowd].kind === 'manager');
  if (manager) return aboutManager(shift, manager.crowd);
  if (!escapes.length) {
    const slowest = byWork(shift)[0];
    const sentence = 'Time ran out with some of them still in the room.';
    return {
      cause: 'out-of-time',
      sentence,
      who: slowest,
      stop: shift.workers[slowest].stop,
      door: shift.job.crowds[0].door,
    };
  }
  const counts = shift.job.crowds.map(
    (_, crowd) => escapes.filter((escape) => escape.crowd === crowd).length,
  );
  return aboutCrowd(shift, counts.indexOf(Math.max(...counts)));
}
