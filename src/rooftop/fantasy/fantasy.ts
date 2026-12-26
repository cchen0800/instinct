// The fantasy land: an old stone road on a cliff top, a ruined fort in the meadow behind it, and a real
// photographed valley and sky beyond. The same photo lights the scene. The walking surface, both ledges
// and the moving slab come from the stage's own numbers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import aroundU from '../../assets/fantasy/around.webp?url';
import cobC from '../../assets/fantasy/mossy_cobblestone-color.webp?url';
import cobN from '../../assets/fantasy/mossy_cobblestone-normal.webp?url';
import graC from '../../assets/fantasy/leafy_grass-color.webp?url';
import rocC from '../../assets/fantasy/mossy_rock-color.webp?url';
import rocN from '../../assets/fantasy/mossy_rock-normal.webp?url';
import propsU from '../../assets/fantasy/props.glb?url';
import viewU from '../../assets/fantasy/view.webp?url';
import type { Match } from '../../sim/match.ts';
import type { StageDef } from '../../sim/stage.ts';
import type { Preset } from '../mode.ts';
import { Post } from '../neon/post.ts';
import { Kit } from '../roof.ts';
import { FRONT, LAND_END, NEAR_BACK, grass, groundMaterial, heightAt, land, shared } from './ground.ts';
import { bankAt, blossom, dapple, flowerBanks } from './flowers.ts';

/** Game units in one meter: Blaze is 15.4 units tall. */
const M = 8.6;
/** How far the sharp strip of the photo reaches, in degrees. Must match tools/rooftop/build_fantasy.py. */
const STRIP = { side: 62, up: 34, down: 16 };

