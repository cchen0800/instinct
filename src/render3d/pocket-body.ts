// POCKET's body, after Chris's picture (2026-12-26): one big rounded orange shell with a dark glass face and two bead
// eyes, a white backpack with an antenna, drop-shaped arms with a black hand on a hose, and short red boots.
// Everything here is built from simple shapes. The fight still moves the ordinary skeleton.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MAST, SIZE, bright, hose, jet, turned as turns, whip } from '../characters/pocket-parts.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints, Pt } from '../sim/rig.ts';
import { HUB, Kit, type Mat, Poses, type Stops, box, metal, rod, turned } from './machine.ts';

const mix = THREE.MathUtils.lerp;
const V = THREE.Vector3;
/** How far he turns toward the viewer: the picture shows him like this, face and one side. */
const TURN = 0.74;
const W = 10.0, H = 12.0, D = 8.4;
const ARM = 5.0;

/** Glossy paint, a little lighter toward the top, with faint dust and small scratches. */
function gloss(low: string, high: string, y0: number, y1: number): Mat {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 0.9 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uLow: { value: new THREE.Color(low) }, uHigh: { value: new THREE.Color(high) }, uSpan: { value: new THREE.Vector2(y0, y1) } });
    sh.vertexShader = 'varying vec3 vAt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    sh.fragmentShader = `varying vec3 vAt; uniform vec3 uLow, uHigh; uniform vec2 uSpan;
      float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float d1 = n3(vAt * 0.7 + 5.0), d2 = n3(vAt * 13.0);
        diffuseColor.rgb = mix(uLow, uHigh, smoothstep(uSpan.x, uSpan.y, vAt.y)) * (0.93 + 0.12 * d1);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, smoothstep(0.90, 0.94, d2 * 0.75 + d1 * 0.25));`);
  };
  m.customProgramCacheKey = () => 'pocket-gloss';
  return m;
}

/** The shell: a rounded box with a domed top and a slightly narrower foot. */
function shellShape(grow = 0): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(D + grow, H + grow, W + grow, 14, 2.6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / (H / 2), up = Math.max(0, y - 0.2) / 0.8, low = Math.max(0, -y - 0.3) / 0.7;
    const k = 1 - 0.10 * up * up - 0.11 * low * low;
    // Round behind, tighter in front, where the glass sits.
    const x = p.getX(i), half = (size: number, r: number) => (x < D / 2 - r ? size : size - r + Math.sqrt(Math.max(0, r * r - (x - D / 2 + r) ** 2)));
    const kz = half(W / 2, 2.0) / half(W / 2, 2.6), ky = half(H / 2, 1.9) / half(H / 2, 2.6);
    p.setXYZ(i, x * (x > 0 ? 1 - 0.05 * up * up : k), p.getY(i) * ky + 0.4 * up * (1 - (x / D) ** 2 * 2.6 - (p.getZ(i) / W) ** 2 * 2.6), p.getZ(i) * k * kz);
  }
  g.computeVertexNormals();
  return g;
}

/** A flat ring with rounded corners that faces forward: across, up, corner, how wide the rim is, how thick. */
function frame(w: number, h: number, r: number, rim: number, thick: number, soft = true, hole?: [number, number, number, number]): THREE.BufferGeometry {
  const round = <T extends THREE.Path>(s: T, x: number, y: number, c: number): T => {
    s.moveTo(-x + c, -y);
    s.lineTo(x - c, -y); s.quadraticCurveTo(x, -y, x, -y + c);
    s.lineTo(x, y - c); s.quadraticCurveTo(x, y, x - c, y);
    s.lineTo(-x + c, y); s.quadraticCurveTo(-x, y, -x, y - c);
    s.lineTo(-x, -y + c); s.quadraticCurveTo(-x, -y, -x + c, -y);
    return s;
  };
  const s = round(new THREE.Shape(), w / 2, h / 2, r);
  if (hole) s.holes.push(new THREE.Path(round(new THREE.Path(), hole[0] / 2, hole[1] / 2, hole[2]).getPoints(12).map((q) => q.setY(q.y + hole[3]))));
  else if (rim) s.holes.push(round(new THREE.Path(), w / 2 - rim, h / 2 - rim, Math.max(0.2, r - rim * 0.6)));
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: soft, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 4, curveSegments: 12 }).translate(0, 0, -thick / 2).rotateY(Math.PI / 2);
}

export class PocketBody {
  readonly root = new THREE.Group();
  f: Fighter;
  private yaw = new THREE.Group();
  private body: THREE.Group;
  private eyes: THREE.Group[] = [];
  private mast: THREE.Group;
  private arms: { shell: THREE.Group; hand: THREE.Group; tube: THREE.Group }[] = [];
  private legs: { boot: THREE.Group; ball: THREE.Group }[] = [];
  private flames = new THREE.Group();
  private mats: Mat[] = [];
  private glass: THREE.MeshPhysicalMaterial;
  private lamp: Mat;
  private poses: Poses;
  private placed = false;
  private turn = 0;
  private busy = 0;
  private burn = 0;
  private bend = 0;
  private bendV = 0;
  private lid = 1;
  private last = { x: 0, y: 0 };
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
    const paint = (a: string, b: string, y0: number, y1: number) => { const m = gloss(a, b, y0, y1); this.mats.push(m); return m; };
    const shell = paint(p.main, p.light, 1, 6.5);
    const boot = paint(p.accent, p.accent, 0, 1);
    const dark = make([p.dark, p.dark, '#232124'], -3, 8, 0.5, 0.1, 0);
    const white = paint('#dedbd3', '#efece6', -3, 5);
    const steel = make(['#a9aaa8', '#b8b9b7', '#c6c7c4'], -2, 3, 0.36, 0.55, 0.1);
    const seam = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.main).multiplyScalar(0.34), roughness: 0.8 });
    const bead = new THREE.MeshPhysicalMaterial({ color: 0x030304, roughness: 0.06, clearcoat: 1 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xcfc6ba });
    const ring = new THREE.MeshStandardMaterial({ color: 0x4a4346, roughness: 0.35 });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x1d1518, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, emissive: 0xffe2b0, emissiveIntensity: 0 });
    // The glass mirrors a bright room: a soft light from above, a warm floor below, a thin line along its top edge.
    this.glass.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vAt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      sh.fragmentShader = 'varying vec3 vAt;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        { float h = vAt.y / 3.25, w = vAt.z / 4.03;
          vec3 room = vec3(0.085, 0.060, 0.062) * smoothstep(-0.35, 1.0, h) + vec3(0.030, 0.021, 0.017) * smoothstep(-0.05, -0.55, h);
          float bar = smoothstep(0.70, 0.76, h) * (1.0 - smoothstep(0.80, 0.90, h)) * smoothstep(0.95, 0.55, abs(w));
          outgoingLight += room + vec3(0.30, 0.25, 0.21) * bar; }
        #include <opaque_fragment>`);
    };
    this.lamp = new THREE.MeshStandardMaterial({ color: 0x300604, emissive: 0xff3a1e, emissiveIntensity: 2.4, roughness: 0.4 });
    this.root.add(this.yaw);
    this.yaw.scale.setScalar(SIZE);

    // ---------------------------------------------------------------- the shell. y = 0 is its underside, x its front.
    const y = (v: number) => v - H / 2;
    const fx = D / 2;
    const b = new Kit()
      .add(shell, shellShape())
      // A thin rim round the glass, and a dark gap inside it.
      .add(shell, frame(8.75, 7.15, 1.7, 0.4, 0.55), fx - 0.3, y(7.35), 0)
      .add(dark, frame(8.2, 6.6, 1.5, 0.3, 0.4, false), fx - 0.05, y(7.35), 0)
      // The front plate below the face, drawn by its seam.
      .add(seam, frame(7.3, 2.9, 0.9, 0.045, 0.06, false), fx - 0.0, y(2.0), 0)
      .add(steel, box(0.16, 0.95, 2.3, 0.05), fx + 0.0, y(2.75), -1.35).add(white, box(0.18, 0.62, 1.05, 0.04), fx + 0.02, y(2.66), -0.85)
      .add(this.lamp, box(0.2, 0.36, 0.52, 0.04), fx + 0.03, y(3.02), -2.16)
      .add(seam, box(0.12, 0.78, 1.5, 0.05), fx + 0.0, y(1.6), -1.0).add(dark, box(0.14, 0.5, 1.2, 0.05), fx + 0.02, y(1.6), -1.0)
      .add(seam, box(0.08, 0.06, 0.5, 0.02), fx + 0.0, y(3.15), 2.8, 0.5);
    for (const s of [1, -1]) {
      const z = s * (W / 2);
      // The ear: a wide cone with a black speaker in it.
      b.add(shell, turned([[2.0, -0.6], [1.9, 0.05], [1.4, 0.74], [1.15, 0.8], [0, 0.8]], 44), -1.35, y(8.0), z - s * 0.1, s * HUB)
        .add(dark, turned([[1.14, 0.5], [1.14, 0.86], [1.0, 1.0], [0.78, 0.9], [0.7, 1.02], [0, 1.02]], 40), -1.35, y(8.0), z - s * 0.1, s * HUB)
        .add(steel, new THREE.TorusGeometry(0.42, 0.035, 8, 32), -1.35, y(8.0), z + s * 0.93);
      // Seams of the side panels, small signs, a screw.
      b.add(seam, box(0.06, 5.2, 0.06, 0.02), 1.9, y(8.0), z).add(seam, box(0.06, 3.4, 0.06, 0.02), 2.6, y(2.4), z - s * 0.12).add(seam, box(2.1, 0.06, 0.06, 0.02), 0.9, y(5.35), z)
        .add(seam, box(0.06, 1.3, 0.06, 0.02), -0.1, y(4.7), z).add(seam, box(0.06, 1.3, 0.06, 0.02), 1.9, y(4.7), z)
        .add(dark, box(0.55, 0.5, 0.1, 0.03), 0.95, y(3.6), z - s * 0.02).add(dark, box(0.45, 0.5, 0.1, 0.03), 1.55, y(3.6), z - s * 0.02).add(dark, box(1.05, 0.5, 0.1, 0.03), 1.25, y(2.95), z - s * 0.03)
        .add(steel, box(0.9, 0.06, 0.12, 0.02), 1.25, y(3.05), z - s * 0.02).add(steel, box(0.9, 0.06, 0.12, 0.02), 1.25, y(2.85), z - s * 0.02)
        .add(dark, new THREE.SphereGeometry(0.13, 12, 8), 1.55, y(10.7), z - s * 0.32).add(steel, new THREE.SphereGeometry(0.09, 10, 8), 2.3, y(1.3), z - s * 0.25)
        .add(dark, box(1.5, 1.7, 0.5, 0.2), -0.75, y(4.7), z - s * 0.08);
    }
    // Hips: black joints where the boots hang.
    b.add(dark, box(4.4, 0.9, 5.4, 0.4), -0.1, y(0.15), 0);

    // ---------------------------------------------------------------- the backpack
    b.add(white, new RoundedBoxGeometry(1.9, 4.6, 5.0, 6, 0.85), -5.0, y(7.4), 0)
      .add(boot, new RoundedBoxGeometry(2.0, 0.75, 5.08, 4, 0.2), -4.98, y(5.15), 0)
      .add(dark, new RoundedBoxGeometry(1.95, 3.0, 5.0, 6, 0.85), -4.8, y(3.6), 0)
      .add(dark, box(1.2, 1.1, 1.0, 0.2), MAST.x + 0.1, y(6.9), 2.6);
    for (const s of [1, -1]) {
      for (let i = 0; i < 4; i++) b.add(dark, box(0.55, 0.24, 0.12, 0.04), -5.05, y(8.1 - i * 0.44), s * 2.5);
      for (let i = 0; i < 4; i++) b.add(steel, box(1.5, 0.07, 0.1, 0.02), -4.85, y(4.5 - i * 0.36), s * 2.46);
      b.add(steel, turned([[0.62, -0.45], [0.78, -0.42], [0.55, 0.2], [0.4, 0.4]], 28), -4.8, y(1.95), s * 1.35);
    }
    this.body = b.build();
    this.body.rotation.order = 'YZX';

    // ---------------------------------------------------------------- the face: bulged glass, two bead eyes
    const lens = new RoundedBoxGeometry(1.0, 6.5, 8.05, 12, 0.49);
    const lp = lens.attributes.position;
    for (let i = 0; i < lp.count; i++) if (lp.getX(i) > 0) lp.setX(i, lp.getX(i) + 0.5 * (1 - (lp.getY(i) / 3.25) ** 2) * (1 - (lp.getZ(i) / 4.03) ** 2));
    lens.computeVertexNormals();
    const pane = new THREE.Mesh(lens, this.glass);
    pane.position.set(fx - 0.38, y(7.35), 0);
    this.body.add(pane);
    for (const s of [1, -1]) {
      const e = new THREE.Group();
      e.add(new THREE.Mesh(new THREE.SphereGeometry(0.4, 28, 20), bead));
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 36).rotateY(HUB), ring);
      const hi = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), glint);
      hi.position.set(0.32, 0.2, 0.1);
      const lo = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), glint);
      lo.position.set(0.36, -0.15, -0.13);
      e.add(r, hi, lo);
      e.position.set(fx + 0.24, y(7.0), s * 1.9);
      this.eyes.push(e);
      this.body.add(e);
    }

    // ---------------------------------------------------------------- the antenna, one unit tall and pulled out to fit
    this.mast = new Kit().add(dark, rod(0.13, 1, 0.07, 10), 0, 0.5, 0).build();
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10).scale(1, 0.12, 1), dark);
    knob.position.y = 1;
    this.mast.add(knob);
    this.mast.position.set(MAST.x, y(MAST.y), 2.6);
    this.body.add(this.mast);

    // ---------------------------------------------------------------- arms
    for (let i = 0; i < 2; i++) {
      // Built hanging: the shoulder at 0, the wrist at -ARM.
      const arm = new Kit()
        .add(shell, turned([[0, -ARM], [0.75, -ARM + 0.04], [1.55, -ARM + 0.42], [1.85, -ARM + 1.0], [1.93, -ARM + 1.75], [1.8, -ARM + 2.7], [1.36, -ARM + 3.8], [0.9, -ARM + 4.5], [0.42, 0.0], [0, 0.12]], 44))
        .add(seam, new THREE.TorusGeometry(1.915, 0.045, 8, 48), 0, -ARM + 1.55, 0, HUB)
        .add(steel, box(0.5, 0.42, 0.1, 0.04), 0.35, -1.9, 1.42, -0.25).add(steel, box(0.5, 0.42, 0.1, 0.04), 0.35, -1.9, -1.42, 0.25)
        .build();
      const hand = new Kit().add(dark, new THREE.SphereGeometry(0.72, 20, 14), 0, 0, 0).add(steel, new THREE.TorusGeometry(0.62, 0.1, 8, 28), 0, 0.42, 0, HUB);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + 0.5;
        hand.add(dark, new THREE.CapsuleGeometry(0.25, 0.75, 4, 10), Math.cos(a) * 0.52, -0.62, Math.sin(a) * 0.52, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      }
      // The short hose that hangs from the wrist and curls to the front.
      const loop = new THREE.TorusGeometry(0.95, 0.3, 10, 26, 2.2).rotateZ(3.5);
      hand.add(dark, loop, 0.55, 0.15, 0);
      for (let k = 0; k < 9; k++) { const q = 3.5 + k * 0.26; hand.add(dark, new THREE.TorusGeometry(0.31, 0.07, 6, 16).rotateX(HUB).rotateZ(q), 0.55 + Math.cos(q) * 0.95, 0.15 + Math.sin(q) * 0.95, 0); }
      const tube = new Kit().add(dark, rod(0.4, 1, 0.4, 16), 0, -0.5, 0);
      for (let k = 0; k < 26; k++) tube.add(dark, new THREE.TorusGeometry(0.44, 0.09, 6, 18).scale(1, 1, 0.22), 0, -0.02 - k * 0.0385, 0, HUB);
      const a = { shell: arm, hand: hand.build(), tube: tube.build() };
      this.arms.push(a);
      this.yaw.add(a.shell, a.hand, a.tube);
    }

    // ---------------------------------------------------------------- boots. The sole's underside is y = 0.
    for (let i = 0; i < 2; i++) {
      const g = new Kit()
        .add(dark, turned([[0, 0], [1.42, 0], [1.5, 0.12], [1.5, 0.5], [0, 0.5]], 40), 0.05, 0, 0)
        .add(boot, turned([[1.42, 0.38], [1.6, 0.5], [1.63, 0.9], [1.52, 1.75], [1.56, 2.1], [1.5, 2.34], [1.2, 2.36], [1.15, 1.9]], 44))
        .add(seam, new THREE.TorusGeometry(1.545, 0.045, 8, 44), 0, 1.98, 0, HUB)
        .add(dark, rod(1.3, 0.3, 1.2, 32), 0, 2.12, 0).add(boot, box(0.5, 0.55, 1.5, 0.16), 1.38, 0.72, 0)
        .add(dark, box(0.14, 0.34, 0.8, 0.05), 1.5, 1.35, 0).add(steel, box(0.16, 0.1, 0.62, 0.03), 1.52, 1.42, 0)
        .build();
      const ball = new Kit().add(dark, new THREE.SphereGeometry(1.24, 24, 16)).build();
      this.legs.push({ boot: g, ball });
      this.yaw.add(g, ball);
    }

    // ---------------------------------------------------------------- the jets
    const cone = new THREE.CylinderGeometry(0.62, 0.06, 1, 24, 6, true).translate(0, -0.5, 0);
    const fire = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 } },
      vertexShader: 'varying float k; varying vec3 n, e; void main(){ k = -position.y; vec4 q = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = -q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform float uT; varying float k; varying vec3 n, e; void main(){ float c = abs(dot(normalize(n), normalize(e)));
        float f = 0.8 + 0.2 * sin(uT * 2.1 + k * 15.0); gl_FragColor = vec4(mix(vec3(1.9, 1.9, 1.7), vec3(0.35, 0.9, 1.9), smoothstep(0.0, 0.7, k)), pow(c, 1.3) * pow(1.0 - k, 0.9) * f); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending,
    });
    for (const s of [1, -1]) {
      const m = new THREE.Mesh(cone, fire);
      m.position.set(-4.8, y(1.6), s * 1.35);
      m.renderOrder = 5;
      this.flames.add(m);
    }
    this.flames.userData.mat = fire;
    this.body.add(this.flames);
    this.yaw.add(this.body);
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== pane) o.castShadow = (o as THREE.Mesh).material !== fire; });
    this.poses = new Poses([this.root, this.yaw, this.body, this.mast, this.flames, ...this.flames.children, ...this.eyes, ...this.arms.flatMap((a) => [a.shell, a.hand, a.tube]), ...this.legs.flatMap((l) => [l.boot, l.ball])]);
  }

  /** Give back the graphics memory of this body. Every shape in it was built for it alone. */
  dispose(): void {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.body.localToWorld(out.set(D / 2, 1.2, 0));
  }

  update(joints: Joints, tint: THREE.Color | null, t: number): void {
    const j = Object.fromEntries(Object.entries(joints).map(([k, v]) => [k, typeof v === 'object' ? { x: (v as Pt).x / SIZE, y: (v as Pt).y / SIZE } : v])) as unknown as Joints;
    const f = this.f, st = f.state, mv = st === 'attack' ? f.moveId : '';
    this.root.position.set(f.x, f.y, 0);
    const want = f.facing > 0 ? 0 : Math.PI;
    if (!this.placed) { this.turn = want; this.last = { x: f.x, y: f.y }; }
    this.turn = mv ? want : mix(this.turn, want, 0.42);
    if (Math.abs(this.turn - want) < 0.01) this.turn = want;
    this.yaw.rotation.set(0, this.turn, 0); // all three: the pictures between two steps may have written the same turn another way
    const near = Math.cos(this.turn), toward = -TURN * near, spin = turns(f);

    // ---------------------------------------------------------------- the shell stands on the hips and leans with the back
    // Struck, the whole shell rocks back farther than a back would.
    const lean = -Math.atan2(j.neck.x - j.hip.x, j.neck.y - j.hip.y) * (/^(hitstun|tumble)$/.test(st) ? 1.5 : 1);
    const walk = /^(walk|run|dash)$/.test(st) ? (j.footN.x - j.footF.x) * 0.035 : 0;
    const sy = THREE.MathUtils.clamp(f.display.sy, 0.7, 1.25);
    const up = new V(0, (H / 2) * sy, 0).applyAxisAngle(new V(0, 0, 1), lean * 0.8);
    this.body.position.set(j.hip.x + up.x, j.hip.y - 0.1 + up.y, 0);
    this.body.rotation.set(walk * near, toward + spin, 0);
    // The lean is in the plane of the fight, whichever way he is turned.
    this.body.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), lean * 0.8));
    this.body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
    this.body.updateMatrix();

    // ---------------------------------------------------------------- arms: at ease they hang, in a move the hand goes where the game says
    const work = mv ? 1 : /^(grabHold|ledgeHang|ledgeClimb|shield|shieldStun|victory|taunt|entrance)$/.test(st) ? 0.9 : /^(hitstun|tumble|air|jump|fall|helpless)/.test(st) ? 0.6 : 0.12;
    this.busy = this.placed ? mix(this.busy, work, mv ? 0.75 : 0.3) : work;
    const out = hose(f);
    ([[0, j.handN, 1], [1, j.handF, -1]] as [number, Pt, number][]).forEach(([i, h, s]) => {
      const a = this.arms[i];
      const sh = new V(-0.7, 5.1 - H / 2, s * (W / 2 + 0.6)).applyMatrix4(this.body.matrix);
      const rest = new V(0.45, 0.35 - H / 2, s * (W / 2 + 2.2)).applyMatrix4(this.body.matrix);
      const to = new V(h.x, h.y, s * 4.4 + (spin ? Math.sin(spin) * -3 * s : 0));
      if (spin) to.set(Math.sin(spin + (s > 0 ? 0 : Math.PI)) * 7.6 + j.hip.x, sh.y - 0.4, Math.cos(spin + (s > 0 ? 0 : Math.PI)) * 7.6);
      const hand = rest.lerp(to, this.busy);
      if (i === 0 && out) hand.set(out.x / SIZE, out.y / SIZE, s * 3.6);
      const dir = new V().subVectors(hand, sh), len = dir.length() || 0.001;
      dir.divideScalar(len);
      const face = new THREE.Quaternion().setFromUnitVectors(new V(0, -1, 0), dir);
      // The shell of the arm keeps its length. What is missing to the hand is hose.
      const far = len - ARM - 0.35, slide = far < 0 ? far * 0.55 : far * 0.72;
      a.shell.position.copy(sh).addScaledVector(dir, slide);
      a.shell.quaternion.copy(face);
      a.tube.position.copy(sh);
      a.tube.quaternion.copy(face);
      a.tube.scale.set(1, len, 1);
      a.hand.position.copy(hand);
      a.hand.quaternion.copy(face);
      a.hand.scale.setScalar(mv && i === 0 && out ? 1.5 : mv ? 1.15 : 0.68);
    });

    // ---------------------------------------------------------------- boots
    ([[0, j.hipN, j.footN, 1], [1, j.hipF, j.footF, -1]] as [number, Pt, Pt, number][]).forEach(([i, hip, foot, s]) => {
      const l = this.legs[i], side = s * 2.7, c = Math.cos(toward), n = Math.sin(toward);
      const flat = f.grounded && foot.y < 0.7;
      const z = side * c, kicks = !!mv && !!f.move?.hit.some((h) => h.bone === (i ? 'footF' : 'footN')), dx = side * n * (kicks ? 0 : 0.85);
      const a = flat ? 0 : -Math.atan2(hip.x - foot.x, hip.y - foot.y) * 0.85;
      l.boot.position.set(foot.x + dx, Math.max(f.grounded ? 0 : -99, foot.y - (flat ? foot.y : 0.35)), z);
      l.boot.rotation.set(0, toward * 0.8, 0);
      l.boot.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), a));
      l.ball.position.set(mix(hip.x, foot.x, 0.55) + dx * 0.8, mix(hip.y, foot.y + 2, 0.4), z);
    });

    // ---------------------------------------------------------------- the antenna: a springy rod, or a whip
    const w = whip(f);
    const ax = f.x - this.last.x, ay = f.y - this.last.y;
    this.last = { x: f.x, y: f.y };
    if (this.placed) {
      this.bendV = (this.bendV + THREE.MathUtils.clamp(ax * f.facing, -4, 4) * 0.045 - this.bend * 0.16 + THREE.MathUtils.clamp(ay, -4, 4) * 0.012) * 0.86;
      this.bend = THREE.MathUtils.clamp(this.bend + this.bendV, -0.7, 0.7);
    }
    const ang = w ? (w.ang * Math.PI) / 180 - HUB - lean * 0.8 : 0.07 + this.bend;
    // The rod turns in the plane of the fight, so the shell's own turn is taken out again.
    const plane = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), w ? -toward : 0);
    this.mast.quaternion.copy(plane).multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), ang));
    const grown = st === 'entrance' ? THREE.MathUtils.clamp((f.entered - 0.45) * 5, 0.12, 1) : 1;
    this.mast.scale.set(w ? 1.8 : 1, (w ? w.len : 8.6) * grown, w ? 1.8 : 1);

    // ---------------------------------------------------------------- eyes, glass, lamp, jets
    const face = f.display.face, look = f.entering && f.entered < 0.5;
    const lid = look || face === 'closed' ? 0.08 : face === 'hurt' ? 0.22 : face === 'dizzy' ? 0.5 + 0.4 * Math.sin(t * 0.4) : face === 'shout' ? 1.22 : st === 'victory' ? 0.32 : t % 210 < 5 ? 0.08 : mv ? 0.72 : 1;
    this.lid = mix(this.lid, lid, 0.6);
    for (const e of this.eyes) e.scale.set(1, this.lid, 1 + (1 - Math.min(1, this.lid)) * 0.18);
    this.glass.emissiveIntensity = bright(f) * 3.2;
    this.lamp.emissiveIntensity = f.percent > 100 && t % 24 < 12 ? 0.3 : 2.4;
    const burn = jet(f);
    this.burn = mix(this.burn, burn ? burn * (0.9 + 0.1 * Math.sin(t * 2.3)) : 0, burn ? 0.7 : 0.4);
    this.flames.visible = this.burn > 0.15;
    for (const m of this.flames.children) {
      m.scale.set(1.25, Math.max(0.01, this.burn), 1.25);
      m.rotation.z = mv === 'bair' ? -HUB + 0.1 : 0;
    }
    this.flames.userData.mat.uniforms.uT.value = t;

    if (tint) this.tint.copy(tint);
    else if (this.pulse) this.tint.set('#dfe9ff');
    this.shine = mix(this.shine, tint ? 0.16 : this.pulse * 0.08, tint ? 0.6 : 0.25);
    for (const m of this.mats) {
      m.emissive.copy(this.tint);
      m.emissiveIntensity = this.shine;
    }
    this.placed = true;
  }

  // ---------------------------------------------------------------- pictures between two steps
  keep(): void { this.poses.keep(); }
  forget(): void { this.poses.forget(); }
  show(k: number): void { this.poses.show(k); }
}
