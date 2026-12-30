// VESPER's body, in both looks of the game: a heavy lamp-tending machine. A lantern drum with shutters for a
// head, a riveted barrel on a steel column, hydraulic arms with three-fingered fists, and a ducted ring that
// carries it. The enamel fades from one color to the next down each part, and is worn to bare metal in places.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BEAM, LAMP, beamAngle, ringOut } from '../characters/vesper.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints, Pt } from '../sim/rig.ts';

const mix = THREE.MathUtils.lerp;
/** How far head and chest turn toward the viewer. */
const FACE_TURN = 0.5;
const TORSO = 7.2;
const UPPER = 3.9;
const FORE = 3.7;
/** How far the arms stand out from the middle. */
const SIDE = 3.0;
/** The lamp window, as a share of a full turn. */
const WINDOW = 0.38;

type Stops = [string, string, string];
type Mat = THREE.MeshStandardMaterial;

/** Painted or bare metal. Paint blends through three colors from y0 to y1, with chips, grime and brushed marks. */
function metal(stops: Stops, y0: number, y1: number, rough: number, shine: number, chips: number): Mat {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: rough, metalness: shine, envMapIntensity: 1 });
  const c = stops.map((x) => new THREE.Color(x));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uC: { value: c }, uSpan: { value: new THREE.Vector3(y0, y1, chips) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt; uniform vec3 uC[3]; uniform vec3 uSpan;
        float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float wear, grime;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float k = clamp((vAt.y - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0) * 2.0;
        vec3 g = mix(mix(uC[0], uC[1], smoothstep(0.0, 1.0, k)), uC[2], smoothstep(1.0, 2.0, k));
        float a = n3(vAt * 2.1 + 7.0), b = n3(vAt * 9.0), s = n3(vAt * vec3(3.0, 40.0, 3.0));
        wear = uSpan.z * smoothstep(0.66, 0.74, a * 0.62 + b * 0.38);
        grime = smoothstep(0.35, 0.8, n3(vAt * 1.3 + 31.0)) * 0.4;
        g = mix(g * (0.94 + 0.12 * s), g * vec3(0.42, 0.38, 0.34), grime);
        diffuseColor.rgb = mix(g, vec3(0.36, 0.35, 0.34), wear);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grime * 0.45 + (s - 0.5) * 0.14 - wear * 0.1, 0.12, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.95, wear);');
  };
  m.customProgramCacheKey = () => 'vesper-metal';
  return m;
}

/** Collects shapes for one moving part and joins those of one material into a single mesh. */
export class Kit {
  private bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const q = g.index ? g.toNonIndexed() : g;
    q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    for (const n of Object.keys(q.attributes)) if (n !== 'position' && n !== 'normal') q.deleteAttribute(n);
    q.clearGroups();
    const bin = this.bins.get(m);
    if (bin) bin.push(q);
    else this.bins.set(m, [q]);
    return this;
  }
  build(): THREE.Group {
    const out = new THREE.Group();
    for (const [m, list] of this.bins) {
      const x = new THREE.Mesh(mergeGeometries(list), m);
      x.castShadow = x.receiveShadow = true;
      out.add(x);
    }
    return out;
  }
}

/** A turned part with crisp edges, from [radius, height] points listed from the bottom up. */
export const turned = (pts: [number, number][], n = 56) => toCreasedNormals(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), 0.5);
export const rod = (r: number, len: number, r2 = r, n = 24) => new THREE.CylinderGeometry(r2, r, len, n);
export const box = (x: number, y: number, z: number, r = 0.08) => new RoundedBoxGeometry(x, y, z, 3, r);
/** A round hub lying across the body, as at an elbow. */
export const HUB = Math.PI / 2;

