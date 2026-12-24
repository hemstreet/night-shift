// Shapes. Everything is built in code, with round edges, and every part says what it is made of.
// x is to the right, y is up. Elves face away from the camera (-z), everybody else faces it (+z). Lengths are metres.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PAINT, DOUGH, KNIT, WOOD, METAL, ICING, FELT, RUBBER } from './materials.ts';

type Shape = THREE.BufferGeometry;
type Place = [x: number, y: number, z: number];

/** Moves a shape into place, colours it, and says what it is made of. Many of these are joined into one model. */
export function part(shape: Shape, color: string, x = 0, y = 0, z = 0, kind = PAINT): Shape {
  const painted = shape.index ? shape.toNonIndexed() : shape;
  painted.translate(x, y, z);
  painted.deleteAttribute('uv');
  const count = painted.attributes.position.count;
  const { r, g, b } = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  const kinds = new Float32Array(count).fill(kind);
  painted.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  painted.setAttribute('kind', new THREE.BufferAttribute(kinds, 1));
  return painted;
}

/** The same for a shape that was made in the right place. */
const inPlace = (shape: Shape, color: string, kind = PAINT) => part(shape, color, 0, 0, 0, kind);

/** Joins parts into one shape. */
export const join = (...parts: Shape[]): Shape => mergeGeometries(parts)!;

/** Builds something twice: side is -1 on the left and 1 on the right. */
const bothSides = (build: (side: number) => Shape | Shape[]): Shape[] => [-1, 1].flatMap(build);

// ---- building blocks ----

export const box = (width: number, height: number, depth: number) =>
  new THREE.BoxGeometry(width, height, depth);

/** A box with soft corners, for anything baked, carved or knitted. */
export const soft = (width: number, height: number, depth: number, corner = 0.08) =>
  new RoundedBoxGeometry(
    width,
    height,
    depth,
    2,
    Math.min(corner, width / 2, height / 2, depth / 2),
  );

/** The last two numbers say how many flat pieces it is made of, around and from top to bottom. */
export const ball = (radius: number, around = 14, down = 10) =>
  new THREE.SphereGeometry(radius, around, down);

export const tube = (top: number, bottom: number, height: number, sides = 14) =>
  new THREE.CylinderGeometry(top, bottom, height, sides);

/** A ring lying flat. */
const hoop = (radius: number, thickness: number, sides: number, around: number) =>
  new THREE.TorusGeometry(radius, thickness, sides, around).rotateX(Math.PI / 2);

/** Something turned on a lathe: a radius and a height for each point of its outline, bottom to top. */
function lathe(outline: [radius: number, height: number][], sides: number): Shape {
  const curve = new THREE.SplineCurve(
    outline.map(([radius, height]) => new THREE.Vector2(radius, height)),
  );
  const points = curve.getPoints(outline.length * 2);
  // The curve may swing past the middle, and a radius cannot be negative.
  return new THREE.LatheGeometry(
    points.map((point) => new THREE.Vector2(Math.max(0.001, point.x), point.y)),
    sides,
  );
}

/** A round-ended limb from one point to another. */
function limb(radius: number, from: Place, to: Place, sides = 8): Shape {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const direction = end.clone().sub(start);
  const length = direction.length();
  const up = new THREE.Vector3(0, 1, 0);
  const lean = new THREE.Quaternion().setFromUnitVectors(up, direction.normalize());
  return new THREE.CapsuleGeometry(radius, length, 3, sides)
    .applyQuaternion(lean)
    .translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
}

/** Piped icing: a thin tube through points, in this many pieces. */
function piping(radius: number, points: Place[], pieces: number, isClosed = false): Shape {
  const curve = new THREE.CatmullRomCurve3(
    points.map((point) => new THREE.Vector3(...point)),
    isClosed,
  );
  return new THREE.TubeGeometry(curve, pieces, radius, 4, isClosed);
}

