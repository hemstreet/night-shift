// Measuring lines on the floor, and finding places where an elf can stand.
import { distance, isFree, pushFree, type Point } from './room.ts';

export const ELF_RADIUS = 0.36;
/** What a walk needs. A little less than an elf's own size, because places are rounded to a grid. */
export const CLEARANCE = 0.34;
const GRID = 64;

/** Everything is kept on a fine grid, so a saved plan is exactly the plan that was played. */
export const snap = (point: Point): Point => ({
  x: Math.round(point.x * GRID) / GRID,
  d: Math.round(point.d * GRID) / GRID,
});

/** The nearest place where an elf can stand. A place that is already good stays exactly where it is. */
export function settle(point: Point): Point {
  const spot = snap(point);
  return isFree(spot, CLEARANCE) ? spot : snap(pushFree(point, ELF_RADIUS));
}

export function lengthOf(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}

/** The spot this many metres along a line. */
export function pointAlong(points: Point[], metres: number): Point {
  let left = metres;
  for (let i = 1; i < points.length; i++) {
    const leg = distance(points[i - 1], points[i]);
    if (left <= leg && leg > 0) {
      const share = Math.max(0, left / leg);
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * share,
        d: points[i - 1].d + (points[i].d - points[i - 1].d) * share,
      };
    }
    left -= leg;
  }
  return points[points.length - 1];
}

/** Closest place on a line: how far along it is, and how far away. */
export function nearestOn(points: Point[], spot: Point): { along: number; gap: number } {
  let best = { along: 0, gap: distance(points[0], spot) };
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1];
    const to = points[i];
    const leg = distance(from, to);
    if (leg === 0) continue;
    const dot = (spot.x - from.x) * (to.x - from.x) + (spot.d - from.d) * (to.d - from.d);
    const share = Math.max(0, Math.min(1, dot / (leg * leg)));
    const at = { x: from.x + (to.x - from.x) * share, d: from.d + (to.d - from.d) * share };
    const gap = distance(at, spot);
    if (gap < best.gap) best = { along: walked + leg * share, gap };
    walked += leg;
  }
  return best;
}
