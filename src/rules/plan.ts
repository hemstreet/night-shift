// A plan: for each elf, up to four checkpoints. The elf always takes the fastest way from one to the next.
import { STARTS, type Point } from './room.ts';
import { distance } from './room.ts';
import { lengthOf, settle } from './route.ts';
import { STAFF } from './staff.ts';
import { fastestWay } from './ways.ts';
import { readOldOrder } from './old-plans.ts';

export type Stop = Point & {
  /** The elf waits here until the player presses GO. */
  waits: boolean;
};

/**
 * Never changed in place: every edit makes a new one, so its route has to be worked out only once.
 * It belongs to one elf. Two elves must not share one, because they start in different places.
 */
export type Order = { stops: Stop[] };

export type Plan = Order[];

export const MOST_STOPS = 4;

export const emptyPlan = (): Plan => STARTS.map(() => ({ stops: [] }));

/** The whole walk, and how many metres along it each checkpoint lies. */
export type Route = { points: Point[]; at: number[] };

const known = new WeakMap<Order, Route>();

/** Where an elf really walks. The rules, the picture and every number on the plan use this one. */
export function routeOf(order: Order, who: number): Route {
  const found = known.get(order);
  if (found) return found;
  const points: Point[] = [STARTS[who]];
  const at: number[] = [];
  for (const { x, d } of order.stops) {
    const leg = fastestWay(points[points.length - 1], { x, d });
    points.push(...leg.slice(1));
    at.push(lengthOf(points));
  }
  const route = { points, at };
  known.set(order, route);
  return route;
}

/** The next checkpoint, from this one on, where the elf stands still: it waits there, or it is the last. */
export function nextStand(order: Order, from: number): number {
  const waiting = order.stops.findIndex((stop, i) => i >= from && stop.waits);
  return waiting < 0 ? order.stops.length - 1 : waiting;
}

/** Every checkpoint where the elf stands still. */
export const standsOf = (order: Order): number[] =>
  order.stops.map((_, i) => i).filter((i) => order.stops[i].waits || i === order.stops.length - 1);

/** Seconds of walking to a checkpoint: since the first GO, or since the GO that sent the elf on. */
export function arrivalAt(order: Order, who: number, stop: number) {
  const { at } = routeOf(order, who);
  let before = stop - 1;
  while (before >= 0 && !order.stops[before].waits) before--;
  const walked = before < 0 ? at[stop] : at[stop] - at[before];
  return { seconds: walked / STAFF[who].speed, isAfterGo: before >= 0 };
}

/** Where an elf ends up if everything goes well. */
export const postOf = (order: Order, who: number): Point => order.stops.at(-1) ?? STARTS[who];

const isStop = (value: unknown): value is Stop => {
  const stop = value as Stop;
  return !!stop && Number.isFinite(stop.x) && Number.isFinite(stop.d);
};

function readOrder(raw: unknown, who: number): Order {
  const order = raw as Partial<Order> | null;
  if (!order || !Array.isArray(order.stops)) return { stops: readOldOrder(raw, who) };
  if (order.stops.length > MOST_STOPS || !order.stops.every(isStop)) return { stops: [] };
  const stops = order.stops.map((stop) => ({ ...settle(stop), waits: stop.waits === true }));
  // A place far outside the room was damaged, not planned.
  const isSame = stops.every((stop, i) => distance(stop, order.stops![i]) < 0.1);
  return { stops: isSame ? stops : [] };
}

/** Whatever was stored, made safe. A damaged order is dropped; the others are kept. */
export function readPlan(raw: unknown): Plan {
  return STARTS.map((_, who) => readOrder(Array.isArray(raw) ? raw[who] : null, who));
}
