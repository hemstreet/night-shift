// Many copies of one shape, drawn in one go. Every frame: begin(), add() for each copy, end().
import * as THREE from 'three';

export type Pose = {
  x: number;
  y: number;
  z: number;
  /** The same in every direction, or one number for each. */
  size?: number | [number, number, number];
  pitch?: number;
  turn?: number;
  roll?: number;
  color?: THREE.Color;
  /** How far a hat trails behind its elf. */
  sway?: [number, number];
  /** 0 to 1: just been hit. */
  flash?: number;
};

const WHITE = new THREE.Color('#ffffff');
const matrix = new THREE.Matrix4();
const angles = new THREE.Euler();
const turning = new THREE.Quaternion();
const place = new THREE.Vector3();
const scale = new THREE.Vector3();

export class Batch {
  private mesh: THREE.InstancedMesh;
  private colors: THREE.InstancedBufferAttribute;
  /** Read by the shaders in materials.ts as "fx": sway across, sway along, flash, unused. */
  private extras: THREE.InstancedBufferAttribute;
  private count = 0;
  private most: number;

  constructor(
    scene: THREE.Scene,
    shape: THREE.BufferGeometry,
    material: THREE.Material,
    most: number,
    order = 0,
    hasShadow = false,
  ) {
    this.most = most;
    this.mesh = new THREE.InstancedMesh(shape, material, most);
    this.mesh.castShadow = hasShadow;
    this.mesh.receiveShadow = hasShadow;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3);
    this.extras = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    this.mesh.instanceColor = this.colors;
    shape.setAttribute('fx', this.extras);
    for (const list of [this.mesh.instanceMatrix, this.colors, this.extras]) {
      list.setUsage(THREE.DynamicDrawUsage);
    }
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  begin(): void {
    this.count = 0;
  }

  add(pose: Pose): void {
    if (this.count >= this.most) return;
    const { size = 1, sway = [0, 0] } = pose;
    place.set(pose.x, pose.y, pose.z);
    if (typeof size === 'number') scale.setScalar(size);
    else scale.set(...size);
    angles.set(pose.pitch ?? 0, pose.turn ?? 0, pose.roll ?? 0, 'XZY');
    turning.setFromEuler(angles);
    matrix.compose(place, turning, scale);
    this.mesh.setMatrixAt(this.count, matrix);
    (pose.color ?? WHITE).toArray(this.colors.array, this.count * 3);
    this.extras.setXYZW(this.count, sway[0], sway[1], pose.flash ?? 0, 0);
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const list of [this.mesh.instanceMatrix, this.colors, this.extras]) {
      list.clearUpdateRanges();
      list.addUpdateRange(0, this.count * list.itemSize);
      list.needsUpdate = true;
    }
  }
}
