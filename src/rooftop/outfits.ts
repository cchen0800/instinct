// What the fighters from Chris's pictures (2026-12-26) are made of, and the things they hold.
// The shapes come from tools/rooftop/build_fighter.py. All pictures on them are painted by those tools.
import * as THREE from 'three';

type Textures = Record<string, THREE.Texture>;
type Std = THREE.MeshStandardMaterial;

const tiled = (t: THREE.Texture, n: number): THREE.Texture => {
  const c = t.clone();
  c.wrapS = c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(n, n);
  return c;
};

/** Woven cloth: a painted picture, the weave of scanned denim, and a soft sheen at the edges. */
export function clothOf(t: Textures, map: THREE.Texture | null, o: { color?: number; weave?: number; rough?: number; sheen?: number; bump?: number } = {}): Std {
  return new THREE.MeshPhysicalMaterial({
    map, color: o.color ?? 0xffffff, roughness: o.rough ?? 0.86, side: THREE.DoubleSide,
    normalMap: tiled(t.weave, o.weave ?? 16), normalScale: new THREE.Vector2(o.bump ?? 0.35, o.bump ?? 0.35),
    sheen: o.sheen ?? 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xaab4c8),
  });
}

/**
 * Loose cloth lags behind the body. `free` is a line of shader code from 0 (sewn on) to 1 (hanging free),
 * written with `uv`. HumanBody sets the drag from how the body moves.
 */
