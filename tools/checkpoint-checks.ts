// Checks for checkpoints: the ways between them, the promised times, GO, every edit, and plans saved by older versions.
import {
  added,
  inserted,
  isFull,
  isOnNeighbour,
  moved,
  removed,
  toggled,
} from '../src/rules/edit.ts';
import { JOBS } from '../src/rules/jobs.ts';
import { findPath } from '../src/rules/paths.ts';
import { arrivalAt, readPlan, routeOf, type Order, type Plan } from '../src/rules/plan.ts';
import { STARTS, distance, isClear, isFree, isOnFloor, type Point } from '../src/rules/room.ts';
import { CLEARANCE, ELF_RADIUS, lengthOf, settle } from '../src/rules/route.ts';
import { RAYS, outlineOf } from '../src/rules/reach.ts';
import { canReach } from '../src/rules/shooting.ts';
import { TICKS, giveSignal, startShift, step } from '../src/rules/shift.ts';
import { STAFF } from '../src/rules/staff.ts';
import { fastestWay } from '../src/rules/ways.ts';
import * as bots from './bots.ts';

type Expect = (isTrue: boolean, what: string) => void;

const anywhere = (next: bots.Random): Point => settle({ x: next() * 12 - 6, d: next() * 17 - 1 });

export function routes(expect: Expect): void {
  const next = bots.random(71_000);
  const count = 3000;
  let standable = 0;
  let steady = 0;
  let walkable = 0;
  let shortest = 0;
  for (let i = 0; i < count; i++) {
    const [from, to, middle] = [anywhere(next), anywhere(next), anywhere(next)];
    if (isFree(from, CLEARANCE)) standable++;
    const again = settle(from);
    if (again.x === from.x && again.d === from.d) steady++;
    const way = fastestWay(from, to);
    const isWhole = way[0] === from && way[way.length - 1] === to;
    const touchesNothing = way.every(
      (point, k) => k === 0 || isClear(way[k - 1], point, CLEARANCE - 1e-6),
    );
    if (isWhole && touchesNothing) walkable++;
    // Nothing found another way may be shorter: the old search on a grid, or a detour over any third place.
    const detour = lengthOf(fastestWay(from, middle)) + lengthOf(fastestWay(middle, to));
    const old = findPath(from, to, ELF_RADIUS);
    const least = Math.min(detour, old.length > 1 ? lengthOf(old) + 0.03 : Infinity);
    if (lengthOf(way) <= least + 1e-6) shortest++;
  }
  expect(standable === count, `every checkpoint is a place to stand: ${standable} of ${count}`);
  expect(steady === count, `putting it down again does not shift it: ${steady} of ${count}`);
  expect(walkable === count, `ways touch nothing and reach both ends: ${walkable} of ${count}`);
  expect(shortest === count, `no shorter way was found: ${shortest} of ${count}`);
}

/** What the plan promises (place, seconds, GO +seconds) against what the elves then do. */
export function signals(expect: Expect): void {
  let visits = 0;
  let onTime = 0;
  let inPlace = 0;
  let presses = 0;
  let goodPresses = 0;
  let stands = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const next = bots.random(72_000 + seed);
    const plan = bots.randomPlan(next);
    for (const order of plan) for (const stop of order.stops) stop.waits = next() < 0.5;
    const shift = startShift(seed % JOBS.length, plan);
    while (shift.outcome === 'working') {
      if (next() < 0.03) {
        const before = shift.workers.map(({ doing, stop }) => ({ doing, stop }));
        const isAnswered = giveSignal(shift);
        presses++;
        const isRight = shift.workers.every(({ doing, stop }, who) => {
          const old = before[who];
          if (old.doing !== 'waiting') return doing === old.doing && stop === old.stop;
          const isLast = old.stop === plan[who].stops.length - 1;
          return isLast ? doing === 'holding' : doing === 'walking' && stop > old.stop;
        });
        if (isRight && isAnswered === before.some((one) => one.doing === 'waiting')) goodPresses++;
      }
      // Nobody is hit here: a hit elf arrives later, and no plan can promise otherwise.
      for (const worker of shift.workers) worker.safe = 2;
      shift.happenings.length = 0;
      step(shift);
      for (const { who, doing, stop, at } of shift.workers) {
        if (stop < 0 || (doing !== 'waiting' && doing !== 'holding')) continue;
        stands++;
        if (distance(at, plan[who].stops[stop]) < 1e-6) inPlace++;
      }
    }
    plan.forEach((order, who) =>
      order.stops.forEach((_, stop) => {
        const arrived = shift.facts.arrived[who][stop];
        if (arrived < 0) return;
        const { seconds, isAfterGo } = arrivalAt(order, who, stop);
        const sent = shift.facts.sentOn[who].slice(0, stop).filter((tick) => tick >= 0);
        const from = isAfterGo ? sent[sent.length - 1] : 0;
        visits++;
        if (Math.abs((arrived - from) / TICKS - seconds) <= 1.01 / TICKS) onTime++;
      }),
    );
  }
  expect(onTime === visits, `arrivals when the plan said, also after GO: ${onTime} of ${visits}`);
  expect(inPlace === stands, `standing exactly on the checkpoint: ${inPlace} of ${stands} ticks`);
  expect(
    goodPresses === presses,
    `one GO sends on everybody waiting now, and nobody else: ${goodPresses} of ${presses}`,
  );
}

