// One shift, from GO until everybody has left, one way or another.
// The same plan and the same GO signals always give the same shift. Nothing here knows about the screen.
import { distance, type Point } from './room.ts';
import { pointAlong } from './route.ts';
import { HATS, STAFF } from './staff.ts';
import { JOBS, type Crowd, type Job } from './jobs.ts';
import { nextStand, routeOf, type Plan, type Route } from './plan.ts';
import { spawn, moveCrowd, type Enemy } from './crowd.ts';
import { shoot, landBombs, type Bomb } from './shooting.ts';

export const TICKS = 30;
export const DT = 1 / TICKS;
const LONGEST_SHIFT = 60 * TICKS;

export type Doing = 'walking' | 'waiting' | 'holding' | 'down';

export type Worker = {
  who: number;
  at: Point;
  before: Point;
  walked: number;
  route: Route;
  /** The checkpoint where this elf stands, or will stand still next. -1 without any. */
  stop: number;
  doing: Doing;
  hats: number;
  /** Ticks during which nothing can touch this elf, and during which it is too dazed to work. */
  safe: number;
  dazed: number;
  reload: number;
  aimX: number;
  aimD: number;
};

/** What happened this tick, for the picture and the sound. */
export type Happening =
  | { what: 'shot'; who: number; from: Point; to: Point; hits: Point[] }
  | { what: 'throw'; who: number; from: Point; to: Point }
  | { what: 'blast'; who: number; at: Point; hits: number }
  | { what: 'blocked'; who: number; at: Point }
  | { what: 'crumbled'; who: number; at: Point; kind: Enemy['kind'] }
  | { what: 'hat'; who: number; at: Point; left: number }
  | { what: 'fell'; who: number; at: Point }
  | { what: 'left'; at: Point; kind: Enemy['kind'] }
  | { what: 'warning'; door: number }
  | { what: 'door'; door: number }
  | { what: 'stampAim'; at: Point }
  | { what: 'stamp'; at: Point }
  | { what: 'paperwork'; at: Point }
  | { what: 'arrived'; who: number; doing: Doing }
  | { what: 'released'; who: number };

/** Everything the failure sentence may use. Written down as it happens, never guessed afterwards. */
export type Facts = {
  /** Every enemy that got out: from which crowd, and when. */
  escapes: { crowd: number; tick: number }[];
  falls: { who: number; tick: number; at: Point; crowd: number; kind: Enemy['kind'] }[];
  /** Damage by elf, then by crowd. */
  damage: number[][];
  /** By elf, then by checkpoint: when the elf got there, and when GO sent it on, or -1. */
  arrived: number[][];
  sentOn: number[][];
  managerHurt: number;
  managerBlocked: number;
};

export type Outcome = 'working' | 'covered' | 'lost';

export type Shift = {
  job: Job;
  plan: Plan;
  tick: number;
  outcome: Outcome;
  workers: Worker[];
  enemies: Enemy[];
  bombs: Bomb[];
  arrivals: Enemy[];
  gone: number;
  crumbled: number;
  happenings: Happening[];
  facts: Facts;
  /** The ticks on which the player pressed GO again. */
  signals: number[];
};

function hire(plan: Plan): Worker[] {
  return plan.map((order, who) => {
    const route = routeOf(order, who);
    const at = route.points[0];
    const next = route.points[1] ?? { x: at.x, d: at.d - 1 };
    const gap = distance(at, next) || 1;
    return {
      who,
      at,
      before: at,
      walked: 0,
      route,
      stop: nextStand(order, 0),
      doing: order.stops.length ? 'walking' : 'holding',
      hats: HATS,
      safe: 0,
      dazed: 0,
      reload: 0,
      aimX: (next.x - at.x) / gap,
      aimD: (next.d - at.d) / gap,
    };
  });
}

export function startShift(jobNumber: number, plan: Plan): Shift {
  const job = JOBS[jobNumber];
  const workers = hire(plan);
  return {
    job,
    plan,
    tick: 0,
    outcome: 'working',
    workers,
    enemies: [],
    bombs: [],
    arrivals: spawn(job),
    gone: 0,
    crumbled: 0,
    happenings: [],
    signals: [],
    facts: {
      escapes: [],
      falls: [],
      damage: workers.map(() => job.crowds.map(() => 0)),
      arrived: plan.map((order) => order.stops.map(() => -1)),
      sentOn: plan.map((order) => order.stops.map(() => -1)),
      managerHurt: 0,
      managerBlocked: 0,
    },
  };
}

