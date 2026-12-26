// The finish on the neon city's picture: far things go soft like in a photo, bright things glow, and the
// colors are pulled together. The picture is kept in full brightness range until the last step.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { type Part, sheet } from '../warmup.ts';

const VERT = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 v;\n${fragmentShader}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
const target = (depth = false) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });

const COC = /* glsl */ `
uniform sampler2D tDepth; uniform vec4 uLens; // near, far, distance to the fight, blur strength
float dist(vec2 uv) { float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uLens.x * uLens.y / (uLens.y + uLens.x - z * (uLens.y - uLens.x)); }
float coc(vec2 uv) { float d = dist(uv); float a = d - uLens.z - min(26.0, uLens.z * 0.22); return clamp(a / (a + uLens.z * 1.5), 0.0, 1.0) * step(0.0, a); }`;
const LEVELS = 6;
/** How a place is graded. The numbers below are the neon city's. */
export interface Look { exposure: number; bloom: number; vignette: number; color: number; blur: number; /** how much fine edges are lifted */ edge: number; /** light along the edge of a fighter, so a dark one shows on a dark map */ rim?: number }
const NIGHT: Look = { exposure: 1.5, bloom: 0.075, vignette: 0.55, color: 0.94, blur: 1, edge: 0.3, rim: 0.85 };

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
  private ao = target();
  private ao2 = target();
  /** Distance from the lens at half size: small, so the many reads for contact shadow stay cheap. */
  private lin = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private linM: THREE.ShaderMaterial;
  private aoM: THREE.ShaderMaterial;
  private aoBlur: THREE.ShaderMaterial;

  private look: Look;
  /** Leaves out the contact shadow, to save time. */
  lite = false;
  private white = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();
  /** Paths of fast fists and feet on the picture (0 to 1): from x, y to z, w. All zero when nothing is fast. */
  readonly moves = Array.from({ length: 8 }, () => new THREE.Vector4());
  /** How far the picture moved since the last step, as a share of its size. */
  readonly pan = new THREE.Vector2();
  /** How wide the smear is, as a share of the picture's height. */
  set wide(v: number) {
    this.last.uniforms.uWide.value = v;
  }
  constructor(samples: number, look: Look = NIGHT) {
    this.look = look;
    this.main = target(true);
    this.main.samples = samples;
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    for (let i = 0; i < LEVELS; i++) {
      this.down.push(target());
      this.up.push(target());
    }
    const tDepth = { value: this.main.depthTexture };
    this.pre = mat(`uniform sampler2D t; ${COC} void main(){ float c = coc(v); gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(14.0)) * c, c); }`, { t: { value: this.main.texture }, tDepth, uLens: this.lens });
    // Contact shadow: for each point, how much of the space around it is filled by nearby surfaces.
    this.linM = mat(`${COC} void main(){ gl_FragColor = vec4(dist(v), 0.0, 0.0, 1.0); }`, { tDepth, uLens: this.lens });
    this.aoM = mat(/* glsl */ `uniform sampler2D tDepth; uniform vec4 uInv; uniform vec4 uP; uniform vec2 uPx;
      vec3 at(vec2 uv) { float z = texture2D(tDepth, uv).x; return vec3((uv * 2.0 - 1.0 + uInv.zw) * uInv.xy * z, -z); }
      void main(){
        vec3 p = at(v); if (-p.z > uP.x * 2.6) { gl_FragColor = vec4(1.0, -p.z, 0.0, 1.0); return; }
        vec3 r = at(v + vec2(uPx.x, 0.0)) - p, l = p - at(v - vec2(uPx.x, 0.0)), u = at(v + vec2(0.0, uPx.y)) - p, d = p - at(v - vec2(0.0, uPx.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float a = 0.0, spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
        for (int i = 0; i < 8; i++) { float k = (float(i) + 0.5) / 8.0; float ang = spin + float(i) * 2.399963; float R = mix(0.35, 6.5, k * k);
          vec2 o = vec2(cos(ang), sin(ang)) * R * uP.yz / -p.z; vec3 q = at(v + o) - p; float dd = dot(q, q); a += max(dot(q, n) - 0.05 - 0.0015 * -p.z, 0.0) / (dd + 0.25) * (1.0 - smoothstep(20.0, 60.0, dd)) * (0.7 + R * 0.55); }
        gl_FragColor = vec4(clamp(1.0 - a / 8.0 * 1.9, 0.0, 1.0), -p.z, 0.0, 1.0);
      }`, { tDepth: { value: this.lin.texture }, uInv: { value: new THREE.Vector4() }, uP: { value: new THREE.Vector4() }, uPx: { value: new THREE.Vector2() } });
    this.aoBlur = mat(`uniform sampler2D t; uniform vec2 uPx; void main(){ vec2 c = texture2D(t, v).xy; float s = 0.0, w = 0.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { vec2 q = texture2D(t, v + vec2(float(x), float(y)) * 1.5 * uPx).xy; float k = exp(-abs(q.y - c.y) * 0.9); s += q.x * k; w += k; } gl_FragColor = vec4(s / w, c.y, 0.0, 1.0); }`, { t: { value: this.ao.texture }, uPx: { value: new THREE.Vector2() } });
    // Points on a spiral: a round, even blur. Things in focus carry no weight, so fighters never smear.
    this.blur = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec4 s = texture2D(t, v) ; float r0 = s.a; s *= 0.6;
      for (int i = 1; i < 16; i++) { float k = float(i); float r = sqrt(k / 16.0); float a = k * 2.399963; vec4 c = texture2D(t, v + vec2(cos(a), sin(a)) * r * px); s += c * smoothstep(r - 0.35, r, max(c.a, 0.08)); }
      gl_FragColor = vec4(s.rgb / max(s.a, 1e-4), 1.0); }`, { t: { value: this.half.texture }, px: { value: new THREE.Vector2() } });
    // The light along an edge: where the picture drops far back beside something that stands in the fight.
    const rim = look.rim ? `
      float d0 = dist(v), here = 1.0 - smoothstep(5.0, 10.0, abs(d0 - uLens.z));
      // Well behind the fight: a little dimmer and greyer, so the signs do not outshine the fighters.
      float back = smoothstep(14.0, 60.0, d0 - uLens.z);
      c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.18 * back) * (1.0 - 0.2 * back);
      if (here > 0.0) {
        #define FAR(o) smoothstep(12.0, 40.0, dist(v + (o) * uPx) - d0)
        float left = FAR(vec2(-1.6, 0.4)) * 0.6 + FAR(vec2(-3.4, 0.8)) * 0.4, right = FAR(vec2(1.6, 0.4)) * 0.6 + FAR(vec2(3.4, 0.8)) * 0.4, top = FAR(vec2(0.0, 2.2));
        c += (vec3(0.10, 0.62, 0.85) * left + vec3(0.95, 0.20, 0.48) * right + vec3(0.30, 0.42, 0.55) * top) * here * ${look.rim.toFixed(2)};
      }` : '';
    this.mixDof = mat(`uniform sampler2D t, b, a; uniform vec2 uPx; ${COC} void main(){ vec3 c = texture2D(t, v).rgb; float oc = texture2D(a, v).x; c *= mix(oc, 1.0, smoothstep(0.7, 2.2, max(c.r, max(c.g, c.b)))); ${rim} gl_FragColor = vec4(mix(c, texture2D(b, v).rgb, smoothstep(0.03, 0.30, coc(v)) ), 1.0); }`, { t: { value: this.main.texture }, b: { value: this.soft.texture }, a: { value: this.ao2.texture }, uPx: { value: new THREE.Vector2() }, tDepth, uLens: this.lens });
    this.downM = mat(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 g(vec2 o){ vec3 c = texture2D(t, v + o * px).rgb; if (first > 0.5) { c = min(c, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.55, 1.6, l); } return c; }
      void main(){ vec3 s = g(vec2(0.0)) * 0.25; s += (g(vec2(-1.0,-1.0)) + g(vec2(1.0,-1.0)) + g(vec2(-1.0,1.0)) + g(vec2(1.0,1.0))) * 0.125; s += (g(vec2(-2.0,0.0)) + g(vec2(2.0,0.0)) + g(vec2(0.0,2.0)) + g(vec2(0.0,-2.0))) * 0.0625; gl_FragColor = vec4(s, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upM = mat(`uniform sampler2D t, b; uniform vec2 px; void main(){ vec3 s = texture2D(b, v).rgb * 4.0;
      s += (texture2D(b, v + vec2(px.x, 0.0)).rgb + texture2D(b, v - vec2(px.x, 0.0)).rgb + texture2D(b, v + vec2(0.0, px.y)).rgb + texture2D(b, v - vec2(0.0, px.y)).rgb) * 2.0;
      s += texture2D(b, v + px).rgb + texture2D(b, v - px).rgb + texture2D(b, v + vec2(px.x, -px.y)).rgb + texture2D(b, v + vec2(-px.x, px.y)).rgb;
      gl_FragColor = vec4(texture2D(t, v).rgb + s / 16.0 * 0.92, 1.0); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } });
    this.last = mat(/* glsl */ `${COC} uniform vec2 uPan; uniform sampler2D t, b; uniform float uT, uAspect; uniform vec2 uPx; uniform vec4 uMove[8]; uniform float uWide;
      vec3 aces(vec3 c) { c = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * c; vec3 a = c * (c + 0.0245786) - 0.000090537, d = c * (0.983729 * c + 0.4329510) + 0.238081; return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * (a / d), 0.0, 1.0); }
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        vec2 q = v - 0.5; vec2 ca = q * dot(q, q) * 0.0012;
        vec3 c = vec3(texture2D(t, v + ca).r, texture2D(t, v).g, texture2D(t, v - ca).b);
        // Bring back the fine edges that smoothing takes away, held back near bright lamps.
        vec3 s0 = texture2D(t, v + vec2(uPx.x, 0.0)).rgb, s1 = texture2D(t, v - vec2(uPx.x, 0.0)).rgb, s2 = texture2D(t, v + vec2(0.0, uPx.y)).rgb, s3 = texture2D(t, v - vec2(0.0, uPx.y)).rgb;
        vec3 hi = max(c, max(max(s0, s1), max(s2, s3))), lo = min(c, min(min(s0, s1), min(s2, s3)));
        c = clamp(c + (c * 4.0 - s0 - s1 - s2 - s3) * ${look.edge.toFixed(2)}, lo * 0.80, hi * 1.10);
        // When the camera follows the fight, what is behind it streaks, more the further back it lies.
        if (dot(uPan, uPan) > 1e-7) { float z = dist(v); vec2 d = uPan * smoothstep(5.0, 45.0, z - uLens.z);
          if (dot(d, d) > 1e-7) { vec3 s = vec3(0.0); float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5, n = 0.0;
            for (int i = 0; i < 9; i++) { vec2 q = v + d * ((float(i) + 0.5 + j) / 9.0 - 0.5); float w = step(uLens.z + 4.0, dist(q)); s += min(texture2D(t, q).rgb, vec3(8.0)) * w; n += w; }
            if (n > 0.0) c = s / n; } }
        // Fast fists and feet smear along their path, as they do on film. Each uMove is a path from last step to now.
        for (int i = 0; i < 8; i++) { vec4 m = uMove[i]; vec2 d = m.zw - m.xy; if (dot(d, d) < 1e-7) continue;
          vec2 k = vec2(uAspect, 1.0), a = (v - m.xy) * k, e = d * k; float far = length(a - e * clamp(dot(a, e) / dot(e, e), 0.0, 1.0));
          float w = 1.0 - smoothstep(uWide * 0.45, uWide, far); if (w <= 0.0) continue;
          vec3 s = vec3(0.0); float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) - 0.5;
          for (int n = 0; n < 10; n++) s += min(texture2D(t, v + d * ((float(n) + 0.5 + j) / 10.0 - 0.5) * 0.5).rgb, vec3(8.0));
          c = mix(c, s / 10.0, w * 0.85); }
        c += texture2D(b, v).rgb * ${look.bloom.toFixed(4)};
        c *= 1.0 - ${look.vignette.toFixed(3)} * smoothstep(0.30, 0.95, length(q * vec2(uAspect * 0.62, 1.0)));
        c = aces(c * ${look.exposure.toFixed(3)});
        // Shadows lean cool, bright parts lean warm. A little less color overall, so skin stays skin.
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, ${look.color.toFixed(3)}); c += mix(vec3(-0.004, 0.004, 0.010), vec3(0.012, 0.004, -0.010), smoothstep(0.0, 0.7, l));
        c = pow(max(c, 0.0), vec3(1.0 / 2.2));
        c += (h(gl_FragCoord.xy * 0.37 + fract(uT) * 71.0) - 0.5) * 0.013 * (1.0 - l * 0.7);
        gl_FragColor = vec4(c, 1.0);
      }`, { tDepth, uLens: this.lens, uPan: { value: this.pan }, t: { value: this.sharp.texture }, b: { value: this.up[0].texture }, uT: { value: 0 }, uAspect: { value: 1.78 }, uPx: { value: new THREE.Vector2() }, uMove: { value: this.moves }, uWide: { value: 0.1 } });
  }

  /** `fine`: the screen's pixels are too small to see, so half the edge smoothing is enough. */
  resize(w: number, h: number, fine: boolean): void {
    this.main.samples = fine ? 2 : 4;
    if (this.main.width === w && this.main.height === h) return;
    this.main.setSize(w, h);
    this.sharp.setSize(w, h);
    this.half.setSize(w >> 1, h >> 1);
    this.lin.setSize(w >> 1, h >> 1);
    this.ao.setSize(w >> 1, h >> 1);
    this.ao2.setSize(w >> 1, h >> 1);
    this.soft.setSize(w >> 1, h >> 1);
    for (let i = 0; i < LEVELS; i++) {
      this.down[i].setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)));
      this.up[i].setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)));
    }
  }

  parts(): Part[] {
    return [...[this.pre, this.linM, this.aoM, this.aoBlur, this.blur, this.mixDof, this.downM, this.upM].map((m) => ({ what: sheet(m), to: this.half })), { what: sheet(this.last), to: null }];
  }

  private pass(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    gl.setRenderTarget(to);
    this.quad.render(gl);
  }

  /** Call after the scene has been drawn into `main`. */
  finish(gl: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, focus: number, t: number): void {
    const { width: w, height: h } = this.main;
    this.lens.value.set(cam.near, cam.far, focus, 1);
    const e = cam.projectionMatrix.elements;
    this.mixDof.uniforms.a.value = this.lite ? this.white : this.ao2.texture;
    if (!this.lite) {
      this.pass(gl, this.linM, this.lin);
      this.aoM.uniforms.uInv.value.set(1 / e[0], 1 / e[5], e[8], e[9]);
      this.aoM.uniforms.uP.value.set(focus, e[0] / 2, e[5] / 2, 0);
      this.aoM.uniforms.uPx.value.set(2 / w, 2 / h);
      this.pass(gl, this.aoM, this.ao);
      this.aoBlur.uniforms.uPx.value.set(2 / w, 2 / h);
      this.pass(gl, this.aoBlur, this.ao2);
    }
    this.pass(gl, this.pre, this.half);
    // Close-ups blur the background more, as a real lens does.
    const wide = this.look.blur * 0.0024 * Math.min(6, Math.max(1, 90 / focus));
    this.blur.uniforms.px.value.set((h * wide) / w, wide);
    this.pass(gl, this.blur, this.soft);
    // As wide on every screen: measured for a picture 1080 lines high.
    this.mixDof.uniforms.uPx.value.set(h / 1080 / w, 1 / 1080);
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
    this.last.uniforms.uPx.value.set(1 / w, 1 / h);
    this.pass(gl, this.last, null);
  }
}
