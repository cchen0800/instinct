// Clothes with weight. The jacket and jeans are a few thousand points joined by threads. Each point is
// tied loosely to its place on the body: near the shoulders and belt it hardly moves, at the hem and
// the cuffs it swings. Threads keep their length, so when a knee or elbow bends the spare cloth has
// nowhere to go and folds. The pattern comes from tools/rooftop/build_fighter.py.
import * as THREE from 'three';
import { bytes } from './files.ts';
import url from '../assets/rooftop/cloth.bin?url';

interface Pattern {
  n: number;
  pos: Float32Array; nor: Float32Array; weight: Float32Array; joint: Uint16Array;
  /** How far each point may stray from the body, in model units. */
  free: Float32Array;
  edge: Uint16Array; edgeLen: Float32Array;
  bend: Uint16Array; bendLen: Float32Array;
  /** The same place on the other side of the body. */
  mirror: Uint16Array;
  /** The drawn surface: corner i mixes points index[from[i]..from[i+1]]. */
  corners: number; from: Uint32Array; index: Uint16Array; mix: Float32Array;
  face: Uint16Array;
  /** The corner each point of the picture-mapped mesh belongs to. */
  vertex: Uint16Array;
}
let pattern: Pattern | null = null;

export async function loadCloth(): Promise<void> {
  const b = (await bytes(url)).buffer;
  const [n, ne, nb, corners, nnz, nf, nv] = new Uint32Array(b, 0, 7);
  let at = 28;
  const f = (k: number) => { const a = new Float32Array(b, at, k); at += k * 4; return a; };
  const h = (k: number) => { const a = new Uint16Array(b, at, k); at += k * 2; return a; };
  const pos = f(n * 3), nor = f(n * 3), weight = f(n * 4), free = f(n), edgeLen = f(ne), bendLen = f(nb), mix = f(nnz);
  const from = new Uint32Array(b, at, corners + 1);
  at += (corners + 1) * 4;
  pattern = { n, corners, pos, nor, weight, free, edgeLen, bendLen, mix, from, joint: h(n * 4), mirror: h(n), edge: h(ne * 2), bend: h(nb * 2), index: h(nnz), face: h(nf * 3), vertex: h(nv) };
}

// The two inner loops stand alone so the browser can turn each into fast machine code.

/** Correct one set of threads. Near its rest length, L2 / (d2 + L2) - 0.5 gives the right correction without a square root. */
function tighten(X: Float64Array, at: Uint32Array, len: Float64Array, pull: number, push: number): void {
  const n = at.length;
  for (let q = 0, e = 0; e < n; q += 3, e += 2) {
    const a = at[e] | 0, b = at[e + 1] | 0;
    const ax = X[a], ay = X[a + 1], az = X[a + 2], bx = X[b], by = X[b + 1], bz = X[b + 2];
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const L2 = len[q];
    let c = 0.5 - L2 / (dx * dx + dy * dy + dz * dz + L2);
    c = c > 0 ? c * pull : c * push;
    if (c === 0) continue;
    const u = c * len[q + 1], w = c * len[q + 2];
    X[a] = ax + dx * u; X[a + 1] = ay + dy * u; X[a + 2] = az + dz * u;
    X[b] = bx - dx * w; X[b + 1] = by - dy * w; X[b + 2] = bz - dz * w;
  }
}

/** Keep each point within its reach of the body (O, facing N), and never inside it: a little give inward, the rest outward or along it. */
function hold(X: Float64Array, O: Float64Array, N: Float64Array, F: Float64Array, loose: Uint32Array): void {
  for (let q = 0; q < loose.length; q++) {
    const a = loose[q] | 0, m = F[q];
    const ox = O[a], oy = O[a + 1], oz = O[a + 2], nx = N[a], ny = N[a + 1], nz = N[a + 2];
    let dx = X[a] - ox, dy = X[a + 1] - oy, dz = X[a + 2] - oz;
    const inn = dx * nx + dy * ny + dz * nz, lim = m < 0.314 ? m * -0.35 : -0.11;
    if (inn < lim) { const p = lim - inn; dx += nx * p; dy += ny * p; dz += nz * p; }
    const l2 = dx * dx + dy * dy + dz * dz;
    const s = l2 > m * m ? m / Math.sqrt(l2) : 1;
    X[a] = ox + dx * s; X[a + 1] = oy + dy * s; X[a + 2] = oz + dz * s;
  }
}

