// The outline of what an elf reaches from one spot, with the shadows of the pallets cut out. The plan draws exactly this.
import { isOnFloor, type Point } from './room.ts';
import { canReach } from './shooting.ts';
import { STAFF } from './staff.ts';

export const RAYS = 72;

function furthest(who: number, from: Point, angle: number): Point {
  const x = Math.sin(angle);
  const d = Math.cos(angle);
  const spot = (metres: number) => ({ x: from.x + x * metres, d: from.d + d * metres });
  const isGood = (metres: number) => {
    const end = spot(metres);
    return isOnFloor(end) && canReach(who, from, end);
  };
  // A hair less than the range, so rounding never makes the very edge count as too far.
  const range = STAFF[who].range - 1e-6;
  if (isGood(range)) return spot(range);
  let near = 0;
  let far = range;
  for (let round = 0; round < 8; round++) {
    const middle = (near + far) / 2;
    if (isGood(middle)) near = middle;
    else far = middle;
  }
  return spot(near);
}

export const outlineOf = (who: number, from: Point): Point[] =>
  Array.from({ length: RAYS }, (_, i) => furthest(who, from, (i / RAYS) * Math.PI * 2));