/** A knitted hat: a cone whose tip has given up. */
function knittedHat(radius: number, height: number, droop: number): Shape {
  const cone = new THREE.ConeGeometry(radius, height, 18, 7).translate(0, height / 2, 0);
  const places = cone.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < places.count; i++) {
    // 0 at the brim, 1 at the tip. It bulges halfway up, and the tip sinks and hangs back.
    const share = places.getY(i) / height;
    const bulge = 1 + 0.35 * Math.sin(share * Math.PI);
    places.setXYZ(
      i,
      places.getX(i) * bulge + droop * share * share * 0.4,
      places.getY(i) * (1 - 0.16 * share),
      places.getZ(i) * bulge + droop * share * share,
    );
  }
  cone.computeVertexNormals();
  return cone;
}

// ---- gingerbread ----

const BAKED = '#7e3c14';
const WHITE_ICING = '#fff6e6';
const RED_ICING = '#e23a4c';
const GREEN_ICING = '#3aa86a';
const FROWN = '#4a210a';

/** Half of a gingerbread man's outline, from the neck to the crotch: x and height. */
const HALF_OUTLINE: [number, number][] = [
  [0.13, 1.02],
  [0.2, 0.93],
  [0.42, 0.93],
  [0.56, 0.88],
  [0.58, 0.76],
  [0.46, 0.69],
  [0.28, 0.68],
  [0.25, 0.52],
  [0.31, 0.34],
  [0.37, 0.14],
  [0.3, 0.04],
  [0.16, 0.05],
  [0.09, 0.2],
  [0, 0.31],
];

export function gingerbreadBody(): Shape {
  // Down one side, and back up the other as in a mirror.
  const otherHalf = HALF_OUTLINE.slice(0, -1)
    .reverse()
    .map(([x, y]) => [-x, y]);
  const corners = [...HALF_OUTLINE, ...otherHalf].map(([x, y]) => new THREE.Vector2(x, y));
  const outline = new THREE.SplineCurve(corners).getPoints(44);

  const cookie = new THREE.ExtrudeGeometry(new THREE.Shape(outline), {
    depth: 0.12,
    bevelThickness: 0.09,
    bevelSize: 0.05,
    bevelSegments: 3,
    steps: 1,
  }).translate(0, 0, -0.06);
  // Corners that share a place become one, so the light runs smoothly round the edge.
  cookie.deleteAttribute('uv');
  cookie.deleteAttribute('normal');
  const smoothCookie = mergeVertices(cookie, 1e-3);
  smoothCookie.computeVertexNormals();

  // The line of icing follows the outline, a little further in.
  const middle = new THREE.Vector2(0, 0.6);
  const icingLine = outline
    .filter((_, i) => i % 2 === 0)
    .map((point): Place => {
      const inner = point.clone().sub(middle).multiplyScalar(0.9);
      return [inner.x, inner.y + middle.y, 0.152];
    });

  return join(
    inPlace(smoothCookie, BAKED, DOUGH),
    inPlace(piping(0.026, icingLine, 52, true), WHITE_ICING, ICING),
    // Buttons
    part(ball(0.062, 9, 6), RED_ICING, 0, 0.8, 0.16, ICING),
    part(ball(0.062, 9, 6), GREEN_ICING, 0, 0.62, 0.16, ICING),
    part(ball(0.062, 9, 6), RED_ICING, 0, 0.45, 0.155, ICING),
    // Scarf
    part(limb(0.055, [-0.2, 0.96, 0.03], [0.2, 0.96, 0.03]), '#c8283c', 0, 0, 0.08, KNIT),
  );
}

