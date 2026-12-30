// A film strip of real key presses, one picture per game step, cropped around the fighter. Made to be
// laid next to Smash Ultimate footage stepped the same way (docs/smash-motion.md).
//   URL_BASE=http://localhost:4229/ node tools/rooftop/film.ts <out folder> [actions, like dash,turn,jump] [fighter]
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chrome } from './chrome.ts';
const [out, only = '', char = 'blaze', extra = ''] = process.argv.slice(2);
/** [step, key, down?] from standing. Steps before 0 are not drawn. */
const ACTIONS: Record<string, { keys: [number, string, boolean][]; n: number; every?: number; near?: number; x?: number }> = {
  dash: { keys: [[2, 'KeyD', true]], n: 35 },
  turn: { keys: [[-5, 'KeyD', true], [2, 'KeyD', false], [2, 'KeyA', true]], n: 35 },
  runturn: { keys: [[-40, 'KeyD', true], [2, 'KeyD', false], [2, 'KeyA', true]], n: 35 },
  stop: { keys: [[-30, 'KeyD', true], [2, 'KeyD', false]], n: 35 },
  jump: { keys: [[2, 'Space', true], [20, 'Space', false]], n: 70, every: 2 },
  hop: { keys: [[2, 'Space', true], [3, 'Space', false]], n: 50 },
  tilt: { keys: [[2, 'ArrowRight', true], [4, 'ArrowRight', false]], n: 40 },
  jab: { keys: [[2, 'ArrowRight', true], [2, 'ArrowLeft', true], [4, 'ArrowRight', false], [4, 'ArrowLeft', false]], n: 30 },
  smash: { keys: [[2, 'ArrowUp', true], [4, 'ArrowUp', false]], n: 60 },
  upsmash: { keys: [[2, 'KeyW', true], [2, 'ArrowUp', true], [4, 'ArrowUp', false], [4, 'KeyW', false]], n: 50 },
  downsmash: { keys: [[2, 'KeyS', true], [2, 'ArrowUp', true], [4, 'ArrowUp', false], [4, 'KeyS', false]], n: 50 },
  grab: { keys: [[2, 'KeyE', true], [4, 'KeyE', false]], n: 42 },
  dashgrab: { keys: [[-14, 'KeyD', true], [2, 'KeyE', true], [4, 'KeyE', false], [4, 'KeyD', false]], n: 49 },
  run: { keys: [[-28, 'KeyD', true]], n: 35, x: -58 },
  hit: { keys: [[2, 'ArrowUp', true], [4, 'ArrowUp', false]], n: 63, near: 11 },
  lighthit: { keys: [[2, 'ArrowRight', true], [4, 'ArrowRight', false]], n: 35, near: 10 },
  nair: { keys: [[-8, 'Space', true], [2, 'ArrowUp', true], [4, 'ArrowUp', false]], n: 50 },
  fair: { keys: [[-8, 'Space', true], [2, 'ArrowRight', true], [4, 'ArrowRight', false]], n: 50 },
};
const p = await chrome({ headless: true, width: 1280, height: 720 });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4229/'}?char=${char}&foe=blaze&level=1&seed=7&step&${extra}`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
await p.eval(`(() => { const b = app.scene.battle; b.cpus[1] = null; b.scripts[0] = null; b.devices[0] = 'kb'; for (const q of b.m.stage.def.platforms) q.y = 900; for (let i = 0; i < 200; i++) { app.tick(); app.draw(); } })()`);
for (const name of only ? only.split(',') : Object.keys(ACTIONS)) {
  const a = ACTIONS[name];
  const dir = `${out}/${char}-${name}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const from = Math.min(0, ...a.keys.map((k) => k[0]));
  await p.eval(`(() => { const [f, foe] = app.scene.battle.m.fighters; let g = 0; while ((f.state !== 'idle' || g < 70) && g++ < 400) { f.x = ${a.x ?? -30}; foe.x = ${a.near ? -30 + a.near : -64}; foe.percent = ${a.near ? 40 : 0}; f.percent = 0; f.facing = 1; app.tick(); app.draw(); } })()`);
  let n = 0;
  const log: string[] = [];
  for (let i = from; i < a.n; i++) {
    for (const [at, code, down] of a.keys) if (at === i) await p.eval(`window.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}', { code: '${code}' }))`);
    const at = await p.eval<{ x: number; y: number; s: number; st: string }>(`(() => { app.tick(); app.draw();  const f = app.scene.battle.m.fighters[${a.near ? 1 : 0}]; const V = __rooftop.fx.light.position.constructor, k = __rooftop.cam; const q = new V(f.x, f.y, 0).project(k), u = new V(f.x, f.y + 10, 0).project(k); return { x: (q.x + 1) * 640, y: (1 - q.y) * 360, s: (u.y - q.y) * 36, st: f.state + ' ' + f.x.toFixed(1) }; })()`);
    if (i < 0 || i % (a.every ?? 1)) continue;
    log.push(`${i}:${at.st}`);
    const h = 26 * at.s, w = (h * 4) / 3;
    const r = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 85, clip: { x: Math.max(0, Math.min(1280 - w, at.x - w * 0.5)), y: Math.max(0, Math.min(720 - h, at.y - h * 0.82)), width: w, height: h, scale: 280 / w } });
    (await import('node:fs')).writeFileSync(`${dir}/${String(n++).padStart(3, '0')}.jpg`, Buffer.from(r.data, 'base64'));
  }
  for (const [, code] of a.keys) await p.eval(`window.dispatchEvent(new KeyboardEvent('keyup', { code: '${code}' }))`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1', '-i', `${dir}/%03d.jpg`, '-vf', `scale=280:210,tile=7x${Math.ceil(n / 7)}:padding=2`, '-frames:v', '1', `${out}/${char}-${name}.jpg`]);
  console.log(name, log.join(' '));
}
p.close();
process.exit(0);
