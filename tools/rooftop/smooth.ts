// Measures how smoothly the bodies move:   URL_BASE=http://localhost:4219/ node tools/rooftop/smooth.ts [seed]
// Over one repeatable match it follows the joints, measured from the fighter's own feet, and prints how
// hard they change speed from one step to the next (game units per step, per step). Lower is smoother.
// It also prints how far a hitting fist or foot is from the place the game has it. That must stay near 0.
import { chrome } from './chrome.ts';
const seed = process.argv[2] ?? '7';
const p = await chrome({ headless: true, width: 640, height: 360 });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4219/'}?rooftop&quality=light&auto=7&level=7&seed=${seed}&step`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
console.log(await p.eval(`(() => { app.draw(); const V = __rooftop.fx.light.position.constructor; const b = app.scene.battle; const names = ['head', 'chest', 'pelvis', 'foreR', 'foreL', 'handR', 'handL', 'shinR', 'shinL', 'footR', 'footL'];
  const last = [null, null], vel = [null, null], jerk = [], miss = [], turns = []; let bad = 0; const at = {};
  for (let i = 0; i < 2400 && !b.done; i++) { app.tick(); app.draw(); b.m.fighters.forEach((f, k) => { const h = __rooftop.actors[k].human;
    if (!h || f.state === 'dead' || !h.root.visible) { last[k] = vel[k] = null; return; }
    const cur = names.map((q) => { const w = h.bone[q].getWorldPosition(new V()); return [w.x - f.x, w.y - f.y, w.z]; }); if (!cur.flat().every(isFinite)) bad++;
    // A turn mirrors the body, so its left and right limbs trade names. Follow the limb that is really there.
    if (last[k]) { const far = (o) => cur.reduce((n, c, i) => n + Math.hypot(...c.map((x, d) => x - o[i][d])), 0), swap = (o) => [0, 1, 2, 4, 3, 6, 5, 8, 7, 10, 9].map((i) => o[i]);
      if (far(swap(last[k])) < far(last[k])) { last[k] = swap(last[k]); if (vel[k]) vel[k] = swap(vel[k]); } }
    const v = last[k] && cur.map((c, n) => c.map((x, d) => x - last[k][n][d]));
    if (v && vel[k]) { let s = 0; v.forEach((x, n) => { s += Math.hypot(...x.map((y, d) => y - vel[k][n][d])); }); s /= names.length; jerk.push(s); (at[f.state] ??= []).push(s); }
    last[k] = cur; vel[k] = v;
    if (f.state === 'attack' && f.move && !f.hitlag) for (const hb of f.move.hit) if (/^(hand|foot)[NF]$/.test(hb.bone) && f.mf >= hb.f[0] && f.mf <= hb.f[1]) { const j = __rooftop.drawnJoints(k)[hb.bone], w = h.tips[hb.bone]; miss.push([Math.hypot(w.x - f.x - j.x * f.facing, w.y - f.y - j.y), f.move.name + ' ' + hb.bone + ' ' + f.mf]); }
  }); }
  const q = (a, x) => { a = [...a].sort((m, n) => m - n); return +(a[Math.floor((a.length - 1) * x)] ?? 0).toFixed(3); };
  miss.sort((a, c) => c[0] - a[0]);
  return JSON.stringify({ steps: jerk.length, notANumber: bad, middle: q(jerk, 0.5), worst10: q(jerk, 0.9), worst1: q(jerk, 0.99), byState: Object.fromEntries(Object.entries(at).map(([s, a]) => [s, [a.length, q(a, 0.9)]])), hitMiss: { count: miss.length, middle: q(miss.map((m) => m[0]), 0.5), worst10: q(miss.map((m) => m[0]), 0.9), worst: [...new Map(miss.map((m) => [m[1].replace(/ \\d+$/, ''), m])).values()].slice(0, 5) } }); })()`));
p.close(); process.exit(0);
