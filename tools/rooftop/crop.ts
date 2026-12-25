// A close-up of the fighters from the repeatable match, drawn at 3 times normal size.
//   node tools/rooftop/crop.ts <file> <step> [extra address parts]
import { chrome } from './chrome.ts';
const [file, step, extra = ''] = process.argv.slice(2);
const p = await chrome({ headless: true });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:5219/'}?rooftop&auto=7&level=7&seed=7&step&${extra}`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
await p.eval(`(() => { for (let i = 0; i < ${step}; i++) { app.tick(); app.r.cam.update(app.scene.battle.m, app.r.W, app.r.H); if (i > ${Number(step) - 20}) app.draw(); }
  const m = app.scene.battle.m, r = app.r; const [a, b] = m.fighters; r.cam.update = () => {}; r.cam.x = (a.x + b.x) / 2; r.cam.y = Math.min(a.y, b.y) + 9; r.cam.zoom = Math.min(38, 1500 / (Math.abs(a.x - b.x) + 24)); app.draw(); })()`);
await new Promise((r) => setTimeout(r, 900));
await p.eval('app.draw()');
await p.shot(file);
console.log(p.errors.filter((e) => !e.includes('favicon')).slice(0, 3).join('\n'));
p.close();
process.exit(0);
