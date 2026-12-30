// Finds shaking: small back-and-forth movement that belongs to no pose.
//   ... --only=run   does one action and the fight
//   URL_BASE=http://localhost:4229/ node tools/rooftop/shake.ts opal blaze
// Use it as a loop: run it, fix the worst line, run it again, until the fighter is no worse than BLAZE.
//
// Every fighter named does the same things, by real key presses, and then fights the same CPU match. On every
// step the tool notes where the head, both hands or cuffs, both feet and the hips are drawn, measured from the
// fighter's own spot, and which way the face points. It prints, per second:
//   shakes   how often a part turns back within 7 steps of its last turn (a wobble, not a swing)
//   size     how far those wobbles go, in game units, added up
//   stops    how often a steady motion halts for a moment and goes on (a stutter in a loop)
import { chrome } from './chrome.ts';
const who = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
type Keys = [number, string, boolean][];
const DO: Record<string, { keys: Keys; n: number; skip?: number }> = {
  stand: { keys: [], n: 240 },
  walk: { keys: [[0, 'ShiftLeft', true], [0, 'KeyD', true]], n: 60, skip: 12 },
  run: { keys: [[0, 'KeyD', true]], n: 52, skip: 18 },
  'dash and stop': { keys: [[0, 'KeyD', true], [12, 'KeyD', false]], n: 60 },
  'back and forth': { keys: [[0, 'KeyD', true], [14, 'KeyD', false], [14, 'KeyA', true], [28, 'KeyA', false], [28, 'KeyD', true], [42, 'KeyD', false]], n: 80 },
  jump: { keys: [[0, 'Space', true], [16, 'Space', false]], n: 90 },
  'short hops': { keys: [[0, 'Space', true], [2, 'Space', false], [45, 'Space', true], [47, 'Space', false]], n: 100 },
  tilts: { keys: [[0, 'ArrowRight', true], [3, 'ArrowRight', false], [40, 'ArrowRight', true], [43, 'ArrowRight', false]], n: 80 },
  smash: { keys: [[0, 'ArrowUp', true], [3, 'ArrowUp', false]], n: 65 },
  shield: { keys: [[0, 'KeyQ', true], [40, 'KeyQ', false]], n: 70 },
};
const one = async (char: string) => {
  const p = await chrome({ headless: true, width: 640, height: 360 });
  const base = process.env.URL_BASE ?? 'http://localhost:4219/';
  const setup = `(() => {
    const V = __rooftop.fx.light.position.constructor, v = new V();
    window.spots = (k) => {
      const a = __rooftop.actors[k], f = a.f, out = [];
      const put = (o) => { o.getWorldPosition(v); out.push([v.x - f.x, v.y - f.y, v.z]); };
      if (a.human) { const b = a.human.bone; for (const n of ['head', 'handR', 'handL', 'footR', 'footL', 'pelvis']) put(b[n]); }
      else { const l = a.lamp; put(l.head); if (l.bends) { l.yaw.updateMatrixWorld(true); for (const s of l.bends) { v.copy(s[2].position).applyMatrix4(l.yaw.matrixWorld); out.push([v.x - f.x, v.y - f.y, v.z]); } l.feet.forEach(put); } put(l.body); }
      const h = a.human ? a.human.bone.head : a.lamp.head;
      h.updateWorldMatrix(true, false); const m = h.matrixWorld.elements;
      // A point 3 units in front of the middle of the head, so a turn of the face counts as movement.
      const l = Math.hypot(m[0], m[1], m[2]) || 1; out.push([m[0] / l * 3, m[1] / l * 3, m[2] / l * 3]);
      if (a.lamp && a.lamp.swing) { const s = a.lamp.swing.position; out.push([s.x, s.y, s.z]); }
      return out;
    };
    window.count = (list, tags) => {
      const names = ['head', 'near hand', 'far hand', 'near foot', 'far foot', 'hips', 'face', 'hem'], parts = {}, when = {};
      let shakes = 0, size = 0, stops = 0;
      for (let q = 0; q < (list.find(Boolean)?.length ?? 0); q++) for (let d = 0; d < 3; d++) {
        let dir = 0, from = null, lastTurn = -99, amp = 0, quiet = 0, moving = 0;
        for (let i = 1; i < list.length; i++) {
          if (!list[i] || !list[i - 1]) { dir = 0; from = null; lastTurn = -99; quiet = moving = 0; continue; }
          const x = list[i][q][d], s = x - list[i - 1][q][d];
          if (Math.abs(s) < 0.012) { quiet++; continue; }
          const n = Math.sign(s);
          if (dir && n === dir && quiet >= 1 && quiet <= 3 && moving >= 2) { stops++; }
          if (dir && n !== dir) {
            amp = Math.abs(list[i - 1][q][d] - from);
            if (i - lastTurn <= 7 && amp > 0.03) { shakes++; size += amp; const k = names[q]; parts[k] = (parts[k] ?? 0) + amp; if (tags) when[tags[i]] = (when[tags[i]] ?? 0) + amp; }
            lastTurn = i; from = list[i - 1][q][d]; moving = 0;
          }
          if (from === null) from = list[i - 1][q][d];
          dir = n; quiet = 0; moving++;
        }
      }
      const sec = list.filter(Boolean).length / 60 || 1;
      const worst = Object.entries(parts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, a]) => k + ' ' + (a / sec).toFixed(1)).join(', ') + (tags ? '\\n    ' + Object.entries(when).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, a]) => k + ' ' + (a / sec).toFixed(1)).join(', ') : '');
      return { shakes: +(shakes / sec).toFixed(1), size: +(size / sec).toFixed(2), stops: +(stops / sec).toFixed(1), worst };
    };
  })()`;
  await p.goto(`${base}?char=${char}&foe=blaze&quality=light&level=1&seed=7&step`);
  await p.until('window.app && window.__rooftop && __rooftop.ready');
  await p.eval(setup);
  await p.eval(`(() => { const b = app.scene.battle; b.cpus[1] = null; b.scripts[0] = null; b.devices[0] = 'kb'; for (const q of b.m.stage.def.platforms) q.y = 900; for (let i = 0; i < 200; i++) { app.tick(); app.draw(); } })()`);
  const rows: [string, { shakes: number; size: number; stops: number; worst: string }][] = [];
  for (const [name, a] of Object.entries(DO)) {
    if (only && only !== name) continue;
    rows.push([name, await p.eval(`(() => {
      const keys = ${JSON.stringify(a.keys)}, [f, o] = app.scene.battle.m.fighters, list = []; let g = 0;
      while ((f.state !== 'idle' || g < 60) && g++ < 400) { f.x = -45; o.x = -64; f.facing = 1; app.tick(); app.draw(); }
      for (let i = 0; i < ${a.n}; i++) { for (const [at, c, down] of keys) if (at === i) window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: c })); app.tick(); app.draw(); if (i >= ${a.skip ?? 0}) list.push(spots(0)); }
      for (const [, c] of keys) window.dispatchEvent(new KeyboardEvent('keyup', { code: c }));
      return count(list); })()`)]);
  }
  // The run again, to the left: a body can be steady one way and flicker the other.
  if (!only) rows.push(['run to the left', await p.eval(`(() => { const [f, o] = app.scene.battle.m.fighters, list = []; let g = 0; while ((f.state !== 'idle' || g < 60) && g++ < 400) { f.x = 45; o.x = 64; f.facing = -1; app.tick(); app.draw(); } window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' })); for (let i = 0; i < 52; i++) { app.tick(); app.draw(); if (i >= 18) list.push(spots(0)); } window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyA' })); return count(list); })()`)]);
  // A whole fight, with the moves and states that shake most under it. Steps in which the fighter is frozen or thrown by a hit are left out: there it should shake.
  await p.goto(`${base}?char=${char}&foe=blaze&quality=light&auto=7&level=7&seed=11&step`);
  await p.until('window.app && window.__rooftop && __rooftop.ready');
  await p.eval(setup);
  rows.push(['a fight', await p.eval(`(() => { const b = app.scene.battle, list = [], tags = []; for (let i = 0; i < 2400 && !b.done; i++) { app.tick(); app.draw(); const f = b.m.fighters[0]; tags.push(f.state === 'attack' ? f.moveId : f.state); list.push(f.hitlag > 0 || /^(dead|respawn|entrance|hitstun|tumble)$/.test(f.state) ? null : spots(0)); } return count(list, tags); })()`)]);
  p.close();
  return rows;
};
const all = await Promise.all(who.map(one));
console.log('                 ' + who.map((w) => w.toUpperCase().padEnd(82)).join(''));
all[0].forEach(([name], i) => console.log(name.padEnd(17) + all.map((r) => { const x = r[i][1]; return `shakes ${String(x.shakes).padEnd(5)} size ${String(x.size).padEnd(6)} stops ${String(x.stops).padEnd(5)} ${x.worst}`.padEnd(82); }).join('')));
process.exit(0);
