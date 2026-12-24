// The plan, drawn on the floor: each elf's way, what it can reach from where it will stand, flags, and where the crowds go.
import * as THREE from 'three';
import { EXITS, type Point } from '../rules/room.ts';
import type { Job } from '../rules/jobs.ts';
import { wayOf } from '../rules/jobs.ts';
import { lengthOf, pointAlong } from '../rules/route.ts';
import { MOST_STOPS } from '../rules/plan.ts';
import { RAYS, outlineOf } from '../rules/reach.ts';
import { Batch } from './batch.ts';
import { ELF_COLORS } from './models.ts';

const MOST_POINTS = 420;
/** A flag stands this far beside the elf that will wait there, so neither hides the other. */
export const FLAG_ASIDE = 0.75;
/** Metres. The cloth hangs from the top of the pole, to the right. A finger is measured against the same numbers. */
export const POLE = 1.9;
export const CLOTH = { width: 0.95, height: 0.6, middle: 1.6 };
/** Wide enough to stick out on both sides of a thumb. */
const LANDING = 1.15;
/** The handle in the middle of a way. */
const HANDLE = 0.13;

const see = (color: THREE.Color | string, opacity: number) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

/** A flat strip along a line of points, refilled whenever the line changes. */
class Ribbon {
  readonly material: THREE.MeshBasicMaterial;
  private mesh: THREE.Mesh;
  private places: THREE.BufferAttribute;
  private width: number;
  private isDashed: boolean;
  private height: number;

