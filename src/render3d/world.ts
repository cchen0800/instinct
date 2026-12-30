// The 3D view of a match: stage, fighters and background, drawn with Three.js on a canvas behind
// the 2D canvas. The 2D canvas still draws effects, projectiles and the HUD on top, so the 3D camera
// must line up exactly with the 2D camera on the plane z = 0, where the game is played.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { Camera } from '../render/camera.ts';
import { buildBackdrop, type Backdrop } from './backdrop.ts';
import { FighterView } from './fighter-view.ts';
import { AsciiPass } from './ascii.ts';
import { flatLights, flatRenderer, inLetters, isAscii, isReal, look, moodOf, skyLight, softDot } from './flat.ts';
import provingUrl from '../assets/bg/proving.jpg?url';
import finalUrl from '../assets/bg/final.jpg?url';
import skylineUrl from '../assets/bg/skyline.jpg?url';
import forgeUrl from '../assets/bg/forge.jpg?url';

/**
 * The photo behind each stage in the 3D look (Chris, 2026-12-22: "actual photos", the cloud
 * pictures from his Jarvis screensavers). The Training Arena keeps its measuring grid.
 */
const PHOTOS: Record<string, string> = { proving: provingUrl, final: finalUrl, skyline: skylineUrl, forge: forgeUrl };
/** How bright the photo is drawn. Under 1 keeps it behind the fighters, so they stand out. */
const PHOTO_LIGHT = 0.5;
const photoCache = new Map<string, THREE.Texture>();

function photo(id: string): THREE.Texture | null {
  const url = PHOTOS[id];
  if (!url) return null;
  let t = photoCache.get(id);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    photoCache.set(id, t);
  }
  return t;
}
import { buildStage, type StageMeshes } from './stage-mesh.ts';

/** Vertical field of view. Narrow, like Smash, so the stage looks flat-on with a little depth. */
const FOV = 14;

let blobTex: THREE.CanvasTexture | null = null;

