// The fastest walk for an elf between two spots. Worked out exactly: round the corners of the pallets and nowhere else.
import { STACKS, distance, isClear, isFree, type Point } from './room.ts';
import { CLEARANCE } from './route.ts';

const HALF_ROOT = 0.70710678;
/** Corners lie a hair outside the pallets, so a walk along one side does not touch it. */
const OUTSIDE = CLEARANCE + 0.0001;

function cornersOf(stack: (typeof STACKS)[number]): Point[] {
  const corners: Point[] = [];
  for (const alongSide of [-1, 1]) {
    for (const acrossSide of [-1, 1]) {
      const along = alongSide * (stack.alongHalf + OUTSIDE);
      const across = acrossSide * (stack.acrossHalf + OUTSIDE);
      corners.push({
        x: stack.x + (along - across) * HALF_ROOT,
        d: stack.d + (along + across) * HALF_ROOT,
      });
    }
  }
  return corners;
}

const CORNERS = STACKS.flatMap(cornersOf).filter((corner) => isFree(corner, CLEARANCE));

const isOpen = (from: Point, to: Point) => isClear(from, to, CLEARANCE);

/** For each corner, the other corners that can be seen from it. */
const NEIGHBOURS = CORNERS.map((corner) =>
  CORNERS.map((_, other) => other).filter((other) => isOpen(corner, CORNERS[other])),
);

/** The shortest walk, both ends included. Both ends must be places where an elf can stand. */
export function fastestWay(from: Point, to: Point): Point[] {
  if (isOpen(from, to)) return [from, to];
  const cost = CORNERS.map((corner) => (isOpen(from, corner) ? distance(from, corner) : Infinity));
  const cameFrom = CORNERS.map(() => -1);
  const isDone = CORNERS.map(() => false);
  for (;;) {
    let nearest = -1;
    for (let i = 0; i < CORNERS.length; i++) {
      if (isDone[i] || cost[i] === Infinity) continue;
      if (nearest < 0 || cost[i] < cost[nearest]) nearest = i;
    }
    if (nearest < 0) break;
    isDone[nearest] = true;
    for (const next of NEIGHBOURS[nearest]) {
      const total = cost[nearest] + distance(CORNERS[nearest], CORNERS[next]);
      if (total >= cost[next]) continue;
      cost[next] = total;
      cameFrom[next] = nearest;
    }
  }
  let last = -1;
  let least = Infinity;
  CORNERS.forEach((corner, i) => {
    if (!isOpen(corner, to)) return;
    const total = cost[i] + distance(corner, to);
    if (total >= least) return;
    least = total;
    last = i;
  });
  const way = [to];
  for (let i = last; i >= 0; i = cameFrom[i]) way.unshift(CORNERS[i]);
  way.unshift(from);
  return way;
}
