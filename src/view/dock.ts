// The loading dock itself: walls, racks, kerbs, pallets, lamps. Built once. Doors and exits are in doors.ts.
import * as THREE from 'three';
import { DOORS, STACKS } from '../rules/room.ts';
import { box, join, part, soft, tube } from './models.ts';
import { CARD, FELT, ICING, LAMPS, METAL, RUBBER, WALL, WOOD, lit } from './materials.ts';
import {
  REACH,
  floorPicture,
  floorRoughness,
  safetyPoster,
  softLight,
  windowLight,
} from './pictures.ts';

type Shape = THREE.BufferGeometry;
type Place = (
  along: number,
  up: number,
  out: number,
  shape: Shape,
  color: string,
  kind: number,
) => void;

const TURN = Math.PI / 4;
const HALF_ROOT = Math.SQRT1_2;
const BOX_COLORS = ['#a9763f', '#8f6132', '#b98a52', '#96413a', '#41657a', '#5b7a4e'];

/** Where each far wall starts, and which way it runs. */
const LEFT_WALL = { x: -9, d: 6.3, stepX: HALF_ROOT, stepD: HALF_ROOT, length: 15 };
const RIGHT_WALL = { x: 1.6, d: 16.9, stepX: HALF_ROOT, stepD: -HALF_ROOT, length: 13 };
type Wall = typeof LEFT_WALL;

