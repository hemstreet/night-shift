// Which checkpoint is worth moving after a lost shift. Tried out for real: each one is put in a few other places in turn.
import type { Point } from './room.ts';
import { JOBS, wayOf } from './jobs.ts';
import { lengthOf, pointAlong } from './route.ts';
import { standsOf, type Order } from './plan.ts';
import { moved, sentTo } from './edit.ts';
import { giveSignal, startShift, step, type Shift } from './shift.ts';

/** Shares of the way from the door to the exit. "Behind the manager" is where he came from. */
const ON_THE_WAY = [0.3, 0.5, 0.75];
const BEHIND_HIM = [0.15, 0.3, 0.45];
const ASIDE = 0.8;

/** Plays a lost shift again with something changed, pressing GO at the same moments. */
export function replay(lost: Shift, plan = lost.plan, spared: number | null = null): Shift {
  const again = startShift(JOBS.indexOf(lost.job), plan);
  while (again.outcome === 'working') {
    if (lost.signals.includes(again.tick)) giveSignal(again);
    if (spared !== null) again.workers[spared].safe = 2;
    again.happenings.length = 0;
    step(again);
  }
  return again;
}

function placesFor(lost: Shift, crowd: number): Point[] {
  const { kind } = lost.job.crowds[crowd];
  const way = wayOf(lost.job.crowds[crowd]);
  const shares = kind === 'manager' ? BEHIND_HIM : ON_THE_WAY;
  return shares.map((share, i) => {
    const { x, d } = pointAlong(way, share * lengthOf(way));
    return { x: x + (i % 2 ? ASIDE : -ASIDE), d };
  });
}

/** A win counts most. After that, a shift that lasts longer was closer to one. */
function worthOf(shift: Shift, lost: Shift): number {
  if (shift.outcome === 'covered') return 10;
  return shift.tick / lost.tick;
}

/** One checkpoint of one elf. Without any checkpoints it is the elf itself, and the number is -1. */
export type Checkpoint = { who: number; stop: number };

const putAt = (order: Order, stop: number, place: Point): Order =>
  stop < 0 ? sentTo(place) : moved(order, stop, place);

/** The checkpoint that helps most in another place near this crowd. The first choice if nothing makes a difference. */
export function whatToMove(lost: Shift, crowd: number, choices: number[]): Checkpoint {
  const places = placesFor(lost, crowd);
  const spots = choices.flatMap((who) => {
    // A place this elf never set out for cannot have lost the shift.
    const stands = standsOf(lost.plan[who]).filter((stop) => stop <= lost.workers[who].stop);
    return (stands.length ? stands : [-1]).map((stop) => ({ who, stop }));
  });
  let best = spots[0];
  let most = -Infinity;
  for (const spot of spots) {
    let worth = 0;
    for (const place of places) {
      const plan = lost.plan.slice();
      plan[spot.who] = putAt(plan[spot.who], spot.stop, place);
      worth += worthOf(replay(lost, plan), lost);
    }
    if (worth <= most + 1e-9) continue;
    most = worth;
    best = spot;
  }
  return best;
}
