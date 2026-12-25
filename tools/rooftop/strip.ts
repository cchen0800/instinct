// A film strip of the repeatable match: every step from A to B, cropped around the fighters.
//   node tools/rooftop/strip.ts <folder> <from> <to> <every> [rooftop|original]     then join with ffmpeg
import { mkdirSync } from 'node:fs';
import { chrome } from './chrome.ts';
const [out, a, b, every, view = 'rooftop'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const p = await chrome({ headless: true, width: 1280, height: 720 });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:5219/'}?rooftop&view=${view}&auto=7&level=7&seed=7&step`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
await p.eval(`(() => { app.draw(); for (let i = 0; i < ${a}; i++) { app.tick(); app.r.cam.update(app.scene.battle.m, app.r.W, app.r.H); if (i > ${a} - 30) app.draw(); } })()`);
await new Promise((r) => setTimeout(r, 700));
let n = 0;
for (let i = Number(a); i <= Number(b); i++) {
  await p.eval('app.tick(); app.draw();');
  if ((i - Number(a)) % Number(every) === 0) await p.shot(`${out}/${String(n++).padStart(4, '0')}.jpg`);
}
p.close();
process.exit(0);
