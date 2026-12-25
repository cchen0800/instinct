// Speed test in a visible Chrome window with its own empty profile. It plays the repeatable match,
// restarting it when it ends, and records the time between every two frames the screen shows.
//   node tools/rooftop/bench.ts <seconds> <rooftop|original> [quality] [uncapped] [retina] [headless]
// The last word "uncapped" lets Chrome draw as fast as it can, which shows how much room is left.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chrome } from './chrome.ts';
const [secs, view, quality = 'balanced', ...opt] = process.argv.slice(2);
const free = opt.includes('uncapped');
const S = Number(secs);
// "retina" copies this MacBook's own full screen: 1280 x 832 at double density.
const retina = opt.includes('retina');
const p = await chrome({ ...(retina ? { width: 1280, height: 832, dpr: 2 } : {}), headless: opt.includes('headless'), flags: free ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [] });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4219/'}?rooftop&view=${view}&quality=${quality}&auto=7&level=7&seed=7${free ? '&fixed' : ''}&${process.env.EXTRA ?? ''}`);
await p.until('window.app && window.__rooftop && __rooftop.ready');
await p.send('Page.bringToFront');
await new Promise((r) => setTimeout(r, S > 60 ? 15000 : 4000)); // warm-up
const res = await p.eval<any>(`new Promise((done) => {
  const t = [], long = []; let last = performance.now(), draws = 0, hits = 0, restarts = 0, wide = 0; const t0 = last, step0 = app.t;
  const od = app.draw.bind(app); app.draw = () => { draws++; od(); };
  function f(now) {
    t.push(now - last); last = now;
    const b = app.scene.battle;
    if (t.length > 1 && t[t.length - 1] > 20) long.push({ ms: Math.round(t[t.length - 1]), atSecond: +((now - t0) / 1000).toFixed(1), step: b?.m.frame, phase: b?.m.phase });
    if (!b || b.m.phase === 'end') { if (b) { restarts++; b.done = false; app.scene.seed++; app.scene.start(app); } }
    else { if (app.r.cam.zoom < app.r.H / 150) wide++; for (const e of b.m.events) if (e.t === 'hit') hits++; }
    if (now - t0 > ${S * 1000}) { app.draw = od; done({ t, long, draws, hits, restarts, wide, steps: app.t - step0, info: __rooftop.info(), hidden: document.hidden, focus: document.hasFocus(), vis: document.visibilityState,
      buf: (() => { const c = document.getElementById(${view === 'rooftop' ? "'rooftop3d'" : "'world3d'"}); return [c.width, c.height]; })(), hud: [app.r.canvas.width, app.r.canvas.height], ua: navigator.userAgent.match(/Chrome\\/[\\d.]+/)[0] }); }
    else requestAnimationFrame(f);
  }
  requestAnimationFrame(f);
})`);
const t: number[] = res.t.slice(1);
const stats = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const sum = a.reduce((x, y) => x + y, 0);
  const worst = s.slice(-Math.max(1, Math.round(s.length / 100)));
  return { fps: +((1000 * a.length) / sum).toFixed(2), median: +s[s.length >> 1].toFixed(2), p99: +s[Math.floor(s.length * 0.99)].toFixed(2), slowest1pctAvg: +(worst.reduce((x, y) => x + y, 0) / worst.length).toFixed(2), over20: a.filter((x) => x > 20).length, over50: a.filter((x) => x > 50).length, max: +s[s.length - 1].toFixed(1), frames: a.length };
};
let acc = 0;
const first: number[] = [];
const lastm: number[] = [];
const total = t.reduce((x, y) => x + y, 0);
for (const x of t) { acc += x; if (acc < 60000) first.push(x); if (acc > total - 60000) lastm.push(x); }
const out = { view, quality, seconds: S, uncapped: free, visibleWindow: !opt.includes('headless'), all: stats(t), ...(S >= 120 ? { firstMinute: stats(first), lastMinute: stats(lastm) } : {}), longFrames: res.long, drawsPerSecond: +(res.draws / S).toFixed(2), stepsPerSecond: +(res.steps / S).toFixed(2), hits: res.hits, restarts: res.restarts, widePct: Math.round((100 * res.wide) / t.length), drawingBuffer: res.buf, hudBuffer: res.hud, info: res.info, chrome: res.ua, visibility: res.vis, focused: res.focus, errors: p.errors.filter((e) => !e.includes('favicon')).slice(0, 5) };
mkdirSync('out', { recursive: true });
writeFileSync(`out/bench-${view}-${quality}-${S}s${free ? '-uncapped' : ''}${retina ? '-retina' : ''}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
p.close();
process.exit(0);
