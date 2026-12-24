// Giving orders with one finger. A new checkpoint from an elf is lifted clear of the finger, so it stays in sight.
// Anything that is already on the plan stays exactly as far from the finger as it was when it was touched.
import {
  added,
  inserted,
  isFull,
  isOnNeighbour,
  moved,
  removed,
  sentTo,
  toggled,
} from '../rules/edit.ts';
import { routeOf, type Order, type Plan } from '../rules/plan.ts';
import { isOnFloor, type Point } from '../rules/room.ts';
import { lengthOf } from '../rules/route.ts';
import type { PagePoint, Stage } from '../view/stage.ts';
import { apart, gripAt, isOnTarget, type Grip } from './grips.ts';

/** Pixels. A finger that wanders less than this is tapping. */
const MOVED = 10;
/** A drag from an elf throws its old orders away, so it takes more than a slip. */
const PULLED = 28;
/** How far above the finger a new checkpoint ends up, and how far from its start the finger is by then. */
export const LIFT = 58;
const EASE = 160;

/** One elf's orders as they would be if the finger were lifted now. */
export type Draft = {
  who: number;
  order: Order;
  /** The checkpoint under the finger. -1 when letting go would take it away. */
  stop: number;
  spot: Point;
  /** A checkpoint that was there before is on the move, so it can also be taken away. */
  isMoving: boolean;
};

type Touch = {
  id: number;
  from: PagePoint;
  now: PagePoint;
  grip: Grip | null;
  /** Where the thing under the finger is on the page, compared with the finger. */
  offset: PagePoint;
  isDragging: boolean;
  draft: Draft | null;
};

export type PencilEvents = {
  isAllowed(): boolean;
  plan(): Plan;
  /** The elf the player is busy with: a tap on the floor is for this one. */
  busyWith(): number | null;
  touched(): void;
  started(who: number): void;
  grew(metres: number): void;
  changed(who: number, order: Order): void;
  refused(): void;
  tappedElf(who: number): void;
};

export class Pencil {
  private touch: Touch | null = null;
  private stage: Stage;
  private events: PencilEvents;
  private box: HTMLElement;

  constructor(surface: HTMLElement, stage: Stage, events: PencilEvents) {
    this.box = surface;
    this.stage = stage;
    this.events = events;
    surface.addEventListener('pointerdown', (event) => this.down(event));
    surface.addEventListener('pointermove', (event) => this.move(event));
    surface.addEventListener('pointerup', (event) => this.up(event));
    surface.addEventListener('pointercancel', (event) => this.isMine(event) && this.cancel());
  }

  get draft(): Draft | null {
    return this.touch?.draft ?? null;
  }

  /** Forgets the drag. The orders stay as they were. */
  cancel(): void {
    this.touch = null;
  }

  private isMine = (event: PointerEvent) => this.touch?.id === event.pointerId;

  private spotOf(event: PointerEvent): PagePoint {
    const box = this.box.getBoundingClientRect();
    return { left: event.clientX - box.left, top: event.clientY - box.top };
  }

  private gripAt(spot: PagePoint, isTap: boolean): Grip | null {
    return gripAt(this.stage, spot, this.events.plan(), this.events.busyWith(), isTap);
  }

