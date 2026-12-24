// The three jobs. Every number that belongs to one job is here.
import { DOORS, EXITS, type Point } from './room.ts';
import { findPath } from './paths.ts';

export type Kind = 'gingerbread' | 'soldier' | 'manager';

export type Crowd = {
  kind: Kind;
  door: number;
  exit: number;
  count: number;
  /** Seconds after GO when the door opens, and how long they keep coming. */
  from: number;
  lasting: number;
};

export type Job = {
  name: string;
  brief: string;
  /** The shift is lost when more than this many have left. */
  mayLeave: number;
  managerHealth: number;
  crowds: Crowd[];
};

export const JOBS: Job[] = [
  {
    name: 'Hold the exit',
    brief: 'Nothing with icing leaves the building.',
    mayLeave: 6,
    managerHealth: 0,
    crowds: [
      { kind: 'gingerbread', door: 0, exit: 0, count: 18, from: 3, lasting: 8 },
      { kind: 'gingerbread', door: 1, exit: 0, count: 18, from: 6, lasting: 8 },
    ],
  },
  {
    name: 'Two deliveries',
    brief: 'Two crowds, two exits, and only three of you.',
    mayLeave: 1,
    managerHealth: 0,
    crowds: [
      { kind: 'soldier', door: 1, exit: 1, count: 5, from: 3, lasting: 6 },
      { kind: 'soldier', door: 0, exit: 0, count: 5, from: 15, lasting: 6 },
    ],
  },
  {
    name: 'Performance review',
    brief: 'The manager blocks whatever he looks at.',
    mayLeave: 3,
    managerHealth: 520,
    crowds: [
      { kind: 'manager', door: 0, exit: 0, count: 1, from: 2, lasting: 0 },
      { kind: 'gingerbread', door: 1, exit: 0, count: 10, from: 8, lasting: 8 },
    ],
  },
];

export const ENEMY_RADIUS = 0.5;

const known = new Map<string, Point[]>();

/** The way a crowd takes from its door to its exit. The plan shows this same line. */
export function wayOf(crowd: Crowd): Point[] {
  const key = `${crowd.door}-${crowd.exit}`;
  const found = known.get(key);
  if (found) return found;
  const door = DOORS[crowd.door];
  const inside = { x: door.x + door.facingX * 1.2, d: door.d + door.facingD * 1.2 };
  const exit = EXITS[crowd.exit];
  const way = [{ x: door.x, d: door.d }, ...findPath(inside, exit, 0.75), exit];
  known.set(key, way);
  return way;
}
