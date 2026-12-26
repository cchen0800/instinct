// Draws a match on the roof. It has the same job and the same place on the page as the original 3D
// view (render3d/world.ts) and reads the same match and camera. It never writes to either.
import { type FarBody, FarView, type Pane } from './flung.ts';
import { Glass } from './glass.ts';
import { Shields } from './shield.ts';
import { Slams } from './slam.ts';
import { LIGHT } from '../render/colors.ts';
import { type Backdrop, type Lens, LensView } from './lens.ts';
import { pace } from '../game/pace.ts';
import * as THREE from 'three';
import type { Camera } from '../render/camera.ts';
import { freezeShake } from '../render/shake.ts';
import { FighterView } from '../render3d/fighter-view.ts';
import { PocketBody } from '../render3d/pocket-body.ts';
import { RobBody } from '../render3d/rob-body.ts';
import { VesperBody } from '../render3d/vesper-body.ts';
import type { Fighter } from '../sim/fighter.ts';
import { Match } from '../sim/match.ts';
import { charById } from '../characters/index.ts';
import { knowledgeOf } from '../sim/ai/knowledge.ts';
import { type Joints, armLen, basePose, compileAnim, computeJoints, legLen, sampleAnim } from '../sim/rig.ts';
import type { SimEvent } from '../sim/types.ts';
import { type City, buildCity, buildSky } from './city.ts';
import { HumanBody, humanState, loadHuman, modelIds } from './human.ts';
import { type Rig, sunset } from './light.ts';
import { PRESETS, type Preset, rooftop } from './mode.ts';
import { Fantasy } from './fantasy/fantasy.ts';
import { Neon } from './neon/neon.ts';
import { Particles } from './particles.ts';
import { type Roof, buildRoof } from './roof.ts';
import { picturesComing } from './files.ts';
import { type Part, Warmup } from './warmup.ts';
import { stageById } from '../sim/stage.ts';

/** Wider than the original's 14 degrees, for depth between the layers of the city. */
const FOV = rooftop.city === 'fantasy' ? 32 : 22;
const BACKDROP: Record<typeof rooftop.city, Backdrop> = {
  fantasy: { top: [0.42, 0.62, 0.86], low: [0.16, 0.24, 0.14], exposure: 1.62 },
  neon: { top: [0.10, 0.12, 0.26], low: [0.03, 0.05, 0.09], exposure: 1.5 },
  la: { top: [0.62, 0.42, 0.40], low: [0.30, 0.18, 0.22], exposure: 1.3 },
};
/** Levels VESPER's light beam with each map's exposure. */
const LAMP_BOOST: Record<typeof rooftop.city, number> = { fantasy: 0.8, neon: 0.8, la: 1 };
const LIMBS = ['handN', 'handF', 'footN', 'footF'] as const;
const WHITE = new THREE.Color('#ffffff');
const CHARGE = new THREE.Color('#ffb060');

const SHARP = 'instinct.sharp';
/** Start at the sharpness this Mac last held, so a new map does not begin with a slow stretch. */
function startSharp(): number {
  if (/[?&](step|fixed)/.test(location.search)) return 1;
  try {
    return Math.min(1, Math.max(0.55, Number(localStorage.getItem(SHARP)) || 1));
  } catch {
    return 1;
  }
}

class Actor {
  /** Which body and which set of colors this is. */
  get key(): string {
    return this.f.char.id + (Math.max(0, this.f.char.palettes.indexOf(this.f.palette)) % 2);
  }
  readonly root = new THREE.Group();
  private human: HumanBody | null = null;
  private old: FighterView | null = null;
  /** A machine with a body of its own. */
  private lamp: VesperBody | RobBody | PocketBody | null = null;
  private blob: THREE.Mesh;
  readonly f: Fighter;
  lite = false;

