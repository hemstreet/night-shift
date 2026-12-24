// Pictures painted in code: the concrete floor, signs, the safety poster and soft light.
import * as THREE from 'three';
import { DOORS } from '../rules/room.ts';

type Pen = CanvasRenderingContext2D;

/** The floor picture covers the square from -REACH to REACH across, and from -4 metres away from the camera. */
export const REACH = 11;
const SIZE = 1024;
const PER_METRE = SIZE / (2 * REACH);
const SLAB = 3.1 * PER_METRE;
const YELLOW = '232,182,60';

let seed = 9;
/** Always the same luck, so the floor has the same stains every night. */
function luck(): number {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

const acrossOf = (x: number) => (x + REACH) * PER_METRE;
const downOf = (d: number) => SIZE - (d + 4) * PER_METRE;

export function paint(
  width: number,
  height: number,
  draw: (pen: Pen) => void,
  isData = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Draws something square to the walls instead of the screen. */
function turned(pen: Pen, draw: () => void): void {
  pen.save();
  pen.translate(acrossOf(1.6), downOf(16.9));
  pen.rotate(Math.PI / 4);
  draw();
  pen.restore();
}

function joints(pen: Pen, style: string, width: number): void {
  pen.strokeStyle = style;
  pen.lineWidth = width;
  for (let slab = -8; slab < 9; slab++) {
    pen.beginPath();
    pen.moveTo(slab * SLAB, -900);
    pen.lineTo(slab * SLAB, 1400);
    pen.moveTo(-900, slab * SLAB);
    pen.lineTo(1400, slab * SLAB);
    pen.stroke();
  }
}

function blotches(pen: Pen, count: number, from: number, to: number, color: () => string): void {
  for (let i = 0; i < count; i++) {
    pen.fillStyle = color();
    const radius = from + luck() * (to - from);
    const flat = radius * (0.4 + luck() * 0.6);
    pen.beginPath();
    pen.ellipse(luck() * SIZE, luck() * SIZE, radius, flat, luck() * 3, 0, 7);
    pen.fill();
  }
}

const SPILLS = [
  { x: 2.7, d: 9.6, radius: 1.2 },
  { x: -3.4, d: 8.2, radius: 0.8 },
  { x: 0.4, d: 12.6, radius: 1.1 },
  { x: -1, d: 2, radius: 0.8 },
];

function spills(pen: Pen, color: string): void {
  pen.fillStyle = color;
  for (const { x, d, radius } of SPILLS) {
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4;
      const size = radius * PER_METRE * 0.55;
      const across = acrossOf(x) + Math.cos(angle) * size * 0.7;
      const down = downOf(d) + Math.sin(angle) * size * 0.5;
      const wide = size * (0.5 + (i % 3) * 0.2);
      const high = size * (0.35 + (i % 4) * 0.12);
      pen.beginPath();
      pen.ellipse(across, down, wide, high, angle, 0, 7);
      pen.fill();
    }
  }
}

function tyreMarksAndCracks(pen: Pen): void {
  pen.strokeStyle = 'rgba(12,12,14,.2)';
  pen.lineWidth = 10;
  for (let i = 0; i < 8; i++) {
    const across = luck() * 700;
    for (const track of [0, 34]) {
      pen.beginPath();
      pen.arc(across, 200 + i * 40, 90 + i * 20 + track, i, i + 1.4);
      pen.stroke();
    }
  }
  pen.strokeStyle = 'rgba(16,16,18,.5)';
  pen.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) {
    let x = luck() * 700 - 60;
    let y = luck() * 700;
    pen.beginPath();
    pen.moveTo(x, y);
    for (let bend = 0; bend < 7; bend++) {
      x += (luck() - 0.4) * 30;
      y += (luck() - 0.4) * 30;
      pen.lineTo(x, y);
    }
    pen.stroke();
  }
}

/** A hatched box in front of every door: things come out of here. */
function doorBoxes(pen: Pen): void {
  for (const door of DOORS) {
    pen.save();
    pen.translate(acrossOf(door.x), downOf(door.d));
    pen.rotate(Math.atan2(-door.facingD, door.facingX) - Math.PI / 2);
    pen.beginPath();
    pen.rect(-1.55 * PER_METRE, 0.35 * PER_METRE, 3.1 * PER_METRE, 1.15 * PER_METRE);
    pen.strokeStyle = `rgba(${YELLOW},.55)`;
    pen.lineWidth = 5;
    pen.stroke();
    pen.clip();
    pen.lineWidth = 8;
    pen.strokeStyle = `rgba(${YELLOW},.3)`;
    for (let stripe = -6; stripe < 12; stripe++) {
      pen.beginPath();
      pen.moveTo(stripe * 24 - 80, 0);
      pen.lineTo(stripe * 24, 90);
      pen.stroke();
    }
    pen.restore();
  }
}