  constructor(
    scene: THREE.Scene,
    color: THREE.Color | string,
    width: number,
    height: number,
    isDashed = false,
  ) {
    this.width = width;
    this.isDashed = isDashed;
    this.height = height;
    this.material = see(color, 1);
    const shape = new THREE.BufferGeometry();
    this.places = new THREE.BufferAttribute(new Float32Array(MOST_POINTS * 6), 3);
    this.places.setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute('position', this.places);
    const corners: number[] = [];
    for (let i = 0; i < MOST_POINTS - 1; i++) {
      if (isDashed && i % 2) continue;
      const first = i * 2;
      corners.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
    shape.setIndex(corners);
    this.mesh = new THREE.Mesh(shape, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2 + height;
    scene.add(this.mesh);
  }

  set(points: Point[]): void {
    this.mesh.visible = points.length > 1;
    if (points.length < 2) return;
    // A line with more points than there is room for is thinned out, but its last point always counts.
    const every = Math.ceil(points.length / (MOST_POINTS - 1));
    const shown = points.filter((_, i) => i % every === 0 || i === points.length - 1);
    shown.forEach((point, i) => {
      const before = shown[Math.max(0, i - 1)];
      const after = shown[Math.min(shown.length - 1, i + 1)];
      const x = after.x - before.x;
      const d = after.d - before.d;
      const size = Math.hypot(x, d) || 1;
      const sideX = (-d / size) * this.width;
      const sideD = (x / size) * this.width;
      this.places.setXYZ(i * 2, point.x + sideX, this.height, -(point.d + sideD));
      this.places.setXYZ(i * 2 + 1, point.x - sideX, this.height, -(point.d - sideD));
    });
    this.places.needsUpdate = true;
    const pieces = shown.length - 1;
    this.mesh.geometry.setDrawRange(0, (this.isDashed ? Math.ceil(pieces / 2) : pieces) * 6);
  }

  hide(): void {
    this.mesh.visible = false;
  }
}

/**
 * The part of the floor an elf can reach from one spot, with the shadows of the pallets cut out.
 * Filled where it stands first; only a dashed edge where it goes later, after GO.
 */
class Reach {
  private isLater: boolean;
  readonly fill: THREE.MeshBasicMaterial;
  private fan: THREE.Mesh;
  private edge: Ribbon;
  private places: THREE.BufferAttribute;
  private last = '';

  constructor(scene: THREE.Scene, color: THREE.Color, isLater = false) {
    this.isLater = isLater;
    this.fill = see(color, 0.17);
    const shape = new THREE.BufferGeometry();
    this.places = new THREE.BufferAttribute(new Float32Array((RAYS + 1) * 3), 3);
    shape.setAttribute('position', this.places);
    const corners: number[] = [];
    for (let i = 0; i < RAYS; i++) corners.push(0, i + 1, ((i + 1) % RAYS) + 1);
    shape.setIndex(corners);
    this.fan = new THREE.Mesh(shape, this.fill);
    this.fan.frustumCulled = false;
    this.fan.renderOrder = 1;
    scene.add(this.fan);
    this.edge = new Ribbon(scene, color, isLater ? 0.06 : 0.035, 0.03, isLater);
  }

  set(who: number, at: Point, strength: number): void {
    this.fan.visible = !this.isLater;
    this.fill.opacity = 0.03 + 0.1 * strength;
    this.edge.material.opacity = 0.35 + 0.5 * strength;
    const key = `${who} ${at.x} ${at.d}`;
    if (key === this.last) {
      this.edge.set(this.rim);
      return;
    }
    this.last = key;
    this.places.setXYZ(0, at.x, 0.025, -at.d);
    this.rim = outlineOf(who, at);
    this.rim.forEach((end, i) => this.places.setXYZ(i + 1, end.x, 0.025, -end.d));
    this.rim.push(this.rim[0]);
    this.places.needsUpdate = true;
    this.edge.set(this.rim);
  }

  private rim: Point[] = [];

  hide(): void {
    this.fan.visible = false;
    this.edge.hide();
  }
}

function chevron(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, -0.2);
  shape.lineTo(0, 0.14);
  shape.lineTo(0.34, -0.2);
  shape.lineTo(0.34, 0.02);
  shape.lineTo(0, 0.36);
  shape.lineTo(-0.34, 0.02);
  shape.closePath();
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

function crossShape(): THREE.BufferGeometry {
  const arms = new THREE.Shape();
  const half = 0.14;
  const long = 0.62;
  const outline = [
    [-half, -long],
    [half, -long],
    [half, -half],
    [long, -half],
    [long, half],
    [half, half],
    [half, long],
    [-half, long],
    [-half, half],
    [-long, half],
    [-long, -half],
    [-half, -half],
  ];
  outline.forEach(([x, y], i) => (i ? arms.lineTo(x, y) : arms.moveTo(x, y)));
  return new THREE.ShapeGeometry(arms).rotateX(-Math.PI / 2).rotateY(Math.PI / 4);
}

const MOST_SPOTS = MOST_STOPS * ELF_COLORS.length;

/** How one elf's way should look right now. */
export type LineLook = {
  points: Point[];
  spots: (Point & { waits: boolean })[];
  strength: number;
};

export class PlanLines {
  private dark: Ribbon[];
  private bright: Ribbon[];
  /** For each elf: the first place it stands, then the later ones. */
  private reach: Reach[][];
  private arrows: Batch;
  private dots: Batch;
  private poles: Batch;
  private cloths: Batch;
  private crosses: Batch;
  private handles: Batch;
  private landing: Batch;
  private colors = ELF_COLORS.map((color) => new THREE.Color(color));
  private warm = new THREE.Color('#ffa33c');
  private pale = new THREE.Color('#ffffff');
  private red = new THREE.Color('#ff3b20');

  constructor(scene: THREE.Scene) {
    const bright = this.colors.map((color) => color.clone().multiplyScalar(1.9));
    this.dark = bright.map(() => new Ribbon(scene, '#08090a', 0.17, 0.04));
    this.bright = bright.map((color) => new Ribbon(scene, color, 0.1, 0.05));
    this.reach = bright.map((color) =>
      Array.from({ length: MOST_STOPS }, (_, i) => new Reach(scene, color, i > 0)),
    );
    this.arrows = new Batch(scene, chevron(), see('#ffffff', 0.75), 90, 2);
    const dot = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    this.dots = new Batch(scene, dot, see('#ffffff', 1), MOST_SPOTS, 3);
    const pole = new THREE.CylinderGeometry(0.045, 0.045, POLE, 8).translate(0, POLE / 2, 0);
    const paint = new THREE.MeshBasicMaterial({ color: '#f2f6ee', toneMapped: false });
    this.poles = new Batch(scene, pole, paint, MOST_SPOTS, 6);
    const cloth = new THREE.PlaneGeometry(CLOTH.width, CLOTH.height).translate(
      CLOTH.width / 2,
      CLOTH.middle,
      0,
    );
    this.cloths = new Batch(scene, cloth, see('#ffffff', 1), MOST_SPOTS, 6);
    this.crosses = new Batch(scene, crossShape(), see('#ffffff', 0.95), 6, 4);
    // Two discs for each handle: a dark edge and a light middle.
    this.handles = new Batch(scene, dot, see('#ffffff', 1), MOST_STOPS * 2, 3);
    const ring = new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2);
    this.landing = new Batch(scene, ring, see('#ffffff', 0.9), 1, 4);
  }

  private get batches(): Batch[] {
    return [
      this.arrows,
      this.dots,
      this.poles,
      this.cloths,
      this.crosses,
      this.handles,
      this.landing,
    ];
  }

  begin(): void {
    for (const batch of this.batches) batch.begin();
  }

  end(): void {
    for (const batch of this.batches) batch.end();
  }

  /** Arrows run from each door to the exit its crowd wants. */
  drawWays(job: Job, time: number): void {
    for (const crowd of job.crowds) {
      const way = wayOf(crowd);
      const length = lengthOf(way);
      const isManager = crowd.kind === 'manager';
      const gap = isManager ? 1.5 : 1.05;
      const color = isManager ? this.red : this.warm;
      for (let along = 1 + ((time * 1.3) % gap); along < length - 0.4; along += gap) {
        const at = pointAlong(way, along);
        const next = pointAlong(way, along + 0.3);
        const turn = Math.atan2(-(next.x - at.x), next.d - at.d);
        const fade = Math.min(1, along / 2, (length - along) / 1.2);
        const size = (isManager ? 1.25 : 0.72) * fade;
        this.arrows.add({ x: at.x, y: 0.035, z: -at.d, size, turn, color });
      }
    }
  }

  drawLine(who: number, look: LineLook, time: number): void {
    const { points, spots, strength } = look;
    this.dark[who].set(points);
    this.bright[who].set(points);
    this.dark[who].material.opacity = 0.6 * strength;
    this.bright[who].material.opacity = strength;
    if (points.length < 2) return;
    const color = this.colors[who].clone().multiplyScalar(1.9 * strength);
    const wave = Math.sin(time * 5 + who) * 0.18;
    for (const { x, d, waits } of spots) {
      this.dots.add({ x, y: 0.055, z: -d, size: waits ? 0.3 : 0.24, color });
      if (!waits) continue;
      const beside = x + FLAG_ASIDE;
      this.poles.add({ x: beside, y: 0, z: -d });
      this.cloths.add({ x: beside, y: 0, z: -d, turn: wave, color });
    }
  }

  /** What an elf reaches from each place where it stands: the first one filled, the later ones dashed. */
  drawReach(who: number, places: Point[], strength: number): void {
    this.reach[who].forEach((reach, i) => {
      if (places[i]) reach.set(who, places[i], strength);
      else reach.hide();
    });
  }

  /** Something to take hold of in the middle of a way: pull it, and the elf goes round by there. */
  drawHandle({ x, d }: Point, who: number): void {
    const edge = this.colors[who];
    this.handles.add({ x, y: 0.056, z: -d, size: HANDLE * 1.6, color: edge });
    this.handles.add({ x, y: 0.06, z: -d, size: HANDLE, color: this.pale });
  }

  /** Where the checkpoint under the finger would be put down. */
  drawLanding({ x, d }: Point, who: number): void {
    const color = this.colors[who].clone().multiplyScalar(2);
    this.landing.add({ x, y: 0.07, z: -d, size: LANDING, color });
  }

  drawCross(at: Point, who: number | null): void {
    const color = who === null ? this.red : this.colors[who].clone().multiplyScalar(2);
    this.crosses.add({ x: at.x, y: 0.09, z: -at.d, size: 1.05, color });
  }

  drawEscape(exit: number): void {
    const at = EXITS[exit];
    const inside = { x: at.x + (exit ? -0.6 : 0.6), d: at.d + 0.5 };
    this.drawCross(inside, null);
  }
}
