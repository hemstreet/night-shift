// Everything in the picture, put together. It reads a shift and never changes it.
import * as THREE from 'three';
import type { Happening, Shift } from '../rules/shift.ts';
import { pointAlong } from '../rules/route.ts';
import { DOORS, STARTS, distance, type Point } from '../rules/room.ts';
import { MOST_STOPS, routeOf, standsOf, type Order, type Plan } from '../rules/plan.ts';
import { Batch } from './batch.ts';
import { Crew } from './crew.ts';
import { Doors } from './doors.ts';
import { Effects } from './effects.ts';
import { Horde } from './horde.ts';
import { PlanLines } from './plan-lines.ts';
import { Shots } from './shots.ts';
import { Stage } from './stage.ts';
import { buildDock } from './dock.ts';
import { ELF_COLORS } from './models.ts';

const CRUMBS = ['#c0763a', '#fff4e2', '#d8364a', '#9a5a26'];
/** Metres. A shorter way has no room for a handle between its checkpoints. */
const HANDLE_ROOM = 2.2;
const PAINT_CHIPS = ['#a32338', '#232c4a', '#d9a83a'];

/** What went wrong last time, shown on the plan until the next GO. */
export type Marks = {
  falls: { who: number; at: Point }[];
  exits: number[];
};

export type Scene = {
  shift: Shift;
  plan: Plan;
  /** How far between the last two steps of the rules we are, 0 to 1. */
  share: number;
  /** Seconds of game time and of real time since the last picture. */
  passed: number;
  real: number;
  isPlanning: boolean;
  /** The orders under the finger, and the checkpoint it holds (-1: about to be taken away). */
  draft: { who: number; order: Order; stop: number; spot: Point } | null;
  /** The elf whose ring beats, because the player should look at it. */
  pulsing: number | null;
  /** The elf the player is busy with, being read about, used last or blamed. Its reach stands out. */
  busy: number | null;
  marks: Marks | null;
};

