// Gingerbread, toy soldiers and the manager: how they arrive, where they walk, and what they do to an elf in the way.
import { distance, isClear, pushFree, type Point } from './room.ts';
import { findPath } from './paths.ts';
import { ENEMY_RADIUS, wayOf, type Crowd, type Job, type Kind } from './jobs.ts';
import { DT, TICKS, type Shift, type Worker } from './shift.ts';

export type Enemy = {
  id: number;
  kind: Kind;
  crowd: number;
  arrives: number;
  at: Point;
  before: Point;
  /** Which corner of the way it is heading for, and how far to the side it keeps. */
  corner: number;
  aside: number;
  health: number;
  dazed: number;
  /** Ticks left of the white flash after a hit. Only the picture uses it. */
  flash: number;
  /** Where the manager looks, and his stamp. */
  lookX: number;
  lookD: number;
  stampIn: number;
  stampAt: Point | null;
  /** Ticks left of filling in the incident form, and whose incident it is. */
  paperwork: number;
  paperworkAt: Point | null;
};

export const CROWD = {
  speed: { gingerbread: 2.1, soldier: 1.3, manager: 0.62 },
  health: { gingerbread: 100, soldier: 300 },
  /** An elf this close is worth a detour. */
  notice: 1.7,
  touch: 0.72,
  shoveReach: 1.7,
  shoveBack: 0.9,
  shoveTicks: 36,
  dazedTicks: 18,
  safeTicks: 60,
  /** Cosine of the half angle the manager's clipboard covers. */
  blockSpread: 0.2,
  stampReach: 2.7,
  stampRadius: 1.2,
  stampWarning: 1.1,
  stampEvery: 4,
  /** When an elf goes down, the manager stops to fill in the incident form. Seconds. */
  paperwork: 5,
};

/** Room an enemy needs on each side to get past the pallets. */
const BODY = 0.35;

/** Cosine and sine of 4 degrees: the manager turns 120 degrees a second. */
const TURN_COS = 0.99756405;
const TURN_SIN = 0.06975647;

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Everyone who is coming, in order. Always the same for the same job. */
export function spawn(job: Job): Enemy[] {
  const next = random(4711);
  const enemies: Enemy[] = [];
  job.crowds.forEach((crowd: Crowd, number) => {
    for (let i = 0; i < crowd.count; i++) {
      const way = wayOf(crowd);
      const isManager = crowd.kind === 'manager';
      const wait = crowd.count > 1 ? (crowd.lasting * i) / (crowd.count - 1) : 0;
      const start = way[0];
      const aside = isManager ? 0 : (next() * 2 - 1) * 0.7;
      const gap = distance(way[0], way[1]) || 1;
      enemies.push({
        id: 0,
        kind: crowd.kind,
        crowd: number,
        arrives: Math.round((crowd.from + wait) * TICKS),
        at: start,
        before: start,
        corner: 1,
        aside,
        health: crowd.kind === 'manager' ? job.managerHealth : CROWD.health[crowd.kind],
        dazed: 0,
        flash: 0,
        lookX: (way[1].x - way[0].x) / gap,
        lookD: (way[1].d - way[0].d) / gap,
        stampIn: 2 * TICKS,
        stampAt: null,
        paperwork: 0,
        paperworkAt: null,
      });
    }
  });
  enemies.sort((a, b) => a.arrives - b.arrives);
  enemies.forEach((enemy, i) => (enemy.id = i + 1));
  return enemies;
}

/** The corner an enemy is heading for, moved to the side so a crowd does not walk in single file. */
function headingFor(enemy: Enemy, way: Point[]): Point {
  const corner = way[enemy.corner];
  if (enemy.corner === way.length - 1) return corner;
  const from = way[enemy.corner - 1];
  const gap = distance(from, corner) || 1;
  const sideX = -(corner.d - from.d) / gap;
  const sideD = (corner.x - from.x) / gap;
  const spot = { x: corner.x + sideX * enemy.aside, d: corner.d + sideD * enemy.aside };
  return pushFree(spot, ENEMY_RADIUS * 0.8);
}

