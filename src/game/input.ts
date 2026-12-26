// Keyboard and gamepad reading. Turns raw devices into per-frame InputFrames and menu events.
import type { InputFrame } from '../sim/types.ts';
import { keys as keyState } from './keys.ts';

export type DeviceId = string; // 'kb' or 'pad0'..'pad3'

export interface MenuEvents {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  ok: boolean;
  back: boolean;
  start: boolean;
  /** Pause in a match: Enter, Esc, P, or the Options button. */
  pause: boolean;
  /** Secondary buttons, used for things like changing CPU level or color. */
  x: boolean;
  y: boolean;
  l: boolean;
  r: boolean;
  /** Show a fighter's moves: M, or R3 (press the right stick). */
  info: boolean;
  dev: DeviceId | null;
}

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight',
  'Enter', 'Escape', 'Tab', 'Backspace', 'KeyP', 'KeyX', 'KeyC', 'KeyQ', 'KeyE', 'KeyT', 'KeyR',
]);

/** "Arrows hit" layout: the way each arrow points, as [side, up]. */
const ARROWS: [string, number, number][] = [['ArrowLeft', -1, 0], ['ArrowRight', 1, 0], ['ArrowUp', 0, 1], ['ArrowDown', 0, -1]];

/**
 * Frames an attack, special or smash press waits when no direction is held. Two keys pressed
 * "together" land a frame or two apart, so a direction key that comes just after still aims the move.
 */