export class World {
  readonly stage: Stage;
  readonly faces: string[];
  private doors: Doors;
  private crew: Crew;
  private horde: Horde;
  private shots: Shots;
  private lines: PlanLines;
  private effects: Effects;
  private shadow: Batch;
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas);
    const { scene } = this.stage;
    buildDock(scene);
    this.doors = new Doors(scene);
    const blob = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    const shade = new THREE.MeshBasicMaterial({
      color: '#050608',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadow = new Batch(scene, blob, shade, 100, 1);
    this.crew = new Crew(scene, this.shadow);
    this.horde = new Horde(scene, this.shadow);
    this.shots = new Shots(scene);
    this.lines = new PlanLines(scene);
    this.effects = new Effects(scene);
    this.faces = this.stage.portraits();
  }

  reset(shift: Shift): void {
    this.crew.reset();
    this.shots.reset();
    this.effects.reset();
    this.doors.reset();
    this.doors.showExits(shift.job.crowds.map((crowd) => crowd.exit));
  }

  softer(margins: { top: number; bottom: number }): boolean {
    this.effects.share = 0.5;
    return this.stage.softer(margins);
  }

  /** One thing that happened in the rules. */
  show(event: Happening, shift: Shift): void {
    const { effects, crew } = this;
    switch (event.what) {
      case 'shot':
        crew.kick(event.who);
        this.shots.add(event.who, event.from, event.to, event.hits);
        for (const hit of event.hits) effects.burst(hit.x, 1, -hit.d, 1, CRUMBS, 0.14, 3);
        break;
      case 'throw':
        crew.kick(event.who);
        break;
      case 'blast':
        effects.ring(event.at.x, -event.at.d, 1.9, 0.35, ELF_COLORS[event.who]);
        effects.puff(event.at.x, 0.7, -event.at.d, 0.85, 0.16, '#fff1c4', 0);
        effects.scorch(event.at.x, -event.at.d, 0.9);
        break;
      case 'blocked':
        effects.burst(event.at.x, 1.8, -event.at.d, 3, ['#ffe9a0', '#ffffff'], 0.12, 5);
        break;
      case 'crumbled': {
        const isManager = event.kind === 'manager';
        const colors = event.kind === 'gingerbread' ? CRUMBS : PAINT_CHIPS;
        const count = isManager ? 80 : event.kind === 'soldier' ? 18 : 9;
        effects.burst(
          event.at.x,
          0.9,
          -event.at.d,
          count,
          colors,
          isManager ? 0.4 : 0.24,
          isManager ? 10 : 5,
        );
        if (isManager) effects.ring(event.at.x, -event.at.d, 6, 0.8, '#ffc928');
        break;
      }
      case 'hat':
        crew.bounce(event.who, 1.3);
        effects.ring(event.at.x, -event.at.d, 2.2, 0.35, '#ffcf1f');
        effects.burst(event.at.x, 2.2, -event.at.d, 16, ['#ffcf1f', '#ffe98a'], 0.24, 7);
        break;
      case 'fell':
        effects.ring(event.at.x, -event.at.d, 2.8, 0.5, '#ff2a40');
        effects.burst(event.at.x, 1, -event.at.d, 24, [ELF_COLORS[event.who], '#ffffff'], 0.24, 7);
        break;
      case 'left':
        this.alarmNear(event.at, shift);
        break;
      case 'warning':
        this.doors.rattle(event.door);
        break;
      case 'door':
        this.doors.open(event.door, this.openFor(event.door, shift));
        this.dustAt(event.door);
        break;
      case 'stamp':
        effects.ring(event.at.x, -event.at.d, 1.5, 0.35, '#ff2a40');
        effects.scorch(event.at.x, -event.at.d, 0.9);
        break;
      case 'paperwork':
        effects.burst(event.at.x, 3, -event.at.d, 14, ['#fbf7ea', '#ffffff'], 0.3, 4);
        break;
      case 'released':
        crew.bounce(event.who, 0.9);
        break;
    }
  }

  private alarmNear(at: Point, shift: Shift): void {
    const exit = shift.job.crowds.some((crowd) => crowd.exit === 1) && at.x > 0 ? 1 : 0;
    this.doors.alarm(exit);
    this.effects.ring(at.x, -at.d, 1.9, 0.4, '#ff3b20');
  }

  private openFor(door: number, shift: Shift): number {
    const crowds = shift.job.crowds.filter((crowd) => crowd.door === door);
    return Math.max(...crowds.map((crowd) => crowd.lasting)) + 1.6;
  }

  private dustAt(door: number): void {
    const { x, d, facingX, facingD } = DOORS[door];
    this.effects.burst(x + facingX, 0.4, -(d + facingD), 12, ['#a3aaad', '#d7a21f'], 0.16, 4);
  }

  draw(scene: Scene): void {
    this.time += scene.isPlanning ? scene.real : scene.passed;
    const { shift, share, passed, real } = scene;
    const moved = scene.isPlanning ? real : passed;
    this.shadow.begin();
    this.crew.begin();
    this.lines.begin();
    this.doors.draw(this.time, moved);
    if (scene.isPlanning) this.drawPlan(scene);
    else this.drawWatching(scene);
    const grabbed = scene.draft ? scene.draft.who : (scene.pulsing ?? -1);
    this.crew.draw(shift, share, this.time, moved, scene.isPlanning ? grabbed : -1);
    this.horde.draw(shift, share, this.time);
    this.shots.draw(shift, share, moved);
    this.effects.draw(moved);
    this.lines.end();
    this.crew.end();
    this.shadow.end();
    this.stage.render();
  }

  private drawPlan({ shift, plan, draft, marks, busy }: Scene): void {
    this.lines.drawWays(shift.job, this.time);
    const isStarted = !!draft || plan.some((order) => order.stops.length > 0);
    plan.forEach((saved, who) => {
      const isMine = draft?.who === who;
      const order = isMine ? draft.order : saved;
      const { stops } = order;
      const { points, at } = routeOf(order, who);
      const strength = draft && !isMine ? 0.45 : 1;
      this.lines.drawLine(who, { points, spots: stops, strength }, this.time);
      const stands = standsOf(order);
      for (const stop of stands) {
        this.crew.addGhost(who, stops[stop], headingAt(points, at[stop]), strength);
      }
      const isStrong = isMine || (!draft && busy === who);
      // An elf that stays put is part of the plan too, once there is one.
      if (!stops.length && !isStrong && !isStarted) {
        this.lines.drawReach(who, [], 0);
        return;
      }
      let places: Point[] = stands.map((stop) => stops[stop]);
      if (isMine && draft.stop >= 0) places = [stops[draft.stop]];
      else if (!places.length) places = [STARTS[who]];
      // Every later place of every elf is too much to read, so only those of the elf that counts.
      else if (busy !== null && !isStrong) places = places.slice(0, 1);
      const reach = isStrong ? 1 : draft || busy !== null ? 0 : 0.35;
      this.lines.drawReach(who, places, reach);
    });
    if (draft && draft.stop < 0) this.lines.drawCross(draft.spot, null);
    else if (draft) this.lines.drawLanding(draft.order.stops[draft.stop], draft.who);
    if (!draft && busy !== null) this.drawHandles(plan[busy], busy);
    if (!marks) return;
    for (const { who, at } of marks.falls) {
      this.lines.drawCross(at, who);
      this.crew.addLostHat(at);
    }
    for (const exit of marks.exits) this.lines.drawEscape(exit);
  }

  /** Only for the elf the player is busy with, and only while it can still have another checkpoint. */
  private drawHandles(order: Order, who: number): void {
    if (order.stops.length >= MOST_STOPS) return;
    const { points, at } = routeOf(order, who);
    at.forEach((end, i) => {
      const from = i ? at[i - 1] : 0;
      if (end - from < HANDLE_ROOM) return;
      this.lines.drawHandle(pointAlong(points, (from + end) / 2), who);
    });
  }

  /** While watching, what is left of each line stays faintly on the floor. */
  private drawWatching({ shift, plan }: Scene): void {
    plan.forEach((order, who) => {
      const worker = shift.workers[who];
      const isMoving = worker.doing === 'walking' || worker.doing === 'waiting';
      const points = isMoving ? restOf(worker.route.points, worker.walked) : [];
      const isAhead = (i: number) => i >= worker.stop || worker.route.at[i] > worker.walked;
      const spots = order.stops.filter((_, i) => isAhead(i));
      this.lines.drawLine(who, { points, spots, strength: 0.5 }, this.time);
      const isStanding = worker.doing === 'holding' || worker.doing === 'waiting';
      this.lines.drawReach(who, isStanding ? [worker.at] : [], 0);
    });
  }
}

/** Which way an elf faces after walking this far. */
function headingAt(line: Point[], metres: number): Point {
  const before = pointAlong(line, Math.max(0, metres - 0.5));
  const end = pointAlong(line, metres);
  return { x: end.x - before.x, d: end.d - before.d };
}

function restOf(line: Point[], walked: number): Point[] {
  let along = 0;
  const rest = [pointAlong(line, walked)];
  for (let i = 1; i < line.length; i++) {
    along += distance(line[i - 1], line[i]);
    if (along > walked + 0.05) rest.push(line[i]);
  }
  return rest;
}
