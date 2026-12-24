// Who can reach whom, and what each tool does about it. Elves choose for themselves.
import { distance, isClear, type Point } from './room.ts';
import { BOMBS, CANE, STAFF, STAPLER, TOOLS } from './staff.ts';
import { CROWD, type Enemy } from './crowd.ts';
import { DT, TICKS, type Shift, type Worker } from './shift.ts';

export type Bomb = { who: number; from: Point; to: Point; lands: number; thrown: number };

/** Whether an elf standing here could reach that spot. The plan's coloured area is drawn with this too. */
export function canReach(who: number, from: Point, to: Point): boolean {
  const elf = STAFF[who];
  if (distance(from, to) > elf.range) return false;
  return !elf.needsSight || isClear(from, to, 0.05);
}

/** The manager blocks everything that comes from where he is looking, unless he is busy with a form. */
export function isBlocked(enemy: Enemy, from: Point): boolean {
  if (enemy.kind !== 'manager' || enemy.paperwork > 0) return false;
  const gap = distance(enemy.at, from) || 1;
  const facing = (enemy.lookX * (from.x - enemy.at.x) + enemy.lookD * (from.d - enemy.at.d)) / gap;
  return facing > CROWD.blockSpread;
}

function hurt(shift: Shift, worker: Worker, enemy: Enemy, damage: number): boolean {
  if (enemy.health <= 0) return false;
  if (isBlocked(enemy, worker.at)) {
    shift.facts.managerBlocked += damage;
    shift.happenings.push({ what: 'blocked', who: worker.who, at: enemy.at });
    return false;
  }
  const taken = Math.min(damage, enemy.health);
  enemy.health -= damage;
  enemy.flash = 4;
  shift.facts.damage[worker.who][enemy.crowd] += taken;
  if (enemy.kind === 'manager') shift.facts.managerHurt += taken;
  if (enemy.health <= 0) {
    shift.crumbled++;
    const { at, kind } = enemy;
    shift.happenings.push({ what: 'crumbled', who: worker.who, at, kind });
  }
  return true;
}

const isAtWork = (worker: Worker) => worker.doing !== 'down' && worker.dazed === 0;

/** Enemies this elf can reach now. Those it would only annoy come last, if nobody else is there. */
function targetsOf(shift: Shift, worker: Worker): Enemy[] {
  const reachable = shift.enemies.filter(
    (enemy) => enemy.health > 0 && canReach(worker.who, worker.at, enemy.at),
  );
  const open = reachable.filter((enemy) => !isBlocked(enemy, worker.at));
  return open.length ? open : reachable;
}

function nearestTo(spot: Point, enemies: Enemy[]): Enemy {
  let best = enemies[0];
  for (const enemy of enemies) {
    if (distance(enemy.at, spot) < distance(best.at, spot)) best = enemy;
  }
  return best;
}

/** Everyone standing on the line from the elf through this enemy. */
function inLine(from: Point, through: Enemy, enemies: Enemy[]): Enemy[] {
  const gap = distance(from, through.at) || 1;
  const x = (through.at.x - from.x) / gap;
  const d = (through.at.d - from.d) / gap;
  return enemies.filter((enemy) => {
    const ahead = (enemy.at.x - from.x) * x + (enemy.at.d - from.d) * d;
    const aside = Math.abs((enemy.at.x - from.x) * d - (enemy.at.d - from.d) * x);
    const width = TOOLS.caneWidth + (enemy.kind === 'manager' ? 0.4 : 0);
    return ahead > 0 && aside < width;
  });
}

const crowdRound = (spot: Point, enemies: Enemy[]) =>
  enemies.filter((enemy) => distance(enemy.at, spot) < TOOLS.blastRadius);

/** The enemy whose choice hits the most; the nearer one if it makes no difference. */
function bestOf(from: Point, enemies: Enemy[], hitsWith: (enemy: Enemy) => number): Enemy {
  let best = enemies[0];
  let bestScore = -Infinity;
  for (const enemy of enemies) {
    const score = hitsWith(enemy) - distance(enemy.at, from) * 0.02;
    if (score <= bestScore) continue;
    best = enemy;
    bestScore = score;
  }
  return best;
}

