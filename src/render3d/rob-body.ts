// ROB's body, in both looks of the game: a toy robot the size of a man. A broad plinth instead of legs, a ribbed
// column, a wide shoulder unit with a fuel gauge, two box-section arms that end in clamps, and a flat head with
// two big lenses. The fight still moves the ordinary skeleton: the plinth stands where the two feet meet.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FUEL_MAX, beamLight, fuelLeft, topOut } from '../characters/talos.ts';
import type { Fighter } from '../sim/fighter.ts';
import { entranceLength } from '../sim/entrances.ts';
import type { Joints, Pt } from '../sim/rig.ts';
import { HUB, Kit, type Mat, Poses, type Stops, box, lay, metal, rod, turned } from './machine.ts';

const mix = THREE.MathUtils.lerp;
/** How far head and shoulders turn toward the viewer. */
const TURN = 0.52;
const UPPER = 3.4;
const FORE = 3.3;
const TORSO = 5.6;
const SIDE = 3.55;
/** Frames of each move in which the thrusters burn, and how long the flame is. */
const BURNS: Record<string, [number, number, number]> = { usmash: [13, 19, 9], nair: [13, 32, 5], bair: [18, 32, 9.5], dair: [19, 27, 10], uspecial: [2, 999, 5.5], uspecialAir: [2, 999, 5.5] };

/** A plate with cut corners, seen from above: long across, `h` high. */
function plinth(wide: number, deep: number, cut: number, h: number, slope = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const w = wide / 2, d = deep / 2;
  ([[w, -d + cut], [w, d - cut], [w - cut, d], [-w + cut, d], [-w, d - cut], [-w, -d + cut], [-w + cut, -d], [w - cut, -d]] as const).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  if (slope) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 - slope * THREE.MathUtils.clamp(p.getY(i) / h, 0, 1);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
  }
  return toCreasedNormals(g, 0.4);
}