/** Cross, mostly. The middle of the head is at 0, 0, 0. */
export function gingerbreadHead(): Shape {
  const roundTheFace = Array.from({ length: 14 }, (_, i): Place => {
    const angle = (i / 14) * Math.PI * 2;
    return [Math.sin(angle) * 0.27, Math.cos(angle) * 0.26, 0.118];
  });
  const mouth: Place[] = [
    [-0.12, -0.16, 0.16],
    [-0.05, -0.115, 0.182],
    [0.05, -0.115, 0.182],
    [0.12, -0.16, 0.16],
  ];
  const eye = () => ball(0.082, 10, 7).scale(1, 1, 0.7);
  const brow = (side: number) =>
    limb(0.022, [side * 0.2, 0.185, 0.17], [side * 0.05, 0.115, 0.205], 5);
  return join(
    inPlace(ball(0.36, 18, 12).scale(1, 0.96, 0.52), BAKED, DOUGH),
    inPlace(piping(0.024, roundTheFace, 28, true), WHITE_ICING, ICING),
    // Eyes, pupils and eyebrows
    ...bothSides((side) => part(eye(), '#ffffff', side * 0.115, 0.045, 0.165, ICING)),
    ...bothSides((side) => part(ball(0.042, 8, 6), '#160800', side * 0.095, 0.03, 0.215, ICING)),
    ...bothSides((side) => inPlace(brow(side), FROWN, ICING)),
    inPlace(piping(0.022, mouth, 9), WHITE_ICING, ICING),
  );
}

// ---- toy soldier ----

const GOLD = '#e0b040';

export function soldierShape(): Shape {
  const RED = '#a8202f';
  const NAVY = '#26305a';
  const BLACK = '#101018';
  const body = lathe(
    [
      [0.3, 0.52],
      [0.4, 0.62],
      [0.4, 0.95],
      [0.44, 1.2],
      [0.34, 1.38],
      [0.12, 1.44],
    ],
    16,
  );
  const tallHat = lathe(
    [
      [0.3, 1.76],
      [0.34, 1.86],
      [0.36, 2.15],
      [0.27, 2.42],
      [0.05, 2.5],
    ],
    16,
  );
  const leg = (side: number) => limb(0.15, [side * 0.19, 0.18, 0], [side * 0.19, 0.5, 0]);
  const arm = (side: number) => limb(0.12, [side * 0.47, 0.72, 0.06], [side * 0.42, 1.2, 0]);
  const shoulder = () => ball(0.15, 10, 6).scale(1.3, 0.6, 1.1);
  return join(
    inPlace(body.scale(1, 1, 0.74), RED, WOOD),
    ...bothSides((side) => inPlace(leg(side), NAVY, WOOD)),
    ...bothSides((side) => part(soft(0.3, 0.16, 0.42, 0.07), '#15151a', side * 0.19, 0.08, 0.05)),
    ...bothSides((side) => inPlace(arm(side), RED, WOOD)),
    ...bothSides((side) => part(shoulder(), GOLD, side * 0.42, 1.28, 0, METAL)),
    // Head: eyes, a straight mouth, a tall hat with a badge
    part(ball(0.29, 16, 12), '#e2ae86', 0, 1.62, 0, WOOD),
    ...bothSides((side) => part(ball(0.05, 8, 6), BLACK, side * 0.1, 1.66, 0.26)),
    inPlace(limb(0.03, [-0.12, 1.53, 0.26], [0.12, 1.53, 0.26], 5), '#2a1408'),
    inPlace(tallHat, '#101016', RUBBER),
    part(ball(0.1, 8, 6), GOLD, 0, 1.98, 0.32, METAL),
    // The drum in front
    part(soft(0.98, 0.96, 0.12, 0.06), '#3f63a8', 0, 0.82, 0.44, WOOD),
    part(soft(1.02, 0.1, 0.15, 0.04), GOLD, 0, 1.26, 0.44, METAL),
    part(soft(1.02, 0.1, 0.15, 0.04), GOLD, 0, 0.38, 0.44, METAL),
    part(ball(0.17, 12, 8).scale(1, 1, 0.6), GOLD, 0, 0.84, 0.5, METAL),
  );
}

// ---- the manager ----

const COAT = '#b81d33';
const WHISKERS = '#f4f0e6';

