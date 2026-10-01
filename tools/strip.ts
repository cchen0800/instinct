// Render a move or animation frame by frame into one PNG, with hitboxes, for checking animation by eye.
// Usage: node tools/strip.ts <char> <move|anim:name> [every=2] [cols=8]
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { charById } from '../src/characters/index.ts';
import { defaultAnims } from '../src/sim/anims.ts';
import { Fighter } from '../src/sim/fighter.ts';
import { basePose, compileAnim, computeJoints, sampleAnim } from '../src/sim/rig.ts';
import type { AnimDef, AnimId } from '../src/sim/types.ts';
import { drawFighter } from '../src/render/fighter-draw.ts';

const [charId = 'blaze', what = 'fsmash', everyArg = '2', colsArg = '8'] = process.argv.slice(2);
const every = Number(everyArg);
const cols = Number(colsArg);
const ch = charById(charId);
const f = new Fighter(0, ch, { palette: 0, team: 0, stocks: 1, cpuLevel: 0, name: 'x' });
f.spawn(0, 0, 1);

let anim: AnimDef;
let len: number;
const mv = what.startsWith('anim:') ? null : ch.moves[what];
if (mv) {
  anim = mv.anim;
  len = mv.len;
} else {
  const id = what.slice(5) as AnimId;
  anim = ch.anims[id] ?? defaultAnims(ch)[id];
  len = anim.loop ?? Math.max(...anim.keys.map((k) => k.f));
}
const comp = compileAnim(ch.rig, anim, basePose(ch.rig));
const frames: number[] = [];
for (let i = mv ? 1 : 0; i <= len; i += every) frames.push(i);

const cell = 240;
const scale = 8;
const rows = Math.ceil(frames.length / cols);
const cv = createCanvas(cols * cell, rows * cell + 40);
const ctx = cv.getContext('2d') as unknown as CanvasRenderingContext2D;
ctx.fillStyle = '#20202a';
ctx.fillRect(0, 0, cv.width, cv.height);
ctx.fillStyle = '#ffffff';
ctx.font = 'bold 22px sans-serif';
ctx.fillText(`${ch.name} ${what}${mv ? `  len ${mv.len}  faf ${mv.faf ?? mv.len + 1}` : ''}`, 12, 28);

frames.forEach((fr, i) => {
  const cx = (i % cols) * cell;
  const cy = Math.floor(i / cols) * cell + 40;
  const pose = sampleAnim(comp, fr);
  f.pose = f.display = pose;
  f.joints = computeJoints(ch.rig, pose);
  f.state = mv ? 'attack' : 'idle';
  f.move = mv ?? null;
  f.mf = fr;
  f.idleT = fr;
  const active = mv ? mv.hit.filter((h) => fr >= h.f[0] && fr <= h.f[1]) : [];
  ctx.fillStyle = active.length ? '#3a2228' : '#262633';
  ctx.fillRect(cx + 2, cy + 2, cell - 4, cell - 4);
  ctx.save();
  ctx.setTransform(scale, 0, 0, -scale, cx + cell * 0.42, cy + cell * 0.8);
  ctx.strokeStyle = '#55556a';
  ctx.lineWidth = 0.15;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(16, 0);
  ctx.stroke();
  drawFighter(ctx, f, { time: fr });
  for (const h of active) {
    const p = f.hitboxPos(h);
    ctx.beginPath();
    ctx.arc(p.x, p.y, h.r, 0, Math.PI * 2);
    ctx.fillStyle = h.grab ? 'rgba(176,77,255,0.45)' : h.sweet ? 'rgba(255,42,106,0.5)' : 'rgba(255,59,48,0.45)';
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = active.length ? '#ff8a80' : '#c8c8d8';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(`f${fr}${active.length ? ' HIT' : ''}`, cx + 8, cy + 22);
});

mkdirSync('out', { recursive: true });
const file = `out/strip-${charId}-${what.replace(':', '-')}.png`;
writeFileSync(file, cv.toBuffer('image/png'));
console.log(file);
