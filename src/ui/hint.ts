// The only lesson: a finger that shows what to do next, and leaves as soon as the player touches anything.
import { JOBS, wayOf } from '../rules/jobs.ts';
import { isFull } from '../rules/edit.ts';
import { postOf, type Order, type Plan } from '../rules/plan.ts';
import { STARTS, distance, type Point } from '../rules/room.ts';
import { lengthOf, pointAlong } from '../rules/route.ts';
import { STAFF } from '../rules/staff.ts';
import type { Verdict } from '../rules/verdict.ts';
import { fastestWay } from '../rules/ways.ts';
import type { Stage } from '../view/stage.ts';

/** Fair places to stand on the first job. They bring everybody home, and are not the only way. */
export const SHOWN: Point[] = [
  { x: -2, d: 6.7 },
  { x: -4.5, d: 3 },
  { x: 0.9, d: 3.8 },
];

const DRAW_SECONDS = 1.7;
/** Before each drag the finger stays over what to drag. It does not rest at the end: another elf may stand there. */
const REST_SECONDS = 0.7;
/** The job that needs the GO signal. */
const SIGNAL_JOB = 1;
/** A share of the way: early enough to still be in front of everybody. */
const NEXT_PLACE = 0.6;

export type Situation = {
  job: number;
  plan: Plan;
  verdict: Verdict | null;
  /** The elf the player is busy with. */
  busy: number | null;
};

type Move = { spot: Point; isPressed: boolean };
type Lesson = { words: string; move(time: number): Move };

function drawing(line: Point[], time: number): Move {
  const since = (time % (REST_SECONDS + DRAW_SECONDS)) - REST_SECONDS;
  const share = Math.max(0, since / DRAW_SECONDS);
  const eased = share * share * (3 - 2 * share);
  return { spot: pointAlong(line, eased * lengthOf(line)), isPressed: since >= 0 };
}

const tapping = (spot: Point, time: number): Move => ({ spot, isPressed: time % 1.1 < 0.35 });

/** A flag on the last checkpoint only means something once there is a next one. */
const waitsOnlyAtTheEnd = ({ stops }: Order) =>
  stops.length > 0 && stops.findIndex((stop) => stop.waits) === stops.length - 1;

/** Job 1: drag an elf. After a loss, drag the marked checkpoint. */
function dragLesson({ plan, verdict }: Situation): Lesson | null {
  // Where the elf goes was fine; only GO came at the wrong moment.
  if (verdict?.waited !== undefined) return null;
  const who = verdict ? verdict.who : plan.findIndex((order) => !order.stops.length);
  if (who < 0) return null;
  const from = (verdict && plan[who].stops[verdict.stop]) || STARTS[who];
  if (distance(postOf(plan[who], who), SHOWN[who]) < 1.5) return null;
  const line = fastestWay({ x: from.x, d: from.d }, SHOWN[who]);
  return { words: '', move: (time) => drawing(line, time) };
}

/** Job 2, in two taps: wait here, and then go there. */
function signalLesson({ plan, verdict, busy }: Situation): Lesson | null {
  // After a loss the marked checkpoint comes first.
  if (verdict && verdict.who >= 0) return null;
  if (busy !== null && waitsOnlyAtTheEnd(plan[busy]) && !isFull(plan[busy])) {
    const way = wayOf(JOBS[SIGNAL_JOB].crowds[1]);
    const next = pointAlong(way, lengthOf(way) * NEXT_PLACE);
    const words = `Now tap where ${STAFF[busy].name} goes after GO.`;
    return { words, move: (time) => tapping(next, time) };
  }
  if (plan.some((order) => order.stops.some((stop) => stop.waits))) return null;
  const isSent = (order: Order) => order.stops.length > 0;
  const who = busy !== null && isSent(plan[busy]) ? busy : plan.findIndex(isSent);
  if (who < 0) return null;
  const { stops } = plan[who];
  const { name } = STAFF[who];
  // With more than one, a wait at the last leads nowhere.
  const words =
    stops.length > 1
      ? `Tap 1: ${name} waits there for GO.`
      : `Tap where ${name} stands: wait there for GO.`;
  const spot = stops[0];
  return { words, move: (time) => tapping(spot, time) };
}

function lessonFor(now: Situation): Lesson | null {
  if (now.job === 0) return dragLesson(now);
  if (now.job === SIGNAL_JOB) return signalLesson(now);
  return null;
}

export class Hint {
  private finger: HTMLElement;
  private time = 0;

  constructor(finger: HTMLElement) {
    this.finger = finger;
  }

  restart(): void {
    this.time = 0;
  }

  hide(): void {
    this.finger.hidden = true;
  }

  /** What to say while the finger shows it. Often nothing. */
  static words(now: Situation): string {
    return lessonFor(now)?.words ?? '';
  }

  update(now: Situation, stage: Stage, passed: number): void {
    this.time += passed;
    const lesson = lessonFor(now);
    this.finger.hidden = !lesson;
    if (!lesson) return;
    const move = lesson.move(this.time);
    const { left, top } = stage.toScreen(move.spot, 0);
    this.finger.classList.toggle('pressed', move.isPressed);
    this.finger.style.transform = `translate(${left}px, ${top}px)`;
  }
}