  constructor(f: Fighter, blobTex: THREE.Texture) {
    this.f = f;
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x07060c, transparent: true, depthWrite: false, toneMapped: false }));
    this.blob.renderOrder = 2;
    this.root.add(this.blob);
  }

  update(m: Match, t: number): void {
    const f = this.f;
    // Blaze and the three custom fighters wear the new body once loaded. Vesper has its own lamp body. Anyone else, or a failed load, keeps the original.
    if (/^(vesper|talos|pocket)$/.test(f.char.id)) {
      if (!this.lamp) this.root.add((this.lamp = f.char.id === 'talos' ? new RobBody(f) : f.char.id === 'pocket' ? new PocketBody(f) : new VesperBody(f, LAMP_BOOST[rooftop.city])).root);
    } else {
      const state = humanState(f.char.id);
      if (state === 'ready') {
        if (!this.human) {
          this.human = new HumanBody(f);
          this.root.add(this.human.root);
          if (this.old) this.old.root.visible = false;
          if (this.old) this.root.remove(this.old.root);
          this.old = null;
        }
      } else if (!this.old && !this.human && state === 'fallback') {
        this.old = new FighterView(f);
        this.old.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
        this.root.add(this.old.root);
      }
    }
    // The nearest other fighter still in the match: the one to keep an eye on.
    let foe: Fighter | null = null;
    for (const o of m.fighters) if (o !== f && o.state !== 'dead' && (!foe || Math.abs(o.x - f.x) < Math.abs(foe.x - f.x))) foe = o;
    // The original body flickers while nothing can hit it. The lifelike one glows softly instead.
    const safe = f.isIntangible() && (f.invincible > 0 || f.state === 'respawn');
    const seen = f.state !== 'dead' && !f.offstage;
    if (this.old) this.old.update(t);
    if (this.lamp) {
      this.lamp.root.visible = seen;
      this.lamp.pulse = safe ? 0.5 + 0.5 * Math.sin(t * 0.16) : 0;
      if (seen) this.lamp.update(computeJoints(f.char.rig, f.ahead()), f.hitlag > 0 && f.pending ? WHITE : f.state === 'attack' && f.charging ? CHARGE : null, t);
    }
    if (this.human) {
      this.human.root.visible = seen;
      let tint: THREE.Color | null = null;
      if (f.hitlag > 0 && f.pending) tint = WHITE;
      if (f.state === 'attack' && f.charging) tint = CHARGE;
      this.human.pulse = safe ? 0.5 + 0.5 * Math.sin(t * 0.16) : 0;
      this.human.clothRounds = 2;
      if (seen) this.human.update(f.ahead(), tint, t, foe, m.fighters.some((o) => o !== f && o.state === 'dead'));
    }
    this.ground(m);
  }

  /** Free what only this fighter used. Shapes and pictures shared between fighters stay. */
  dispose(): void {
    this.human?.dispose();
    this.lamp?.dispose();
    this.blob.geometry.dispose();
    (this.blob.material as THREE.Material).dispose();
  }

  /** Put the cloth where this step left it. In-between pictures do that themselves, in show(). */
  drape(): void {
    this.human?.drape();
  }

  /** Remember this step's pose. */
  keep(): void {
    if (this.human?.root.visible) this.human.keep();
    else this.human?.forget();
    if (this.lamp?.root.visible) this.lamp.keep();
    else this.lamp?.forget();
  }

  /** Stand between the last two steps. The fighter's own place is already the in-between one. */
  show(m: Match, k: number): void {
    if (this.human?.root.visible) this.human.show(k);
    if (this.lamp?.root.visible) this.lamp.show(k);
    this.shiver(k);
    this.ground(m);
  }

  /** The shake of a hit. The shadow stays where it is. */
  private shiver(k: number): void {
    const [x, y] = freezeShake(this.f, k);
    this.root.position.set(x, y, 0);
  }

  /** The soft dark patch where feet meet concrete. It shrinks and fades as he rises. */
  private ground(m: Match): void {
    const f = this.f;
    let ground = -Infinity;
    for (const s of m.stage.def.solids) if (f.x >= s.x1 && f.x <= s.x2 && s.top <= f.y + 1.5) ground = Math.max(ground, s.top);
    for (const p of m.stage.plats) if (f.x >= p.x1 && f.x <= p.x2 && p.y <= f.y + 1.5) ground = Math.max(ground, p.y);
    const k = Math.min(1, 1 - (f.y - ground) / 46);
    this.blob.visible = f.state !== 'dead' && !f.offstage && k > 0;
    if (this.blob.visible) {
      this.blob.position.set(f.x - this.root.position.x, ground + 0.07 - this.root.position.y, 0);
      this.blob.scale.set(11 + (1 - k) * 5, 1, 7);
      (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.85 * k ** 1.5;
    }
  }

  /** One step of a body thrown at the screen: arms and legs wide, though the fight has let go of it. */
  sprawl(t: number): void {
    const r = this.f.char.rig, L = legLen(r), A = armLen(r), hip = L * 0.9, sh = hip + r.torso * 0.85;
    const p = sampleAnim(compileAnim(r, { keys: [{ f: 0, p: { hip: [0, hip], torso: -6, head: -10, armN: [A * 0.72, sh + A * 0.58], armF: [-A * 0.78, sh + A * 0.42], legN: [L * 0.52, L * 0.16], legF: [-L * 0.5, L * 0.08], rot: 0, sx: 1, sy: 1, face: 'hurt' } }] }, basePose(r)), 0);
    this.human?.update(p, null, t);
    this.human?.drape();
    this.lamp?.update(computeJoints(r, p), null, t);
  }

  /** The body of a fighter who is out, in its last pose, shown only while `draw` runs. */
  ghost(draw: () => void): void {
    const b = this.human?.root ?? this.lamp?.root ?? this.old?.root;
    if (!b) return;
    const was = b.visible;
    b.visible = true;
    draw();
    b.visible = was;
  }

  detail(close: boolean): void {
    this.human?.detail(close);
  }

  tips(): HumanBody['tips'] | null {
    return this.human?.tips ?? null;
  }
}

