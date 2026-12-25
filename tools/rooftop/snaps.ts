// Looks for joints that jump: over one repeatable match it compares each elbow, knee, hand and foot
// with the step before, and lists the biggest moves that the game's own skeleton did not make.
import { chrome } from './chrome.ts';
const seed = process.argv[2] ?? '7';
const p = await chrome({ headless: true, width: 640, height: 360 });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4219/'}?rooftop&quality=light&auto=7&level=7&seed=${seed}&step`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
console.log(await p.eval(`(() => { app.draw(); const V = __rooftop.fx.light.position.constructor; const b = app.scene.battle; const names = { foreR: 'elbowN', foreL: 'elbowF', handR: 'handN', handL: 'handF', shinR: 'kneeN', shinL: 'kneeF', footR: 'footN', footL: 'footF', head: 'head' };
  let prev = [null, null], n = 0; const bad = [], all = []; let nan = 0;
  for (let i = 0; i < 5400 && !b.done; i++) { app.tick(); app.draw();
    b.m.fighters.forEach((f, k) => { const h = __rooftop.actors[k].human; if (!h || f.state === 'dead' || !h.root.visible) { prev[k] = null; return; }
      const dj = __rooftop.drawnJoints(k); const cur = { st: f.state + (f.move ? ':' + f.move.name : ''), face: f.facing, v: {}, s: {} };
      for (const q in names) { const w = h.bone[q].getWorldPosition(new V()); cur.v[q] = [w.x - f.x, w.y - f.y, w.z]; if (!isFinite(w.x + w.y + w.z)) nan++; const j = dj[names[q]]; cur.s[q] = [j.x * f.facing, j.y]; }
      const o = prev[k]; if (o && o.face === cur.face) for (const q in names) { const a = cur.v[q], c = o.v[q], s = cur.s[q], t = o.s[q]; const d = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), g = Math.hypot(s[0] - t[0], s[1] - t[1]); n++; all.push(d - g); if (d > 3.2 && d > g * 1.8 + 1.2) bad.push([+(d - g).toFixed(1), q, o.st + ' > ' + cur.st, i]); }
      prev[k] = cur; }); }
  bad.sort((x, y) => y[0] - x[0]); all.sort((x, y) => x - y);
  return JSON.stringify({ samples: n, notANumber: nan, extraMove99_9: +all[Math.floor(all.length * 0.999)].toFixed(2), jumps: bad.length, worst: bad.slice(0, 14) }, null, 0); })()`));
p.close(); process.exit(0);