export class Fantasy {
  ready = false;
  private gl: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private fields: THREE.Mesh[] = [];
  /** For a Mac that is busy: half the grass and no soft contact shadow. */
  lite(on: boolean): void {
    this.post.lite = on;
    for (const g of this.fields) (g.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(g.userData.all * (on ? 0.5 : 1));
  }
  readonly post = new Post(4, { exposure: 1.62, bloom: 0.035, vignette: 0.3, color: 1.09, blur: 0.5, edge: 0.14 });
  private far = new THREE.Group();
  private slabs: THREE.Group[] = [];
  private air: THREE.Points;

  constructor(gl: THREE.WebGLRenderer, scene: THREE.Scene, preset: Preset, def: StageDef) {
    this.gl = gl;
    this.scene = scene;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.NoToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.info.autoReset = false;
    const manager = new THREE.LoadingManager();
    manager.onLoad = () => (this.ready = true);
    manager.onError = (u) => console.warn('Fantasy land: a picture did not load', u.slice(0, 80));
    const tex = (url: string, srgb = false) => {
      const t = new THREE.TextureLoader(manager).load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    let seed = 11;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
    const { x1, x2, top, bottom } = def.solids[0];
    const W = x2 - x1;
    shared.uHalf.value = W / 2;

    // Sky and valley: a sharp strip in front, the whole photo behind it for light.
    const strip = tex(viewU, true);
    strip.wrapS = strip.wrapT = THREE.ClampToEdgeWrapping;
    {
      const nx = 48, ny = 24, g = new THREE.PlaneGeometry(1, 1, nx, ny), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i) * 2 * STRIP.side * THREE.MathUtils.DEG2RAD;
        const e = (-STRIP.down + (p.getY(i) + 0.5) * (STRIP.up + STRIP.down)) * THREE.MathUtils.DEG2RAD;
        p.setXYZ(i, Math.sin(a) * Math.cos(e) * 6000, Math.sin(e) * 6000, -Math.cos(a) * Math.cos(e) * 6000);
      }
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: strip, toneMapped: false, side: THREE.DoubleSide, depthWrite: false }));
      m.renderOrder = -9;
      m.frustumCulled = false;
      this.far.add(m);
    }
    const around = new THREE.TextureLoader(manager).load(aroundU, (t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(gl);
      scene.environment = pm.fromEquirectangular(t).texture;
      scene.environmentIntensity = 3.9; // the picture is stored at a quarter of its brightness
      pm.dispose();
    });
    around.colorSpace = THREE.SRGBColorSpace;
    scene.background = new THREE.Color(0.2, 0.3, 0.42);
    scene.add(this.far);

    // The sun. In the photo it stands ahead on the left; here it comes a little further round, so faces are lit.
    const sun = new THREE.DirectionalLight('#ffe9c4', 7.4);
    sun.position.set(-225, 150, 118);
    sun.castShadow = true;
    sun.shadow.mapSize.set(preset.shadow, preset.shadow);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.12;
    sun.shadow.radius = 1.6;
    Object.assign(sun.shadow.camera, { left: -150, right: 125, top: 120, bottom: -90, near: 10, far: 620 });
    const rim = new THREE.DirectionalLight('#ffe6b8', 1.5);
    rim.position.set(-120, 120, -150);
    scene.add(sun, sun.target, rim, rim.target);

    // Ground: a flat cliff top for the fight, then the meadow.
    const cob = tex(cobC, true), cobn = tex(cobN), gra = tex(graC, true);
    const ground = groundMaterial(cob, cobn, gra);
    const sheet = (a: number, b: number, z0: number, z1: number, nx: number, nz: number) => {
      const g = new THREE.PlaneGeometry(b - a, z1 - z0, nx, nz).rotateX(-Math.PI / 2).translate((a + b) / 2, 0, (z0 + z1) / 2);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        p.setY(i, top + heightAt(x, z));
        uv.setXY(i, x / 25, z / 25);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, ground);
      m.receiveShadow = true;
      scene.add(m);
    };
    sheet(x1, x2, NEAR_BACK, FRONT, 1, 1);
    sheet(-620, 620, LAND_END, NEAR_BACK, 150, 46);

    // Rock: the cliff under the road, the cliff behind the two drops, cut stones along both ledges.
    const rockC = tex(rocC, true), rockN = tex(rocN);
    const rock = land(new THREE.MeshStandardMaterial({ map: rockC, normalMap: rockN, color: 0xb3aa94, roughness: 0.95, normalScale: new THREE.Vector2(1.6, 1.6) }), undefined, 'rock');
    const cut = land(new THREE.MeshStandardMaterial({ map: rockC, normalMap: rockN, color: 0xcfc4ac, roughness: 0.9, normalScale: new THREE.Vector2(1.4, 1.4) }), undefined, 'rock');
    const mats: Record<string, THREE.Material> = { rock, cut };
    const crag = (a: number, b: number, y0: number, y1: number, z: number, n: number, amp: number) => {
      const g = new THREE.PlaneGeometry(b - a, y0 - y1, n, Math.round((n * (y0 - y1)) / (b - a)) + 2).translate((a + b) / 2, (y0 + y1) / 2, z);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        const k = Math.min(1, (y0 - y) / 5);
        p.setZ(i, z + k * amp * (Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2) + 0.6 * Math.sin(x * 0.53 + y * 0.31) + 0.5 * Math.sin(y * 0.44 + x * 0.09)));
        uv.setXY(i, x / 26, y / 26);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, rock);
      m.receiveShadow = true;
      scene.add(m);
    };
    crag(x1, x2, top, bottom - 4, FRONT - 1, 90, 1.1);
    crag(x1, x2, top - 0.2, bottom, -14, 60, 0.8);
    crag(-620, 620, top - 0.2, -230, NEAR_BACK, 240, 2.6);
    const k = new Kit();
    // The stones at each drop mark exactly where a hand can hold.
    for (const [e, d] of [[x1, 1], [x2, -1]] as const) for (let z = -44; z < FRONT - 4; z += 5.4) {
      const w = 3.2 + rnd() * 1.6;
      k.box('cut', w, 1.5, 5.1, e + (d * w) / 2, top - 0.62 + rnd() * 0.06, z + 2.6, 0, 0);
    }
    k.build(mats, scene, false);

    // The moving slab: a piece of the old road, still held up by whatever held it up before.
    for (const p of def.platforms) {
      const w = p.x2 - p.x1;
      const g = new THREE.Group();
      const q = new Kit();
      const n = 7;
      for (let i = 0; i < n; i++) {
        const bw = w / n;
        q.box('cut', bw - 0.14, 2.1, 12.4, -w / 2 + bw * (i + 0.5), -1.05, -1.4);
        q.box('rock', bw + 0.1, 1.2 + 1.5 * Math.sin(((i + 0.5) / n) * Math.PI), 9 + rnd() * 2, -w / 2 + bw * (i + 0.5), -2.5 - 0.7 * Math.sin(((i + 0.5) / n) * Math.PI), -1.4, (rnd() - 0.5) * 0.1);
      }
      q.build(mats, g);
      const runes = this.runes(w - 3);
      runes.position.set(0, -1.05, 4.86);
      g.add(runes);
      scene.add(g);
      this.slabs.push(g);
    }

    // Grass: short between the paving, deeper toward the lens and in the meadow.
    const dense = preset.density;
    const near = (r: () => number): [number, number, number, number] | null => {
      const x = x1 + 0.5 + r() * (W - 1), z = NEAR_BACK + r() * (FRONT - NEAR_BACK);
      const road = Math.abs(z + 1);
      if (bankAt(x, z) > 0.8) return null;
      if (road < 9 && r() > 0.07 + road * 0.045) return null;
      const deep = Math.min(1, Math.max(0, (road - 6) / 16));
      return [x, z, 0.55 + deep * (z > 0 ? 1.3 : 2.4), 0.07 + deep * 0.05];
    };
    this.fields = [...grass(Math.round(64000 * dense), 3, true, near, 14), ...grass(Math.round(64000 * dense), 3, false, near, 14), ...grass(Math.round(62000 * dense), 8, false, (r) => {
      const z = NEAR_BACK - 0.5 - r() ** 1.5 * 200, far = (NEAR_BACK - z) / 200;
      return [(r() * 2 - 1) * (150 + far * 260), z, 2.6 + far * 2.6, 0.18 + far * 0.42];
    }, 50)];
    for (const g of this.fields) g.userData.all = (g.geometry as THREE.InstancedBufferGeometry).instanceCount;
    scene.add(...this.fields);

    scene.add(...flowerBanks(rnd, dense), dapple(sun.position, rnd));

    // Dust and seeds in the sunlight.
    {
      const n = Math.round(260 * preset.particles), a = new Float32Array(n * 3).map(() => Math.random());
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(a, 3));
      this.air = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uEye: shared.uEye },
        vertexShader: `uniform float uTime; uniform vec3 uEye; varying float vA; void main(){ vec3 b = vec3(170.0, 70.0, 110.0); vec3 p = position * b;
          p += vec3(uTime * (2.0 + 4.0 * position.y), sin(uTime * 0.7 + position.x * 40.0) * 1.6 - uTime * 0.5, sin(uTime * 0.5 + position.y * 50.0) * 2.0);
          p = mod(p - vec3(uEye.xy, 0.0), b) - b * 0.5 + vec3(uEye.xy, -30.0); vA = 0.25 + 0.5 * fract(position.z * 91.0) * (0.6 + 0.4 * sin(uTime * 2.0 + position.x * 90.0));
          vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(420.0 / -v.z, 1.5, 7.0); }`,
        fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.92, 0.68) * vA * smoothstep(0.5, 0.1, d), 1.0); }',
      }));
      this.air.frustumCulled = false;
      this.air.renderOrder = 8;
      scene.add(this.air);
    }

    new GLTFLoader(manager).load(propsU, (g) => this.furnish(g.scene, rnd, x1, x2, dense));
  }

  /** Carved marks along the slab's front edge, faintly lit. The shapes are made up here. */
  private runes(w: number): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 64;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    let s = 77;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let x = 60; x < 1990; x += 62) {
      if (r() < 0.45) continue;
      const pts = [[0, 14], [18, 14], [0, 32], [18, 32], [0, 50], [18, 50], [9, 23], [9, 41]];
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = pts[Math.floor(r() * 8)], b = pts[Math.floor(r() * 8)];
        g.moveTo(x + a[0], a[1]);
        g.lineTo(x + b[0], b[1]);
      }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    const m = new THREE.MeshBasicMaterial({ alphaMap: t, transparent: true, depthWrite: false, toneMapped: false });
    m.color.setRGB(1.5, 0.95, 0.32);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, 1.5), m);
  }

  private furnish(props: THREE.Object3D, rnd: () => number, x1: number, x2: number, dense: number): void {
    const put = new Map<string, THREE.Matrix4[]>();
    const place = (name: string, x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0) => {
      const l = put.get(name) ?? [];
      l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(M * s, M * s, M * s)));
      put.set(name, l);
    };
    const on = (name: string, x: number, z: number, ry = 0, s = 1, sink = 0, rx = 0, rz = 0) => place(name, x, heightAt(x, z) - sink, z, ry, s, rx, rz);
    const H = Math.PI / 2;
    // The fort: a gate and broken wall on the left, a round tower behind, the end of a wall on the right.
    on('tower', -104, -236, 0.4, 1, 8);
    on('wall', -196, -214, H + 0.12, 1, 7);
    on('wall_low', -152, -132, H + 0.2, 0.95, 12);
    on('gate', -62, -140, H + 0.08, 0.95, 7);
    on('wall_half', -24, -141, H - 0.04, 0.9, 38, 0, 0.05);
    on('wall_end', 128, -138, H - 0.2, 0.9, 20);
    on('wall_low', 190, -150, H - 0.28, 0.95, 14);
    on('statue', 58, -100, -0.35, 1.9, 0.6);
    // Another keep far off, on the shoulder of the valley.
    for (const [n, x, y, z, r, s] of [['tower', 330, -178, -1700, 0, 0.95], ['tower', 520, -170, -1720, 1, 0.8], ['tower', 420, -160, -1800, 2, 1.5], ['wall', 395, -172, -1690, H, 1], ['wall', 470, -170, -1700, H + 0.1, 0.9], ['wall_low', 590, -168, -1740, H, 0.9], ['gate', 455, -120, -1790, H, 1.1]] as const) place(n, x, y, z, r, s);
    // Fallen stones and boulders.
    for (const [n, x, z, r, s] of [['stone_1', -62, -62, 0.4, 0.9], ['stone_6', -54, -72, 2, 0.8], ['small_11', -47, -60, 1, 0.8], ['stone_2', 62, -66, 1.2, 1], ['small_13', 52, -58, 0.2, 0.9], ['small_08', 47, -34, 2.2, 0.55], ['small_11', -58, -33, 4, 0.5], ['stone_4', 110, -74, 0, 1.4], ['stone_6', -112, -70, 1, 1.5], ['small_13', 14, -92, 2, 1.1], ['small_08', -24, -84, 1, 1], ['small_08', 6, -30, 0.5, 0.35], ['small_13', -30, -36, 5, 0.4]] as const) on(n, x, z, r, s, 1.6 * s);
    // Weathered cliff faces: behind both drops, and along the front under the road.
    for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
      const a = i % 2 ? 'face_a' : 'face_b';
      const s = (a === 'face_a' ? 1 : 1.75) * (0.95 + rnd() * 0.25);
      place(a, side * (58 + i * 33), (a === 'face_a' ? -29.5 : -36) - rnd() * 3, NEAR_BACK + 1 + rnd() * 3, (rnd() - 0.5) * 0.4, s);
      place(i % 2 ? 'face_b' : 'face_a', side * (64 + i * 36), -66 - rnd() * 8, NEAR_BACK - 1, (rnd() - 0.5) * 0.5, s * 1.25);
    }
    for (let x = x1 + 14; x < x2; x += 23) place(rnd() < 0.5 ? 'face_a' : 'face_b', x, -27 - rnd() * 3, FRONT - 6, (rnd() - 0.5) * 0.3, 0.8);
    // Rock hanging under the slab is part of the slab, so it is added there.
    // Plants: thick beside the road, thinner in the meadow.
    const bloom = (names: string[], n: number, cx: number, cz: number, r: number, s: number) => {
      for (let i = 0; i < n * dense; i++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r;
        const x = cx + Math.cos(a) * d * 1.7, z = cz + Math.sin(a) * d;
        if (z > -7 && z < 6) continue;
        if (z > NEAR_BACK && Math.abs(x) > x2 - 3) continue;
        on(names[Math.floor(rnd() * names.length)], x, z, rnd() * 6.283, s * (0.75 + rnd() * 0.5), 0.1);
      }
    };
    bloom(['gaz_a', 'gaz_b'], 34, -34, -20, 11, 1.7);
    bloom(['urs_a', 'urs_b'], 34, 30, -22, 12, 1.8);
    bloom(['per_a', 'per_b'], 34, 2, -24, 10, 1.9);
    bloom(['per_a', 'per_b'], 24, -52, -26, 9, 1.9);
    bloom(['gaz_a', 'urs_a'], 30, 54, -30, 10, 1.8);
    bloom(['gaz_a', 'gaz_b'], 26, 26, 17, 9, 1.0);
    bloom(['per_a', 'urs_b'], 26, -30, 18, 9, 1.0);
    bloom(['fern_a', 'fern_b'], 10, -56, -38, 7, 1.0);
    bloom(['fern_a', 'fern_b'], 10, 44, -42, 8, 1.0);
    bloom(['fern_a', 'fern_b'], 16, -34, -104, 22, 1.6);
    bloom(['shrub'], 34, 0, -60, 40, 3.2);
    bloom(['gaz_a', 'per_a', 'urs_a'], 60, 20, -76, 42, 2.4);

    for (const [name, at] of put) {
      const o = props.children.find((c) => c.name === name);
      if (!o) continue;
      const leafy = /^(gaz|urs|per|fern|shrub)/.test(name);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = land(m.material as THREE.MeshStandardMaterial, undefined, leafy ? 'leaf' : 'prop', at.some((mm) => mm.elements[14] > -12));
        mat.metalness = 0;
        if (name.startsWith('face')) mat.color.setHex(0xa39a86);
        if (leafy) mat.side = THREE.DoubleSide;
        const im = new THREE.InstancedMesh(m.geometry, mat, at.length);
        at.forEach((mm, i) => im.setMatrixAt(i, mm));
        im.castShadow = !/^(gaz|urs|per|face|fern|shrub)/.test(name);
        im.receiveShadow = true;
        im.frustumCulled = false;
        this.scene.add(im);
      });
    }
    // Blossom trees: scanned wood, and flowers made here.
    const wood = props.children.find((c) => c.name === 'tree_wood'), spots = props.children.find((c) => c.name === 'tree_spots') as THREE.Mesh | undefined;
    if (wood && spots) {
      const at = ([[-101, -78, 0.5, 0.62], [92, -66, 2.4, 0.6], [30, -196, 4, 0.62]] as const).map(([x, z, r, s]) => new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - 1, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), new THREE.Vector3(M * s, M * s, M * s)));
      wood.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        const im = new THREE.InstancedMesh(m.geometry, land(m.material as THREE.MeshStandardMaterial, undefined, 'prop', false), at.length);
        at.forEach((q, i) => im.setMatrixAt(i, q));
        im.castShadow = im.receiveShadow = true;
        im.frustumCulled = false;
        this.scene.add(im);
      });
      this.scene.add(...blossom(spots.geometry.attributes.position, at, rnd));
    }
    const under = props.children.find((c) => c.name === 'stone_4');
    for (const g of this.slabs) under?.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      for (const [x, s] of [[-15, 0.3], [-6, 0.42], [4, 0.46], [14, 0.32]]) {
        const r = new THREE.Mesh(m.geometry, m.material);
        r.scale.setScalar(M * s);
        r.rotation.set(Math.PI, x, 0);
        r.position.set(x, -2.7, -1.6);
        r.castShadow = true;
        g.add(r);
      }
    });
  }

  update(m: Match, t: number, cam: THREE.PerspectiveCamera): void {
    shared.uTime.value = t / 60;
    shared.uEye.value.copy(cam.position);
    this.far.position.set(cam.position.x * 0.9, cam.position.y, cam.position.z);
    m.fighters.slice(0, 2).forEach((f, i) => {
      const under = f.state !== 'dead' && f.y < -4 && f.state !== 'buried' && f.state !== 'entrance' && Math.abs(f.x) < shared.uHalf.value + 1;
      shared.uWho.value[i].set(f.x, f.state === 'dead' ? 999 : f.y + (under ? 8 : 0), under ? 1 : 0, 0);
    });
    m.stage.plats.forEach((p, i) => this.slabs[i]?.position.set((p.x1 + p.x2) / 2, p.y, 0));
  }

  render(cam: THREE.PerspectiveCamera, focus: number, t: number, _first = false): void {
    const gl = this.gl;
    gl.info.reset();
    const s = gl.getDrawingBufferSize(new THREE.Vector2());
    this.post.resize(s.x, s.y, gl.getPixelRatio() > 1.5);
    gl.setRenderTarget(this.post.main);
    gl.clear();
    gl.render(this.scene, cam);
    this.post.finish(gl, cam, focus, t);
  }
}