const canBeHit = (worker: Worker) => worker.doing !== 'down' && worker.safe === 0;

function elfInTheWay(shift: Shift, enemy: Enemy): Worker | null {
  let found: Worker | null = null;
  let nearest = CROWD.notice;
  for (const worker of shift.workers) {
    if (!canBeHit(worker)) continue;
    const gap = distance(worker.at, enemy.at);
    if (gap >= nearest || !isClear(enemy.at, worker.at, 0.1)) continue;
    nearest = gap;
    found = worker;
  }
  return found;
}

/** He stands still, looks at the elf on the floor and has no hand free to block anything. */
function startPaperwork(shift: Shift, at: Point): void {
  for (const enemy of shift.enemies) {
    if (enemy.kind !== 'manager') continue;
    enemy.paperwork = CROWD.paperwork * TICKS;
    enemy.paperworkAt = at;
    enemy.stampAt = null;
    shift.happenings.push({ what: 'paperwork', at: enemy.at });
  }
}

/** An elf is hit. Two hard hats, then the floor. Whoever stood close is shoved back. */
export function hitElf(shift: Shift, worker: Worker, by: Enemy): void {
  if (worker.hats > 0) {
    worker.hats--;
    worker.safe = CROWD.safeTicks;
    worker.dazed = CROWD.dazedTicks;
    shift.happenings.push({ what: 'hat', who: worker.who, at: worker.at, left: worker.hats });
  } else {
    worker.doing = 'down';
    const { who, at } = worker;
    shift.facts.falls.push({ who, tick: shift.tick, at, crowd: by.crowd, kind: by.kind });
    shift.happenings.push({ what: 'fell', who, at });
    startPaperwork(shift, at);
  }
  for (const enemy of shift.enemies) {
    if (enemy.kind === 'manager') continue;
    const gap = distance(enemy.at, worker.at) || 0.01;
    if (gap > CROWD.shoveReach) continue;
    enemy.dazed = CROWD.shoveTicks;
    enemy.at = pushFree(
      {
        x: enemy.at.x + ((enemy.at.x - worker.at.x) / gap) * CROWD.shoveBack,
        d: enemy.at.d + ((enemy.at.d - worker.at.d) / gap) * CROWD.shoveBack,
      },
      0.3,
    );
  }
}

/** The nearest elf the manager can see is the one he looks at. */
export function whoHeSees(shift: Shift, manager: Enemy): Worker | null {
  let seen: Worker | null = null;
  let nearest = Infinity;
  for (const worker of shift.workers) {
    if (worker.doing === 'down') continue;
    const gap = distance(worker.at, manager.at);
    if (gap >= nearest || !isClear(manager.at, worker.at, 0.05)) continue;
    nearest = gap;
    seen = worker;
  }
  return seen;
}

function turnTowards(enemy: Enemy, x: number, d: number): void {
  const size = Math.sqrt(x * x + d * d) || 1;
  const wantX = x / size;
  const wantD = d / size;
  if (enemy.lookX * wantX + enemy.lookD * wantD >= TURN_COS) {
    enemy.lookX = wantX;
    enemy.lookD = wantD;
    return;
  }
  const side = enemy.lookX * wantD - enemy.lookD * wantX >= 0 ? TURN_SIN : -TURN_SIN;
  const lookX = enemy.lookX * TURN_COS - enemy.lookD * side;
  const lookD = enemy.lookX * side + enemy.lookD * TURN_COS;
  const length = Math.sqrt(lookX * lookX + lookD * lookD);
  enemy.lookX = lookX / length;
  enemy.lookD = lookD / length;
}