/** A flat board on four wheels. */
function managerCart(): Shape[] {
  const wheel = () => tube(0.3, 0.3, 0.2, 20).rotateZ(Math.PI / 2);
  return [
    part(soft(2, 0.26, 1.7, 0.12), '#6b4224', 0, 0.38, 0, WOOD),
    ...bothSides((side) =>
      [-0.55, 0.55].map((z) => part(wheel(), GOLD, side * 0.95, 0.3, z, METAL)),
    ),
  ];
}

function managerBody(): Shape[] {
  const leg = (side: number) => limb(0.27, [side * 0.36, 0.78, 0], [side * 0.36, 1.2, 0], 12);
  const coat = lathe(
    [
      [0.6, 1.28],
      [0.72, 1.4],
      [0.7, 1.8],
      [0.8, 2.3],
      [0.62, 2.72],
      [0.3, 2.84],
    ],
    24,
  );
  const belt = lathe(
    [
      [0.7, 1.34],
      [0.78, 1.42],
      [0.74, 1.54],
    ],
    24,
  );
  const arm = (side: number) => limb(0.21, [side * 0.96, 1.6, 0.16], [side * 0.84, 2.42, 0], 12);
  const shoulder = () => ball(0.3, 14, 8).scale(1.25, 0.5, 1.05);
  return [
    ...bothSides((side) => inPlace(leg(side), '#1f2850', WOOD)),
    ...bothSides((side) => part(soft(0.52, 0.24, 0.74, 0.1), '#121218', side * 0.36, 0.6, 0.1)),
    inPlace(coat.scale(1, 1, 0.68), COAT, WOOD),
    inPlace(belt.scale(1, 1, 0.72), GOLD, METAL),
    // Shirt front and buttons
    part(soft(0.24, 1.12, 0.2, 0.06), '#f6ead6', 0, 2.12, 0.46, WOOD),
    ...[1.8, 2.1, 2.4].map((y) => part(ball(0.07, 9, 6), GOLD, 0, y, 0.57, METAL)),
    ...bothSides((side) => inPlace(arm(side), COAT, WOOD)),
    // Gloves and shoulders
    ...bothSides((side) => part(ball(0.2, 12, 8), '#fff6ea', side * 0.98, 1.4, 0.22)),
    ...bothSides((side) => part(shoulder(), GOLD, side * 0.84, 2.66, 0, METAL)),
  ];
}

function managerHead(): Shape[] {
  const head = lathe(
    [
      [0.34, 2.78],
      [0.5, 2.95],
      [0.52, 3.3],
      [0.48, 3.62],
      [0.1, 3.7],
    ],
    22,
  );
  const hat = lathe(
    [
      [0.5, 3.62],
      [0.53, 3.72],
      [0.5, 4.1],
      [0.56, 4.5],
      [0.46, 4.62],
      [0.02, 4.64],
    ],
    24,
  );
  const hatBand = lathe(
    [
      [0.5, 3.6],
      [0.66, 3.64],
      [0.64, 3.7],
      [0.5, 3.72],
    ],
    24,
  );
  const moustache = (side: number) => limb(0.09, [side * 0.36, 3.24, 0.4], [0, 3.2, 0.5]);
  const eyeAndBrow = (side: number) => {
    const x = side * 0.21;
    const brow = limb(0.045, [x * 1.6, 3.66, 0.4], [x * 0.35, 3.56, 0.47], 6);
    return [
      part(ball(0.13, 12, 8).scale(1, 1, 0.6), '#ffffff', x, 3.46, 0.4, ICING),
      part(ball(0.062, 8, 6), '#0b0d14', x * 0.92, 3.43, 0.475, ICING),
      inPlace(brow, '#2c1a10', FELT),
    ];
  };
  return [
    inPlace(head.scale(1, 1, 0.88), '#e8bb92', WOOD),
    // Teeth: one white block, the line where he bites, and the gaps between them
    part(soft(0.72, 0.34, 0.26, 0.05), '#fffaf0', 0, 2.99, 0.36, ICING),
    part(box(0.7, 0.035, 0.28), '#3b1613', 0, 3, 0.37),
    ...[-0.24, -0.12, 0, 0.12, 0.24].map((x) =>
      part(box(0.018, 0.32, 0.01), '#a89a86', x, 3, 0.492),
    ),
    // Beard, moustache and nose
    part(soft(0.72, 0.62, 0.24, 0.12), WHISKERS, 0, 2.55, 0.5, FELT),
    ...bothSides((side) => inPlace(moustache(side), WHISKERS, FELT)),
    part(ball(0.11, 10, 8), '#d9866a', 0, 3.32, 0.48, WOOD),
    ...bothSides(eyeAndBrow),
    // Hat, its band and its badge
    inPlace(hat, '#101016'),
    inPlace(hatBand, GOLD, METAL),
    part(ball(0.2, 12, 8).scale(1, 1.2, 0.5), GOLD, 0, 4.05, 0.5, METAL),
  ];
}

