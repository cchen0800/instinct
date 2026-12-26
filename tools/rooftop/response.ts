// Measures how soon the body on screen moves after a key press:   URL_BASE=http://localhost:4219/ node tools/rooftop/response.ts
// For each fighter it presses the real keys from standing and prints two things: the step on which the move
// starts, and how far the joints have moved from the standing pose on each of the first 8 pictures (game units).
import { chrome } from './chrome.ts';
const p = await chrome({ headless: true, width: 640, height: 360 });
for (const char of ['blaze', 'wraith', 'granite', 'nova', 'twenty', 'glyph', 'cirrus']) {
  await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4219/'}?char=${char}&foe=blaze&quality=light&level=1&seed=7&step`);
  await p.until('window.app && window.__rooftop && __rooftop.ready');
  console.log(char.padEnd(8), await p.eval(`(() => {
    const V = __rooftop.fx.light.position.constructor, b = app.scene.battle, [f, foe] = b.m.fighters;
    b.cpus[1] = null; b.scripts[0] = null; b.devices[0] = 'kb';
    const run = (n) => { for (let i = 0; i < n; i++) { app.tick(); app.draw(); } };
    run(200);
    const key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c }));
    const at = () => { const out = [], a = __rooftop.actors[0]; for (const q of ['handN', 'handF', 'footN', 'footF', 'head']) { const w = (a.tips() ?? a.lamp.tips)[q]; out.push([w.x - f.x, w.y - f.y, w.z]); } return out; };
    const far = (o) => at().reduce((s, c, i) => s + Math.hypot(...c.map((x, d) => x - o[i][d])), 0) / 5;
    const res = {}; const mean = Array(8).fill(0); let n = 0;
    for (const [name, keys] of [['tilt', ['ArrowRight']], ['up tilt', ['KeyW', 'ArrowRight']], ['down tilt', ['KeyS', 'ArrowRight']], ['smash', ['ArrowUp']], ['up smash', ['KeyW', 'ArrowUp']], ['down smash', ['KeyS', 'ArrowUp']], ['special', ['ArrowDown']], ['jump', ['KeyW']], ['shield', ['KeyQ']], ['dash', ['KeyD']]]) {
      let g = 0; while ((f.state !== 'idle' || g < 60) && g++ < 400) { f.x = -20; foe.x = 70; foe.percent = 0; f.facing = 1; run(1); }
      const from = at(), list = []; let start = 0;
      for (const k of keys) key('keydown', k);
      for (let i = 1; i <= 8; i++) { run(1); if (!start && f.state !== 'idle') start = i; const d = far(from); list.push(+d.toFixed(1)); mean[i - 1] += d; }
      n++;
      for (const k of keys) key('keyup', k);
      res[name] = start;
    }
    return 'starts on step ' + JSON.stringify(res).replace(/[{}"]/g, '') + '\\n         joints moved, pictures 1 to 8: ' + mean.map((x) => (x / n).toFixed(2)).join('  ');
  })()`));
}
p.close(); process.exit(0);