export class RooftopWorld {
  readonly canvas: HTMLCanvasElement;
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(FOV, 16 / 9, 20, 16000);
  private rig: Rig | null = null;
  private sky: THREE.Mesh | null = null;
  private city: City | null = null;
  private roof: Roof | null = null;
  /** The futuristic city. Null when the first version (?city=la) is asked for. */
  private neon: Neon | Fantasy | null = null;
  private match: Match | null = null;
  private actors: Actor[] = [];
  readonly fx = new Particles();
  private preset: Preset = PRESETS[rooftop.quality];
  private blobTex: THREE.Texture;

  constructor(under: HTMLCanvasElement) {
    // A test that moves the game by hand gets every body before the first step, so the same steps always draw the same.
    if (this.byHand) for (const id of modelIds) void loadHuman(id);
    // The neon city uses Blaze's body for the people in its shops and for the figure of light.
    else if (rooftop.city === 'neon') void loadHuman();
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'rooftop3d';
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:none;';
    under.parentElement?.insertBefore(this.canvas, under);
    this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: rooftop.city === 'la', powerPreference: 'high-performance' });
    this.fx.amount = this.preset.particles;
    this.scene.add(this.fx.mesh, this.fx.light, this.shields.root, this.slams.root);
    if (rooftop.city === 'neon') this.neon = new Neon(this.gl, this.scene, this.preset, stageById('skyline'));
    else if (rooftop.city === 'fantasy') this.neon = new Fantasy(this.gl, this.scene, this.preset, stageById('skyline'));
    else {
      this.sky = buildSky();
      this.rig = sunset(this.gl, this.scene, this.preset.shadow);
      Object.assign(this.rig.sun.shadow.camera, { left: -112, right: 112, top: 74, bottom: -58 });
      this.city = buildCity(this.preset.density);
      this.roof = buildRoof(stageById('skyline'));
      this.scene.add(this.roof.root, this.sky, this.city.root);
    }
    this.lens = new LensView(this.scene, BACKDROP[rooftop.city]);
    this.far = new FarView(BACKDROP[rooftop.city]);
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    this.blobTex = new THREE.CanvasTexture(c);
    this.warmup = new Warmup(this.gl);
    // Pictures live only on the graphics chip. If the system ever takes them back, start over.
    this.canvas.addEventListener('webglcontextrestored', () => location.reload());
    (globalThis as unknown as { __rooftop: RooftopWorld }).__rooftop = this;
  }

  /** A test page moves the game by hand (?step). Then everything is loaded and warmed up in one go. */
  private byHand = /[?&]step/.test(location.search);
  private warmup!: Warmup;

  /** The map's files and the bodies of the fighters in the match are here. */
  private get loaded(): boolean {
    if (picturesComing() || (this.neon && !this.neon.ready)) return false;
    if (this.byHand) return modelIds.every((id) => humanState(id) !== 'loading');
    return (rooftop.city !== 'neon' || humanState('blaze') !== 'loading') && !!this.match && this.match.fighters.every((f) => humanState(f.char.id) !== 'loading');
  }

  /** The picture can be shown, and the fight will run without a hitch. */
  get ready(): boolean {
    return this.byHand ? this.loaded : this.stage === 'done';
  }

  /** How far the map and its fighters are. Each picture asked for moves the work on by a few milliseconds. */
  private stage: 'load' | 'plan' | 'send' | 'build' | 'draw' | 'wait' | 'done' = 'load';
  /** Fighters whose pictures and programs the graphics chip already has: their name and their colors. */
  private known = new Set<string>();

  /** One small portion of getting ready. The menu's still picture covers the screen meanwhile. */
  private prepare(): void {
    if (this.stage === 'load') {
      this.warmup.work(this.cam, 8);
      if (this.loaded) this.stage = 'plan';
    }
    else if (this.stage === 'plan') {
      // What a CPU player knows about the moves is worked out once for each fighter. Better here than at the first step.
      for (const a of this.actors) knowledgeOf(a.f.char);
      // The bodies stand on the stage by now, so everything that will be drawn is in the scene.
      this.fx.prime();
      const to = this.neon ? this.neon.post.main : null;
      const parts: Part[] = [{ what: this.scene, to }, ...this.lens.parts(), ...this.far.parts(), ...this.glass.parts(), ...(this.neon?.post.parts() ?? [])];
      // The two side views draw the bodies to a picture of their own. On the Rooftop the main view goes straight to the screen.
      if (!to) for (const a of this.actors) parts.push({ what: a.root, to: this.aside });
      this.warmup.plan(parts, this.scene);
      this.warmup.planShadows(this.scene, this.scene, this.aside);
      this.stage = 'send';
    } else if (this.stage === 'send' && this.warmup.work(this.cam, 8)) this.stage = 'build';
    else if (this.stage === 'build' && this.warmup.built() && (!this.neon || this.neon.settle())) {
      this.warmUp();
      this.warmup.mark();
      this.stage = 'draw';
    } else if (this.stage === 'draw' && this.warmup.drawn()) {
      for (const a of this.actors) this.known.add(a.key);
      this.settle = 3;
      this.times.length = 0;
      this.stage = 'done';
    }
  }
  private aside = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });

  /** The other fighters are loaded and sent over while a menu is up, so picking one shows it at once. */
  private spare: { id: string; match: Match | null; at: number } | null = null;
  private spares: string[] = [...modelIds, 'vesper', 'talos', 'pocket'];
  private readonly kept: Actor[] = [];
  /** Pictures to wait before going on: someone who is choosing fighters gets the whole Mac. */
  private quiet = 45;
  private loadSpares(t: number): void {
    if (this.quiet-- > 0) return;
    const s = this.spare;
    if (!s) {
      const id = this.spares.shift();
      if (id && !(this.known.has(id + 0) && this.known.has(id + 1))) {
        void loadHuman(id);
        this.spare = { id, match: null, at: 0 };
      }
      return;
    }
    if (humanState(s.id) === 'loading') return;
    if (!s.match) {
      const char = charById(s.id);
      knowledgeOf(char);
      s.match = new Match({ stage: stageById('skyline'), players: [0, 1].map((i) => ({ char, palette: i, team: i, cpu: 0, name: '' })), stocks: 1, time: 0, teams: false, seed: 1 });
    } else if (s.at < 2) {
      // One body in each set of colors. They are kept, so the programs stay built.
      const a = new Actor(s.match.fighters[s.at++], this.blobTex);
      a.update(s.match, t);
      this.kept.push(a);
      const parts: Part[] = [{ what: a.root, to: this.neon ? this.neon.post.main : null }];
      if (!this.neon) parts.push({ what: a.root, to: this.aside });
      this.warmup.plan(parts, this.scene);
      this.warmup.planShadows(a.root, this.scene, this.aside);
    } else if (this.warmup.work(this.cam, 3) && this.warmup.built()) {
      this.known.add(s.id + 0).add(s.id + 1);
      this.spare = null;
    }
  }

  /** Facts for the speed test. */
  info(): Record<string, unknown> {
    const c = this.gl.getContext();
    const e = c.getExtension('WEBGL_debug_renderer_info');
    return { renderer: e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown', buffer: [c.drawingBufferWidth, c.drawingBufferHeight], calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, quality: rooftop.quality, sharp: +this.sharp.toFixed(2), lite: this.lite };
  }

  /** Share of the preset's sharpness in use. It drops when frames run late and climbs back when there is room. */
  private sharp = startSharp();
  private size: [number, number, number] = [1, 1, 1];
  private lastAt = 0;
  private times: number[] = [];
  private calm = 0;
  /** The shortest time between pictures seen so far: the screen's own rhythm. */
  private screen = 16.7;
  /** Set once lower sharpness was not enough. It stays until the page is opened again, so the field does not flicker. */
  private lite = false;
  /** Sharpness steps down only for the graphics chip's sake. These remember whether the last step down helped. */
  private bad = 0;
  private settle = 3;
  private wait = 4;
  private before = { sharp: 1, mean: 0 };
  private checking = 0;
  private trust = 0;
  private pace(): void {
    if (this.fixed) return;
    const now = performance.now();
    const ms = now - this.lastAt;
    this.lastAt = now;
    if (ms > 120) return; // the tab was hidden, or a loading hitch
    this.times.push(ms);
    if (this.times.length < (rooftop.menu ? 45 : 30)) return;
    const sorted = [...this.times].sort((a, b) => a - b);
    this.times.length = 0;
    this.screen = Math.min(this.screen, Math.max(6, sorted[sorted.length >> 2]));
    // The first moments of a match, and the one after a change of size, say nothing about the usual speed.
    if (this.settle > 0) {
      this.settle--;
      return;
    }
    // A quicker screen is worth some sharpness, but not too much: below 0.7 only 60 a second is asked for.
    const goal = this.sharp > 0.7 ? Math.min(16.7, this.screen) : 16.7;
    // How many frames came late. One hiccup counts once, however long it was.
    const late = sorted.filter((x) => x > goal * 1.35).length / sorted.length;
    if (this.trust > 0) this.trust--;
    const size = (k: number) => {
      this.sharp = Math.min(1, Math.max(0.55, k));
      this.settle = 1;
      this.calm = 0;
      this.resize(...this.size);
      try {
        localStorage.setItem(SHARP, this.sharp.toFixed(2));
      } catch {
        // Not saved: the next map finds its own sharpness again.
      }
    };
    const mean = sorted.reduce((x, y) => x + y, 0) / sorted.length;
    const helped = late <= 0.08 || mean < this.before.mean * 0.86;
    if (this.checking === 1) {
      this.checking = 0;
      if (!helped) {
        // One step made no difference. On a 60 Hz screen that proves little, so look at the smallest picture for a moment.
        this.checking = 2;
        size(0.55);
        return;
      }
    } else if (this.checking === 2) {
      this.checking = 0;
      if (!helped) {
        // The smallest picture is just as late: something else is slowing the Mac. Sharpness comes back.
        this.trust = 24;
        size(this.before.sharp);
        return;
      }
      if (late <= 0.03) {
        size(0.7);
        return;
      }
    }
    this.bad = late > 0.08 ? this.bad + 1 : 0;
    if (late > 0.08) this.calm = 0;
    // One bad moment is not a slow Mac: it takes two in a row, or one in which a third of the frames were late.
    if ((this.bad >= 2 || late > 0.33) && this.trust === 0) {
      this.bad = 0;
      if (this.sharp > 0.56) {
        this.before = { sharp: this.sharp, mean };
        this.checking = 1;
        this.wait = Math.min(24, this.wait * 2);
        size(this.sharp * (late > 0.33 ? 0.82 : 0.9));
      } else if (!this.lite) {
        this.lite = true;
        this.neon?.lite(true);
      }
    // Growing the picture costs a hitch, so it waits for a menu.
    } else if (rooftop.menu && late < 0.03 && this.sharp < 1 && ++this.calm >= this.wait) {
      this.wait = Math.max(4, this.wait - 2);
      size(this.sharp * 1.1);
    }
  }
  /** Tests that move the game by hand, or let it run without a limit, always draw at full sharpness. */
  private fixed = /[?&](step|fixed)/.test(location.search);

  resize(w: number, h: number, dpr: number): void {
    this.size = [w, h, dpr];
    // The picture never has more lines than the preset allows, whatever the screen.
    this.gl.setPixelRatio(Math.min(dpr, this.preset.lines / h) * this.sharp);
    this.gl.setSize(w, h, false);
  }

  show(on: boolean): void {
    this.canvas.style.display = on ? 'block' : 'none';
  }

  consume(m: Match, ev: readonly SimEvent[]): void {
    this.fx.consume(m, ev);
    if (this.match !== m) this.setMatch(m);
    this.shields.consume(m, ev);
    for (const e of ev) {
      const heavy = e.t === 'enter' || e.t === 'land' ? m.fighters[e.v].attrs.weight : 0;
      if (e.t === 'enter' && e.fx === 'slam') this.slams.add(e.x, e.y, heavy > 115 ? 1.35 : 1, LIGHT[m.fighters[e.v].char.id] ?? '#ffffff');
      else if (e.t === 'land' && e.hard) this.slams.add(e.x, e.y, heavy > 115 ? 0.55 : 0.32, '#000000');
    }
  }

  tick(m: Match): void {
    this.fx.tick(m);
    this.shields.tick(m);
    this.slams.tick();
  }

  private setMatch(m: Match): void {
    this.match = m;
    for (const a of this.actors) {
      this.scene.remove(a.root);
      a.dispose();
    }
    this.actors = m.fighters.map((f) => new Actor(f, this.blobTex));
    for (const a of this.actors) this.scene.add(a.root);
    this.shields.setMatch(m, (id) => LIGHT[id] ?? '#9fd0ff');
    this.slams.clear();
    this.fx.clear();
    this.warm = false;
    if (this.byHand) return;
    this.quiet = 45;
    for (const f of m.fighters) void loadHuman(f.char.id);
    if (this.stage !== 'done' || !this.actors.every((a) => this.known.has(a.key))) this.stage = 'load';
  }

  private warm = false;
  /** Build every shader and send every picture to the graphics card before the fight, so the first hit does not stutter. */
  private warmUp(): void {
    if (this.warm || !this.loaded) return;
    this.warm = true;
    this.fx.prime();
    const hidden: THREE.Object3D[] = [];
    const cut: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible && !/^(hair|hidden)/.test(o.name)) { hidden.push(o); o.visible = true; }
      // What lies outside the first view is sent too, or it would arrive in the middle of the fight.
      if (o.frustumCulled) { cut.push(o); o.frustumCulled = false; }
    });
    if (this.neon) this.neon.render(this.cam, 100, 0, true);
    else this.gl.render(this.scene, this.cam);
    if (this.actors[0]) this.lens.draw(this.gl, this.scene, this.actors[0].root, 0, 0, { i: 0, x: -9, y: -9, r: 0.01, k: 0 }, 1);
    if (this.actors[0]) this.far.draw(this.gl, this.scene, this.actors[0].root, 0, 0, { i: 0, x: -9, y: -9, size: 0.01, roll: 0, pitch: 0, yaw: 0, far: 72, k: 0, sprawl: false }, 1);
    this.glass.draw(this.gl, 2, 0.5, 0.5, '#ffffff');
    for (const o of hidden) o.visible = false;
    for (const o of cut) o.frustumCulled = true;
    this.settle = 3;
    this.times.length = 0;
    this.fx.clear();
  }

  /** Fist and foot places of fighter i, for the hit overlay test. */
  tips(i: number): HumanBody['tips'] | null {
    return this.actors[i]?.tips() ?? null;
  }

  /** The joints the original look draws for fighter i this step, for the joint-snap test. */
  drawnJoints(i: number): Joints {
    const f = this.actors[i].f;
    return computeJoints(f.char.rig, f.display);
  }

  /** Set by the renderer when pictures fall between game steps: the share of the way to the last step. */
  between: number | null = null;
  /** Windows on fighters who are out of the picture. The 2D renderer sets them and draws their rings. */
  lenses: Lens[] = [];
  private lens!: LensView;
  /** Bodies knocked out over the top, far off in the sky or against the screen. Set by the 2D renderer too. */
  flung: FarBody[] = [];
  pane: Pane | null = null;
  private glass = new Glass();
  private shields = new Shields();
  private slams = new Slams();
  private far!: FarView;
  /** The same for the bodies, which creep on while a finishing blow holds everything else still. */
  bodyPart = 1;
  /** Where the picture is between two ticks of the screen's own clock, from -1 to 0. Grass and rain keep real time. */
  clock = 0;
  /** One game step's work, done once however many pictures are drawn of it. */
  advance(m: Match, t: number): void {
    if (this.match !== m) this.setMatch(m);
    for (const a of this.actors) {
      a.lite = this.lite;
      a.update(m, t);
      a.keep();
    }
    for (const b of this.flung) if (b.sprawl && this.actors[b.i]?.f.state === 'dead') this.actors[b.i].sprawl(t);
    this.limbs(t);
  }

  private seenAt = -1;
  private wasCam = new THREE.Vector3();
  private spots = Array.from({ length: 8 }, () => ({ wx: 0, wy: 0, wz: 0, mx: 0, my: 0, on: false }));
  /** Once per step: how far each fist and foot moved, apart from the body as a whole. */
  private limbs(t: number): void {
    if (!this.neon || t === this.seenAt) return;
    const near = t - this.seenAt <= 3 && t > this.seenAt;
    this.seenAt = t;
    // Halfway through a turn the body is mirrored, and its two hands and two feet trade names. Follow the limb itself.
    for (let i = 0; i < 8; i += 2) {
      const tips = this.actors[i >> 2]?.tips();
      const a = this.spots[i], b = this.spots[i + 1];
      if (!tips || !a.on || !b.on) continue;
      const f = this.actors[i >> 2].f;
      const u = tips[LIMBS[i & 3]], v = tips[LIMBS[(i & 3) + 1]];
      const gap = (o: typeof a, w: THREE.Vector3) => Math.hypot(o.wx - w.x + f.x, o.wy - w.y + f.y, o.wz - w.z);
      if (gap(a, v) + gap(b, u) < gap(a, u) + gap(b, v)) [this.spots[i], this.spots[i + 1]] = [b, a];
    }
    for (let i = 0; i < 8; i++) {
      const a = this.actors[i >> 2];
      const tips = a?.tips();
      const o = this.spots[i];
      o.mx = o.my = 0;
      if (!tips || a.f.state === 'dead' || a.f.state === 'respawn') {
        o.on = false;
        continue;
      }
      const w = tips[LIMBS[i & 3]];
      // Only the limb's own movement counts. The whole body rushing along stays sharp, as the camera follows it.
      const rx = w.x - a.f.x, ry = w.y - a.f.y;
      const d = Math.hypot(rx - o.wx, ry - o.wy);
      // Slow movement stays sharp. A jump right across the stage is a restart, not a movement.
      if (near && o.on && d > 1.1 && d < 14) {
        // At most 3.2 units long, so a very fast blow blurs the fist and not the whole body.
        const k = Math.min(1, (d - 1.1) / 1.2, 3.2 / d);
        o.mx = (o.wx - rx) * k;
        o.my = (o.wy - ry) * k;
      }
      Object.assign(o, { wx: rx, wy: ry, wz: w.z, on: true });
    }
  }

  /** Every picture: tells the finish where the fast limbs are, and how far the camera has moved. */
  private smear(vh: number, shakeX: number, shakeY: number): void {
    const post = this.neon?.post;
    if (!post) return;
    // A shake must read as a jolt. Blurred, it only made the picture muddy, so it does not count as movement.
    const c = new THREE.Vector3(this.cam.position.x + shakeX, this.cam.position.y - shakeY, 0);
    // Pictures come faster than steps on a quick screen, so each one's camera move is scaled up to a step's.
    const per = this.between === null ? 1 : pace.perStep;
    const dx = ((c.x - this.wasCam.x) / (vh * this.cam.aspect)) * per, dy = ((c.y - this.wasCam.y) / vh) * per;
    this.wasCam.copy(c);
    // Half a frame's worth of open shutter, a little more in slow pans. A cut to a new view does not streak.
    if (Math.hypot(dx, dy) > 0.12) post.pan.set(0, 0);
    else post.pan.set(dx, dy).multiplyScalar(this.match?.phase === 'countdown' ? 0.4 : 0.5);
    post.wide = 1.25 / vh;
    const p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      const o = this.spots[i];
      const to = post.moves[i].set(0, 0, 0, 0);
      const w = this.actors[i >> 2]?.tips()?.[LIMBS[i & 3]];
      if (!o.on || !w || (o.mx === 0 && o.my === 0)) continue;
      p.copy(w).project(this.cam);
      const x = p.x / 2 + 0.5, y = p.y / 2 + 0.5;
      p.set(w.x + o.mx, w.y + o.my, w.z).project(this.cam);
      to.set(p.x / 2 + 0.5, p.y / 2 + 0.5, x, y);
    }
  }

  render(m: Match, cam: Camera, w: number, h: number, t: number): void {
    // Pictures that come late while a map loads say nothing about how sharp this Mac can draw it.
    if (this.ready) this.pace();
    if (this.match !== m) this.setMatch(m);
    // At z = 0, where the fight is, the view must match the 2D camera to the pixel. The lens itself
    // sits higher and looks straight ahead: the picture is cut off-center, so the roof's surface
    // shows, upright things stay upright, and nothing on the fight's own plane moves.
    const vh = h / cam.zoom;
    const vw = w / cam.zoom;
    const cx = cam.x - cam.sx / cam.zoom;
    const cy = cam.y + cam.sy / cam.zoom;
    const dist = vh / 2 / Math.tan((FOV * Math.PI) / 360);
    const rise = rooftop.city === 'fantasy' ? vh * 0.045 : Math.min(5, vh * 0.1) + vh * 0.075;
    const c = this.cam;
    c.position.set(cx, cy + rise, dist);
    c.near = Math.max(1, dist * 0.35);
    const n = c.near / dist;
    c.projectionMatrix.makePerspective((-vw / 2) * n, (vw / 2) * n, (vh / 2 - rise) * n, (-vh / 2 - rise) * n, c.near, c.far, c.coordinateSystem);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateMatrixWorld();
    const k = this.between;
    // The world's clock runs between steps too, so grass and rain move evenly.
    if (k !== null) t += this.clock;
    this.sky?.position.copy(c.position);
    this.rig?.aim(0, 8);
    this.city?.update(t, c.position);
    this.roof?.update(m, t, c.position);
    this.neon?.update(m, t, c);
    for (const a of this.actors) {
      a.lite = this.lite;
      if (k === null) {
        a.update(m, t);
        a.drape();
      } else a.show(m, this.bodyPart);
      a.detail(vh < 26);
    }
    if (k === null) this.limbs(t);
    this.smear(vh, cam.sx / cam.zoom, cam.sy / cam.zoom);
    if (this.byHand) this.warmUp();
    else if (this.stage !== 'done') return void this.prepare();
    else if (rooftop.menu && (this.spare || this.spares.length)) {
      this.loadSpares(t);
      // Pictures that come late now are the loading's fault, not a reason to draw less sharply.
      this.times.length = 0;
    }
    const ago = k === null ? 0 : 1 - k;
    this.fx.draw(ago);
    this.shields.show(m, t, ago);
    this.slams.show(ago);
    if (this.neon) this.neon.render(c, dist, t);
    else this.gl.render(this.scene, c);
    for (const l of this.lenses) {
      const a = this.actors[l.i];
      if (a && l.k > 0.01) this.lens.draw(this.gl, this.scene, a.root, a.f.x, a.f.centerY(), l, w / h);
    }
    for (const b of this.flung) {
      const a = this.actors[b.i];
      // Once the fighter is back, the body belongs to the fight again.
      if (a?.f.state === 'dead') a.ghost(() => this.far.draw(this.gl, this.scene, a.root, a.f.x, a.f.centerY(), { ...b, yaw: b.yaw * a.f.facing }, w / h)); // seen from the front, whichever way it faced
    }
    if (this.pane) this.glass.draw(this.gl, this.pane.n, this.pane.x, this.pane.y, this.pane.color);
  }
}
