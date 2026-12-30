// The fighters' reflection in the ground, on all three maps. The fighters and their sparks are drawn a second
// time, seen from below the ground, into a small picture. Each map's ground then shows that picture: sharp in
// puddles, smeared where the stone is only damp, and fading with height.
//
// The picture is drawn right before the main one, from the same pose, so the reflection never lags.
// One liberty: the lens sits low, so a true mirror would show little more than shoes before the ground
// ends. The reflection is therefore pressed together in height (`press`) and starts just behind the heels
// instead of under the toes (`heel`), so most of the body fits.
import * as THREE from 'three';

/** Only what is on this layer is drawn in the reflection. The round windows use layer 1. */
const LAYER = 2;
/** Too small to see in a puddle. */
const SKIP = /^(scalp|lashes|teeth|brows|eyes|hidden|far_)/;

/** Shared by every ground that reflects. */
export const mirror = {
  uBodies: { value: null as THREE.Texture | null },
  /** Size of the main picture in pixels. */
  uFull: { value: new THREE.Vector2(1, 1) },
  /** Where the ground line under the fighters (z = 0) lies in the reflection, the height of the view, how much it is pressed, and 0 when off or 1 plus the head start (`heel`) as a share of the picture. */
  uGround: { value: new THREE.Vector4(0, 60, 2, 0) },
};

/** bodies(): color and cover of the reflection at this spot. `bend` shifts it, `rough` 0 to 1 blurs it. */
export const MIRROR = /* glsl */ `
uniform sampler2D uBodies; uniform vec2 uFull; uniform vec4 uGround;
vec4 bodies(vec2 bend, float rough) {
  if (uGround.w < 0.5) return vec4(0.0);
  float at = 1.0 - gl_FragCoord.y / uFull.y - uGround.x + uGround.w - 1.0; if (at < -0.004) return vec4(0.0);
  float high = at * uGround.z * uGround.y;                       // height of the reflected spot, in game units
  // What stands close to the ground is reflected sharply, what is higher up is smeared, mostly upward.
  float smear = rough * (0.25 + high * 0.16); float lod = clamp(rough * 3.0 + smear * 0.5, 0.0, 5.0);
  float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5; vec4 s = vec4(0.0); float n = 0.0;
  vec2 uv = vec2(gl_FragCoord.x / uFull.x, uGround.x + at * uGround.z) + bend * min(1.0, 0.25 + high * 0.12);
  for (int i = -3; i <= 3; i++) { float k = (float(i) + j) / 3.0, w = exp(-k * k * 1.8); vec2 q = uv + vec2(0.22 * k * k * sign(k), k) * smear * vec2(uFull.y / uFull.x, 1.0) * 1.6 / uGround.y; q.y = max(q.y, uGround.x); s += min(textureLod(uBodies, q, lod), vec4(6.0, 6.0, 6.0, 1.0)) * w; n += w; }
  return s / n * exp(-high * 0.035) * smoothstep(-0.004, 0.0, at);
}
`;

/** Set `to` to the lens `from` as seen in level ground at height y0. The picture comes out upside down. */
export function mirrorLens(from: THREE.PerspectiveCamera, to: THREE.PerspectiveCamera, y0: number): void {
  // The same lens mirrored below the floor. Flipping top and bottom avoids turning any shape inside out.
  to.position.set(from.position.x, 2 * y0 - from.position.y, from.position.z);
  to.near = from.near;
  to.far = from.far;
  to.projectionMatrix.copy(from.projectionMatrix);
  to.projectionMatrix.elements[9] *= -1;
  to.updateMatrixWorld();
  // Move the lens's near limit onto the floor, so nothing below it is drawn.
  const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y0 - 0.02).applyMatrix4(to.matrixWorldInverse);
  const cp = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant);
  const e = to.projectionMatrix.elements;
  const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
  cp.multiplyScalar(2 / cp.dot(q));
  e[2] = cp.x;
  e[6] = cp.y;
  e[10] = cp.z + 1;
  e[14] = cp.w;
  to.projectionMatrixInverse.copy(to.projectionMatrix).invert();
}

export class BodyMirror {
  private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private cam = new THREE.PerspectiveCamera();
  private press: number;
  private heel: number;
  private size = new THREE.Vector2();
  private color = new THREE.Color();
  private first = true;

