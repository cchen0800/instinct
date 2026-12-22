// The two looks of the 3D scene, and the one switch between them.
//
// "real" (Lifelike, the default): surfaces react to light like real things. Cloth is matte, skin has
// a soft sheen, a blade is polished steel, stone has grain. A warm sun casts soft shadows, the sky
// lights the shaded side, and a light from behind draws a bright edge around each fighter.
//
// "flat": every surface uses a few solid bands of its color, so the scene reads like clean 2D art.
//
// "ascii" (Letters, the default since 2026-12-21): the scene is lit like Lifelike, then drawn as
// rows of small letters on black (see ascii.ts). The lighting still matters: it decides which
// letters are heavy and which are light.
//
// All 3D scenes (matches, menus, portraits) get their materials, lights and renderer settings here,
// so the look stays the same everywhere and changes everywhere at once.
import * as THREE from 'three';
import type { StageTheme } from '../sim/stage.ts';

export type LookMode = 'ascii' | 'real' | 'flat';

/** What a surface is made of. It sets how rough or shiny the Lifelike look draws it. */
export type Surface = 'cloth' | 'skin' | 'leather' | 'metal' | 'stone' | 'hair' | 'fur' | 'glow';

/** A material a body or stage piece can use in either look. Both kinds have a color and a glow. */
export type BodyMat = THREE.MeshToonMaterial | THREE.MeshStandardMaterial;

function savedLook(): LookMode {
  try {
    const raw = globalThis.localStorage?.getItem('instinct.settings');
    const s = raw ? JSON.parse(raw) : null;
    // A save from before the Letters look (format 4) moves to it once; see loadSettings.
    if (s && (s.v ?? 0) >= 5 && (s.look === 'flat' || s.look === 'ascii')) return s.look;
  } catch {
    // No storage: use the default.
  }
  return 'real';
}

/** The look in use. `version` goes up on every change, so scenes know to rebuild. */
export const look = { mode: savedLook(), version: 1 };

export function setLook(mode: LookMode): void {
  if (look.mode === mode) return;
  look.mode = mode;
  look.version++;
}

/** True when surfaces react to light (Lifelike, and Letters, which is drawn from the lit scene). */
export function isReal(): boolean {
  return look.mode !== 'flat';
}

/** True when the whole match is drawn in letters. */
export function isAscii(): boolean {
  return look.mode === 'ascii';
}

/** The fighters that are always drawn in letters in the 3D look: it is their own style. */
const LETTER_FIGHTERS = new Set(['wraith']);

/** True when this fighter is drawn in letters: everyone in the Letters look, WRAITH in the 3D look. */
export function inLetters(charId: string): boolean {
  return look.mode === 'ascii' || (look.mode === 'real' && LETTER_FIGHTERS.has(charId));
}

// ---------------------------------------------------------------- flat look

let bands: THREE.DataTexture | null = null;

/** Three steps of light: shadow, mid, and lit. The steps are close, so colors stay rich in shadow. */
function gradient(): THREE.DataTexture {
  if (bands) return bands;
  const v = [110, 190, 255];
  const data = new Uint8Array(v.length * 4);
  v.forEach((x, i) => data.set([x, x, x, 255], i * 4));
  bands = new THREE.DataTexture(data, v.length, 1, THREE.RGBAFormat);
  bands.minFilter = THREE.NearestFilter;
  bands.magFilter = THREE.NearestFilter;
  bands.needsUpdate = true;
  return bands;
}

// ---------------------------------------------------------------- lifelike look

/** Roughness (0 mirror, 1 chalk), metalness, and how deep the fine surface grain is. */
const SURFACES: Record<Surface, { rough: number; metal: number; grain: number }> = {
  cloth: { rough: 0.86, metal: 0, grain: 0.035 },
  skin: { rough: 0.56, metal: 0, grain: 0 },
  leather: { rough: 0.5, metal: 0, grain: 0.02 },
  metal: { rough: 0.3, metal: 0.7, grain: 0 },
  stone: { rough: 0.9, metal: 0, grain: 0.05 },
  hair: { rough: 0.42, metal: 0, grain: 0.03 },
  fur: { rough: 0.95, metal: 0, grain: 0.07 },
  glow: { rough: 0.4, metal: 0, grain: 0 },
};

