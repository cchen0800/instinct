// What a CPU knows about a fighter's moves: when each one hits, where, and how hard.
// Built once per character by sampling every move's animation the same way the game does,
// so the numbers match the real hitboxes exactly.
import { approach } from '../math.ts';
import { Match } from '../match.ts';
import { basePose, compileAnim, computeJoints, sampleAnim, type Joints } from '../rig.ts';
import type { StageDef } from '../stage.ts';
import { clockOf, stepOf } from '../tempo.ts';
import { type CharacterDef, type HitboxDef, type MoveDef, NEUTRAL_INPUT, type ProjectileDef } from '../types.ts';

export type MoveKind = 'jab' | 'tilt' | 'smash' | 'dash' | 'aerial' | 'special' | 'grab' | 'throw' | 'other';

/** One hitbox on one frame, in the body frame (x forward, y up, origin at the feet). */
export interface Box {
  x: number;
  y: number;
  r: number;
  h: HitboxDef;
}

export interface MoveInfo {
  id: string;
  def: MoveDef;
  kind: MoveKind;
  /**
   * First and last step with a hitbox (or the step a projectile appears). Every time here counts steps of
   * the fight, not frames of the move: a wind-up plays some frames two at a time (tempo.ts).
   */
  start: number;
  end: number;
  /** First step the fighter can act again, and the length in steps. */
  faf: number;
  len: number;
  /** Hitboxes by frame (index = step of the move). */
  frames: Box[][];
  /** Area covered by every hitbox over the whole move, body frame, radius included. */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Strongest single hit: damage and knockback at 100%. */
  dmg: number;
  kb100: number;
  /** Total damage if every hit group connects. */
  total: number;
  /** Launch angle of the strongest hit (degrees, 361 = Sakurai). */
  ang: number;
  air: boolean;
  landLag: number;
  /** Fighter's own movement by step (body frame). Ground moves are played in a private match, so scripted motion counts. */
  dx: number[];
  dy: number[];
  proj?: { def: ProjectileDef; frame: number; range: number };
  /** Hits behind the fighter too. */
  behind: boolean;
  /** A ground move that can slide off a ledge. */
  slides: boolean;
}

export interface CharKnowledge {
  moves: Map<string, MoveInfo>;
  /** Fastest grounded attack (frames to first hit). */
  fastestGround: MoveInfo | null;
  fastestAir: MoveInfo | null;
}

const cache = new WeakMap<CharacterDef, CharKnowledge>();

export function knowledgeOf(c: CharacterDef): CharKnowledge {
  let k = cache.get(c);
  if (!k) {
    k = build(c);
    cache.set(c, k);
  }
  return k;
}

const SKIP = new Set(['pummel', 'ledgeAttack', 'getupAttack']);

/** A huge flat floor with no edges, for watching where a move carries the fighter. */
const LAB: StageDef = {
  id: 'lab',
  name: 'Lab',
  subtitle: '',
  solids: [{ x1: -2000, x2: 2000, top: 0, bottom: -50, ledges: false }],
  platforms: [],
  blast: { left: -9000, right: 9000, top: 9000, bottom: -1000 },
  cam: { left: -2000, right: 2000, top: 2000, bottom: -100 },
  spawns: [[0, 0], [1500, 0]],
  respawn: [[0, 50], [1500, 50]],
  theme: 'void',
};

/**
 * Where a grounded move carries the fighter, frame by frame, in the body frame (x forward, y up).
 * The move plays in a private match with nobody in range, so motion from scripts counts as well as
 * velocity keys. Returns null if the move does not start there.
 */
