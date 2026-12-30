// TANGO's body, in both looks of the game: one big enamel box with round corners and a dark screen for a face.
// A hub on each side carries a teardrop arm, and a ribbed black hose comes out of its end with a small gripper.
// A white canister and a thin antenna sit at the back, and it stands on short boots.
import * as THREE from 'three';
import { ASLEEP, BURN, stretch } from '../characters/tango.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints } from '../sim/rig.ts';
import { DEG, Figure, type Soft, bendAlong, soft } from './figure.ts';
import { HUB, Kit, box, rod, turned } from './vesper-body.ts';

const mix = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const step = THREE.MathUtils.smoothstep;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Half the box's depth, height and width, and how square it is (2 is a ball). */
const A = { x: 3.75, y: 5.55, z: 4.15 };
const SQ = 4.4;
/** From the hip to the middle of the box, and from the middle to the arm mounts. */
const MID = 5.35;
const MOUNT = V(-0.7, 0.35, 4.75);
/** The middle of the screen above the middle of the box, and half its height and width. */
const SCREEN = { y: 1.35, h: 2.72, w: 3.1 };
/** Length of the teardrop, and of the arm in the fighter's skeleton. */
const DROP = 4.7;
const ROWS = 113;

const pw = (v: number) => Math.abs(v) ** SQ;
/** Where the box's front is, at this height and this far across. */
const front = (y: number, z: number) => A.x * Math.max(0, 1 - pw(y / A.y) - pw(z / A.z)) ** (1 / SQ);
const flank = (x: number, y: number) => A.z * Math.max(0, 1 - pw(x / A.x) - pw(y / A.y)) ** (1 / SQ);
/** The way the box's surface faces at a point on it. */
const facing = (p: THREE.Vector3) => V(...(['x', 'y', 'z'] as const).map((k) => (Math.sign(p[k]) * Math.abs(p[k] / A[k]) ** (SQ - 1)) / A[k]) as [number, number, number]).normalize();

/** The shell of the box, or anything else of that shape. */
function shell(a: { x: number; y: number; z: number }, n = SQ, around = 112, up = 84): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, around, up);
  const p = g.attributes.position, m = g.attributes.normal, q = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    q.fromBufferAttribute(p, i);
    // Spread the points toward the corners, where the shape bends most.
    for (const k of ['x', 'y', 'z'] as const) q[k] = Math.sign(q[k]) * Math.abs(q[k]) ** 0.72;
    const s = (Math.abs(q.x / a.x) ** n + Math.abs(q.y / a.y) ** n + Math.abs(q.z / a.z) ** n) ** (-1 / n);
    q.multiplyScalar(s);
    p.setXYZ(i, q.x, q.y, q.z);
    q.set(...(['x', 'y', 'z'] as const).map((k) => (Math.sign(q[k]) * Math.abs(q[k] / a[k]) ** (n - 1)) / a[k]) as [number, number, number]).normalize();
    m.setXYZ(i, q.x, q.y, q.z);
  }
  return g;
}

/** Points around a rectangle with round corners, seen from the front: [across, up]. */
function frame(w: number, h: number, r: number, n: number): [number, number][] {
  const s = new THREE.Shape();
  s.moveTo(w - r, h).lineTo(-w + r, h).absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w, -h + r).absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  s.lineTo(w - r, -h).absarc(w - r, -h + r, r, Math.PI * 1.5, Math.PI * 2, false);
  s.lineTo(w, h - r).absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  return s.getSpacedPoints(n).slice(0, n).map((p) => [p.x, p.y]);
}
const tube = (pts: THREE.Vector3[], r: number, n = 200) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), n, r, 10, true);
/** A line around the box where a flat cut at `at` along one axis would meet it. */
function seam(axis: 'x' | 'y', at: number): THREE.BufferGeometry {
  const k = (1 - pw(at / A[axis])) ** (1 / SQ), other = axis === 'x' ? A.y : A.x, pts: THREE.Vector3[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const l = (Math.abs(c) ** SQ + Math.abs(s) ** SQ) ** (-1 / SQ) * k;
    pts.push(axis === 'x' ? V(at, c * l * other, s * l * A.z) : V(c * l * other, at, s * l * A.z));
  }
  return tube(pts, 0.03, 240);
}

