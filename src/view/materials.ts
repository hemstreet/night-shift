// What things are made of. A small set of generated grain pictures, one lit material that reads them, one for ghosts,
// and the room that shiny things reflect.
import * as THREE from 'three';

/** Every painted part says what it is made of. The number picks its grain picture and its line in SURFACES. */
export const PAINT = 0;
export const DOUGH = 1;
export const KNIT = 2;
export const WOOD = 3;
export const METAL = 4;
export const ICING = 5;
export const CARD = 6;
export const FELT = 7;
export const RUBBER = 8;
export const WALL = 9;

type Surface = {
  /** How often the grain picture repeats in a metre. */
  repeats: number;
  metalness: number;
  /** How deep the grain looks. */
  bump: number;
};

/** In the order of the numbers above. */
const SURFACES: Surface[] = [
  { repeats: 0.9, metalness: 0, bump: 0.012 }, // paint
  { repeats: 1.5, metalness: 0, bump: 0.05 }, // dough
  { repeats: 2.1, metalness: 0, bump: 0.05 }, // knit
  { repeats: 0.9, metalness: 0, bump: 0.018 }, // wood
  { repeats: 0.8, metalness: 0.8, bump: 0.008 }, // metal
  { repeats: 1.6, metalness: 0, bump: 0.016 }, // icing
  { repeats: 0.9, metalness: 0, bump: 0.018 }, // card
  { repeats: 2.2, metalness: 0, bump: 0.035 }, // felt
  { repeats: 1.2, metalness: 0, bump: 0.02 }, // rubber
  { repeats: 0.32, metalness: 0, bump: 0.05 }, // wall
];

// ---- the grain pictures ----

/** Each grain picture is this many pixels wide and high, and repeats without a seam. */
const SIZE = 128;

