// Pictures of the same repeatable match at chosen steps, in the rooftop or the original look.
//   node tools/rooftop/shots.ts <out folder> <rooftop|original> <steps, like 200,400> [extra address parts]
import { mkdirSync } from 'node:fs';
import { chrome } from './chrome.ts';
const [out, view, list, extra = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const p = await chrome({ headless: true });
const base = process.env.URL_BASE ?? 'http://localhost:5219/';
await p.goto(`${base}?rooftop&view=${view}&auto=7&level=7&seed=7&step&${extra}`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
let at = 0;
for (const n of list.split(',').map(Number)) {
  await p.eval(`(() => { for (let i = ${at}; i < ${n}; i++) { app.tick(); app.r.cam.update(app.scene.battle.m, app.r.W, app.r.H); if (i > ${n - 30}) app.draw(); } app.draw(); })()`);
  await new Promise((r) => setTimeout(r, at ? 60 : 900));
  await p.eval('app.draw()');
  at = n;
  await p.shot(`${out}/${view}-${n}.jpg`);
}
console.log(view, JSON.stringify(await p.eval('__rooftop.info()')), p.errors.filter((e) => !e.includes('favicon')).slice(0, 5).join('\n'));
p.close();
process.exit(0);