/** Enamel paint: one color, darker and dirtier toward the bottom, with a few chips and scuffs under a gloss coat. */
function enamel(color: string, low: number, high: number, chips = 1): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSpan: { value: V(low, high, chips) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; uniform vec3 uSpan;
        float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float chip, dirt;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float k = clamp((vAt.y - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0);
        float a = n3(vAt * 1.7 + 11.0), b = n3(vAt * 8.0), c = n3(vAt * 0.7 + 3.0);
        chip = uSpan.z * smoothstep(0.79, 0.81, a * 0.66 + b * 0.34);
        dirt = (1.0 - smoothstep(0.0, 0.3, k)) * 0.34 * (0.5 + b) + smoothstep(0.5, 0.9, c) * 0.1;
        diffuseColor.rgb *= mix(0.86, 1.06, k) * (0.97 + 0.06 * b);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.38, 0.33), dirt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.105), chip);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + dirt * 0.5 + chip * 0.3 + (b - 0.5) * 0.12, 0.1, 1.0);');
  };
  m.customProgramCacheKey = () => 'tango-enamel';
  return m;
}

/** A small heart, seen from the front, about one unit wide. */
function heart(): THREE.BufferGeometry {
  const s = new THREE.Shape().moveTo(0, -0.46).bezierCurveTo(-0.2, -0.26, -0.52, -0.05, -0.5, 0.2).bezierCurveTo(-0.48, 0.46, -0.12, 0.5, 0, 0.24)
    .bezierCurveTo(0.12, 0.5, 0.48, 0.46, 0.5, 0.2).bezierCurveTo(0.52, -0.05, 0.2, -0.26, 0, -0.46);
  return new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 16 }).rotateY(HUB);
}

export class TangoBody extends Figure {
  /** The box, and on it the lights behind the screen, the antenna, the canister's flame. */
  private body = new THREE.Group();
  private head = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private whip = new THREE.Group();
  private flame = new THREE.Group();
  private spark = new THREE.Group();
  private storm = new THREE.Group();
  private drops: THREE.Group[] = [];
  private hands: THREE.Group[] = [];
  private feet: THREE.Group[] = [];
  private ankles: THREE.Group[] = [];
  private hoses: Soft[] = [];
  private glass: THREE.MeshPhysicalMaterial;
  private lights: THREE.MeshBasicMaterial;
  private heart: THREE.MeshStandardMaterial;
  private wide = 1;
  /** 0 to 1: limbs drawn in and the box down on the ground. */
  private fold = 0;
  private power = 1;
  private burst = 0;

