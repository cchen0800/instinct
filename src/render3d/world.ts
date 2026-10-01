// The 3D view of a match: stage, fighters and background, drawn with Three.js on a canvas behind
// the 2D canvas. The 2D canvas still draws effects, projectiles and the HUD on top, so the 3D camera
// must line up exactly with the 2D camera on the plane z = 0, where the game is played.
import * as THREE from 'three';
import type { Match } from '../sim/match.ts';
import type { Camera } from '../render/camera.ts';
import { buildBackdrop, type Backdrop } from './backdrop.ts';
import { FighterView } from './fighter-view.ts';
import { loadModels } from './models.ts';
import { studioEnv } from './env.ts';
import { buildStage, type StageMeshes } from './stage-mesh.ts';

/** Vertical field of view. Narrow, like Smash, so the stage looks flat-on with a little depth. */
const FOV = 24;

export class World3D {
  readonly canvas: HTMLCanvasElement;
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 5, 4000);
  private key: THREE.DirectionalLight;
  private match: Match | null = null;
  private stage: StageMeshes | null = null;
  private backdrop: Backdrop | null = null;
  private views: FighterView[] = [];

  constructor(under: HTMLCanvasElement) {
    loadModels();
    (globalThis as unknown as { __world: World3D }).__world = this;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'world3d';
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:none;';
    under.parentElement?.insertBefore(this.canvas, under);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.environment = studioEnv(this.gl);
    this.scene.environmentIntensity = 0.6;

    // Lighting: a warm key from the upper front, a cool rim from behind, soft sky fill.
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x30283a, 1.1));
    this.key = new THREE.DirectionalLight(0xfff1e0, 2.6);
    this.key.position.set(-60, 140, 160);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -130;
    sc.right = 130;
    sc.top = 110;
    sc.bottom = -60;
    sc.near = 10;
    sc.far = 500;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.4;
    this.scene.add(this.key);
    this.scene.add(this.key.target);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 2.2);
    rim.position.set(80, 60, -160);
    this.scene.add(rim);
  }

  resize(w: number, h: number, dpr: number): void {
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
    for (const v of this.views) this.scene.remove(v.root);
    if (this.stage) this.scene.remove(this.stage.root);
    if (this.backdrop) this.scene.remove(this.backdrop.root);
    this.stage = buildStage(m.stage.def);
    this.scene.add(this.stage.root);
    this.backdrop = buildBackdrop(m.stage.def.theme, this.scene);
    this.scene.add(this.backdrop.root);
    this.views = m.fighters.map((f) => new FighterView(f));
    for (const v of this.views) this.scene.add(v.root);
  }

  render(m: Match, cam: Camera, w: number, h: number, t: number): void {
    if (this.match !== m) this.setMatch(m);
    this.stage?.update(m);
    this.backdrop?.update(t);
    for (const v of this.views) v.update(t);

    // Line up with the 2D camera: at z = 0 the view is h / zoom units tall, centered where the 2D view is.
    const cx = cam.x - cam.sx / cam.zoom;
    const cy = cam.y + cam.sy / cam.zoom;
    const dist = h / cam.zoom / 2 / Math.tan((FOV * Math.PI) / 360);
    this.camera.position.set(cx, cy, dist);
    this.camera.lookAt(cx, cy, 0);
    this.camera.far = dist + 3000;
    // Haze starts behind the stage, so only the far scenery fades.
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = dist + 150;
      fog.far = dist + 2300;
    }
    this.camera.updateProjectionMatrix();
    this.key.target.position.set(cx, 0, 0);
    this.key.position.set(cx - 60, 140, 160);
    this.gl.render(this.scene, this.camera);
  }
}