/** Whatever comes from the front hits this. */
function managerClipboard(): Shape[] {
  const INK = '#8b8878';
  return [
    part(soft(1.3, 1.6, 0.12, 0.06), '#a9743c', 0, 1.7, 1, WOOD),
    part(soft(1.08, 1.26, 0.04, 0.01), '#fbf7ea', 0, 1.65, 1.065),
    part(soft(0.5, 0.18, 0.12, 0.05), '#c3cad0', 0, 2.42, 1.06, METAL),
    // A red heading and three lines of remarks
    part(box(0.8, 0.14, 0.02), '#c8283c', 0, 2, 1.09),
    part(box(0.8, 0.07, 0.02), INK, 0, 1.72, 1.09),
    part(box(0.8, 0.07, 0.02), INK, 0, 1.52, 1.09),
    part(box(0.5, 0.07, 0.02), INK, -0.15, 1.32, 1.09),
  ];
}

/** The Nutcracker, Regional Manager, on his wheels. */
export const managerShape = (): Shape =>
  join(...managerCart(), ...managerBody(), ...managerHead(), ...managerClipboard());

// ---- elves ----

/** No orange: from behind, on a loading dock, it looked like a traffic cone. */
export const ELF_COLORS = ['#2fae4e', '#d62f45', '#b04ad0'];

const stapler = () => [
  part(soft(0.95, 0.2, 0.8, 0.08), '#2b3a62', 0, 0.8, -0.62),
  part(soft(0.95, 0.13, 0.86, 0.06), '#8fa0b8', 0, 1, -0.64, METAL),
  part(soft(0.7, 0.05, 0.5, 0.02), '#f0c040', 0, 1.08, -0.6),
];

const cane = () => {
  const pieces = [part(ball(0.11, 10, 8), '#ffffff', 0.32, 0.88, -1.66, ICING)];
  for (let i = 0; i < 5; i++) {
    const stripe = tube(0.11, 0.11, 0.31, 12).rotateX(-Math.PI / 2);
    pieces.push(part(stripe, i % 2 ? '#d62f45' : '#ffffff', 0.32, 0.88, -0.3 - i * 0.3, ICING));
  }
  return pieces;
};

const bombs = () => {
  const rim = lathe(
    [
      [0.26, 0],
      [0.31, 0.04],
      [0.26, 0.08],
    ],
    16,
  );
  return [
    // A launcher, leaning back, with one bauble in it
    part(tube(0.27, 0.22, 0.75, 16).rotateX(-0.9), '#2b3a62', 0, 0.98, -0.55, METAL),
    part(rim.rotateX(-0.9), GOLD, 0, 1.19, -0.82, METAL),
    part(ball(0.25, 16, 12), '#b04ad0', 0, 1.24, -0.88, ICING),
    part(tube(0.06, 0.07, 0.09, 10), GOLD, 0, 1.5, -0.95, METAL),
  ];
};

/** What each elf holds in front of the chest, in the order of STAFF. */
const TOOLS = [stapler, cane, bombs];