function playMotion(c: CharacterDef, id: string, def: MoveDef): { dx: number[]; dy: number[] } | null {
  try {
    const m = new Match({
      stage: LAB,
      players: [
        { char: c, palette: 0, team: 0, cpu: 0, name: 'lab' },
        { char: c, palette: 1, team: 1, cpu: 0, name: 'dummy' },
      ],
      stocks: 1,
      time: 0,
      teams: false,
      seed: 1,
    });
    m.phase = 'play';
    m.countdown = 0;
    for (const f of m.fighters) f.go('idle');
    const f = m.fighters[0];
    const x0 = f.x;
    const y0 = f.y;
    const face = f.facing;
    // Start the move inside the next update, where a player's press would start it.
    const hook = f as unknown as { runState: (mm: Match) => void };
    hook.runState = (mm: Match) => {
      Reflect.deleteProperty(f, 'runState');
      f.startMove(id, mm);
    };
    const dx = [0];
    const dy = [0];
    const inputs = [NEUTRAL_INPUT, NEUTRAL_INPUT];
    let on = true;
    for (let fr = 1; fr <= stepOf(def, def.len); fr++) {
      m.step(inputs);
      if (fr === 1 && f.move !== def) return null;
      on = on && f.state === 'attack' && f.move === def;
      dx[fr] = on ? (f.x - x0) * face : dx[fr - 1];
      dy[fr] = on ? f.y - y0 : dy[fr - 1];
    }
    return { dx, dy };
  } catch {
    return null;
  }
}

function kindOf(id: string, def: MoveDef): MoveKind {
  if (def.throw) return 'throw';
  if (id === 'grab' || id === 'dashGrab') return 'grab';
  if (id.startsWith('jab')) return 'jab';
  if (id === 'ftilt' || id === 'utilt' || id === 'dtilt') return 'tilt';
  if (id === 'fsmash' || id === 'usmash' || id === 'dsmash') return 'smash';
  if (id === 'dashAttack') return 'dash';
  if (def.air) return 'aerial';
  if (def.special) return 'special';
  return 'other';
}

function bonePos(j: Joints, h: HitboxDef, weapon: number): { x: number; y: number } {
  let x = 0;
  let y = 0;
  if (h.bone === 'wpn') {
    const t = (h.along ?? weapon) / (weapon || 1);
    x = j.wpn.x + (j.wpnTip.x - j.wpn.x) * t;
    y = j.wpn.y + (j.wpnTip.y - j.wpn.y) * t;
  } else if (h.bone) {
    x = j[h.bone].x;
    y = j[h.bone].y;
  }
  return { x: x + (h.x ?? 0), y: y + (h.y ?? 0) };
}

