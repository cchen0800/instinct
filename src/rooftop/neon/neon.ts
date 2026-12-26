// The futuristic city: puts together the deck, the canyon of towers, rain, light, the floor's
// reflection and the finish. world.ts owns the fighters and the camera.
import * as THREE from 'three';
import type { Match } from '../../sim/match.ts';
import type { StageDef } from '../../sim/stage.ts';
import type { Preset } from '../mode.ts';
import { nightSky, rain } from './air.ts';
import { type Canyon, buildCanyon } from './canyon.ts';
import { type Deck, buildDeck } from './deck.ts';
import { neonLoaded } from './load.ts';
import { Post } from './post.ts';

export class Neon {
  private gl: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private deck: Deck;
  private canyon: Canyon;
  private sky = nightSky();
  private wet: ReturnType<typeof rain>;
  lite(on: boolean): void {
    this.post.lite = on;
  }
  readonly post: Post;
  private cube = { value: null as THREE.CubeTexture | null };
  private mirrored = false;
  private turn = false;
  private preset: Preset;

  constructor(gl: THREE.WebGLRenderer, scene: THREE.Scene, preset: Preset, def: StageDef) {
    this.gl = gl;
    this.scene = scene;
    this.preset = preset;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.NoToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.info.autoReset = false;
    this.cube.value = new THREE.CubeTexture();
    // A black room stands in for the surroundings until they are photographed. It adds no light, but the
    // chip's programs are the same with and without the photo, so each is built once and not twice.
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new THREE.Scene()).texture;
    pm.dispose();
    this.deck = buildDeck(def, this.cube);
    this.canyon = buildCanyon(preset.density);
    this.wet = rain(Math.round(1500 * preset.particles));
    this.post = new Post(4);
    scene.add(this.sky, this.canyon.root, this.deck.root, this.wet.mesh);

    // The main light: a bank of white work lamps high on the left, in front of the fight. It casts the shadows.
    const key = new THREE.DirectionalLight('#ffecd8', 3.3);
    key.position.set(-120, 190, 150);
    key.castShadow = true;
    key.shadow.mapSize.set(preset.shadow, preset.shadow);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.1;
    key.shadow.radius = 2.6;
    Object.assign(key.shadow.camera, { left: -112, right: 112, top: 110, bottom: -80, near: 10, far: 520 });
    // Sign light from behind, a color on each side: it cuts the fighters out from the background.
    const teal = new THREE.DirectionalLight('#5cd4f5', 1.7);
    teal.position.set(-150, 70, -95);
    const rose = new THREE.DirectionalLight('#ff7d8e', 1.6);
    rose.position.set(150, 80, -85);
    const fill = new THREE.DirectionalLight('#8fb0d8', 0.55);
    fill.position.set(70, 30, 200);
    scene.add(new THREE.HemisphereLight('#5d86a0', '#5a3a40', 0.75));
    scene.add(key, key.target, teal, teal.target, rose, rose.target, fill, fill.target);
  }

  get ready(): boolean {
    return neonLoaded;
  }

  update(m: Match, t: number, cam: THREE.PerspectiveCamera): void {
    this.sky.position.copy(cam.position);
    this.canyon.update(t);
    this.deck.update(m, t);
    this.wet.time.value = t / 60;
    this.wet.eye.value.copy(cam.position);
  }

  /** Photograph the finished scene from the middle of the deck, once. Metal, glass and skin then mirror the real surroundings. */
  private surroundings(): void {
    while (!this.settle());
  }

  private photo: { rt: THREE.WebGLCubeRenderTarget; cc: THREE.CubeCamera; side: number } | null = null;
  /** One side of that photograph for each call, so the menu keeps moving. True when it is finished. */
  settle(): boolean {
    if (this.mirrored) return true;
    if (!this.photo) {
      const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      const cc = new THREE.CubeCamera(2, 9000, rt);
      cc.position.set(0, 16, 10);
      cc.coordinateSystem = this.gl.coordinateSystem;
      cc.updateCoordinateSystem();
      cc.updateMatrixWorld();
      this.photo = { rt, cc, side: 0 };
    }
    const { rt, cc } = this.photo;
    if (this.photo.side < 6) {
      const side = this.photo.side++;
      const was = this.gl.getRenderTarget();
      this.wet.mesh.visible = false;
      // The smaller copies are made from all six sides, so only after the last one.
      rt.texture.generateMipmaps = side === 5;
      this.gl.setRenderTarget(rt, side);
      this.gl.render(this.scene, cc.children[side] as THREE.PerspectiveCamera);
      this.gl.setRenderTarget(was);
      this.wet.mesh.visible = true;
      return false;
    }
    this.photo = null;
    this.mirrored = true;
    this.cube.value = rt.texture;
    const pm = new THREE.PMREMGenerator(this.gl);
    this.scene.environment = pm.fromCubemap(rt.texture).texture;
    this.scene.environmentIntensity = 1.5;
    pm.dispose();
    return true;
  }

  render(cam: THREE.PerspectiveCamera, focus: number, t: number, first = false): void {
    const gl = this.gl;
    gl.info.reset();
    if (!this.mirrored && first) this.surroundings();
    const s = gl.getDrawingBufferSize(new THREE.Vector2());
    this.post.resize(s.x, s.y, gl.getPixelRatio() > 1.5);
    // The floor's mirror picture is drawn for every second picture. It is blurred and rippled, so nobody sees it wait.
    if (first || (this.turn = !this.turn)) this.deck.floor.reflect(gl, this.scene, cam, s.x, s.y, 0.4, t / 60, [this.deck.below, this.deck.fine, this.wet.mesh]);
    gl.setRenderTarget(this.post.main);
    gl.clear();
    gl.render(this.scene, cam);
    this.post.finish(gl, cam, focus, t);
  }
}
