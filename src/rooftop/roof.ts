// The roof the fight happens on. Its walking surface, both ledges and the moving platform come from
// the stage's own numbers, so what you see is exactly what you can stand on and grab. Everything
// else (vents, pipes, lamps, the fence) stands well behind the fighters.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Match } from '../sim/match.ts';
import type { StageDef } from '../sim/stage.ts';
import floorD from '../assets/rooftop/concrete_floor_worn-diffuse.webp?url';
import floorN from '../assets/rooftop/concrete_floor_worn-nor_gl.webp?url';
import floorR from '../assets/rooftop/concrete_floor_worn-rough.webp?url';
import wallD from '../assets/rooftop/concrete_wall-diffuse.webp?url';
import wallN from '../assets/rooftop/concrete_wall-nor_gl.webp?url';
import { MIRROR, SceneMirror, mirror } from './mirror.ts';
import { NOISE } from './neon/air.ts';
import { type Block, GROUND, towerMaterial, towers } from './city.ts';

/** The roof runs from just in front of the fighters to far behind them. */
const FRONT = 8;
const BACK = -66;

export interface Roof {
  root: THREE.Group;
  /** Draw what the puddles mirror. Call it before the main picture. */
  reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, hide: THREE.Object3D[]): void;
  update(m: Match, t: number, cam: THREE.Vector3): void;
}

type MatName = 'wall' | 'steel' | 'dark' | 'duct' | 'yellow' | 'lamp' | 'red' | 'rubber' | 'white' | 'slat' | 'hut' | 'marker';

/** Collects simple shapes and joins all of one material into a single mesh. */
export class Kit {
  private by = new Map<string, THREE.BufferGeometry[]>();
  add(mat: string, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const n = g.index ? g.toNonIndexed() : g;
    n.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    // Texture coordinates in world units, so concrete and metal keep one scale everywhere.
    const p = n.attributes.position;
    const nn = n.attributes.normal;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(nn.getX(i));
      const ay = Math.abs(nn.getY(i));
      const az = Math.abs(nn.getZ(i));
      uv[i * 2] = (ax > ay && ax > az ? p.getZ(i) : p.getX(i)) / 40;
      uv[i * 2 + 1] = (ay > ax && ay > az ? p.getZ(i) : p.getY(i)) / 40;
    }
    n.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const l = this.by.get(mat) ?? [];
    l.push(n);
    this.by.set(mat, l);
    return this;
  }
  box(mat: string, w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, ry = 0): this {
    return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, rz);
  }
  /** A round bar between two points. */
  bar(mat: string, r: number, a: [number, number, number], b: [number, number, number], seg = 8): this {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    const c = va.addScaledVector(d, 0.5);
    return this.add(mat, new THREE.CylinderGeometry(r, r, d.length(), seg), c.x, c.y, c.z, e.x, e.y, e.z);
  }
  build(mats: Record<string, THREE.Material>, root: THREE.Object3D, cast = true): void {
    for (const [k, gs] of this.by) {
      const m = new THREE.Mesh(mergeGeometries(gs), mats[k]);
      m.castShadow = cast && k !== 'lamp' && k !== 'marker';
      m.receiveShadow = true;
      root.add(m);
    }
  }
}

const manager = new THREE.LoadingManager();
/** True once every concrete picture has arrived. Before that the roof would look too dark. */
export let roofLoaded = false;
manager.onLoad = () => (roofLoaded = true);
// A missing picture must not hold up the fight.
manager.onError = () => (roofLoaded = true);