let seed = 9;
function luck(): number {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

/** Turns a shape and stands it on the floor. */
const stand = (shape: Shape, x: number, d: number, turn: number) =>
  shape.rotateY(turn).translate(x, 0, -d);

/** Light lying on the floor. */
export function lightPool(x: number, d: number, radius: number, color: string, opacity: number) {
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: softLight(),
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  pool.position.set(x, 0.01, -d);
  return pool;
}

function wallPiece(shapes: Shape[], wall: Wall, from: number, to: number, low = 0, high = 4.6) {
  const length = to - from;
  const middle = (from + to) / 2;
  const x = wall.x + wall.stepX * middle;
  const d = wall.d + wall.stepD * middle;
  const turn = Math.atan2(wall.stepD, wall.stepX);
  const put = (shape: Shape) => shapes.push(stand(shape, x, d, turn));
  put(part(box(length, high - low, 0.5), '#55676a', 0, (low + high) / 2, -0.25, WALL));
  if (low > 0) return;
  put(part(box(length, 0.9, 0.06), '#b08422', 0, 0.45, 0.03, WALL));
  put(part(soft(length, 0.14, 0.12, 0.04), '#24272a', 0, 0.97, 0.05));
}

/** Two walls with a real hole for doors A and B. */
function walls(shapes: Shape[]): void {
  const half = 1.75;
  [LEFT_WALL, RIGHT_WALL].forEach((wall, i) => {
    const door = DOORS[i];
    const middle = (door.x - wall.x) * wall.stepX + (door.d - wall.d) * wall.stepD;
    wallPiece(shapes, wall, 0, middle - half);
    wallPiece(shapes, wall, middle + half, wall.length);
    wallPiece(shapes, wall, middle - half, middle + half, 3.1);
  });
}

/** Door C is a trailer backed in between the racks. */
function trailer(shapes: Shape[]): void {
  const { x, d } = DOORS[2];
  const turn = -TURN;
  shapes.push(
    stand(part(box(4, 0.3, 4), '#30363b', 0, 3.35, -2.2, METAL), x, d, turn),
    stand(part(box(0.3, 3.4, 4), '#a4adb2', -1.9, 1.7, -2.2, METAL), x, d, turn),
    stand(part(box(0.3, 3.4, 4), '#a4adb2', 1.9, 1.7, -2.2, METAL), x, d, turn),
    stand(part(box(4.1, 0.5, 0.2), '#d9a83a', 0, 3.35, -0.1), x, d, turn),
  );
}

function shelf(put: (shape: Shape) => void, up: number): void {
  put(part(soft(2.6, 0.12, 1, 0.03), '#d86f1e', 0, 0.25 + up, 0, METAL));
  let left = -1.15;
  while (left < 0.8) {
    const wide = 0.5 + luck() * 0.5;
    const high = 0.45 + luck() * 0.45;
    const color = Math.floor(luck() * BOX_COLORS.length);
    const isCard = color < 3;
    const out = (luck() - 0.5) * 0.1;
    const middle = left + wide / 2;
    const y = 0.32 + up + high / 2;
    const tape = isCard ? '#dcc79a' : '#f4ead2';
    put(
      part(soft(wide, high, 0.8, 0.04), BOX_COLORS[color], middle, y, out, isCard ? CARD : ICING),
    );
    put(part(soft(0.11, high + 0.02, 0.82, 0.02), tape, middle, y, out, isCard ? ICING : FELT));
    left += wide + 0.05;
  }
}

function rack(shapes: Shape[], x: number, d: number, turn: number): void {
  const put = (shape: Shape) => shapes.push(stand(shape, x, d, turn));
  for (const side of [-1.25, 1.25]) {
    for (const depth of [-0.45, 0.45]) {
      put(part(soft(0.1, 3.75, 0.1, 0.02), '#2f669c', side, 1.875, depth, METAL));
    }
  }
  for (let row = 0; row < 3; row++) shelf(put, row * 1.15);
}

/** A low striped kerb, so nothing hides behind the near edge. */
function kerb(shapes: Shape[], x0: number, d0: number, x1: number, d1: number): void {
  const length = Math.hypot(x1 - x0, d1 - d0);
  const count = Math.round(length / 0.5);
  const turn = Math.atan2(d1 - d0, x1 - x0);
  for (let i = 0; i < count; i++) {
    const share = (i + 0.5) / count;
    const color = i % 2 ? '#1a1c1f' : '#e6ad1f';
    const block = part(soft(length / count, 0.34, 0.28, 0.06), color, 0, 0.17, 0, RUBBER);
    shapes.push(stand(block, x0 + (x1 - x0) * share, d0 + (d1 - d0) * share, turn));
  }
}

/** The stacks the rules know about: two pallets high, wrapped, waiting for a signature. */
function stacks(shapes: Shape[]): void {
  STACKS.forEach(({ x, d, alongHalf, acrossHalf, height }, i) => {
    const put = (shape: Shape) => shapes.push(stand(shape, x, d, TURN));
    const wide = alongHalf * 2;
    const deep = acrossHalf * 2;
    put(part(soft(wide, 0.09, deep, 0.02), '#b08a55', 0, 0.2, 0, WOOD));
    for (const share of [-0.42, 0, 0.42]) {
      put(part(soft(0.14, 0.15, deep, 0.02), '#8a6a3e', share * wide, 0.08, 0, WOOD));
    }
    const columns = Math.max(1, Math.round(wide / 0.72));
    const rows = Math.max(1, Math.round(deep / 0.72));
    const layers = 2;
    const high = (height - 0.25) / layers;
    for (let layer = 0; layer < layers; layer++) {
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) {
          const cell = { wide: wide / columns, deep: deep / rows };
          const across = -alongHalf + (column + 0.5) * cell.wide;
          const out = -acrossHalf + (row + 0.5) * cell.deep;
          const up = 0.25 + (layer + 0.5) * high;
          const color = BOX_COLORS[(i * 2 + layer + column * 2 + row) % 3];
          const carton = soft(cell.wide - 0.03, high - 0.02, cell.deep - 0.03, 0.04);
          const tape = soft(0.1, high, cell.deep - 0.02, 0.02);
          put(part(carton, color, across, up, out, CARD));
          put(part(tape, '#dcc79a', across, up + 0.005, out, ICING));
        }
      }
    }
  });
}

/** Pipes, a fire extinguisher, a barrel and lamp housings along the walls. */
function oddsAndEnds(shapes: Shape[]): void {
  const along =
    (wall: Wall, turn: number): Place =>
    (metres, up, out, shape, color, kind) => {
      const x = wall.x + wall.stepX * metres;
      const d = wall.d + wall.stepD * metres;
      shapes.push(stand(part(shape, color, 0, up, out, kind), x, d, turn));
    };
  const left = along(LEFT_WALL, TURN);
  const right = along(RIGHT_WALL, -TURN);
  left(12.5, 4.1, 0.16, tube(0.07, 0.07, 4.6, 10).rotateZ(Math.PI / 2), '#b5562a', METAL);
  right(6.5, 4.1, 0.16, tube(0.07, 0.07, 3.4, 10).rotateZ(Math.PI / 2), '#b5562a', METAL);
  left(14.2, 2.4, 0.12, tube(0.05, 0.05, 4.2, 8), '#8b9499', METAL);
  left(14.45, 2.4, 0.12, tube(0.05, 0.05, 4.2, 8), '#8b9499', METAL);
  left(10.75, 1.45, 0.16, tube(0.12, 0.12, 0.5, 12), '#d62f2f', ICING);
  left(10.75, 1.76, 0.16, tube(0.05, 0.07, 0.14, 8), '#1c1c1c', RUBBER);
  right(5.6, 0.45, 0.6, tube(0.36, 0.33, 0.9, 16), '#2f6f9c', METAL);
  right(5.6, 0.92, 0.6, tube(0.38, 0.38, 0.07, 16), '#d9dee2', METAL);
  left(11.9, 3.72, 0.3, soft(1.5, 0.12, 0.34, 0.05), '#33393d', METAL);
  right(5.7, 3.72, 0.3, soft(1.5, 0.12, 0.34, 0.05), '#33393d', METAL);
}

