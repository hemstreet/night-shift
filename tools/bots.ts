// Pretend players. They were written before the jobs were tuned, and are not to be changed to make a number pass.
import { type Point } from '../src/rules/room.ts';
import { JOBS, wayOf } from '../src/rules/jobs.ts';
import { STARTS } from '../src/rules/room.ts';
import { MOST_STOPS, type Order, type Plan, type Stop } from '../src/rules/plan.ts';
import { lengthOf, pointAlong, settle } from '../src/rules/route.ts';
import { moved, sentTo } from '../src/rules/edit.ts';
import {
  giveSignal,
  someoneWaits,
  startShift,
  step,
  TICKS,
  WARNING_SECONDS,
  type Shift,
} from '../src/rules/shift.ts';
import { explain, type Verdict } from '../src/rules/verdict.ts';

export type Random = () => number;

export function random(seed: number): Random {
  let state = (seed * 7919 + 13) % 2147483647;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  for (let i = 0; i < 5; i++) next();
  return next;
}

const between = (next: Random, low: number, high: number) => low + (high - low) * next();
const pick = <T>(next: Random, list: T[]): T => list[Math.floor(next() * list.length)];

/** Plays a plan. A thumb is asked every tick whether it presses GO now. */
export function play(job: number, plan: Plan, thumb: (shift: Shift) => boolean): Shift {
  const shift = startShift(job, plan);
  while (shift.outcome === 'working') {
    if (someoneWaits(shift) && thumb(shift)) giveSignal(shift);
    shift.happenings.length = 0;
    step(shift);
  }
  return shift;
}

/** Never presses GO. */
export const asleep = () => false;

const stopAt = (spot: Point, waits = false): Stop => ({ ...settle(spot), waits });

// ---- random plans ----

/** One to four checkpoints anywhere, waiting at any of them, GO at any time. */
export function randomPlan(next: Random): Plan {
  return STARTS.map((): Order => {
    const stops: Stop[] = [];
    const count = 1 + Math.floor(next() * MOST_STOPS);
    for (let i = 0; i < count; i++) {
      const spot = { x: between(next, -5.3, 5.3), d: between(next, -0.6, 15) };
      stops.push(stopAt(spot, next() < 0.25));
    }
    return { stops };
  });
}

export function randomThumb(next: Random) {
  const presses = [between(next, 0, 28), between(next, 0, 28)];
  return (shift: Shift) => {
    const now = shift.tick / TICKS;
    if (!presses.length || now < Math.min(...presses)) return false;
    presses.splice(presses.indexOf(Math.min(...presses)), 1);
    return true;
  };
}

// ---- a beginner ----
// Sees the arrows on the plan, the flag hint on job 2 and the sentence after a failure. Aims badly and presses GO late.

const SLOPPY = 1.3;

function somewhereOnTheWay(next: Random, job: number, crowd: number, from = 0.3, to = 0.8): Point {
  const way = wayOf(JOBS[job].crowds[crowd]);
  const spot = pointAlong(way, between(next, from, to) * lengthOf(way));
  return {
    x: spot.x + between(next, -SLOPPY, SLOPPY),
    d: spot.d + between(next, -SLOPPY, SLOPPY),
  };
}

const hasLateCrowd = (job: number) =>
  JOBS[job].crowds.some((crowd) => crowd.exit !== JOBS[job].crowds[0].exit);

/** Hold one place, wait for GO, then hold another. */
function twoPlaces(next: Random, job: number, first: Point): Order {
  const late = JOBS[job].crowds.length - 1;
  const second = somewhereOnTheWay(next, job, late);
  return { stops: [stopAt(first, true), stopAt(second)] };
}

export function beginnerPlan(next: Random, job: number): Plan {
  return STARTS.map((): Order => {
    const crowd = Math.floor(next() * JOBS[job].crowds.length);
    if (hasLateCrowd(job) && next() < 0.5) {
      return twoPlaces(next, job, somewhereOnTheWay(next, job, 0));
    }
    return sentTo(somewhereOnTheWay(next, job, crowd));
  });
}

/** Starts one elf again: the one the sentence points at, towards the door it names. */
export function beginnerFix(next: Random, job: number, plan: Plan, verdict: Verdict): Plan {
  const { who, door, cause } = verdict;
  const crowds = JOBS[job].crowds;
  const crowd = Math.max(
    0,
    crowds.findIndex((one) => one.door === door),
  );
  const fixed = plan.slice();
  if (cause.startsWith('manager')) {
    // "Behind him" is the side he came from.
    const spot = somewhereOnTheWay(next, job, crowd, 0.1, 0.45);
    spot.x += pick(next, [-1.5, 0, 1.5]);
    fixed[who] = sentTo(spot);
  } else if (hasLateCrowd(job) && crowd > 0 && next() < 0.5) {
    fixed[who] = twoPlaces(next, job, somewhereOnTheWay(next, job, 0));
  } else {
    const spot = somewhereOnTheWay(next, job, crowd);
    fixed[who] = sentTo(spot);
  }
  return fixed;
}

/** Drags only the marked checkpoint, and leaves the rest of that elf's orders alone. */
export function beginnerDrag(next: Random, job: number, plan: Plan, verdict: Verdict): Plan {
  const { who, stop, door, cause } = verdict;
  const crowd = JOBS[job].crowds.findIndex((one) => one.door === door);
  const isManager = cause.startsWith('manager');
  const spot = somewhereOnTheWay(next, job, crowd, isManager ? 0.1 : 0.3, isManager ? 0.45 : 0.8);
  if (isManager) spot.x += pick(next, [-1.5, 0, 1.5]);
  const fixed = plan.slice();
  fixed[who] = stop < 0 ? sentTo(spot) : moved(plan[who], stop, spot);
  return fixed;
}

/** Presses GO a moment after a later door starts to rattle. */
export function beginnerThumb(next: Random, job: number) {
  const late = JOBS[job].crowds[JOBS[job].crowds.length - 1];
  const press = late.from - WARNING_SECONDS + between(next, 0.4, 1.8);
  return (shift: Shift) => shift.tick / TICKS >= press;
}

/** On which try a beginner first wins, or 0. */
export function beginnerWins(seed: number, job: number, tries: number, fix = beginnerFix): number {
  const next = random(seed);
  let plan = beginnerPlan(next, job);
  for (let attempt = 1; attempt <= tries; attempt++) {
    const shift = play(job, plan, beginnerThumb(next, job));
    if (shift.outcome === 'covered') return attempt;
    plan = fix(next, job, plan, explain(shift));
  }
  return 0;
}
