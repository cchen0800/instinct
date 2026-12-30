// What the bodies built in code share (OPAL, TANGO): turning to the viewer, the stride, flipping over, soft parts
// that are bent anew for every picture, and the pictures between two steps.
//
// Nothing copies the game's skeleton directly. Every part follows it with weight (Motion, the same as the
// lifelike bodies), because a direct copy shook. tools/rooftop/shake.ts measures that.
//
// Set all three angles of a part each time (rotation.set, never rotation.y alone): show() may have left the same
// pose written in another way, and one stale angle flips the body over on every picture.
import * as THREE from 'three';
import { thrown } from '../rooftop/keys.ts';
import { Motion } from '../rooftop/motion.ts';
import type { Fighter } from '../sim/fighter.ts';
import { type Joints, type PoseN, computeJoints } from '../sim/rig.ts';

const mix = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
export const DEG = Math.PI / 180;

/** A turning move: [first frame, last frame, full turns]. */
export type Whirl = readonly [number, number, number];
/** How far the body turns to the viewer at ease, in a strike and in a run, in radians. */
export interface Turns { rest: number; strike: number; run: number }
/** A shape that is bent anew for every picture. */
export interface Soft { mesh: THREE.Mesh; at: Float32Array; normal: Float32Array }

export function soft(mesh: THREE.Mesh): Soft {
  const g = mesh.geometry;
  return { mesh, at: (g.attributes.position.array as Float32Array).slice(), normal: (g.attributes.normal.array as Float32Array).slice() };
}

/** Lay a turned shape (its height runs from 0 to 1, `rows` points to a side) along the curve from a past b to c. */
export function bendAlong({ mesh, at, normal }: Soft, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, rows: number): void {
  const p = mesh.geometry.attributes.position as THREE.BufferAttribute, n = mesh.geometry.attributes.normal as THREE.BufferAttribute;
  const o = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(0, 0, 1), v = new THREE.Vector3();
  // One row of the shape at a time: every point of a row shares a place on the curve.
  for (let r = 0; r < rows; r++) {
    const k = at[r * 3 + 1], q = 1 - k;
    o.set(0, 0, 0).addScaledVector(a, q * q).addScaledVector(b, 2 * q * k).addScaledVector(c, k * k);
    d.set(0, 0, 0).addScaledVector(a, -2 * q).addScaledVector(b, 2 * (q - k)).addScaledVector(c, 2 * k);
    const long = d.length() || 1;
    d.divideScalar(long);
    v.crossVectors(d, w).normalize();
    u.crossVectors(v, d);
    for (let m = r; m < p.count; m += rows) {
      const e = m * 3, x = at[e], z = at[e + 2];
      p.setXYZ(m, o.x + v.x * x + u.x * z, o.y + v.y * x + u.y * z, o.z + v.z * x + u.z * z);
      // The shape is one unit long and its curve is several, so its slope along the curve is that much gentler.
      const nx = normal[e], ny = normal[e + 1] / long, nz = normal[e + 2], l = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(m, (v.x * nx + d.x * ny + u.x * nz) / l, (v.y * nx + d.y * ny + u.y * nz) / l, (v.z * nx + d.z * ny + u.z * nz) / l);
    }
  }
  p.needsUpdate = n.needsUpdate = true;
}

