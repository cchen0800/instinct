// OPAL's body, in both looks of the game: a small figure in one smooth piece, like a glazed clay toy. A round
// hood with a smile-shaped opening, a peach face set back in its shade, a bell gown, two long bell sleeves
// and stub feet. The gown and the sleeves are soft: they bend and swing behind the movement.
import * as THREE from 'three';
import type { Fighter } from '../sim/fighter.ts';
import type { Joints } from '../sim/rig.ts';
import { DEG, Figure, type Soft, type Whirl, bendAlong, soft } from './figure.ts';

const mix = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const step = THREE.MathUtils.smoothstep;
/** Radius of the hood, and the length from hip to neck, as in the fighter's skeleton. */
const R = 3.1;
const TORSO = 5;

type V3 = THREE.Vector3;
type Profile = readonly [radius: number, height: number, shade: number][];

/** A turned shape through smooth points [radius, height, shade], from the bottom up. Shade darkens the color where light cannot reach. */
function turned(pts: Profile, around: number, along: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([r, y, s]) => new THREE.Vector3(r, y, s)), false, 'centripetal');
  const at = curve.getPoints(along);
  const g = new THREE.LatheGeometry(at.map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), around);
  const n = g.attributes.position.count, rows = at.length;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.fill(clamp(at[i % rows].z, 0, 1), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Points along the edge of the hood's opening, seen from the front: [across, up]. Flat above, round below. */
function opening(n: number): [number, number][] {
  const top = -0.37 * R, half = 0.735 * R, deep = 0.56 * R, round = 0.17;
  const c = new THREE.CatmullRomCurve3([
    [half - round, top], [half * 0.5, top], [0, top], [-half * 0.5, top], [-half + round, top],
    ...[0.12, 0.4, 0.75, 1.15, Math.PI / 2].map((a) => [-half * Math.cos(a), top - deep * Math.sin(a)]),
    ...[1.15, 0.75, 0.4, 0.12].map((a) => [half * Math.cos(a), top - deep * Math.sin(a)]),
  ].map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
  return c.getSpacedPoints(n).slice(0, n).map((p) => [p.x, p.y]);
}
/** A spot on the hood from its place across and up, seen from the front. */
const onHood = (z: number, y: number, r = R): V3 => new THREE.Vector3(Math.sqrt(Math.max(0, r * r - z * z - y * y)), y, z);

/** The hood: a ball with the opening cut out along its exact edge. */
function hood(edge: [number, number][]): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(R, 132, 88);
  const p = g.attributes.position, idx = g.index as THREE.BufferAttribute;
  const inside = (z: number, y: number) => {
    let odd = false;
    for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
      const [zi, yi] = edge[i], [zj, yj] = edge[j];
      if (yi > y !== yj > y && z < ((zj - zi) * (y - yi)) / (yj - yi) + zi) odd = !odd;
    }
    return odd;
  };
  const cut = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) cut[i] = p.getX(i) > 0 && inside(p.getZ(i), p.getY(i)) ? 1 : 0;
  const keep: number[] = [], snap = new Set<number>();
  for (let i = 0; i < idx.count; i += 3) {
    const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    const n = t.reduce((s, v) => s + cut[v], 0);
    if (n === 3) continue;
    if (n) for (const v of t) if (cut[v]) snap.add(v);
    keep.push(...t);
  }
  for (const v of snap) {
    const z = p.getZ(v), y = p.getY(v);
    const [ez, ey] = edge.reduce((a, b) => (Math.hypot(b[0] - z, b[1] - y) < Math.hypot(a[0] - z, a[1] - y) ? b : a));
    const q = onHood(ez, ey);
    p.setXYZ(v, q.x, q.y, q.z);
  }
  g.setIndex(keep);
  const c = new Float32Array(p.count * 3), normal = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    normal.setXYZ(i, p.getX(i) / R, p.getY(i) / R, p.getZ(i) / R);
    // Darker where the hood meets the neck.
    c.fill(mix(0.62, 1, step(p.getY(i), -R, -R * 0.72)), i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** The skin of the face: warm, with soft red cheeks, and shaded by the hood around it. */
function skin(tone: string, blush: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = tone;
  g.fillRect(0, 0, 512, 512);
  for (const x of [112, 400]) {
    const r = g.createRadialGradient(x, 362, 0, x, 362, 84);
    r.addColorStop(0, blush);
    r.addColorStop(1, `${blush}00`);
    g.fillStyle = r;
    g.fillRect(0, 0, 512, 512);
  }
  const top = g.createLinearGradient(0, 200, 0, 300);
  top.addColorStop(0, 'rgba(96,44,22,0.7)');
  top.addColorStop(0.7, 'rgba(120,60,34,0.32)');
  top.addColorStop(1, 'rgba(120,60,34,0)');
  g.fillStyle = top;
  g.fillRect(0, 0, 512, 512);
  const low = g.createLinearGradient(0, 390, 0, 480);
  low.addColorStop(0, 'rgba(120,50,30,0)');
  low.addColorStop(1, 'rgba(110,50,30,0.5)');
  g.fillStyle = low;
  g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** The face is a smaller ball inside the hood. It must not reach through the hood's underside. */
const FACE = { r: 2.05, x: 0.34, y: -0.98 };

const WHIRLS: Record<string, Whirl> = { nair: [4, 24, 2], dsmash: [8, 25, 2], dspecialHit: [2, 16, 1] };

export class OpalBody extends Figure {
  private head = new THREE.Group();
  private body = new THREE.Group();
  private eyes: THREE.Group[] = [];
  private feet: THREE.Mesh[] = [];
  private gown: Soft;
  private sleeves: Soft[] = [];
  private texture: THREE.Texture;
  /** 0 to 1: gown, sleeves and feet drawn into the hood, which rolls along as a ball. */
  private ball = 0;
  private wide = 1;

  constructor(f: Fighter) {
    super(f, { rest: 1.12, strike: 0.38, run: 0.86 });
    const p = f.palette;
    const glaze = (color: string, side: THREE.Side = THREE.FrontSide) => {
      const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.52, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.42, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(p.light), vertexColors: true, side });
      // Shadows are cast from the far side, or the smooth cloth shades itself in fine stripes.
      m.shadowSide = THREE.BackSide;
      this.mats.push(m);
      return m;
    };
    const cream = glaze(p.main);
    const cloth = glaze(p.main, THREE.DoubleSide);
    const dark = new THREE.MeshStandardMaterial({ color: p.dark, roughness: 1, side: THREE.BackSide });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = cast;
      x.receiveShadow = true;
      return x;
    };

    // ---------------------------------------------------------------- the hood and the face in its shade
    const edge = opening(220);
    this.head.rotation.order = 'ZYX';
    this.head.add(mesh(hood(edge), cream));
    this.head.add(mesh(new THREE.SphereGeometry(R - 0.12, 48, 32), dark, false));
    // The lip of the opening, thick and round.
    const lip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge.filter((_, i) => i % 2 === 0).map(([z, y]) => onHood(z, y, R - 0.075)), true), 220, 0.135, 12, true);
    lip.setAttribute('color', new THREE.BufferAttribute(new Float32Array(lip.attributes.position.count * 3).fill(0.96), 3));
    this.head.add(mesh(lip, cream, false));
    this.texture = skin(p.skin, p.accent);
    const face = new THREE.SphereGeometry(FACE.r, 56, 40);
    const fp = face.attributes.position, uv = face.attributes.uv;
    for (let i = 0; i < fp.count; i++) uv.setXY(i, 0.5 + fp.getZ(i) / (FACE.r * 2), 0.5 + fp.getY(i) / (FACE.r * 2));
    const faceMat = new THREE.MeshPhysicalMaterial({ map: this.texture, roughness: 0.55, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(p.accent) });
    this.mats.push(faceMat);
    const cheek = mesh(face, faceMat, false);
    // The hood's hard shadow would hide the face. The shade is painted on instead.
    cheek.receiveShadow = false;
    cheek.position.set(FACE.x, FACE.y, 0);
    this.head.add(cheek);
    const ink = new THREE.MeshPhysicalMaterial({ color: p.eye, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
    for (const s of [1, -1]) {
      const eye = new THREE.Group();
      const z = s * 0.385 * R, y = -0.575 * R - FACE.y;
      eye.position.set(FACE.x + Math.sqrt(FACE.r ** 2 - z * z - y * y) - 0.02, y + FACE.y, z);
      eye.rotation.set(0, -Math.asin(z / FACE.r), Math.asin(y / FACE.r));
      const ball = mesh(new THREE.SphereGeometry(1, 28, 20), ink, false);
      ball.scale.set(0.13, 0.53, 0.3);
      eye.add(ball);
      this.eyes.push(eye);
      this.head.add(eye);
    }

    // ---------------------------------------------------------------- the gown, from the hem to the collar
    const gown = turned([
      [1.5, -0.9, 0.2], [1.98, -1.3, 0.45], [2.1, -1.36, 0.7], [2.16, -1.28, 0.86], [2.17, -1.02, 0.86], [2.18, -0.94, 0.62], [2.27, -0.88, 0.85], [2.31, -0.72, 0.97], [2.27, -0.3, 1],
      [2.12, 0.7, 1], [1.92, 1.8, 1], [1.7, 2.9, 1], [1.5, 3.8, 0.97], [1.33, 4.4, 0.92], [1.24, 4.8, 0.84], [1.27, 5.08, 0.74], [1.46, 5.36, 0.64], [1.72, 5.6, 0.55],
    ], 56, 78);
    this.gown = soft(mesh(gown, cloth));
    this.body.rotation.order = 'ZYX';
    this.body.add(this.gown.mesh);

    // ---------------------------------------------------------------- sleeves: height runs from 0 at the shoulder to 1 at the cuff
    for (let i = 0; i < 2; i++) {
      const g = turned([
        [0, -0.07, 0.8], [0.34, -0.055, 0.85], [0.58, 0, 0.9], [0.7, 0.12, 0.96], [0.84, 0.35, 1], [1.0, 0.6, 1], [1.16, 0.82, 1], [1.19, 0.9, 1], [1.12, 0.965, 0.95], [1.0, 0.99, 0.7],
        [0.99, 1.01, 0.8], [1.0, 1.08, 0.9], [0.95, 1.1, 0.8], [0.84, 1.08, 0.4], [0.72, 0.98, 0.15], [0, 0.95, 0.08],
      ], 36, 64);
      const s = soft(mesh(g, cloth));
      s.mesh.frustumCulled = false;
      this.sleeves.push(s);
      this.figure.add(s.mesh);
    }

    // ---------------------------------------------------------------- stub feet
    const foot = turned([[0, 0.02, 0.3], [0.5, 0.02, 0.4], [0.68, 0.1, 0.62], [0.74, 0.32, 0.9], [0.74, 0.9, 0.95], [0.72, 1.7, 0.6], [0, 1.8, 0.4]], 32, 30);
    for (let i = 0; i < 2; i++) {
      const x = mesh(i ? foot.clone() : foot, cream);
      x.scale.x = 1.12;
      this.feet.push(x);
      this.figure.add(x);
    }
    this.figure.add(this.body, this.head);
    this.parts = [this.root, this.yaw, this.tip, this.figure, this.body, this.head, ...this.eyes, ...this.feet, this.swing, ...this.bends.flat()];
  }

  override dispose(): void {
    super.dispose();
    this.texture.dispose();
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.head.getWorldPosition(out);
  }

  update(_: Joints, tint: THREE.Color | null, t: number): void {
    const f = this.f, rig = f.char.rig, mo = this.mo;
    const { pose, j, mv } = this.begin(t);
    const { steps, first } = this;
    const whirl = WHIRLS[mv] ?? null;
    const k = this.face(pose, mv, whirl);
    const { side, eased } = this;
    const { vx, vy, go, run, wave, lift, bob } = this.travel(30, 46);
    const go1 = (x: number, y: number) => mix(x, y, go);

    // ---- body and head
    const hs = (rig.thigh + rig.shin) * 0.92;
    const hipX = mo.to('hipX', go1(j.hip.x, 0.35 * run));
    const hipY = mo.to('hipY', go1(j.hip.y, hs + mix(0.05, 0.1, run) * bob));
    const lean = mo.to('lean', go1(pose.t, mix(4, 24, run)), mv ? 1.7 : 0.9);
    const tilt = mo.to('tilt', go1(pose.t + pose.h, mix(0, 11, run) + 1.2 * wave * (1 - run)), mv ? 1.7 : 0.75);
    const ux = Math.sin(lean * DEG), uy = Math.cos(lean * DEG);
    const neckX = hipX + ux * TORSO, neckY = hipY + uy * TORSO, up = rig.neck + rig.headR;
    this.body.position.set(hipX, hipY, 0);
    this.body.rotation.set(0, 0, -lean * DEG);
    this.body.scale.set(1, 1, 1);
    this.head.position.set(neckX + Math.sin(tilt * DEG) * up, neckY + Math.cos(tilt * DEG) * up, 0);
    // The face stays further round to the viewer than the body, so its eyes can be read.
    this.head.rotation.set(0, (this.out - 0.8 - eased * 0.5) * side, -tilt * DEG);

    // ---- the whole body tips over around its middle
    let px = hipX, py = hipY + TORSO * 0.35;
    const curl = mv === 'sspecial' && f.mf >= 8 && f.mf <= 31 ? 1 : 0;
    for (let i = 0; i < steps; i++) this.ball = mix(this.ball, curl, curl ? 0.55 : 0.3);
    if (first) this.ball = curl;
    if (this.ball < 0.01) this.ball = 0;
    // A roll along the ground turns too fast to be followed. It is taken as it is.
    const rot = this.flip(pose, mv, mv === 'sspecial' ? 9 : 0);
    if (this.ball) {
      const mid = new THREE.Vector3(px, py, 0);
      this.head.position.lerp(mid, this.ball);
      this.body.position.lerp(mid, this.ball);
      // The gown's middle, not its hem, belongs in the middle of the hood.
      this.body.position.y -= 0.9 * this.ball;
      this.body.scale.setScalar(1 - 0.62 * this.ball);
    }
    this.tip.position.set(px, mix(py, R, this.ball), 0);
    this.tip.rotation.set(0, 0, -rot * DEG);
    this.figure.position.set(-px, -py, 0);

    // ---- the gown swings behind the movement and opens when it falls. It settles after one small swing.
    this.pull('x', clamp(-vx * 0.62, -1.3, 1.3) + 0.04 * Math.sin(t * 0.05 + f.id));
    this.pull('y', whirl && k < 1 ? 0.42 : f.grounded ? Math.abs(vx) * 0.03 : clamp(-vy * 0.17, -0.16, 0.4));
    this.pull('z', 0.05 * Math.sin(t * 0.037 + f.id * 2));

    // ---- sleeves. The cuff is carried to its place; the cloth between hangs in a soft curve, with no elbow to flip.
    const long = rig.upperArm + rig.forearm;
    for (const i of [0, 1]) {
      const z = i ? -1 : 1, name = i ? 'F' : 'N';
      const sh = i ? j.shoulderF : j.shoulderN, hand = i ? j.handF : j.handN;
      const at = i ? -0.12 * TORSO : 0.07 * TORSO;
      const sx = hipX + ux * TORSO * 0.86 + uy * at, sy = hipY + uy * TORSO * 0.86 - ux * at;
      // Walking, the sleeves swing against the feet. Running, they stream out behind.
      const swing = (i ? wave : -wave) * (1 - run);
      const gx = mix(1.1 * swing + 0.1, -0.95 * long, run), gy = mix(-0.97 * long, -0.3 * long + 0.14 * lift * z, run);
      const free = mv ? 1.7 : 0.72;
      const hx = sx + mo.to(`hx${name}`, go1(hand.x - sh.x, gx), free), hy = sy + mo.to(`hy${name}`, go1(hand.y - sh.y, gy), free);
      const [o, b, c] = this.bends[i];
      // A sleeve that reaches forward or up comes in to the middle. One that hangs stays outside the gown.
      const far = mo.to(`far${name}`, clamp(Math.hypot(hx - sx, Math.max(0, hy - sy + 1.5)) / 4.5, 0, 1));
      const sag = Math.max(0, long - Math.hypot(hx - sx, hy - sy)) * 0.75;
      o.position.set(sx, sy, z);
      c.position.set(hx + this.swing.position.x * 0.35 * (1 - far), hy, z * mix(2.6, 1.35, far));
      b.position.set((sx + hx) / 2, (sy + hy) / 2 - sag, z * mix(2.75, 1.3, far));
      if (this.ball) for (const [q, d] of [[o, 0.1], [b, 0], [c, -0.6]] as const) q.position.lerp(new THREE.Vector3(px + d, py + d, z * 0.4), this.ball);

      // ---- feet
      const ft = i ? j.footF : j.footN, w = i ? -wave : wave, l = i ? -lift : lift;
      const foot = this.feet[i];
      const fx = mo.to(`fx${name}`, go1(ft.x, mix(0.9, 1.5, run) * w)), fy = mo.to(`fy${name}`, go1(ft.y, mix(0.45, 0.85, run) * ((1 + l) / 2) ** 1.6));
      foot.position.set(fx, f.grounded ? Math.max(0, fy) : fy, z * 0.86);
      foot.rotation.set(0, 0, -Math.atan2(hipX - fx, Math.max(1, hipY - fy)) * mo.to(`toe${name}`, f.grounded ? 0.5 * go : 0.8));
      if (this.ball) foot.position.lerp(new THREE.Vector3(px, py, 0), this.ball);
    }

    // ---- the eyes are its whole face: they narrow, shut, or go wide
    const mood = f.display.face;
    const open = mood === 'closed' ? 0.1 : mood === 'hurt' ? 0.2 : mood === 'focus' ? 0.78 : mood === 'shout' ? 1.12 : mood === 'dizzy' ? 0.55 + 0.4 * Math.sin(t * 0.5) : (t + f.id * 90) % 210 < 6 ? 0.08 : 1;
    if (first) this.wide = open;
    for (let i = 0; i < steps; i++) this.wide = mix(this.wide, open, 0.5);
    for (const e of this.eyes) e.scale.set(1, this.wide, 1 + (1 - Math.min(1, this.wide)) * 0.35);

    this.flash(tint);
    this.bend();
  }

  /** Bend the gown and the sleeves to where the swing and the arms now are. */
  protected bend(): void {
    const { x: sx, y: open, z: sz } = this.swing.position;
    {
      const { mesh, at, normal } = this.gown;
      const p = mesh.geometry.attributes.position as THREE.BufferAttribute, n = mesh.geometry.attributes.normal as THREE.BufferAttribute;
      for (let i = 0, q = 0; i < p.count; i++, q += 3) {
        const y = at[q + 1];
        const s = clamp((3.6 - y) / 4.9, 0, 1), k = s * Math.sqrt(s);
        const r = 1 + open * k;
        p.setXYZ(i, at[q] * r + sx * k, y + Math.abs(sx) * k * 0.12 + Math.max(0, open) * k * 0.5, at[q + 2] * r + sz * k);
        // The cloth leans as it swings, and so does the direction it faces.
        const tilt = (sx * 1.5 * Math.sqrt(s)) / 4.9;
        n.setXYZ(i, normal[q], normal[q + 1] + normal[q] * tilt, normal[q + 2]);
      }
      p.needsUpdate = n.needsUpdate = true;
    }
    this.sleeves.forEach((s, i) => {
      const [a, b, c] = this.bends[i].map((o) => o.position);
      bendAlong(s, a, b, c, 65);
    });
  }
}