export class Cloth {
  readonly mesh: THREE.Mesh;
  private p: Pattern;
  /** Where each point is, was, and where the body would have it (world places). */
  private x: Float64Array;
  private was: Float64Array;
  private body: Float64Array;
  private bodyWas: Float64Array;
  private out: Float64Array;
  /** Reach of each loose point, in the order of `loose`. */
  private free: Float64Array;
  private side = 0;
  private corner: Float32Array;
  private cornerN: Float32Array;
  /** The surface one step earlier. */
  private cornerWas: Float32Array;
  private cornerNWas: Float32Array;
  private moved = false;
  private mats: Float32Array;
  private skeleton: THREE.Skeleton;
  /** Rounds of thread tightening per step. */
  rounds = 3;
  /** Threads and stiffeners ready for use: places of both ends, squared length, and each end's share of the correction. */
  private edgeAt: Uint32Array;
  private edgeK: Float64Array;
  private bendAt: Uint32Array;
  private bendK: Float64Array;
  /** Places of the points that are free to move. */
  private loose: Uint32Array;
  private fixed: Uint32Array;

  static ready(): boolean {
    return pattern !== null;
  }

  constructor(suit: THREE.SkinnedMesh, size: number) {
    const p = (this.p = pattern as Pattern);
    this.skeleton = suit.skeleton;
    this.mats = new Float32Array(suit.skeleton.bones.length * 12);
    this.x = new Float64Array(p.n * 3);
    this.was = new Float64Array(p.n * 3);
    this.body = new Float64Array(p.n * 3);
    this.bodyWas = new Float64Array(p.n * 3);
    this.out = new Float64Array(p.n * 3);
    const F = p.free.map((v) => v * size);
    const pack = (ends: Uint16Array, len: Float32Array): [Uint32Array, Float64Array] => {
      const at: number[] = [], k: number[] = [];
      for (let q = 0; q < len.length; q++) {
        const i = ends[q * 2], j = ends[q * 2 + 1], a = F[i] >= 0.002 ? 1 : 0, b = F[j] >= 0.002 ? 1 : 0;
        if (a + b === 0) continue;
        at.push(i * 3, j * 3);
        k.push((len[q] * size) ** 2, (2 * a) / (a + b), (2 * b) / (a + b));
      }
      return [Uint32Array.from(at), Float64Array.from(k)];
    };
    [this.edgeAt, this.edgeK] = pack(p.edge, p.edgeLen);
    [this.bendAt, this.bendK] = pack(p.bend, p.bendLen);
    const all = Array.from({ length: p.n }, (_, i) => i * 3);
    this.loose = Uint32Array.from(all.filter((a) => F[a / 3] >= 0.002));
    this.free = Float64Array.from(this.loose, (a) => F[a / 3]);
    this.fixed = Uint32Array.from(all.filter((a) => F[a / 3] < 0.002));    this.corner = new Float32Array(p.corners * 3);
    this.cornerN = new Float32Array(p.corners * 3);
    this.cornerWas = new Float32Array(p.corners * 3);
    this.cornerNWas = new Float32Array(p.corners * 3);
    const g = new THREE.BufferGeometry();
    const old = suit.geometry;
    if (old.attributes.position.count !== p.vertex.length) throw new Error('cloth pattern does not fit the model');
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(p.vertex.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', old.attributes.uv);
    if (old.attributes.uv1) g.setAttribute('uv1', old.attributes.uv1);
    g.setIndex(old.index);
    this.mesh = new THREE.Mesh(g, suit.material);
    this.mesh.name = 'cloth';
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** The body's own places for every point, from its bones. */
  private skin(): void {
    const { n, pos, nor, weight, joint } = this.p;
    const M = this.mats, m = new THREE.Matrix4();
    this.skeleton.bones.forEach((b, i) => {
      const e = m.multiplyMatrices(b.matrixWorld, this.skeleton.boneInverses[i]).elements;
      const o = i * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) M[o + r * 4 + c] = e[c * 4 + r];
    });
    const B = this.body, N = this.out;
    for (let i = 0, a = 0, w = 0; i < n; i++, a += 3, w += 4) {
      const x = pos[a], y = pos[a + 1], z = pos[a + 2], u = nor[a], v = nor[a + 1], q = nor[a + 2];
      let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < 4; k++) {
        const g = weight[w + k];
        if (g === 0) continue;
        const o = joint[w + k] * 12;
        px += g * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]);
        py += g * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]);
        pz += g * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]);
        nx += g * (M[o] * u + M[o + 1] * v + M[o + 2] * q);
        ny += g * (M[o + 4] * u + M[o + 5] * v + M[o + 6] * q);
        nz += g * (M[o + 8] * u + M[o + 9] * v + M[o + 10] * q);
      }
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      B[a] = px; B[a + 1] = py; B[a + 2] = pz;
      N[a] = nx * l; N[a + 1] = ny * l; N[a + 2] = nz * l;
    }
  }

  /** steps: game steps since the last drawing, or -1 to start over from the body. root: the fighter's own frame, flipped when it faces left. */
  update(steps: number, root: THREE.Matrix4, t: number): void {
    if (steps === 0) return;
    const { n, mirror } = this.p;
    const X = this.x, W = this.was, B = this.body, O = this.bodyWas, N = this.out, F = this.free;
    O.set(B);
    this.skin();
    const side = root.determinant() < 0 ? -1 : 1;
    if (steps < 0) {
      X.set(B);
      W.set(B);
      O.set(B);
    } else if (side !== this.side) {
      // The body is mirrored halfway through a turn. The cloth keeps its place: each point takes over from its twin.
      for (const A of [X, W, O]) {
        const c = A.slice();
        for (let i = 0; i < n; i++) { const a = i * 3, b = mirror[i] * 3; A[a] = c[b]; A[a + 1] = c[b + 1]; A[a + 2] = c[b + 2]; }
      }
    }
    this.side = side;
    const { loose, fixed, edgeAt, edgeK, bendAt, bendK } = this;
    if (steps > 0) {
      // One pass however many steps have gone by: a late frame must not make the next one later still.
      const go = Math.min(3, steps), keep = 0.9 ** go;
      const gust = 0.0025 * Math.sin(t * 0.021) + 0.0015 * Math.sin(t * 0.113);
      for (let q = 0; q < fixed.length; q++) for (let a = fixed[q], z = a + 3; a < z; a++) { O[a] = X[a] = W[a] = B[a]; }
      for (let q = 0; q < loose.length; q++) for (let a = loose[q], z = a + 3, d = 0; a < z; a++, d++) {
        // O moves from the last drawing's body to this one's; its speed carries the cloth along a little.
        const move = B[a] - O[a], x = X[a];
        O[a] = B[a];
        X[a] = x + (x - W[a]) * keep + move * 0.075 + (O[a] - x) * 0.012 + (d === 0 ? gust : d === 1 ? -0.012 * go : 0);
        W[a] = x;
      }
      for (let r = 0; r < this.rounds; r++) {
        tighten(X, edgeAt, edgeK, 0.98, 0.75);
        // Denim and leather do not crease to a point: across each thread the cloth stays fairly flat.
        if (r === 0) tighten(X, bendAt, bendK, 0, 0.32);
        hold(X, O, N, F, loose);
      }
    }
    [this.corner, this.cornerWas] = [this.cornerWas, this.corner];
    [this.cornerN, this.cornerNWas] = [this.cornerNWas, this.cornerN];
    this.surface(root);
    if (steps < 0) {
      this.cornerWas.set(this.corner);
      this.cornerNWas.set(this.cornerN);
    }
    this.moved = true;
  }

  /** Call once per step, after update: if nothing moved in it, the cloth is at rest between steps too. */
  settle(): void {
    if (!this.moved) {
      this.cornerWas.set(this.corner);
      this.cornerNWas.set(this.cornerN);
    }
    this.moved = false;
  }

  /** The drawn surface, from the points. */
  private surface(root: THREE.Matrix4): void {
    const { corners, from, index, mix, face } = this.p;
    const e = new THREE.Matrix4().copy(root).invert().elements;
    const X = this.x, C = this.corner, K = this.cornerN.fill(0);
    for (let i = 0, a = 0; i < corners; i++, a += 3) {
      let x = 0, y = 0, z = 0;
      for (let q = from[i]; q < from[i + 1]; q++) { const b = index[q] * 3, w = mix[q]; x += X[b] * w; y += X[b + 1] * w; z += X[b + 2] * w; }
      C[a] = e[0] * x + e[4] * y + e[8] * z + e[12];
      C[a + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      C[a + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    for (let q = 0; q < face.length; q += 3) {
      const a = face[q] * 3, b = face[q + 1] * 3, c = face[q + 2] * 3;
      const ux = C[b] - C[a], uy = C[b + 1] - C[a + 1], uz = C[b + 2] - C[a + 2], vx = C[c] - C[a], vy = C[c + 1] - C[a + 1], vz = C[c + 2] - C[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      K[a] += nx; K[a + 1] += ny; K[a + 2] += nz; K[b] += nx; K[b + 1] += ny; K[b + 2] += nz; K[c] += nx; K[c + 1] += ny; K[c + 2] += nz;
    }
    for (let a = 0; a < K.length; a += 3) { const l = 1 / (Math.sqrt(K[a] * K[a] + K[a + 1] * K[a + 1] + K[a + 2] * K[a + 2]) || 1); K[a] *= l; K[a + 1] *= l; K[a + 2] *= l; }
  }

  /** Hand the surface to the graphics card, at a share k of the way from the step before to the last one. */
  show(k: number): void {
    const { vertex } = this.p;
    const C = this.corner, K = this.cornerN, D = this.cornerWas, J = this.cornerNWas;
    const P = this.mesh.geometry.attributes.position as THREE.BufferAttribute, Q = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    const pa = P.array as Float32Array, qa = Q.array as Float32Array;
    for (let i = 0, a = 0; i < vertex.length; i++, a += 3) { const c = vertex[i] * 3; for (let d = 0; d < 3; d++) { pa[a + d] = D[c + d] + (C[c + d] - D[c + d]) * k; qa[a + d] = J[c + d] + (K[c + d] - J[c + d]) * k; } }
    P.needsUpdate = Q.needsUpdate = true;
  }
}