/** Two tube lamps on the walls and the haze round them. */
function wallLamps(scene: THREE.Scene): void {
  const places = [
    { wall: LEFT_WALL, metres: 11.9, turn: TURN },
    { wall: RIGHT_WALL, metres: 5.7, turn: -TURN },
  ];
  for (const { wall, metres, turn } of places) {
    const x = wall.x + wall.stepX * metres;
    const z = -(wall.d + wall.stepD * metres);
    const lamp = new THREE.Mesh(
      soft(1.36, 0.09, 0.16, 0.04),
      new THREE.MeshBasicMaterial({ color: '#ffd9a0' }),
    );
    lamp.rotation.y = turn;
    lamp.position.set(x + Math.sin(turn) * 0.32, 3.64, z + Math.cos(turn) * 0.32);
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.6),
      new THREE.MeshBasicMaterial({
        map: softLight(),
        color: '#ff9a3c',
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    haze.rotation.y = turn;
    haze.position.set(x + Math.sin(turn) * 0.06, 3.1, z + Math.cos(turn) * 0.06);
    scene.add(lamp, haze);
  }
}

function floor(): THREE.Mesh {
  const look = floorPicture();
  const material = lit(
    {
      map: look,
      roughnessMap: floorRoughness(),
      bumpMap: look,
      bumpScale: 1.6,
      metalness: 0,
      envMapIntensity: 1.1,
      alphaTest: 0.5,
    },
    { floor: true },
  );
  const plane = new THREE.PlaneGeometry(2 * REACH, 2 * REACH).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(plane, material);
  mesh.position.set(0, 0, 4 - REACH);
  mesh.receiveShadow = true;
  return mesh;
}

function poster(): THREE.Mesh {
  const material = lit(
    { vertexColors: false, map: safetyPoster(), metalness: 0, roughness: 0.7 },
    { floor: true },
  );
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), material);
  const metres = 12.15 * HALF_ROOT;
  mesh.rotation.y = TURN;
  mesh.position.set(LEFT_WALL.x + metres + 0.035, 2.35, -(LEFT_WALL.d + metres) + 0.035);
  return mesh;
}

export function buildDock(scene: THREE.Scene): void {
  scene.add(floor(), poster());
  const shapes: Shape[] = [];
  walls(shapes);
  trailer(shapes);
  for (const [x, d] of [
    [-6.6, 8.2],
    [-6.9, 5.6],
    [-6.9, 3],
    [-6.8, 0.6],
  ]) {
    rack(shapes, x, d, TURN);
  }
  for (const [x, d] of [
    [7, 7.7],
    [7.4, 2.6],
    [6.4, 0.6],
  ]) {
    rack(shapes, x, d, -TURN);
  }
  kerb(shapes, -5.5, 2.4, -4.7, 1.6);
  kerb(shapes, -2.8, -0.35, -2.5, -0.7);
  kerb(shapes, -2.5, -0.75, 1.2, -0.75);
  kerb(shapes, 1.2, -0.75, 5.5, 3.5);
  kerb(shapes, 5.5, 3.5, 5.5, 4.2);
  kerb(shapes, 5.5, 6.3, 5.5, 8.6);
  kerb(shapes, -5.5, 9.6, -5.5, 2.4);
  stacks(shapes);
  oddsAndEnds(shapes);
  const solid = new THREE.Mesh(join(...shapes), lit({}, { dark: 0.3 }));
  solid.castShadow = true;
  solid.receiveShadow = true;
  scene.add(solid);
  wallLamps(scene);
  for (const [x, z, reach] of LAMPS) scene.add(lightPool(x, -z, reach, '#ff9238', 0.15));
  const moon = lightPool(-2.6, 7, 3.4, '#5f8fe0', 0.13);
  (moon.material as THREE.MeshBasicMaterial).map = windowLight();
  moon.rotation.y = 0.5;
  scene.add(moon);
}
