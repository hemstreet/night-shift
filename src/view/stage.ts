// The camera, the lamps and the sums between a finger on the glass and a spot on the floor.
import * as THREE from 'three';
import type { Point } from '../rules/room.ts';
import { lit, reflections } from './materials.ts';
import { elfShape, ELF_COLORS } from './models.ts';

/** A place on the page, in pixels. A Point is a place on the floor, in metres. */
export type PagePoint = { left: number; top: number };

/** Pixels the read-outs need above and below the room. */
export type Margins = { top: number; bottom: number };

const TILT = 0.93;

/** These must stay in the picture: x, height, d. */
const EDGES: [number, number, number][] = [
  [-5.4, 0, 2.6],
  [5.5, 0, 5],
  [-5.4, 0, 10],
  [5.4, 1, 11],
  [-3.7, 0, -0.4],
];

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 0.5, 1, 90);
  private sun = new THREE.DirectionalLight('#ffb878', 2.7);
  private sharpness = Math.min(2, devicePixelRatio);
  private width = 1;
  private height = 1;
  private spot = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.sharpness);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color('#08090a');
    this.scene.fog = new THREE.Fog('#08090a', 32, 60);
    this.scene.environment = reflections(this.renderer);
    this.scene.environmentIntensity = 0.55;
    this.light();
  }

  /** One warm lamp that throws the shadows, cold moonlight behind, green from the monitors. */
  private light(): void {
    const { sun } = this;
    sun.position.set(-8, 15, -1.5);
    sun.target.position.set(0, 0, -7.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 3;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    const view = sun.shadow.camera;
    view.left = -11;
    view.right = 11;
    view.top = 10;
    view.bottom = -10;
    view.near = 2;
    view.far = 34;
    const moon = new THREE.DirectionalLight('#7fa8e8', 0.9);
    moon.position.set(6, 9, -16);
    const screen = new THREE.DirectionalLight('#46ffa4', 0.35);
    screen.position.set(9, 4, 8);
    const sky = new THREE.HemisphereLight('#8ea6b8', '#3c2817', 0.85);
    this.scene.add(sun, sun.target, sky, moon, screen);
  }

  /** High in the near corner. Backs off until the whole floor fits between the read-outs. */
  resize(margins: Margins): void {
    const box = this.renderer.domElement.parentElement!;
    const { camera } = this;
    this.width = box.clientWidth;
    this.height = box.clientHeight;
    this.renderer.setSize(this.width, this.height, false);
    camera.aspect = this.width / this.height;
    camera.rotation.set(-TILT, 0, 0);
    camera.updateProjectionMatrix();
    const highest = 1 - (2 * margins.top) / this.height;
    const lowest = -1 + (2 * margins.bottom) / this.height;
    const project = (x: number, y: number, d: number) => this.spot.set(x, y, -d).project(camera);
    for (let away = 15; away < 70; away += 0.25) {
      let middle = 7;
      let top = 0;
      let bottom = 0;
      for (let round = 0; round < 6; round++) {
        camera.position.set(0, Math.sin(TILT) * away, -middle + Math.cos(TILT) * away);
        camera.updateMatrixWorld();
        top = project(2.6, 2.6, 15.6).y;
        bottom = project(0, 0, -0.6).y;
        middle += ((top + bottom) / 2 - (highest + lowest) / 2) * away * 0.42;
      }
      const fits = top - bottom <= highest - lowest;
      const isWide = EDGES.every(([x, y, d]) => Math.abs(project(x, y, d).x) < 0.985);
      if (fits && isWide) break;
    }
    camera.updateMatrixWorld();
  }

  /** Where a spot in the room appears on the page. */
  toScreen(point: Point, height = 0): PagePoint {
    this.spot.set(point.x, height, -point.d).project(this.camera);
    return {
      left: (this.spot.x * 0.5 + 0.5) * this.width,
      top: (0.5 - this.spot.y * 0.5) * this.height,
    };
  }

  /** The spot on the floor under a place on the page. */
  toFloor(left: number, top: number): Point {
    const across = (left / this.width) * 2 - 1;
    const up = 1 - (top / this.height) * 2;
    this.ray.setFromCamera(new THREE.Vector2(across, up), this.camera);
    const hit = this.ray.ray.intersectPlane(this.floor, this.spot);
    return hit ? { x: hit.x, d: -hit.z } : { x: 0, d: 15 };
  }

  /** For a phone that cannot keep up: fewer pixels, then no cast shadows. False when it is as low as it goes. */
  softer(margins: Margins): boolean {
    if (this.sharpness <= 0.8 && !this.sun.castShadow) return false;
    if (this.sharpness <= 1.3) this.sun.castShadow = false;
    this.sharpness = Math.max(0.8, this.sharpness * 0.8);
    this.renderer.setPixelRatio(this.sharpness);
    this.resize(margins);
    return true;
  }

  /** One staff photo each, taken once at the start. */
  portraits(): string[] {
    const size = 132;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(13, 1, 0.5, 30);
    const material = lit({}, { rim: '#ffd9a0', rimK: 0.6, dark: 1.1 });
    const warm = new THREE.DirectionalLight('#ffd2a0', 3.4);
    const cold = new THREE.DirectionalLight('#8fffc8', 1.2);
    warm.position.set(-3, 5, -5);
    cold.position.set(4, 2, -1);
    scene.add(warm, cold);
    scene.background = new THREE.Color('#33413c');
    scene.environment = this.scene.environment;
    scene.environmentIntensity = 0.8;
    camera.position.set(-2.4, 2.1, -6.2);
    camera.lookAt(0.02, 1.62, -0.1);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(size, size, false);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const photos = ELF_COLORS.map((_, who) => {
      const elf = new THREE.Mesh(elfShape(who), material);
      scene.add(elf);
      this.renderer.render(scene, camera);
      canvas.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0);
      scene.remove(elf);
      elf.geometry.dispose();
      return canvas.toDataURL('image/jpeg', 0.86);
    });
    this.renderer.setPixelRatio(this.sharpness);
    return photos;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
