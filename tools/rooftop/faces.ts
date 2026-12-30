// Close-ups of both faces in a map's own light, with a chosen expression.
//   node tools/rooftop/faces.ts <out folder> <maps, like fantasy,neon,la> <expressions, like rest,angry,pain> [picture height in game units, default 4.6] [turn of the head in degrees]
// "rest" is the calm face. Names: angry effort pain fear shout grin pant blink. Join two with +.
// Other settings: CHAR=talos shows another fighter on the left. STEP=140 picks the step of the match.
import { mkdirSync } from 'node:fs';
import { chrome } from './chrome.ts';
const [out, maps = 'fantasy', moods = 'rest', tall = '4.6', turn = '0'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const p = await chrome({ headless: true, width: 1000, height: 1000 });
for (const city of maps.split(',')) {
  await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4231/'}?rooftop&auto=7&level=7&seed=7&step&quality=high&city=${city}&${process.env.CHAR ? `char=${process.env.CHAR}&` : ''}${process.env.EXTRA ?? ''}`);
  await p.until('window.app && window.__rooftop && __rooftop.ready');
  await p.eval(`(() => { for (let i = 0; i < ${process.env.STEP ?? 4}; i++) app.tick(); app.draw(); app.r.canvas.style.visibility = 'hidden'; __rooftop.between = __rooftop.bodyPart = 1; __rooftop.lenses = []; })()`);
  await new Promise((r) => setTimeout(r, 900));
  for (const mood of moods.split(',')) for (const i of [0, 1]) {
    const w = Object.fromEntries(mood.split('+').map((n) => [n, 1]));
    const found = await p.eval(`(() => { const h = __rooftop.actors[${i}].human; if (!h) return false;
      const want = ${JSON.stringify(w)}, m = app.scene.battle.m, { W, H } = app.r, V = __rooftop.fx.light.position.constructor;
      for (const n of ['angry', 'effort', 'pain', 'fear', 'shout', 'grin', 'pant', 'blink']) h.shape(n, want[n] ?? 0);
      h.shape('lookSide', 0.35);
      const c = { x: m.fighters[${i}].x, y: 12, zoom: H / ${tall}, sx: 0, sy: 0 };
      const show = h.show.bind(h), was = h.spin.rotation.y; h.show = (k) => { show(k); h.spin.rotation.y = was + ${turn} * Math.PI / 180; };
      __rooftop.render(m, c, W, H, app.t);
      const at = h.bone.head.getWorldPosition(new V()); c.x = at.x + 0.3 * m.fighters[${i}].facing; c.y = at.y + ${process.env.UP ?? 0.7};
      for (let k = 0; k < 3; k++) __rooftop.render(m, c, W, H, app.t); h.show = show; h.spin.rotation.y = was; return true; })()`);
    if (!found) continue;
    await p.shot(`${out}/${city}-${mood}-${i ? 'B' : 'A'}.jpg`);
  }
  console.log(city, p.errors.filter((e) => !e.includes('favicon')).slice(0, 5).join('\n') || 'no browser errors');
}
p.close();
process.exit(0);
