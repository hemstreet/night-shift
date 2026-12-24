// The loading dock as the rules see it: a floor, doors, ways out, and stacks of pallets nobody has signed for.
// x runs across the picture, d runs away from the camera. The far walls stand at 45 degrees to both.

export type Point = { x: number; d: number };

export type Door = Point & { name: string; facingX: number; facingD: number };

/** A stack of pallets, turned 45 degrees like the walls. Lengths are half sizes. */
export type Stack = Point & { alongHalf: number; acrossHalf: number; height: number };

const HALF_ROOT = 0.70710678;

/** No job uses door C yet: it is drawn, but never opens. */
export const DOORS: Door[] = [
  { name: 'A', x: -3, d: 12.3, facingX: HALF_ROOT, facingD: -HALF_ROOT },
  { name: 'B', x: 3.7, d: 14.8, facingX: -HALF_ROOT, facingD: -HALF_ROOT },
  { name: 'C', x: 5.4, d: 10.6, facingX: -HALF_ROOT, facingD: -HALF_ROOT },
];

export const EXITS: Point[] = [
  { x: -3.7, d: 0.6 },
  { x: 5.1, d: 5.2 },
];

export const STACKS: Stack[] = [
  { x: -0.7, d: 9.2, alongHalf: 0.65, acrossHalf: 1.15, height: 1.25 },
  { x: 2, d: 6, alongHalf: 1.1, acrossHalf: 0.65, height: 1.25 },
  { x: -1.5, d: 4.1, alongHalf: 0.65, acrossHalf: 0.8, height: 1.25 },
];

/** Where the three elves stand before anybody has a plan. */
export const STARTS: Point[] = [
  { x: 1.1, d: 0.6 },
  { x: 2.6, d: 2 },
  { x: 4.1, d: 3.6 },
];

/** Each edge of the floor as a line: points inside have x * normalX + d * normalD + offset above zero. */
const EDGES = [
  { normalX: 1, normalD: 0, offset: 5.3 },
  { normalX: -1, normalD: 0, offset: 5.3 },
  { normalX: HALF_ROOT, normalD: -HALF_ROOT, offset: 15.3 * HALF_ROOT },
  { normalX: -HALF_ROOT, normalD: -HALF_ROOT, offset: 18.5 * HALF_ROOT },
  { normalX: HALF_ROOT, normalD: HALF_ROOT, offset: 3.1 * HALF_ROOT },
  { normalX: -HALF_ROOT, normalD: HALF_ROOT, offset: 1.8 * HALF_ROOT },
  { normalX: 0, normalD: 1, offset: 0.6 },
];

export function distance(a: Point, b: Point): number {
  const x = a.x - b.x;
  const d = a.d - b.d;
  return Math.sqrt(x * x + d * d);
}

/** The same spot measured along and across a stack, from its middle. */
function insideStack(point: Point, stack: Stack) {
  const x = point.x - stack.x;
  const d = point.d - stack.d;
  return { along: (x + d) * HALF_ROOT, across: (d - x) * HALF_ROOT };
}

/** True if this spot is inside the walls. */
export const isOnFloor = (point: Point): boolean =>
  EDGES.every((edge) => edge.normalX * point.x + edge.normalD * point.d + edge.offset >= 0);

/** True if a body of this radius can stand here. */
export function isFree(point: Point, radius: number): boolean {
  for (const edge of EDGES) {
    if (edge.normalX * point.x + edge.normalD * point.d + edge.offset < radius) return false;
  }
  for (const stack of STACKS) {
    const local = insideStack(point, stack);
    const touchesAlong = Math.abs(local.along) < stack.alongHalf + radius;
    const touchesAcross = Math.abs(local.across) < stack.acrossHalf + radius;
    if (touchesAlong && touchesAcross) return false;
  }
  return true;
}

/** The nearest place a body of this radius can stand. */
export function pushFree(point: Point, radius: number): Point {
  let x = point.x;
  let d = point.d;
  const margin = radius + 0.001;
  for (let round = 0; round < 4; round++) {
    for (const stack of STACKS) {
      const local = insideStack({ x, d }, stack);
      const spareAlong = stack.alongHalf + margin - Math.abs(local.along);
      const spareAcross = stack.acrossHalf + margin - Math.abs(local.across);
      if (spareAlong <= 0 || spareAcross <= 0) continue;
      if (spareAlong < spareAcross) {
        const push = local.along < 0 ? -spareAlong : spareAlong;
        x += push * HALF_ROOT;
        d += push * HALF_ROOT;
      } else {
        const push = local.across < 0 ? -spareAcross : spareAcross;
        x -= push * HALF_ROOT;
        d += push * HALF_ROOT;
      }
    }
    for (const edge of EDGES) {
      const gap = edge.normalX * x + edge.normalD * d + edge.offset - margin;
      if (gap >= 0) continue;
      x -= edge.normalX * gap;
      d -= edge.normalD * gap;
    }
  }
  return { x, d };
}

/** True if nothing solid lies between two points on the floor, for a body of this radius. */
export function isClear(from: Point, to: Point, radius: number): boolean {
  for (const stack of STACKS) {
    const a = insideStack(from, stack);
    const b = insideStack(to, stack);
    let enter = 0;
    let leave = 1;
    const axes = [
      { start: a.along, move: b.along - a.along, half: stack.alongHalf + radius },
      { start: a.across, move: b.across - a.across, half: stack.acrossHalf + radius },
    ];
    for (const axis of axes) {
      if (Math.abs(axis.move) < 1e-9) {
        if (Math.abs(axis.start) >= axis.half) leave = -1;
        continue;
      }
      const first = (-axis.half - axis.start) / axis.move;
      const second = (axis.half - axis.start) / axis.move;
      enter = Math.max(enter, Math.min(first, second));
      leave = Math.min(leave, Math.max(first, second));
    }
    if (enter < leave) return false;
  }
  return true;
}