function load(url: string, srgb: boolean, rx = 1, ry = rx): THREE.Texture {
  const t = new THREE.TextureLoader(manager).load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * One picture for the whole roof: joints, worn paint, patches, oil and damp marks. A second picture
 * says how shiny each spot is, so the damp patches mirror the sky.
 */
function roofPaint(x1: number, x2: number): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const K = 26;
  const W = Math.round((x2 - x1) * K);
  const H = Math.round((FRONT - BACK) * K);
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    return [c, c.getContext('2d') as CanvasRenderingContext2D] as const;
  };
  const [cc, g] = mk();
  const [rc, r] = mk();
  g.fillStyle = '#a19a92';
  g.fillRect(0, 0, W, H);
  r.fillStyle = 'rgb(0,215,0)';
  r.fillRect(0, 0, W, H);
  let s = 99;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
  const X = (x: number) => (x - x1) * K;
  const Z = (z: number) => (z - BACK) * K;
  const blot = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string, a: number) => {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${col},${a})`);
    gr.addColorStop(0.6, `rgba(${col},${a * 0.7})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = gr;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  for (let i = 0; i < 150; i++) blot(g, rnd() * W, rnd() * H, 60 + rnd() * 360, 40 + rnd() * 160, rnd() < 0.62 ? '46,42,44' : '222,208,188', 0.08 + rnd() * 0.17);
  // Poured slabs, each a slightly different gray.
  const cols = 6;
  const rows = 3;
  for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '40,38,42' : '236,228,214'},${rnd() * 0.17})`;
    g.fillRect((i * W) / cols, (k * H) / rows, W / cols, H / rows);
  }
  // The old landing circle and its worn yellow border.
  const paint = (c: string, w: number, path: () => void, a: number) => {
    g.save();
    g.globalAlpha = a;
    g.strokeStyle = c;
    g.lineWidth = w * K;
    g.beginPath();
    path();
    g.stroke();
    g.restore();
  };
  paint('#e6dfd0', 1.5, () => g.ellipse(X(0), Z(-29), 27 * K, 27 * K, 0, 0, 7), 0.72);
  paint('#e6dfd0', 2.6, () => { g.moveTo(X(-8), Z(-43)); g.lineTo(X(-8), Z(-15)); g.moveTo(X(8), Z(-43)); g.lineTo(X(8), Z(-15)); g.moveTo(X(-8), Z(-29)); g.lineTo(X(8), Z(-29)); }, 0.66);
  // Hazard stripes along both ledges: the last three units of roof, on each side.
  for (const [e, d] of [[x1, 1], [x2, -1]] as const) {
    g.save();
    g.beginPath();
    g.rect(Math.min(X(e), X(e + d * 3)), 0, 3 * K, H);
    g.clip();
    g.fillStyle = '#d8a01e';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d1a1a';
    for (let z = -20; z < H / K + 20; z += 5) {
      g.beginPath();
      g.moveTo(X(e), z * K);
      g.lineTo(X(e + d * 3), (z + 3) * K);
      g.lineTo(X(e + d * 3), (z + 5.5) * K);
      g.lineTo(X(e), (z + 2.5) * K);
      g.fill();
    }
    g.restore();
  }
  // Wear: scratches and scuffs through paint and concrete.
  for (let i = 0; i < 900; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const a = rnd() * 6.3;
    const l = 8 + rnd() * 70;
    g.strokeStyle = rnd() < 0.6 ? `rgba(178,170,160,${0.15 + rnd() * 0.4})` : `rgba(52,47,47,${0.1 + rnd() * 0.25})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.5);
    g.stroke();
  }
  // Expansion joints: a dark gap with a pale lip.
  const joint = (ax: number, ay: number, bx: number, by: number) => {
    g.lineWidth = 0.42 * K;
    g.strokeStyle = 'rgba(28,25,27,0.92)';
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
    g.lineWidth = 0.12 * K;
    g.strokeStyle = 'rgba(232,222,206,0.5)';
    g.beginPath();
    g.moveTo(ax + 0.3 * K, ay + 0.3 * K);
    g.lineTo(bx + 0.3 * K, by + 0.3 * K);
    g.stroke();
  };
  for (let i = 1; i < cols; i++) joint((i * W) / cols, 0, (i * W) / cols, H);
  for (let k = 1; k < rows; k++) joint(0, (k * H) / rows, W, (k * H) / rows);
  // Oil, rust under the vents, and damp patches that mirror the sky.
  for (let i = 0; i < 16; i++) blot(g, rnd() * W, rnd() * H * 0.8, 20 + rnd() * 70, 14 + rnd() * 36, '30,24,24', 0.35);
  for (let i = 0; i < 9; i++) blot(g, rnd() * W, rnd() * H * 0.35, 30 + rnd() * 60, 60 + rnd() * 110, '122,66,34', 0.28);
  for (const [x, z, w, d] of [[-46, -16, 17, 7], [-17, -8, 13, 3.4], [33, -13, 19, 6.5], [58, -9, 9, 3], [52, -36, 10, 6], [-30, -44, 14, 5], [12, -52, 16, 4]] as const) {
    for (let k = 0; k < 7; k++) {
      const ox = (rnd() - 0.5) * w * 1.1;
      const oz = (rnd() - 0.5) * d * 1.1;
      blot(g, X(x + ox), Z(z + oz), w * K * (0.4 + rnd() * 0.4), d * K * (0.4 + rnd() * 0.4), '26,24,30', 0.40);
      blot(r, X(x + ox), Z(z + oz), w * K * (0.4 + rnd() * 0.4), d * K * (0.4 + rnd() * 0.4), '0,9,0', 0.95);
    }
  }
  // Soft dark where the machines meet the roof.
  for (const [x, z, w, d] of CONTACT) blot(g, X(x), Z(z), w * 0.8 * K, d * 0.95 * K, '14,12,18', 0.85);
  const wrap = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(cc, true), rough: wrap(rc, false) };
}

