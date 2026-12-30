// The wet deck the fight happens on. The scene is drawn a second time upside down, and the floor shows
// that picture: sharp in puddles, smeared where the concrete is only damp. Rain rings move on top.
import * as THREE from 'three';
import colorU from '../../assets/neon/asphalt_04-color.webp?url';
import normalU from '../../assets/neon/asphalt_04-normal.webp?url';
import armU from '../../assets/neon/asphalt_04-rough.webp?url';
import { NOISE } from './air.ts';
import { MIRROR, SceneMirror, mirror } from '../mirror.ts';
import { tex } from './load.ts';

export class WetFloor {
  readonly mesh: THREE.Mesh;
  private picture = new SceneMirror();
  private u = { uMirror: this.picture.uMirror, uRes: this.picture.uRes, uTime: { value: 0 } };

  constructor(x1: number, x2: number, front: number, back: number, y: number) {
    const w = x2 - x1;
    const d = front - back;
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 34, (uv.getY(i) * d) / 34);
    const m = new THREE.MeshStandardMaterial({ map: tex(colorU, true), normalMap: tex(normalU), roughnessMap: tex(armU), roughness: 1, metalness: 0, color: 0x6d7078, normalScale: new THREE.Vector2(1.2, 1.2), envMapIntensity: 0.25 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, mirror);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform sampler2D uMirror; uniform vec2 uRes; uniform float uTime;\n${NOISE}${MIRROR}
          float wet; float seam;
          vec2 rings(vec2 p) { vec2 o = vec2(0.0); for (int k = 0; k < 2; k++) { vec2 q = p * (0.30 + 0.17 * float(k)) + float(k) * 7.3; vec2 id = floor(q); float r = h21(id + float(k) * 3.1); float t = fract(uTime * (0.55 + 0.4 * r) + r); id += floor(uTime * (0.55 + 0.4 * r) + r) * 17.0;
            vec2 c = vec2(h21(id + 1.7), h21(id + 9.2)) * 0.5 + 0.25; vec2 v = fract(q) - c; float l = length(v); float a = sin((l - t * 0.30) * 62.0) * smoothstep(0.055, 0.0, abs(l - t * 0.30)) * (1.0 - t); o += v / max(l, 1e-3) * a; } return o; }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float n = fbm(vP.xz * vec2(0.050, 0.085) + 3.7); wet = smoothstep(0.40, 0.62, n + 0.05 * (vn(vP.xz * 0.9) - 0.5));
            // Rain runs to the front edge, so the ground before the fighters' feet is nearly all water.
            wet = max(wet, smoothstep(-5.0, 0.5, vP.z) * smoothstep(0.20, 0.42, n));
            // Cast slabs with dark joints, a steel drain line, and worn yellow at both drops.
            vec2 c = abs(fract(vP.xz / vec2(17.4, 16.0) + vec2(0.0, 0.5)) - 0.5) * vec2(17.4, 16.0); float e = min(c.x, c.y); seam = 1.0 - smoothstep(0.10, 0.22, e);
            float slab = h21(floor(vP.xz / vec2(17.4, 16.0) + vec2(0.0, 0.5)));
            diffuseColor.rgb *= 0.55 + 0.5 * slab; diffuseColor.rgb *= 0.65 + 0.7 * fbm(vP.xz * 0.11 + 20.0);
            float edge = ${(w / 2).toFixed(1)} - abs(vP.x - ${((x1 + x2) / 2).toFixed(1)});
            float stripe = step(0.5, fract((vP.z + edge) * 0.16)); float worn = smoothstep(0.30, 0.52, fbm(vP.xz * 0.8));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.03), vec3(0.80, 0.46, 0.05), stripe), step(edge, 3.2) * step(0.5, edge) * worn);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), seam * 0.9);
            diffuseColor.rgb *= mix(0.62, 0.30, wet); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(clamp(roughnessFactor * 0.62, 0.22, 0.8), 0.05, wet); roughnessFactor = mix(roughnessFactor, 0.7, seam);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 rg = rings(vP.xz); normal = normalize(mix(normal, normalize((viewMatrix * vec4(rg.x * 0.10, 1.0, rg.y * 0.10, 0.0)).xyz), wet * 0.95));')
        .replace('#include <opaque_fragment>', `{ vec2 uv = gl_FragCoord.xy / uRes; uv.y = 1.0 - uv.y;
            vec3 wn = inverseTransformDirection(normal, viewMatrix); vec3 toC = normalize(cameraPosition - vP);
            float rough = roughnessFactor; vec2 off = wn.xz * vec2(0.05, 0.09);
            float lod = 0.4 + rough * 7.5; vec3 r = vec3(0.0); float ws = 0.0; float j = h21(gl_FragCoord.xy * 0.61) - 0.5;
            for (int i = -4; i <= 4; i++) { float k = (float(i) + j * 0.6) / 4.0; float w = exp(-k * k * 2.0); vec2 q = uv + off + vec2(0.0, k * rough * 0.16); q.y = abs(q.y); r += min(textureLod(uMirror, q, lod).rgb, vec3(9.0)) * w; ws += w; }
            r /= ws; float f = pow(1.0 - max(dot(wn, toC), 0.0), 4.0);
            // The fighters stand in front of the city, so they cover its reflection.
            vec4 who = bodies(wn.xz * vec2(0.10, 0.16), mix(0.34, 0.05, wet)) * mix(0.70, 1.0, wet) * (1.0 - seam * 0.6);
            outgoingLight = (outgoingLight + r * mix(0.10 + 0.42 * f, 0.30 + 0.66 * f, wet) * (1.0 - seam * 0.8)) * (1.0 - who.a * 0.92) + who.rgb * 1.25; }
          #include <opaque_fragment>`);
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.position.set((x1 + x2) / 2, y, (front + back) / 2);
    this.mesh.receiveShadow = true;
  }

  /** Draw the upside-down picture. `hide` lists what must not appear in it. */
  reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number, scale: number, time: number, hide: THREE.Object3D[]): void {
    this.u.uTime.value = time;
    this.picture.draw(gl, scene, cam, this.mesh.position.y, w, h, scale, [this.mesh, ...hide]);
  }
}
