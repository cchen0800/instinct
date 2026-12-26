// The screen as a pane of real glass. A body hits it from behind: it breaks into a web of pieces that each tilt, bend the
// picture behind them and catch the light. Loose ones tumble toward you, and at the end the whole pane falls.
import * as THREE from 'three';
import type { Part } from './warmup.ts';

const RAYS = 17;
/** Steps after the hit when the pane begins to fall, and when nothing is left of it. */
export const FALL = 30, CLEAR = 63;

/** All pieces in one shape. They meet edge to edge, so the unbroken pane shows no gaps. */
function pane(): THREE.BufferGeometry {
  let s = 77;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  // Rings are close together where the blow lands and far apart at the edges.
  const rings = [0.08, 0.19, 0.33, 0.5, 0.72, 1.0, 1.38, 1.9, 2.7], pts: [number, number][][] = [];
  rings.forEach((r, i) => pts.push(Array.from({ length: RAYS }, (_, j) => {
    const a = ((j + (rnd() - 0.5) * 0.62 * Math.min(1, 0.5 + i * 0.12)) / RAYS) * Math.PI * 2, q = r * (1 + (rnd() - 0.5) * 0.3);
    return [Math.cos(a) * q, Math.sin(a) * q];
  })));
  const pos: number[] = [], mid: number[] = [], seed: number[] = [], edge: number[] = [], nor: number[] = [];
  const piece = (poly: [number, number][]): void => {
    const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length, cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
    const t = 0.0055 + 0.004 * rnd(), id = [rnd(), rnd(), rnd()];
    // The middle's distance to each side, so the shine along the edges is equally wide on every piece.
    const put = (x: number, y: number, z: number, e: number, nx: number, ny: number, nz: number): void => {
      pos.push(x - cx, y - cy, z); mid.push(cx, cy); seed.push(...id); edge.push(e); nor.push(nx, ny, nz);
    };
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l;
      const far = Math.abs((cx - p[0]) * nx + (cy - p[1]) * ny);
      for (const z of [t, -t]) {
        const g = z > 0 ? 1 : -1;
        put(cx, cy, z, far, 0, 0, g); put(p[0], p[1], z, 0, 0, 0, g); put(q[0], q[1], z, 0, 0, 0, g);
      }
      for (const [a, z] of [[p, t], [p, -t], [q, t], [q, t], [p, -t], [q, -t]] as [[number, number], number][]) put(a[0], a[1], z, -1, nx, ny, 0);
    });
  };
  for (let j = 0; j < RAYS; j++) {
    const k = (j + 1) % RAYS;
    piece([[0, 0], pts[0][j], pts[0][k]]);
    for (let i = 0; i + 1 < rings.length; i++) {
      const a = pts[i][j], b = pts[i + 1][j], c = pts[i + 1][k], d = pts[i][k], way = rnd();
      if (way < 0.36) { piece([a, b, c]); piece([a, c, d]); }
      else if (way < 0.72) { piece([a, b, d]); piece([b, c, d]); }
      else if (way < 0.86) piece([a, b, c, d]);
      else {
        // Four slivers round a point inside.
        const m: [number, number] = [(a[0] + b[0] + c[0] + d[0]) / 4 + (rnd() - 0.5) * 0.05, (a[1] + b[1] + c[1] + d[1]) / 4 + (rnd() - 0.5) * 0.05];
        piece([a, b, m]); piece([b, c, m]); piece([c, d, m]); piece([d, a, m]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aMid', new THREE.Float32BufferAttribute(mid, 2));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 3));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  return g;
}

const VERT = /* glsl */ `
attribute vec2 aMid; attribute vec3 aSeed; attribute float aEdge;
uniform float uN; uniform vec2 uAt;
varying vec3 vN, vP; varying float vEdge, vCut, vLoose, vR;
mat3 turn(vec3 k, float a) { float c = cos(a), s = sin(a), t = 1.0 - c; return mat3(t*k.x*k.x+c, t*k.x*k.y+s*k.z, t*k.x*k.z-s*k.y, t*k.x*k.y-s*k.z, t*k.y*k.y+c, t*k.y*k.z+s*k.x, t*k.x*k.z+s*k.y, t*k.y*k.z-s*k.x, t*k.z*k.z+c); }
void main() {
  float r = length(aMid); vec2 way = r > 0.001 ? aMid / r : vec2(0.0, 1.0);
  // The break runs outward from the blow.
  float n = uN - r * 3.2, hit = clamp(n / 2.0, 0.0, 1.0), near = exp(-r * 2.1);
  vCut = hit;
  // Dented away from the blow, each piece leaning its own way.
  vec3 axis = normalize(vec3(-way.y, way.x, 0.0) + (aSeed - 0.5) * 1.3);
  float ring = exp(-n * 0.16) * cos(n * 0.9);
  float lean = hit * ((aSeed.x - 0.5) * 0.5 * (near + 0.10) + near * (0.15 + 0.2 * ring));
  vec3 p = vec3(aMid, hit * near * (0.16 + 0.10 * ring));
  // Some pieces near the blow burst out at once. The rest hold, then fall, the middle first.
  float early = step(aSeed.y, 1.25 * exp(-r * 2.5)) , go = max(0.0, early > 0.5 ? n - 1.0 - aSeed.z * 5.0 : uN - ${FALL}.0 - r * 5.0 - aSeed.z * 9.0);
  vLoose = clamp(go / 3.0, 0.0, 1.0);
  float push = early > 0.5 ? 0.030 + 0.045 * aSeed.x : 0.010 + 0.014 * aSeed.x;
  p.xy += way * go * push * (0.25 + 0.45 * aSeed.y);
  p.z += go * push * 0.62;
  p.y += go * push * 0.30 * early - 0.0021 * go * go * (0.75 + 0.5 * aSeed.z);
  mat3 m = turn(axis, lean + go * (0.05 + 0.13 * aSeed.z) * (aSeed.x > 0.5 ? 1.0 : -1.0));
  vN = m * normal; vEdge = aEdge; vR = r;
  p += m * position + vec3(uAt, 0.0);
  vP = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */ `
uniform sampler2D uPic; uniform vec2 uSize; uniform float uN, uAspect; uniform vec3 uColor;
varying vec3 vN, vP; varying float vEdge, vCut, vLoose, vR;
vec3 pic(vec2 q) { return texture2D(uPic, clamp(q, 0.001, 0.999)).rgb; }
void main() {
  if (vCut <= 0.0) discard;
  vec2 at = gl_FragCoord.xy / uSize; vec3 n = normalize(vN); if (n.z < 0.0) n = -n;
  vec3 v = normalize(vec3(0.0, 0.0, 2.747) - vP), r = reflect(-v, n);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  // Three lamps in front of the pane: long soft boxes, so whole faces flash as they turn.
  float a = smoothstep(0.90, 0.985, dot(r, normalize(vec3(-0.35, 0.55, 0.75)))), b = smoothstep(0.93, 0.99, dot(r, normalize(vec3(0.62, 0.16, 0.77)))), d = smoothstep(0.94, 0.995, dot(r, normalize(vec3(0.05, -0.55, 0.83))));
  vec3 c;
  if (vEdge < -0.5) {
    // The cut side of the glass: green-white and bright, darker where it turns from the light.
    float l = 0.35 + 0.65 * max(dot(n, normalize(vec3(-0.4, 0.8, 0.45))), 0.0);
    c = mix(pic(at + n.xy * 0.05), vec3(0.72, 0.95, 0.96), 0.62) * l * 1.25 + vec3(0.2) * a;
  } else {
    // Bent light, a little more for blue than for red.
    vec2 bend = n.xy * vec2(1.0 / uAspect, 1.0) * (0.085 + 0.05 * vLoose);
    c = vec3(pic(at + bend * 0.92).r, pic(at + bend).g, pic(at + bend * 1.10).b);
    float tilt = length(n.xy);
    c *= 1.0 - 0.38 * smoothstep(0.0, 0.7, tilt);
    c += vec3(0.95, 0.98, 1.0) * (a * 0.62 + b * 0.36 + d * 0.22) * smoothstep(0.02, 0.10, tilt) + vec3(0.65, 0.85, 0.95) * fres * 0.5;
    // The seam: a dark hair, then a bright bevel beside it.
    float w = fwidth(vEdge), bevel = 0.0045 + 0.006 * exp(-vR * 2.0);
    float shine = (1.0 - smoothstep(bevel, bevel + w * 1.5, vEdge)), dark = 1.0 - smoothstep(w * 0.4, w * 1.4, vEdge);
    float side = 0.5 + 0.5 * sin(atan(dFdy(vEdge), dFdx(vEdge)) - 0.9);
    float held = 1.0 - 0.45 * smoothstep(0.5, 1.6, vR);
    c = mix(c, mix(c * 0.45, vec3(0.90, 0.98, 1.0), side), shine * 0.75 * held);
    c = mix(c, c * 0.25, dark * 0.5 * held);
    // Crushed white glass where the body struck.
    float grit = fract(sin(dot(floor(vP.xy * 260.0), vec2(12.98, 78.23))) * 43758.5);
    c += vec3(0.9, 0.96, 1.0) * step(0.80, grit) * exp(-vR * 9.0) * 0.3;
    c += mix(uColor, vec3(1.0), 0.4) * exp(-uN * 0.35) * exp(-pow((vR - uN * 0.16) * 6.0, 2.0)) * 0.8;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export class Glass {
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(40, 1, 0.1, 12);
  private mat: THREE.ShaderMaterial;
  private pic: THREE.FramebufferTexture | null = null;

  constructor() {
    this.cam.position.z = 1 / Math.tan((20 * Math.PI) / 180);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false, uniforms: { uPic: { value: null }, uSize: { value: new THREE.Vector2() }, uN: { value: 0 }, uAspect: { value: 1 }, uAt: { value: new THREE.Vector2() }, uColor: { value: new THREE.Color() } } });
    const mesh = new THREE.Mesh(pane(), this.mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  parts(): Part[] {
    this.scene.userData.alone = true;
    return [{ what: this.scene, to: null }];
  }

  /** Lay the broken pane over the finished picture. n: steps since the blow. x, y: where it landed, as shares of the screen. */
  draw(gl: THREE.WebGLRenderer, n: number, x: number, y: number, color: string): void {
    const s = gl.getDrawingBufferSize(new THREE.Vector2()), w = Math.floor(s.x), h = Math.floor(s.y), aspect = w / h, u = this.mat.uniforms;
    if (!this.pic || this.pic.image.width !== w || this.pic.image.height !== h) {
      this.pic?.dispose();
      this.pic = new THREE.FramebufferTexture(w, h);
      this.pic.minFilter = this.pic.magFilter = THREE.LinearFilter;
      u.uPic.value = this.pic;
    }
    gl.setRenderTarget(null);
    gl.copyFramebufferToTexture(this.pic);
    u.uSize.value.set(w, h);
    u.uN.value = n;
    u.uAspect.value = aspect;
    u.uAt.value.set((x * 2 - 1) * aspect, 1 - y * 2);
    u.uColor.value.set(color);
    this.cam.aspect = aspect;
    this.cam.updateProjectionMatrix();
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.clearDepth();
    gl.render(this.scene, this.cam);
    gl.autoClear = auto;
  }
}
