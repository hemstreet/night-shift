// What a finger on the room most likely means: a checkpoint, an elf, or the way between two checkpoints.
import { nextStand, routeOf, type Order, type Plan } from '../rules/plan.ts';
import { STARTS, type Point } from '../rules/room.ts';
import { nearestOn, pointAlong } from '../rules/route.ts';
import { CLOTH, FLAG_ASIDE, POLE } from '../view/plan-lines.ts';
import type { PagePoint, Stage } from '../view/stage.ts';

export type Grip =
  | { what: 'stop'; who: number; stop: number; at: Point }
  | { what: 'elf'; who: number; at: Point }
  /** A new checkpoint would come before the one with this number. */
  | { what: 'way'; who: number; before: number; at: Point };

/** Pixels. A finger needs a target 44 across, so nothing here is below 22. */
const NEAR_STOP = 28;
const NEAR_FLAG = 22;
/** A finger this close to the dot means that dot, whatever stands around it. */
const ON_DOT = 14;
/** To take a checkpoint away, on its neighbour or its elf. */
const NEAR_TARGET = 22;
const NEAR_ELF = 36;
/** Starting a drag beside an elf without orders is enough, if nothing else is there. */
const AROUND_ELF = 72;
const NEAR_WAY = 22;
/** A tap on a way must be meant: beside it is floor. */
const TAP_WAY = 14;
/** Where two are about equally close, the elf used last wins. */
const TIE = 8;
const TALL = 1.3;

export const apart = (a: PagePoint, b: PagePoint): number =>
  Math.hypot(a.left - b.left, a.top - b.top);

/** Pixels from a finger to somebody standing at a place: from the feet to the hat, whatever is nearest. */
function gapToBody(stage: Stage, spot: PagePoint, at: Point): number {
  const feet = stage.toScreen(at, 0);
  const head = stage.toScreen(at, TALL);
  const top = Math.max(head.top, Math.min(feet.top, spot.top));
  return apart(spot, { left: feet.left, top });
}

function gapToStop(stage: Stage, spot: PagePoint, order: Order, stop: number): number {
  const at = order.stops[stop];
  const isStanding = nextStand(order, stop) === stop;
  return isStanding ? gapToBody(stage, spot, at) : apart(spot, stage.toScreen(at));
}

/** Pixels from a finger to the flag beside a checkpoint: nothing anywhere on the cloth. */
function gapToFlag(stage: Stage, spot: PagePoint, { x, d }: Point): number {
  const pole = x + FLAG_ASIDE;
  const { left, top } = stage.toScreen({ x: pole, d }, POLE);
  const foot = stage.toScreen({ x: pole, d });
  const corner = { x: pole + CLOTH.width, d };
  const { left: right, top: bottom } = stage.toScreen(corner, CLOTH.middle - CLOTH.height / 2);
  const toCloth = apart(spot, {
    left: Math.max(left, Math.min(right, spot.left)),
    top: Math.max(top, Math.min(bottom, spot.top)),
  });
  const toPole = apart(spot, {
    left: foot.left,
    top: Math.max(top, Math.min(foot.top, spot.top)),
  });
  return Math.min(toCloth, toPole);
}

/** The dot itself comes first, then the cloth of a flag, then whatever is nearest. Smaller is better. */
function rankOf(gap: number, toDot: number, toFlag: number): number {
  if (toDot <= ON_DOT) return toDot - NEAR_STOP * 2;
  if (toFlag === 0) return -NEAR_STOP;
  return Math.min(gap, toFlag);
}

/** Whether a finger that holds one checkpoint is on top of its own elf, or of the checkpoint before or after. */
export function isOnTarget(
  stage: Stage,
  spot: PagePoint,
  order: Order,
  who: number,
  held: number,
): boolean {
  if (gapToBody(stage, spot, STARTS[who]) <= NEAR_TARGET) return true;
  const neighbours = [held - 1, held + 1].filter((stop) => !!order.stops[stop]);
  return neighbours.some((stop) => gapToStop(stage, spot, order, stop) <= NEAR_TARGET);
}

function nearestStop(stage: Stage, spot: PagePoint, plan: Plan, last: number | null) {
  let best: { grip: Grip; rank: number } | null = null;
  let least = Infinity;
  plan.forEach((order, who) =>
    order.stops.forEach(({ x, d, waits }, stop) => {
      const gap = gapToStop(stage, spot, order, stop);
      const toFlag = waits ? gapToFlag(stage, spot, { x, d }) : Infinity;
      const rank = rankOf(gap, apart(spot, stage.toScreen({ x, d })), toFlag);
      const weighed = rank - (who === last ? TIE : 0);
      if ((gap > NEAR_STOP && toFlag > NEAR_FLAG) || weighed >= least) return;
      least = weighed;
      best = { grip: { what: 'stop', who, stop, at: { x, d } }, rank };
    }),
  );
  return best as { grip: Grip; rank: number } | null;
}

function nearestElf(stage: Stage, spot: PagePoint, within: number) {
  let best: { grip: Grip; gap: number } | null = null;
  STARTS.forEach((at, who) => {
    const gap = gapToBody(stage, spot, at);
    if (gap > within || (best && gap >= best.gap)) return;
    best = { grip: { what: 'elf', who, at }, gap };
  });
  return best as { grip: Grip; gap: number } | null;
}

function nearestWay(
  stage: Stage,
  spot: PagePoint,
  plan: Plan,
  last: number | null,
  within: number,
  onlyLast: boolean,
) {
  const floor = stage.toFloor(spot.left, spot.top);
  let best: Grip | null = null;
  let least = Infinity;
  plan.forEach((order, who) => {
    const { points, at } = routeOf(order, who);
    if (points.length < 2 || (onlyLast && who !== last)) return;
    const { along } = nearestOn(points, floor);
    const place = pointAlong(points, along);
    const gap = apart(spot, stage.toScreen(place));
    const weighed = gap - (who === last ? TIE : 0);
    if (gap > within || weighed >= least) return;
    least = weighed;
    const before = at.findIndex((metres) => metres >= along - 1e-6);
    best = { what: 'way', who, before: before < 0 ? at.length - 1 : before, at: place };
  });
  return best as Grip | null;
}

/** A checkpoint or an elf right under the finger, then a way, then an elf that is merely close. */
export function gripAt(
  stage: Stage,
  spot: PagePoint,
  plan: Plan,
  last: number | null,
  isTap: boolean,
): Grip | null {
  const stop = nearestStop(stage, spot, plan, last);
  const elf = nearestElf(stage, spot, NEAR_ELF);
  if (stop && (!elf || stop.rank <= elf.gap)) return stop.grip;
  if (elf) return elf.grip;
  // A tap on the floor is for the elf used last, so another elf's way across it is only floor.
  const isForLast = isTap && last !== null;
  const way = nearestWay(stage, spot, plan, last, isTap ? TAP_WAY : NEAR_WAY, isForLast);
  if (way || isTap) return way;
  // A drag from an elf starts it afresh. With orders to lose, the finger must be on the elf itself.
  const around = nearestElf(stage, spot, AROUND_ELF)?.grip;
  return around && !plan[around.who].stops.length ? around : null;
}