/** Feet of the big machines: x, z, width, depth. */
const CONTACT: [number, number, number, number][] = [[-46, -50, 25, 15], [-13, -56, 12, 9], [43, -51, 30, 18], [16, -58, 14, 8]];

export function buildRoof(def: StageDef): Roof {
  const root = new THREE.Group();
  const s = def.solids[0];
  const { x1, x2 } = s;
  const W = x2 - x1;
  const mid = (x1 + x2) / 2;
  const D = FRONT - BACK;
  const cz = (FRONT + BACK) / 2;
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const wallTex = load(wallD, true);
  const wallNor = load(wallN, false);
  const grime = load(floorR, false, 0.7);
  const mats: Record<MatName, THREE.MeshStandardMaterial> = {
    wall: std({ map: wallTex, normalMap: wallNor, color: 0x9a9ca6, roughness: 0.92 }),
    steel: std({ color: 0x9aa0a6, metalness: 0.85, roughness: 0.42, roughnessMap: grime }),
    duct: std({ color: 0x5f656c, metalness: 0.5, roughness: 0.62, roughnessMap: grime }),
    dark: std({ color: 0x2b2c31, metalness: 0.4, roughness: 0.6 }),
    yellow: std({ color: 0xd99a1c, roughness: 0.55, metalness: 0.1 }),
    rubber: std({ color: 0x17171a, roughness: 0.85 }),
    white: std({ color: 0x9a968f, roughness: 0.6 }),
    lamp: std({ color: 0x000000, emissive: 0xffc27a, emissiveIntensity: 5 }),
    slat: std({ color: 0x474c53, metalness: 0.4, roughness: 0.7 }),
    hut: std({ map: wallTex, normalMap: wallNor, color: 0xa9b6cc, roughness: 0.9 }),
    // The two front corners glow a little, so the end of the roof is clear against any background.
    marker: std({ color: 0xffc43a, emissive: 0xffa21c, emissiveIntensity: 1.1, roughness: 0.6 }),
    red: std({ color: 0x35453f, roughness: 0.5, metalness: 0.2 }),
  };

  // ---- the floor: its top is the stage's own floor height, its sides the stage's own ledges
  const paint = roofPaint(x1, x2);
  const nor = load(floorN, false, W / 40, D / 40);
  const fine = load(floorD, true, W / 40, D / 40);
  const picture = new SceneMirror();
  const floorMat = std({ map: paint.map, roughnessMap: paint.rough, roughness: 1, normalMap: nor, normalScale: new THREE.Vector2(1.7, 1.7) });
  // Fine scratches and pores from the photo, multiplied over the painted picture.
  floorMat.onBeforeCompile = (sh) => {
    sh.uniforms.uFine = { value: fine };
    Object.assign(sh.uniforms, mirror, { uMirror: picture.uMirror, uRes: picture.uRes });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uFine, uMirror; uniform vec2 uRes; varying vec3 vP; float pool = 0.0;\n${NOISE}${MIRROR}`)
      // Rain has just passed: water stands in the painted damp patches and along the front, where the fight is. The rest of the concrete is only damp.
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(min(roughnessFactor, 0.55), 0.07, pool);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, normalize(vNormal), pool * 0.9));')
      // In water the picture of the roof itself takes the place of the plain sky.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1.0 - pool;')
      .replace('#include <opaque_fragment>', `{ vec3 up = inverseTransformDirection(normal, viewMatrix);
          vec2 uv = gl_FragCoord.xy / uRes; uv.y = abs(1.0 - uv.y + up.z * 0.05); uv.x += up.x * 0.03;
          float low = pow(1.0 - max(dot(up, normalize(cameraPosition - vP)), 0.0), 4.0);
          vec3 r = (textureLod(uMirror, uv, 1.0).rgb * 2.0 + textureLod(uMirror, uv + vec2(0.0, 0.006), 2.0).rgb + textureLod(uMirror, uv - vec2(0.0, 0.006), 2.0).rgb) * 0.25;
          outgoingLight += min(r, vec3(6.0)) * pool * (0.20 + 0.75 * low);
          vec4 who = bodies(up.xz * vec2(0.07, 0.12), mix(0.60, 0.07, pool)) * mix(0.45, 0.95, pool);
          outgoingLight = outgoingLight * (1.0 - who.a) + who.rgb; }
        #include <opaque_fragment>`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{ vec3 f = texture2D(uFine, vMapUv * vec2(${(W / 40).toFixed(2)}, ${(D / 40).toFixed(2)})).rgb; diffuseColor.rgb *= clamp(dot(f, vec3(0.333)) * 9.6, 0.45, 1.6);
        float n = fbm(vP.xz * vec2(0.055, 0.10) + 5.3); pool = max(1.0 - smoothstep(0.10, 0.46, texture2D(roughnessMap, vRoughnessMapUv).g), max(smoothstep(0.53, 0.58, n), smoothstep(-9.0, -1.0, vP.z) * smoothstep(0.34, 0.42, n)));
        diffuseColor.rgb *= mix(0.72, 0.26, pool); }`);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), floorMat);
  floor.position.set(mid, s.top, cz);
  floor.receiveShadow = true;
  root.add(floor);

  const k = new Kit();
  const h = s.top - s.bottom;
  // Metal trim around the edge: bright, thin, and exactly at the drop.
  k.box('steel', W, 1.1, 0.5, mid, s.top - 0.56, FRONT + 0.2);
  k.box('steel', 0.5, 1.1, D, x1 + 0.25, s.top - 0.56, cz).box('steel', 0.5, 1.1, D, x2 - 0.25, s.top - 0.56, cz);
  for (const [e, d] of [[x1, 1], [x2, -1]] as const) k.box('marker', 5, 1.16, 0.3, e + d * 2.5, s.top - 0.58, FRONT + 0.4).box('marker', 0.3, 1.16, 7, e - d * 0.02, s.top - 0.58, FRONT - 3.3);
  // The thick concrete rim under it, with a shadow gap.
  k.box('dark', W - 1.6, 1, D - 1.6, mid, s.top - 1.5, cz);
  k.box('wall', W - 0.3, h * 0.34, D - 0.3, mid, s.top - 2 - h * 0.17, cz);
  const y2 = s.top - 2 - h * 0.34;
  // Panel joints, a pipe run and small down-lights, so the face of the building is not one flat slab.
  for (let i = 1; i < 6; i++) k.box('dark', 0.35, h * 0.34 - 0.4, 0.3, x1 + (W * i) / 6, s.top - 2 - h * 0.17, FRONT - 0.2);
  k.box('steel', W - 2, 0.5, 1.2, mid, s.top - 2.6, FRONT + 0.2).box('dark', W - 1, 0.8, 1.4, mid, y2 + 0.2, FRONT - 0.1);
  k.bar('steel', 0.34, [x1 + 5, y2 + 2.4, FRONT + 0.35], [x2 - 5, y2 + 2.4, FRONT + 0.35], 8);
  for (let i = 0; i < 6; i++) k.box('lamp', 1.5, 0.18, 0.5, x1 + (W * (i + 0.5)) / 6, y2 - 0.3, FRONT + 0.1);
  const low = y2 - s.bottom;
  // Steel ribs across the front, and a lit yellow edge stripe under the ledges.
  for (let i = 0; i <= 12; i++) k.box('dark', 0.9, low - 2, 2.4, x1 + 3 + ((W - 6) * i) / 12, y2 - low / 2 + 0.6, FRONT - 1.6);
  k.box('steel', W - 1, 1.3, D - 6, mid, s.bottom + 0.65, cz - 2);
  k.box('yellow', 3, 0.7, 0.4, x1 + 1.8, s.top - 2.7, FRONT + 0.1).box('yellow', 3, 0.7, 0.4, x2 - 1.8, s.top - 2.7, FRONT + 0.1);

  // ---- machines at the back, low and dull so the fighters stay the brightest shapes
  const unit = (x: number, z: number, w: number, hh: number, d: number) => {
    k.box('rubber', w + 1, 0.8, d + 1, x, 0.4, z).box('duct', w, hh, d, x, 0.8 + hh / 2, z).box('steel', w + 0.5, 0.5, d + 0.5, x, hh + 0.9, z);
    const n = Math.floor(hh / 0.9) - 1;
    for (let i = 0; i < n; i++) k.box('slat', w * 0.42, 0.42, 0.3, x - w * 0.22, 1.8 + i * 0.9, z + d / 2 + 0.1);
    k.box('white', 2.4, 1.5, 0.15, x + w * 0.28, hh * 0.72, z + d / 2 + 0.1).box('slat', w * 0.34, hh * 0.45, 0.12, x + w * 0.26, hh * 0.35, z + d / 2 + 0.08);
    for (const e of [-0.5, 0, 0.5]) k.box('steel', 0.35, hh, 0.2, x + e * (w - 0.5), 0.8 + hh / 2, z + d / 2 + 0.05);
  };
  unit(-46, -50, 22, 10, 12);
  unit(43, -51, 27, 12.5, 14);
  // Stair house with a door and a lamp.
  k.box('hut', 13, 17, 9, -13, 8.5, -57).box('steel', 14, 0.7, 10, -13, 17.3, -57).box('red', 5, 10, 0.4, -14, 5, -52.4).box('dark', 5.8, 10.8, 0.3, -14, 5.3, -52.5).box('steel', 0.4, 1.4, 0.5, -12.2, 5, -52.1);
  k.box('dark', 2.6, 0.6, 1.4, -14, 12.6, -51.9).box('lamp', 2.1, 0.35, 1, -14, 12.2, -51.8);
  // Ducts, pipes and their brackets.
  k.box('duct', 3.6, 3.6, 24, 24, 3.4, -52).box('duct', 20, 3.6, 3.6, 16, 3.4, -58).add('duct', new THREE.CylinderGeometry(1.7, 1.7, 9, 18), 8, 4.5, -58).add('steel', new THREE.ConeGeometry(2.9, 1.9, 18), 8, 10.2, -58);
  for (let i = 0; i < 5; i++) k.box('steel', 0.4, 4, 4, 8 + i * 4, 3.4, -58).box('steel', 4, 4, 0.4, 24, 3.4, -62 + i * 5);
  for (const [z, r] of [[-62.2, 0.7], [-60.4, 0.45], [-59.2, 0.45]] as const) k.bar('steel', r, [x1 + 4, 1.9, z], [-22, 1.9, z], 10).bar('steel', r, [30, 1.9, z], [x2 - 4, 1.9, z], 10);
  for (let x = x1 + 8; x < x2 - 4; x += 11) if (x < -22 || x > 30) k.box('dark', 0.7, 1.7, 5, x, 0.85, -60.6);
  // Fence along the back.
  for (let i = 0; i <= 14; i++) k.bar('dark', 0.24, [x1 + 0.6 + ((W - 1.2) * i) / 14, 0, BACK + 0.8], [x1 + 0.6 + ((W - 1.2) * i) / 14, 9, BACK + 0.8], 6);
  for (const y of [9, 4.6]) k.bar('dark', 0.2, [x1 + 0.6, y, BACK + 0.8], [x2 - 0.6, y, BACK + 0.8], 6);
  // Antenna, dish and the pole for the windsock.
  k.bar('steel', 0.36, [58, 0, -58], [58, 33, -58]).bar('steel', 0.16, [54, 27, -58], [62, 27, -58]).bar('steel', 0.16, [55, 23.5, -58], [61, 23.5, -58]).bar('steel', 0.16, [55.5, 30, -58], [60.5, 30, -58]);
  k.bar('steel', 0.3, [-62, 0, -56], [-62, 26, -56]);
  k.add('white', new THREE.SphereGeometry(3.4, 20, 8, 0, 6.3, 0, 0.95), 31, 13.4, -48, 1.9, 0.5, 0);
  // Work lamps on short posts, set back from the ledges.
  const lamps: [number, number][] = [[-60, -34], [60, -34]];
  for (const [x, z] of lamps) k.bar('dark', 0.35, [x, 0, z], [x, 7, z]).box('dark', 2.2, 1.2, 1.4, x, 7.4, z).box('lamp', 1.7, 0.75, 0.2, x, 7.35, z + 0.75);
  k.build(mats, root);

  // ---- the building below: a lit top floor under the roof, then a set-back tower to the street
  const cam = { value: new THREE.Vector3() };
  const tm = towerMaterial(cam);
  const body: Block[] = [
    { x: mid, y: y2 - low / 2, z: cz - 3, w: W - 7, h: low, d: D - 6, style: 3, win: [(W - 7) / 12, low + 0.5], tint: 0x55524f },
    { x: mid, y: (GROUND + s.bottom) / 2, z: BACK - 16, w: W * 0.8, h: s.bottom - GROUND, d: 60, style: 0, win: [9.3, 19], tint: 0x6f6862 },
  ];
  root.add(towers(body, tm, undefined, 8));
  const under = new Kit();
  // Angled steel arms carry the overhang back to the tower.
  for (const x of [-48, -24, 0, 24, 48]) under.bar('dark', 1.1, [x, s.bottom + 0.6, FRONT - 14], [x, s.bottom - 34, BACK + 12]);
  under.build(mats, root, false);

  // Chain-link: one see-through sheet.
  const link = document.createElement('canvas');
  link.width = link.height = 64;
  const lg = link.getContext('2d') as CanvasRenderingContext2D;
  lg.strokeStyle = '#fff';
  lg.lineWidth = 5;
  lg.beginPath();
  lg.moveTo(0, 0); lg.lineTo(64, 64); lg.moveTo(64, 0); lg.lineTo(0, 64);
  lg.stroke();
  const lt = new THREE.CanvasTexture(link);
  lt.wrapS = lt.wrapT = THREE.RepeatWrapping;
  lt.repeat.set(W / 1.5, 6);
  lt.anisotropy = 8;
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(W - 1.2, 9), new THREE.MeshStandardMaterial({ alphaMap: lt, transparent: true, opacity: 0.55, color: 0x54565c, metalness: 0.6, roughness: 0.5, depthWrite: false, side: THREE.DoubleSide }));
  fence.position.set(mid, 4.5, BACK + 0.8);
  root.add(fence);

  // Pools of lamp light on the roof and the door: painted glows, no extra lights to compute.
  const gc = document.createElement('canvas');
  gc.width = gc.height = 128;
  const gg = gc.getContext('2d') as CanvasRenderingContext2D;
  const gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.34)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  gg.fillStyle = gr;
  gg.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(gc);
  const glow = (x: number, y: number, z: number, w: number, hh: number, a: number, lay = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffa65a, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    if (lay) m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    root.add(m);
  };
  for (const [x, z] of lamps) {
    glow(x, 7.3, z + 1.2, 9, 9, 0.55);
    glow(x, 0.08, z + 8, 26, 24, 0.22, true);
  }
  glow(-14, 9, -51.6, 12, 14, 0.22);
  for (let i = 0; i < 6; i++) glow(x1 + (W * (i + 0.5)) / 6, y2 - 3, FRONT + 0.3, 15, 13, 0.2);

  // ---- things that move: fans, windsock, a plume of steam, the beacon
  const fans: THREE.Mesh[] = [];
  for (const [x, z, y, r] of [[38, -51, 13.6, 4.4], [48.5, -51, 13.6, 4.4], [-46, -50, 11.1, 4]] as const) {
    const blades = [0, 1, 2, 3].map((i) => new THREE.BoxGeometry(r * 1.9, 0.12, 0.9).rotateX(0.35).rotateY((i * Math.PI) / 4));
    const m = new THREE.Mesh(mergeGeometries(blades), mats.dark);
    m.position.set(x, y, z);
    root.add(m);
    fans.push(m);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.3, 6, 28).rotateX(Math.PI / 2), mats.steel);
    ring.position.set(x, y + 0.1, z);
    root.add(ring);
  }
  const sockG = new THREE.CylinderGeometry(0.75, 1.7, 11, 14, 10, true).rotateZ(Math.PI / 2).translate(5.5, 0, 0);
  const sockC = document.createElement('canvas');
  sockC.width = 5;
  sockC.height = 1;
  const sg = sockC.getContext('2d') as CanvasRenderingContext2D;
  ['#8d7a63', '#b9b1a4', '#8d7a63', '#b9b1a4', '#8d7a63'].forEach((c, i) => { sg.fillStyle = c; sg.fillRect(i, 0, 1, 1); });
  const st = new THREE.CanvasTexture(sockC);
  st.colorSpace = THREE.SRGBColorSpace;
  st.magFilter = THREE.NearestFilter;
  st.rotation = Math.PI / 2;
  st.center.set(0.5, 0.5);
  const sock = new THREE.Mesh(sockG, std({ map: st, roughness: 0.9, side: THREE.DoubleSide }));
  sock.position.set(-62, 25, -56);
  root.add(sock);
  const sockRest = Float32Array.from(sockG.attributes.position.array);
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2a14, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  beacon.position.set(58, 33.6, -58);
  root.add(beacon);
  const steam: THREE.Sprite[] = [];
  for (let i = 0; i < 7; i++) {
    const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xcdb9b4, transparent: true, depthWrite: false }));
    root.add(p);
    steam.push(p);
  }

  // ---- the moving platform: a steel work deck hanging from a crane, as wide as the game's platform
  const plats = def.platforms.map((p) => {
    const w = p.x2 - p.x1;
    const g = new THREE.Group();
    const q = new Kit();
    q.box('steel', w, 0.5, 13, 0, -0.25, -1.5);
    q.box('yellow', w, 1.1, 0.5, 0, -0.75, 5).box('yellow', 0.5, 1.1, 13, -w / 2 + 0.25, -0.75, -1.5).box('yellow', 0.5, 1.1, 13, w / 2 - 0.25, -0.75, -1.5);
    q.box('dark', w - 2, 1.1, 1, 0, -1.3, 3).box('dark', w - 2, 1.1, 1, 0, -1.3, -6);
    for (let i = 0; i <= 8; i++) q.box('dark', 0.5, 0.8, 11, -w / 2 + 1.4 + ((w - 2.8) * i) / 8, -1.2, -1.5);
    // Cables rise behind the fighters to a spreader bar and the hook.
    for (const x of [-w / 2 + 1, w / 2 - 1]) {
      q.bar('dark', 0.13, [x, 0, -7.4], [x * 0.55, 46, -10], 5);
      q.box('yellow', 0.9, 1.6, 0.9, x, 0.6, -7.4);
    }
    q.box('yellow', w * 0.62, 1.2, 1.2, 0, 46.4, -10).bar('dark', 0.13, [-w * 0.28, 47, -10], [0, 58, -10], 5).bar('dark', 0.13, [w * 0.28, 47, -10], [0, 58, -10], 5);
    q.box('red', 1.8, 3, 1.8, 0, 59, -10).bar('dark', 0.16, [-0.5, 60, -10], [-0.5, 92, -10], 5).bar('dark', 0.16, [0.5, 60, -10], [0.5, 92, -10], 5).box('dark', 5, 2, 3, 0, 92, -10);
    q.build(mats, g);
    root.add(g);
    return g;
  });
  // The crane's arm, high above, drawn as a light truss.
  if (def.platforms.length) {
    const jib = new Kit();
    const y = def.platforms[0].y + 94.5;
    jib.bar('slat', 0.5, [-190, y, -8], [260, y, -8], 5).bar('slat', 0.5, [-190, y, -13], [260, y, -13], 5).bar('slat', 0.5, [-190, y + 7, -10.5], [260, y + 7, -10.5], 5);
    for (let x = -190; x < 260; x += 9) jib.bar('slat', 0.24, [x, y, -8], [x + 4.5, y + 7, -10.5], 4).bar('slat', 0.24, [x + 4.5, y + 7, -10.5], [x + 9, y, -8], 4);
    jib.build(mats, root, false);
  }

  const size = new THREE.Vector2();
  let turn = 0;
  return {
    root,
    reflect(gl, scene, c, hide) {
      // Every third picture is enough for things that stand still.
      if (turn++ % 3) return;
      gl.getDrawingBufferSize(size);
      picture.draw(gl, scene, c, s.top, size.x, size.y, 0.3, [floor, ...hide]);
    },
    update(m, t, c) {
      cam.value.copy(c);
      m.stage.plats.forEach((p, i) => plats[i]?.position.set((p.x1 + p.x2) / 2, p.y, 0));
      for (const f of fans) f.rotation.y = t * 0.11;
      const pa = sockG.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = sockRest[i * 3];
        pa.setY(i, sockRest[i * 3 + 1] - x * x * 0.028 + Math.sin(t * 0.09 - x * 0.7) * x * 0.055);
        pa.setZ(i, sockRest[i * 3 + 2] + Math.sin(t * 0.07 - x * 0.5) * x * 0.07);
      }
      pa.needsUpdate = true;
      sock.rotation.y = 0.35 + Math.sin(t * 0.013) * 0.16;
      beacon.scale.setScalar(3 + 5 * Math.max(0, Math.sin(t * 0.05)) ** 4);
      steam.forEach((p, i) => {
        const u = (t * 0.0042 + i / steam.length) % 1;
        p.position.set(8 + u * 13 + Math.sin(i * 3 + t * 0.01) * u * 2, 11 + u * 17, -58);
        p.scale.setScalar(4 + u * 14);
        p.material.opacity = 0.20 * Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * 0.5);
      });
    },
  };
}
