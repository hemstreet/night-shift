// Gingerbread, toy soldiers and the manager.
import * as THREE from 'three';
import type { Shift } from '../rules/shift.ts';
import { TICKS } from '../rules/shift.ts';
import { CROWD, type Enemy } from '../rules/crowd.ts';
import { Batch } from './batch.ts';
import { between } from './crew.ts';
import { gingerbreadBody, gingerbreadHead, managerShape, soldierShape } from './models.ts';
import { lit } from './materials.ts';

const MOST = 80;
const RED = '#ff3b20';

const flat = (shape: THREE.BufferGeometry) => shape.rotateX(-Math.PI / 2);

const overlay = (color: string, opacity: number) =>
  new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });

export class Horde {
  private bodies: Batch;
  private heads: Batch;
  private soldiers: Batch;
  private manager: Batch;
  private shadow: Batch;
  /** What the manager can see and block, drawn on the floor in front of him. */
  private view: Batch;
  private stamp: Batch;
  private stampEdge: Batch;

  constructor(scene: THREE.Scene, shadow: Batch) {
    this.shadow = shadow;
    const baked = lit({}, { many: true, rim: '#ffb27a', rimK: 0.42 });
    this.bodies = new Batch(scene, gingerbreadBody(), baked, MOST, 0, true);
    this.heads = new Batch(scene, gingerbreadHead(), baked, MOST, 0, true);
    this.soldiers = new Batch(scene, soldierShape(), baked, 30, 0, true);
    this.manager = new Batch(scene, managerShape(), baked, 2, 0, true);
    const half = Math.acos(CROWD.blockSpread);
    const wedge = flat(new THREE.CircleGeometry(1, 28, -Math.PI / 2 - half, half * 2));
    this.view = new Batch(scene, wedge, overlay(RED, 0.3), 2, 2);
    this.stamp = new Batch(scene, flat(new THREE.CircleGeometry(1, 32)), overlay(RED, 0.4), 2, 2);
    const edge = flat(new THREE.RingGeometry(0.93, 1, 40));
    this.stampEdge = new Batch(scene, edge, overlay(RED, 0.9), 2, 2);
  }

  private get batches(): Batch[] {
    const { bodies, heads, soldiers, manager, view, stamp, stampEdge } = this;
    return [bodies, heads, soldiers, manager, view, stamp, stampEdge];
  }

  draw(shift: Shift, share: number, time: number): void {
    for (const batch of this.batches) batch.begin();
    for (const enemy of shift.enemies) {
      if (enemy.kind === 'manager') this.drawManager(enemy, share, time);
      else this.drawWalker(enemy, share, time);
    }
    for (const batch of this.batches) batch.end();
  }

  private drawWalker(enemy: Enemy, share: number, time: number): void {
    const at = between(enemy.before, enemy.at, share);
    const x = at.x;
    const z = -at.d;
    const moveX = enemy.at.x - enemy.before.x;
    const moveD = enemy.at.d - enemy.before.d;
    const isStill = enemy.dazed > 0;
    const phase = isStill ? 0 : time * 10 + enemy.id * 1.7;
    const hop = isStill ? 0 : Math.abs(Math.sin(phase));
    const turn = moveX || moveD ? Math.atan2(moveX, -moveD) * 0.75 : 0;
    const flash = enemy.flash / 7;
    const isSoldier = enemy.kind === 'soldier';
    const shade = isSoldier ? 0.75 : 0.52;
    this.shadow.add({ x, y: 0.03, z, size: [shade, 1, shade] });
    if (isSoldier) {
      const roll = Math.sin(phase * 0.5) * 0.09;
      this.soldiers.add({ x, y: hop * 0.12, z, size: 1.05, turn, roll, flash });
      return;
    }
    const roll = isStill ? 0.35 : Math.sin(phase) * 0.14;
    const y = hop * 0.26;
    this.bodies.add({ x, y, z, size: 1.05, turn, roll, flash });
    this.heads.add({
      x: x - roll * 1.2,
      y: y + 1.36,
      z,
      size: 1.12,
      turn,
      roll: roll * 1.6,
      flash,
    });
  }

  private drawManager(enemy: Enemy, share: number, time: number): void {
    const at = between(enemy.before, enemy.at, share);
    const x = at.x;
    const z = -at.d;
    const turn = Math.atan2(enemy.lookX, -enemy.lookD);
    const isWriting = enemy.paperwork > 0;
    const pitch = isWriting ? 0.12 + Math.sin(time * 9) * 0.03 : 0;
    const flash = enemy.flash / 16;
    this.shadow.add({ x, y: 0.03, z, size: [1.25, 1, 1.25] });
    this.manager.add({
      x,
      y: 0,
      z,
      size: 0.98,
      turn,
      pitch,
      roll: Math.sin(time * 3) * 0.03,
      flash,
    });
    if (!isWriting) this.view.add({ x, y: 0.05, z, size: [3.1, 1, 3.1], turn });
    if (!enemy.stampAt) return;
    const { stampAt } = enemy;
    const left = Math.max(0, enemy.stampIn / TICKS / CROWD.stampWarning);
    const full = CROWD.stampRadius;
    const grown = full * (1 - left);
    this.stampEdge.add({ x: stampAt.x, y: 0.06, z: -stampAt.d, size: [full, 1, full] });
    this.stamp.add({ x: stampAt.x, y: 0.055, z: -stampAt.d, size: [grown, 1, grown] });
  }
}
