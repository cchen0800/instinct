// Lit rooms behind glass. Each pane shows a real little room with depth, worked out on the graphics card:
// walls, floor, shelves, a ceiling lamp and dark shapes of people. Walk past and the view inside shifts.
import * as THREE from 'three';
import { AIR, NOISE } from './air.ts';

export interface Pane { x: number; y: number; z: number; w: number; h: number; kind: 0 | 1 | 2; seed: number }
// kind 0: flat or office upstairs. 1: noodle bar, warm. 2: shop with stocked shelves, cool.

export function rooms(panes: Pane[], cube: { value: THREE.CubeTexture | null }): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index;
  g.setAttribute('position', q.attributes.position);
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(Float32Array.from(panes.flatMap((p) => [p.x, p.y, p.z, p.seed])), 4));
  g.setAttribute('aIs', new THREE.InstancedBufferAttribute(Float32Array.from(panes.flatMap((p) => [p.w, p.h, p.kind])), 3));
  g.instanceCount = panes.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uCube: cube },
    vertexShader: `attribute vec4 aAt; attribute vec3 aIs; varying vec3 vW; varying vec3 vP; varying vec4 vI;
      void main(){ vec3 p = vec3(position.xy * aIs.xy, 0.0); vP = p + vec3(aIs.xy * 0.5, 0.0); vI = vec4(aIs, aAt.w); vW = p + aAt.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `${NOISE}${AIR} uniform samplerCube uCube; varying vec3 vW, vP; varying vec4 vI;
      vec3 wallAt(vec2 p, float kind, float s, float w, float h) {
        // Shelves with goods, or a plain wall with a picture and a cupboard.
        if (kind > 0.5 && kind < 1.5) {
          // Noodle bar: tiled kitchen wall, a high shelf of bottles and bowls, paper menus.
          vec2 ti = abs(fract(p / vec2(1.6, 0.8) + vec2(0.5 * step(0.5, fract(p.y / 1.6)), 0.0)) - 0.5); vec3 c = vec3(0.50, 0.42, 0.33) * (0.75 + 0.25 * step(max(ti.x * 1.6, ti.y * 0.8) , 0.36));
          float y = p.y - h * 0.62; vec2 bi = vec2(floor(p.x / 0.8), 1.0); float r = h21(bi + s * 9.0); float bx = abs(fract(p.x / 0.8) - 0.5) * 0.8; float tall = 1.2 + 1.2 * r;
          float bot = step(0.0, y) * step(y, tall) * step(bx, y > tall * 0.65 ? 0.12 : 0.30); c = mix(c, mix(vec3(0.05, 0.22, 0.10), vec3(0.70, 0.40, 0.14), r), bot); c = mix(c, vec3(0.16, 0.08, 0.04), step(abs(y + 0.2), 0.2));
          float mx = abs(fract(p.x / 1.9) - 0.5) * 1.9; float mn = step(mx, 0.55) * step(h * 0.80, p.y) * step(p.y, h * 0.96); return mix(c, vec3(0.95, 0.86, 0.62) * (0.7 + 0.3 * step(0.3, fract(p.y * 1.7))), mn); }
        if (kind > 0.5) { vec2 c = p / vec2(0.62, 2.7); vec2 id = floor(c), f = fract(c); float r = h21(id + s * 31.0);
          vec3 good = 0.5 + 0.5 * cos(6.28 * (r + vec3(0.0, 0.33, 0.67))); good = mix(vec3(dot(good, vec3(0.33))), good, 0.38) * (0.35 + 0.65 * h21(id * 3.7)) * (0.7 + 0.3 * step(0.2, abs(f.y - 0.3)));
          float on = step(0.12, f.x) * step(f.x, 0.90) * step(f.y, 0.45 + 0.42 * r) * step(0.10, f.y); float board = step(f.y, 0.10);
          return mix(vec3(0.10, 0.08, 0.07), good * 1.25, on) + board * 0.30; }
        float pic = step(abs(p.x - w * (0.3 + 0.4 * s)), w * 0.13) * step(abs(p.y - h * 0.62), h * 0.13); float cup = step(p.y, h * 0.36) * step(p.x, w * (0.35 + 0.3 * s));
        vec3 c = mix(vec3(0.62, 0.55, 0.46), vec3(0.42, 0.50, 0.55), step(0.6, s)); c = mix(c, vec3(0.10, 0.16, 0.20) + 0.3 * s, pic); return mix(c, c * 0.32, cup); }
      void main(){
        float w = vI.x, h = vI.y, kind = vI.z, s = vI.w; vec3 dir = normalize(vW - cameraPosition);
        float n = floor(s * 97.0);
        float D = kind > 0.5 ? 15.0 : 11.0; vec3 b = vec3(w, h, -D);
        // Where the line of sight meets the room's box.
        vec3 t = vec3(dir.x > 0.0 ? (w - vP.x) / dir.x : -vP.x / dir.x, dir.y > 0.0 ? (h - vP.y) / dir.y : -vP.y / dir.y, -D / dir.z);
        float k = min(t.x, min(t.y, t.z)); vec3 p = vP + dir * k; vec3 c;
        vec3 lamp = kind > 1.5 ? vec3(0.80, 1.0, 1.05) : kind > 0.5 ? vec3(1.25, 0.66, 0.28) : mix(vec3(1.15, 0.70, 0.36), vec3(0.62, 0.86, 1.0), step(0.62, s));
        if (k == t.z) c = wallAt(p.xy, kind, s, w, h);
        else if (k == t.x) c = wallAt(vec2(-p.z, p.y), kind, fract(s + 0.37), D, h) * 0.7;
        else if (dir.y > 0.0) { c = vec3(0.28); float tube = step(abs(fract(p.x / 7.0) - 0.5), 0.36) * step(abs(p.z + D * 0.45), 0.6); c += tube * 6.0; }
        else c = vec3(0.16, 0.13, 0.12) * (0.7 + 0.3 * step(0.5, fract(p.x * 0.4)));
        vec3 L = vec3(w * 0.5, h * 0.92, -D * 0.45); c *= lamp * (0.25 + 60.0 / (30.0 + dot((p - L) * vec3(0.55, 1.0, 1.0), (p - L) * vec3(0.55, 1.0, 1.0))));
        // A counter and people, standing on a plane part of the way in.
        float zq = D * (kind > 0.5 ? 0.35 : 0.5); vec3 m = vP + dir * (-zq / dir.z);
        if (kind > 0.5 && m.y < h * 0.30 && m.y > 0.0) c = vec3(0.14, 0.08, 0.05) * lamp * (0.5 + 0.9 * step(h * 0.275, m.y));
        for (int i = 0; i < 4; i++) { float r = h21(vec2(n, float(i) + 2.0)); if (r > (kind > 0.5 ? 0.42 : -1.0)) continue; float x = w * (0.10 + 0.80 * h21(vec2(float(i), n))); float tall = (kind > 0.5 ? 12.0 : 10.0) + r * 3.0; vec2 a = m.xy - vec2(x, 0.0);
          a.x += 0.35 * sin(a.y * 0.5 + r * 40.0); float q = a.y / tall;
          float head = length((a - vec2(0.15, tall * 0.985)) * vec2(1.25, 0.95)) - 0.92; float half_ = mix(1.25, 1.95, smoothstep(0.45, 0.80, q)) * (1.0 - 0.72 * smoothstep(0.83, 0.905, q)) * (0.85 + 0.15 * smoothstep(0.5, 0.0, q));
          float body = max(abs(a.x) - half_, a.y - tall * 0.95); body = max(body, 0.22 * smoothstep(0.42, 0.38, q) - abs(a.x));
          float on = 1.0 - smoothstep(-0.12, 0.30, min(head, body)); c = mix(c, vec3(0.035, 0.032, 0.038) + lamp * 0.05 * smoothstep(1.0, 2.0, abs(a.x) + max(0.0, a.y - tall)), on * step(0.0, m.y)); }
        float dark = kind < 0.5 ? step(0.52, h21(vec2(n, 77.0))) : 0.0; c *= mix(kind > 0.5 ? 0.95 : 0.62, 0.012, dark);
        // Blinds pulled part of the way down upstairs.
        if (kind < 0.5) { float bl = h * (1.0 - 0.6 * h21(vec2(n, 5.0)) * step(0.45, h21(vec2(n, 8.0)))); if (vP.y > bl) c = lamp * mix(0.20, 0.012, dark) * (0.6 + 0.4 * fract(vP.y * 1.4));
          // Cloth curtains hang in folds at the sides of some windows.
          float cu = w * (0.10 + 0.32 * h21(vec2(n, 11.0))) * step(0.4, h21(vec2(n, 12.0))); float cx = min(vP.x, w - vP.x) + 0.12 * sin(vP.y * 0.7); if (cx < cu) { float fo = 0.5 + 0.5 * sin(cx * 9.0 + 0.8 * sin(vP.y * 0.4)); c = lamp * mix(0.24, 0.010, dark) * (0.35 + 0.65 * fo) * mix(vec3(1.0, 0.86, 0.72), vec3(0.72, 0.80, 0.78), step(0.5, h21(vec2(n, 13.0)))); } }
        // Glass: reflections, streaks of rain, posters stuck on the inside.
        vec3 r = textureCube(uCube, reflect(dir, vec3(0.0, 0.0, 1.0)) * vec3(-1.0, 1.0, 1.0)).rgb; c = c * (0.80 + 0.2 * fbm(vW.xy * vec2(0.9, 0.12))) + min(r, vec3(3.0)) * (0.05 + 0.5 * pow(1.0 - abs(dir.z), 4.0));
        float mull = min(min(vP.x, w - vP.x), min(vP.y, h - vP.y)); float bars = kind > 0.5 ? abs(fract(vP.x / (w / 3.0) + 0.5) - 0.5) * w / 3.0 : abs(vP.x - w * 0.5); c *= smoothstep(0.22, 0.32, min(mull, bars)) * 0.97 + 0.03;
        gl_FragColor = vec4(inAir(c, vW, cameraPosition), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return m;
}