const WAIT = 2;
/** "Arrows aim" layout: a direction key pressed this many frames or fewer before the arrow makes it a smash. */
const TOGETHER = 5;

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
  /** Game frames since the app started, counted in poll(). */
  private frameNo = 0;
  /** The frame each key went down. */
  private downAt = new Map<string, number>();
  /** Keys the fight has seen as held since they went down. */
  private seen = new Set<string>();
  /** Keys and buttons that were down when a fight took over from a menu. They do nothing until let go. */
  private muted = new Set<string>();
  /** Keys let go before the fight saw them. They still count as one short press. */
  private owed = new Set<string>();
  /** "Arrows aim" layout: what each attack arrow turned into for this press. */
  private arrowMode = new Map<string, 'attack' | 'smash' | 'both'>();
  /** Training: the reset key (R, or L3 on a controller) went down this frame. */
  resetPressed = false;
  settings: Record<DeviceId, DeviceSettings> = { kb: { tapJump: true } };
  /** Most recent device that pressed something. */
  lastDevice: DeviceId = 'kb';
  onToggleBoxes: (() => void) | null = null;
  /** Controller vibration on or off (Options). */
  rumbleOn = true;
  onFullscreen: (() => void) | null = null;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.keyEdges.add(e.code);
      this.downAt.set(e.code, this.frameNo);
      this.seen.delete(e.code);
      this.owed.delete(e.code);
      this.arrowMode.delete(e.code);
      this.lastDevice = 'kb';
      if (e.code === 'KeyH') this.onToggleBoxes?.();
      if (e.code === 'KeyF') this.onFullscreen?.();
    });
    target.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (this.muted.delete(e.code)) return;
      if (!this.seen.has(e.code)) this.owed.add(e.code);
    });
    target.addEventListener('blur', () => {
      this.keys.clear();
      this.owed.clear();
      this.muted.clear();
    });
  }

  /** A menu closes and the fight goes on: whatever is still pressed from the menu must not act in it. */
  release(): void {
    for (const c of this.keys) this.muted.add(c);
    this.owed.clear();
    this.pads.forEach((p, i) => p?.buttons.forEach((b, n) => b && this.muted.add(`pad${i}:${n}`)));
  }

  /** Read gamepads. Call once per game frame. */
  poll(): void {
    this.frameNo++;
    // A short press that no fight picked up (a key tapped in a menu) is dropped.
    for (const c of this.owed) if (this.since(c) > 12) this.owed.delete(c);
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
      st.buttons.forEach((b, n) => b || this.muted.delete(`pad${i}:${n}`));
      if (!this.settings['pad' + i]) this.settings['pad' + i] = { tapJump: true };
      const prev = this.prevPads[i];
      if (st.buttons.some((b, k) => b && !(prev?.buttons[k] ?? false))) this.lastDevice = 'pad' + i;
    }
  }

  /** Clear one-frame key edges. Call after menus and game logic have read them. */
  endFrame(): void {
    this.keyEdges.clear();
    for (const c of this.owed) if (this.seen.has(c)) this.owed.delete(c);
  }

  /** Frames since this key went down. */
  private since(code: string): number {
    return this.frameNo - (this.downAt.get(code) ?? -999);
  }

  /** Held now, or tapped so fast that the fight has not seen it yet. */
  private live(code: string): boolean {
    return !this.muted.has(code) && (this.keys.has(code) || this.owed.has(code));
  }

  /** A button for the fight. With `wait`, a fresh press is held back for WAIT frames. */
  private button(code: string, wait: boolean): boolean {
    if (!this.live(code)) return false;
    if (wait && !this.seen.has(code) && this.since(code) < WAIT) return false;
    this.seen.add(code);
    return true;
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
    // Read through button(), so that a tap shorter than one frame still counts.
    let x = (this.button('KeyD', false) ? 1 : 0) - (this.button('KeyA', false) ? 1 : 0);
    let y = (this.button('KeyW', false) ? 1 : 0) - (this.button('KeyS', false) ? 1 : 0);
    const full = { x, y };
    const aiming = x !== 0 || y !== 0;
    if (k.has('ShiftLeft') || k.has('ShiftRight')) {
      x *= 0.5;
      y *= 0.5;
    }
    const base = {
      x, y, cx: 0, cy: 0,
      jump: keyState.layout !== 'direct' && this.button('Space', false),
      grab: false,
      taunt: this.button('KeyT', false),
      digital: true,
      tapJump: this.settings.kb?.tapJump ?? true,
    };
    if (keyState.layout === 'stick') return { ...base, ...this.stickButtons(aiming) };
    if (keyState.layout === 'direct') return { ...base, ...full, ...this.directButtons(aiming) };
    if (keyState.layout === 'aim') return { ...base, ...this.aimButtons(aiming) };
    // Four buttons: each arrow is one button, and W, A, S and D aim it.
    const shield = this.button('ArrowRight', false);
    // With a direction or the shield already held, the press means what it says: no wait.
    const wait = !aiming && !shield;
    return {
      ...base,
      shield,
      attack: this.button('ArrowLeft', wait),
      special: this.button('ArrowDown', wait),
      smash: this.button('ArrowUp', wait),
    };
  }

  /**
   * "Arrows hit" layout: each arrow is an attack in the direction it points. Q grabs, E is
   * the shield, and Space is the special. Shift is the strong key: an arrow pressed while it is held is a
   * smash attack. W jumps (a tap is a short hop, a hold is a full hop).
   */
  private directButtons(aiming: boolean): Pick<InputFrame, 'jump' | 'tapJump' | 'shield' | 'grab' | 'special' | 'attack' | 'smash' | 'aim' | 'aimY' | 'direct' | 'arrows'> {
    const shield = this.button('KeyE', false);
    // A special with no direction held waits 2 frames, so W, A, S or D pressed with it still aims it.
    const special = this.button('Space', !aiming && !shield);
    // Read both, so that neither is left waiting as an unseen press.
    const left = this.button('ShiftLeft', false), right = this.button('ShiftRight', false);
    const strong = left || right;
    let newest: [string, number, number] | null = null;
    for (const a of ARROWS) {
      const code = a[0];
      if (!this.live(code)) continue;
      // What an arrow does is fixed when it goes down: a smash if the strong key is held, or else an attack.
      if (!this.arrowMode.has(code)) this.arrowMode.set(code, strong ? 'smash' : 'attack');
      this.seen.add(code);
      if (!newest || this.since(code) < this.since(newest[0])) newest = a;
    }
    const mode = newest ? this.arrowMode.get(newest[0]) : undefined;
    return {
      jump: false,
      tapJump: true,
      shield,
      grab: this.button('KeyQ', false),
      special,
      attack: mode === 'attack',
      smash: strong || mode === 'smash',
      aim: newest ? newest[1] : 0,
      aimY: newest ? newest[2] : 0,
      direct: true,
      arrows: ARROWS.filter(([c]) => this.live(c)).length,
    };
  }

  /**
   * "WASD aims" layout: W, A, S and D are the stick, and every attack goes the way they point. Up is
   * the smash attack, down is the special, left and right are tilts to that side. Q shields, E grabs.
   * Both side arrows pressed together are the plain attack: the jab.
   */
  private stickButtons(aiming: boolean): Pick<InputFrame, 'attack' | 'special' | 'shield' | 'grab' | 'smash' | 'aim' | 'stick' | 'arrows'> {
    const shield = this.button('KeyQ', false);
    // With a direction or the shield already held, a press means what it says. Otherwise it waits
    // 2 frames, so a W, A, S or D pressed with it still aims it.
    const wait = !aiming && !shield;
    const special = this.button('ArrowDown', wait);
    const smash = this.button('ArrowUp', wait);
    const sides: [string, string, number][] = [['ArrowLeft', 'ArrowRight', -1], ['ArrowRight', 'ArrowLeft', 1]];
    for (const [code, other] of sides) {
      if (!this.live(code) || this.arrowMode.has(code)) continue;
      if (this.live(other) && Math.abs(this.since(code) - this.since(other)) <= WAIT + 1) {
        this.arrowMode.set(code, 'both');
        this.arrowMode.set(other, 'both');
      } else if (!wait || this.since(code) >= WAIT) this.arrowMode.set(code, 'attack');
    }
    const down = sides.filter(([c]) => this.live(c) && this.arrowMode.has(c));
    for (const [c] of down) this.seen.add(c);
    const both = down.some(([c]) => this.arrowMode.get(c) === 'both');
    const newest = down.sort((a, b) => this.since(a[0]) - this.since(b[0]))[0];
    return { attack: down.length > 0, special, shield, smash, grab: this.button('KeyE', false), aim: both || !newest ? 0 : newest[2], stick: true, arrows: down.length };
  }

  /**
   * "Arrows aim" layout: left and right arrows attack to that side, up is special, down is shield.
   * An arrow pressed at the same moment as its direction key (A with left, D with right, or W or S
   * with either) is a smash attack. Both arrows together are a plain attack with no side.
   */
  private aimButtons(aiming: boolean): Pick<InputFrame, 'attack' | 'special' | 'shield' | 'smash' | 'aim'> {
    const k = this.keys;
    const shield = this.button('ArrowDown', false);
    const special = this.button('ArrowUp', !aiming && !shield);
    const fresh = (code: string) => k.has(code) && !this.muted.has(code) && this.since(code) <= TOGETHER;
    const arrows: [string, number, string][] = [['ArrowLeft', -1, 'KeyA'], ['ArrowRight', 1, 'KeyD']];
    for (const [code, , pair] of arrows) {
      if (!this.live(code) || this.arrowMode.has(code)) continue;
      const other = code === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
      if (fresh(pair) || fresh('KeyW') || fresh('KeyS')) this.arrowMode.set(code, 'smash');
      else if (this.live(other) && Math.abs(this.since(code) - this.since(other)) <= WAIT + 1 && this.arrowMode.get(other) !== 'smash') {
        this.arrowMode.set(code, 'both');
        this.arrowMode.set(other, 'both');
      } else if (shield || aiming || this.since(code) >= WAIT) this.arrowMode.set(code, 'attack');
    }
    let attack = false;
    let smash = false;
    let aim = 0;
    let newest = Infinity;
    let both = false;
    for (const [code, side] of arrows) {
      const mode = this.arrowMode.get(code);
      if (!mode || !this.live(code)) continue;
      this.seen.add(code);
      if (mode === 'smash') smash = true;
      else attack = true;
      if (mode === 'both') both = true;
      if (this.since(code) < newest) {
        newest = this.since(code);
        aim = side;
      }
    }
    return { attack, special, shield, smash, aim: both ? 0 : aim };
  }

  private padFrame(i: number): InputFrame {
    const p = this.pads[i];
    if (!p) return { x: 0, y: 0, cx: 0, cy: 0, attack: false, special: false, jump: false, shield: false, grab: false, taunt: false, smash: false, digital: false, tapJump: true };
    const b = (n: number) => !!p.buttons[n] && !this.muted.has(`pad${i}:${n}`);
    const [x, y] = deadzone(p.axes[0] ?? 0, -(p.axes[1] ?? 0));
    const [cx, cy] = deadzone(p.axes[2] ?? 0, -(p.axes[3] ?? 0), 0.3);
    return {
      x, y, cx, cy,
      attack: b(1), // right face button (Circle on PS, A on Switch)
      special: b(0), // bottom face button (Cross on PS, B on Switch)
      jump: b(2) || b(3), // left and top face buttons
      shield: b(6) || b(7), // L2 / R2
      grab: b(4) || b(5), // L1 / R1
      smash: false,
      taunt: b(12) || b(13) || b(14) || b(15), // D-pad taunts, like Smash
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
    const ev: MenuEvents = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false, pause: false, x: false, y: false, l: false, r: false, info: false, dev: null };
    const k = this.keys;
    const set = (key: keyof MenuEvents, v: boolean, dev: DeviceId) => {
      if (v && key !== 'dev') {
        (ev[key] as boolean) = true;
        ev.dev ??= dev;
      }
    };
    // A very short tap (released before the next frame) still counts once.
    set('up', this.dirRepeat('kb-up', k.has('KeyW') || k.has('ArrowUp')) || this.keyEdge('KeyW', 'ArrowUp'), 'kb');
    set('down', this.dirRepeat('kb-down', k.has('KeyS') || k.has('ArrowDown')) || this.keyEdge('KeyS', 'ArrowDown'), 'kb');
    set('left', this.dirRepeat('kb-left', k.has('KeyA') || k.has('ArrowLeft')) || this.keyEdge('KeyA', 'ArrowLeft'), 'kb');
    set('right', this.dirRepeat('kb-right', k.has('KeyD') || k.has('ArrowRight')) || this.keyEdge('KeyD', 'ArrowRight'), 'kb');
    // Keyboard menus: W A S D or the arrows move, Space confirms, Esc goes back, Enter starts.
    set('ok', this.keyEdge('Space'), 'kb');
    set('back', this.keyEdge('Escape', 'Backspace'), 'kb');
    set('start', this.keyEdge('Enter', 'KeyP'), 'kb');
    set('pause', this.keyEdge('Enter', 'KeyP', 'Escape'), 'kb');
    set('x', this.keyEdge('KeyX'), 'kb');
    set('y', this.keyEdge('KeyC'), 'kb');
    set('l', this.keyEdge('KeyQ'), 'kb');
    set('r', this.keyEdge('KeyE'), 'kb');
    set('info', this.keyEdge('KeyM'), 'kb');
    this.resetPressed = this.keyEdge('KeyR');
    for (let i = 0; i < 4; i++) {
      const p = this.pads[i];
      if (!p) continue;
      const dev = 'pad' + i;
      const [x, y] = deadzone(p.axes[0] ?? 0, -(p.axes[1] ?? 0), 0.5);
      set('up', this.dirRepeat(dev + 'up', y > 0.5 || !!p.buttons[12]), dev);
      set('down', this.dirRepeat(dev + 'down', y < -0.5 || !!p.buttons[13]), dev);
      set('left', this.dirRepeat(dev + 'left', x < -0.5 || !!p.buttons[14]), dev);
      set('right', this.dirRepeat(dev + 'right', x > 0.5 || !!p.buttons[15]), dev);
      // Menus follow PlayStation habits: Cross confirms, Circle goes back.
      set('ok', this.padEdge(i, 0), dev);
      set('back', this.padEdge(i, 1), dev);
      set('start', this.padEdge(i, 9), dev);
      set('pause', this.padEdge(i, 9), dev);
      set('x', this.padEdge(i, 2), dev);
      set('y', this.padEdge(i, 3), dev);
      set('l', this.padEdge(i, 4), dev);
      set('r', this.padEdge(i, 5), dev);
      set('info', this.padEdge(i, 11), dev);
      if (this.padEdge(i, 8)) this.onToggleBoxes?.();
      if (this.padEdge(i, 10)) this.resetPressed = true;
    }
    return ev;
  }

  /** Vibrate a controller (DualSense / Xbox in Chrome). */
  rumble(dev: DeviceId, strong: number, weak: number, ms: number): void {
    if (!dev.startsWith('pad') || !this.rumbleOn) return;
    const gp = this.gamepads[Number(dev.slice(3))] as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null;
    try {
      void gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch(() => {});
    } catch {
      // Not supported: ignore.
    }
  }
}
