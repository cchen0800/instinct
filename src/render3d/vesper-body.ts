// VESPER's body, in both looks of the game: a robot in loose floating pieces. A wide lantern head with an
// antenna, a body of three shells, two hands on ball joints, and a ring. Nothing on it is lit by the scene. Every piece carries its own
// smooth blend of colors, which runs along the piece and bends around its edges.
import * as THREE from 'three';
import { BEAM, beamAngle, ringOut } from '../characters/vesper.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints, Pt } from '../sim/rig.ts';

type Stops = [string, string, string, string];
const FACE_TURN = 0.62;
const mix = THREE.MathUtils.lerp;

/** Shared by all pieces of one body. */
interface Shine { tint: THREE.IUniform<THREE.Color>; amount: THREE.IUniform<number>; boost: THREE.IUniform<number> }

/**
 * The blend. `along` is the place on the piece from its foot (0) to its top (1), and `edge` is how far the
 * surface turns away from the viewer. Together they pick a color from four stops with soft steps between.
 */
function blend(stops: Stops, y0: number, y1: number, bend: number, s: Shine): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
  const c = stops.map((x) => new THREE.Color(x));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uC: { value: c }, uSpan: { value: new THREE.Vector3(y0, y1, bend) }, uTint: s.tint, uAmount: s.amount, uBoost: s.boost });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vN; varying vec3 vEye;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAt = position; vN = normalMatrix * normal; vEye = -mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vN; varying vec3 vEye; uniform vec3 uC[4]; uniform vec3 uSpan; uniform vec3 uTint; uniform float uAmount; uniform float uBoost;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        float edge = 1.0 - clamp(dot(n, normalize(vEye)), 0.0, 1.0);
        float along = clamp((vAt.y - uSpan.x) / (uSpan.y - uSpan.x), 0.0, 1.0);
        float k = clamp(along + uSpan.z * edge * edge + 0.10 * n.x, 0.0, 1.0) * 3.0;
        vec3 g = mix(uC[0], uC[1], smoothstep(0.0, 1.0, k));
        g = mix(g, uC[2], smoothstep(1.0, 2.0, k));
        g = mix(g, uC[3], smoothstep(2.0, 3.0, k));
        // A hair of noise, so long blends show no bands.
        g += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.006;
        diffuseColor.rgb = mix(g, uTint, uAmount) * uBoost;`);
  };
  m.customProgramCacheKey = () => 'vesper-blend';
  return m;
}

/** A turned shape from [radius, height] points, smoothed into a curve. */
function turned(points: [number, number][]): THREE.BufferGeometry {
  // From the foot up, or the surface would face inward.
  const up = points[0][1] < points[points.length - 1][1] ? points : [...points].reverse();
  const curve = new THREE.SplineCurve(up.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.LatheGeometry(curve.getPoints(48).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 64);
}

export class VesperBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private yaw = new THREE.Group();
  private head = new THREE.Group();
  private bell = new THREE.Group();
  private ring: THREE.Group;
  private hands: THREE.Group[] = [];
  private beads: THREE.Mesh[][] = [];
  private light: THREE.Mesh;
  private beam: THREE.Group;
  private shine: Shine = { tint: { value: new THREE.Color() }, amount: { value: 0 }, boost: { value: 1 } };
  private placed = false;
  private turn = 0;
  private spin = 0;
  private open = 1;
  private parts: THREE.Object3D[] = [];
  private poses: Float32Array[] = [];
  /** 0 to 1: a soft glow while nothing can hit it. */
  pulse = 0;

  /** `boost` lifts the colors where the picture is graded afterwards, as on the lifelike maps. */
  constructor(f: Fighter, boost = 1) {
    this.f = f;
    this.shine.boost.value = boost;
    const p = f.palette, s = this.shine;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = true;
      to.add(x);
      return x;
    };
    this.root.add(this.yaw);

    // The bell: three stacked shells on a dark core, with a gap at each joint, and a round gauge on the chest.
    const shells: [number, number][][] = [
      [[0, 1.0], [0.24, 0.99], [0.4, 0.93], [0.46, 0.82], [0.45, 0.66], [0.4, 0.6], [0, 0.6]],
      [[0, 0.55], [0.32, 0.55], [0.37, 0.51], [0.4, 0.42], [0.42, 0.35], [0.38, 0.31], [0, 0.31]],
      [[0, 0.26], [0.4, 0.26], [0.46, 0.22], [0.54, 0.1], [0.55, 0.03], [0.48, -0.02], [0, 0.0]],
    ];
    const blends: Stops[] = [[p.dark, p.main, p.accent, p.skin], [p.accent, p.main, p.dark, p.main], [p.skin, p.accent, p.main, p.dark]];
    shells.forEach((q, i) => add(turned(q), blend(blends[i], q[q.length - 1][1], q[0][1], 0.22, s), this.bell));
    add(new THREE.CylinderGeometry(0.25, 0.3, 0.98, 32).translate(0, 0.52, 0), blend([p.dark, p.dark, p.eye, p.dark], 0, 1, 0, s), this.bell);
    const gauge = add(new THREE.SphereGeometry(0.15, 32, 20).scale(0.5, 0.75, 1), blend([p.glow, p.skin, p.light, p.light], -0.11, 0.11, 0.2, s), this.bell);
    gauge.position.set(0.41, 0.78, 0.16);
    this.yaw.add(this.bell);

    // The head: a lantern, wider than tall and flat on top, with one window for a face.
    const r = f.char.rig.headR;
    add(turned([[0, -0.86], [0.42, -0.84], [0.86, -0.58], [1.12, -0.1], [1.1, 0.3], [0.8, 0.68], [0.36, 0.84], [0, 0.86]]).scale(r, r, r), blend([p.main, p.accent, p.skin, p.light], -0.9 * r, 0.95 * r, -0.42, s), this.head);
    const knob = add(new THREE.SphereGeometry(r * 0.2, 24, 16), blend([p.accent, p.skin, p.light, p.light], -r * 0.2, r * 0.2, 0, s), this.head);
    knob.position.set(-r * 0.5, r * 1.75, 0);
    const mast = add(new THREE.CapsuleGeometry(r * 0.055, r * 0.95, 6, 14), blend([p.main, p.accent, p.skin, p.light], -r * 0.5, r * 0.5, 0, s), this.head);
    mast.position.set(-r * 0.36, r * 1.2, 0);
    mast.rotation.z = 0.25;
    // A round cap over each ear, like a bolt.
    for (const z of [-1, 1]) {
      const ear = add(new THREE.CylinderGeometry(r * 0.36, r * 0.42, r * 0.3, 40).rotateX((z * Math.PI) / 2), blend([p.dark, p.main, p.accent, p.skin], -r * 0.4, r * 0.4, 0.15, s), this.head);
      ear.position.set(-r * 0.15, 0, z * r * 1.1);
    }
    const curve = new THREE.CatmullRomCurve3([-0.72, -0.36, 0, 0.36, 0.72].map((a) => new THREE.Vector3(Math.cos(a) * 1.11 * r, (0.02 + a * a * 0.22) * r, Math.sin(a) * 1.11 * r)));
    this.light = add(new THREE.TubeGeometry(curve, 40, r * 0.13, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.eye), toneMapped: false, fog: false }), this.head);
    for (const e of [0, 40]) {
      const cap = add(new THREE.SphereGeometry(r * 0.13, 14, 10), this.light.material as THREE.Material, this.light);
      cap.position.copy(curve.getPoint(e / 40));
    }
    this.yaw.add(this.head);

    // The ring it rides on.
    this.ring = new THREE.Group();
    add(new THREE.TorusGeometry(2.5, 0.62, 24, 72).rotateX(Math.PI / 2), blend([p.dark, p.main, p.accent, p.skin], -0.62, 0.62, 0.25, s), this.ring);
    this.yaw.add(this.ring);

    // Hands: a rounded mitt with a thumb, on beads that shrink toward the shoulder.
    for (let i = 0; i < 2; i++) {
      const hand = new THREE.Group();
      const mat = blend([p.accent, p.skin, p.light, p.skin], -1.2, 2.2, 0.2, s);
      add(turned([[0, -1.0], [0.7, -0.86], [1.15, -0.2], [1.3, 0.7], [1.0, 1.55], [0.45, 1.95], [0, 2.0]]), mat, hand).scale.z = 0.72;
      const thumb = add(new THREE.CapsuleGeometry(0.44, 0.7, 8, 20), mat, hand);
      thumb.position.set(0.98, 0.35, i ? -0.5 : 0.5);
      thumb.rotation.z = -0.75;
      this.hands.push(hand);
      this.yaw.add(hand);
      this.beads.push([1.15, 0.62, 0.8].map((b) => add(new THREE.SphereGeometry(b, 28, 20), blend([p.dark, p.main, p.accent, p.skin], -b, b, 0.2, s), this.yaw)));
    }

    // The beam: a long soft cone, brightest at the lamp.
    this.beam = new THREE.Group();
    const cone = new THREE.CylinderGeometry(2.6, 0.5, BEAM.len, 40, 1, true).translate(0, BEAM.len / 2, 0).rotateZ(-Math.PI / 2);
    const ray = new THREE.ShaderMaterial({
      uniforms: { uA: { value: new THREE.Color(p.light) }, uB: { value: new THREE.Color(p.glow) }, uD: { value: new THREE.Color(p.accent) }, uBoost: s.boost },
      vertexShader: 'varying float x; varying vec3 n, e; void main(){ x = position.x; vec4 q = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = -q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform vec3 uA, uB, uD; uniform float uBoost; varying float x; varying vec3 n, e; void main(){ float k = clamp(x / ${BEAM.len.toFixed(1)}, 0.0, 1.0); float c = abs(dot(normalize(n), normalize(e)));
        vec3 g = mix(mix(uA, uB, smoothstep(0.0, 0.45, k)), uD, smoothstep(0.4, 1.0, k)); gl_FragColor = vec4(g * uBoost, c * c * (1.0 - k * k) * 0.72); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const shaft = new THREE.Mesh(cone, ray);
    shaft.renderOrder = 5;
    this.beam.add(shaft);
    this.beam.visible = false;
    this.root.add(this.beam);
    this.parts = [this.root, this.yaw, this.bell, this.head, this.ring, this.light, ...this.hands, ...this.beads.flat(), this.beam];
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
    const whirl = mv === 'nair' ? [7, 28, 2] : mv === 'dspecial' ? [6, 22, 1] : mv === 'uspecial' || mv === 'uspecialAir' ? [6, 60, 3] : null;
    const k = whirl ? THREE.MathUtils.clamp((f.mf - whirl[0]) / (whirl[1] - whirl[0]), 0, 1) : 0;
    this.spin = whirl ? k * whirl[2] * Math.PI * 2 : 0;
    this.turn = mv ? want : mix(this.turn, want, 0.42);
    if (Math.abs(this.turn - want) < 0.01) this.turn = want;
    this.yaw.rotation.y = this.turn + this.spin;

    const lean = -Math.atan2(j.neck.x - j.hip.x, j.neck.y - j.hip.y);
    const len = Math.hypot(j.neck.x - j.hip.x, j.neck.y - j.hip.y) || 1;
    // The bell hangs a little below the hip, to just over the ring.
    const drop = 2.1;
    this.bell.position.set(j.hip.x + Math.sin(lean) * drop, j.hip.y - Math.cos(lean) * drop, 0);
    this.bell.rotation.z = lean;
    const wide = 6.6 * (f.char.rig.torso / len) ** 0.5;
    this.bell.scale.set(wide, len + drop, wide * 0.94);
    this.head.position.set(j.head.x, j.head.y - 0.35, 0);
    this.head.rotation.set(0, -FACE_TURN * Math.cos(this.turn), (-j.headAng * Math.PI) / 180);

    // The ring trails under the body, tips with it, and bobs.
    const fx = (j.footN.x + j.footF.x) / 2, fy = (j.footN.y + j.footF.y) / 2;
    const bob = Math.sin(t * 0.07 + f.id * 2) * 0.14;
    this.ring.position.set(fx, fy + 0.95 + bob, 0);
    this.ring.rotation.set(0, 0, (-j.rot * Math.PI) / 180 + lean * 0.5 - THREE.MathUtils.clamp(f.vx * f.facing * 0.08, -0.3, 0.3));
    const size = ringOut(f) ? 0.001 : 1;
    this.ring.scale.setScalar(mix(this.ring.scale.x, size, size < 1 ? 0.7 : 0.3));

    this.arm(0, j.shoulderN, j.elbowN, j.handN, 2.7);
    this.arm(1, j.shoulderF, j.elbowF, j.handF, -2.7);

    // The window narrows when it shuts its eyes and widens when it shouts.
    const face = f.display.face;
    const open = face === 'closed' ? 0.3 : face === 'shout' ? 1.7 : face === 'focus' ? 0.75 : face === 'hurt' || face === 'dizzy' ? 0.5 : t % 210 < 6 ? 0.2 : 1;
    this.open = mix(this.open, open, 0.4);
    this.light.scale.y = this.open;

    this.beam.visible = mv === 'nspecial' && f.mf >= BEAM.from && f.mf <= BEAM.to + 3;
    if (this.beam.visible) {
      this.beam.position.set(2.2 * f.facing, 14.2, 1.5);
      const a = (beamAngle(f.mf) * Math.PI) / 180;
      this.beam.rotation.z = f.facing > 0 ? a : Math.PI - a;
      this.beam.scale.y = f.mf > BEAM.to ? 0.4 : 1;
    }

    if (tint) this.shine.tint.value.copy(tint);
    else if (this.pulse) this.shine.tint.value.set('#ffffff');
    this.shine.amount.value = mix(this.shine.amount.value, tint ? 0.32 : this.pulse * 0.2, tint ? 0.6 : 0.25);
  }

  private arm(i: number, s: Pt, e: Pt, h: Pt, z: number): void {
    const beads = this.beads[i];
    // Beads run along a soft curve through the elbow.
    [0.02, 0.4, 0.68].forEach((k, n) => {
      const a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k;
      beads[n].position.set(a * s.x + b * e.x + c * h.x, a * s.y + b * e.y + c * h.y, z * (0.72 + 0.28 * k));
    });
    this.hands[i].position.set(h.x, h.y, z);
    this.hands[i].rotation.set(0, 0, -Math.atan2(h.x - (s.x + e.x) / 2, h.y - (s.y + e.y) / 2));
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