export class World3D {
  readonly canvas: HTMLCanvasElement;
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 5, 4000);
  private key!: THREE.DirectionalLight & { all?: THREE.Object3D[] };
  /** The look the scene was last built for. A change rebuilds every material and light. */
  private built = 0;
  /** Lifelike look: a soft dark patch under each fighter, where the body blocks the sky. */
  private blobs: THREE.Mesh[] = [];
  private match: Match | null = null;
  private stage: StageMeshes | null = null;
  private backdrop: Backdrop | null = null;
  private views: FighterView[] = [];
  /** Letters look: turns the drawn scene into rows of letters. */
  private ascii = new AsciiPass();
  /** Letters look: the small picture of sparks and shots, as the graphics card sees it. */
  private fxTex: THREE.CanvasTexture | null = null;
  private tint = new THREE.Color(1, 1, 1);
  /** 3D look: the photo behind this stage, or null. */
  private photo: THREE.Texture | null = null;
  private seed = 0;
  private dpr = 1;

  constructor(under: HTMLCanvasElement) {
    (globalThis as unknown as { __world: World3D }).__world = this;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'world3d';
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:none;';
    under.parentElement?.insertBefore(this.canvas, under);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    flatRenderer(this.gl);
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;

  }

  /** Lights and renderer settings for the look in use and this stage's time of day. */
  private setLights(theme: Parameters<typeof flatLights>[1]): void {
    for (const o of this.key?.all ?? []) this.scene.remove(o);
    flatRenderer(this.gl);
    this.key = flatLights(this.scene, theme);
    skyLight(this.gl, this.scene, theme);
    this.key.castShadow = true;
    // One sharp shadow picture covers the whole stage.
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -130;
    sc.right = 130;
    sc.top = 110;
    sc.bottom = -60;
    sc.near = 10;
    sc.far = 500;
    sc.updateProjectionMatrix();
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.4;
    this.key.shadow.radius = isReal() ? 3.5 : 1;
  }

  resize(w: number, h: number, dpr: number): void {
    this.dpr = dpr;
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  show(on: boolean): void {
    this.canvas.style.display = on ? 'block' : 'none';
  }

  private setMatch(m: Match): void {
    this.match = m;
    this.built = look.version;
    // A stage with a photo behind it gets even, neutral light: the photo sets the mood, and a warm
    // sunset light washed pale fighters out to pink.
    this.setLights(look.mode === 'real' && PHOTOS[m.stage.def.id] ? 'menu' : m.stage.def.theme);
    for (const v of this.views) this.scene.remove(v.root);
    for (const b of this.blobs) this.scene.remove(b);
    this.blobs = [];
    if (this.stage) this.scene.remove(this.stage.root);
    if (this.backdrop) this.scene.remove(this.backdrop.root);
    this.stage = buildStage(m.stage.def);
    this.scene.add(this.stage.root);
    this.backdrop = buildBackdrop(m.stage.def.theme, this.scene);
    this.scene.add(this.backdrop.root);
    this.photo = null;
    this.scene.backgroundIntensity = 1;
    if (look.mode === 'real') {
      this.photo = photo(m.stage.def.id);
      if (this.photo) {
        // The photo replaces the drawn sky and far scenery. It is drawn darker than the fighters.
        this.backdrop.root.visible = false;
        this.scene.background = this.photo;
        this.scene.backgroundIntensity = PHOTO_LIGHT;
        this.scene.fog = null;
        // Against a photo the pastel stage looked like plastic. Dark slate stone sits better and
        // leaves the fighters as the brightest things on screen.
        const slate = new THREE.Color();
        this.stage.root.traverse((o) => {
          const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
          for (const one of Array.isArray(mat) ? mat : mat ? [mat] : []) {
            const c = (one as { color?: THREE.Color }).color;
            if (!c) continue;
            const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
            c.lerp(slate.setRGB(l * 0.9, l * 0.95, l * 1.08), 0.72).multiplyScalar(0.6);
          }
        });
      }
    }
    if (isAscii()) {
      // Letters look: no sky or far scenery. Empty space shows the field of symbols instead.
      this.backdrop.root.visible = false;
      this.scene.background = null;
      this.scene.fog = null;
      // The stage turns grey and a step darker, so the fighters stand out as the bright things.
      const grey = new THREE.Color();
      this.stage.root.traverse((o) => {
        const mat = (o as THREE.Mesh).material as (THREE.Material & { color?: THREE.Color; emissive?: THREE.Color }) | THREE.Material[] | undefined;
        for (const one of Array.isArray(mat) ? mat : mat ? [mat] : []) {
          const c = (one as { color?: THREE.Color }).color;
          if (!c) continue;
          const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
          c.lerp(grey.setScalar(l), 0.85).multiplyScalar(0.3);
          (one as { emissive?: THREE.Color }).emissive?.multiplyScalar(0.3);
        }
      });
      this.tint.set(moodOf(m.stage.def.theme).rim);
      this.seed = [...m.stage.def.id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 97;
    }
    this.views = m.fighters.map((f) => Object.assign(new FighterView(f), { live: true }));
    for (const v of this.views) this.scene.add(v.root);
    if (isReal()) {
      blobTex ??= softDot(64, 0.15);
      for (let i = 0; i < m.fighters.length; i++) {
        const g = new THREE.PlaneGeometry(1, 1);
        g.rotateX(-Math.PI / 2);
        const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: blobTex, color: 0x1a1420, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false }));
        b.renderOrder = 2;
        this.blobs.push(b);
        this.scene.add(b);
      }
    }
  }

  /** Put each fighter's soft ground shadow on the surface below its feet. It fades with height. */
  private placeBlobs(m: Match): void {
    m.fighters.forEach((f, i) => {
      const b = this.blobs[i];
      if (!b) return;
      let ground = -Infinity;
      for (const s of m.stage.def.solids) if (f.x >= s.x1 && f.x <= s.x2 && s.top <= f.y + 1.5 && s.top > ground) ground = s.top;
      for (const p of m.stage.plats) if (f.x >= p.x1 && f.x <= p.x2 && p.y <= f.y + 1.5 && p.y > ground) ground = p.y;
      const up = f.y - ground;
      b.visible = f.state !== 'dead' && ground > -Infinity && up < 60;
      if (!b.visible) return;
      const k = Math.max(0, 1 - up / 60);
      const w = f.attrs.width * (2.4 + (1 - k) * 1.2);
      b.position.set(f.x, ground + 0.06, 1.5);
      b.scale.set(w, 1, w * 1.5);
      (b.material as THREE.MeshBasicMaterial).opacity = 0.5 * k * k;
    });
  }

  /** Height of one letter cell in device pixels: about 150 rows of letters down the screen. */
  cellPx(h: number): number {
    return Math.max(6, Math.round((h * this.dpr) / 150));
  }

  /** Menus: the field of symbols alone, with no stage. `t` is in frames. */
  renderField(w: number, h: number, t: number): void {
    this.ascii.render(this.gl, null, null, { x: 0, y: 0, w: Math.round(w * this.dpr), h: Math.round(h * this.dpr), cell: this.cellPx(h), time: t / 60, bg: true, seed: 11 });
  }

  /**
   * Draw the match. In the Letters look, `fx` is a small picture of the sparks, trails and shots
   * (the 2D effects), which turn into bright symbols, and `dim` darkens the rest for a KO.
   */
  render(m: Match, cam: Camera, w: number, h: number, t: number, fx: HTMLCanvasElement | null = null, dim = 0): void {
    if (this.match !== m || this.built !== look.version) this.setMatch(m);
    if (this.blobs.length) this.placeBlobs(m);
    this.stage?.update(m);
    this.backdrop?.update(t);
    for (const v of this.views) v.update(t);

    // Line up with the 2D camera: at z = 0 the view is h / zoom units tall, centered where the 2D view is.
    const cx = cam.x - cam.sx / cam.zoom;
    const cy = cam.y + cam.sy / cam.zoom;
    const dist = h / cam.zoom / 2 / Math.tan((FOV * Math.PI) / 360);
    this.camera.position.set(cx, cy, dist);
    this.camera.lookAt(cx, cy, 0);
    this.camera.far = dist + 6000;
    // Haze starts behind the stage, so only the far scenery fades.
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = dist + 150;
      fog.far = dist + 3600;
    }
    this.camera.updateProjectionMatrix();
    this.key.target.position.set(cx, 0, 0);
    this.key.position.set(cx - 60, 140, 160);
    if (!isAscii()) {
      if (this.photo) {
        // Fill the screen with the photo without stretching it: cut the sides or the top and bottom.
        const k = w / h / (16 / 9);
        if (k >= 1) {
          this.photo.repeat.set(1, 1 / k);
          this.photo.offset.set(0, (1 - 1 / k) / 2);
        } else {
          this.photo.repeat.set(k, 1);
          this.photo.offset.set((1 - k) / 2, 0);
        }
      }
      // Fighters with the letter style are left out of the 3D picture and laid over it as letters.
      const shown = this.views.map((v) => v.root.visible);
      const lettered = this.views.map((v, i) => shown[i] && inLetters(m.fighters[i].char.id));
      this.views.forEach((v, i) => (v.root.visible = shown[i] && !lettered[i]));
      this.gl.render(this.scene, this.camera);
      if (lettered.some(Boolean)) {
        const bg = this.scene.background;
        this.scene.background = null;
        const blobSeen = this.blobs.map((b) => b.visible);
        for (const b of this.blobs) b.visible = false;
        if (this.stage) this.stage.root.visible = false;
        if (this.backdrop) this.backdrop.root.visible = false;
        this.views.forEach((v, i) => (v.root.visible = lettered[i]));
        this.ascii.render(this.gl, this.scene, this.camera, {
          x: 0,
          y: 0,
          w: Math.round(w * this.dpr),
          h: Math.round(h * this.dpr),
          cell: Math.max(6, Math.round((h * this.dpr) / 120)),
          time: t / 60,
          bg: false,
          over: true,
        });
        this.scene.background = bg;
        this.blobs.forEach((b, i) => (b.visible = blobSeen[i]));
        if (this.stage) this.stage.root.visible = true;
        if (this.backdrop) this.backdrop.root.visible = !this.photo;
      }
      this.views.forEach((v, i) => (v.root.visible = shown[i]));
      return;
    }
    if (fx) {
      if (!this.fxTex || this.fxTex.image !== fx) {
        this.fxTex?.dispose();
        this.fxTex = new THREE.CanvasTexture(fx);
        this.fxTex.minFilter = THREE.LinearFilter;
        this.fxTex.magFilter = THREE.LinearFilter;
        this.fxTex.generateMipmaps = false;
      }
      this.fxTex.needsUpdate = true;
    }
    // Which fighters are on show this frame (a KO'd or blinking one is not).
    const seen = this.views.map((v) => v.root.visible);
    this.ascii.render(this.gl, this.scene, this.camera, {
      x: 0,
      y: 0,
      w: Math.round(w * this.dpr),
      h: Math.round(h * this.dpr),
      cell: this.cellPx(h),
      time: t / 60,
      bg: true,
      seed: this.seed,
      tint: this.tint,
      fx: fx ? this.fxTex : null,
      dim,
    }, (fighters) => {
      if (this.stage) this.stage.root.visible = !fighters;
      for (const b of this.blobs) b.visible = false;
      this.views.forEach((v, i) => (v.root.visible = fighters && seen[i]));
    });
    if (this.stage) this.stage.root.visible = true;
    this.views.forEach((v, i) => (v.root.visible = seen[i]));
  }
}