export abstract class Figure {
  readonly root = new THREE.Group();
  f: Fighter;
  /** Turns left and right. Inside it, `tip` flips the body over and `figure` holds the parts. */
  protected yaw = new THREE.Group();
  protected tip = new THREE.Group();
  protected figure = new THREE.Group();
  protected mo: Motion;
  /** Set by whoever draws a moving fighter. A single picture of a pose takes the pose as it is. */
  live = false;
  /** 0 to 1: a soft glow while nothing can hit it. */
  pulse = 0;
  /** How far to the side the lens stands, in radians, so the face can meet it. */
  view = 0;
  /** What swings behind the movement (x forward, y up, z across). It is a part, so in-between pictures blend it. */
  protected swing = new THREE.Object3D();
  /** Start, bend and end of each soft arm, for the same reason. */
  protected bends: THREE.Object3D[][] = [0, 1].map(() => [0, 1, 2].map(() => new THREE.Object3D()));
  protected mats: THREE.MeshStandardMaterial[] = [];
  protected parts: THREE.Object3D[] = [];
  protected out: number;
  /** 0 side-on in a strike, 1 turned to the viewer at ease. */
  protected eased = 1;
  /** 1 facing right, -1 facing left, and in between while it turns. */
  protected side = 1;
  protected steps = 0;
  protected first = false;
  private turns: Turns;
  private flat: PoseN = {} as PoseN;
  protected j = {} as Joints;
  private stills = 0;
  private turn = 0;
  private turnV = 0;
  private outV = 0;
  private half = 1;
  private lastWide = 1;
  private eye = 0;
  private stride = 0;
  private lastX = 0;
  private lastY = 0;
  private v = { x: 0, y: 0, z: 0 };
  private shine = 0;
  private tint = new THREE.Color();
  private poses: Float32Array[] = [];

  constructor(f: Fighter, turns: Turns) {
    this.f = f;
    this.turns = turns;
    this.out = turns.rest;
    this.mo = new Motion(f);
    this.mo.steady = true;
    this.root.add(this.yaw);
    this.yaw.add(this.tip);
    this.tip.add(this.figure);
  }

  abstract update(j: Joints, tint: THREE.Color | null, t: number): void;
  /** The face's place in the world. */
  abstract headPos(out: THREE.Vector3): THREE.Vector3;
  /** Bend the soft parts to where `swing` and `bends` now are. */
  protected abstract bend(): void;

  /** First in every update: the pose to draw, with no flip and no squash in its joints, and the move being made. */
  protected begin(t: number): { pose: PoseN; j: Joints; mv: string } {
    const f = this.f;
    const pose = this.live ? f.ahead() : f.display;
    this.mo.begin(f, this.live ? t : (this.stills += 100), null);
    this.steps = Math.max(0, this.mo.advance);
    this.first = this.mo.advance < 0;
    const j = computeJoints(f.char.rig, Object.assign(this.flat, pose, { rot: 0, sx: 1, sy: 1 }), this.j);
    this.root.position.set(f.x, f.y, 0);
    return { pose, j, mv: f.state === 'attack' ? f.moveId : '' };
  }

  /** Turning on the spot, whirling, and squashing. Returns how far through a whirl it is. */
  protected face(pose: PoseN, mv: string, whirl: Whirl | null): number {
    const f = this.f, { steps, first, turns } = this;
    // A spring carries the turn, so a change of mind half way shows no jump.
    const want = f.facing > 0 ? 0 : Math.PI;
    if (first) { this.turn = want; this.turnV = 0; }
    const spring = (x: number, v: number, to: number, w: number): [number, number] => {
      const k = Math.exp(-w), c = v + w * (x - to);
      return [to + (x - to + c) * k, (v - c * w) * k];
    };
    // At ease it stands turned to the viewer, face in full view. In a strike it turns side-on, so arms and head
    // are drawn where they hit. It comes back slowly: turning in and out on every step looked like shaking.
    const ease = mv ? turns.strike : /^(run|dash)$/.test(f.state) ? turns.run : turns.rest;
    if (first) { this.out = ease; this.outV = 0; }
    for (let i = 0; i < steps; i++) {
      [this.turn, this.turnV] = spring(this.turn, this.turnV, want, mv ? 0.9 : 0.42);
      [this.out, this.outV] = spring(this.out, this.outV, ease, mv ? 0.6 : 0.085);
      this.eye += (this.view - this.eye) * 0.05;
    }
    if (first) this.eye = this.view;
    this.side = Math.cos(this.turn);
    this.eased = clamp((this.out - turns.strike) / (turns.rest - turns.strike), 0, 1);
    // Turning moves whirl the whole body a full number of times, so it ends where it began.
    const k = whirl ? clamp((f.mf - whirl[0]) / (whirl[1] - whirl[0]), 0, 1) : 0;
    // The drawings show a spin by squeezing the picture to its mirror image. Here the body really turns.
    const cos = clamp(pose.sx, -1, 1);
    if (Math.abs(cos - this.lastWide) > 0.01) this.half = cos < this.lastWide ? 1 : -1;
    this.lastWide = cos;
    // The short way round, past the camera: from -out to out - 180 degrees.
    this.yaw.rotation.set(0, -this.turn - this.out * this.side + this.eye * this.eased + (whirl ? k * whirl[2] * Math.PI * 2 : 0) + this.half * Math.acos(cos), 0);
    const sq = this.mo.to('squash', clamp(pose.sy, 0.7, 1.3));
    this.yaw.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    return k;
  }