let seed = 77;
/** Always the same luck, so everything has the same grain every night. The order of the calls matters. */
function luck(): number {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

const smooth = (share: number) => share * share * (3 - 2 * share);

/** A value from 0 to 1 for every pixel of a grain picture. */
type Noise = (x: number, y: number) => number;

/** Soft random blotches without a seam, this many of them across the picture. */
function cloud(cells: number): Noise {
  const values = Float32Array.from({ length: cells * cells }, luck);
  const valueAt = (column: number, row: number) =>
    values[((row + cells) % cells) * cells + ((column + cells) % cells)];
  return (x, y) => {
    const across = (x / SIZE) * cells;
    const down = (y / SIZE) * cells;
    const column = Math.floor(across);
    const row = Math.floor(down);
    const right = smooth(across - column);
    const below = smooth(down - row);
    const upper = valueAt(column, row) * (1 - right) + valueAt(column + 1, row) * right;
    const lower = valueAt(column, row + 1) * (1 - right) + valueAt(column + 1, row + 1) * right;
    return upper * (1 - below) + lower * below;
  };
}

/** Little round holes: 1 in the middle of one, 0 or less outside all of them. */
function holes(count: number): Noise {
  const all = Array.from({ length: count }, () => ({
    x: luck() * SIZE,
    y: luck() * SIZE,
    radius: 1 + luck() * 2.6,
  }));
  return (x, y) => {
    let deepest = 0;
    for (const hole of all) {
      // The picture repeats, so a hole at one edge also shows at the other.
      const across = Math.abs(x - hole.x);
      const down = Math.abs(y - hole.y);
      const gap = Math.hypot(Math.min(across, SIZE - across), Math.min(down, SIZE - down));
      deepest = Math.max(deepest, 1 - gap / hole.radius);
    }
    return deepest;
  };
}

/** One pixel of grain, each from 0 to 1. Around 0.48, light leaves the colour of the part as it is. */
type Grain = { light: number; rough: number; height: number };

/** One layer for each kind of surface. Red says how light it is, green how rough, blue how high. */
function paintGrains(): THREE.DataArrayTexture {
  const big = cloud(5);
  const middle = cloud(17);
  const fine = cloud(64);
  const streaks = cloud(40);
  const pores = holes(70);

  /** In the order of the numbers at the top. */
  const painters: ((x: number, y: number) => Grain)[] = [
    function paint(x, y) {
      return {
        light: 0.47 + big(x, y) * 0.06,
        rough: 0.4 + middle(x, y) * 0.12,
        height: fine(x, y) * 0.5,
      };
    },

    /** Baked: browner in places, full of little holes. */
    function dough(x, y) {
      const pore = pores(x, y);
      const patch = middle(x, y);
      const crumb = fine(x, y);
      return {
        light: 0.36 + big(x, y) * 0.2 + patch * 0.1 + crumb * 0.05 - pore * 0.2,
        rough: 0.78 + patch * 0.14,
        height: 0.45 + patch * 0.35 + crumb * 0.2 - pore * 0.7,
      };
    },

    /** Rows of little Vs. */
    function knit(x, y) {
      const stitchWidth = 16;
      const rowHeight = 8;
      const row = Math.floor(y / rowHeight);
      const fromMiddle = Math.abs((x % stitchWidth) / stitchWidth - 0.5) * 2;
      const along = ((y + (1 - fromMiddle) * 7) % rowHeight) / rowHeight;
      const thickness = Math.sin(Math.PI * Math.min(1, fromMiddle * 1.1 + 0.05));
      const yarn = Math.sin(Math.PI * along) * (0.55 + 0.45 * thickness);
      return {
        light: 0.27 + yarn * 0.26 + fine(x, y + row) * 0.05,
        rough: 0.95,
        height: yarn,
      };
    },

    /** Paint, brushed on and chipped. */
    function wood(x, y) {
      const stroke = streaks(x, y * 0.12);
      const chip = middle(x, y) > 0.86 ? 1 : 0;
      return {
        light: 0.42 + stroke * 0.14 - chip * 0.1,
        rough: 0.42 + stroke * 0.16 + chip * 0.3,
        height: stroke * 0.7 - chip * 0.5,
      };
    },

    /** Scratched one way, and dull in patches. */
    function metal(x, y) {
      const scratch = streaks(x * 0.1, y);
      const patch = big(x, y);
      return {
        light: 0.4 + scratch * 0.12 + patch * 0.1,
        rough: 0.28 + patch * 0.3 + scratch * 0.1,
        height: scratch * 0.4,
      };
    },

    /** Smooth and a little uneven. */
    function icing(x, y) {
      const patch = middle(x, y);
      return {
        light: 0.48 + big(x, y) * 0.05,
        rough: 0.24 + patch * 0.12,
        height: big(x, y) * 0.7 + patch * 0.3,
      };
    },

    /** The ribs inside cardboard just show through. */
    function card(x, y) {
      const rib = Math.sin((x / SIZE) * Math.PI * 2 * 22);
      const fibre = fine(x, y);
      return {
        light: 0.41 + big(x, y) * 0.1 + fibre * 0.05 + rib * 0.012,
        rough: 0.9,
        height: 0.5 + rib * 0.3 + fibre * 0.2,
      };
    },

    /** Two layers of fibres, one across the other. */
    function felt(x, y) {
      const fibre = fine(x, y);
      const crossing = fine(y + 31, x * 2);
      return {
        light: 0.38 + fibre * 0.13 + crossing * 0.09,
        rough: 1,
        height: fibre * 0.6 + crossing * 0.4,
      };
    },

    function rubber(x, y) {
      const patch = middle(x, y);
      return {
        light: 0.42 + patch * 0.1,
        rough: 0.72 + patch * 0.2,
        height: fine(x, y) * 0.5,
      };
    },

    /** Painted blocks. Every other row is moved along by half a block. */
    function wall(x, y) {
      const row = Math.floor(y / 16);
      const isJoint = y % 16 < 1.4 || (x + (row % 2) * 16) % 32 < 1.4;
      const joint = isJoint ? 1 : 0;
      const patch = middle(x, y);
      return {
        light: 0.34 + big(x, y) * 0.16 + patch * 0.07 - joint * 0.13,
        rough: 0.62 + patch * 0.25,
        height: 0.7 + patch * 0.2 - joint * 0.8,
      };
    },
  ];

  const pixels = new Uint8Array(SIZE * SIZE * 4 * painters.length);
  const toByte = (value: number) => Math.max(0, Math.min(255, value * 255));
  painters.forEach((paintPixel, layer) => {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const { light, rough, height } = paintPixel(x, y);
        const at = (layer * SIZE * SIZE + y * SIZE + x) * 4;
        pixels[at] = toByte(light);
        pixels[at + 1] = toByte(rough);
        pixels[at + 2] = toByte(height);
        pixels[at + 3] = 255;
      }
    }
  });

  const texture = new THREE.DataArrayTexture(pixels, SIZE, SIZE, painters.length);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Painted once, when the first material asks for it. */
