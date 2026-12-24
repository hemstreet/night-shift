// Plans saved before there were checkpoints: a drawn line for each elf, and perhaps one flag on it.
import { STARTS, distance, isClear, isFree, type Point } from './room.ts';
import { lengthOf, pointAlong, settle, snap } from './route.ts';

const LONGEST = 27;
const LEAST_SPACE = 0.3;
/** A flag this close to the end of its line meant: walk there and wait. */
const AT_THE_END = 0.3;

type OldOrder = { line: Point[]; waitAt: number | null };

const isPoint = (value: unknown): value is Point => {
  const point = value as Point;
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.d);
};

function isWalkable(line: Point[], who: number): boolean {
  if (line.length < 2 || line.length > 200 || lengthOf(line) > LONGEST) return false;
  if (distance(line[0], STARTS[who]) > 0.1) return false;
  return line.every((point, i) => {
    if (!isFree(point, LEAST_SPACE)) return false;
    return i === 0 || isClear(line[i - 1], point, LEAST_SPACE);
  });
}

/** The place of the flag and the end of the line, as checkpoints. Nothing if the line is damaged. */
export function readOldOrder(raw: unknown, who: number): (Point & { waits: boolean })[] {
  const order = raw as OldOrder | null;
  if (!order || !Array.isArray(order.line) || !order.line.every(isPoint)) return [];
  const line = order.line.map(snap);
  if (!isWalkable(line, who)) return [];
  const length = lengthOf(line);
  const end = settle(line[line.length - 1]);
  if (!Number.isFinite(order.waitAt)) return [{ ...end, waits: false }];
  const waitAt = Math.max(0.4, order.waitAt!);
  if (waitAt > length - AT_THE_END) return [{ ...end, waits: true }];
  return [
    { ...settle(pointAlong(line, waitAt)), waits: true },
    { ...end, waits: false },
  ];
}
