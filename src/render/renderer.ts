// Draws a match: background, stage, fighters, effects, HUD. Also turns sim events into visual effects.
import type { Lens } from '../rooftop/lens.ts';
import type { Battle } from '../game/battle.ts';
import { pace } from '../game/pace.ts';
import type { Fighter } from '../sim/fighter.ts';
import type { Match, Projectile } from '../sim/match.ts';
import type { SimEvent } from '../sim/types.ts';
import { Camera } from './camera.ts';
import { fighterColor, rgba } from './colors.ts';
import { Effects } from './effects.ts';
import { drawBoxes, drawFighter, drawShield } from './fighter-draw.ts';
import { Hud, bigText } from './hud.ts';
import { LIGHT } from './colors.ts';
import { KoBeams } from './ko-beam.ts';
import { Flight } from '../rooftop/flight.ts';
import { Flung } from '../rooftop/flung.ts';
import { drawBackground, drawRespawnPlatform, drawStage } from './stage-draw.ts';
import { World3D } from '../render3d/world.ts';
import { drawFighterAny } from '../render3d/snapshot.ts';
import { isAscii } from '../render3d/flat.ts';
import { field } from './ui.ts';
import { RooftopAttackFx, drawAttackOverlays, drawCustomShot } from '../rooftop/attack-fx.ts';
import { rooftop, showsRooftop } from '../rooftop/mode.ts';
import type { RooftopWorld } from '../rooftop/world.ts';

type Ctx = CanvasRenderingContext2D;

interface Spot { x: number; y: number; ox: number; oy: number }
/** Places of everything that moves, at the last step and the one before it. */
class Between {
  private spots = new Map<object, Spot>();
  private plats: [number, number, number][][] = [];
  private view: [number[], number[]] | null = null;
  private portrait = false;
  private far = 0;

  /** Call once per step. A thing that is new, or has jumped across the stage, is shown where it is. */
  take(m: Match): void {
    const now = new Map<object, Spot>();
    for (const o of [...m.fighters, ...m.projectiles]) {
      const was = this.spots.get(o);
      const near = was && Math.hypot(o.x - was.x, o.y - was.y) < 14;
      now.set(o, { x: o.x, y: o.y, ox: near ? was.x : o.x, oy: near ? was.y : o.y });
    }
    this.spots = now;
    const p = m.stage.plats.map((q): [number, number, number] => [q.x1, q.x2, q.y]);
    this.plats = [this.plats[1] ?? p, p];
  }

  /** Call once per tick, after the camera has moved. */
  look(cam: Camera): void {
    const v = [cam.x, cam.y, Math.log(cam.zoom), cam.sx, cam.sy];
    const last = this.view?.[1];
    const cut = !last || cam.portrait !== this.portrait || Math.abs(v[0] - last[0]) + Math.abs(v[1] - last[1]) > 20;
    this.view = [cut ? v : last, v];
    this.portrait = cam.portrait;
  }

  place(m: Match, cam: Camera, k: number, c: number): void {
    this.far = k;
    const mid = (a: number, b: number) => a + (b - a) * this.far;
    for (const o of [...m.fighters, ...m.projectiles]) {
      const s = this.spots.get(o);
      if (!s) continue;
      o.x = mid(s.ox, s.x);
      o.y = mid(s.oy, s.y);
    }
    m.stage.plats.forEach((q, i) => {
      const [a, b] = [this.plats[0][i], this.plats[1][i]];
      if (a && b) [q.x1, q.x2, q.y] = [mid(a[0], b[0]), mid(a[1], b[1]), mid(a[2], b[2])];
    });
    if (this.view) this.aim(cam, this.view[0].map((a, i) => a + ((this.view as number[][])[1][i] - a) * c));
  }

  restore(m: Match, cam: Camera): void {
    for (const o of [...m.fighters, ...m.projectiles]) {
      const s = this.spots.get(o);
      if (s) [o.x, o.y] = [s.x, s.y];
    }
    m.stage.plats.forEach((q, i) => { const b = this.plats[1][i]; if (b) [q.x1, q.x2, q.y] = b; });
    if (this.view) this.aim(cam, this.view[1]);
  }

  private aim(cam: Camera, v: number[]): void {
    [cam.x, cam.y, cam.sx, cam.sy] = [v[0], v[1], v[3], v[4]];
    cam.zoom = Math.exp(v[2]);
  }
}

