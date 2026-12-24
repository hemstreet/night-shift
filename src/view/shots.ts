// Who is shooting what: a bright streak from the elf to everyone it hit, in the elf's own colour.
import * as THREE from 'three';
import type { Point } from '../rules/room.ts';
import type { Shift } from '../rules/shift.ts';
import { TICKS } from '../rules/shift.ts';
import { CANE } from '../rules/staff.ts';
import { Batch } from './batch.ts';
import { ball, box, ELF_COLORS } from './models.ts';

type Streak = { who: number; from: Point; to: Point; life: number };

const HEIGHT = 1.05;
const LASTS = 0.16;
const MUZZLE = 0.8;

export class Shots {
  private streaks: Streak[] = [];
  private beams: Batch;
  private bombs: Batch;
  private targets: Batch;
  private colors = ELF_COLORS.map((color) =>
    new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.4).multiplyScalar(1.5),
  );

  constructor(scene: THREE.Scene) {
    const bright = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
    });
    this.beams = new Batch(scene, box(1, 1, 1), bright, 60, 4);
    const glass = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.bombs = new Batch(scene, ball(0.34, 14, 10), glass, 8);
    const ring = new THREE.RingGeometry(0.86, 1, 32).rotateX(-Math.PI / 2);
    this.targets = new Batch(scene, ring, bright, 8, 3);
  }

  reset(): void {
    this.streaks = [];
  }

  add(who: number, from: Point, to: Point, hits: Point[]): void {
    // The cane goes through everybody in one line; staples spread out.
    const ends = who === CANE ? [to] : hits;
    for (const end of ends) this.streaks.push({ who, from, to: end, life: LASTS });
  }

  draw(shift: Shift, share: number, passed: number): void {
    this.beams.begin();
    this.streaks = this.streaks.filter((streak) => streak.life > 0);
    for (const streak of this.streaks) {
      const { who, from, to, life } = streak;
      const x = to.x - from.x;
      const z = -(to.d - from.d);
      const length = Math.hypot(x, z) || 1;
      const start = Math.min(MUZZLE, length * 0.5);
      const middle = (start + length) / 2 / length;
      const thick = (who === CANE ? 0.17 : 0.09) * (0.4 + (0.6 * life) / LASTS);
      this.beams.add({
        x: from.x + x * middle,
        y: HEIGHT,
        z: -from.d + z * middle,
        size: [thick, thick, length - start],
        turn: Math.atan2(x, z),
        color: this.colors[who],
      });
      streak.life -= passed;
    }
    this.beams.end();
    this.drawBombs(shift, share);
  }

  private drawBombs(shift: Shift, share: number): void {
    this.bombs.begin();
    this.targets.begin();
    for (const bomb of shift.bombs) {
      const flight = bomb.lands - bomb.thrown;
      const done = Math.max(0, Math.min(1, (shift.tick - 1 + share - bomb.thrown) / flight));
      const x = bomb.from.x + (bomb.to.x - bomb.from.x) * done;
      const d = bomb.from.d + (bomb.to.d - bomb.from.d) * done;
      const y = 1.4 + Math.sin(done * Math.PI) * 2.6 - done * 1.1;
      const color = this.colors[bomb.who];
      this.bombs.add({ x, y, z: -d, color, pitch: (shift.tick / TICKS) * 6 });
      const size = 1.7 * (1.25 - done * 0.25);
      this.targets.add({ x: bomb.to.x, y: 0.07, z: -bomb.to.d, size: [size, 1, size], color });
    }
    this.bombs.end();
    this.targets.end();
  }
}
