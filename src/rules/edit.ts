// Everything a finger can do to one elf's order. Each of these gives a new order and leaves the old one alone.
import { STARTS, distance, type Point } from './room.ts';
import { MOST_STOPS, type Order } from './plan.ts';
import { settle } from './route.ts';

/** Metres. A checkpoint let go this close to its neighbour, or to its elf, is taken away. */
const ON_TOP = 0.7;

export const isFull = (order: Order): boolean => order.stops.length >= MOST_STOPS;

/** One checkpoint, whatever the elf was told before. */
export const sentTo = (spot: Point): Order => ({ stops: [{ ...settle(spot), waits: false }] });

export function moved(order: Order, index: number, spot: Point): Order {
  const stops = order.stops.slice();
  stops[index] = { ...settle(spot), waits: stops[index].waits };
  return { stops };
}

/** A new checkpoint that comes before the one with this number. */
export function inserted(order: Order, index: number, spot: Point, waits = false): Order {
  const stops = order.stops.slice();
  stops.splice(index, 0, { ...settle(spot), waits });
  return { stops };
}

export const added = (order: Order, spot: Point): Order =>
  inserted(order, order.stops.length, spot);

export const removed = (order: Order, index: number): Order => ({
  stops: order.stops.filter((_, i) => i !== index),
});

export function toggled(order: Order, index: number): Order {
  const stops = order.stops.slice();
  stops[index] = { ...stops[index], waits: !stops[index].waits };
  return { stops };
}

/** True if this checkpoint lies on top of the one before or after it, or on its elf. */
export function isOnNeighbour({ stops }: Order, who: number, index: number): boolean {
  const neighbours = [STARTS[who], stops[index - 1], stops[index + 1]];
  return neighbours.some((other) => !!other && distance(other, stops[index]) < ON_TOP);
}