/** Shield colors for the three fighters whose lifelike bodies do not wear their original colors. */

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: Ctx;
  dpr = 1;
  W = 1280;
  H = 720;
  cam = new Camera();
  fx = new Effects();
  private rooftopFx = new RooftopAttackFx();
  hud = new Hud();
  /** 'hits' draws only the circles that hurt, for the picture sheets. */
  showBoxes: boolean | 'hits' = false;
  /** Frames of white flash left (screen-wide). */
  flash = 0;
  /** Dramatic KO zoom: darkened background with speed lines. */
  koZoom = 0;
  private beams = new KoBeams();
  private flight = new Flight();
  private flung = new Flung();
  koColor = '#ff3b4e';
  private matchRef: Match | null = null;
  /** The 3D view of the stage and fighters, or null if WebGL is missing. The 2D canvas draws on top. */
  /** On the lifelike maps it is made only if it is asked for: it is a second 3D view with its own share of the graphics memory. */
  get world(): World3D | null {
    if (this.made === undefined) {
      try {
        this.made = new World3D(this.canvas);
        this.made.resize(this.W, this.H, this.dpr);
      } catch {
        this.made = null;
      }
    }
    return this.made;
  }
  private made: World3D | null | undefined;
  /** The lifelike view is on its way, so nothing has to stand in for it. */
  private coming = rooftop.on;
  /** The rooftop experiment's 3D view (?rooftop). Null in the normal game. */
  roof: RooftopWorld | null = null;
  /** Hides the damage cards, for the menu of the lifelike maps. */
  hudOff = false;
  /** Where sparks, trails and shots are drawn: the screen, or a small hidden picture in the Letters look. */
  private wctx: Ctx;
  /** Size of that picture next to the screen's (1 = the screen itself). */
  private wk = 1;
  private fxCanvas: HTMLCanvasElement | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    this.ctx = ctx;
    this.wctx = ctx;
    canvas.style.position = 'relative';
    this.resize();
    if (rooftop.on) {
      // The menu shows first. Building the map takes a fifth of a second, so it starts after that picture.
      const shown = /[?&]step/.test(location.search) ? Promise.resolve() : new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok))));
      void Promise.all([import('../rooftop/world.ts'), shown])
        .then(([{ RooftopWorld }]) => {
          this.roof = new RooftopWorld(canvas);
          this.resize();
        })
        .catch((e) => console.warn('Rooftop view did not start. The original look is used instead.', e))
        .finally(() => (this.coming = false));
    }
    // Menus ask for the moving field of symbols behind them.
    field.draw = (t) => {
      if (!this.world) return false;
      this.world.show(true);
      this.world.renderField(this.W, this.H, t);
      return true;
    };
  }

  /** Called before each screen draws. Only a match shows the 3D view; menus draw in 2D alone. */
  beginDraw(): void {
    this.made?.show(false);
    this.roof?.show(false);
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.canvas.clientWidth || window.innerWidth;
    this.H = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.made?.resize(this.W, this.H, this.dpr);
    this.roof?.resize(this.W, this.H, this.dpr);
  }

  /** The rooftop view, when it is switched on and draws this stage. */
  private roofFor(m: Match): RooftopWorld | null {
    return this.roof && showsRooftop(m.stage.def.id) ? this.roof : null;
  }

  /** Feed this frame's sim events to the effects system. */
  consume(m: Match, events: readonly SimEvent[]): void {
    const roof = this.roofFor(m);
    roof?.consume(m, events);
    const glow = this.glowOf(m);
    if (roof) {
      this.rooftopFx.consume(m, events);
      this.flight.consume(m, events, glow);
    }
    for (const e of events) {
      // The rooftop draws its own dust and sparks for these.
      if (roof && (e.t === 'land' || e.t === 'dash' || e.t === 'jump')) continue;
      switch (e.t) {
        case 'hit': {
          const strong = e.kb >= 90 || e.dmg >= 13;
          if (!roof) this.fx.hit(e.x, e.y, e.dmg, e.fx, e.ang, strong || e.sweet);
          if (e.kb > 70) this.cam.shake(Math.min(9, 2 + e.kb * 0.03), 10 + Math.min(10, e.kb * 0.05));
          else if (e.dmg >= 5) this.cam.shake(1.5, 6);
          break;
        }
        case 'shieldHit':
          if (!roof) this.fx.shieldHit(e.x, e.y, m.fighters[e.v].palette.glow);
          break;
        case 'parry':
          this.fx.parry(e.x, e.y);
          this.flash = Math.max(this.flash, 3);
          break;
        case 'shieldBreak':
          if (!roof) this.fx.shieldBreak(e.x, e.y, m.fighters[e.v].palette.glow);
          this.cam.shake(6, 16);
          break;
        case 'ko': {
          const f = m.fighters[e.v];
          if (roof) {
            if (!this.flung.add(m, e, this.cam.toScreen(e.x, e.y, this.W, this.H)[0] / this.W, glow(e.v))) this.beams.add(e.x, e.y, glow(e.v));
          }
          else if (e.side === 'top' && (e.v + m.frame) % 3 === 0) this.fx.twinkle(e.x, e.y - 15);
          else this.fx.koBlast(e.x, e.y, e.side, fighterColor(m, f));
          this.cam.shake(10, 26);
          this.flash = Math.max(this.flash, 4);
          break;
        }
        case 'jump':
          this.fx.jumpRing(e.x, e.y, e.air);
          break;
        case 'land':
          this.fx.landDust(e.x, e.y, e.hard);
          break;
        case 'dash':
          this.fx.dust(e.x, e.y, e.dir, 3, true);
          break;
        case 'tech':
          this.fx.parry(e.x, e.y);
          break;
        case 'charge':
          this.fx.glint(e.x + (Math.random() - 0.5) * 8, e.y + (Math.random() - 0.5) * 8, '#ffffff');
          break;
        case 'reflect':
          this.fx.shieldHit(e.x, e.y, '#7ff6ff');
          break;
        case 'respawn':
          this.fx.jumpRing(e.x, e.y, true);
          break;
        case 'enter':
          if (!roof) this.fx.enter(e.x, e.y, e.fx, m.fighters[e.v].palette.glow);
          if (e.fx === 'slam') this.cam.shake(m.fighters[e.v].attrs.weight > 115 ? 5 : 2.5, 12);
          else if (e.fx === 'step' && m.fighters[e.v].attrs.weight > 115) this.cam.shake(1.4, 6);
          break;
        case 'blast':
          if (!(roof && m.fighters.some((f) => f.char.id === 'wraith'))) this.fx.explosion(e.x, e.y, e.r);
          this.cam.shake(Math.min(7, 2 + e.r * 0.2), 12);
          break;
      }
    }
  }

  /** The color of a fighter's own light on the lifelike maps. */
  private glowOf(m: Match): (i: number) => string {
    return (i) => LIGHT[m.fighters[i].char.id] ?? fighterColor(m, m.fighters[i]);
  }

  /** Per-frame effects that follow fighters (launch trails, run dust). */
  tick(m: Match): void {
    this.fx.update();
    this.beams.tick();
    this.hud.update(m);
    if (this.flash > 0) this.flash--;
    if (this.koZoom > 0) this.koZoom--;
    const roof = this.roofFor(m);
    if (roof) {
      this.rooftopFx.tick();
      this.flight.tick(m, this.glowOf(m));
      if (this.flung.tick()) this.cam.shake(9, 16);
      roof.tick(m);
      return;
    }
    for (const f of m.fighters) {
      const sp = Math.hypot(f.kbx, f.kby);
      if (f.state === 'hitstun' && sp > 1.6 && f.hitlag === 0) this.fx.trail(f.x, f.centerY(), sp, fighterColor(m, m.fighters[f.lastHitBy] ?? f));
      if (f.state === 'run' && m.frame % 9 === 0) this.fx.dust(f.x, f.y, f.facing, 1, false);
      if (f.state === 'runBrake' && m.frame % 3 === 0) this.fx.dust(f.x + f.facing * 2, f.y, -f.facing, 1, false);
    }
  }

  private shown: Between | null = null;
  private seen = { t: -1, step: -1, freeze: 0, part: 0, still: false, body: 0 };
  /**
   * Draw one picture. The lifelike maps show the moment between the last two steps of the fight, both on
   * screens that are not 60 Hz and in slow motion.
   */
  frame(m: Match, t: number, at?: Battle['show']): void {
    const roof = this.roofFor(m);
    if (!roof || !at || this.matchRef !== m) {
      this.shown = null;
      this.seen.t = this.seen.step = -1;
      if (roof) roof.between = null;
      this.picture(m, t, false);
      return;
    }
    const s = (this.shown ??= new Between());
    const n = this.seen;
    // While the game is paused no step comes, and the picture must stand still at the last one.
    if (n.t !== t) n.still = false;
    else if (pace.part < n.part) n.still = true;
    n.part = pace.part;
    const p = n.still ? 1 : pace.part;
    if (n.t !== t) {
      n.t = t;
      this.cam.update(m, this.W, this.H);
      s.look(this.cam);
    }
    const slow = 4;
    // On the freeze of a finishing blow, the bodies creep on a little instead of turning to stone.
    const creep = at.freeze > 0 && at.freeze !== n.freeze && at.freeze % slow === 1;
    if (n.step !== at.step || creep) {
      roof.advance(m, ++n.body);
      if (n.step !== at.step) s.take(m);
      n.step = at.step;
    }
    n.freeze = at.freeze;
    const part = Math.min(1, (at.wait + p) / at.stretch);
    roof.between = part;
    roof.bodyPart = at.freeze > 0 ? (((at.freeze - 1) % slow) + p) / slow : part;
    roof.clock = p - 1;
    // Everything stands at its in-between place only while this picture is drawn. Then the true places are put back.
    s.place(m, this.cam, part, p);
    try {
      this.picture(m, t, true);
    } finally {
      s.restore(m, this.cam);
    }
  }

  private picture(m: Match, t: number, held: boolean): void {
    if (this.matchRef !== m) {
      this.matchRef = m;
      this.cam.reset(m, this.W, this.H);
      this.fx.list.length = 0;
      this.beams.clear();
      this.rooftopFx.clear();
      this.flight.clear();
      this.flung.clear();
    }
    const { ctx, W, H, dpr } = this;
    const roof = this.roofFor(m);
    this.cam.close = roof && rooftop.city !== 'la' ? (rooftop.city === 'fantasy' ? 1.5 : 1) : 0;
    this.cam.guard = !!roof;
    if (!held) this.cam.update(m, W, H);
    if (roof) {
      roof.lenses = this.watchOut(m, t, roof.ready);
      roof.flung = this.flung.places(this.seen.part);
      roof.pane = this.flung.pane(this.seen.part);
    }
    // The menu's still picture covers the screen until the lifelike view is there.
    if (!roof && this.coming && showsRooftop(m.stage.def.id)) return;
    const w3 = roof ?? this.world;
    const letters = !roof && !!w3 && isAscii();
    if (w3 && letters) {
      // Letters look: sparks, trails, shields and shots go into a small picture first. The 3D view
      // then turns the scene and that picture into letters together.
      const k = 1 / 3;
      const fw = Math.max(2, Math.round(this.canvas.width * k));
      const fh = Math.max(2, Math.round(this.canvas.height * k));
      if (!this.fxCanvas) this.fxCanvas = document.createElement('canvas');
      if (this.fxCanvas.width !== fw || this.fxCanvas.height !== fh) {
        this.fxCanvas.width = fw;
        this.fxCanvas.height = fh;
      }
      const fctx = this.fxCanvas.getContext('2d')!;
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.clearRect(0, 0, fw, fh);
      this.wctx = fctx;
      this.wk = fw / this.canvas.width;
      this.setWorld();
      this.drawWorldFx(m, t);
      this.wctx = ctx;
      this.wk = 1;
      w3.show(true);
      this.world?.render(m, this.cam, W, H, t, this.fxCanvas, Math.min(1, this.koZoom * 0.07));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else if (w3) {
      w3.show(true);
      w3.render(m, this.cam, W, H, t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else drawBackground(ctx, m.stage.def.theme, this.cam, W, H, dpr, t);

    if (this.koZoom > 0 && !letters) {
      // Darken the world behind the dramatic zoom.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = `rgba(10,0,8,${Math.min(roof ? 0.38 : 0.75, this.koZoom * 0.05)})`;
      ctx.fillRect(0, 0, W, H);
    }

    this.setWorld();
    if (!w3) drawStage(ctx, m.stage, t);

    if (!w3) for (const f of m.fighters) this.drawShadow(m, f);
    if (!w3) {
      const order = [...m.fighters].sort((a, b) => Number(a.state === 'attack') - Number(b.state === 'attack'));
      for (const f of order) this.drawOne(f, t);
    }
    if (!letters) this.drawWorldFx(m, t);
    if (this.showBoxes) for (const f of m.fighters) if (f.state !== 'dead') drawBoxes(ctx, f, this.showBoxes !== 'hits');

    this.beams.draw(ctx, W, H, dpr, this.seen.part, (x, y) => this.cam.toScreen(x, y, W, H));
    if (roof) this.flung.draw(ctx, W, H, dpr, this.seen.part);
    if (roof?.ready) this.drawRings(m, roof.lenses);
    else if (!this.cam.portrait) this.drawOffscreen(m, t);
    if (this.koZoom > 0 && !letters && !roof) this.speedLines(t);
    if (!this.hudOff && !this.cam.portrait) this.hud.draw(ctx, m, W, H, dpr, t, roof ? (x, y) => this.cam.toScreen(x, y, W, H) : undefined);
    this.drawCountdown(m);

    if (this.flash > 0 && !roof) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.08})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  setWorld(): void {
    const z = this.cam.zoom * this.dpr * this.wk;
    this.wctx.setTransform(z, 0, 0, -z, (this.W / 2 + this.cam.sx) * this.dpr * this.wk - this.cam.x * z, (this.H / 2 + this.cam.sy) * this.dpr * this.wk + this.cam.y * z);
  }

  /** Everything in the world that is not a body or the stage: respawn plates, weapon trails, shields, shots, sparks. */
  private drawWorldFx(m: Match, t: number): void {
    const ctx = this.wctx;
    const roof = this.roofFor(m);
    if (roof) this.flight.draw(ctx, m, this.seen.part, this.glowOf(m), t);
    else for (const f of m.fighters) if (f.state === 'respawn') drawRespawnPlatform(ctx, f.x, f.y, fighterColor(m, f), t);
    if (roof) drawAttackOverlays(ctx, m, t);
    else this.drawTrails(m);
    // The lifelike maps have a shield of their own, in 3D (rooftop/shield.ts).
    if (!roof) for (const f of m.fighters) if (f.isShielding()) drawShield(ctx, f, t);
    for (const p of m.projectiles) {
      if (roof && drawCustomShot(ctx, p, t)) continue;
      this.drawProjectile(p, t);
    }
    if (roof) this.rooftopFx.draw(ctx);
    this.fx.draw(ctx);
  }

  private drawOne(f: Fighter, t: number): void {
    if (f.state === 'dead' || f.offstage) return;
    let alpha = 1;
    let tint: string | null = null;
    if (f.isIntangible()) {
      if (f.invincible > 0 || f.state === 'respawn') alpha = t % 8 < 4 ? 0.55 : 1;
      else alpha = 0.55;
    }
    if (f.hitlag > 0 && f.pending && f.hitlag % 4 < 2) tint = '#ffffff';
    if (f.state === 'attack' && f.charging && t % 6 < 3) tint = '#fff6c8';
    if (f.state === 'dizzy' && t % 20 < 4) tint = '#ffd6f0';
    drawFighter(this.ctx, f, { time: t, tint, alpha });
  }

  private drawShadow(m: Match, f: Fighter): void {
    if (f.state === 'dead') return;
    const gy = m.groundYBelow(f.x, f.y);
    if (gy === null) return;
    const h = f.y - gy;
    if (h > 60) return;
    const k = 1 - h / 60;
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(0,0,0,${0.32 * k})`;
    ctx.beginPath();
    ctx.ellipse(f.x, gy + 0.1, f.attrs.width * (1.3 - 0.4 * (1 - k)), 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTrails(m: Match): void {
    const ctx = this.wctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const f of m.fighters) {
      const tr = f.trail;
      if (tr.length < 2) continue;
      const color = f.move?.trail?.color ?? f.palette.glow;
      const width = f.move?.trail?.width ?? 2.2;
      for (let i = 1; i < tr.length; i++) {
        const k = i / tr.length;
        ctx.globalAlpha = k * 0.7;
        ctx.strokeStyle = color;
        ctx.lineWidth = width * k * 1.6;
        ctx.beginPath();
        ctx.moveTo(tr[i - 1].x, tr[i - 1].y);
        ctx.lineTo(tr[i].x, tr[i].y);
        ctx.stroke();
        ctx.globalAlpha = k * 0.9;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = width * k * 0.45;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawProjectile(p: Projectile, t: number): void {
    const ctx = this.wctx;
    const d = p.def;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    switch (d.look) {
      case 'fireball': {
        for (let i = 4; i >= 1; i--) {
          ctx.globalAlpha = 0.18 * (5 - i) * 0.6;
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.arc(p.x - p.vx * i * 1.3, p.y - p.vy * i * 1.3, d.r * (1 - i * 0.12), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, d.r * 1.8);
        g.addColorStop(0, '#fffbe0');
        g.addColorStop(0.35, '#ffd060');
        g.addColorStop(0.7, rgba(d.color, 0.8));
        g.addColorStop(1, rgba(d.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, d.r * 1.8 * (1 + Math.sin(t * 0.6) * 0.08), 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'laser': {
        const len = 7;
        const ux = Math.sign(p.vx) || 1;
        ctx.strokeStyle = d.color;
        ctx.lineCap = 'round';
        ctx.lineWidth = d.r * 1.6;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(p.x - ux * len, p.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = d.r * 0.6;
        ctx.stroke();
        break;
      }
      case 'breath':
      case 'radio': {
        // Radio waves: three arcs, one behind the other, that open as they fly.
        const way = Math.sign(p.vx) || 1, open = Math.min(1, p.age / 9), fade = Math.min(1, p.life / 6);
        ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const r = d.r * (0.55 + 0.5 * open) * (1.25 - i * 0.34);
          for (const [w, a, c] of [[0.9, 0.22, d.color], [0.32, 0.95, '#f2fbff']] as const) {
            ctx.globalAlpha = a * fade * (1 - i * 0.2);
            ctx.strokeStyle = c;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.arc(p.x - way * (0.9 + i * 0.5), p.y, r, way > 0 ? -0.95 : Math.PI - 0.95, way > 0 ? 0.95 : Math.PI + 0.95);
            ctx.stroke();
          }
        }
        break;
      }
      case 'bullet': {
        // A tracer: a thin bright line along its way, with a warm glow round it.
        const v = Math.hypot(p.vx, p.vy) || 1, ux = p.vx / v, uy = p.vy / v, len = Math.min(6.5, p.age * v + 1);
        ctx.lineCap = 'round';
        for (const [w, a, c] of [[1.5, 0.28, d.color], [0.7, 0.7, d.color], [0.26, 1, '#fffaf0']] as const) {
          ctx.globalAlpha = a;
          ctx.strokeStyle = c;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(p.x - ux * len, p.y - uy * len);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        break;
      }
      case 'spark': {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, d.r * 2);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.4, rgba(d.color, 0.9));
        g.addColorStop(1, rgba(d.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, d.r * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.25;
        for (let i = 0; i < 4; i++) {
          const a = t * 0.7 + i * 1.6;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(a) * d.r * 2.2, p.y + Math.sin(a) * d.r * 2.2);
          ctx.stroke();
        }
        break;
      }
      case 'wave':
      case 'blade': {
        const ux = Math.sign(p.vx) || 1;
        ctx.strokeStyle = d.color;
        ctx.lineWidth = d.r * 0.6;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(p.x - ux * d.r, p.y, d.r * 1.4, ux > 0 ? -1.1 : Math.PI - 1.1, ux > 0 ? 1.1 : Math.PI + 1.1);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = d.r * 0.2;
        ctx.stroke();
        break;
      }
      case 'bomb': {
        // A small dark charge with a blinking light: a grenade or a sticky bomb.
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = d.color;
        ctx.strokeStyle = '#0c0910';
        ctx.lineWidth = 0.4;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, d.r, d.r * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (Math.floor(p.age / (p.life < 40 ? 4 : 10)) % 2 === 0) {
          ctx.fillStyle = '#ff3a2a';
          ctx.beginPath();
          ctx.arc(p.x, p.y + d.r * 0.55, d.r * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'shell': {
        // A slim missile body pointing where it flies, with a flame and a smoke tail.
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const ux = p.vx / sp;
        const uy = p.vy / sp;
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = 'rgba(200,196,190,0.35)';
        ctx.lineWidth = d.r * 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - ux * d.r * 1.5, p.y - uy * d.r * 1.5);
        ctx.lineTo(p.x - ux * d.r * 6, p.y - uy * d.r * 6);
        ctx.stroke();
        ctx.strokeStyle = d.color;
        ctx.lineWidth = d.r * 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x - ux * d.r * 1.4, p.y - uy * d.r * 1.4);
        ctx.lineTo(p.x + ux * d.r * 1.4, p.y + uy * d.r * 1.4);
        ctx.stroke();
        ctx.fillStyle = '#ffb02e';
        ctx.beginPath();
        ctx.arc(p.x - ux * d.r * 1.8, p.y - uy * d.r * 1.8, d.r * 0.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'hoop': {
        // A ring seen from a little above, in the same blend of colors as the fighter who threw it.
        ctx.globalCompositeOperation = 'source-over';
        const pal = p.owner.palette;
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin(p.age * 0.32) * 0.28);
        const g = ctx.createLinearGradient(-d.r, d.r * 0.5, d.r, -d.r * 0.5);
        g.addColorStop(0, pal.main);
        g.addColorStop(0.5, pal.accent);
        g.addColorStop(1, pal.skin);
        ctx.strokeStyle = g;
        ctx.lineWidth = d.r * 0.42;
        ctx.beginPath();
        ctx.ellipse(0, 0, d.r * 1.15, d.r * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'gyro': {
        // A spinning top seen from the side: the rim is a flat ellipse, and its marks run round it.
        ctx.globalCompositeOperation = 'source-over';
        const wob = Math.sin(p.age * 0.23) * 0.09;
        ctx.translate(p.x, p.y - d.r * 0.1);
        ctx.rotate(wob);
        const r = d.r;
        const metal = ctx.createLinearGradient(-r, 0, r, 0);
        metal.addColorStop(0, '#4a4e54'); metal.addColorStop(0.35, '#e8eaea'); metal.addColorStop(0.6, '#9a9ea2'); metal.addColorStop(1, '#3a3d42');
        ctx.fillStyle = metal;
        ctx.beginPath();
        ctx.moveTo(-r * 0.12, -r * 0.9); ctx.lineTo(r * 0.12, -r * 0.9); ctx.lineTo(r * 0.3, -r * 0.1); ctx.lineTo(r * 0.06, r * 1.0); ctx.lineTo(-r * 0.06, r * 1.0); ctx.lineTo(-r * 0.3, -r * 0.1);
        ctx.closePath(); ctx.fill();
        const rim = ctx.createLinearGradient(-r, 0, r, 0);
        rim.addColorStop(0, '#3c0b12'); rim.addColorStop(0.4, '#d2404c'); rim.addColorStop(1, '#4a0e16');
        ctx.fillStyle = rim;
        ctx.beginPath(); ctx.ellipse(0, r * 0.12, r * 1.06, r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = metal;
        ctx.beginPath(); ctx.ellipse(0, r * 0.02, r * 0.98, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(20,22,26,0.7)';
        ctx.lineWidth = 0.14;
        for (let i = 0; i < 3; i++) {
          const a = p.age * 0.9 + (i * Math.PI * 2) / 3;
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.3, r * 0.02 + Math.sin(a) * r * 0.09); ctx.lineTo(Math.cos(a) * r * 0.9, r * 0.02 + Math.sin(a) * r * 0.27); ctx.stroke();
        }
        break;
      }
      case 'rock': {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = d.color;
        ctx.strokeStyle = '#0c0910';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + p.age * 0.15;
          const r = d.r * (0.85 + ((i * 37) % 10) / 40);
          if (i === 0) ctx.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
          else ctx.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  /** One window for each fighter who is out of the picture. None while they still come in: the camera shows each in turn. It opens and closes softly and glides along the edge. */
  private out: { x: number; y: number; k: number; on: boolean; ang: number }[] = [];
  private outAt = 0;
  private watchOut(m: Match, t: number, ready: boolean): Lens[] {
    const { W, H, cam } = this;
    // By the game's own clock, so a stutter does not make it jump, and a pause holds it still.
    const now = (t + this.seen.part) * (1000 / 60);
    const dt = Math.max(0, Math.min(50, now - this.outAt));
    this.outAt = now;
    const s = Math.min(W / 1280, H / 720);
    const R = 60 * s, gap = 20 * s;
    const list: Lens[] = [];
    m.fighters.forEach((f, i) => {
      const o = (this.out[i] ??= { x: 0, y: 0, k: 0, on: false, ang: 0 });
      if (t < 2) Object.assign(o, { k: 0, on: false });
      const [sx, sy] = cam.toScreen(f.x, f.centerY(), W, H);
      // Out by a little to open, back in by a little to close, so it never flutters at the edge.
      const edge = o.on ? -14 * s : 8 * s;
      o.on = ready && !this.hudOff && !cam.portrait && m.phase !== 'countdown' && f.state !== 'dead' && f.state !== 'respawn' && (sx < -edge || sx > W + edge || sy < -edge || sy > H + edge);
      if (o.on) {
        const bx = Math.max(R + gap, Math.min(W - R - gap, sx));
        const by = Math.max(R + gap, Math.min(H - R - 96 * s, sy));
        const go = o.k < 0.03 ? 1 : 1 - Math.exp(-dt / 80);
        o.x += (bx - o.x) * go;
        o.y += (by - o.y) * go;
        o.ang = Math.atan2(sy - o.y, sx - o.x);
      }
      o.k += ((o.on ? 1 : 0) - o.k) * (1 - Math.exp(-dt / 60));
      if (o.k > 0.02) list.push({ i, x: o.x / W, y: o.y / H, r: (R * (0.72 + 0.28 * o.k)) / H, k: o.k });
    });
    return list;
  }

  /** The ring around each window, and a small pointer toward the fighter. */
  private drawRings(m: Match, list: Lens[]): void {
    const { ctx, W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const l of list) {
      const x = l.x * W, y = l.y * H, r = l.r * H, a = this.out[l.i].ang;
      ctx.save();
      ctx.globalAlpha = l.k;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = r * 0.2;
      ctx.lineWidth = Math.max(1.5, r * 0.045);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = fighterColor(m, m.fighters[l.i]);
      ctx.beginPath();
      ctx.moveTo(r * 1.27, 0);
      ctx.lineTo(r * 1.08, -r * 0.15);
      ctx.lineTo(r * 1.08, r * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private drawOffscreen(m: Match, t: number): void {
    const { ctx, W, H, dpr, cam } = this;
    for (const f of m.fighters) {
      if (f.state === 'dead') continue;
      const [sx, sy] = cam.toScreen(f.x, f.centerY(), W, H);
      const margin = 10;
      if (sx > -margin && sx < W + margin && sy > -margin && sy < H + margin) continue;
      const R = 34;
      const bx = Math.max(R + 12, Math.min(W - R - 12, sx));
      const by = Math.max(R + 12, Math.min(H - R - 110, sy));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      // A square window with a thin outline in the player's color.
      ctx.beginPath();
      ctx.rect(Math.round(bx - R) + 0.5, Math.round(by - R) + 0.5, R * 2, R * 2);
      ctx.fillStyle = 'rgba(14,14,14,0.85)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = fighterColor(m, f);
      ctx.stroke();
      ctx.clip();
      const k = R / 12;
      ctx.setTransform(k * dpr, 0, 0, -k * dpr, (bx - f.x * k) * dpr, (by + f.centerY() * k) * dpr);
      drawFighterAny(ctx, f, { time: t });
      ctx.restore();
      // Pointer toward the fighter.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ang = Math.atan2(sy - by, sx - bx);
      ctx.fillStyle = fighterColor(m, f);
      ctx.beginPath();
      ctx.moveTo(bx + Math.cos(ang) * (R + 12), by + Math.sin(ang) * (R + 12));
      ctx.lineTo(bx + Math.cos(ang + 0.35) * (R + 2), by + Math.sin(ang + 0.35) * (R + 2));
      ctx.lineTo(bx + Math.cos(ang - 0.35) * (R + 2), by + Math.sin(ang - 0.35) * (R + 2));
      ctx.closePath();
      ctx.fill();
    }
  }

  private speedLines(t: number): void {
    const { ctx, W, H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cx = W / 2;
    const cy = H / 2;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 + Math.sin(i * 12.9 + Math.floor(t / 2)) * 0.05;
      const r0 = Math.min(W, H) * (0.32 + ((i * 37) % 10) / 40);
      const r1 = Math.max(W, H);
      ctx.strokeStyle = rgba(this.koColor, 0.25);
      ctx.lineWidth = 2 + (i % 3) * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCountdown(m: Match): void {
    const { ctx, W, H, dpr } = this;
    if (m.phase === 'countdown') {
      const c = m.countdown;
      const n = Math.ceil(c / 50);
      const k = 1 - (c % 50) / 50;
      if (n >= 1 && n <= 3) bigText(ctx, String(n), W / 2, H * 0.42, Math.min(W, H) * (0.22 - k * 0.05), '#ffd447', dpr, 1 - k * 0.6);
    } else if (m.phase === 'play' && m.frame < 400) {
      const since = m.frame - 150;
      if (since >= 0 && since < 45) bigText(ctx, 'GO!', W / 2, H * 0.42, Math.min(W, H) * (0.2 + since * 0.004), '#ff5a36', dpr, 1 - since / 45);
    }
    if (m.cfg.time > 0 && m.phase !== 'countdown') {
      const s = Math.max(0, Math.ceil(m.timeLeft / 60));
      const txt = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      bigText(ctx, txt, W / 2, 34, 30, s <= 10 ? '#ff5a36' : '#ffffff', dpr, 1, 0);
    }
  }
}
