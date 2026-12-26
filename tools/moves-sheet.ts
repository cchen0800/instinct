// Every attack of one fighter on one sheet, for the fighter checklist. Needs the dev server: npx vite --port 4233
//   node tools/moves-sheet.ts <fighter> <out.jpg> [extra address parts] [moves, joined with commas]
// Each row is one move at seven moments: the first picture, half way through the wind-up, the first hit, just after it,
// a third and two thirds of the way back, and 4 steps after the end. Hit circles are drawn (BOXES=0 leaves them out).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { charById } from '../src/characters/index.ts';
import { stepOf } from '../src/sim/tempo.ts';
import { chrome } from './rooftop/chrome.ts';
const [id, out, extra = '', only = ''] = process.argv.slice(2);
const ALL = ['jab1', 'ftilt', 'utilt', 'dtilt', 'dashAttack', 'fsmash', 'usmash', 'dsmash', 'nair', 'fair', 'bair', 'uair', 'dair', 'nspecial', 'sspecial', 'uspecial', 'dspecial'];
const list = (only ? only.split(',') : ALL).filter((m) => charById(id).moves[m]);
const W = 230, H = 190;
const p = await chrome({ headless: true, width: W, height: H });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4233/'}?quality=light&level=1&seed=7&step&char=${id}&foe=blaze&${extra}`);
await p.until(/quick/.test(extra) ? 'window.app && app.scene.battle' : 'window.app && window.__rooftop && __rooftop.ready', 15000);
await p.eval(`(() => { const b = app.scene.battle, m = b.m, [f, foe] = m.fighters; Object.assign(window, { b, m, f, foe });
  app.r.hud.draw = () => {}; app.r.showBoxes = ${process.env.BOXES === '0' ? 'false' : `'hits'`}; b.cpus.fill(null); b.skipIntro();
  window.run = (n) => { for (let i = 0; i < n; i++) { app.tick(); foe.x = 66; foe.y = 0; const h = f.attrs.height * 1.6; app.r.cam.hold = { x: f.x + 1, y: Math.max(f.y, 0) + h * 0.33, high: h }; app.draw(); } };
  f.x = -30; run(260); f.x = -30; run(5); })()`);
await new Promise((r) => setTimeout(r, 700));
const dir = `${out}.d`;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
let n = 0;
for (const id2 of list) {
  const mv = charById(id).moves[id2];
  const acts = [...mv.hit.map((h) => h.f[0]), ...(mv.shoot ?? []).map((s) => s[0])];
  const hit = stepOf(mv, acts.length ? Math.min(...acts) : Math.min(12, mv.len >> 1));
  const end = Math.min(110, stepOf(mv, mv.faf ?? mv.len + 1));
  const at = [1, Math.max(2, Math.round(hit / 2)), hit, hit + 3, Math.round(hit + 3 + (end - hit - 3) / 3), Math.round(hit + 3 + ((end - hit - 3) * 2) / 3), end + 4].map((v, i, a) => Math.max(v, i ? a[i - 1] + 1 : 1));
  await p.eval(`(() => { m.projectiles.length = 0; f.y = ${mv.air ? 24 : 0}; f.x = -30; f.vx = f.vy = 0; f.facing = 1; f.grounded = ${!mv.air}; f.go(${mv.air ? "'air'" : "'idle'"}); f.usedOnce.clear(); run(${mv.air ? 1 : 22}); f.vy = ${mv.air ? 0.9 : 0}; f.startMove('${id2}', m); })()`);
  let now = 0;
  for (const t of at) {
    await p.eval(`run(${t - now})`);
    now = t;
    await p.shot(`${dir}/${String(n++).padStart(3, '0')}.jpg`);
  }
}
const errs = p.errors.filter((e) => !e.includes('favicon')).slice(0, 4);
if (errs.length) console.log(errs.join('\n').slice(0, 900));
p.close();
// Two moves to a row of the sheet.
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/%03d.jpg`, '-vf', `scale=${process.env.TILE ?? 170}:-2,tile=14x${Math.ceil(list.length / 2)}:padding=2`, '-frames:v', '1', '-q:v', '4', out]);
rmSync(dir, { recursive: true, force: true });
console.log(out, list.map((m, i) => `${m}${i % 2 ? ' |' : ''}`).join(' '));
process.exit(0);