export class RobBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private yaw = new THREE.Group();
  private base: THREE.Group;
  private column: THREE.Group;
  private chest: THREE.Group;
  private head: THREE.Group;
  private gyro: THREE.Group;
  private gauge: THREE.Mesh;
  private flames = new THREE.Group();
  private arms: { upper: THREE.Group; fore: THREE.Group; hand: THREE.Group; jaws: THREE.Group[] }[] = [];
  private mats: Mat[] = [];
  private eyes: Mat;
  private led: Mat;
  private fuel: Mat;
  private poses: Poses;
  private placed = false;
  private turn = 0;
  private grip = 0.5;
  private burn = 0;
  private spin = 0;
  private entry: number | null = null;
  private shine = 0;
  private tint = new THREE.Color();
  /** 0 to 1: a soft glow while nothing can hit him. */
  pulse = 0;

  constructor(f: Fighter) {
    this.f = f;
    const p = f.palette;
    const make = (s: Stops, y0: number, y1: number, rough: number, shine: number, chips: number) => {
      const m = metal(s, y0, y1, rough, shine, chips);
      this.mats.push(m);
      return m;
    };
    const shell = make([p.main, p.main, p.light], -3, 6, 0.5, 0.08, 0.35);
    const trim = make([p.accent, p.accent, p.accent], -3, 6, 0.46, 0.1, 0.45);
    const dark = make([p.dark, p.dark, p.skin], -3, 8, 0.62, 0.25, 0.2);
    const steel = make(['#6a6e73', '#868a8e', '#9ea2a5'], -2, 6, 0.34, 0.9, 0);
    const lit = (c: string, k: number) => new THREE.MeshStandardMaterial({ color: 0x0b0d10, emissive: new THREE.Color(c), emissiveIntensity: k, roughness: 0.15, metalness: 0.1 });
    this.eyes = lit(p.eye, 0.3);
    this.led = lit(p.glow, 0.4);
    this.fuel = lit('#58c8ff', 1.6);
    this.root.add(this.yaw);

    // ---------------------------------------------------------------- the plinth. Its underside is y = 0.
    const b = new Kit()
      .add(dark, plinth(6.6, 6.2, 1.5, 0.45), 0, 0, 0)
      .add(shell, plinth(7.1, 6.7, 1.6, 1.25, 0.06), 0, 0.5, 0)
      .add(trim, plinth(6.2, 5.8, 1.4, 0.3), 0, 1.75, 0)
      .add(shell, plinth(5.6, 5.2, 1.3, 0.55, 0.22), 0, 2.05, 0)
      .add(dark, rod(1.35, 0.5, 1.2, 40), 0, 2.8, 0);
    // Slots along the front and both sides, and a maker's plate.
    for (const s of [-1.5, 0, 1.5]) b.add(dark, box(0.16, 0.5, 1.0, 0.05), 3.52, 1.1, s);
    for (const s of [-1, 1]) for (const x of [-1.4, 0, 1.4]) b.add(dark, box(0.95, 0.5, 0.16, 0.05), x, 1.1, s * 3.32);
    for (const x of [-1.7, 1.7]) for (const z of [-1.5, 1.5]) b.add(steel, turned([[0.35, 0.3], [0.62, 0.12], [0.78, -0.25], [0.66, -0.25], [0.3, 0.15]], 24), x, 0, z);
    this.base = b.build();

    // ---------------------------------------------------------------- the column, one unit tall and stretched to fit
    const c = new Kit().add(dark, rod(0.82, 1, 0.82, 32), 0, 0.5, 0);
    for (let i = 0; i < 7; i++) c.add(steel, new THREE.CylinderGeometry(1.0, 1.0, 0.07, 32), 0, 0.12 + i * 0.13, 0);
    for (const s of [-1, 1]) c.add(steel, rod(0.17, 1, 0.17, 12), -0.95, 0.5, s * 0.85);
    this.column = c.build();

    // ---------------------------------------------------------------- shoulder unit, from the hips to the neck
    const t = new Kit()
      .add(dark, rod(1.25, 1.1, 1.45, 36), 0, 0.3, 0)
      .add(trim, box(2.9, 0.55, 3.3, 0.14), 0, 1.1, 0)
      .add(shell, box(3.3, 2.5, 4.3, 0.34), 0, 2.5, 0)
      .add(shell, box(2.7, 1.1, 6.2, 0.3), 0, 3.95, 0)
      .add(trim, box(2.78, 0.26, 6.28, 0.1), 0, 3.42, 0)
      .add(dark, box(0.3, 1.25, 3.2, 0.1), 1.62, 2.35, 0)
      .add(dark, rod(1.0, 0.5, 0.9, 32), 0, 4.7, 0);
    for (let i = 0; i < 4; i++) t.add(steel, new THREE.TorusGeometry(0.72, 0.13, 8, 28), 0, 4.95 + i * 0.26, 0, HUB);
    for (const s of [-1, 1]) {
      t.add(steel, rod(0.72, 0.9, 0.72, 28), 0, TORSO * 0.85 - 0.7, s * 3.0, HUB);
      for (let i = 0; i < 3; i++) t.add(dark, box(1.2, 0.14, 0.14, 0.04), -0.3, 1.9 + i * 0.36, s * 2.13);
      t.add(steel, new THREE.SphereGeometry(0.12, 10, 8), 1.68, 3.35, s * 1.8);
    }
    this.chest = t.build();
    this.chest.rotation.order = 'ZYX';
    this.gauge = new THREE.Mesh(box(0.2, 0.42, 2.6, 0.08), this.fuel);
    this.gauge.position.set(1.72, 2.62, 0);
    this.chest.add(this.gauge);
    for (let i = 0; i < 3; i++) {
      const pip = new THREE.Mesh(box(0.2, 0.16, 0.34, 0.05), i ? this.eyes : this.led);
      pip.position.set(1.74, 2.05, -0.8 + i * 0.8);
      this.chest.add(pip);
    }

    // ---------------------------------------------------------------- the head: two lenses in one wide housing
    const h = new Kit()
      .add(dark, rod(0.62, 2.7, 0.62, 28), 0, -2.0, 0)
      .add(shell, box(2.3, 1.95, 4.5, 0.42), -0.2, 0, 0)
      .add(trim, box(2.36, 0.34, 4.56, 0.12), -0.2, -0.62, 0)
      .add(shell, box(1.2, 0.5, 1.5, 0.16), -0.3, 1.1, 0)
      .add(this.led, turned([[0, 0.5], [0.28, 0.42], [0.36, 0.2], [0.36, 0]], 24), -0.3, 1.3, 0);
    for (let i = 0; i < 5; i++) h.add(steel, new THREE.TorusGeometry(0.66, 0.12, 8, 28), 0, -1.3 - i * 0.3, 0, HUB);
    for (const s of [-1, 1]) {
      h.add(shell, rod(1.12, 0.9, 1.02, 44), 1.1, 0.05, s * 1.16, 0, 0, HUB)
        .add(dark, new THREE.TorusGeometry(0.92, 0.17, 12, 44), 1.56, 0.05, s * 1.16, 0, HUB)
        .add(this.eyes, new THREE.SphereGeometry(0.86, 32, 16).scale(0.42, 1, 1), 1.42, 0.05, s * 1.16)
        .add(dark, rod(0.42, 0.4, 0.42, 24), -0.3, 0, s * 2.35, HUB).add(steel, rod(0.24, 0.5, 0.24, 20), -0.3, 0, s * 2.4, HUB);
      for (let i = 0; i < 3; i++) h.add(dark, box(0.12, 1.0, 0.2, 0.04), -1.36, 0, s * (0.5 + i * 0.5));
    }
    this.head = h.build();
    this.head.rotation.order = 'ZYX';

    // ---------------------------------------------------------------- arms: two beams and a clamp
    for (const s of [1, -1]) {
      const upper = new Kit()
        .add(trim, rod(0.98, 1.05, 0.98, 36), 0, 0, 0, HUB).add(steel, rod(0.42, 1.2, 0.42, 24), 0, 0, 0, HUB)
        .add(shell, box(1.15, UPPER - 0.5, 0.92, 0.16), 0, UPPER / 2, 0)
        .add(dark, box(0.5, UPPER - 1.4, 0.98, 0.08), 0, UPPER / 2, 0)
        .add(dark, rod(0.7, 1.0, 0.7, 28), 0, UPPER, 0, HUB).add(steel, rod(0.34, 1.12, 0.34, 20), 0, UPPER, 0, HUB).build();
      const fore = new Kit()
        .add(shell, box(1.0, FORE - 0.7, 0.8, 0.14), 0, FORE / 2 + 0.05, 0)
        .add(trim, box(1.08, 0.5, 0.88, 0.1), 0, FORE - 0.95, 0)
        .add(steel, rod(0.11, FORE - 1, 0.11, 12), -0.62, FORE / 2, 0)
        .add(dark, rod(0.55, 0.6, 0.62, 24), 0, FORE - 0.35, 0).build();
      // The clamp: a cross bar and two padded jaws that slide together.
      const hand = new Kit().add(dark, box(2.0, 0.55, 1.1, 0.12), 0, 0, 0).add(steel, rod(0.14, 2.3, 0.14, 12), 0, 0.12, 0.35, 0, 0, HUB).build();
      const jaws = [1, -1].map((d) => {
        const j = new Kit()
          .add(shell, box(0.42, 1.75, 1.3, 0.12), d * 0.2, 0.75, 0).add(trim, box(0.46, 0.5, 1.36, 0.1), d * 0.2, 1.35, 0)
          .add(dark, box(0.2, 1.3, 1.1, 0.08), d * -0.08, 0.85, 0).build();
        hand.add(j);
        return j;
      });
      this.arms.push({ upper, fore, hand, jaws });
      this.yaw.add(upper, fore, hand);
      void s;
    }

    // ---------------------------------------------------------------- the gyro, in its dock behind the column
    const g = new Kit()
      .add(trim, turned([[0, -0.3], [0.9, -0.3], [1.35, -0.12], [1.35, 0.12], [0.9, 0.3], [0, 0.3]], 40))
      .add(steel, new THREE.TorusGeometry(1.36, 0.13, 10, 44), 0, 0, 0, HUB).add(steel, rod(0.1, 1.9, 0.2, 16), 0, 0, 0)
      .add(shell, turned([[0, 0.75], [0.42, 0.6], [0.42, 0.3], [0, 0.3]], 28)).build();
    this.gyro = g;

    // ---------------------------------------------------------------- the flame under the plinth
    const cone = new THREE.CylinderGeometry(1.55, 0.12, 1, 28, 6, true).translate(0, -0.5, 0);
    const fire = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uHot: { value: new THREE.Color('#fff4d8') }, uEnd: { value: new THREE.Color('#ff7a1c') } },
      vertexShader: 'varying float k; varying vec3 n, e; void main(){ k = -position.y; vec4 q = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = -q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform vec3 uHot, uEnd; uniform float uT; varying float k; varying vec3 n, e; void main(){ float c = abs(dot(normalize(n), normalize(e)));
        float f = 0.82 + 0.18 * sin(uT * 1.9 + k * 17.0); gl_FragColor = vec4(mix(uHot * 1.9, uEnd * 1.5, smoothstep(0.0, 0.75, k)), pow(c, 1.4) * pow(1.0 - k, 0.9) * f); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending,
    });
    for (const [x, z] of [[-1.7, -1.5], [1.7, -1.5], [-1.7, 1.5], [1.7, 1.5], [0, 0]]) {
      const m = new THREE.Mesh(cone, fire);
      m.position.set(x, -0.1, z);
      if (!x) m.scale.set(1.5, 1.25, 1.5);
      m.renderOrder = 5;
      this.flames.add(m);
    }
    this.flames.userData.mat = fire;
    this.base.add(this.flames);
    this.yaw.add(this.base, this.column, this.chest, this.head, this.gyro);
    this.poses = new Poses([this.root, this.yaw, this.base, this.column, this.chest, this.head, this.gyro, this.gauge, this.flames, ...this.arms.flatMap((a) => [a.upper, a.fore, a.hand, ...a.jaws])]);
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
    const want = f.facing > 0 ? 0 : Math.PI;
    if (!this.placed) this.turn = want;
    this.placed = true;
    const mv = f.state === 'attack' ? f.moveId : '';
    // The spins: the game squeezes the flat drawing, the body here really turns.
    const cos = THREE.MathUtils.clamp(f.display.sx, -1, 1);
    const whirl = /^(sspecial|dsmash)$/.test(mv) && Math.abs(cos) < 0.995;
    this.spin = whirl ? this.spin + 0.62 : Math.abs(this.spin) < 0.05 ? 0 : (((this.spin % 6.283) + 6.283) % 6.283) * 0.6;
    this.turn = mv ? want : mix(this.turn, want, 0.42);
    if (Math.abs(this.turn - want) < 0.01) this.turn = want;
    this.yaw.rotation.set(0, this.turn, 0); // all three: the pictures between two steps may have written the same turn another way
    const toward = -TURN * Math.cos(this.turn);

    // The plinth stands midway between the feet and points at the hips. On the floor it stays flat.
    const foot: Pt = { x: (j.footN.x + j.footF.x) / 2, y: (j.footN.y + j.footF.y) / 2 };
    const up = { x: j.hip.x - foot.x, y: j.hip.y - foot.y };
    const long = Math.hypot(up.x, up.y) || 0.001;
    const tilt = -Math.atan2(up.x, up.y);
    const flat = f.grounded && Math.abs(tilt) < 0.7;
    // It must never sink into the floor, however low the feet are drawn.
    this.base.position.set(foot.x, flat ? 0 : foot.y, 0);
    this.base.rotation.set(0, toward * 0.55, flat ? THREE.MathUtils.clamp(-f.vx * f.facing * 0.05, -0.1, 0.1) : tilt);
    const seat = flat ? { x: foot.x, y: 2.6 } : { x: foot.x + (up.x / long) * 2.6, y: foot.y + (up.y / long) * 2.6 };
    lay(this.column, seat, j.hip, 1, 0);

    const dx = j.neck.x - j.hip.x, dy = j.neck.y - j.hip.y;
    const lean = -Math.atan2(dx, dy);
    this.chest.position.set(j.hip.x, j.hip.y, 0);
    this.chest.rotation.set(0, toward * 0.75 + this.spin, lean);
    this.head.position.set(j.head.x, j.head.y - 0.2, 0);
    this.head.rotation.set(0, toward * 1.05 - (whirl ? this.spin * 0.5 : 0), (-j.headAng * Math.PI) / 180);

    this.arm(0, j.shoulderN, j.elbowN, j.handN, whirl);
    this.arm(1, j.shoulderF, j.elbowF, j.handF, whirl);
    // Clamps: open to reach, shut on a hold or a strike.
    const shut = /^(grabHold|ledgeHang|ledgeClimb)$/.test(f.state) || /throw|pummel/.test(mv) ? 0.12 : mv === 'grab' || mv === 'dashGrab' ? 1 : mv ? 0.3 : 0.55;
    this.grip = mix(this.grip, shut, 0.4);
    for (const a of this.arms) a.jaws.forEach((q, i) => { q.position.x = (i ? -1 : 1) * (0.12 + 0.62 * this.grip); });

    // The gyro waits in the plinth's back until it is thrown.
    this.gyro.visible = !topOut(f);
    this.gyro.position.set(seat.x - 1.9 * (flat ? 1 : Math.cos(tilt)), seat.y + 0.35, 0);
    this.gyro.rotation.set(0, mv === 'dspecial' ? t * 0.9 : t * 0.02, flat ? 0 : tilt);

    // Coming in: the plinth lands first, and each part above it falls a little later and locks on.
    if (f.entering) {
      const at = f.entered * (this.entry ??= entranceLength(f.char));
      const late = (i: number) => 52 * Math.max(0, 1 - Math.max(0, at - 9 - i * 7) / 7) * (at < 9 + i * 7 + 7 ? 1 : 0);
      this.column.position.y += late(1);
      this.chest.position.y += late(2);
      this.gyro.position.y += late(1);
      for (const a of this.arms) for (const o of [a.upper, a.fore, a.hand]) o.position.y += late(3);
      this.head.position.y += late(4);
    }

    const b = BURNS[mv];
    const burning = b && f.mf >= b[0] && f.mf <= b[1];
    this.burn = mix(this.burn, burning ? (b?.[2] ?? 5) * (0.9 + 0.1 * Math.sin(t * 2.3)) : 0, burning ? 0.7 : 0.4);
    this.flames.visible = this.burn > 0.15;
    this.flames.scale.set(1, Math.max(0.01, this.burn), 1);
    this.flames.userData.mat.uniforms.uT.value = t;

    // The gauge on the chest: light blue, then yellow, then red, and shorter as the tank empties.
    const left = fuelLeft(f) / FUEL_MAX;
    this.fuel.emissive.set(left > 0.55 ? '#58c8ff' : left > 0.25 ? '#ffd23a' : '#ff3a26');
    this.gauge.scale.z = Math.max(0.04, left);
    // The lamp on the head shows the beam: dark when empty, lit when ready, flashing for the big one.
    const ready = beamLight(f);
    this.led.emissiveIntensity = ready > 1 ? (t % 10 < 5 ? 4.5 : 0.8) : ready > 0 ? 1.8 : 0.12;
    const face = f.display.face;
    const eye = face === 'closed' ? 0.05 : face === 'shout' ? 1.5 : face === 'hurt' ? 0.12 : face === 'dizzy' ? 0.3 + 0.3 * Math.sin(t * 0.5) : t % 260 < 6 ? 0.03 : 0.3;
    this.eyes.emissiveIntensity = mix(this.eyes.emissiveIntensity, eye, 0.5);

    if (tint) this.tint.copy(tint);
    else if (this.pulse) this.tint.set('#dfe9ff');
    this.shine = mix(this.shine, tint ? 0.16 : this.pulse * 0.08, tint ? 0.6 : 0.25);
    for (const m of this.mats) {
      m.emissive.copy(this.tint);
      m.emissiveIntensity = this.shine;
    }
  }

  private arm(i: number, s: Pt, e: Pt, h: Pt, whirl: boolean): void {
    const a = this.arms[i];
    const z = i ? -SIDE : SIDE;
    if (whirl) {
      // Both arms straight out from the turning shoulders.
      const c = Math.cos(this.spin + (i ? Math.PI : 0)), n = -Math.sin(this.spin + (i ? Math.PI : 0));
      const out = (o: THREE.Object3D, from: number, len: number) => {
        o.position.set(s.x * 0.2 + c * from, s.y, n * from);
        o.scale.y = 1;
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(c, 0, n));
        void len;
      };
      out(a.upper, 2.6, UPPER);
      out(a.fore, 2.6 + UPPER, FORE);
      out(a.hand, 2.6 + UPPER + FORE, 1);
      return;
    }
    for (const o of [a.upper, a.fore, a.hand]) o.rotation.set(0, 0, 0);
    lay(a.upper, s, e, UPPER, z);
    lay(a.fore, e, h, FORE, z);
    a.hand.scale.setScalar(1);
    a.hand.position.set(h.x, h.y, z);
    a.hand.rotation.z = a.fore.rotation.z;
  }

  // ---------------------------------------------------------------- pictures between two steps

  keep(): void { this.poses.keep(); }
  forget(): void { this.poses.forget(); }
  show(k: number): void { this.poses.show(k); }
}