function aimAt(worker: Worker, target: Point): void {
  const gap = distance(worker.at, target) || 1;
  worker.aimX = (target.x - worker.at.x) / gap;
  worker.aimD = (target.d - worker.at.d) / gap;
}

function staple(shift: Shift, worker: Worker, targets: Enemy[]): void {
  const main = nearestTo(worker.at, targets);
  aimAt(worker, main.at);
  const sprayed = targets
    .filter((enemy) => {
      const gap = distance(enemy.at, worker.at) || 1;
      const x = (enemy.at.x - worker.at.x) / gap;
      const d = (enemy.at.d - worker.at.d) / gap;
      return x * worker.aimX + d * worker.aimD > TOOLS.staplerSpread;
    })
    .sort((a, b) => distance(a.at, worker.at) - distance(b.at, worker.at))
    .slice(0, TOOLS.staplerTargets);
  const hits = sprayed.map((enemy) => enemy.at);
  shift.happenings.push({ what: 'shot', who: worker.who, from: worker.at, to: main.at, hits });
  for (const enemy of sprayed) hurt(shift, worker, enemy, STAFF[STAPLER].damage);
}

function poke(shift: Shift, worker: Worker, targets: Enemy[]): void {
  const main = bestOf(worker.at, targets, (enemy) => inLine(worker.at, enemy, targets).length);
  aimAt(worker, main.at);
  const struck = inLine(worker.at, main, targets);
  let far = main.at;
  for (const enemy of struck) {
    if (distance(enemy.at, worker.at) > distance(far, worker.at)) far = enemy.at;
  }
  const hits = struck.map((enemy) => enemy.at);
  shift.happenings.push({ what: 'shot', who: worker.who, from: worker.at, to: far, hits });
  for (const enemy of struck) hurt(shift, worker, enemy, STAFF[CANE].damage);
}

function lob(shift: Shift, worker: Worker, targets: Enemy[]): void {
  const main = bestOf(worker.at, targets, (enemy) => crowdRound(enemy.at, targets).length);
  aimAt(worker, main.at);
  const flight = TOOLS.bombFlight * TICKS;
  const to = {
    x: main.at.x + (main.at.x - main.before.x) * flight,
    d: main.at.d + (main.at.d - main.before.d) * flight,
  };
  shift.bombs.push({
    who: worker.who,
    from: worker.at,
    to,
    thrown: shift.tick,
    lands: shift.tick + flight,
  });
  shift.happenings.push({ what: 'throw', who: worker.who, from: worker.at, to });
}

export function shoot(shift: Shift): void {
  for (const worker of shift.workers) {
    if (!isAtWork(worker)) continue;
    const share = worker.doing === 'walking' ? TOOLS.walkingShare : 1;
    worker.reload -= DT * share;
    if (worker.reload > 0) continue;
    const targets = targetsOf(shift, worker);
    if (!targets.length) {
      worker.reload = 0;
      continue;
    }
    worker.reload = 1 / STAFF[worker.who].rate;
    if (worker.who === STAPLER) staple(shift, worker, targets);
    else if (worker.who === CANE) poke(shift, worker, targets);
    else if (worker.who === BOMBS) lob(shift, worker, targets);
  }
}

export function landBombs(shift: Shift): void {
  const landing = shift.bombs.filter((bomb) => bomb.lands <= shift.tick);
  shift.bombs = shift.bombs.filter((bomb) => bomb.lands > shift.tick);
  for (const bomb of landing) {
    const struck = crowdRound(bomb.to, shift.enemies).filter((enemy) => enemy.health > 0);
    // Whether the manager blocks it depends on where it came from.
    const thrower = { ...shift.workers[bomb.who], at: bomb.from };
    for (const enemy of struck) hurt(shift, thrower, enemy, STAFF[BOMBS].damage);
    shift.happenings.push({ what: 'blast', who: bomb.who, at: bomb.to, hits: struck.length });
  }
}