export const someoneWaits = (shift: Shift): boolean =>
  shift.outcome === 'working' && shift.workers.some((worker) => worker.doing === 'waiting');

/** The player presses GO again: everybody who is waiting now moves on, to the next flag or the end. */
export function giveSignal(shift: Shift): boolean {
  if (!someoneWaits(shift)) return false;
  shift.signals.push(shift.tick);
  for (const worker of shift.workers) {
    if (worker.doing !== 'waiting') continue;
    const order = shift.plan[worker.who];
    shift.facts.sentOn[worker.who][worker.stop] = shift.tick;
    const isLast = worker.stop === order.stops.length - 1;
    worker.doing = isLast ? 'holding' : 'walking';
    if (!isLast) worker.stop = nextStand(order, worker.stop + 1);
    shift.happenings.push({ what: 'released', who: worker.who });
  }
  return true;
}

function walk(shift: Shift, worker: Worker): void {
  worker.before = worker.at;
  if (worker.safe > 0) worker.safe--;
  if (worker.dazed > 0) worker.dazed--;
  if (worker.doing !== 'walking' || worker.dazed > 0) return;
  const { points, at } = worker.route;
  const end = at[worker.stop];
  // Checkpoints without a flag are passed at full speed.
  worker.walked = Math.min(end, worker.walked + STAFF[worker.who].speed * DT);
  worker.at = pointAlong(points, worker.walked);
  const step = distance(worker.before, worker.at);
  if (step > 0.001) {
    worker.aimX = (worker.at.x - worker.before.x) / step;
    worker.aimD = (worker.at.d - worker.before.d) / step;
  }
  const arrived = shift.facts.arrived[worker.who];
  for (let i = 0; i <= worker.stop; i++) {
    if (arrived[i] < 0 && at[i] <= worker.walked) arrived[i] = shift.tick;
  }
  if (worker.walked < end) return;
  const { waits } = shift.plan[worker.who].stops[worker.stop];
  worker.doing = waits ? 'waiting' : 'holding';
  shift.happenings.push({ what: 'arrived', who: worker.who, doing: worker.doing });
}

/** Doors rattle this long before they open, so a watching player has time to press GO. */
export const WARNING_SECONDS = 1.5;

function openDoors(shift: Shift): void {
  shift.job.crowds.forEach((crowd: Crowd) => {
    const opens = Math.round(crowd.from * TICKS);
    if (shift.tick === opens - WARNING_SECONDS * TICKS) {
      shift.happenings.push({ what: 'warning', door: crowd.door });
    }
    if (shift.tick === opens) shift.happenings.push({ what: 'door', door: crowd.door });
  });
}

export function step(shift: Shift): void {
  if (shift.outcome !== 'working') return;
  shift.tick++;
  openDoors(shift);
  for (const worker of shift.workers) walk(shift, worker);
  moveCrowd(shift);
  shoot(shift);
  landBombs(shift);
  shift.enemies = shift.enemies.filter((enemy) => enemy.health > 0);
  const managerLeft = shift.facts.escapes.some(
    (escape) => shift.job.crowds[escape.crowd].kind === 'manager',
  );
  if (managerLeft || shift.gone > shift.job.mayLeave || shift.tick > LONGEST_SHIFT) {
    shift.outcome = 'lost';
  } else if (!shift.enemies.length && !shift.arrivals.length) {
    shift.outcome = 'covered';
  }
}

export const everybodyHome = (shift: Shift): boolean =>
  shift.outcome === 'covered' && shift.facts.falls.length === 0;

/** Plays a whole shift at once, pressing GO on the given ticks. */
export function playThrough(jobNumber: number, plan: Plan, signals: number[] = []): Shift {
  const shift = startShift(jobNumber, plan);
  while (shift.outcome === 'working') {
    shift.happenings.length = 0;
    if (signals.includes(shift.tick)) giveSignal(shift);
    step(shift);
  }
  return shift;
}
