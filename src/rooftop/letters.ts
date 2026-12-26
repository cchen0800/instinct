// GLYPH, the swordsman from Chris's picture (2026-12-26). His whole body is drawn in letters.
//
// The letters are sewn to the cloth: every surface is a grid of cells (tools/rooftop/glyph.py), and each cell shows one
// letter. A lit cell shows a heavy letter (N, #), a dark one a thin one (; :). The light comes from one fixed side, so a
// letter changes only when the cloth turns, and nothing flickers while he moves.
import * as THREE from 'three';
import { MONO, fonts } from '../render/fonts.ts';
import type { Held } from './outfits.ts';

type Std = THREE.MeshStandardMaterial;
/** From the darkest cell to the brightest. */
export const RAMP = ' :;=+sSZ#N';
const CW = 48, CH = 72;

let atlas: THREE.CanvasTexture | null = null, atlasFor = -1;
function sheet(): THREE.CanvasTexture {
  if (atlas && atlasFor === fonts.version) return atlas;
  const c = (atlas?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  c.width = CW * RAMP.length;
  c.height = CH;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, CH);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(CH * 1.14)}px ${MONO}`;
  // Capitals fill the cell from top to bottom, so the rows of the robe lie close together.
  [...RAMP].forEach((s, i) => {
    g.setTransform(0.86, 0, 0, 1, (i + 0.5) * CW, CH * 0.54);
    g.fillText(s, 0, 0);
  });
  g.resetTransform();
  if (!atlas) {
    atlas = new THREE.CanvasTexture(c);
    atlas.anisotropy = 8;
  }
  atlas.needsUpdate = true;
  atlasFor = fonts.version;
  return atlas;
}

interface Look {
  /** Makes all its letters heavier, or lighter when below zero. */
  lift?: number;
  gain?: number;
  /** How unevenly the letters are spread. */
  rough?: number;
  /** Size of a letter in game units: across, up. */
  size?: [number, number];
  /** Shader line from 0 to 1: how far this place hangs free and lags behind. See `loose` in outfits.ts. */
  free?: string;
  /** Shader line from 0 to 1: how much the surface has broken up into single letters with nothing behind them. */
  frayed?: string;
  /** Share of light on the side away from the light. */
  shade?: number;
}

/**
 * A surface of letters. The cell sits on the cloth, but the letter in it stands upright and faces the camera, so it
 * is never bent or stretched: he is a crowd of letters in the shape of a man.
 */
function letters(color: number, o: Look = {}, gone = { value: 0 }): Std {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide });
  const drag = { value: new THREE.Vector3() }, page = { value: sheet() };
  if (o.free) m.userData.drag = drag;
  m.userData.gone = gone;
  const n = (x: number) => x.toFixed(3);
  const [w, h] = o.size ?? [0.285, 0.42];
  m.onBeforeCompile = (sh) => {
    page.value = sheet();
    Object.assign(sh.uniforms, { uDrag: drag, uSheet: page, uGone: gone });
    sh.vertexShader = 'varying vec2 vCell; varying vec4 vClip;\nuniform vec3 uDrag;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = uv;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvClip = gl_Position;');
    if (o.free) sh.vertexShader = sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>\n{ float free = clamp(${o.free}, 0.0, 1.0); transformed += uDrag * free * free; }`);
    sh.fragmentShader = `varying vec2 vCell; varying vec4 vClip; uniform sampler2D uSheet; uniform float uGone; uniform mat4 projectionMatrix;
      float cellHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }\n` + sh.fragmentShader.replace('#include <opaque_fragment>', `
      { vec2 cell = floor(vCell), f = vCell - cell - 0.5;
        float h1 = cellHash(cell), h2 = cellHash(cell + 71.7);
        if (h2 < uGone) discard;
        vec2 dx = dFdx(vCell), dy = dFdy(vCell);
        // How far this pixel is from the middle of its cell, in pixels of the screen.
        float det = dx.x * dy.y - dx.y * dy.x;
        vec2 px = vec2(dy.y * f.x - dy.x * f.y, -dx.y * f.x + dx.x * f.y) / (abs(det) < 1e-7 ? 1e-7 : det);
        // Pixels for one game unit here.
        float ppu = projectionMatrix[1][1] / (max(vClip.w, 0.01) * max(abs(dFdy(vClip.y / vClip.w)), 1e-6));
        vec2 box = vec2(${n(w)}, ${n(h)}) * ppu;
        // Where the cloth is stretched the letters grow with it, so no hole opens.
        box *= clamp(sqrt(1.0 / max(abs(det), 1e-7)) / (0.37 * ppu), 1.0, 1.9);
        vec2 q = px / box + 0.5 + vec2((h2 - 0.5) * 0.12, (h1 - 0.5) * 0.24);
        vec3 nn = normalize(normal);
        float key = dot(nn, normalize(vec3(-0.80, 0.30, 0.52))) * 0.5 + 0.5;
        float lit = mix(${n(o.shade ?? 0.2)}, 1.0, smoothstep(0.34, 0.99, key));
        float v = clamp(lit * 0.98 + (h1 - 0.5) * ${n(o.rough ?? 0.2)} + ${n(o.lift ?? 0)}, 0.02, 0.999);
        float i = floor(v * ${RAMP.length}.0);
        vec2 g = vec2(1.0 / (box.x * ${RAMP.length}.0), 1.0 / box.y);
        float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
        float ink = inside * textureGrad(uSheet, vec2((i + clamp(q.x, 0.02, 0.98)) / ${RAMP.length}.0, q.y), vec2(g.x, 0.0), vec2(0.0, g.y)).r;
        // Small letters fade to an even grey, so nothing shimmers when he is far away.
        ink = mix(ink, 0.04 + 0.56 * v * v, 1.0 - smoothstep(3.0, 5.5, box.y));
        ${o.frayed ? `if (h2 * 0.8 + 0.15 < ${o.frayed} && ink < 0.35) discard;` : ''}
        float scene = clamp(dot(outgoingLight, vec3(0.33)), 0.0, 1.0);
        vec3 c = diffuse * (0.07 + 1.10 * v) * (0.82 + 0.30 * scene) * ${n(o.gain ?? 1.2)};
        outgoingLight = c * ink + diffuse * 0.012 + totalEmissiveRadiance * (0.25 + ink); }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'letters' + JSON.stringify(o);
  return m;
}

export function glyphMaterials(_t: unknown, outfit: 'A' | 'B' = 'A'): Record<string, Std> {
  // The second player's letters are pale amber. Red and blue trade places afterwards, so they are written the other way round.
  const w = outfit === 'B' ? 0x9cc9f2 : 0xf2f3f0, gone = { value: 0 };
  const l = (o: Look = {}) => letters(w, o, gone);
  return {
    robe: l({ free: '(uv.y - 14.0) / 16.0', frayed: '(vCell.y - 26.5) / 4.0' }),
    sleeve: l({ free: '(uv.y - 6.0) / 8.0', frayed: '(vCell.y - 10.5) / 4.0', rough: 0.4 }),
    edge: l({ lift: 0.22, gain: 1.3, frayed: '(vCell.y - 26.0) / 3.0' }),
    sash: l({ lift: 0.06, frayed: '(vCell.y - 4.0) / 4.0' }),
    straw: l({ rough: 1.15, lift: -0.22, size: [0.19, 0.27], shade: 0.42, gain: 0.85 }),
    rim: l({ lift: 0.9, gain: 1.6, rough: 0.05, size: [0.26, 0.30] }),
    under: l({ lift: -0.5 }),
    dark: l({ lift: -0.5 }),
    hand: l({ lift: 0.16, frayed: '0.4' }),
    foot: l({ lift: 0.1, frayed: '0.45' }),
    skin: l(),
  };
}

/** The cane sword: a plain stick until he draws. Then the near hand has a thin blade, and the far one keeps the sheath. */
export function glyphCane(length: number): Held {
  const root = new THREE.Group(), whole = new THREE.Group(), drawn = new THREE.Group(), off = new THREE.Group();
  const wood = letters(0xdcc4b8, { lift: 0.12, rough: 0.7, gain: 1.3, size: [0.24, 0.32] }), knot = letters(0xf2d23a, { lift: 0.5, gain: 1.5, size: [0.3, 0.4] });
  const steel = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.55, 1.6) });
  const stick = (x0: number, x1: number, r: number, m: THREE.Material, into: THREE.Group) => {
    const g = new THREE.CylinderGeometry(r, r, x1 - x0, 14, 1, false).rotateZ(-Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    // One row of letters after another along the stick.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * ((x1 - x0) / 0.34));
    const o = new THREE.Mesh(g, m);
    o.position.x = (x0 + x1) / 2;
    o.castShadow = true;
    into.add(o);
  };
  stick(-1.9, length, 0.21, wood, whole);
  stick(4.6, 5.0, 0.25, knot, whole);
  stick(-1.9, 0.9, 0.21, wood, drawn);
  const edge = new THREE.Shape();
  edge.moveTo(0.9, -0.13);
  for (const [x, y] of [[length - 0.7, -0.10], [length + 0.1, 0.10], [0.9, 0.13]]) edge.lineTo(x, y);
  drawn.add(new THREE.Mesh(new THREE.ExtrudeGeometry(edge, { depth: 0.06, bevelEnabled: false }).translate(0, 0, -0.03), steel));
  stick(-1.2, length - 1.6, 0.23, wood, off);
  root.add(whole, drawn);
  drawn.visible = off.visible = false;
  return {
    root, off, rest: -2.05,
    draw: (on) => {
      whole.visible = !on;
      drawn.visible = off.visible = on;
    },
  };
}