let grains: THREE.DataArrayTexture | null = null;

// ---- the lit material ----

/** Where the work lamps hang: x, z, reach. The floor and everybody on it are lit by the same lamps. */
export const LAMPS: [number, number, number][] = [
  [-2.3, -9.6, 4.6],
  [2.6, -11.4, 4.4],
  [-2.6, -4.2, 4.2],
  [2.5, -5.6, 4.4],
  [0, -0.6, 3.4],
];

/** A number the way shaders want it: always with a decimal point. */
const decimal = (value: number, digits = 2) => value.toFixed(digits);

/** How much lamp light falls on a spot of the floor: 0 far from every lamp, 1.25 at most. */
const LAMP_LIGHT = `
  float lampLight( vec2 spot ) {
    float light = 0.;
    vec2 away;
    ${LAMPS.map(
      ([x, z, reach]) => `
    away = spot - vec2( ${decimal(x)}, ${decimal(z)} );
    light += exp( -dot( away, away ) / ${decimal(reach * reach)} );`,
    ).join('')}
    return min( light, 1.25 );
  }`;

/** SURFACES for the shader: repeats, metalness, bump. */
const SURFACE_TABLE = `
  const vec3 SURFACES[ ${SURFACES.length} ] = vec3[ ${SURFACES.length} ](
    ${SURFACES.map(
      ({ repeats, metalness, bump }) =>
        `vec3( ${decimal(repeats, 3)}, ${decimal(metalness, 3)}, ${decimal(bump, 3)} )`,
    ).join(',\n    ')}
  );`;

/** Handed from the vertex shader to the fragment shader: what a part is made of, and where on the shape we are. */
const GRAIN_VARYINGS = `
  flat varying float vKind;
  varying vec3 vShapeSpot;
  varying vec3 vShapeNormal;`;

/**
 * Three pictures would be needed to cover a shape from all sides. This takes only the one that faces the surface most.
 * The slopes are worked out before choosing, otherwise a line would show where one side meets the next.
 */
const READ_GRAIN = `
  int kindNumber = int( vKind + 0.5 );
  vec3 surface = SURFACES[ kindNumber ];
  vec3 facing = abs( vShapeNormal );
  vec3 place = vShapeSpot * surface.x;
  vec3 placeRight = dFdx( place );
  vec3 placeUp = dFdy( place );
  vec2 grainSpot;
  vec2 stepRight;
  vec2 stepUp;
  if ( facing.y > facing.x && facing.y > facing.z ) {
    grainSpot = place.xz;
    stepRight = placeRight.xz;
    stepUp = placeUp.xz;
  } else if ( facing.x > facing.z ) {
    grainSpot = place.zy;
    stepRight = placeRight.zy;
    stepUp = placeUp.zy;
  } else {
    grainSpot = place.xy;
    stepRight = placeRight.xy;
    stepUp = placeUp.xy;
  }
  // Red is light, green is rough, blue is height.
  vec4 grain = textureGrad( grains, vec3( grainSpot, float( kindNumber ) ), stepRight, stepUp );
  diffuseColor.rgb *= grain.r * 2.1;`;

