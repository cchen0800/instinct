// Keyboard and gamepad reading. Turns raw devices into per-frame InputFrames and menu events.
import type { InputFrame } from '../sim/types.ts';

export type DeviceId = string; // 'kb' or 'pad0'..'pad3'

export interface MenuEvents {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  ok: boolean;
  back: boolean;
  start: boolean;
  /** Secondary buttons, used for things like changing CPU level or color. */
  x: boolean;
  y: boolean;
  l: boolean;
  r: boolean;
  dev: DeviceId | null;
}

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyJ', 'KeyK', 'KeyL', 'KeyI', 'KeyU', 'KeyO', 'ShiftLeft', 'ShiftRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Tab', 'Semicolon',
]);

interface PadState {
  buttons: boolean[];
  axes: number[];
}

/** Per-device settings. */
export interface DeviceSettings {
  tapJump: boolean;
}

function deadzone(x: number, y: number, dz = 0.18): [number, number] {
  const m = Math.hypot(x, y);
  if (m < dz) return [0, 0];
  const k = Math.min(1, (m - dz) / (1 - dz)) / m;
  return [x * k, y * k];
}

export class Input {
  private keys = new Set<string>();
  private keyEdges = new Set<string>();
  private pads: (PadState | null)[] = [null, null, null, null];
  private prevPads: (PadState | null)[] = [null, null, null, null];
  private gamepads: (Gamepad | null)[] = [];
  private repeat = new Map<string, number>();
  settings: Record<DeviceId, DeviceSettings> = { kb: { tapJump: false } };
  /** Most recent device that pressed something. */
  lastDevice: DeviceId = 'kb';
  onToggleBoxes: (() => void) | null = null;
  onFullscreen: (() => void) | null = null;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.keyEdges.add(e.code);
      this.lastDevice = 'kb';
      if (e.code === 'KeyH') this.onToggleBoxes?.();
      if (e.code === 'KeyF') this.onFullscreen?.();
    });
    target.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    target.addEventListener('blur', () => this.keys.clear());
  }

  /** Read gamepads. Call once per game frame. */
  poll(): void {
    this.gamepads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    for (let i = 0; i < 4; i++) {
      this.prevPads[i] = this.pads[i];
      const gp = this.gamepads[i];
      if (!gp || !gp.connected) {
        this.pads[i] = null;
        continue;
      }
      const st: PadState = { buttons: gp.buttons.map((b) => b.pressed || b.value > 0.5), axes: [...gp.axes] };
      this.pads[i] = st;
      if (!this.settings['pad' + i]) this.settings['pad' + i] = { tapJump: true };
      const prev = this.prevPads[i];
      if (st.buttons.some((b, k) => b && !(prev?.buttons[k] ?? false))) this.lastDevice = 'pad' + i;
    }
  }

  /** Clear one-frame key edges. Call after menus and game logic have read them. */
  endFrame(): void {
    this.keyEdges.clear();
  }

  connectedPads(): number[] {
    const out: number[] = [];
    for (let i = 0; i < 4; i++) if (this.pads[i]) out.push(i);
    return out;
  }

  padName(i: number): string {
    const gp = this.gamepads[i];
    if (!gp) return 'Controller';
    if (/dualsense|054c.*0ce6|wireless controller/i.test(gp.id)) return 'PS5 Controller';
    if (/054c/i.test(gp.id)) return 'PlayStation Controller';
    if (/xbox|045e/i.test(gp.id)) return 'Xbox Controller';
    if (/pro controller|057e/i.test(gp.id)) return 'Switch Pro Controller';
    return 'Controller';
  }

  frame(dev: DeviceId): InputFrame {
    if (dev === 'kb') return this.keyboardFrame();
    const i = Number(dev.slice(3));
    return this.padFrame(i);
  }

  private keyboardFrame(): InputFrame {
    const k = this.keys;
    let x = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    let y = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    if (k.has('ShiftLeft') || k.has('ShiftRight')) {
      x *= 0.5;
      y *= 0.5;
    }
    const cx = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    const cy = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
    return {
      x, y, cx, cy,
      attack: k.has('KeyJ'),
      special: k.has('KeyK'),
      jump: k.has('Space'),
      shield: k.has('KeyL') || k.has('Semicolon'),
      grab: k.has('KeyU'),
      smash: k.has('KeyI'),
      taunt: k.has('KeyO'),
      digital: true,
      tapJump: this.settings.kb?.tapJump ?? false,
    };
  }

  private padFrame(i: number): InputFrame {
    const p = this.pads[i];
    if (!p) return { x: 0, y: 0, cx: 0, cy: 0, attack: false, special: false, jump: false, shield: false, grab: false, taunt: false, smash: false, digital: false, tapJump: true };
    const b = (n: number) => !!p.buttons[n];
    let [x, y] = deadzone(p.axes[0] ?? 0, -(p.axes[1] ?? 0));
    // D-pad also moves (digital).
    const dx = (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
    const dy = (b(12) ? 1 : 0) - (b(13) ? 1 : 0);
    if (dx || dy) {
      x = dx;
      y = dy;
    }
    const [cx, cy] = deadzone(p.axes[2] ?? 0, -(p.axes[3] ?? 0), 0.3);
    return {
      x, y, cx, cy,
      attack: b(1), // right face button (Circle on PS, A on Switch)
      special: b(0), // bottom face button (Cross on PS, B on Switch)
      jump: b(2) || b(3), // left and top face buttons
      shield: b(6) || b(7), // L2 / R2
      grab: b(4) || b(5), // L1 / R1
      smash: false,
      taunt: false,
      digital: false,
      tapJump: this.settings['pad' + i]?.tapJump ?? true,
    };
  }

  /** True on the frame a pad button went down. */
  private padEdge(i: number, n: number): boolean {
    const p = this.pads[i];
    const q = this.prevPads[i];
    return !!p?.buttons[n] && !q?.buttons[n];
  }

  private keyEdge(...codes: string[]): boolean {
    return codes.some((c) => this.keyEdges.has(c));
  }

  /** Directional repeat for menus: fires on press, then every few frames while held. */
  private dirRepeat(id: string, held: boolean): boolean {
    if (!held) {
      this.repeat.delete(id);
      return false;
    }
    const n = (this.repeat.get(id) ?? 0) + 1;
    this.repeat.set(id, n);
    return n === 1 || (n > 16 && n % 5 === 0);
  }

  menu(): MenuEvents {
    const ev: MenuEvents = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false, x: false, y: false, l: false, r: false, dev: null };
    const k = this.keys;
    const set = (key: keyof MenuEvents, v: boolean, dev: DeviceId) => {
      if (v && key !== 'dev') {
        (ev[key] as boolean) = true;
        ev.dev ??= dev;
      }
    };
    set('up', this.dirRepeat('kb-up', k.has('KeyW') || k.has('ArrowUp')), 'kb');
    set('down', this.dirRepeat('kb-down', k.has('KeyS') || k.has('ArrowDown')), 'kb');
    set('left', this.dirRepeat('kb-left', k.has('KeyA') || k.has('ArrowLeft')), 'kb');
    set('right', this.dirRepeat('kb-right', k.has('KeyD') || k.has('ArrowRight')), 'kb');
    set('ok', this.keyEdge('KeyJ', 'Enter', 'Space'), 'kb');
    set('back', this.keyEdge('KeyK', 'Escape', 'Backspace'), 'kb');
    set('start', this.keyEdge('Enter', 'Escape'), 'kb');
    set('x', this.keyEdge('KeyL'), 'kb');
    set('y', this.keyEdge('KeyI'), 'kb');
    set('l', this.keyEdge('KeyQ'), 'kb');
    set('r', this.keyEdge('KeyE'), 'kb');
    for (let i = 0; i < 4; i++) {
      const p = this.pads[i];
      if (!p) continue;
      const dev = 'pad' + i;
      const [x, y] = deadzone(p.axes[0] ?? 0, -(p.axes[1] ?? 0), 0.5);
      set('up', this.dirRepeat(dev + 'up', y > 0.5 || !!p.buttons[12]), dev);
      set('down', this.dirRepeat(dev + 'down', y < -0.5 || !!p.buttons[13]), dev);
      set('left', this.dirRepeat(dev + 'left', x < -0.5 || !!p.buttons[14]), dev);
      set('right', this.dirRepeat(dev + 'right', x > 0.5 || !!p.buttons[15]), dev);
      set('ok', this.padEdge(i, 1), dev);
      set('back', this.padEdge(i, 0), dev);
      set('start', this.padEdge(i, 9), dev);
      set('x', this.padEdge(i, 2), dev);
      set('y', this.padEdge(i, 3), dev);
      set('l', this.padEdge(i, 4), dev);
      set('r', this.padEdge(i, 5), dev);
      if (this.padEdge(i, 8)) this.onToggleBoxes?.();
    }
    return ev;
  }

  /** Vibrate a controller (DualSense / Xbox in Chrome). */
  rumble(dev: DeviceId, strong: number, weak: number, ms: number): void {
    if (!dev.startsWith('pad')) return;
    const gp = this.gamepads[Number(dev.slice(3))] as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null;
    try {
      void gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch(() => {});
    } catch {
      // Not supported: ignore.
    }
  }
}
