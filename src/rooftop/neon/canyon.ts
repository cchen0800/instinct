// The city beyond the deck: a canyon of very tall towers with photographed walls, light seams, bridges,
// big screens and flying traffic.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import c007 from '../../assets/neon/f007-color.webp?url';
import l007 from '../../assets/neon/f007-light.webp?url';
import c009 from '../../assets/neon/f009-color.webp?url';
import l009 from '../../assets/neon/f009-light.webp?url';
import c012 from '../../assets/neon/f012-color.webp?url';
import l012 from '../../assets/neon/f012-light.webp?url';
import c013 from '../../assets/neon/f013-color.webp?url';
import l013 from '../../assets/neon/f013-light.webp?url';
import c015 from '../../assets/neon/f015-color.webp?url';
import l015 from '../../assets/neon/f015-light.webp?url';
import c016 from '../../assets/neon/f016-color.webp?url';
import l016 from '../../assets/neon/f016-light.webp?url';
import c017 from '../../assets/neon/f017-color.webp?url';
import l017 from '../../assets/neon/f017-light.webp?url';
import { bodyParts, loadHuman } from '../human.ts';
import { AIR, hazy } from './air.ts';
import { tex } from './load.ts';
import { AD_DRINK, AD_EYE, AD_LINES, panel } from './signs.ts';

/** color picture, light picture, size of one picture in units, brightness of the lights, tint, shine */
const WALLS: [string, string, number, number, number, number][] = [
  [c007, l007, 620, 2.6, 0x30383e, 0.18], [c009, l009, 420, 2.2, 0x2c343a, 0.16], [c012, l012, 900, 3.2, 0x4a4c52, 0.6],
  [c013, l013, 900, 2.8, 0x44464c, 0.6], [c015, l015, 900, 3.2, 0x3c4654, 0.5], [c016, l016, 900, 3.2, 0x4c4a50, 0.6], [c017, l017, 520, 2.6, 0x3e4248, 0.5],
];
const DEEP = -1500;

export interface Canyon { root: THREE.Group; update(t: number): void }


