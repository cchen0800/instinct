// The round window that shows a fighter who has left the picture: the same lifelike body, drawn live by a
// small camera of its own. The ring and the pointer around it are drawn by the 2D renderer.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { type Part, sheet } from './warmup.ts';

/** Where a window stands: which fighter, its middle as a share of the screen, its size in heights, and 0 to 1 while it opens. */
export interface Lens { i: number; x: number; y: number; r: number; k: number }
/** What the fighter stands in front of: the light at the top and bottom of the window, and how bright the place is. */
export interface Backdrop { top: [number, number, number]; low: [number, number, number]; exposure: number }

const SIZE = 384;
/** Only this layer is drawn in the window. */
const LAYER = 1;

export class LensView {
  private target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
  private cam = new THREE.PerspectiveCamera(20, 1, 10, 200);
  private quad: FullScreenQuad;
  private back: FullScreenQuad;
  private mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene, look: Backdrop) {
    this.cam.layers.set(LAYER);
    scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAYER); });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.target.texture }, uAt: { value: new THREE.Vector4() }, uK: { value: 1 } },
      vertexShader: 'uniform vec4 uAt; varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = vec4(uAt.xy + position.xy * uAt.zw, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `uniform sampler2D t; uniform float uK; varying vec2 v;
        vec3 aces(vec3 c) { return clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
        void main(){
          float r = length(v), edge = fwidth(r) * 1.2;
          vec3 o = texture2D(t, v * 0.5 + 0.5).rgb;
          o *= 1.0 - 0.45 * smoothstep(0.62, 1.0, r);
          o = pow(aces(o * ${look.exposure.toFixed(3)} * 0.62), vec3(1.0 / 2.2));
          gl_FragColor = vec4(o, (1.0 - smoothstep(1.0 - edge, 1.0, r)) * uK);
        }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.mat);
    // Drawn first, behind the fighter: hair is partly see-through and must blend with something.
    this.back = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Vector3(...look.top) }, uLow: { value: new THREE.Vector3(...look.low) } },
      vertexShader: 'varying float y; void main(){ y = position.y; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform vec3 uTop, uLow; varying float y; void main(){ gl_FragColor = vec4(mix(uLow, uTop, smoothstep(-0.7, 0.8, y)), 1.0); }',
      depthTest: false, depthWrite: false, toneMapped: false,
    }));
  }

  parts(): Part[] {
    return [{ what: sheet(this.back.material as THREE.Material), to: this.target }, { what: sheet(this.mat), to: null }];
  }

  /** Draw one window over the finished picture. */
  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, body: THREE.Object3D, x: number, y: number, at: Lens, aspect: number): void {
    body.traverse((o) => o.layers.enable(LAYER));
    this.cam.position.set(x, y + 1.6, 49);
    this.cam.lookAt(x, y + 0.4, 0);
    this.cam.updateMatrixWorld();
    const { background } = scene;
    const shadows = gl.shadowMap.autoUpdate, auto = gl.autoClear, alpha = gl.getClearAlpha();
    const color = gl.getClearColor(new THREE.Color());
    // The shadows of this picture are already drawn, and nothing here moves in between.
    gl.shadowMap.autoUpdate = false;
    scene.background = null;
    gl.setRenderTarget(this.target);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.autoClear = false;
    this.back.render(gl);
    gl.render(scene, this.cam);
    scene.background = background;
    gl.setClearColor(color, alpha);
    gl.shadowMap.autoUpdate = shadows;
    gl.setRenderTarget(null);
    this.mat.uniforms.uAt.value.set(at.x * 2 - 1, 1 - at.y * 2, (at.r * 2) / aspect, at.r * 2);
    this.mat.uniforms.uK.value = at.k;
    this.quad.render(gl);
    gl.autoClear = auto;
  }
}
