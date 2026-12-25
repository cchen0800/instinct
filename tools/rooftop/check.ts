// Checks the production build in real Chrome:   node tools/rooftop/check.ts <same|switch|pad|others|fallback|file|normal>
import { chrome } from './chrome.ts';
const what = process.argv[2];
const base = process.env.URL_BASE ?? 'http://localhost:4219/';
const p = await chrome({ headless: true, width: 1280, height: 720 });
const ready = () => p.until('window.app && window.__rooftop && __rooftop.ready');
const noise = (e: string) => e.includes('favicon') || e.includes('autoplay') || e.includes('AudioContext');
const errs = () => p.errors.filter((e) => !noise(e));
let ok = true;
const say = (name: string, pass: boolean, note = '') => { ok &&= pass; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? '  ' + note : ''}`); };

if (what === 'same') {
  // One full match, played with the rooftop and with the original look: every event and result must match.
  const play = async (view: string) => {
    await p.goto(`${base}?rooftop&view=${view}&auto=7&level=7&seed=7&step&${process.env.EXTRA ?? ''}`);
    await ready();
    return p.eval<any>(`(() => { let h = 2166136261, hits = 0, dmg = 0, kos = 0, n = 0; const add = (s) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; };
      const b = app.scene.battle; let seen = -1;
      for (; n < 40000 && !b.done; n++) { app.tick(); if (n % 6 === 0) app.draw(); const m = b.m; if (m.frame !== seen) { seen = m.frame; for (const e of m.events) { add(JSON.stringify(e)); if (e.t === 'hit') { hits++; dmg += e.dmg; } if (e.t === 'ko') kos++; }
        for (const f of m.fighters) add([f.x, f.y, f.percent, f.stocks, f.state].join()); } }
      return { hash: h, steps: n, frames: b.m.frame, hits, damage: +dmg.toFixed(3), kos, stocks: b.m.fighters.map((f) => f.stocks), percent: b.m.fighters.map((f) => +f.percent.toFixed(3)), done: b.done }; })()`);
  };
  const a = await play('original');
  const b = await play('rooftop');
  console.log('original', JSON.stringify(a));
  console.log('rooftop ', JSON.stringify(b));
  say('same hits, damage, stocks and result over one full match', JSON.stringify(a) === JSON.stringify(b) && a.done);
}
if (what === 'switch') {
  await p.goto(`${base}?rooftop&seed=3&${process.env.EXTRA ?? ''}`);
  await ready();
  await new Promise((r) => setTimeout(r, 4200));
  const vis = () => p.eval<string>(`[getComputedStyle(document.getElementById('rooftop3d')).display, getComputedStyle(document.getElementById('world3d')).display].join()`);
  say('starts on the roof', (await vis()) === 'block,none', await vis());
  const f0 = await p.eval<number>('app.scene.battle.m.frame');
  say('player is on the keyboard, foe is CPU Blaze', await p.eval(`app.scene.battle.devices[0] === 'kb' && app.scene.battle.cpus[1] !== null && app.scene.battle.m.fighters.every(f => f.char.id === 'blaze') && app.scene.battle.m.fighters[0].palette !== app.scene.battle.m.fighters[1].palette`));
  // The foe stands still from here and the player starts fresh, so only the keys can move him.
  await p.eval(`(() => { const b = app.scene.battle; b.cpus[1] = null; const [a, c] = b.m.fighters; c.x = 60; })()`);
  await p.until(`['idle'].includes(app.scene.battle.m.fighters[0].state) && app.scene.battle.m.phase === 'play'`);
  const x0 = await p.eval<number>('app.scene.battle.m.fighters[0].x');
  await p.key('KeyD', 'd', true); await new Promise((r) => setTimeout(r, 350)); await p.key('KeyD', 'd', false);
  const x1 = await p.eval<number>('app.scene.battle.m.fighters[0].x');
  say('D moves the player right', x1 > x0 + 3, `${x0.toFixed(1)} to ${x1.toFixed(1)}`);
  await p.eval(`window.__mv = new Set(); (() => { const t = app.tick.bind(app); app.tick = () => { t(); const f = app.scene.battle.m.fighters[0]; if (f.move) __mv.add(f.move.name); }; })()`);
  await p.key('ArrowRight', 'ArrowRight', true); await new Promise((r) => setTimeout(r, 120)); await p.key('ArrowRight', 'ArrowRight', false); await new Promise((r) => setTimeout(r, 300));
  const mv = await p.eval<string>('[...__mv].join()');
  say('right arrow attacks', mv.length > 0, mv);
  await p.key('KeyV', 'v', true); await p.key('KeyV', 'v', false); await new Promise((r) => setTimeout(r, 200));
  say('V shows the original look', (await vis()) === 'none,block', await vis());
  await p.key('KeyV', 'v', true); await p.key('KeyV', 'v', false); await new Promise((r) => setTimeout(r, 200));
  say('V again returns to the roof', (await vis()) === 'block,none');
  const f1 = await p.eval<number>('app.scene.battle.m.frame');
  await p.key('KeyR', 'r', true); await p.key('KeyR', 'r', false); await new Promise((r) => setTimeout(r, 250));
  const f2 = await p.eval<number>('app.scene.battle.m.frame');
  say('R restarts the match', f1 > f0 && f2 < 40, `frame ${f1} to ${f2}`);
  await p.key('Enter', 'Enter', true); await new Promise((r) => setTimeout(r, 60)); await p.key('Enter', 'Enter', false);
  say('settings were not written', (await p.eval('localStorage.getItem("instinct.settings")')) === null);
  say('no browser errors', errs().length === 0, errs().join(' | '));
}
if (what === 'pad') {
  // A pretend controller (no real one here): the left stick must move the player and circle must attack.
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__pad = { id: 'DualSense Wireless Controller', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0,0,0,0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad, null, null, null];` });
  await p.goto(`${base}?rooftop&seed=3&${process.env.EXTRA ?? ''}`);
  await ready();
  // The foe is switched off before the fight starts, so on a busy Mac it cannot land a hit first.
  await p.eval('app.scene.battle.cpus[1] = null');
  await p.until(`app.scene.battle.m.phase === 'play'`);
  const press = async (k: number, ms: number) => { await p.eval(`__pad.buttons[${k}].pressed = true`); await new Promise((r) => setTimeout(r, ms)); await p.eval(`__pad.buttons[${k}].pressed = false`); };
  // The game switches device on a button press, so press one first, as a player would.
  await press(0, 90);
  await new Promise((r) => setTimeout(r, 1500));
  await p.until(`app.scene.battle.m.fighters[0].state === 'idle'`);
  const x0 = await p.eval<number>('app.scene.battle.m.fighters[0].x');
  await p.eval('__pad.axes[0] = 1');
  await new Promise((r) => setTimeout(r, 400));
  await p.eval('__pad.axes[0] = 0');
  const x1 = await p.eval<number>('app.scene.battle.m.fighters[0].x');
  say('a pretend controller takes over from the keyboard and moves the player', x1 > x0 + 3, `${x0.toFixed(1)} to ${x1.toFixed(1)}, device ${await p.eval('app.scene.battle.devices[0]')}`);
  await p.until(`app.scene.battle.m.fighters[0].state === 'idle'`);
  await p.eval(`window.__mv = new Set(); (() => { const t = app.tick.bind(app); app.tick = () => { t(); const f = app.scene.battle.m.fighters[0]; if (f.move) __mv.add(f.move.name); }; })()`);
  await press(1, 120);
  await new Promise((r) => setTimeout(r, 300));
  const mv = await p.eval<string>('[...__mv].join()');
  say('circle attacks', mv.length > 0, mv);
}
if (what === 'others') {
  for (const q of ['foe=kestrel', 'char=wraith&foe=granite', 'foe=harrier', 'stage=forge', 'stage=proving&foe=talos']) {
    await p.goto(`${base}?rooftop&auto=7&level=7&seed=5&step&${q}`);
    await ready();
    const r = await p.eval<any>(`(() => { for (let i = 0; i < 900; i++) { app.tick(); if (i % 10 === 0) app.draw(); } app.draw(); return { roof: document.getElementById('rooftop3d').style.display, hits: app.scene.battle.m.fighters.map((f) => Math.round(f.percent)) }; })()`);
    await p.shot(`out/check-${q.replace(/\W+/g, '-')}.jpg`);
    say(q, errs().length === 0 && r.roof === (q.includes('stage') ? 'none' : 'block'), JSON.stringify(r) + errs().join('|'));
  }
}
if (what === 'fallback') {
  await p.goto(`${base}?rooftop&breakmodel&auto=7&level=7&seed=7&step`);
  await ready();
  await p.eval(`(() => { for (let i = 0; i < 520; i++) { app.tick(); app.draw(); } })()`);
  await p.shot('out/check-fallback.jpg');
  say('a missing model leaves the match playable with the original body', p.errors.some((e) => e.includes('original body')) && errs().filter((e) => !e.includes('original body')).length === 0, errs().join(' | ').slice(0, 160));
}
if (what === 'file') {
  await p.goto(`file://${process.cwd()}/dist/index.html?rooftop&auto=7&level=7&seed=7&step`);
  await ready();
  const st = await p.eval<string>(`(() => { for (let i = 0; i < 400; i++) { app.tick(); if (i > 380) app.draw(); } return String(!!__rooftop.tips(0)); })()`);
  say('the one-file build opens with no server and loads the model', st === 'true' && errs().length === 0, errs().join(' | '));
}
if (what === 'normal') {
  await p.goto(base);
  await p.until('window.app');
  await new Promise((r) => setTimeout(r, 900));
  say('the normal game loads none of the rooftop', (await p.eval('!window.__rooftop && !document.getElementById("rooftop3d")')) === true && errs().length === 0, errs().join(' | '));
  await p.goto(`${base}?quick&stage=skyline&foe=blaze`);
  await p.until('window.app');
  await new Promise((r) => setTimeout(r, 900));
  await p.shot('out/check-normal.jpg');
  say('the normal quick match still runs', (await p.eval('app.scene.battle.m.frame > 10 && !window.__rooftop')) === true && errs().length === 0);
}
p.close();
process.exit(ok ? 0 : 1);