function build(c: CharacterDef): CharKnowledge {
  const moves = new Map<string, MoveInfo>();
  const base = basePose(c.rig);
  for (const [id, def] of Object.entries(c.moves)) {
    if (SKIP.has(id)) continue;
    const comp = compileAnim(c.rig, def.anim, base);
    const frames: Box[][] = [];
    let start = 999;
    let end = 0;
    let minX = 99;
    let maxX = -99;
    let minY = 99;
    let maxY = -99;
    let dmg = 0;
    let kb100 = 0;
    let ang = 361;
    const groups = new Map<number, number>();
    const clock = clockOf(def);
    const len = stepOf(def, def.len);
    for (let s = 1; s <= len; s++) {
      const f = Math.min(def.len, clock.frame[s]);
      const list: Box[] = [];
      const active = def.hit.filter((h) => f >= h.f[0] && f <= h.f[1]);
      if (active.length) {
        const j = computeJoints(c.rig, sampleAnim(comp, f));
        for (const h of active) {
          const p = bonePos(j, h, c.rig.weapon);
          list.push({ x: p.x, y: p.y, r: h.r, h });
          start = Math.min(start, s);
          end = Math.max(end, s);
          minX = Math.min(minX, p.x - h.r);
          maxX = Math.max(maxX, p.x + h.r);
          minY = Math.min(minY, p.y - h.r);
          maxY = Math.max(maxY, p.y + h.r);
          const kb = Match.knockback(h, h.dmg, 100 + h.dmg, 100);
          if (h.dmg > dmg || (h.dmg === dmg && kb > kb100)) {
            dmg = h.dmg;
            ang = h.ang;
          }
          kb100 = Math.max(kb100, h.link ? 0 : kb);
          const g = h.group ?? 0;
          groups.set(g, Math.max(groups.get(g) ?? 0, h.dmg));
        }
      }
      frames[s] = list;
    }
    let proj: MoveInfo['proj'];
    if (def.shoot?.length) {
      const [shot, pd] = def.shoot[0];
      const pf = stepOf(def, shot);
      start = Math.min(start, pf);
      end = Math.max(end, pf);
      proj = { def: pd, frame: pf, range: pd.speed * pd.life };
      dmg = Math.max(dmg, pd.hit.dmg);
      groups.set(-1, pd.hit.dmg);
      minX = Math.min(minX, 0);
      maxX = Math.max(maxX, Math.min(120, proj.range));
      minY = Math.min(minY, 0);
      maxY = Math.max(maxY, 8);
    }
    const isGrab = def.hit.some((h) => h.grab);
    if (start === 999 && !def.throw) continue;
    // Own motion. Ground moves are played for real; aerials and throws use their velocity keys
    // (air drift is left to the planner).
    const played = def.air || def.throw ? null : playMotion(c, id, def);
    const dx: number[] = played?.dx ?? [0];
    const dy: number[] = played?.dy ?? [0];
    let vx = 0;
    let vy = 0;
    let x = 0;
    let y = 0;
    for (let s = 1; s <= len && !played; s++) {
      for (let f = s > 1 ? clock.frame[s - 1] + 1 : 1; def.vel && f <= Math.min(def.len, clock.frame[s]); f++) {
        for (const k of def.vel) {
          if (f < k.f || f > (k.until ?? k.f)) continue;
          if (k.vx !== undefined) vx = k.set ? k.vx : vx + k.vx;
          if (k.vy !== undefined) vy = k.set ? k.vy : vy + k.vy;
        }
      }
      x += vx;
      y = Math.max(0, y + vy);
      if (!def.air) vx = approach(vx, 0, c.attrs.traction * (def.traction ?? 1));
      vy = y > 0 ? Math.max(vy - c.attrs.gravity * (def.gravity ?? 1), -c.attrs.fall) : 0;
      dx[s] = x;
      dy[s] = y;
    }
    moves.set(id, {
      id,
      def,
      kind: isGrab ? 'grab' : kindOf(id, def),
      start: start === 999 ? stepOf(def, def.throw?.f ?? 1) : start,
      end,
      faf: stepOf(def, def.faf ?? def.len + 1),
      len,
      frames,
      minX,
      maxX,
      minY,
      maxY,
      dmg,
      kb100,
      total: [...groups.values()].reduce((a, b) => a + b, 0),
      ang,
      air: !!def.air,
      landLag: def.landLag ?? 10,
      dx,
      dy,
      proj,
      behind: minX < -1,
      slides: def.edgeStop === false,
    });
  }
  let fastestGround: MoveInfo | null = null;
  let fastestAir: MoveInfo | null = null;
  for (const mi of moves.values()) {
    if (mi.kind === 'throw' || mi.kind === 'grab' || mi.proj || mi.dmg <= 0) continue;
    if (mi.kind === 'aerial') {
      if (!fastestAir || mi.start < fastestAir.start) fastestAir = mi;
    } else if (mi.kind !== 'special' && mi.kind !== 'other') {
      if (!fastestGround || mi.start < fastestGround.start) fastestGround = mi;
    }
  }
  return { moves, fastestGround, fastestAir };
}

/**
 * Does this move hit a target at (tx, ty) relative to the attacker's feet (body frame, x forward)?
 * `t0` is the step of the move right now (0 = not started yet), so frames t0+1 .. t0+horizon are checked.
 * The target moves at (tvx, tvy) per frame relative to the attacker. Returns the first step
 * that hits, or 0. `half` and `tall` describe the target's body as a box standing on its feet.
 */
export function firstHitFrame(mi: MoveInfo, tx: number, ty: number, half: number, tall: number, t0 = 0, horizon = 999, tvx = 0, tvy = 0): number {
  const last = Math.min(mi.end, t0 + horizon);
  const bx0 = mi.dx[t0] ?? 0;
  const by0 = mi.dy[t0] ?? 0;
  for (let f = Math.max(t0 + 1, mi.start); f <= last; f++) {
    const boxes = mi.frames[f];
    if (!boxes || !boxes.length) continue;
    const t = f - t0;
    const ox = tx + tvx * t - ((mi.dx[f] ?? 0) - bx0);
    const oy = ty + tvy * t - ((mi.dy[f] ?? 0) - by0);
    for (const b of boxes) {
      if (b.h.grab && ty + tvy * t > 1.5) continue;
      // Distance from the hitbox center to the target's body box.
      const cx = Math.max(ox - half, Math.min(b.x, ox + half));
      const cy = Math.max(oy, Math.min(b.y, oy + tall));
      const ddx = b.x - cx;
      const ddy = b.y - cy;
      if (ddx * ddx + ddy * ddy <= b.r * b.r) return f;
    }
  }
  return 0;
}
