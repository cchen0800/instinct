// The app: owns the renderer, input, settings and records, and switches between scenes
// (title, menus, character select, battle, results) with a short fade.
import { audio } from '../audio/index.ts';
import type { Renderer } from '../render/renderer.ts';
import type { DeviceId, Input, MenuEvents } from './input.ts';
import { keys } from './keys.ts';
import { type Records, type Settings, loadRecords, loadSettings, saveRecords, saveSettings } from './save.ts';

export interface Scene {
  enter?(app: App): void;
  leave?(app: App): void;
  /** One 60 Hz step. */
  tick(app: App): void;
  draw(app: App): void;
  /** True when the picture on screen is still right, so drawing it again would only warm the Mac. */
  still?(app: App): boolean;
}

const NO_MENU: MenuEvents = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false, pause: false, x: false, y: false, l: false, r: false, info: false, dev: null };

export class App {
  readonly r: Renderer;
  readonly input: Input;
  settings: Settings;
  records: Records;
  /** This step's menu presses (read once per step, shared by every scene). */
  menu: MenuEvents = NO_MENU;
  /** Steps since the app started. */
  t = 0;
  private scene: Scene;
  private pending: Scene | null = null;
  private fade = 1;
  private fading: -1 | 0 | 1 = -1;
  private fadeStep = 1 / 10;

  constructor(r: Renderer, input: Input, first: Scene) {
    this.r = r;
    this.input = input;
    this.settings = loadSettings();
    this.records = loadRecords();
    this.applySettings();
    this.scene = first;
    first.enter?.(this);
  }

  /** The device that drives menus: whichever pressed something last. */
  get dev(): DeviceId {
    return this.input.lastDevice;
  }

  /** Begin with another scene, at once. */
  start(s: Scene): void {
    this.scene = s;
    s.enter?.(this);
  }

  go(next: Scene, fast = false): void {
    if (this.pending) return;
    this.pending = next;
    this.fading = 1;
    this.fadeStep = fast ? 1 / 6 : 1 / 10;
  }

  tick(): void {
    this.t++;
    this.input.poll();
    this.menu = this.input.menu();
    if (this.fading === 1) {
      this.fade = Math.min(1, this.fade + this.fadeStep);
      if (this.fade >= 1 && this.pending) {
        this.scene.leave?.(this);
        this.scene = this.pending;
        this.pending = null;
        this.scene.enter?.(this);
        this.fading = -1;
      }
    } else {
      if (this.fading === -1) {
        this.fade = Math.max(0, this.fade - this.fadeStep);
        if (this.fade <= 0) this.fading = 0;
      }
      this.scene.tick(this);
    }
    this.input.endFrame();
  }

  draw(): void {
    if (this.fade === 0 && this.scene.still?.(this)) return;
    this.r.beginDraw();
    this.scene.draw(this);
    if (this.fade > 0) {
      const { ctx, W, H, dpr } = this.r;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = `rgba(4,3,10,${this.fade})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  applySettings(): void {
    const s = this.settings;
    audio.setVolume('sfx', s.sfx);
    audio.setVolume('voice', s.voice);
    this.input.rumbleOn = s.rumble;
    keys.layout = s.layout;
    this.input.settings.kb = { tapJump: s.tapJumpKb };
    for (let i = 0; i < 4; i++) this.input.settings['pad' + i] = { tapJump: s.tapJumpPad };
    this.r.cam.shakeScale = s.shake;
    this.r.showBoxes = s.showHitboxes;
  }

  saveSettings(): void {
    saveSettings(this.settings);
    this.applySettings();
  }

  saveRecords(): void {
    saveRecords(this.records);
  }
}
