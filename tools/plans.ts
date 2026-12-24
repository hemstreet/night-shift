// Looks for good plans that are clearly different from each other, and measures what the GO signal is worth.
import { JOBS, wayOf } from '../src/rules/jobs.ts';
import { STARTS, distance, isFree, type Point } from '../src/rules/room.ts';
import { postOf, type Order, type Plan } from '../src/rules/plan.ts';
import { ELF_RADIUS, nearestOn, settle } from '../src/rules/route.ts';
import { TICKS, WARNING_SECONDS, type Shift } from '../src/rules/shift.ts';
import { STAFF } from '../src/rules/staff.ts';
import { play, random, type Random } from './bots.ts';

type Spots = Point[][];

const REACTION = 0.8;
const DIFFERENT = 3;
const SOLID = 0.6;

/** GO when the last door rattles, plus a moment to react. */
export function readyThumb(job: number) {
  const { crowds } = JOBS[job];
  const press = crowds[crowds.length - 1].from - WARNING_SECONDS + REACTION;
  return (shift: Shift) => shift.tick / TICKS >= press;
}

/** One place for each elf, or two with a flag on the first. */
export function planFrom(spots: Spots): Plan {
  return spots.map((places): Order => {
    const waits = (i: number) => i < places.length - 1;
    return { stops: places.map((place, i) => ({ ...settle(place), waits: waits(i) })) };
  });
}

/** Somewhere near the way a crowd takes. */
function spotNear(next: Random, job: number): Point {
  const { crowds } = JOBS[job];
  for (;;) {
    const spot = { x: -5 + next() * 10, d: next() * 14 };
    const way = wayOf(crowds[Math.floor(next() * crowds.length)]);
    if (isFree(spot, ELF_RADIUS) && nearestOn(way, spot).gap < 4) return spot;
  }
}

function moved(next: Random, spots: Spots, by: number): Spots {
  const nudge = () => (next() * 2 - 1) * by;
  return spots.map((stops) => stops.map(({ x, d }) => ({ x: x + nudge(), d: d + nudge() })));
}

/** Who did most of the damage that mattered: to the manager if he was there. */
export function leadOf(shift: Shift): number {
  const manager = shift.job.crowds.findIndex((crowd) => crowd.kind === 'manager');
  const work = STAFF.map((_, who) => {
    const damage = shift.facts.damage[who];
    return manager >= 0 ? damage[manager] : damage.reduce((sum, one) => sum + one, 0);
  });
  return work.indexOf(Math.max(...work));
}

export type Found = { plan: Plan; lead: number; solid: number };

const isDifferent = (a: Found, b: Found) => {
  if (a.lead !== b.lead) return true;
  const gaps = a.plan.map((order, who) => distance(postOf(order, who), postOf(b.plan[who], who)));
  return gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length >= DIFFERENT;
};

/** Tries many sensible plans. flags: how often an elf gets a second post behind a flag. */
export function search(job: number, runs: number, flags: number, seed = 1) {
  const next = random(seed);
  const found: Found[] = [];
  let wins = 0;
  for (let run = 0; run < runs; run++) {
    const spots = STARTS.map(() => {
      const first = spotNear(next, job);
      return next() < flags ? [first, spotNear(next, job)] : [first];
    });
    const plan = planFrom(spots);
    const shift = play(job, plan, readyThumb(job));
    if (shift.outcome !== 'covered') continue;
    wins++;
    if (found.length >= 12) continue;
    const candidate = { plan, lead: leadOf(shift), solid: 0 };
    if (!found.every((other) => isDifferent(other, candidate))) continue;
    let held = 0;
    for (let i = 0; i < 20; i++) {
      const nudged = planFrom(moved(next, spots, 0.5));
      if (play(job, nudged, readyThumb(job)).outcome === 'covered') held++;
    }
    candidate.solid = held / 20;
    if (candidate.solid >= SOLID) found.push(candidate);
  }
  return { wins: wins / runs, found };
}

export function describe({ plan, lead, solid }: Found): string {
  const posts = plan.map((order, who) => {
    const spot = postOf(order, who);
    const held = order.stops.length > 1 ? order.stops[0] : null;
    const from = held ? `(${held.x.toFixed(1)}, ${held.d.toFixed(1)}) then ` : '';
    return `${STAFF[who].name} ${from}(${spot.x.toFixed(1)}, ${spot.d.toFixed(1)})`;
  });
  return `${STAFF[lead].name} leads, ${Math.round(solid * 100)}% when nudged: ${posts.join('; ')}`;
}

if (process.argv[1]?.endsWith('plans.ts')) {
  const runs = Number(process.argv[2]) || 1500;
  JOBS.forEach((job, number) => {
    const plain = search(number, runs, 0);
    const flagged = search(number, runs, 0.6);
    console.log(
      `\n${number + 1}. ${job.name}: sensible plans win ${(plain.wins * 100).toFixed(1)}% without flags, ${(flagged.wins * 100).toFixed(1)}% with`,
    );
    console.log(
      `  solid and different: ${plain.found.length} without flags, ${flagged.found.length} with`,
    );
    for (const one of flagged.found.slice(0, 5)) console.log('   ', describe(one));
  });
}