/** Tilts the surface where the grain rises or falls, one screen pixel to the right and one up. */
const BUMP = `
  {
    vec3 acrossSurface = dFdx( - vViewPosition );
    vec3 upSurface = dFdy( - vViewPosition );
    vec3 tiltRight = cross( upSurface, normal );
    vec3 tiltUp = cross( normal, acrossSurface );
    float area = dot( acrossSurface, tiltRight );
    float layer = float( kindNumber );
    float right = textureGrad( grains, vec3( grainSpot + stepRight, layer ), stepRight, stepUp ).b;
    float up = textureGrad( grains, vec3( grainSpot + stepUp, layer ), stepRight, stepUp ).b;
    vec3 slope = ( right - grain.b ) * tiltRight + ( up - grain.b ) * tiltUp;
    normal = normalize( abs( area ) * normal - sign( area ) * slope * surface.z );
  }`;

/** A knitted hat trails behind its elf: the higher above the brim, the further. */
const SWAY = `
    float aboveBrim = max( position.y - 1.5, 0. );`;

export type Lit = {
  /** The colour of the light along the outline of a shape, and how strong it is (0 to 1). */
  rim?: string;
  rimK?: number;
  /** A flat picture that brings its own colours and roughness, like the floor: no grain and no rim. */
  floor?: boolean;
  /** How bright it stays where no lamp shines. 1 is as it is painted. */
  dark?: number;
  /** Drawn by a Batch, which adds the attribute "fx" for each copy. */
  many?: boolean;
};

/**
 * The one lit material: the standard one of Three.js, with grain, work lamps and a rim of light added to its shaders.
 * A Batch says what changes for each copy: how far the hat trails, and how hard it was just hit.
 */
export function lit(parameters: THREE.MeshStandardMaterialParameters = {}, look: Lit = {}) {
  const { floor: isFloor = false, dark = 0.72, rimK = 0 } = look;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: !isFloor,
    roughness: 1,
    metalness: 1,
    ...parameters,
  });
  grains ??= paintGrains();
  const rim = new THREE.Color(look.rim ?? '#ffffff');
  if (look.many) material.defines = { ...material.defines, MANY: '' };
  // Materials that look different need shaders of their own. Three.js compares this text to know.
  const key = JSON.stringify([look, !!parameters.map]);
  material.customProgramCacheKey = () => 'lit' + key;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.grains = { value: grains };
    shader.uniforms.rim = { value: rim };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
  varying vec2 vRoomSpot;
  ${isFloor ? '' : `attribute float kind;${GRAIN_VARYINGS}`}
  #ifdef MANY
    // Sway across, sway along, flash, unused.
    attribute vec4 fx;
    varying float vFlash;
  #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  ${isFloor ? '' : 'vKind = kind; vShapeSpot = position; vShapeNormal = normal;'}
  vec4 roomSpot = vec4( position, 1. );
  #ifdef MANY
    ${SWAY}
    transformed.xz += fx.xy * aboveBrim * aboveBrim;
    vFlash = fx.z;
    roomSpot = instanceMatrix * roomSpot;
  #endif
  vRoomSpot = ( modelMatrix * roomSpot ).xz;`,
      );

    let fragment = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
  uniform highp sampler2DArray grains;
  uniform vec3 rim;
  varying vec2 vRoomSpot;
  ${isFloor ? '' : GRAIN_VARYINGS}
  #ifdef MANY
    varying float vFlash;
  #endif
  ${LAMP_LIGHT}
  ${SURFACE_TABLE}`,
    );
    if (!isFloor) {
      fragment = fragment
        .replace('#include <color_fragment>', `#include <color_fragment>${READ_GRAIN}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = grain.g;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surface.y;')
        .replace('#include <normal_fragment_maps>', BUMP);
    }
    const unlit = isFloor ? 0.16 : dark;
    const lampShare = isFloor ? 0.56 : 1.12 - dark;
    const outline = `
  float edge = pow( 1. - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.5 );
  outgoingLight += rim * edge * ${decimal(rimK)};
  #ifdef MANY
    // Just hit: nearly white for a moment.
    vec3 white = vec3( 1., .97, .9 ) * ( .75 + edge );
    outgoingLight = mix( outgoingLight, white, min( vFlash, 1. ) );
  #endif`;
    shader.fragmentShader = fragment.replace(
      '#include <opaque_fragment>',
      `outgoingLight *= ${decimal(unlit)} + ${decimal(lampShare)} * lampLight( vRoomSpot );
  ${isFloor ? '' : outline}
  #include <opaque_fragment>`,
    );
  };
  return material;
}

