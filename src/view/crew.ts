// The three elves: walking, working, losing hats, lying down.
import * as THREE from 'three';
import type { Shift, Worker } from '../rules/shift.ts';
import { TICKS } from '../rules/shift.ts';
import { Batch } from './batch.ts';
import { ELF_COLORS, elfShape, hardHatShape } from './models.ts';
import { ghostly, lit } from './materials.ts';
import type { Point } from '../rules/room.ts';

const SIZE = 1.22;
const HAT_HEIGHT = 2.0;
const HAT_SIZE = 0.84;

type Motion = {
  turn: number;
  kick: number;
  bounce: number;
  /** How far the knitted hat trails behind, and how fast it swings. */
  swayX: number;
  swayZ: number;
  swingX: number;
  swingZ: number;
  /** 0 standing to 1 lying on the floor. */
  fallen: number;
};

const still = (): Motion => ({
  turn: 0,
  kick: 0,
  bounce: 0,
  swayX: 0,
  swayZ: 0,
  swingX: 0,
  swingZ: 0,
  fallen: 0,
});

/** Elves are modelled facing away from the camera. */
const turnFor = (x: number, d: number) => Math.atan2(-x, d);

export const between = (before: Point, now: Point, share: number): Point => ({
  x: before.x + (now.x - before.x) * share,
  d: before.d + (now.d - before.d) * share,
});

export class Crew {
  private solid: Batch[];
  private ghosts: Batch[];
  private hats: Batch;
  private shadow: Batch;
  private rings: Batch;
  private motions = ELF_COLORS.map(still);
  private colors = ELF_COLORS.map((color) => new THREE.Color(color));
  private danger = new THREE.Color('#ff3020');
  private clock = { value: 0 };