  /** `heel`: how far behind the fight the reflection starts, in game units. Shoes hide the difference. */
  constructor(scene: THREE.Scene, press: number, heel: number) {
    this.press = press;
    this.heel = heel;
    this.cam.layers.set(LAYER);
    scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAYER); });
    mirror.uBodies.value = this.rt.texture;
  }

  /** The simpler meshes of each fighter, worked out again only when the fighter gets another body. */
  private known = new WeakMap<THREE.Object3D, { last: THREE.Object3D | undefined; simple: THREE.Mesh[] }>();
  /** Put a fighter in the reflection. Blaze's model holds a second skin and suit with a quarter of the triangles; those are used here. */
  private join(body: THREE.Object3D): THREE.Mesh[] {
    const last = body.children[body.children.length - 1];
    const known = this.known.get(body);
    if (known && known.last === last) return known.simple;
    const simple: THREE.Mesh[] = [];
    const parts = new Map<string, THREE.Mesh>();
    body.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name) parts.set(o.name, o as THREE.Mesh); });
    body.traverse((o) => {
      const near = o.name.startsWith('far_') && parts.get(o.name.slice(4));
      if (near) {
        (o as THREE.Mesh).material = near.material;
        simple.push(o as THREE.Mesh);
      }
      // `cloth` is the moving suit, which takes the place of the one in the model.
      if (near || !(SKIP.test(o.name) || ((o.name === 'cloth' || /^(suit|skin)$/.test(o.name)) && parts.has('far_suit')))) o.layers.enable(LAYER);
    });
    this.known.set(body, { last, simple });
    return simple;
  }

  /** `vh`: height of the view at the fight, in game units. */
  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, y0: number, vh: number, bodies: THREE.Object3D[]): void {
    const { x: w, y: h } = gl.getDrawingBufferSize(this.size);
    const g = mirror.uGround.value;
    // The ground line, from the top of the picture.
    const line = 1 - (new THREE.Vector3(0, y0, 0).project(cam).y * 0.5 + 0.5);
    const heel = 1 - (new THREE.Vector3(0, y0, -this.heel).project(cam).y * 0.5 + 0.5);
    // Nothing to do while the ground under the fight is out of the picture.
    g.set(line, vh, this.press, heel < 1 && line > 0 ? 1 + Math.max(0, line - heel) : 0);
    if (!g.w) return;
    mirror.uFull.value.set(w, h);
    const rw = Math.max(2, Math.round(w * 0.36)), rh = Math.max(2, Math.round(h * 0.36));
    if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
    const simple = bodies.flatMap((b) => this.join(b));
    for (const o of simple) o.visible = true;
    mirrorLens(cam, this.cam, y0);
    const { background } = scene;
    const shadows = gl.shadowMap.autoUpdate, alpha = gl.getClearAlpha();
    gl.getClearColor(this.color);
    scene.background = null;
    // Later pictures use the shadows already drawn. The very first has none yet.
    gl.shadowMap.autoUpdate = shadows && this.first;
    this.first = false;
    gl.setClearColor(0, 0);
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, this.cam);
    for (const o of simple) o.visible = false;
    gl.setRenderTarget(null);
    gl.setClearColor(this.color, alpha);
    gl.shadowMap.autoUpdate = shadows;
    scene.background = background;
  }
}

/** The place itself, upside down, for ground that mirrors its surroundings. It is not pressed: far things sit where a true mirror shows them. */
export class SceneMirror {
  private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private cam = new THREE.PerspectiveCamera();
  readonly uMirror = { value: this.rt.texture };
  readonly uRes = { value: new THREE.Vector2(1, 1) };

  /** `hide` lists what must not appear in it, the ground itself first of all. */
  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, y0: number, w: number, h: number, scale: number, hide: THREE.Object3D[]): void {
    this.uRes.value.set(w, h);
    const rw = Math.max(2, Math.round(w * scale)), rh = Math.max(2, Math.round(h * scale));
    if (this.rt.width !== rw || this.rt.height !== rh) this.rt.setSize(rw, rh);
    mirrorLens(cam, this.cam, y0);
    const was = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, this.cam);
    gl.setRenderTarget(null);
    gl.shadowMap.autoUpdate = shadows;
    hide.forEach((o, i) => (o.visible = was[i]));
  }
}