export function edits(expect: Expect): void {
  const next = bots.random(73_000);
  let good = 0;
  let count = 0;
  for (let round = 0; round < 500; round++) {
    let order: Order = { stops: [] };
    for (let i = 0; i < 12; i++) {
      count++;
      const before = JSON.stringify(order);
      const size = order.stops.length;
      const index = Math.floor(next() * size);
      const spot = anywhere(next);
      const what = Math.floor(next() * 5);
      let after = order;
      let isRight = true;
      if (what < 2 && !isFull(order)) {
        after = what ? inserted(order, index, spot) : added(order, spot);
        isRight = after.stops.length === size + 1;
        isRight &&= distance(after.stops[what ? index : size], spot) < 1e-9;
      } else if (size && what === 2) {
        after = moved(order, index, spot);
        isRight = after.stops[index].waits === order.stops[index].waits;
      } else if (size && what === 3) {
        after = toggled(order, index);
        isRight = after.stops[index].waits !== order.stops[index].waits;
      } else if (size && what === 4) {
        after = removed(order, index);
        isRight = after.stops.length === size - 1;
      }
      const isOldKept = JSON.stringify(order) === before;
      const route = routeOf(after, 1);
      const touchesAll = after.stops.every((stop) =>
        route.points.some((point) => distance(point, stop) < 1e-9),
      );
      if (isRight && isOldKept && touchesAll) good++;
      order = after;
    }
  }
  expect(
    good === count,
    `edits do one thing each and leave the old order alone: ${good} of ${count}`,
  );
  const one = added({ stops: [] }, { x: 0, d: 2.4 });
  const two = added(one, { x: 0, d: 2.8 });
  expect(isOnNeighbour(two, 0, 1), 'a checkpoint on top of its neighbour counts as gone');
  const home = added({ stops: [] }, STARTS[0]);
  const late = added(one, STARTS[0]);
  expect(isOnNeighbour(late, 0, 1), 'a later checkpoint on top of its elf too');
  expect(isOnNeighbour(home, 0, 0) && !isOnNeighbour(one, 0, 0), 'and one on top of its own elf');
}

/** The coloured area on the plan against what the elves can really hit from there. */
export function reach(expect: Expect): void {
  const next = bots.random(74_000);
  // Metres. The outline has 72 corners, so right at its edge it can only be close.
  const edge = 0.05;
  for (let who = 0; who < STARTS.length; who++) {
    let asked = 0;
    let right = 0;
    let close = 0;
    for (let i = 0; i < 300; i++) {
      const from = anywhere(next);
      const far = outlineOf(who, from).map((end) => distance(from, end));
      for (let k = 0; k < 100; k++) {
        const to = { x: next() * 11 - 5.5, d: next() * 16 - 0.6 };
        if (!isOnFloor(to)) continue;
        const turn = Math.atan2(to.x - from.x, to.d - from.d) / (Math.PI * 2);
        const ray = Math.floor((turn + 1) * RAYS) % RAYS;
        const pair = [far[ray], far[(ray + 1) % RAYS]];
        const gap = distance(from, to);
        const isInside = gap < Math.min(...pair) - edge;
        const isOutside = gap > Math.max(...pair) + edge;
        if (!isInside && !isOutside) {
          close++;
          continue;
        }
        asked++;
        if (canReach(who, from, to) === isInside) right++;
      }
    }
    expect(
      right >= asked * 0.999,
      `${STAFF[who].name}: the coloured area is what the elf reaches: ${right} of ${asked} spots (${close} more too close to its edge to tell)`,
    );
  }
}

type OldPlan = {
  version: string;
  saved: unknown;
  wanted: { end: Point; flag: Point | null; isAtEnd: boolean; isUsed: boolean }[];
};

/**
 * old-plans.json was written by the code of the older versions themselves. "first", "patched" and "drawn" are three
 * versions from before there were checkpoints. All of them saved a drawn line for each elf.
 */
export function oldPlans(expect: Expect, plans: OldPlan[]): void {
  for (const version of new Set(plans.map((one) => one.version))) {
    let orders = 0;
    let good = 0;
    let flags = 0;
    let keptFlags = 0;
    let furthest = 0;
    for (const { saved, wanted } of plans.filter((one) => one.version === version)) {
      const plan: Plan = readPlan(saved);
      wanted.forEach(({ end, flag, isAtEnd, isUsed }, who) => {
        const { stops } = plan[who];
        if (!isUsed) return;
        orders++;
        const last = stops[stops.length - 1];
        if (!last) return;
        furthest = Math.max(furthest, distance(last, end));
        const waiting = stops.filter((stop) => stop.waits);
        if (waiting.length === (flag ? 1 : 0)) good++;
        if (!flag) return;
        flags++;
        const place = waiting[0] ?? { x: 99, d: 99 };
        furthest = Math.max(furthest, distance(place, isAtEnd ? end : flag));
        if (stops.length === (isAtEnd ? 1 : 2)) keptFlags++;
      });
      const again = readPlan(JSON.parse(JSON.stringify(plan)));
      if (JSON.stringify(again) !== JSON.stringify(plan)) good = -1;
    }
    expect(
      good === orders && flags === keptFlags && furthest < 0.05,
      `plans saved by the "${version}" version open: ${good} of ${orders} orders, ${keptFlags} of ${flags} flags, at most ${(furthest * 100).toFixed(1)} cm away`,
    );
  }
}