  /** The stride: smooth waves driven by the ground really covered, not poses with a halt at each. */
  protected travel(walkLen: number, runLen: number): { vx: number; vy: number; go: number; run: number; wave: number; lift: number; bob: number } {
    const f = this.f, still = this.first || f.hitlag > 0;
    const vx = still ? 0 : clamp((f.x - this.lastX) * f.facing, -4, 4), vy = still ? 0 : clamp(f.y - this.lastY, -4, 4);
    this.lastX = f.x;
    this.lastY = f.y;
    const go = THREE.MathUtils.smoothstep(this.mo.gait.on, 0, 1), run = this.mo.gait.run;
    this.stride = (this.stride + (go > 0 ? vx / mix(walkLen, runLen, run) : 0) + 1) % 1;
    const a = this.stride * Math.PI * 2;
    return { vx, vy, go, run, wave: Math.sin(a), lift: Math.cos(a), bob: -Math.cos(a * 2) };
  }

  /** The whole body's flip angle, in degrees. quick: 0, or how fast it takes up the game's angle. */
  protected flip(pose: PoseN, mv: string, quick = 0): number {
    const f = this.f, fly = thrown(f);
    return this.mo.roll(fly ?? pose.rot, !!mv, (f.state === 'hitstun' || f.state === 'tumble') && fly === null, quick || (fly !== null ? 1.8 : 0));
  }

  /** Pull `swing` toward a place. It settles after one small swing. */
  protected pull(key: 'x' | 'y' | 'z', to: number): void {
    const s = this.swing.position;
    if (this.first) { s[key] = to; this.v[key] = 0; }
    for (let i = 0; i < this.steps; i++) {
      this.v[key] += (to - s[key]) * 0.085 - this.v[key] * 0.46;
      s[key] += this.v[key];
    }
  }

  /** The flash of a hit or a charge, and the glow while nothing can hit it. */
  protected flash(tint: THREE.Color | null): void {
    if (tint) this.tint.copy(tint);
    else if (this.pulse) this.tint.set('#dfe9ff');
    this.shine = mix(this.shine, tint ? 0.2 : this.pulse * 0.1, tint ? 0.6 : 0.25);
    for (const m of this.mats) {
      m.emissive.copy(this.tint);
      m.emissiveIntensity = this.shine;
    }
  }

  /** Give back the graphics memory of this body. Every shape in it was built for it alone. */
  dispose(): void {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }

  // ---------------------------------------------------------------- pictures between two steps

  keep(): void {
    const n = this.parts.length;
    const at = this.poses.length > 1 && this.poses[0] !== this.poses[1] ? this.poses[0] : new Float32Array(n * 10);
    this.parts.forEach((o, i) => { o.position.toArray(at, i * 10); o.quaternion.toArray(at, i * 10 + 3); o.scale.toArray(at, i * 10 + 7); });
    this.poses = [this.poses[1] ?? at, at];
  }

  forget(): void {
    this.poses = [];
  }

  show(k: number): void {
    const [a, b] = this.poses;
    if (!b) return;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 14) k = 1;
    const q = new THREE.Quaternion();
    this.parts.forEach((o, i) => {
      const n = i * 10;
      o.position.set(mix(a[n], b[n], k), mix(a[n + 1], b[n + 1], k), mix(a[n + 2], b[n + 2], k));
      o.quaternion.fromArray(a, n + 3).slerp(q.fromArray(b, n + 3), k);
      o.scale.set(mix(a[n + 7], b[n + 7], k), mix(a[n + 8], b[n + 8], k), mix(a[n + 9], b[n + 9], k));
    });
    this.bend();
  }
}