export function buildCanyon(density: number): Canyon {
  const root = new THREE.Group();
  let s = 77;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) >>> 8) / 16777216;
  const by: THREE.BufferGeometry[][] = WALLS.map(() => []);
  const plain: THREE.BufferGeometry[] = [];
  const seams: THREE.BufferGeometry[][] = [[], [], []];

  /** A tapering or straight block with wall pictures laid on at true size. */
  const block = (wall: number, x: number, z: number, w: number, d: number, y0: number, y1: number, taper = 1, turn = 0) => {
    const g0 = new THREE.CylinderGeometry(Math.SQRT1_2 * taper, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w, y1 - y0, d).toNonIndexed();
    g0.computeVertexNormals();
    if (turn) g0.rotateY(turn);
    g0.translate(x, (y0 + y1) / 2, z);
    const p = g0.attributes.position;
    const n = g0.attributes.normal;
    const uv = g0.attributes.uv;
    const size = WALLS[wall][2];
    const o = rnd();
    for (let i = 0; i < p.count; i++) {
      const top = Math.abs(n.getY(i)) > 0.8;
      const side = Math.abs(n.getX(i)) > Math.abs(n.getZ(i));
      uv.setXY(i, top ? 0.001 : (side ? p.getZ(i) : p.getX(i)) / size + o, top ? 0.001 : p.getY(i) / size + Math.floor(o * 9) / 9);
    }
    by[wall].push(g0);
  };
  const add = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => list.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed());

  const tower = (x: number, z: number, w: number, d: number, top: number, wall = Math.floor(rnd() * WALLS.length)) => {
    const kind = rnd();
    const h = top - DEEP;
    if (kind < 0.4) {
      // Stacked blocks, each pulled in or pushed out over the one below.
      let y = DEEP;
      let ww = w;
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const y1 = i === n - 1 ? top : DEEP + (h * (i + 0.7 + rnd() * 0.5)) / n;
        block(i % 2 ? (wall + 2) % WALLS.length : wall, x + (rnd() - 0.5) * w * 0.16, z, ww, d * (0.8 + rnd() * 0.3), y, y1);
        add(plain, ww * 1.03, 9, d * 1.12, x, y1, z);
        y = y1;
        ww = w * (0.62 + rnd() * 0.42);
      }
    } else if (kind < 0.7) {
      block(wall, x, z, w, d, DEEP, top, 0.45 + rnd() * 0.3);
      add(plain, 5, 260, 5, x, top + 90, z);
    } else {
      // Two slabs with a lit slot between them.
      block(wall, x - w * 0.29, z, w * 0.42, d, DEEP, top);
      block(wall, x + w * 0.29, z - 10, w * 0.42, d, DEEP, top - 90 - rnd() * 200);
      add(plain, w * 0.2, h - 60, d * 0.7, x, DEEP + h / 2 - 30, z - d * 0.1);
      add(seams[Math.floor(rnd() * 3)], 2.4, h * 0.8, 1, x, DEEP + h * 0.52, z + d * 0.27);
    }
    // Service decks, pods and vertical ducts break up the flat faces.
    for (let i = 0; i < 9; i++) {
      const yy = -300 + rnd() * (top + 280);
      if (yy > top) continue;
      const ww = w * (0.12 + rnd() * 0.45);
      add(plain, ww, 6 + rnd() * 26, 14 + rnd() * 22, x + (rnd() - 0.5) * (w - ww), yy, z + d / 2);
    }
    for (let i = 0; i < 3; i++) add(plain, 3 + rnd() * 6, h * (0.3 + rnd() * 0.4), 8, x + (rnd() - 0.5) * w * 0.9, -200 + rnd() * 200, z + d / 2 + 3);
    if (rnd() < 0.5) add(seams[Math.floor(rnd() * 3)], 1.6, h * 0.5, 1.6, x + (rnd() < 0.5 ? -1 : 1) * w * 0.5, 40, z + d / 2 + 1);
    if (rnd() < 0.35) add(seams[Math.floor(rnd() * 3)], w * 0.9, 1.8, 1.6, x, 60 + rnd() * 260, z + d / 2 + 16);
  };

  // Close walls of the canyon, then the long view down the middle.
  tower(-430, -760, 230, 190, 900, 6);
  tower(-760, -1150, 260, 190, 1300, 1);
  tower(440, -820, 210, 180, 700, 5);
  tower(800, -1200, 280, 190, 1400, 2);
  tower(-215, -1240, 170, 150, 380, 3);
  tower(250, -1420, 190, 160, 620, 0);
  for (let i = 0; i < 150 * density; i++) {
    const z = -1650 - rnd() * 4600;
    const x = (rnd() * 2 - 1) * (380 - z * 0.42);
    const w = 110 + rnd() * 190;
    if (Math.abs(x - 14) < w / 2 + 60) continue;
    tower(x, z, w, 110 + rnd() * 120, 20 + rnd() * rnd() * 1500 + (rnd() < 0.18 ? 800 : 0));
  }
  // One very tall spire closes the view.
  block(1, 20, -5200, 520, 420, DEEP, 1700, 0.25);
  block(0, 20, -5180, 760, 420, DEEP, 500, 0.7);
  add(seams[0], 8, 2100, 8, 20, 700, -4960);

  const mats = WALLS.map(([c, l, , power, tint, rough]) => hazy(new THREE.MeshStandardMaterial({ map: tex(c, true), emissiveMap: tex(l, true), emissive: 0xffffff, emissiveIntensity: power, color: tint, roughness: rough, metalness: rough < 0.3 ? 0.5 : 0, envMapIntensity: 0.7 })));
  by.forEach((g, i) => g.length && root.add(new THREE.Mesh(mergeGeometries(g), mats[i])));
  root.add(new THREE.Mesh(mergeGeometries(plain), hazy(new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.6, metalness: 0.3 }))));
  [[0.25, 2.6, 3.2], [3.4, 1.35, 0.35], [3.2, 0.35, 0.95]].forEach((c, i) => {
    const m = new THREE.MeshBasicMaterial({ toneMapped: false });
    m.color.setRGB(c[0], c[1], c[2]);
    root.add(new THREE.Mesh(mergeGeometries(seams[i]), hazy(m)));
  });

  // Bridges across the canyon with lit windows.
  const bridge = (y: number, z: number, x1: number, x2: number) => {
    const g = new THREE.BoxGeometry(x2 - x1, 26, 34).translate((x1 + x2) / 2, y, z);
    const uv = g.attributes.uv;
    const p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 420, p.getY(i) / 420 + 0.21);
    root.add(new THREE.Mesh(g, mats[1]));
    const t = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1, 5, 40).translate((x1 + x2) / 2, y + 15, z), hazy(new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.5, metalness: 0.4 })));
    root.add(t);
  };
  bridge(150, -1010, -420, 430);
  bridge(-40, -1500, -260, 300);
  bridge(360, -2100, -600, 600);

  // Big screens.
  const screens: [THREE.Mesh, number][] = [];
  const screen = (w: number, h: number, d: Parameters<typeof panel>[2], pow: number, x: number, y: number, z: number, ry: number) => {
    const p = panel(w, h, d, pow, 512 / w);
    hazy(p.mesh.material as THREE.MeshBasicMaterial, (sh) => {
      // Rows of small lamps, seen from close by.
      sh.fragmentShader = sh.fragmentShader.replace('outgoingLight = inAir', 'outgoingLight *= 0.86 + 0.14 * sin(vMapUv.y * 900.0);\noutgoingLight = inAir');
    });
    p.mesh.position.set(x, y, z);
    p.mesh.rotation.y = ry;
    root.add(p.mesh);
    const back = new THREE.Mesh(new THREE.BoxGeometry(w + 6, h + 6, 8).translate(0, 0, -4.6), hazy(new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 })));
    p.mesh.add(back);
    screens.push([p.mesh, pow]);
  };
  screen(150, 236, AD_EYE, 1.5, -170, 130, -1130, 0.3);
  screen(128, 200, AD_DRINK, 1.35, 205, 70, -1300, -0.42);
  screen(210, 105, AD_LINES, 1.3, -400, 70, -655, 0.1);
  screen(170, 266, AD_DRINK, 1.2, 440, 170, -724, -0.1);
  screen(260, 400, AD_EYE, 1.3, 330, 420, -2600, -0.2);

  // Flying traffic, in lanes along and across the canyon.
  const N = Math.round(210 * density);
  const body = mergeGeometries([new THREE.BoxGeometry(17, 3.6, 7.4), new THREE.CylinderGeometry(3.0, 3.9, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1.9, 1, 0.95).translate(-1, 2.8, 0), new THREE.BoxGeometry(5, 1.6, 9.6).translate(-5.5, -1, 0), new THREE.BoxGeometry(4, 1.6, 9.6).translate(5, -1, 0)].map((g) => g.toNonIndexed()));
  const cars = new THREE.InstancedMesh(body, hazy(new THREE.MeshStandardMaterial({ color: 0x22272e, roughness: 0.25, metalness: 0.7 })), N);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.9, 6.4).translate(8.7, 0.2, 0), hazy(new THREE.MeshBasicMaterial({ toneMapped: false, color: new THREE.Color(9, 8.2, 7) })), N);
  const tail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.8, 6.8).translate(-8.7, 0.3, 0), hazy(new THREE.MeshBasicMaterial({ toneMapped: false, color: new THREE.Color(8, 0.5, 0.35) })), N);
  const under = new THREE.InstancedMesh(new THREE.BoxGeometry(10, 0.3, 4).translate(0, -2, 0), hazy(new THREE.MeshBasicMaterial({ toneMapped: false, color: new THREE.Color(0.4, 2.2, 3) })), N);
  const lanes = Array.from({ length: N }, (_, i) => {
    const along = i % 3 !== 0;
    const dir = i % 2 ? 1 : -1;
    const lane = Math.floor(rnd() * 4);
    return along
      ? { along, dir, a: rnd(), v: 0.00028 + rnd() * 0.00012, x: 14 + dir * (16 + (lane % 2) * 13), y: -40 + lane * 58 + rnd() * 6, z: 0 }
      : { along, dir, a: rnd(), v: 0.0006 + rnd() * 0.0003, x: 0, y: [-70, 88, 170, 240][lane] + rnd() * 6, z: [-420, -600, -940, -1900][Math.floor(rnd() * 4)] + dir * 14 };
  });
  const o = new THREE.Object3D();
  for (const m of [cars, head, tail, under]) {
    m.frustumCulled = false;
    root.add(m);
  }

  // A giant figure of light turning slowly over the canyon: the fighter's own head, drawn as a hologram.
  const time = { value: 0 };
  const holo = new THREE.Group();
  holo.position.set(10, 34, -760);
  root.add(holo);
  void loadHuman().then(() => {
    const parts = bodyParts();
    if (!parts.length) return;
    const box = new THREE.Box3();
    for (const g of parts) { g.computeBoundingBox(); box.union(g.boundingBox as THREE.Box3); }
    const tall = box.max.y - box.min.y;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, uniforms: { uT: time },
      vertexShader: 'uniform float uT; varying vec3 vN, vV; varying float vY; void main(){ vec3 p = position; vec4 w = modelMatrix * vec4(p, 1.0); w.x += 5.0 * step(0.985, fract(sin(floor(w.y * 0.09) * 91.7 + floor(uT * 9.0)) * 437.5)) ; vY = w.y; vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uT; varying vec3 vN, vV; varying float vY; void main(){ vec3 n = normalize(vN); float f = pow(1.0 - abs(dot(n, normalize(vV))), 1.6); float line = 0.55 + 0.45 * sin(vY * 1.5 - uT * 5.0);
        float l = max(dot(n, normalize(vec3(-0.6, 0.5, 0.6))), 0.0); vec3 c = mix(vec3(0.05, 0.75, 1.0), vec3(1.0, 0.25, 0.65), smoothstep(-0.7, 0.8, n.x)); float sweep = exp(-pow((vY - 40.0 - 260.0 * fract(uT * 0.09)) * 0.06, 2.0));
        gl_FragColor = vec4(c * (f * 1.25 + l * l * 0.55 + 0.04 + sweep * 0.5) * line * smoothstep(-15.0, 60.0, vY), 1.0); }`,
    });
    const solid = new THREE.ShaderMaterial({ colorWrite: false, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }' });
    const k = 640 / tall;
    for (const g of parts) for (const mm of [solid, m]) {
      const o3 = new THREE.Mesh(g, mm);
      o3.scale.setScalar(k);
      o3.position.set(0, -(box.max.y - tall * 0.245) * k, 0);
      o3.renderOrder = mm === solid ? 3 : 4;
      holo.add(o3);
    }
  });

  // The street far below shows only as light in the haze.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 7000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${AIR} varying vec3 vW; void main(){ gl_FragColor = vec4(inAir(vec3(0.5, 0.25, 0.12), vW, cameraPosition), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  ground.position.set(0, -1100, -3000);
  root.add(ground);

  return {
    root,
    update(t) {
      time.value = t / 60;
      holo.rotation.y = -0.35 + Math.sin(t * 0.0032) * 0.75;
      lanes.forEach((l, i) => {
        const k = (l.a + t * l.v * 1) % 1;
        if (l.along) {
          const z = l.dir > 0 ? -5000 + k * 4900 : -100 - k * 4900;
          o.position.set(l.x, l.y + Math.sin(t * 0.01 + i) * 1.5, z);
          o.rotation.set(0, l.dir > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
        } else {
          o.position.set((l.dir > 0 ? k * 2 - 1 : 1 - k * 2) * 1100, l.y + Math.sin(t * 0.012 + i) * 1.5, l.z);
          o.rotation.set(0, l.dir > 0 ? 0 : Math.PI, 0);
        }
        o.updateMatrix();
        for (const m of [cars, head, tail, under]) m.setMatrixAt(i, o.matrix);
      });
      for (const m of [cars, head, tail, under]) m.instanceMatrix.needsUpdate = true;
      screens.forEach(([m, p], i) => (m.material as THREE.MeshBasicMaterial).color.setScalar(p * (0.93 + 0.07 * Math.sin(t * 0.021 + i * 2))));
    },
  };
}
