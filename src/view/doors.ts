// The parts of the dock that move: roller doors with their lamps, and the green light at each way out.
import * as THREE from 'three';
import { DOORS, EXITS, type Door } from '../rules/room.ts';
import { WARNING_SECONDS } from '../rules/shift.ts';
import { ball, join, part, soft } from './models.ts';
import { ICING, METAL, RUBBER, lit } from './materials.ts';
import { sign, softLight } from './pictures.ts';
import { lightPool } from './dock.ts';

type Roller = {
  shutter: THREE.Mesh;
  lamp: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
  open: number;
  rattle: number;
  /** Seconds the door still has to stay up. */
  stay: number;
};

type WayOut = { group: THREE.Group; light: THREE.MeshBasicMaterial; alarm: number };

const glowing = (color: string, opacity: number) =>
  new THREE.MeshBasicMaterial({
    map: softLight(),
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

function shutterShape(): THREE.BufferGeometry {
  const slats = [part(soft(3.45, 0.18, 0.18, 0.05), '#e6ad1f', 0, 0.08, 0.02, RUBBER)];
  for (let i = 0; i < 9; i++) {
    const color = i % 2 ? '#a9b1b6' : '#bfc6ca';
    slats.push(part(soft(3.45, 0.35, 0.14, 0.06), color, 0, 0.18 + i * 0.345, 0, METAL));
  }
  return join(...slats);
}

function frameShape(): THREE.BufferGeometry {
  const parts = [part(soft(3.9, 0.6, 0.62, 0.26), '#46525a', 0, 3.3, 0, METAL)];
  for (const side of [-1.86, 1.86]) {
    for (let i = 0; i < 6; i++) {
      const color = i % 2 ? '#1a1c1f' : '#e6ad1f';
      parts.push(part(soft(0.26, 0.54, 0.34, 0.05), color, side, 0.28 + i * 0.53, 0.05, RUBBER));
    }
  }
  return join(...parts);
}

function buildDoor(scene: THREE.Scene, door: Door, solid: THREE.Material): Roller {
  const group = new THREE.Group();
  group.position.set(door.x, 0, -door.d);
  group.rotation.y = Math.atan2(door.facingX, -door.facingD);
  scene.add(group);

  const glow = glowing('#ff8a34', 0);
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6).rotateX(-Math.PI / 2), glow);
  spill.position.set(0, 0.02, 1.6);
  const dark = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.2),
    new THREE.MeshBasicMaterial({ color: '#1c0d06' }),
  );
  dark.position.set(0, 1.55, -0.62);
  const warm = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.6), glowing('#ff7a24', 0.5));
  warm.position.set(0, 0.8, -0.6);

  const shutter = new THREE.Mesh(shutterShape(), solid);
  const frame = new THREE.Mesh(frameShape(), solid);
  for (const mesh of [shutter, frame]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.76),
    new THREE.MeshBasicMaterial({ map: sign(door.name, '#1c1c1c', '#e9c04a', 96, 72) }),
  );
  plate.position.set(0, 3.36, 0.34);
  const lamp = new THREE.MeshBasicMaterial({ color: '#401008' });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), lamp);
  bulb.position.set(1.15, 3.7, 0.2);
  group.add(spill, dark, warm, shutter, frame, plate, bulb);
  return { shutter, lamp, glow, open: 0, rattle: 0, stay: 0 };
}

function buildExit(scene: THREE.Scene, number: number, solid: THREE.Material): WayOut {
  const exit = EXITS[number];
  const group = new THREE.Group();
  group.position.set(exit.x, 0, -exit.d);
  const arch = new THREE.Mesh(
    join(
      part(soft(0.2, 2.5, 0.26, 0.06), '#2f9159', -1.15, 1.25, 0, METAL),
      part(soft(0.2, 2.5, 0.26, 0.06), '#2f9159', 1.15, 1.25, 0, METAL),
      part(soft(2.5, 0.2, 0.26, 0.06), '#2f9159', 0, 2.5, 0, METAL),
      part(ball(0.1, 10, 7), '#d62f2f', 1.15, 2.7, 0, ICING),
    ),
    solid,
  );
  arch.castShadow = true;
  arch.rotation.y = number ? Math.PI / 2 - 0.45 : -Math.PI / 4;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.72),
    new THREE.MeshBasicMaterial({
      map: sign('EXIT', '#f2fff6', '#0a8a43'),
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  plate.position.set(number ? -1 : 0.35, 3.02, 0);
  plate.rotation.x = -0.35;
  const pool = lightPool(number ? -0.5 : 0.5, 0.3, 2.5, '#26ff7c', 0.62);
  group.add(arch, plate, pool);
  scene.add(group);
  return { group, light: pool.material as THREE.MeshBasicMaterial, alarm: 0 };
}

export class Doors {
  private rollers: Roller[];
  private exits: WayOut[];

  constructor(scene: THREE.Scene) {
    const solid = lit({}, { dark: 0.3 });
    this.rollers = DOORS.map((door) => buildDoor(scene, door, solid));
    this.exits = EXITS.map((_, number) => buildExit(scene, number, solid));
  }

  /** Shows only the ways out that this job uses. */
  showExits(used: number[]): void {
    this.exits.forEach((exit, number) => {
      exit.group.visible = used.includes(number);
    });
  }

  rattle(door: number): void {
    this.rollers[door].rattle = WARNING_SECONDS;
  }

  open(door: number, seconds: number): void {
    this.rollers[door].stay = seconds;
    this.rollers[door].rattle = 0;
  }

  /** Somebody just got out here. */
  alarm(exit: number): void {
    this.exits[exit].alarm = 0.8;
  }

  reset(): void {
    for (const roller of this.rollers) {
      roller.stay = 0;
      roller.rattle = 0;
    }
    for (const exit of this.exits) exit.alarm = 0;
  }

  /** time and passed are in game seconds, so doors hurry too when the player does. */
  draw(time: number, passed: number): void {
    for (const roller of this.rollers) {
      roller.rattle = Math.max(0, roller.rattle - passed);
      roller.stay = Math.max(0, roller.stay - passed);
      const isOpen = roller.stay > 0;
      const speed = Math.min(1, passed * (isOpen ? 16 : 5));
      roller.open += ((isOpen ? 1 : 0) - roller.open) * speed;
      const shaking = roller.rattle > 0 ? Math.abs(Math.sin(time * 26)) * 0.8 : 0;
      roller.shutter.position.set(0, roller.open * 2.75, 0.02 + shaking * 0.16);
      roller.shutter.scale.y = 1 - roller.open * 0.82;
      roller.shutter.rotation.x = shaking * 0.05;
      roller.glow.opacity = 0.75 * roller.open;
      const isLit = (isOpen || roller.rattle > 0) && Math.sin(time * 18) > -0.2;
      roller.lamp.color.set(isLit ? '#ff4a26' : '#401008');
    }
    for (const exit of this.exits) {
      exit.alarm = Math.max(0, exit.alarm - passed);
      const isRed = exit.alarm > 0 && Math.sin(time * 22) > -0.3;
      exit.light.color.set(isRed ? '#ff2a1c' : '#26ff7c');
    }
  }
}
