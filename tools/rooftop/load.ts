// Measures how long the game takes to open, and how smooth it is while it does.
//   node tools/rooftop/load.ts [file or address] [city] [me] [foe]
// It opens the built file the way the app's launcher does, in a browser that has never seen it, then once more.
// For each: the time until the menu shows, until the live picture shows, and until the fight runs after
// "Fight" is pressed, with the longest time the picture stood still in each part.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chrome } from './chrome.ts';
const [where = 'dist/index.html', city = 'fantasy', me = 'blaze', foe = 'wraith'] = process.argv.slice(2);
const base = existsSync(where) ? `file://${resolve(where)}` : where;
const p = await chrome({ width: 1280, height: 832, dpr: 2, headless: !process.env.WINDOW });
await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `
  try { if (!localStorage.getItem('instinct.lifelike')) localStorage.setItem('instinct.lifelike', JSON.stringify({ v: 2, me: '${me}', foe: '${foe}', city: '${city}', level: 5, stocks: 3 })); } catch {}
  window.__load = { frames: [], menu: 0, live: 0 };
  (function f(now) { const L = window.__load; L.frames.push(performance.now());
    if (!L.menu && /Training/.test(document.body?.innerText ?? '')) L.menu = performance.now();
    if (!L.live && window.__rooftop?.warm && __rooftop.ready) L.live = performance.now();
    requestAnimationFrame(f); })();
` });
const stall = `((a, b) => { const F = __load.frames.filter((x) => x >= a && x <= b); let m = 0, late = 0; for (let i = 1; i < F.length; i++) { const d = F[i] - F[i - 1]; m = Math.max(m, d); if (d > 25) late += d - 16.7; } return { longest: Math.round(m), stoodStill: Math.round(late) }; })`;
const go = async (name: string) => {
  const t0 = Date.now();
  await p.send('Page.navigate', { url: base });
  await p.until('window.__load && __load.live', 25000);
  await new Promise((r) => setTimeout(r, 1500));
  const open = await p.eval<any>(`(() => { const L = __load; return { menuMs: Math.round(L.menu), liveMs: Math.round(L.live), menuToLive: ${stall}(L.menu, L.live + 1000), memoryMB: Math.round(performance.memory.usedJSHeapSize / 1e6) }; })()`);
  // Press the top button, as a player would.
  await p.eval(`__load.press = performance.now(); 0`);
  await p.key('Enter', 'Enter', true);
  await new Promise((r) => setTimeout(r, 80));
  await p.key('Enter', 'Enter', false);
  await p.until('app.scene.battle?.m.frame > 200 || app.scene.at === "fight" && app.scene.battle.m.frame > 200', 15000);
  const fight = await p.eval<any>(`(() => { const L = __load, now = performance.now(); return { pressToFight: ${stall}(L.press, L.press + 1000), entrance: ${stall}(L.press + 1000, now) }; })()`);
  console.log(name, JSON.stringify({ ...open, ...fight, wall: Date.now() - t0 }));
};
await go('first time ');
await go('second time');
const other = city === 'neon' ? 'fantasy' : 'neon';
await p.eval(`localStorage.setItem('instinct.lifelike', JSON.stringify({ v: 2, me: '${me}', foe: '${foe}', city: '${other}', level: 5, stocks: 3 })); 0`);
await go('other map  ');
console.log(JSON.stringify(await p.eval('__rooftop.info()')), p.errors.filter((e) => !e.includes('favicon')).slice(0, 4));
p.close();
process.exit(0);