  private down(event: PointerEvent): void {
    this.events.touched();
    if (!this.events.isAllowed()) return;
    if (this.touch) {
      // A second finger means the first one was a mistake.
      this.cancel();
      return;
    }
    const spot = this.spotOf(event);
    const grip = this.gripAt(spot, false);
    const anchor = grip ? this.stage.toScreen(grip.at) : spot;
    this.touch = {
      id: event.pointerId,
      from: spot,
      now: spot,
      grip,
      offset: { left: anchor.left - spot.left, top: anchor.top - spot.top },
      isDragging: false,
      draft: null,
    };
    if (grip?.what === 'stop') {
      // Touching a checkpoint is enough to read its time and reach.
      const { who, stop, at } = grip;
      this.touch.draft = { who, order: this.events.plan()[who], stop, spot: at, isMoving: false };
    }
    this.box.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** True while the finger has not got away from where it came down, or is back there: it changes nothing. */
  private isStill({ from, now, grip, isDragging }: Touch): boolean {
    const canLose = grip?.what === 'elf' && this.events.plan()[grip.who].stops.length > 0;
    return apart(from, now) < (canLose && !isDragging ? PULLED : MOVED);
  }

  private move(event: PointerEvent): void {
    if (!this.isMine(event)) return;
    const steps = event.getCoalescedEvents?.() ?? [];
    for (const step of steps.length ? steps : [event]) this.follow(this.spotOf(step));
  }

  private follow(spot: PagePoint): void {
    const touch = this.touch;
    if (!touch) return;
    touch.now = spot;
    const { grip } = touch;
    if (!grip) return;
    if (!touch.isDragging) {
      if (this.isStill(touch)) return;
      if (grip.what === 'way' && isFull(this.events.plan()[grip.who])) {
        this.cancel();
        this.events.refused();
        return;
      }
      touch.isDragging = true;
      this.events.started(grip.who);
    }
    const before = touch.draft ? this.lengthOf(touch.draft) : 0;
    touch.draft = this.draftFor(touch, grip);
    const after = touch.draft ? this.lengthOf(touch.draft) : 0;
    if (Math.floor(after * 2) !== Math.floor(before * 2)) this.events.grew(after);
  }

  private lengthOf = ({ order, who }: Draft) => lengthOf(routeOf(order, who).points);

  /**
   * Always worked out from the orders before the touch. Nothing if letting go would change nothing: the finger is
   * back where it came down, or a new checkpoint would lie on its elf or on the one next to it.
   */
  private draftFor(touch: Touch, grip: Grip): Draft | null {
    const { who } = grip;
    const old = this.events.plan()[who];
    const tip = this.tipOf(touch, grip);
    const floor = this.stage.toFloor(tip.left, tip.top);
    if (grip.what === 'stop') return this.draftOfMove(touch, old, who, grip.stop, floor);
    const stop = grip.what === 'way' ? grip.before : 0;
    const order = grip.what === 'way' ? inserted(old, stop, floor) : sentTo(floor);
    if (this.isStill(touch) || isOnNeighbour(order, who, stop)) return null;
    return { who, order, stop, spot: order.stops[stop], isMoving: false };
  }

  private draftOfMove(touch: Touch, old: Order, who: number, stop: number, floor: Point): Draft {
    const isMoving = true;
    if (this.isStill(touch)) return { who, order: old, stop, spot: old.stops[stop], isMoving };
    const order = moved(old, stop, floor);
    const spot = order.stops[stop];
    const isGone = isOnNeighbour(order, who, stop) || this.isDroppedOn(touch, old, who, stop);
    if (!isGone) return { who, order, stop, spot, isMoving };
    return { who, order: removed(order, stop), stop: -1, spot, isMoving };
  }

  /** People aim with the finger, not with what it holds. It only counts if the finger was not there already. */
  private isDroppedOn({ from, now }: Touch, old: Order, who: number, stop: number): boolean {
    const isOn = (spot: PagePoint) => isOnTarget(this.stage, spot, old, who, stop);
    return isOn(now) && !isOn(from);
  }

  /**
   * A new checkpoint starts at its elf and rises clear of the finger as that gets farther away. It only depends on
   * where the finger is, not on how it got there: back at the start, the checkpoint is back at its elf.
   */
  private tipOf({ from, now, offset }: Touch, grip: Grip): PagePoint {
    if (grip.what !== 'elf') return { left: now.left + offset.left, top: now.top + offset.top };
    // Evenly, so the checkpoint never moves much faster than the finger that aims it.
    const share = Math.min(1, apart(from, now) / EASE);
    return {
      left: now.left + offset.left * (1 - share),
      top: now.top + offset.top * (1 - share) - LIFT * share,
    };
  }

  private up(event: PointerEvent): void {
    if (!this.isMine(event)) return;
    this.follow(this.spotOf(event));
    const { touch } = this;
    if (!touch) return;
    this.touch = null;
    if (!touch.isDragging) {
      if (this.isStill(touch)) this.tap(touch.from);
      return;
    }
    if (touch.draft) this.events.changed(touch.draft.who, touch.draft.order);
  }

  /** On a checkpoint: wait there or not. On a way: a new checkpoint to wait at. On the floor: go there next. */
  private tap(spot: PagePoint): void {
    const plan = this.events.plan();
    const grip = this.gripAt(spot, true);
    if (grip?.what === 'elf') {
      this.events.tappedElf(grip.who);
      return;
    }
    if (grip?.what === 'stop') {
      this.events.changed(grip.who, toggled(plan[grip.who], grip.stop));
      return;
    }
    const who = grip ? grip.who : this.events.busyWith();
    const floor = this.stage.toFloor(spot.left, spot.top);
    if (who === null || (!grip && !isOnFloor(floor))) return;
    if (isFull(plan[who])) {
      this.events.refused();
      return;
    }
    const order = grip ? inserted(plan[who], grip.before, grip.at, true) : added(plan[who], floor);
    const stop = grip ? grip.before : order.stops.length - 1;
    if (isOnNeighbour(order, who, stop)) return;
    this.events.changed(who, order);
  }
}