export function loose(m: Std, free: string, key: string): Std {
  const drag = { value: new THREE.Vector3() };
  m.userData.drag = drag;
  const first = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (sh, gl) => {
    first(sh, gl);
    sh.uniforms.uDrag = drag;
    sh.vertexShader = 'uniform vec3 uDrag;\n' + sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>\n{ float free = clamp(${free}, 0.0, 1.0); transformed += uDrag * free * free; }`);
  };
  m.customProgramCacheKey = () => 'loose-' + key;
  return m;
}

/** Clear plastic: almost nothing to see from the front, bright at its edges and where light strikes it. */
export function clearShell(tint = 0xffe9da): Std {
  const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.04, metalness: 0, transparent: true, opacity: 1, depthWrite: false, envMapIntensity: 1.7, specularIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float edge = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.6);
        float glint = clamp(max(max(totalSpecular.r, totalSpecular.g), totalSpecular.b), 0.0, 1.0);
        diffuseColor.a = clamp(0.05 + edge * 0.62 + glint * 0.75, 0.0, 0.92);
        outgoingLight = mix(outgoingLight, diffuse * vec3(1.05, 0.86, 0.74), edge * 0.7); }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'clear-shell';
  return m;
}

const plain = (color: number, roughness: number, metalness = 0, more: THREE.MeshPhysicalMaterialParameters = {}): Std =>
  new THREE.MeshPhysicalMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...more });

/** Smooth dark hair: a band of light lies across it, broken up by the strands. */
function hairOf(color: number): Std {
  const m = plain(color, 0.42);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vHair;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHair = uv;');
    sh.fragmentShader = `varying vec2 vHair; float hh(float p) { return fract(sin(p * 127.1) * 43758.5453); }
      float strand(float x) { float i = floor(x), f = fract(x); return mix(hh(i), hh(i + 1.0), f * f * (3.0 - 2.0 * f)); }\n` + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat st = strand(vHair.x * 90.0) * 0.6 + strand(vHair.x * 240.0) * 0.4; diffuseColor.rgb *= 0.55 + 0.9 * st;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(0.32 + 0.4 * st, 0.2, 0.9);');
  };
  m.customProgramCacheKey = () => 'long-hair';
  return m;
}

/** A pale face behind the glass, lit softly, so it can be read at fighting distance. */
function faceOf(map: THREE.Texture): Std {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, sheen: 0.2, sheenColor: new THREE.Color(0xffc8b4) });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(0.16, 0.13, 0.12);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'pale-face';
  return m;
}

export function novaMaterials(t: Textures): Record<string, Std> {
  const steel = plain(0x8d9198, 0.34, 0.85);
  return {
    skin: faceOf(t.skin),
    eyes: new THREE.MeshStandardMaterial({ map: t.eye, roughness: 0.15 }),
    brows: new THREE.MeshStandardMaterial({ map: t.brows, roughness: 0.8, transparent: true, depthWrite: false }),
    lashes: new THREE.MeshStandardMaterial({ map: t.lashes, roughness: 0.7, alphaTest: 0.25, side: THREE.DoubleSide }),
    hair: hairOf(0x1c1412),
    jacket: loose(clothOf(t, t.jacket), '(uv.y - 0.72) / 0.26', 'nova-jacket'),
    sleeves: loose(clothOf(t, t.sleeves), '(uv.y - 0.35) / 0.65', 'nova-sleeves'),
    trousers: clothOf(t, t.legs, { rough: 0.72, sheen: 0.15, bump: 0.05, weave: 10 }),
    armor: plain(0xffffff, 0.38, 0, { map: t.armor, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    pack: clothOf(t, t.pack, { rough: 0.6, bump: 0.2, weave: 9 }),
    tag: plain(0xffffff, 0.5, 0, { map: t.tag }),
    boots: plain(0xffffff, 0.5, 0, { map: t.boots }),
    gloves: plain(0x1b1c20, 0.55),
    dark: plain(0x24262b, 0.6),
    shell: plain(0x2b2d33, 0.36, 0.1, { clearcoat: 0.4, clearcoatRoughness: 0.3 }),
    steel,
    glass: clearShell(),
    rim: plain(0xffc9a8, 0.22, 0.25, { envMapIntensity: 1.6 }),
  };
}

// ---------------------------------------------------------------- things in the hand

/** Something held in the near hand. Its tip lies along +x, at the length the game's rules give it. */
export interface Held {
  root: THREE.Group;
  /** Once a step: how the hand moved, in the body's frame, for whatever hangs loose. */
  step?(dx: number, dy: number, angle: number): void;
  /** The far hand holds it too, this far along. */
  grip?: number;
  /** The angle at ease, when the fighter carries it another way than the game's own pose does. */
  rest?: number;
  /** Shown while a shot leaves it. */
  flash?: THREE.Object3D;
  /** The part the far hand holds while the blade is out (a sheath). */
  off?: THREE.Object3D;
  /** Blade out or put away. */
  draw?(on: boolean): void;
}

/** NOVA's sword: a thin black blade with one bright edge, a round guard, a yellow and black grip, loose red threads. */
export function novaSword(length: number): Held {
  const root = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    root.add(o);
    return o;
  };
  const black = plain(0x14151a, 0.26, 0.75);
  const edge = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, roughness: 0.18, metalness: 0.9, envMapIntensity: 1.6, emissive: 0x8fa2c4, emissiveIntensity: 0.25 });
  // Seen from the side, the blade is a long strip that bends up a little and narrows to a point.
  const blade = (lo: number, hi: number, thick: number): THREE.BufferGeometry => {
    const n = 28, v: number[] = [], ix: number[] = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n, x = 0.55 + (length - 0.55) * k, bend = -0.30 * Math.sin(k * Math.PI) * 0.6, w = k > 0.94 ? (1 - k) / 0.06 : 1;
      const a = bend + lo * w, b = bend + hi * w, z = thick * (0.4 + 0.6 * w);
      v.push(x, a, z, x, b, z, x, b, -z, x, a, -z);
      if (i) for (let q = 0; q < 4; q++) { const p = (i - 1) * 4, r = (q + 1) % 4; ix.push(p + q, p + 4 + q, p + r, p + r, p + 4 + q, p + 4 + r); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(ix);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  };
  black.side = edge.side = THREE.DoubleSide;
  add(blade(-0.06, 0.15, 0.055), black);
  add(blade(-0.13, -0.055, 0.035), edge);
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.09, 20).rotateZ(Math.PI / 2).translate(0.5, 0, 0), black);
  const grip = document.createElement('canvas');
  grip.width = 256;
  grip.height = 64;
  const c = grip.getContext('2d')!;
  c.fillStyle = '#17150f';
  c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#c9a53a';
  for (let i = 0; i < 9; i++) for (const y of [0, 32]) { c.beginPath(); c.moveTo(i * 28 + 4, y + 16); c.lineTo(i * 28 + 16, y + 5); c.lineTo(i * 28 + 28, y + 16); c.lineTo(i * 28 + 16, y + 27); c.fill(); }
  const wrap = new THREE.CanvasTexture(grip);
  wrap.colorSpace = THREE.SRGBColorSpace;
  wrap.rotation = Math.PI / 2;
  wrap.center.set(0.5, 0.5);
  add(new THREE.CylinderGeometry(0.15, 0.17, 2.0, 12).rotateZ(Math.PI / 2).translate(-0.42, 0, 0), new THREE.MeshStandardMaterial({ map: wrap, roughness: 0.7 }));
  add(new THREE.SphereGeometry(0.19, 10, 8).translate(-1.43, 0, 0), new THREE.MeshStandardMaterial({ color: 0xee7a34, roughness: 0.5 }));

  // Three threads: chains of points that hang from the pommel and trail behind it.
  const red = new THREE.MeshBasicMaterial({ color: 0xc93a1c, side: THREE.DoubleSide });
  const N = 9;
  const threads = [2.6, 3.3, 1.9].map((len, i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3));
    const ix: number[] = [];
    for (let k = 0; k < N; k++) ix.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    g.setIndex(ix);
    const mesh = new THREE.Mesh(g, red);
    mesh.frustumCulled = false;
    root.add(mesh);
    return { len, g, i, lag: Array.from({ length: N + 1 }, () => [0, 0]) };
  });
  let clock = 0;
  const step = (dx: number, dy: number, angle: number): void => {
    clock++;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    for (const t of threads) {
      const pos = t.g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k <= N; k++) {
        const u = k / N, q = t.lag[k];
        // Each point is pulled back by the hand's movement, more toward the free end, and settles again.
        q[0] = (q[0] - dx * 1.5 * u) * (0.80 + 0.12 * u);
        q[1] = (q[1] - dy * 1.5 * u) * (0.80 + 0.12 * u);
        const lim = t.len * u * 0.9, far = Math.hypot(q[0], q[1]);
        const c0 = far > lim ? lim / far : 1;
        const wx = q[0] * c0 + 0.22 * u * Math.sin(clock * 0.05 + t.i * 2 + u * 3.4);
        const wy = q[1] * c0 - t.len * u * (1 - 0.6 * Math.min(1, far / t.len));
        // The world's down, seen from the turned sword.
        const x = -1.4 + wx * ca + wy * sa, y = -wx * sa + wy * ca, z = 0.12 * (t.i - 1) + 0.15 * u * Math.sin(t.i * 3 + u * 5);
        pos.setXYZ(k * 2, x - 0.03, y, z);
        pos.setXYZ(k * 2 + 1, x + 0.03, y, z + 0.02);
      }
      pos.needsUpdate = true;
    }
  };
  step(0, 0, 0);
  return { root, step };
}

// ---------------------------------------------------------------- TWENTY, the cyborg soldier

/** Matte black paint over metal. A thin cold line of sky along its edges keeps him readable in front of dark walls. */
function armorOf(map: THREE.Texture | null, color = 0xffffff, rough = 0.7): Std {
  const m = new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: 0.12, envMapIntensity: 0.55, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float edge = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        outgoingLight += edge * vec3(0.20, 0.27, 0.27) + diffuseColor.rgb * 0.55; }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'matte-armor';
  return m;
}

/** A fighter who faces left is drawn mirrored. His number is painted on both sides of the sheet, so the other half reads right. */
function numbered(m: Std): Std {
  const first = m.onBeforeCompile.bind(m), mirror = { value: 0 };
  m.userData.mirror = mirror;
  m.onBeforeCompile = (sh, gl) => {
    first(sh, gl);
    sh.uniforms.uMirror = mirror;
    sh.fragmentShader = 'uniform float uMirror;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vec2(mix(vMapUv.x, 1.0 - vMapUv.x, uMirror), vMapUv.y));');
  };
  m.customProgramCacheKey = () => 'matte-armor-number';
  return m;
}

export function twentyMaterials(t: Textures): Record<string, Std> {
  const lamp = new THREE.MeshStandardMaterial({ color: 0xff3020, roughness: 0.3 });
  // The light must stay lit whatever glow the body is given, so it is part of the color itself.
  lamp.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += vec3(1.5, 0.05, 0.03);\n#include <opaque_fragment>'); };
  lamp.customProgramCacheKey = () => 'red-lamp';
  // The mask is what the eye finds first, so it never goes dark, even in shade.
  const bone = plain(0xffffff, 0.52, 0, { map: t.bone, clearcoat: 0.25, clearcoatRoughness: 0.45 });
  bone.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.26;\n#include <opaque_fragment>'); };
  bone.customProgramCacheKey = () => 'bone-mask';
  return {
    suit: armorOf(null, 0x1a2222, 0.78),
    suit2: armorOf(null, 0x151c1c, 0.85),
    plate: armorOf(t.plate),
    mark: numbered(armorOf(t.mark)),
    shell: armorOf(null, 0x1f2828, 0.55),
    strap: armorOf(null, 0x182020, 0.7),
    hose: armorOf(null, 0x222b2b, 0.55),
    hole: armorOf(null, 0x040506, 0.6),
    steel: plain(0x6f757b, 0.38, 0.85),
    chrome: plain(0xb9bec4, 0.2, 0.95),
    lens: plain(0x20262e, 0.06, 0.4, { clearcoat: 1 }),
    bone,
    red: lamp,
    skin: armorOf(null, 0x15171a, 0.72),
  };
}

/** TWENTY's rifle: stock, body, magazine, sight, a ribbed cover over the barrel. The hand is at 0, the muzzle at `length`. */
export function twentyRifle(length: number): Held {
  const root = new THREE.Group();
  const dark = armorOf(null, 0x12171a, 0.5), mid = armorOf(null, 0x1b2224, 0.55), steel = plain(0x565c62, 0.35, 0.85);
  const box = (x0: number, x1: number, y0: number, y1: number, z: number, m: THREE.Material, tilt = 0) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z);
    const o = new THREE.Mesh(g, m);
    o.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    o.rotation.z = tilt;
    o.castShadow = o.receiveShadow = true;
    root.add(o);
    return o;
  };
  const L = length;
  box(-0.9, 1.7, 0.18, 0.78, 0.42, dark);
  box(-0.22, 0.18, -0.85, 0.25, 0.34, mid, -0.28);
  box(0.95, 1.45, -1.15, 0.25, 0.32, mid, 0.16);
  box(1.7, L - 1.5, 0.22, 0.74, 0.46, mid);
  for (let x = 1.85; x < L - 1.6; x += 0.3) box(x, x + 0.15, 0.14, 0.86, 0.52, dark);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.6, 12).rotateZ(Math.PI / 2), steel);
  barrel.position.set(L - 0.8, 0.46, 0);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.55, 12).rotateZ(Math.PI / 2), dark);
  tip.position.set(L - 0.25, 0.46, 0);
  root.add(barrel, tip);
  box(-2.9, -0.9, 0.42, 0.62, 0.2, steel);
  box(-3.3, -2.0, -0.30, 0.66, 0.34, mid, 0.10);
  box(-3.42, -3.2, -0.5, 0.7, 0.36, dark);
  box(-0.4, 1.1, 0.78, 0.90, 0.24, steel);
  box(-0.1, 0.8, 0.90, 1.28, 0.3, dark);
  const red = new THREE.MeshBasicMaterial({ color: 0xff3a24 });
  const dot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.14), red);
  dot.position.set(0.83, 1.09, 0);
  root.add(dot);
  // The flash of a shot: two crossed cards of light that show for one or two steps.
  const flash = new THREE.Group();
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.8), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const star = new THREE.Shape();
  star.moveTo(0, 0.16);
  for (const [x, y] of [[0.5, 0.5], [0.9, 0.22], [2.3, 0], [0.9, -0.22], [0.5, -0.5], [0, -0.16]]) star.lineTo(x, y);
  for (const a of [0, Math.PI / 2, Math.PI / 4]) flash.add(new THREE.Mesh(new THREE.ShapeGeometry(star).rotateX(a), glow));
  flash.position.set(L + 0.05, 0.46, 0);
  flash.visible = false;
  root.add(flash);
  return { root, grip: 2.7, rest: -0.66, flash };
}
