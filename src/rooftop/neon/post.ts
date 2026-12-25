// The finish on the neon city's picture: far things go soft like in a photo, bright things glow, and the
// colors are pulled together. The picture is kept in full brightness range until the last step.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 v;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
const target = (depth = false) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });

const COC = /* glsl */ `
uniform sampler2D tDepth; uniform vec4 uLens; // near, far, distance to the fight, blur strength
float dist(vec2 uv) { float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uLens.x * uLens.y / (uLens.y + uLens.x - z * (uLens.y - uLens.x)); }
float coc(vec2 uv) { float d = dist(uv); float a = d - uLens.z - 26.0; return clamp(a / (a + uLens.z * 1.5), 0.0, 1.0) * step(0.0, a); }`;
const LEVELS = 6;

export class Post {
  readonly main: THREE.WebGLRenderTarget;
  private half = target();
  private soft = target();
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private quad = new FullScreenQuad();
  private lens = { value: new THREE.Vector4(1, 10000, 100, 1) };
  private pre: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private mixDof: THREE.ShaderMaterial;
  private downM: THREE.ShaderMaterial;
  private upM: THREE.ShaderMaterial;
  private last: THREE.ShaderMaterial;
  private sharp = target();

  constructor(samples: number) {
    this.main = target(true);
    this.main.samples = samples;
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    for (let i = 0; i < LEVELS; i++) {
      this.down.push(target());
      this.up.push(target());
    }
    const tDepth = { value: this.main.depthTexture };
    this.pre = mat(`uniform sampler2D t; ${COC} void main(){ float c = coc(v); gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(14.0)) * c, c); }`, { t: { value: this.main.texture }, tDepth, uLens: this.lens });
    // Points on a spiral: a round, even blur. Things in focus carry no weight, so fighters never smear.
    this.blur = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec4 s = texture2D(t, v) ; float r0 = s.a; s *= 0.6;
      for (int i = 1; i < 30; i++) { float k = float(i); float r = sqrt(k / 30.0); float a = k * 2.399963; vec4 c = texture2D(t, v + vec2(cos(a), sin(a)) * r * px); s += c * smoothstep(r - 0.35, r, max(c.a, 0.08)); }
      gl_FragColor = vec4(s.rgb / max(s.a, 1e-4), 1.0); }`, { t: { value: this.half.texture }, px: { value: new THREE.Vector2() } });
    this.mixDof = mat(`uniform sampler2D t, b; ${COC} void main(){ vec3 c = texture2D(t, v).rgb; gl_FragColor = vec4(mix(c, texture2D(b, v).rgb, smoothstep(0.03, 0.30, coc(v)) ), 1.0); }`, { t: { value: this.main.texture }, b: { value: this.soft.texture }, tDepth, uLens: this.lens });
    this.downM = mat(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 g(vec2 o){ vec3 c = texture2D(t, v + o * px).rgb; if (first > 0.5) { c = min(c, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.55, 1.6, l); } return c; }
      void main(){ vec3 s = g(vec2(0.0)) * 0.25; s += (g(vec2(-1.0,-1.0)) + g(vec2(1.0,-1.0)) + g(vec2(-1.0,1.0)) + g(vec2(1.0,1.0))) * 0.125; s += (g(vec2(-2.0,0.0)) + g(vec2(2.0,0.0)) + g(vec2(0.0,2.0)) + g(vec2(0.0,-2.0))) * 0.0625; gl_FragColor = vec4(s, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upM = mat(`uniform sampler2D t, b; uniform vec2 px; void main(){ vec3 s = texture2D(b, v).rgb * 4.0;
      s += (texture2D(b, v + vec2(px.x, 0.0)).rgb + texture2D(b, v - vec2(px.x, 0.0)).rgb + texture2D(b, v + vec2(0.0, px.y)).rgb + texture2D(b, v - vec2(0.0, px.y)).rgb) * 2.0;
      s += texture2D(b, v + px).rgb + texture2D(b, v - px).rgb + texture2D(b, v + vec2(px.x, -px.y)).rgb + texture2D(b, v + vec2(-px.x, px.y)).rgb;
      gl_FragColor = vec4(texture2D(t, v).rgb + s / 16.0 * 0.92, 1.0); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } });
    this.last = mat(/* glsl */ `uniform sampler2D t, b; uniform float uT, uAspect;
      vec3 aces(vec3 c) { c = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * c; vec3 a = c * (c + 0.0245786) - 0.000090537, d = c * (0.983729 * c + 0.4329510) + 0.238081; return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * (a / d), 0.0, 1.0); }
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        vec2 q = v - 0.5; vec2 ca = q * dot(q, q) * 0.0045;
        vec3 c = vec3(texture2D(t, v + ca).r, texture2D(t, v).g, texture2D(t, v - ca).b);
        c += texture2D(b, v).rgb * 0.085;
        c *= 1.0 - 0.55 * smoothstep(0.30, 0.95, length(q * vec2(uAspect * 0.62, 1.0)));
        c = aces(c * 1.5);
        // Shadows lean cool, bright parts lean warm. A little less color overall, so skin stays skin.
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.94); c += mix(vec3(-0.004, 0.004, 0.010), vec3(0.012, 0.004, -0.010), smoothstep(0.0, 0.7, l));
        c = pow(max(c, 0.0), vec3(1.0 / 2.2));
        c += (h(gl_FragCoord.xy * 0.37 + fract(uT) * 71.0) - 0.5) * 0.028 * (1.0 - l * 0.7);
        gl_FragColor = vec4(c, 1.0);
      }`, { t: { value: this.sharp.texture }, b: { value: this.up[0].texture }, uT: { value: 0 }, uAspect: { value: 1.78 } });
  }

  resize(w: number, h: number): void {
    if (this.main.width === w && this.main.height === h) return;
    this.main.setSize(w, h);
    this.sharp.setSize(w, h);
    this.half.setSize(w >> 1, h >> 1);
    this.soft.setSize(w >> 1, h >> 1);
    for (let i = 0; i < LEVELS; i++) {
      this.down[i].setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)));
      this.up[i].setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)));
    }
  }

  private pass(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    gl.setRenderTarget(to);
    this.quad.render(gl);
  }

  /** Call after the scene has been drawn into `main`. */
  finish(gl: THREE.WebGLRenderer, near: number, far: number, focus: number, t: number): void {
    const { width: w, height: h } = this.main;
    this.lens.value.set(near, far, focus, 1);
    this.pass(gl, this.pre, this.half);
    this.blur.uniforms.px.value.set((h * 0.0034) / w, 0.0034);
    this.pass(gl, this.blur, this.soft);
    this.pass(gl, this.mixDof, this.sharp);
    let from = this.sharp;
    for (let i = 0; i < LEVELS; i++) {
      this.downM.uniforms.t.value = from.texture;
      this.downM.uniforms.px.value.set(1 / from.width, 1 / from.height);
      this.downM.uniforms.first.value = i === 0 ? 1 : 0;
      this.pass(gl, this.downM, this.down[i]);
      from = this.down[i];
    }
    for (let i = LEVELS - 2; i >= 0; i--) {
      const b = i === LEVELS - 2 ? this.down[LEVELS - 1] : this.up[i + 1];
      this.upM.uniforms.t.value = this.down[i].texture;
      this.upM.uniforms.b.value = b.texture;
      this.upM.uniforms.px.value.set(1 / b.width, 1 / b.height);
      this.pass(gl, this.upM, this.up[i]);
    }
    this.last.uniforms.uT.value = t * 0.137;
    this.last.uniforms.uAspect.value = w / h;
    this.pass(gl, this.last, null);
  }
}
