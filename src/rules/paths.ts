// A short way round the pallets for a crowd, searched on a grid of 30 cm. Elves use ways.ts, which is exact.
import { distance, isClear, isFree, pushFree, type Point } from './room.ts';

const CELL = 0.3;
const COLUMNS = 37;
const ROWS = 60;
const LEFT = -5.4;
const NEAR = -0.75;

const STEPS = [
  { column: 1, row: 0, cost: 1 },
  { column: -1, row: 0, cost: 1 },
  { column: 0, row: 1, cost: 1 },
  { column: 0, row: -1, cost: 1 },
  { column: 1, row: 1, cost: 1.4142 },
  { column: 1, row: -1, cost: 1.4142 },
  { column: -1, row: 1, cost: 1.4142 },
  { column: -1, row: -1, cost: 1.4142 },
];

const freeCells = new Map<number, Uint8Array>();

function centre(cell: number): Point {
  return { x: LEFT + (cell % COLUMNS) * CELL, d: NEAR + Math.floor(cell / COLUMNS) * CELL };
}

function cellsFor(radius: number): Uint8Array {
  const known = freeCells.get(radius);
  if (known) return known;
  const cells = new Uint8Array(COLUMNS * ROWS);
  for (let cell = 0; cell < cells.length; cell++) {
    cells[cell] = isFree(centre(cell), radius) ? 1 : 0;
  }
  freeCells.set(radius, cells);
  return cells;
}

/** The free cell closest to a point that can be walked to in a straight line. */
function cellNear(point: Point, radius: number, free: Uint8Array): number {
  let best = -1;
  let bestDistance = Infinity;
  for (let cell = 0; cell < free.length; cell++) {
    if (!free[cell]) continue;
    const gap = distance(centre(cell), point);
    if (gap >= bestDistance || gap > 1.5) continue;
    if (!isClear(point, centre(cell), radius)) continue;
    best = cell;
    bestDistance = gap;
  }
  return best;
}

/** Drops every corner that can be cut without touching anything. */
export function pullTight(points: Point[], radius: number): Point[] {
  const tight = [points[0]];
  let from = 0;
  while (from < points.length - 1) {
    let to = points.length - 1;
    while (to > from + 1 && !isClear(points[from], points[to], radius)) to--;
    tight.push(points[to]);
    from = to;
  }
  return tight;
}

/** A walk between two points that touches nothing, about as short as it can be. Both ends are included. */
export function findPath(from: Point, to: Point, radius: number): Point[] {
  const start = pushFree(from, radius);
  const end = pushFree(to, radius);
  if (isClear(start, end, radius)) return [start, end];
  const free = cellsFor(radius);
  const startCell = cellNear(start, radius, free);
  const endCell = cellNear(end, radius, free);
  if (startCell < 0 || endCell < 0) return [start];

  const cost = new Float64Array(free.length).fill(Infinity);
  const cameFrom = new Int32Array(free.length).fill(-1);
  const open = [startCell];
  cost[startCell] = 0;
  const goal = centre(endCell);
  const guess = (cell: number) => cost[cell] + distance(centre(cell), goal) / CELL;
  while (open.length) {
    let pick = 0;
    for (let i = 1; i < open.length; i++) {
      if (guess(open[i]) < guess(open[pick])) pick = i;
    }
    const cell = open[pick];
    open[pick] = open[open.length - 1];
    open.pop();
    if (cell === endCell) break;
    for (const step of STEPS) {
      const column = (cell % COLUMNS) + step.column;
      const row = Math.floor(cell / COLUMNS) + step.row;
      if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS) continue;
      const next = row * COLUMNS + column;
      const total = cost[cell] + step.cost;
      if (!free[next] || total >= cost[next]) continue;
      if (!isClear(centre(cell), centre(next), radius)) continue;
      if (cost[next] === Infinity) open.push(next);
      cost[next] = total;
      cameFrom[next] = cell;
    }
  }
  if (cost[endCell] === Infinity) return [start];
  const cells: Point[] = [end];
  for (let cell = endCell; cell >= 0; cell = cameFrom[cell]) cells.push(centre(cell));
  cells.push(start);
  return pullTight(cells.reverse(), radius);
}