  constructor(scene: THREE.Scene, shadow: Batch) {
    this.shadow = shadow;
    const cloth = lit({}, { many: true, rim: '#fff0d8', rimK: 0.45, dark: 0.84 });
    const phosphor = ghostly(this.clock);
    this.solid = ELF_COLORS.map((_, who) => new Batch(scene, elfShape(who), cloth, 2, 0, true));
    this.ghosts = ELF_COLORS.map((_, who) => new Batch(scene, elfShape(who), phosphor, 4, 5));
    this.hats = new Batch(scene, hardHatShape(), cloth, 9, 0, true);
    const ring = new THREE.RingGeometry(0.84, 1, 40).rotateX(-Math.PI / 2);
    const glow = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    });
    this.rings = new Batch(scene, ring, glow, 6, 3);
  }

  reset(): void {
    this.motions = ELF_COLORS.map(still);
  }

  kick(who: number): void {
    this.motions[who].kick = 1;
  }

  bounce(who: number, strength = 1): void {
    this.motions[who].bounce = strength;
  }

  begin(): void {
    for (const batch of [...this.solid, ...this.ghosts, this.hats, this.rings]) batch.begin();
  }

  end(): void {
    for (const batch of [...this.solid, ...this.ghosts, this.hats, this.rings]) batch.end();
  }

  /** An elf that is not there yet, standing at a checkpoint where it will wait or stay. */
  addGhost(who: number, at: Point, facing: Point, strength: number): void {
    const color = this.colors[who].clone().lerp(new THREE.Color('#ffffff'), 0.35);
    color.multiplyScalar(0.7 + strength * 0.9);
    const turn = turnFor(facing.x, facing.d);
    this.ghosts[who].add({ x: at.x, y: 0.02, z: -at.d, size: SIZE, turn, color });
  }

  draw(shift: Shift, share: number, time: number, passed: number, grabbed: number): void {
    this.clock.value = time;
    for (const worker of shift.workers) {
      this.drawOne(worker, shift, share, time, passed, worker.who === grabbed);
    }
  }

  private swing(motion: Motion, speedX: number, speedZ: number, passed: number): void {
    const step = Math.min(passed, 0.033);
    motion.swingX += (-speedX * 0.09 - motion.swayX) * 190 * step - motion.swingX * 11 * step;
    motion.swingZ += (-speedZ * 0.09 - motion.swayZ) * 190 * step - motion.swingZ * 11 * step;
    motion.swayX += motion.swingX * step;
    motion.swayZ += motion.swingZ * step;
  }

  private drawOne(
    worker: Worker,
    shift: Shift,
    share: number,
    time: number,
    passed: number,
    isGrabbed: boolean,
  ): void {
    const { who, doing, hats } = worker;
    const motion = this.motions[who];
    const at = between(worker.before, worker.at, share);
    const isDown = doing === 'down';
    const speedX = (worker.at.x - worker.before.x) * TICKS;
    const speedZ = -(worker.at.d - worker.before.d) * TICKS;
    const isWalking = doing === 'walking' && Math.hypot(speedX, speedZ) > 0.2 && shift.tick > 0;
    this.swing(motion, speedX, speedZ, passed);
    motion.kick *= Math.exp(-passed * 14);
    motion.bounce = Math.max(0, motion.bounce - passed * 3);
    motion.fallen = isDown ? Math.min(1, motion.fallen + passed * 3.5) : 0;
    let difference = turnFor(worker.aimX, worker.aimD) - motion.turn;
    difference -= Math.round(difference / (Math.PI * 2)) * Math.PI * 2;
    motion.turn += difference * Math.min(1, passed * 14);

    const spring = Math.sin(motion.bounce * 9) * motion.bounce * 0.2;
    const wide = SIZE * (1 + motion.kick * 0.09 - spring);
    const step = isWalking ? Math.abs(Math.sin(time * 12 + who)) * 0.14 : 0;
    const roll = isWalking ? Math.sin(time * 12 + who) * 0.07 : 0;
    const cos = Math.cos(motion.turn);
    const sin = Math.sin(motion.turn);
    const limit = (value: number) => Math.max(-0.7, Math.min(0.7, value));
    const sway: [number, number] = [
      limit(motion.swayX * cos - motion.swayZ * sin),
      limit(motion.swayX * sin + motion.swayZ * cos),
    ];
    const pose = {
      x: at.x,
      y: step + motion.fallen * 0.35,
      z: -at.d,
      size: [wide, (SIZE * SIZE) / wide, wide] as [number, number, number],
      turn: motion.turn,
      roll,
      pitch: motion.fallen * 1.45,
      sway,
      flash: motion.bounce > 0.8 ? (motion.bounce - 0.8) * 4 : 0,
    };
    const grey = new THREE.Color('#6a6a72');
    this.solid[who].add({ ...pose, color: isDown ? grey : undefined });
    this.shadow.add({ x: at.x, y: 0.035, z: -at.d, size: [0.72, 1, 0.72] });
    if (isDown) return;
    for (let i = 0; i < hats; i++) {
      const y = step + (HAT_HEIGHT + i * 0.25) * pose.size[1];
      this.hats.add({ ...pose, y, size: HAT_SIZE, roll: roll + i * 0.1, sway: [0, 0] });
    }
    // A ring in the elf's colour. It turns red and beats while the elf cannot be hit again: it just was.
    const isHurt = worker.safe > 0;
    const beat = isHurt || isGrabbed ? 1 + Math.sin(time * 16) * 0.12 : 1;
    const size = 0.92 * beat * (isGrabbed ? 1.25 : 1);
    const color = isHurt ? this.danger : this.colors[who].clone().multiplyScalar(1.7);
    this.rings.add({ x: at.x, y: 0.07, z: -at.d, size: [size, 1, size], color });
  }

  /** A hard hat left on the floor where somebody fell. */
  addLostHat(at: Point): void {
    this.hats.add({ x: at.x + 0.2, y: 0.2, z: -at.d + 0.1, size: 1.15, pitch: 2.5, turn: 0.6 });
  }
}
