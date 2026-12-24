// Loose things that fly, roll and fade and never touch the rules. Fixed pools: when one is full the oldest is reused.
import * as THREE from 'three';
import { Batch } from './batch.ts';
import { ball, soft } from './models.ts';
import { paint } from './pictures.ts';

type Speck = {
  x: number;
  y: number;
  z: number;
  speedX: number;
  speedY: number;
  speedZ: number;
  life: number;
  whole: number;
  size: number;
  color: THREE.Color;
  /** Soft ones are round, see-through and drift; hard ones fall and hop. */
  isSoft: boolean;
};

type Ring = {
  x: number;
  z: number;
  radius: number;
  life: number;
  whole: number;
  color: THREE.Color;
};
type Scorch = { x: number; z: number; radius: number; life: number };

const SPECKS = 420;
const RINGS = 16;
const SCORCHES = 14;
const GRAVITY = 20;

/** A soft, ragged smudge. */
const soot = () =>
  paint(64, 64, (pen) => {
    for (let i = 0; i < 26; i++) {
      const x = 32 + Math.cos(i * 2.4) * (i % 5) * 3.6;
      const y = 32 + Math.sin(i * 2.4) * (i % 5) * 3.6;
      const fade = pen.createRadialGradient(x, y, 0, x, y, 9 + (i % 4) * 3);
      fade.addColorStop(0, 'rgba(255,255,255,.26)');
      fade.addColorStop(1, 'rgba(255,255,255,0)');
      pen.fillStyle = fade;
      pen.fillRect(0, 0, 64, 64);
    }
  });

const seeThrough = (opacity: number) =>
  new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false });

/** The next slot of a pool, going round. */
function slot<T>(pool: T[], size: number, count: number, item: T): void {
  if (pool.length < size) pool.push(item);
  else pool[count % size] = item;
}

export class Effects {
  private specks: Speck[] = [];
  private rings: Ring[] = [];
  private scorches: Scorch[] = [];
  private speckCount = 0;
  private ringCount = 0;
  private scorchCount = 0;
  private hard: Batch;
  private puffs: Batch;
  private circles: Batch;
  private smudges: Batch;
  /** Fewer loose bits on a slow phone. */
  share = 1;

  constructor(scene: THREE.Scene) {
    const crumb = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
    const burnt = new THREE.MeshBasicMaterial({
      map: soot(),
      color: '#0c0b0c',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const flat = (shape: THREE.BufferGeometry) => shape.rotateX(-Math.PI / 2);
    this.smudges = new Batch(scene, flat(new THREE.PlaneGeometry(2.3, 2.3)), burnt, SCORCHES, 1);
    this.hard = new Batch(scene, soft(1, 1, 1, 0.3), crumb, SPECKS);
    this.puffs = new Batch(scene, ball(1), seeThrough(0.5), SPECKS, 4);
    const circle = flat(new THREE.RingGeometry(0.88, 1, 48));
    this.circles = new Batch(scene, circle, seeThrough(0.7), RINGS, 2);
  }

  reset(): void {
    this.specks = [];
    this.rings = [];
    this.scorches = [];
  }

  private speck(speck: Omit<Speck, 'whole'>): void {
    slot(this.specks, SPECKS, this.speckCount++, { ...speck, whole: speck.life });
  }

  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: string[],
    size: number,
    speed: number,
  ) {
    for (let i = 0; i < Math.ceil(count * this.share); i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = speed * (0.3 + Math.random() * 0.7);
      this.speck({
        x,
        y,
        z,
        speedX: Math.cos(angle) * out,
        speedY: speed * (0.4 + Math.random() * 0.8),
        speedZ: Math.sin(angle) * out,
        life: 0.35 + Math.random() * 0.35,
        size: size * (0.6 + Math.random() * 0.8),
        color: new THREE.Color(colors[i % colors.length]),
        isSoft: false,
      });
    }
  }

  puff(x: number, y: number, z: number, size: number, life: number, color: string, rise = 0.6) {
    const still = { speedX: 0, speedY: rise, speedZ: 0 };
    this.speck({ x, y, z, ...still, life, size, color: new THREE.Color(color), isSoft: true });
  }

  ring(x: number, z: number, radius: number, life: number, color: string): void {
    const ring = { x, z, radius, life, whole: life, color: new THREE.Color(color) };
    slot(this.rings, RINGS, this.ringCount++, ring);
  }

  scorch(x: number, z: number, radius: number): void {
    slot(this.scorches, SCORCHES, this.scorchCount++, { x, z, radius, life: 5 });
  }

  draw(passed: number): void {
    this.drawSpecks(passed);
    this.circles.begin();
    for (const ring of this.rings) {
      if (ring.life <= 0) continue;
      ring.life -= passed;
      const left = Math.max(0, ring.life) / ring.whole;
      const size = ring.radius * (0.3 + 0.7 * (1 - left ** 3));
      const bright = 0.4 + left;
      const color = ring.color.clone().multiplyScalar(bright);
      this.circles.add({ x: ring.x, y: 0.25, z: ring.z, size, color });
    }
    this.circles.end();
    this.smudges.begin();
    this.scorches.forEach((mark, i) => {
      if (mark.life <= 0) return;
      mark.life -= passed;
      const size = mark.radius * Math.min(1, Math.max(0, mark.life));
      const flat: [number, number, number] = [size, 1, size * 0.9];
      this.smudges.add({ x: mark.x, y: 0.015 + i * 0.0006, z: mark.z, size: flat, turn: i * 2 });
    });
    this.smudges.end();
  }

  private drawSpecks(passed: number): void {
    this.hard.begin();
    this.puffs.begin();
    this.specks.forEach((speck, i) => {
      if (speck.life <= 0) return;
      speck.life -= passed;
      if (!speck.isSoft) speck.speedY -= GRAVITY * passed;
      speck.x += speck.speedX * passed;
      speck.y += speck.speedY * passed;
      speck.z += speck.speedZ * passed;
      if (speck.y < 0.06 && !speck.isSoft) {
        speck.y = 0.06;
        speck.speedY *= -0.32;
        speck.speedX *= 0.6;
        speck.speedZ *= 0.6;
      }
      const left = Math.max(0, speck.life / speck.whole);
      const { x, y, z, color } = speck;
      if (speck.isSoft) {
        const size = speck.size * (1.5 - left * 0.8) * Math.min(1, left * 3);
        this.puffs.add({ x, y, z, size, color });
      } else {
        const size = speck.size * Math.min(1, left * 3);
        const spin = i + speck.life * (Math.abs(speck.speedX) + Math.abs(speck.speedZ)) * 2.4;
        const chip: [number, number, number] = [size, size * 0.8, size * 1.1];
        this.hard.add({ x, y, z, size: chip, pitch: spin, turn: i, color });
      }
    });
    this.hard.end();
    this.puffs.end();
  }
}