// ---- ghosts ----

/**
 * An elf that is not there yet: glowing, with scan lines, brightest at the edges. The plan stands these where each elf
 * will be. time is in seconds; the caller keeps it up to date and the scan lines move with it.
 */
export function ghostly(time: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    toneMapped: false,
    vertexShader: `
  attribute vec3 color;
  attribute vec4 fx;
  varying vec3 vColor;
  varying vec3 vTint;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  varying float vHeight;
  void main() {
    vColor = color;
    vTint = instanceColor;
    vec3 bent = position;
    ${SWAY}
    bent.xz += fx.xy * aboveBrim * aboveBrim;
    vec4 roomSpot = modelMatrix * instanceMatrix * vec4( bent, 1. );
    vec4 cameraSpot = viewMatrix * roomSpot;
    vHeight = roomSpot.y;
    vToCamera = -cameraSpot.xyz;
    vNormal = mat3( viewMatrix * modelMatrix * instanceMatrix ) * normal;
    gl_Position = projectionMatrix * cameraSpot;
  }`,
    fragmentShader: `
  uniform float time;
  varying vec3 vColor;
  varying vec3 vTint;
  varying vec3 vNormal;
  varying vec3 vToCamera;
  varying float vHeight;
  void main() {
    float edge = pow( 1. - abs( dot( normalize( vNormal ), normalize( vToCamera ) ) ), 1.5 );
    float grey = dot( vColor, vec3( .35, .55, .1 ) );
    float scanLine = .84 + .16 * sin( vHeight * 34. - time * 7. );
    vec3 faded = mix( vColor, vec3( grey ), .5 ) * .85 + .05;
    vec3 glow = faded * vTint + vTint * edge * .8;
    gl_FragColor = vec4( glow * scanLine, .56 + .4 * edge );
    #include <colorspace_fragment>
  }`,
  });
}

// ---- reflections ----

type Panel = {
  /** Width, height, depth. */
  size: [number, number, number];
  /** x, height, z. */
  at: [number, number, number];
  color: string;
  brightness: number;
};

/** The room as shiny things see it. */
const PANELS: Panel[] = [
  // Dark walls and a wooden floor.
  { size: [20, 9, 24], at: [0, 3, 0], color: '#241d18', brightness: 1 },
  { size: [20, 0.1, 24], at: [0, -1.4, 0], color: '#5a4632', brightness: 0.8 },
  // Three strips of orange light overhead.
  { size: [0.9, 0.1, 9], at: [-5, 7, -1], color: '#ffb066', brightness: 14 },
  { size: [0.9, 0.1, 9], at: [0, 7, -1], color: '#ffb066', brightness: 14 },
  { size: [0.9, 0.1, 9], at: [5, 7, -1], color: '#ffb066', brightness: 14 },
  // A green monitor, cold light at the doors, and a skylight.
  { size: [0.1, 3, 5], at: [-9.6, 2, 5], color: '#38ff9a', brightness: 3 },
  { size: [6, 3.4, 0.1], at: [4, 1.5, -11.6], color: '#9cc4ea', brightness: 4 },
  { size: [5, 0.1, 5], at: [3, 7.3, 7], color: '#8fb4e0', brightness: 5 },
];

/** Takes one blurred picture of those panels, for everything shiny to reflect. */
export function reflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const panels = PANELS.map(({ size, at, color, brightness }) => {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(brightness),
        side: THREE.DoubleSide,
      }),
    );
    panel.position.set(...at);
    scene.add(panel);
    return panel;
  });
  const generator = new THREE.PMREMGenerator(renderer);
  const { texture } = generator.fromScene(scene, 0.035);
  generator.dispose();
  for (const panel of panels) {
    panel.geometry.dispose();
    panel.material.dispose();
  }
  return texture;
}