const SKIN = '#f0b98e';
const TRIM = '#fff4e6';

function elfBoot(side: number): Shape[] {
  const x = side * 0.21;
  const boot = limb(0.13, [x, 0.12, 0.04], [x * 1.1, 0.12, -0.24], 10);
  return [
    // Striped sock, boot, and a bell on the toe
    part(tube(0.115, 0.115, 0.09, 12), '#d62f45', x, 0.29, 0, KNIT),
    part(tube(0.115, 0.115, 0.09, 12), TRIM, x, 0.2, 0, KNIT),
    inPlace(boot, '#3a2214', RUBBER),
    part(ball(0.07, 8, 6), '#ffc928', x * 1.15, 0.24, -0.4, METAL),
  ];
}

/** Knitted hat and felt robe in the elf's own colour, holding the tool. */
export function elfShape(who: number): Shape {
  const color = ELF_COLORS[who];
  const GLOVE = '#3a2a20';
  const robe = lathe(
    [
      [0.42, 0.3],
      [0.52, 0.34],
      [0.47, 0.5],
      [0.4, 0.8],
      [0.3, 1.12],
      [0.16, 1.24],
    ],
    20,
  );
  const belt = lathe(
    [
      [0.46, 0.5],
      [0.49, 0.54],
      [0.47, 0.6],
      [0.42, 0.62],
    ],
    20,
  );
  const ear = (side: number) => new THREE.ConeGeometry(0.12, 0.5, 9).rotateZ(side * -1.15);
  return join(
    inPlace(robe, color, FELT),
    part(hoop(0.49, 0.075, 8, 22), TRIM, 0, 0.34, 0, FELT),
    ...bothSides(elfBoot),
    inPlace(belt, '#2a1b12', RUBBER),
    part(soft(0.18, 0.16, 0.08, 0.03), GOLD, 0, 0.56, 0.46, METAL),
    // Arms and gloves. The left hand is a little further in.
    inPlace(limb(0.1, [-0.36, 1.02, -0.04], [-0.32, 0.86, -0.42]), color, FELT),
    inPlace(limb(0.1, [0.36, 1.02, -0.04], [0.34, 0.86, -0.42]), color, FELT),
    part(ball(0.12, 9, 7), GLOVE, -0.3, 0.86, -0.5, KNIT),
    part(ball(0.12, 9, 7), GLOVE, 0.34, 0.86, -0.5, KNIT),
    // Scarf
    part(hoop(0.25, 0.085, 8, 18), TRIM, 0, 1.17, 0, KNIT),
    // Head: ears, nose, eyes
    part(ball(0.34, 18, 14), SKIN, 0, 1.42),
    ...bothSides((side) => part(ear(side), SKIN, side * 0.5, 1.5)),
    part(ball(0.08, 9, 7), '#e0876a', 0, 1.4, -0.35),
    ...bothSides((side) => part(ball(0.045, 8, 6), '#1c120c', side * 0.12, 1.49, -0.31)),
    // Knitted hat: brim, cone, bobble
    part(hoop(0.33, 0.1, 9, 20), TRIM, 0, 1.63, 0, FELT),
    part(knittedHat(0.33, 0.98, 0.3), color, 0, 1.63, 0, KNIT),
    part(ball(0.14, 12, 9), TRIM, 0.12, 2.47, 0.32, FELT),
    ...TOOLS[who](),
  );
}

/** The company's idea of protection: dome, brim and ridge. The brim is at height 0. */
export function hardHatShape(): Shape {
  const YELLOW = '#ffcf1f';
  const dome = new THREE.SphereGeometry(0.47, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  return join(
    inPlace(dome.scale(1, 0.82, 1), YELLOW),
    part(tube(0.56, 0.56, 0.06, 22), YELLOW, 0, 0.02, -0.05),
    part(soft(0.12, 0.08, 0.86, 0.03), '#fff3c0', 0, 0.36, 0),
  );
}
