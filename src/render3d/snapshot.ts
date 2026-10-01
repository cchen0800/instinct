// 3D fighters inside 2D screens: menus, HUD portraits and the edge-of-screen bubbles.
// It reads the 2D canvas's current transform (world units to device pixels, y up), renders the
// fighter into that box with a flat camera on a shared off-screen WebGL canvas, and pastes the
// image back. So any code that drew a 2D fighter can draw the 3D one with no layout changes, and
// clipping (round portraits) still works.
import * as THREE from 'three';
import type { Fighter } from '../sim/fighter.ts';
import { type DrawOpts, drawFighter } from '../render/fighter-draw.ts';
import { FighterView } from './fighter-view.ts';
import { loadModels } from './models.ts';
import { studioEnv } from './env.ts';

/** Largest image one snapshot renders, in device pixels per side. */
const MAX = 2048;

interface Shared {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.OrthographicCamera;
  w: number;
  h: number;
}

let shared: Shared | null | undefined;
/** One view per character and palette, reused by every fighter that looks the same. */
const views = new Map<string, FighterView>();

function init(): Shared | null {
  try {
    loadModels();
    const canvas = document.createElement('canvas');
    const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
    gl.setClearColor(0x000000, 0);
    gl.setPixelRatio(1);
    const scene = new THREE.Scene();
    scene.environment = studioEnv(gl);
    scene.environmentIntensity = 0.6;
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x30283a, 1.2));
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    key.position.set(-60, 140, 160);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 2.4);
    rim.position.set(80, 60, -160);
    scene.add(rim);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 600);
    cam.position.set(0, 0, 300);
    return { gl, scene, cam, w: 0, h: 0 };
  } catch {
    return null;
  }
}

function viewFor(s: Shared, f: Fighter): FighterView {
  const key = `${f.char.id}:${f.char.palettes.indexOf(f.palette)}`;
  let v = views.get(key);
  if (!v) {
    v = new FighterView(f);
    views.set(key, v);
    s.scene.add(v.root);
  }
  v.bind(f);
  return v;
}

/** Draw a fighter in 3D using the context's current world transform. Returns false if 3D is unavailable. */
export function drawFighter3D(ctx: CanvasRenderingContext2D, f: Fighter, o: DrawOpts): boolean {
  if (shared === undefined) shared = init();
  const s = shared;
  if (!s) return false;
  const T = ctx.getTransform();
  const a = T.a;
  const d = T.d;
  if (a <= 0 || d >= 0 || Math.abs(T.b) > 1e-6 || Math.abs(T.c) > 1e-6) return false;
  // World box around the fighter, roomy enough for swords, kicks and victory poses.
  const H = f.attrs.height;
  const reach = H * 1.15 + f.char.rig.weapon;
  let wx0 = f.x - reach;
  let wx1 = f.x + reach;
  let wy0 = f.y - H * 0.35;
  let wy1 = f.y + H * 1.6;
  // Keep only the part that lands on the canvas.
  const cw = ctx.canvas.width;
  const chh = ctx.canvas.height;
  const toWX = (px: number) => (px - T.e) / a;
  const toWY = (py: number) => (py - T.f) / d;
  wx0 = Math.max(wx0, toWX(0));
  wx1 = Math.min(wx1, toWX(cw));
  wy1 = Math.min(wy1, toWY(0));
  wy0 = Math.max(wy0, toWY(chh));
  if (wx1 <= wx0 || wy1 <= wy0) return true;
  const px0 = a * wx0 + T.e;
  const py0 = d * wy1 + T.f;
  const pw = Math.min(MAX, Math.ceil(a * (wx1 - wx0)));
  const ph = Math.min(MAX, Math.ceil(-d * (wy1 - wy0)));
  if (pw < 2 || ph < 2) return true;

  // Grow the shared canvas when needed, then draw into its top-left corner.
  if (pw > s.w || ph > s.h) {
    s.w = Math.max(s.w, pw);
    s.h = Math.max(s.h, ph);
    s.gl.setSize(s.w, s.h, false);
  }
  const v = viewFor(s, f);
  for (const other of views.values()) other.root.visible = false;
  v.update(o.time, o.tint);
  s.cam.left = wx0;
  s.cam.right = wx0 + pw / a;
  s.cam.top = wy1;
  s.cam.bottom = wy1 - ph / -d;
  s.cam.updateProjectionMatrix();
  s.gl.setScissorTest(true);
  s.gl.setViewport(0, s.h - ph, pw, ph);
  s.gl.setScissor(0, s.h - ph, pw, ph);
  s.gl.clear();
  s.gl.render(s.scene, s.cam);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.drawImage(s.gl.domElement, 0, 0, pw, ph, Math.floor(px0), Math.floor(py0), pw, ph);
  ctx.restore();
  return true;
}

const headTmp = new THREE.Vector3();

/**
 * A head-and-shoulders portrait filling the square of side 2R around screen point (cx, cy),
 * in CSS pixels. The camera aims at the model's real head, since 3D heads are not the size the
 * old 2D drawings had. Returns false if 3D is unavailable.
 */
export function drawPortrait3D(ctx: CanvasRenderingContext2D, f: Fighter, cx: number, cy: number, R: number, dpr: number, t: number): boolean {
  if (shared === undefined) shared = init();
  const s = shared;
  if (!s) return false;
  const side = Math.min(MAX, Math.ceil(R * 2 * dpr));
  if (side > s.w || side > s.h) {
    s.w = Math.max(s.w, side);
    s.h = Math.max(s.h, side);
    s.gl.setSize(s.w, s.h, false);
  }
  const v = viewFor(s, f);
  for (const other of views.values()) other.root.visible = false;
  v.update(t);
  const h = v.headPos(headTmp);
  const half = f.attrs.height * 0.17;
  // Center a little below and in front of the head, so the face and shoulders show.
  const x = h.x + f.facing * half * 0.15;
  const y = h.y - half * 0.35;
  s.cam.left = x - half;
  s.cam.right = x + half;
  s.cam.top = y + half;
  s.cam.bottom = y - half;
  s.cam.updateProjectionMatrix();
  s.gl.setScissorTest(true);
  s.gl.setViewport(0, s.h - side, side, side);
  s.gl.setScissor(0, s.h - side, side, side);
  s.gl.clear();
  s.gl.render(s.scene, s.cam);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(s.gl.domElement, 0, 0, side, side, Math.round((cx - R) * dpr), Math.round((cy - R) * dpr), side, side);
  ctx.restore();
  return true;
}

/** Draw in 3D when possible, otherwise fall back to the 2D drawing. */
export function drawFighterAny(ctx: CanvasRenderingContext2D, f: Fighter, o: DrawOpts): void {
  if (!drawFighter3D(ctx, f, o)) drawFighter(ctx, f, o);
}