/** Nothing beyond the walls and kerbs but the dark. */
function cutToRoom(pen: Pen): void {
  const rim = [
    [-5.6, 1.6],
    [-5.6, 9.7],
    [1.6, 17.1],
    [5.8, 12.9],
    [5.8, 3.4],
    [1.3, -1],
    [-2.6, -1],
    [-3.4, -0.6],
  ];
  pen.globalCompositeOperation = 'destination-out';
  pen.fillStyle = '#000';
  pen.beginPath();
  pen.rect(0, 0, SIZE, SIZE);
  rim.forEach(([x, d], i) => {
    if (i) pen.lineTo(acrossOf(x), downOf(d));
    else pen.moveTo(acrossOf(x), downOf(d));
  });
  pen.closePath();
  pen.fill('evenodd');
}

/** Poured concrete, laid square to the walls, driven over for years. */
export function floorPicture(): THREE.CanvasTexture {
  return paint(SIZE, SIZE, (pen) => {
    pen.fillStyle = '#5e6773';
    pen.fillRect(0, 0, SIZE, SIZE);
    const dirt = () => `rgba(${luck() < 0.5 ? '24,25,28' : '206,200,188'},${luck() * 0.075})`;
    const grit = () => `rgba(${luck() < 0.6 ? '20,20,24' : '225,220,208'},${luck() * 0.32})`;
    blotches(pen, 2600, 2, 28, dirt);
    blotches(pen, 5000, 0.5, 1.6, grit);
    turned(pen, () => {
      joints(pen, 'rgba(214,208,196,.16)', 7);
      joints(pen, 'rgba(14,15,18,.8)', 3);
      tyreMarksAndCracks(pen);
    });
    spills(pen, 'rgba(26,20,18,.05)');
    doorBoxes(pen);
    blotches(pen, 700, 1, 9, () => `rgba(112,114,118,${luck() * 0.3})`);
    cutToRoom(pen);
  });
}

/** Dull concrete with a few wet patches that catch the lamps. */
export function floorRoughness(): THREE.CanvasTexture {
  return paint(
    SIZE / 2,
    SIZE / 2,
    (pen) => {
      pen.scale(0.5, 0.5);
      pen.fillStyle = 'rgb(0,176,0)';
      pen.fillRect(0, 0, SIZE, SIZE);
      blotches(pen, 900, 6, 46, () => `rgba(0,${luck() < 0.5 ? 120 : 220},0,.12)`);
      turned(pen, () => joints(pen, 'rgb(0,235,0)', 4));
      spills(pen, 'rgba(0,40,0,.3)');
    },
    true,
  );
}

const FONT = 'Arial, sans-serif';

export function sign(text: string, ink: string, paper: string, width = 256, height = 96) {
  return paint(width, height, (pen) => {
    pen.fillStyle = paper;
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = ink;
    pen.font = `900 ${height * 0.72}px ${FONT}`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, width / 2, height * 0.55, width * 0.92);
  });
}

/** The company takes safety seriously. */
export function safetyPoster(): THREE.CanvasTexture {
  return paint(380, 260, (pen) => {
    pen.fillStyle = '#e9dfc4';
    pen.fillRect(0, 0, 380, 260);
    pen.fillStyle = '#1c6b46';
    pen.fillRect(12, 12, 356, 58);
    pen.fillStyle = '#f4f7ee';
    pen.textAlign = 'center';
    pen.font = `900 38px ${FONT}`;
    pen.fillText('SAFETY FIRST', 190, 55, 330);
    pen.fillStyle = '#23211c';
    pen.font = `900 28px ${FONT}`;
    pen.fillText('DAYS SINCE LAST', 190, 108, 340);
    pen.fillText('INCIDENT', 190, 140, 340);
    pen.fillStyle = '#17191c';
    pen.fillRect(140, 154, 100, 90);
    pen.fillStyle = '#ff5a3c';
    pen.font = `900 84px ${FONT}`;
    pen.fillText('0', 190, 230);
  });
}

/** Moonlight through a skylight. */
export function windowLight(): THREE.CanvasTexture {
  return paint(256, 256, (pen) => {
    pen.filter = 'blur(3px)';
    pen.fillStyle = '#fff';
    for (let column = 0; column < 3; column++) {
      for (let row = 0; row < 4; row++) {
        pen.globalAlpha = 0.5 + 0.1 * ((column + row) % 3);
        pen.fillRect(46 + column * 58, 26 + row * 53, 48, 43);
      }
    }
  });
}

export function softLight(): THREE.CanvasTexture {
  return paint(128, 128, (pen) => {
    const fade = pen.createRadialGradient(64, 64, 2, 64, 64, 64);
    fade.addColorStop(0, 'rgba(255,255,255,1)');
    fade.addColorStop(0.4, 'rgba(255,255,255,.42)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 128, 128);
  });
}