function manage(shift: Shift, manager: Enemy, heading: Point): void {
  if (manager.paperwork > 0 && manager.paperworkAt) {
    const { x, d } = manager.paperworkAt;
    manager.paperwork--;
    turnTowards(manager, x - manager.at.x, d - manager.at.d);
    return;
  }
  const seen = whoHeSees(shift, manager);
  const target = seen ? seen.at : heading;
  turnTowards(manager, target.x - manager.at.x, target.d - manager.at.d);
  manager.stampIn--;
  if (manager.stampAt && manager.stampIn <= 0) {
    const at = manager.stampAt;
    shift.happenings.push({ what: 'stamp', at });
    for (const worker of shift.workers) {
      if (canBeHit(worker) && distance(worker.at, at) < CROWD.stampRadius) {
        hitElf(shift, worker, manager);
      }
    }
    manager.stampAt = null;
    manager.stampIn = Math.round((CROWD.stampEvery - CROWD.stampWarning) * TICKS);
  } else if (!manager.stampAt && manager.stampIn <= 0) {
    if (seen && canBeHit(seen) && distance(seen.at, manager.at) < CROWD.stampReach) {
      manager.stampAt = { ...seen.at };
      manager.stampIn = Math.round(CROWD.stampWarning * TICKS);
      shift.happenings.push({ what: 'stampAim', at: seen.at });
    } else {
      manager.stampIn = 0;
    }
  }
}

function moveOne(shift: Shift, enemy: Enemy): void {
  enemy.before = enemy.at;
  if (enemy.flash > 0) enemy.flash--;
  const way = wayOf(shift.job.crowds[enemy.crowd]);
  const goal = headingFor(enemy, way);
  let target = goal;
  const isManager = enemy.kind === 'manager';
  if (isManager) manage(shift, enemy, target);
  if (enemy.paperwork > 0) return;
  if (enemy.dazed > 0) {
    enemy.dazed--;
    return;
  }
  const prey = isManager ? null : elfInTheWay(shift, enemy);
  if (prey) {
    if (distance(prey.at, enemy.at) < CROWD.touch) {
      hitElf(shift, prey, enemy);
      return;
    }
    target = prey.at;
  }
  const isOnFloor = enemy.corner > 1 && enemy.corner < way.length - 1;
  if (isOnFloor && !isClear(enemy.at, target, BODY - 0.05)) {
    // Shoved or lured behind the pallets: walk round them.
    target = findPath(enemy.at, target, BODY)[1] ?? target;
  }
  const gap = distance(enemy.at, target);
  const pace = CROWD.speed[enemy.kind] * DT;
  const last = enemy.corner === way.length - 1;
  const isThere = distance(enemy.at, goal) <= Math.max(pace, last ? 0.1 : 0.35);
  if (!prey && isThere) {
    if (last) {
      leave(shift, enemy);
      return;
    }
    enemy.corner++;
    return;
  }
  const share = Math.min(1, pace / (gap || 1));
  const next = {
    x: enemy.at.x + (target.x - enemy.at.x) * share,
    d: enemy.at.d + (target.d - enemy.at.d) * share,
  };
  // Doors and exits lie just outside the floor, so nobody is pushed about there.
  const middle = enemy.corner > 1 && !last;
  enemy.at = middle || prey ? pushFree(next, 0.3) : next;
}

function leave(shift: Shift, enemy: Enemy): void {
  enemy.health = 0;
  shift.gone++;
  shift.facts.escapes.push({ crowd: enemy.crowd, tick: shift.tick });
  shift.happenings.push({ what: 'left', at: enemy.at, kind: enemy.kind });
}

export function moveCrowd(shift: Shift): void {
  while (shift.arrivals.length && shift.arrivals[0].arrives <= shift.tick) {
    shift.enemies.push(shift.arrivals.shift()!);
  }
  for (const enemy of shift.enemies) {
    if (enemy.health > 0) moveOne(shift, enemy);
  }
}