let grainTex: THREE.CanvasTexture | null = null;

/** Fine speckle used as a height map, so matte surfaces catch the light unevenly like fabric. */
function grain(): THREE.CanvasTexture {
  if (grainTex) return grainTex;
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const img = g.createImageData(n, n);
  let s = 12345;
  for (let i = 0; i < n * n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = 96 + ((s >>> 16) & 127);
    img.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  grainTex = new THREE.CanvasTexture(c);
  grainTex.wrapS = grainTex.wrapT = THREE.RepeatWrapping;
  grainTex.repeat.set(5, 5);
  return grainTex;
}

/**
 * A material in one color. `glow` makes it shine on its own (eyes, cores, fire). `kind` says what
 * the surface is made of; only the Lifelike look uses it.
 */
export function flatMat(color: THREE.ColorRepresentation, glow = 0, kind: Surface = 'cloth'): BodyMat {
  const c = new THREE.Color(color);
  if (!isReal()) {
    return new THREE.MeshToonMaterial({ color: c, gradientMap: gradient(), emissive: glow ? c : 0x000000, emissiveIntensity: glow });
  }
  const s = SURFACES[glow ? 'glow' : kind];
  const m = new THREE.MeshStandardMaterial({
    color: glow ? c.clone().multiplyScalar(0.6) : c,
    roughness: s.rough,
    metalness: s.metal,
    emissive: glow ? c : 0x000000,
    emissiveIntensity: glow * 1.25,
    envMapIntensity: s.metal ? 1.6 : 0.55,
  });
  if (s.grain) {
    m.bumpMap = grain();
    m.bumpScale = s.grain * 6;
  }
  return m;
}

/**
 * Far scenery. Flat look: one solid color with no light at all. Lifelike look: the sun shades each
 * face, so a far tower has a lit side and a shaded side.
 */
export function solidMat(color: THREE.ColorRepresentation): THREE.Material {
  const c = new THREE.Color(color);
  if (!isReal()) return new THREE.MeshBasicMaterial({ color: c });
  return new THREE.MeshLambertMaterial({ color: c, flatShading: true });
}

/** Renderer settings for the look in use. */
export function flatRenderer(gl: THREE.WebGLRenderer): void {
  gl.outputColorSpace = THREE.SRGBColorSpace;
  if (isReal()) {
    // A gentle film curve that keeps the stage's own colors (no grey wash on pastels).
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = 1.0;
  } else {
    gl.toneMapping = THREE.NoToneMapping;
    gl.toneMappingExposure = 1;
  }
}

interface Mood {
  /** The sun (or moon): its color and strength. */
  sun: string;
  sunPower: number;
  /** Light from the sky above and bounced from below. */
  sky: string;
  ground: string;
  fill: number;
  /** The light from behind that draws a bright edge on each fighter. */
  rim: string;
  rimPower: number;
}

const MOODS: Record<StageTheme | 'menu', Mood> = {
  dusk: { sun: '#ffd9b0', sunPower: 2.5, sky: '#ffd9cc', ground: '#b08ab0', fill: 0.85, rim: '#ffc4a0', rimPower: 2.2 },
  void: { sun: '#ffe9c0', sunPower: 2.1, sky: '#9d8fe0', ground: '#3a2f6a', fill: 0.85, rim: '#a89cff', rimPower: 3.0 },
  city: { sun: '#fff4dc', sunPower: 2.4, sky: '#dff5ef', ground: '#7fb4c8', fill: 0.9, rim: '#c8fff4', rimPower: 2.0 },
  forge: { sun: '#ffe6c8', sunPower: 2.1, sky: '#ffe0c4', ground: '#a85a50', fill: 0.8, rim: '#ff9a5c', rimPower: 2.8 },
  grid: { sun: '#ffffff', sunPower: 2.2, sky: '#c8d4e4', ground: '#3a4658', fill: 0.85, rim: '#8fe3c0', rimPower: 2.2 },
  menu: { sun: '#fff1dc', sunPower: 2.3, sky: '#e6e2f5', ground: '#6a6088', fill: 0.95, rim: '#bcd0ff', rimPower: 2.1 },
};

export function moodOf(theme: StageTheme | 'menu'): Mood {
  return MOODS[theme];
}

/**
 * The lights of a scene. Returns the key light (the sun), which the caller may let cast shadows.
 * Everything added is also returned in `all`, so a scene can take its lights out and rebuild.
 */
export function flatLights(scene: THREE.Scene, theme: StageTheme | 'menu' = 'menu'): THREE.DirectionalLight & { all?: THREE.Object3D[] } {
  const all: THREE.Object3D[] = [];
  const add = <T extends THREE.Object3D>(o: T): T => {
    scene.add(o);
    all.push(o);
    return o;
  };
  let key: THREE.DirectionalLight & { all?: THREE.Object3D[] };
  if (!isReal()) {
    add(new THREE.HemisphereLight(0xffffff, 0x8a80a0, 1.25));
    key = add(new THREE.DirectionalLight(0xffffff, 1.9));
  } else {
    const m = MOODS[theme];
    add(new THREE.HemisphereLight(m.sky, m.ground, m.fill));
    key = add(new THREE.DirectionalLight(m.sun, m.sunPower));
    // From behind and above, on the side away from the sun: it lights only the edges we see.
    const rim = add(new THREE.DirectionalLight(m.rim, m.rimPower));
    rim.position.set(90, 110, -170);
    add(rim.target);
    rim.userData.rim = true;
  }
  key.position.set(-60, 140, 160);
  add(key.target);
  key.all = all;
  return key;
}

const envCache = new WeakMap<THREE.WebGLRenderer, Map<string, THREE.Texture>>();

/**
 * Sky light for shiny and smooth surfaces: a tiny sky in the stage's colors, blurred, that every
 * Lifelike material reflects. Made once per renderer and theme. The flat look has none.
 */
export function skyLight(gl: THREE.WebGLRenderer, scene: THREE.Scene, theme: StageTheme | 'menu' = 'menu'): void {
  if (!isReal()) {
    scene.environment = null;
    return;
  }
  let byTheme = envCache.get(gl);
  if (!byTheme) envCache.set(gl, (byTheme = new Map()));
  let tex = byTheme.get(theme);
  if (!tex) {
    const m = MOODS[theme];
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(50, 24, 16);
    const top = new THREE.Color(m.sky);
    const low = new THREE.Color(m.ground);
    const col = new Float32Array(geo.attributes.position.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const k = THREE.MathUtils.smoothstep(geo.attributes.position.getY(i) / 50, -0.35, 0.6);
      c.copy(low).lerp(top, k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    // A bright patch where the sun is, so polished things get one clear highlight.
    const sun = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.sun).multiplyScalar(6) }));
    sun.position.set(-16, 34, 38);
    env.add(sun);
    const pm = new THREE.PMREMGenerator(gl);
    tex = pm.fromScene(env, 0.04).texture;
    pm.dispose();
    byTheme.set(theme, tex);
  }
  scene.environment = tex;
}

let haloTex: THREE.CanvasTexture | null = null;

/** A soft round glow drawn around a glowing part. Null in the flat look. */
export function halo(color: THREE.ColorRepresentation, size: number, power = 0.55): THREE.Sprite | null {
  if (!isReal()) return null;
  if (!haloTex) haloTex = softDot(64, 0.0);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: new THREE.Color(color), transparent: true, opacity: power, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}

/** A white dot that fades to nothing at its rim. `core` is how much of the middle stays solid. */
export function softDot(n: number, core: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createRadialGradient(n / 2, n / 2, (n / 2) * core, n / 2, n / 2, n / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