export class VesperBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private yaw = new THREE.Group();
  private head: THREE.Group;
  private body: THREE.Group;
  private ring: THREE.Group;
  private fan: THREE.Group;
  private slats: THREE.Mesh[] = [];
  private arms: { upper: THREE.Group; fore: THREE.Group; hand: THREE.Group }[] = [];
  private beam = new THREE.Group();
  private mats: Mat[] = [];
  private lamp: Mat;
  private placed = false;
  private turn = 0;
  private open = 1;
  private shine = 0;
  private tint = new THREE.Color();
  private parts: THREE.Object3D[] = [];
  private poses: Float32Array[] = [];
  /** 0 to 1: a soft glow while nothing can hit it. */
  pulse = 0;

  /** `boost` levels the light beam with each map's exposure. */
  constructor(f: Fighter, boost = 1) {
    this.f = f;
    const p = f.palette;
    const make = (s: Stops, y0: number, y1: number, rough: number, shine: number, chips: number) => {
      const m = metal(s, y0, y1, rough, shine, chips);
      this.mats.push(m);
      return m;
    };
    const paint = (y0: number, y1: number) => make([p.dark, p.main, p.accent], y0, y1, 0.42, 0.25, 1);
    const steel = make(['#4b4f54', '#6a6e73', '#85898d'], -2, 8, 0.36, 0.92, 0);
    const iron = make(['#17191c', '#202327', '#2a2d31'], -2, 8, 0.58, 0.7, 0.35);
    const brass = make([p.skin, p.skin, p.skin], -2, 8, 0.34, 0.9, 0.25);
    this.lamp = new THREE.MeshStandardMaterial({ color: 0x1a1206, emissive: new THREE.Color(p.glow), emissiveIntensity: 1.4, roughness: 0.25 });
    this.root.add(this.yaw);

    // ---------------------------------------------------------------- the body, from the hips up
    const hull = paint(1.6, 6.6);
    const k = new Kit()
      .add(iron, turned([[0, -1.9], [0.8, -1.9], [1.5, -1.3], [1.95, -0.5], [1.95, -0.1], [1.2, 0.1], [0, 0.1]]))
      .add(brass, new THREE.TorusGeometry(1.96, 0.1, 10, 56), 0, -0.3, 0, HUB)
      .add(iron, rod(0.95, 2.6), 0, 1.2, 0)
      .add(hull, turned([[0, 2.0], [1.7, 2.0], [2.3, 2.45], [2.62, 3.1], [2.66, 4.0]]))
      .add(iron, rod(2.56, 0.16, 2.56, 56), 0, 4.08, 0)
      .add(hull, turned([[2.66, 4.16], [2.6, 5.3], [2.25, 6.05], [1.5, 6.5], [0, 6.5]]))
      .add(iron, rod(1.12, 0.6), 0, 6.7, 0).add(steel, rod(0.62, 2.4), 0, 7.7, 0);
    for (let y = 7.2; y < 8.4; y += 0.34) k.add(iron, new THREE.TorusGeometry(0.68, 0.12, 8, 32), 0, y, 0, HUB);
    for (let y = 0.3; y < 2; y += 0.42) k.add(steel, new THREE.TorusGeometry(1.0, 0.13, 8, 40), 0, y, 0, HUB);
    // Four rams between the hips and the barrel.
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a) * 1.45, z = Math.sin(a) * 1.45;
      k.add(iron, rod(0.24, 1.2), x, 0.5, z).add(steel, rod(0.13, 1.4), x, 1.5, z);
    }
    // Rivets along both sides of the seam.
    for (let i = 0; i < 28; i++) for (const y of [3.84, 4.34]) {
      const a = (i / 28) * Math.PI * 2;
      k.add(steel, new THREE.SphereGeometry(0.075, 8, 6), Math.cos(a) * 2.65, y, Math.sin(a) * 2.65);
    }
    // A bolted hatch with a pressure dial on the front, vents at the sides, and two tanks on the back.
    k.add(iron, box(0.36, 1.5, 2.0, 0.12), 2.5, 5.0, 0, 0, 0, 0.16).add(steel, box(0.22, 1.2, 1.7, 0.1), 2.68, 5.03, 0, 0, 0, 0.16)
      .add(brass, new THREE.TorusGeometry(0.42, 0.09, 10, 32), 2.84, 5.05, 0.25, 0, HUB).add(this.lamp, rod(0.36, 0.1), 2.8, 5.05, 0.25, 0, 0, HUB);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) k.add(iron, box(1.3, 0.13, 0.22, 0.04), 0.4, 2.75 + i * 0.27, s * (2.42 + i * 0.05));
      k.add(iron, new THREE.CapsuleGeometry(0.62, 2.2, 8, 24), -2.6, 4.3, s * 0.85).add(brass, rod(0.66, 0.16), -2.6, 5.0, s * 0.85).add(brass, rod(0.66, 0.16), -2.6, 3.6, s * 0.85);
      // The arm mounts.
      k.add(steel, rod(0.62, 1.1), 0.1, TORSO * 0.86, s * 2.35, HUB);
    }
    this.body = k.build();
    this.body.rotation.order = 'ZYX';

    // ---------------------------------------------------------------- the head: a lantern drum with a closed back
    const R = 2.05, shell = paint(-1.6, 1.9), W = WINDOW * Math.PI * 2;
    const h = new Kit()
      .add(iron, turned([[0, -1.75], [1.1, -1.75], [1.75, -1.5], [R + 0.18, -1.3], [R + 0.18, -1.05], [0, -1.05]]))
      .add(shell, toCreasedNormals(new THREE.CylinderGeometry(R, R, 2.1, 60, 1, true, HUB + W / 2, Math.PI * 2 - W), 0.5))
      .add(this.lamp, rod(R - 0.42, 2.0, R - 0.42, 40))
      .add(shell, turned([[0, 1.0], [R + 0.22, 1.0], [R + 0.22, 1.22], [1.75, 1.6], [1.0, 1.8], [0, 1.8]]))
      .add(iron, rod(0.62, 0.5), 0, 2.0, 0).add(shell, turned([[0, 2.2], [1.0, 2.2], [0.8, 2.42], [0, 2.5]]))
      .add(brass, new THREE.TorusGeometry(R + 0.16, 0.09, 10, 60), 0, -1.02, 0, HUB);
    for (const s of [-1, 1]) {
      const a = s * (W / 2);
      h.add(iron, box(0.32, 2.1, 0.3, 0.06), Math.cos(a) * (R - 0.02), 0, Math.sin(a) * (R - 0.02), 0, -a);
      h.add(steel, rod(0.5, 0.34), -0.3, 0, s * (R + 0.08), HUB).add(iron, rod(0.24, 0.5), -0.3, 0, s * (R + 0.1), HUB);
    }
    // Two thin guards across the glass, and a hood above it.
    for (const s of [-0.38, 0.38]) h.add(iron, rod(0.07, 2.1, 0.07, 10), Math.cos(s) * (R - 0.1), 0, Math.sin(s) * (R - 0.1));
    h.add(shell, toCreasedNormals(new THREE.CylinderGeometry(R + 0.2, R + 0.75, 0.42, 48, 1, false, HUB - W / 2, W), 0.5), 0, 0.98, 0);
    this.head = h.build();
    this.head.rotation.order = 'ZYX';
    // The shutters. Closed, they cover the lamp; open, they are thin lines.
    for (const y of [-0.7, 0, 0.7]) {
      const g = new THREE.CylinderGeometry(R - 0.16, R - 0.16, 0.7, 36, 1, true, HUB - W / 2, W);
      const slat = new THREE.Mesh(g, iron);
      slat.position.y = y;
      this.slats.push(slat);
      this.head.add(slat);
    }

    // ---------------------------------------------------------------- the ducted ring
    const duct = paint(-0.7, 0.7);
    const r = new Kit().add(duct, turned([[2.15, -0.55], [2.75, -0.62], [3.05, -0.25], [3.05, 0.3], [2.7, 0.55], [2.2, 0.5], [2.0, 0.1], [2.15, -0.55]], 72))
      .add(brass, new THREE.TorusGeometry(3.05, 0.08, 10, 72), 0, 0.02, 0, HUB).add(iron, rod(0.6, 0.7), 0, 0, 0)
      .add(this.lamp, new THREE.TorusGeometry(2.42, 0.07, 8, 72), 0, -0.6, 0, HUB);
    for (let i = 0; i < 3; i++) r.add(steel, box(4.5, 0.16, 0.22, 0.04), 0, 0.22, 0, 0, (i * Math.PI) / 3);
    for (let i = 0; i < 16; i++) r.add(steel, new THREE.SphereGeometry(0.08, 8, 6), Math.cos((i / 8) * Math.PI) * 2.72, 0.55, Math.sin((i / 8) * Math.PI) * 2.72);
    this.ring = r.build();
    const blades = new Kit();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      blades.add(iron, box(1.5, 0.05, 0.55, 0.02).rotateX(0.5), Math.cos(a) * 1.25, -0.1, -Math.sin(a) * 1.25, 0, a);
    }
    this.fan = blades.build();
    this.ring.add(this.fan);
    this.yaw.add(this.body, this.head, this.ring);

    // ---------------------------------------------------------------- arms: a strut, a ram, a cased forearm, a fist
    const sleeve = paint(-0.4, FORE), knuckle = paint(-0.8, 1.6), cowl = paint(-1.2, 1.1);
    for (const s of [1, -1]) {
      const upper = new Kit()
        .add(cowl, new THREE.SphereGeometry(1.12, 36, 20, 0, Math.PI * 2, 0, 1.75), 0, 0, 0, Math.PI)
        .add(steel, rod(0.44, 1.7), 0, 0, 0, HUB)
        .add(iron, box(0.72, UPPER - 0.5, 0.62, 0.14), 0, UPPER / 2, 0)
        .add(iron, rod(0.2, 1.7), -0.56, 1.5, 0).add(steel, rod(0.11, 1.9), -0.56, 2.7, 0)
        .add(steel, rod(0.56, 1.05), 0, UPPER, 0, HUB).add(brass, rod(0.3, 1.16), 0, UPPER, 0, HUB).build();
      const fore = new Kit()
        .add(iron, rod(0.36, FORE), 0, FORE / 2, 0)
        .add(sleeve, turned([[0.5, 0.65], [0.82, 0.75], [0.98, 1.3], [0.92, 2.5], [0.7, 2.85], [0.4, 2.9]], 40))
        .add(brass, new THREE.TorusGeometry(0.96, 0.07, 8, 40), 0, 1.5, 0, HUB)
        .add(steel, rod(0.58, 0.35), 0, FORE - 0.55, 0)
        .add(steel, rod(0.1, 1.5), 0.86, 1.9, s * 0.4).build();
      const hand = new Kit()
        .add(knuckle, box(1.75, 1.35, 1.7, 0.22), 0, 0, 0).add(iron, rod(0.5, 0.5), 0, -0.8, 0)
        .add(steel, box(1.3, 0.7, 0.14, 0.05), 0, 0, s * 0.87);
      // Three jointed fingers, half closed.
      for (const z of [-0.56, 0, 0.56]) hand.add(steel, rod(0.22, 0.48), 0.42, 0.8, z, HUB).add(iron, box(0.46, 0.85, 0.44, 0.1), 0.42, 1.2, z).add(steel, rod(0.2, 0.46), 0.42, 1.6, z, HUB).add(iron, box(0.4, 0.75, 0.42, 0.1), 0.72, 1.72, z, 0, 0, -1.25);
      hand.add(steel, rod(0.24, 0.5), 0.8, -0.1, s * 0.4, HUB).add(iron, box(0.44, 0.95, 0.44, 0.1), 1.12, 0.35, s * 0.4, 0, 0, -0.35);
      const arm = { upper, fore, hand: hand.build() };
      this.arms.push(arm);
      this.yaw.add(arm.upper, arm.fore, arm.hand);
    }

    // ---------------------------------------------------------------- the light beam
    const cone = new THREE.CylinderGeometry(2.6, 0.7, BEAM.len, 40, 1, true).translate(0, BEAM.len / 2, 0).rotateZ(-Math.PI / 2);
    const shaft = new THREE.Mesh(cone, new THREE.ShaderMaterial({
      uniforms: { uA: { value: new THREE.Color(p.light) }, uB: { value: new THREE.Color(p.glow) }, uBoost: { value: boost } },
      vertexShader: 'varying float x; varying vec3 n, e; void main(){ x = position.x; vec4 q = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = -q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform vec3 uA, uB; uniform float uBoost; varying float x; varying vec3 n, e; void main(){ float k = clamp(x / ${BEAM.len.toFixed(1)}, 0.0, 1.0); float c = abs(dot(normalize(n), normalize(e)));
        gl_FragColor = vec4(mix(uA * 1.6, uB, smoothstep(0.0, 0.5, k)) * uBoost, c * c * pow(1.0 - k, 1.3) * 0.85); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending,
    }));
    shaft.renderOrder = 5;
    this.beam.add(shaft);
    this.beam.visible = false;
    this.root.add(this.beam);
    this.parts = [this.root, this.yaw, this.body, this.head, this.ring, this.fan, ...this.slats, ...this.arms.flatMap((a) => [a.upper, a.fore, a.hand]), this.beam];
  }

  /** Give back the graphics memory of this body. Every shape in it was built for it alone. */
  dispose(): void {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.head.getWorldPosition(out);
  }

  update(j: Joints, tint: THREE.Color | null, t: number): void {
    const f = this.f;
    this.root.position.set(f.x, f.y, 0);
    // It turns around on the spot instead of flipping. The pieces are placed facing right, and the turn does the rest.
    const want = f.facing > 0 ? 0 : Math.PI;
    if (!this.placed) this.turn = want;
    this.placed = true;
    const mv = f.state === 'attack' ? f.moveId : '';
    // Turning moves whirl the whole body a full number of times, so it ends where it began.
    const whirl = mv === 'nair' ? [7, 28, 2] : mv === 'dspecial' ? [6, 22, 1] : null;
    const k = whirl ? THREE.MathUtils.clamp((f.mf - whirl[0]) / (whirl[1] - whirl[0]), 0, 1) : 0;
    this.turn = mv ? want : mix(this.turn, want, 0.42);
    if (Math.abs(this.turn - want) < 0.01) this.turn = want;
    // All three angles each time: show() may have left the same pose written in another way, and it would flicker.
    this.yaw.rotation.set(0, this.turn + (whirl ? k * whirl[2] * Math.PI * 2 : 0), 0);
    const toward = -FACE_TURN * Math.cos(this.turn);

    const dx = j.neck.x - j.hip.x, dy = j.neck.y - j.hip.y;
    const lean = -Math.atan2(dx, dy);
    this.body.position.set(j.hip.x, j.hip.y, 0);
    this.body.rotation.set(0, toward * 0.7, lean);
    this.body.scale.y = Math.hypot(dx, dy) / TORSO;
    this.head.position.set(j.head.x, j.head.y - 0.45, 0);
    this.head.rotation.set(0, toward, (-j.headAng * Math.PI) / 180);

    // The ring hangs under the body, tips into the way it is going, and hums.
    const fx = (j.footN.x + j.footF.x) / 2, fy = (j.footN.y + j.footF.y) / 2;
    this.ring.position.set(fx, fy + 0.85 + Math.sin(t * 0.09 + f.id * 2) * 0.07, 0);
    this.ring.rotation.set(0, 0, (-j.rot * Math.PI) / 180 + lean * 0.4 - THREE.MathUtils.clamp(f.vx * f.facing * 0.07, -0.26, 0.26));
    this.ring.scale.setScalar(mix(this.ring.scale.x, ringOut(f) ? 0.001 : 1, ringOut(f) ? 0.7 : 0.3));
    this.fan.rotation.y += 0.42;

    this.arm(0, j.shoulderN, j.elbowN, j.handN, SIDE);
    this.arm(1, j.shoulderF, j.elbowF, j.handF, -SIDE);

    // The shutters are its face: narrow when it aims, shut when it charges the lamp, wide open on a strike.
    const face = f.display.face;
    const open = face === 'closed' ? 0.05 : face === 'shout' ? 0.95 : face === 'focus' ? 0.5 : face === 'hurt' ? 0.25 : face === 'dizzy' ? 0.45 + 0.4 * Math.sin(t * 0.5) : t % 230 < 7 ? 0.1 : 0.72;
    this.open = mix(this.open, open, 0.4);
    for (const s of this.slats) s.scale.y = Math.max(0.05, 1 - this.open);
    const firing = mv === 'nspecial' && f.mf >= BEAM.from && f.mf <= BEAM.to + 3;
    const flare = firing || (mv === 'usmash' && f.mf >= 15 && f.mf <= 21) ? 5 : 1.3 + 0.12 * Math.sin(t * 0.11);
    this.lamp.emissiveIntensity = mix(this.lamp.emissiveIntensity, flare, 0.5);

    this.beam.visible = firing;
    if (firing) {
      // From the lamp in the head, wherever it leans, to the far end of the line that hits.
      const aim = (beamAngle(f.mf) * Math.PI) / 180;
      const dx = LAMP[0] + Math.cos(aim) * BEAM.len - j.head.x, dy = LAMP[1] + Math.sin(aim) * BEAM.len - j.head.y;
      const long = Math.hypot(dx, dy), out = 1.6;
      this.beam.position.set((j.head.x + (dx / long) * out) * f.facing, j.head.y + (dy / long) * out, 1.2);
      this.beam.rotation.set(0, 0, Math.atan2(dy, dx * f.facing));
      this.beam.scale.set((long - out) / BEAM.len, f.mf > BEAM.to ? 0.4 : 1, 1);
    }

    if (tint) this.tint.copy(tint);
    else if (this.pulse) this.tint.set('#dfe9ff');
    this.shine = mix(this.shine, tint ? 0.16 : this.pulse * 0.08, tint ? 0.6 : 0.25);
    for (const m of this.mats) {
      m.emissive.copy(this.tint);
      m.emissiveIntensity = this.shine;
    }
  }

  private arm(i: number, s: Pt, e: Pt, h: Pt, z: number): void {
    const a = this.arms[i];
    const lay = (o: THREE.Group, p: Pt, q: Pt, len: number) => {
      o.position.set(p.x, p.y, z);
      o.rotation.set(0, 0, -Math.atan2(q.x - p.x, q.y - p.y));
      o.scale.y = Math.hypot(q.x - p.x, q.y - p.y) / len;
    };
    lay(a.upper, s, e, UPPER);
    lay(a.fore, e, h, FORE);
    a.hand.position.set(h.x, h.y, z);
    a.hand.rotation.copy(a.fore.rotation);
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
  }
}
