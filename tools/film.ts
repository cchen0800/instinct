// A sheet of pictures of one motion, for checking it by eye. Needs the dev server: npx vite --port 4233
//   node tools/film.ts <out.jpg> <address part, like char=blaze&foe=granite> <setup> <from> <steps> <every> [x,y,high] [columns]
// CPU=1 with &auto=7&level=7 in the address films a real fight between two computer players.
// setup: JavaScript that runs once the fight is live. It can use f and foe (the fighters), b (the battle), m (the match),
// key('KeyD', true) for a key, and run(n) to play n steps. x,y,high: hold the camera there (or "f,high" to follow you).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { chrome } from './rooftop/chrome.ts';
const [out, addr, setup, from, steps, every, view = '', cols = '6'] = process.argv.slice(2);
const size = (process.env.SIZE ?? '420x360').split('x').map(Number);
mkdirSync(dirname(out), { recursive: true });
const p = await chrome({ headless: true, width: size[0], height: size[1] });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4233/'}?quality=light&level=1&seed=7&step&${addr}`);
if (/quick/.test(addr)) await p.until('window.app && app.scene.battle', 15000);
else await p.until('window.app && window.__rooftop && __rooftop.ready', 15000);
const v = view.split(',');
await p.eval(`(() => {
  const b = app.scene.battle, m = b.m, [f, foe] = m.fighters;
  window.key = (c, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c }));
  window.hold = () => { ${view ? (v[0] === 'f' ? `app.r.cam.hold = { x: f.x, y: f.y + ${v[1]} * 0.42, high: ${v[1]} };` : `app.r.cam.hold = { x: ${v[0]}, y: ${v[1]}, high: ${v[2]} };`) : ''} };
  window.run = (n) => { for (let i = 0; i < n; i++) { app.tick(); hold(); app.draw(); } };
  Object.assign(window, { b, m, f, foe });
  ${process.env.HUD ? '' : 'app.r.hud.draw = () => {};'}
  ${process.env.CPU ? '' : `b.cpus.fill(null); b.devices[0] = 'kb';`}
  ${process.env.INTRO ? '' : `b.skipIntro(); f.x = -8; foe.x = 40; hold(); run(30);`}
  ${setup}
  run(${from});
})()`);
await new Promise((r) => setTimeout(r, 800));
const dir = `${out}.d`;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir);
let n = 0;
for (let i = 0; i < Number(steps); i++) {
  await p.eval('run(1)');
  if (i % Number(every) === 0) await p.shot(`${dir}/${String(n++).padStart(3, '0')}.jpg`);
}
const errs = p.errors.filter((e) => !e.includes('favicon')).slice(0, 4);
if (errs.length) console.log(errs.join('\n').slice(0, 900));
p.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/%03d.jpg`, '-vf', `scale=${process.env.TILE ?? size[0]}:-2,tile=${cols}x${Math.ceil(n / Number(cols))}:padding=3`, '-frames:v', '1', '-q:v', '4', out]);
rmSync(dir, { recursive: true, force: true });
console.log(out, n, 'pictures');
process.exit(0);
