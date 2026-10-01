// Draw the app icon (1024 px PNG): Blaze mid-punch on a dark tile with a hot streak.
// Usage: node tools/icon.ts  -> out/icon-1024.png
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { charById } from '../src/characters/index.ts';
import { Fighter } from '../src/sim/fighter.ts';
import { basePose, compileAnim, computeJoints, sampleAnim } from '../src/sim/rig.ts';
import { drawFighter } from '../src/render/fighter-draw.ts';

const S = 1024;
const cv = createCanvas(S, S);
const ctx = cv.getContext('2d') as unknown as CanvasRenderingContext2D;

// Rounded tile (macOS style).
const r = S * 0.2;
const m = S * 0.09;
ctx.beginPath();
ctx.moveTo(m + r, m);
ctx.arcTo(S - m, m, S - m, S - m, r);
ctx.arcTo(S - m, S - m, m, S - m, r);
ctx.arcTo(m, S - m, m, m, r);
ctx.arcTo(m, m, S - m, m, r);
ctx.closePath();
const g = ctx.createLinearGradient(0, m, S, S - m);
g.addColorStop(0, '#2a1240');
g.addColorStop(0.55, '#140b24');
g.addColorStop(1, '#07060f');
ctx.fillStyle = g;
ctx.fill();
ctx.save();
ctx.clip();
// Hot diagonal streak.
ctx.globalCompositeOperation = 'lighter';
const sg = ctx.createLinearGradient(0, S, S, 0);
sg.addColorStop(0, 'rgba(255,59,78,0)');
sg.addColorStop(0.5, 'rgba(255,90,50,0.55)');
sg.addColorStop(1, 'rgba(255,200,60,0)');
ctx.fillStyle = sg;
ctx.beginPath();
ctx.moveTo(0, S * 0.95);
ctx.lineTo(S * 0.05, S);
ctx.lineTo(S, S * 0.22);
ctx.lineTo(S, S * 0.05);
ctx.closePath();
ctx.fill();
ctx.globalCompositeOperation = 'source-over';

// Blaze on the hit frame of his forward smash.
const ch = charById('blaze');
const f = new Fighter(0, ch, { palette: 0, team: 0, stocks: 1, cpuLevel: 0, name: '' });
f.spawn(0, 0, 1);
const mv = ch.moves.fsmash;
const pose = sampleAnim(compileAnim(ch.rig, mv.anim, basePose(ch.rig)), 16);
f.pose = f.display = pose;
f.joints = computeJoints(ch.rig, pose);
const scale = S / 26;
ctx.setTransform(scale, 0, 0, -scale, S * 0.4, S * 0.86);
// Fire burst at the palm.
const hand = f.joints.handN;
const fb = ctx.createRadialGradient(hand.x, hand.y, 0, hand.x, hand.y, 6);
fb.addColorStop(0, 'rgba(255,240,180,1)');
fb.addColorStop(0.35, 'rgba(255,150,40,0.9)');
fb.addColorStop(1, 'rgba(255,60,30,0)');
ctx.fillStyle = fb;
ctx.beginPath();
ctx.arc(hand.x, hand.y, 6, 0, Math.PI * 2);
ctx.fill();
drawFighter(ctx, f, { time: 16 });
ctx.restore();

mkdirSync('out', { recursive: true });
writeFileSync('out/icon-1024.png', cv.toBuffer('image/png'));
console.log('out/icon-1024.png');