  constructor(f: Fighter) {
    super(f, { rest: 0.98, strike: 0.36, run: 0.8 });
    const p = f.palette;
    const paint = (color: string, low: number, high: number, chips = 1) => {
      const m = enamel(color, low, high, chips);
      this.mats.push(m);
      return m;
    };
    const plain = (color: string, roughness: number, metalness = 0) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.mats.push(m);
      return m;
    };
    const coat = paint(p.main, -A.y, A.y), black = plain(p.dark, 0.5), rubber = plain(p.dark, 0.74), steel = plain('#8d8f92', 0.34, 0.85);
    this.glass = new THREE.MeshPhysicalMaterial({ color: '#0b090b', roughness: 0.09, clearcoat: 1, clearcoatRoughness: 0.04, emissive: new THREE.Color(p.light), emissiveIntensity: 0 });
    this.lights = new THREE.MeshBasicMaterial({ color: p.eye });
    this.heart = new THREE.MeshStandardMaterial({ color: p.glow, emissive: new THREE.Color(p.glow), emissiveIntensity: 1.2, roughness: 0.3 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = cast;
      x.receiveShadow = true;
      return x;
    };

    // ---------------------------------------------------------------- the box and its seams
    const k = new Kit().add(coat, shell(A)).add(black, seam('x', 1.7)).add(black, seam('y', -3.75));

    // ---------------------------------------------------------------- the screen, sunk in a thick rim
    const edge = (grow: number, out: number, n = 72) => frame(SCREEN.w + grow, SCREEN.h + grow, 1.15 + grow * 0.6, n).map(([z, y]) => V(front(y + SCREEN.y, z) + out, y + SCREEN.y, z));
    k.add(coat, tube(edge(0.16, -0.06), 0.33)).add(black, tube(edge(-0.1, 0.03), 0.17));
    const ring = frame(SCREEN.w, SCREEN.h, 1.15, 120), rings = 22, at: number[] = [], idx: number[] = [];
    for (let i = 0; i <= rings; i++) for (const [z, y] of ring) {
      const s = i / rings;
      at.push(front(y * s + SCREEN.y, z * s) + 0.03 + 0.2 * (1 - s * s), y * s + SCREEN.y, z * s);
    }
    for (let i = 0; i < rings; i++) for (let q = 0; q < ring.length; q++) {
      const a = i * ring.length + q, b = i * ring.length + ((q + 1) % ring.length);
      idx.push(a, a + ring.length, b, b, a + ring.length, b + ring.length);
    }
    const glass = new THREE.BufferGeometry();
    glass.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    glass.setIndex(idx);
    glass.computeVertexNormals();
    // Whichever way the triangles were wound, the glass faces forward.
    if (glass.attributes.normal.getX(ring.length * 8) < 0) {
      glass.setIndex(idx.map((_, i) => idx[i - (i % 3) + (2 - (i % 3))]));
      glass.computeVertexNormals();
    }
    const screen = mesh(glass, this.glass, false);
    // The rim's hard shadow would cut the face in two.
    screen.receiveShadow = false;
    this.body.add(screen);

    // ---------------------------------------------------------------- the plate with the heart, the slot, the vents
    const stick = (y: number, z: number) => {
      const q = V(front(y, z), y, z), n = facing(q);
      return { q, turn: new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), n)) };
    };
    const put = (m: THREE.Material, g: THREE.BufferGeometry, y: number, z: number, out = 0) => {
      const { q, turn } = stick(y, z), n = facing(q);
      k.add(m, g, q.x + n.x * out, q.y + n.y * out, q.z + n.z * out, turn.x, turn.y, turn.z);
    };
    put(steel, box(0.16, 0.98, 1.75, 0.06), -2.55, -0.55, 0.02);
    put(black, box(0.1, 0.1, 0.9, 0.03), -2.8, -0.35, 0.1);
    put(black, box(0.1, 0.36, 0.36, 0.05), -2.35, 0.05, 0.08);
    put(black, box(0.18, 0.86, 0.9, 0.1), -2.5, -2.0, 0);
    put(this.heart, heart().scale(0.62, 0.66, 0.66), -2.48, -2.0, 0.08);
    put(coat, box(0.3, 0.92, 1.5, 0.16), -3.62, -0.75, 0);
    put(black, box(0.3, 0.52, 1.06, 0.12), -3.62, -0.75, 0.06);
    for (const [y, z] of [[-2.35, 3.0], [-3.02, 3.0], [-2.35, 3.62], [-3.02, 3.62]]) put(black, box(0.16, 0.54, 0.5, 0.06), y, z, 0.01);
    put(steel, rod(0.12, 0.08, 0.12, 14).rotateZ(HUB), 4.55, 2.4, 0.02);
    put(steel, rod(0.12, 0.08, 0.12, 14).rotateZ(HUB), 4.55, -2.4, 0.02);

    // ---------------------------------------------------------------- hubs with a lens, at both sides
    for (const s of [1, -1]) {
      const x = -0.85, y = 2.05, z = flank(x, y) - 0.1;
      const lay = (m: THREE.Material, pts: [number, number][], n = 56) => k.add(m, turned(pts, n), x, y, s * z, s * HUB);
      lay(coat, [[0, 0], [2.0, 0], [1.98, 0.3], [1.78, 0.72], [1.5, 0.98], [1.24, 1.06], [1.16, 0.92], [0, 0.92]]);
      lay(black, [[1.16, 0.8], [1.2, 1.12], [1.02, 1.22], [0.92, 1.05], [0.8, 0.95], [0, 0.95]]);
      k.add(this.glass, new THREE.SphereGeometry(0.86, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), x, y, s * (z + 0.92), s * HUB);
      // The mount the arm hangs from.
      k.add(black, rod(0.62, 1.5), MOUNT.x, MOUNT.y, s * (MOUNT.z - 0.5), HUB);
    }

    // ---------------------------------------------------------------- the canister on its back
    const white = paint(p.skin, -3, 3, 0.6), band = paint(p.accent, -4, 4, 0.5);
    const cx = -A.x - 1.05, cz = 1.35;
    k.add(white, box(2.1, 4.7, 3.5, 0.85), cx, 0.5, cz).add(band, box(2.16, 0.95, 3.56, 0.3), cx, -1.1, cz).add(black, box(1.9, 1.5, 3.2, 0.7), cx, -2.1, cz);
    for (let i = 0; i < 4; i++) k.add(black, box(0.5, 0.2, 0.1, 0.04), cx + 0.1, 1.9 - i * 0.42, cz + 1.75).add(black, box(0.1, 0.2, 1.4, 0.04), cx - 1.05, 1.9 - i * 0.42, cz);
    k.add(rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(cx, -2.6, cz + 0.9), V(cx + 0.1, -3.6, cz + 1.2), V(cx + 0.9, -4.1, cz + 1.3), V(-A.x + 0.7, -3.7, cz + 1.3)]), 40, 0.42, 14))
      .add(black, turned([[0.5, 0], [0.95, -0.7], [0.82, -0.7], [0.4, 0]], 32), cx, -2.8, cz - 0.5);
    this.body.add(k.build());

    // The flame under it: two cones that glow.
    for (const [r, l, c] of [[0.95, 5.4, '#ff7a22'], [0.5, 3.4, '#fff0b8']] as const) {
      const g = new THREE.ConeGeometry(r, l, 24, 1, true).rotateX(Math.PI).translate(0, -l / 2, 0);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.renderOrder = 5;
      this.flame.add(m);
    }
    this.flame.position.set(cx, -3.4, cz - 0.5);
    this.flame.scale.setScalar(0.001);
    this.body.add(this.flame);

    // ---------------------------------------------------------------- the antenna, on the back corner
    this.whip.add(new Kit().add(black, rod(0.26, 0.9, 0.2, 16), 0, 0.3, 0).add(black, rod(0.1, 8.4, 0.055, 12), 0, 4.8, 0).add(black, new THREE.SphereGeometry(0.13, 12, 10), 0, 9.05, 0).build());
    this.whip.position.set(-3.15, 0.2, 3.55);
    this.body.add(this.whip);

    // ---------------------------------------------------------------- the lights behind the screen
    this.head.position.set(front(SCREEN.y, 0) + 0.2, SCREEN.y, 0);
    for (const s of [1, -1]) {
      const eye = new THREE.Group();
      const dark = mesh(new THREE.SphereGeometry(0.36, 24, 18), this.glass, false);
      dark.scale.x = 0.4;
      const halo = mesh(new THREE.TorusGeometry(0.36, 0.045, 10, 40).rotateY(HUB), this.lights, false);
      const dot = mesh(new THREE.SphereGeometry(0.13, 16, 12), this.lights, false);
      dot.scale.x = 0.4;
      dot.position.set(0.15, 0.02, 0);
      for (const x of [dark, halo, dot]) x.receiveShadow = false;
      eye.add(dark, halo, dot);
      eye.position.set(front(SCREEN.y, 1.4) - front(SCREEN.y, 0) - 0.02, 0, s * 1.4);
      this.eyes.push(eye);
      this.head.add(eye);
    }
    this.body.add(this.head);

    // ---------------------------------------------------------------- arms: a teardrop, a hose, a gripper
    const arm = paint(p.main, -DROP, 0, 1);
    const hose: [number, number, number][] = [];
    for (let i = 0; i <= 56; i++) hose.push([i === 0 ? 0 : i === 56 ? 0.4 : 0.52 + 0.1 * Math.cos((i / 56) * Math.PI * 2 * 9), i / 56, 1]);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const drop = new Kit()
        .add(arm, turned([[0, -4.95], [0.7, -4.93], [1.15, -4.75], [1.5, -4.3], [1.66, -3.7], [1.66, -3.2], [1.5, -2.3], [1.24, -1.4], [0.96, -0.6], [0.78, 0], [0.66, 0.4], [0.4, 0.62], [0, 0.68]].map(([r, y]) => [r, y] as [number, number]), 56))
        .add(black, new THREE.TorusGeometry(1.665, 0.04, 8, 64), 0, -3.55, 0, HUB)
        .add(black, rod(0.62, 0.5), 0, -4.95, 0)
        .add(black, box(0.62, 0.46, 0.1, 0.05), 0.1, -1.9, s * 1.34, s * 0.16).add(steel, box(0.4, 0.1, 0.12, 0.03), 0.1, -1.85, s * 1.37, s * 0.16).build();
      this.drops.push(drop);
      const g = new THREE.LatheGeometry(new THREE.CatmullRomCurve3(hose.map(([r, y]) => V(r, y, 0)), false, 'centripetal').getPoints(ROWS - 1).map((q) => new THREE.Vector2(Math.max(0, q.x), q.y)), 20);
      const h = soft(mesh(g, rubber));
      h.mesh.frustumCulled = false;
      this.hoses.push(h);
      const hand = new Kit().add(black, rod(0.6, 0.5), 0, -0.1, 0).add(steel, new THREE.TorusGeometry(0.6, 0.07, 8, 32), 0, 0.12, 0, HUB).add(rubber, new THREE.SphereGeometry(0.72, 24, 18), 0, 0.5, 0);
      for (let q = 0; q < 3; q++) {
        const a = (q / 3) * Math.PI * 2 + 0.5, c = Math.cos(a), n = Math.sin(a);
        hand.add(black, new THREE.CapsuleGeometry(0.24, 0.5, 6, 14), c * 0.5, 1.0, n * 0.5, n * 0.3, 0, -c * 0.3).add(black, new THREE.CapsuleGeometry(0.2, 0.36, 6, 14), c * 0.5, 1.5, n * 0.5, -n * 0.5, 0, c * 0.5);
      }
      // The palm, not the wrist, is where the hand is.
      const grip = hand.build();
      for (const x of grip.children) (x as THREE.Mesh).geometry.translate(0, -0.7, 0);
      this.hands.push(grip);
      this.figure.add(drop, h.mesh, this.hands[i]);
    }

    // ---------------------------------------------------------------- boots
    const boot = paint(p.accent, -1.1, 1.1, 1);
    for (let i = 0; i < 2; i++) {
      this.feet.push(new Kit().add(boot, shell({ x: 1.62, y: 1.05, z: 1.42 }, 4, 56, 40), 0.12, 1.2, 0).add(boot, box(2.5, 0.5, 2.4, 0.2), 0.1, 2.0, 0)
        .add(black, box(3.2, 0.36, 2.76, 0.14), 0.16, 0.2, 0).add(black, box(0.12, 0.5, 0.9, 0.05), 1.7, 1.35, 0).add(boot, box(0.12, 0.2, 0.62, 0.05), 1.75, 1.35, 0).build());
      this.ankles.push(new Kit().add(rubber, rod(0.95, 1.6), 0, 0, 0).add(rubber, new THREE.TorusGeometry(0.95, 0.14, 8, 32), 0, 0.3, 0, HUB).add(rubber, new THREE.TorusGeometry(0.95, 0.14, 8, 32), 0, -0.25, 0, HUB).build());
      this.figure.add(this.feet[i], this.ankles[i]);
    }

    // ---------------------------------------------------------------- electricity, for the moves that use it
    const bolt = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.light).lerp(new THREE.Color('#ffffff'), 0.5).multiplyScalar(1.8), toneMapped: false });
    for (let i = 0; i < 7; i++) {
      const pts: THREE.Vector3[] = [], turn = new THREE.Euler(i * 1.7, i * 2.3, i * 0.9);
      for (let q = 0; q <= 7; q++) {
        const a = -0.9 + q * 0.26, j = ((i * 7 + q * 13) % 5) / 5 - 0.4;
        pts.push(V(Math.cos(a) * (1 + j * 0.28), Math.sin(a) * (1 + j * 0.28), j * 0.3).applyEuler(turn));
      }
      const c = new THREE.CurvePath<THREE.Vector3>();
      for (let q = 0; q < 7; q++) c.add(new THREE.LineCurve3(pts[q], pts[q + 1]));
      this.spark.add(new THREE.Mesh(new THREE.TubeGeometry(c, 35, 0.045, 5), bolt));
      this.storm.add(new THREE.Mesh(new THREE.TubeGeometry(c, 35, 0.011, 5), bolt));
    }
    this.storm.scale.setScalar(0.001);
    this.spark.scale.setScalar(0.001);
    this.figure.add(this.spark, this.storm, this.body);
    this.parts = [this.root, this.yaw, this.tip, this.figure, this.body, this.head, ...this.eyes, this.whip, this.flame, this.spark, this.storm, ...this.drops, ...this.hands, ...this.feet, ...this.ankles, this.swing, ...this.bends.flat()];
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.head.getWorldPosition(out);
  }

  update(_: Joints, tint: THREE.Color | null, t: number): void {
    const f = this.f, rig = f.char.rig, mo = this.mo;
    const { pose, j, mv } = this.begin(t);
    const { steps, first } = this;
    this.face(pose, mv, null);
    const { side, eased } = this;
    const { vx, vy, go, run, wave, lift, bob } = this.travel(26, 34);
    const go1 = (x: number, y: number) => mix(x, y, go);
    const follow = (x: number, to: number, k: number) => {
      if (first) return to;
      for (let i = 0; i < steps; i++) x = mix(x, to, k);
      return Math.abs(x - to) < 0.004 ? to : x;
    };
    const asleep = mv === 'dspecial' && f.mf >= ASLEEP[0] && f.mf <= ASLEEP[1];
    this.fold = follow(this.fold, asleep ? 1 : mv === 'nair' && f.mf >= 4 && f.mf <= 26 ? 0.72 : 0, asleep || mv ? 0.5 : 0.25);
    const { fold } = this;

    // ---- the box. It is stiff: one lean for all of it. It rocks from foot to foot as it goes.
    const hs = (rig.thigh + rig.shin) * 0.92;
    const hipX = mo.to('hipX', go1(j.hip.x, 0.3 * run));
    const hipY = mix(mo.to('hipY', go1(j.hip.y, hs + mix(0.1, 0.22, run) * (1 + bob) * 0.5)), 0.25, fold);
    const lean = mo.to('lean', go1(pose.t + pose.h * 0.5, mix(1.5, 11, run)), mv ? 1.7 : 0.8) * (1 - fold);
    const ux = Math.sin(lean * DEG), uy = Math.cos(lean * DEG);
    const mx = hipX + ux * MID, my = hipY + uy * MID;
    this.body.position.set(mx, my, 0);
    this.body.rotation.set(mix(4.5, 3, run) * DEG * wave * go, 0, -lean * DEG);

    // ---- the whole of it tips over around the same point as the game's skeleton, and does not sink into the ground
    const rot = this.flip(pose, mv), px = hipX, py = hipY + rig.torso * 0.35;
    const flat = f.grounded ? Math.abs(Math.sin(rot * DEG)) : 0;
    this.tip.position.set(px, mix(py, Math.max(py, A.x + 0.1), flat), 0);
    this.tip.rotation.set(0, 0, -rot * DEG);
    this.figure.position.set(-px, -py, 0);
    // The neutral air turns it over once around its own middle.
    const roll = mv === 'nair' ? -step(f.mf, 3, 26) * Math.PI * 2 : 0;
    if (roll) {
      const m = V(mx, my, 0).sub(V(px, py, 0));
      this.tip.position.add(m).sub(m.clone().applyAxisAngle(V(0, 0, 1), roll));
      this.tip.rotation.set(0, 0, roll - rot * DEG);
    }

    // ---- the antenna bends back as it moves
    this.pull('x', clamp(-vx * 0.62, -1.3, 1.3) - 0.02 * lean);
    this.pull('y', f.grounded ? 0 : clamp(-vy * 0.17, -0.3, 0.3));
    this.pull('z', 0.3 * wave * go);
    this.whip.rotation.set(this.swing.position.z * 0.16, 0, -this.swing.position.x * -0.3);

    // ---- arms. The teardrop points at the hand, and the hose makes up the rest in a soft curve.
    const long = rig.upperArm + rig.forearm, reach = this.live || mv ? stretch(f.moveId, f.mf) * (mv ? 1 : 0) : 0;
    const cos = Math.cos(this.out), sin = Math.sin(this.out);
    for (const i of [0, 1]) {
      const z = i ? -1 : 1, name = i ? 'F' : 'N';
      const sh = i ? j.shoulderF : j.shoulderN, hand = i ? j.handF : j.handN;
      const at = i ? -0.12 * rig.torso : 0.07 * rig.torso;
      const sx = hipX + ux * rig.torso * 0.86 + uy * at, sy = hipY + uy * rig.torso * 0.86 - ux * at;
      // Walking, the arms swing against the feet. Running, they trail.
      const swing = (i ? wave : -wave) * mix(1.5, 1, run);
      const gx = mix(swing + 0.9, -2.6 + swing * 0.5, run), gy = mix(-0.55 * long, -0.5 * long, run);
      const free = mv ? 1.7 : 0.6;
      let hx = mo.to(`hx${name}`, go1(hand.x - sh.x, gx), free), hy = mo.to(`hy${name}`, go1(hand.y - sh.y, gy), free);
      // Which hose stretches: the far one in the second jab, both when they go up or grab, else the near one.
      const both = /^(usmash|uair|grab|dashGrab)$/.test(mv);
      const more = both || (mv === 'jab2') === (i === 1) ? reach : 0, d = Math.hypot(hx, hy) || 1;
      hx += (hx / d) * more;
      hy += (hy / d) * more;
      // A hand that reaches out comes in to the middle. One that hangs stays beside the box.
      const far = mo.to(`far${name}`, clamp((Math.hypot(hx, Math.max(0, hy + 2.6)) - 1.5) / 4.5, 0, 1));
      const hz = z * mix(5.75, mv === 'usmash' ? 0.9 : 2.5, far);
      // Side-on is not quite side-on. In a strike the hand goes further, so that it is seen where it hits.
      const seen = (sx + hx + hz * sin * 0.999) / cos - sx;
      const H = V(sx + mix(seen, hx, Math.max(eased, 1 - far)), sy + hy, hz);
      const S = V(MOUNT.x, MOUNT.y, z * MOUNT.z).applyEuler(this.body.rotation).add(this.body.position);
      if (fold) H.lerp(S, fold * 0.8);
      const way = H.clone().sub(S), l = way.length();
      // Too close to reach straight: the teardrop hangs back and the hose curls round to the hand.
      const slack = clamp((DROP + 2.2 - l) / 3, 0, 1.4);
      way.normalize().add(V(-0.42, -0.5, z * 0.2).multiplyScalar(slack)).normalize();
      const drop = this.drops[i];
      drop.position.copy(S);
      drop.quaternion.setFromUnitVectors(V(0, -1, 0), way);
      drop.scale.setScalar(1 - 0.55 * fold);
      const E = S.clone().addScaledVector(way, DROP * (1 - 0.55 * fold));
      const [o, b, c] = this.bends[i];
      o.position.copy(E);
      c.position.copy(H);
      b.position.copy(E).addScaledVector(way, Math.min(1.5, 0.45 * E.distanceTo(H) + 0.25));
      const grip = this.hands[i];
      grip.position.copy(H);
      grip.quaternion.setFromUnitVectors(V(0, 1, 0), H.clone().sub(b.position).normalize());
      grip.scale.setScalar(1 - 0.5 * fold);

      // ---- boots, and the black joints above them
      const ft = i ? j.footF : j.footN, w = i ? -wave : wave, up = i ? -lift : lift;
      const fx = mo.to(`fx${name}`, go1(ft.x, mix(1.15, 1.7, run) * w), mv ? 1.7 : 1), fy = mo.to(`fy${name}`, go1(ft.y, mix(0.6, 1.0, run) * ((1 + up) / 2) ** 1.6), mv ? 1.7 : 1);
      const foot = this.feet[i], ankle = this.ankles[i];
      foot.position.set(mix(fx, 0, fold), mix(f.grounded ? Math.max(0, fy) : fy, 0.3, fold), z * mix(2.1, 1.6, fold));
      foot.rotation.set(0, 0, mo.to(`toe${name}`, go * -0.22 * w - (f.grounded ? 0 : 0.12)) - lean * DEG * 0.12);
      foot.scale.setScalar(1 - 0.55 * fold);
      const hip = V(0, -A.y + 0.5, z * 2.1).applyEuler(this.body.rotation).add(this.body.position), top = foot.position.clone().add(V(0, 1.9, 0));
      ankle.position.copy(hip).lerp(top, 0.5);
      ankle.quaternion.setFromUnitVectors(V(0, 1, 0), hip.clone().sub(top).add(V(0, 0.4, 0)).normalize());
      ankle.scale.set(1 - 0.5 * fold, Math.max(0.6, hip.distanceTo(top) / 1.5) * (1 - 0.5 * fold), 1 - 0.5 * fold);
    }

    // ---- the lights: they look where it goes, narrow, shut or go wide, and go out while it is off
    const mood = f.display.face;
    const open = asleep ? 0.02 : mood === 'closed' ? 0.12 : mood === 'hurt' ? 0.3 : mood === 'focus' ? 0.72 : mood === 'shout' ? 1.25 : mood === 'dizzy' ? 0.6 + 0.35 * Math.sin(t * 0.4) : (t + f.id * 90) % 230 < 6 ? 0.1 : 1;
    this.wide = follow(this.wide, open, 0.5);
    for (const e of this.eyes) e.scale.set(1, this.wide, 1 + clamp(this.wide - 1, -0.3, 0.3) * -0.3);
    const look = mo.to('look', clamp(vx * 0.3, -0.4, 0.4) + 0.12 * Math.sin(t * 0.017 + f.id));
    this.head.position.set(front(SCREEN.y, 0) + 0.2, SCREEN.y + mo.to('nod', -pose.h * 0.02), look * side * -0.6);
    this.power = follow(this.power, asleep ? 0 : 1, 0.35);
    const flashing = (mv === 'nspecial' && f.mf >= 16 && f.mf <= 24) || (mv === 'dspecial' && f.mf >= 30 && f.mf <= 36);
    this.burst = follow(this.burst, flashing ? 1 : 0, flashing ? 0.7 : 0.18);
    this.glass.emissiveIntensity = this.burst * 0.55;
    this.lights.color.set(f.palette.eye).multiplyScalar(0.06 + this.power * (0.5 + this.burst * 1.1));
    // The heart beats: two quick swells and a rest, faster when hurt.
    const beat = (t * (1 + Math.min(1.4, f.percent / 90)) * 0.011) % 1, thump = Math.exp(-(((beat - 0.1) / 0.05) ** 2)) + 0.7 * Math.exp(-(((beat - 0.27) / 0.06) ** 2));
    this.heart.emissiveIntensity = 0.75 + 1.3 * thump;

    // ---- the canister's flame, and the electricity
    const burning = /^uspecial/.test(mv) && f.mf >= BURN[0] && f.mf <= BURN[1];
    const lick = burning ? 1 + 0.12 * Math.sin(t * 1.9) : 0.001;
    this.flame.scale.set(burning ? 1 : 0.001, lick, burning ? 1 : 0.001);
    const zap = mv === 'usmash' && f.mf >= 10 && f.mf <= 18 ? 2.4 : mv === 'utilt' && f.mf >= 6 && f.mf <= 11 ? 1.4 : 0;
    this.storm.scale.setScalar(mv === 'dspecial' && f.mf >= 30 && f.mf <= 36 ? 6 + (f.mf - 30) * 0.4 : 0.001);
    this.storm.position.set(mx, my, 0);
    this.storm.rotation.set(t * 1.3, t * 2.1, t * 0.7);
    this.spark.scale.setScalar(zap || 0.001);
    this.spark.position.set(mv === 'usmash' ? mx : mv === 'utilt' ? mx - 2.4 : mx, mv === 'usmash' ? my + 9.4 : mv === 'utilt' ? my + 9 : my, 0);
    this.spark.rotation.set(t * 2.4, t * 1.7, t * 0.9);

    this.flash(tint);
    this.bend();
  }

  protected bend(): void {
    this.hoses.forEach((s, i) => {
      const [a, b, c] = this.bends[i].map((o) => o.position);
      bendAlong(s, a, b, c, ROWS);
    });
  }
}
