// Checks the production build in real Chrome:   node tools/rooftop/check.ts <same|switch|pad|others|fallback|file|normal|menu|training|window|keys|swap|built>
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
  // The original 3D view is made only when it is first asked for. Until then it is not on the page, so not shown.
  const vis = () => p.eval<string>(`['rooftop3d', 'world3d'].map((id) => { const c = document.getElementById(id); return c ? getComputedStyle(c).display : 'none'; }).join()`);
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
if (what === 'menu') {
  // The start menu, by keyboard, mouse and a pretend controller, through a whole match and a change of map.
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const tap = async (c: string, n = 1) => { for (let i = 0; i < n; i++) { await p.key(c, c, true); await wait(50); await p.key(c, c, false); await wait(90); } await wait(120); };
  const at = () => p.eval<string>('app.scene.at');
  const title = () => p.eval<string>(`document.querySelector('#menu h1').textContent`);
  const click = async (find: string) => { const [x, y] = await p.eval<number[]>(`(() => { const r = (${find}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); await wait(250); };
  const row = (t: string) => `[...document.querySelectorAll('#menu .row')].find((e) => e.textContent.startsWith('${t}'))`;
  const pic = async (n: string) => { if (process.env.PICS) { await wait(500); await p.shot(`${process.env.PICS}/${n}.jpg`); } };
  await p.goto(`${base}?rooftop&city=fantasy&quality=light`);
  await ready(); await wait(900);
  say('opens on the start menu', (await at()) === 'start' && (await title()) === 'Instinct');
  const fits = () => p.eval<boolean>(`[...document.querySelectorAll('#menu .side > *, #menu .page > *')].every((e, i, all) => { const r = e.getBoundingClientRect(), n = all[i + 1]?.getBoundingClientRect(); return r.top >= 8 && r.bottom <= innerHeight - 40 && r.right <= innerWidth && (!n || n.top < r.top || n.top >= r.bottom - 1); })`);
  say('the start menu fits, with no rows on top of each other', await fits());
  await tap('ArrowDown', 2); await tap('ArrowRight');
  say('the fighter row picks VESPER, who stands in the preview', (await p.eval('app.scene.picks.me + app.scene.lobby.m.fighters[0].char.id')) === 'vespervesper');
  await tap('ArrowRight'); await tap('ArrowDown', 3); await tap('ArrowRight', 2); await tap('ArrowDown'); await tap('ArrowLeft', 2);
  say('arrows change level and lives', (await p.eval('[app.scene.picks.level, app.scene.picks.stocks].join()')) === '7,1');
  await click(row('Controls')); await pic('controls');
  say('nothing runs off the screen', await p.eval(`[...document.querySelectorAll('#menu .side > *, #menu .page > *')].every((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight - 40 && r.right <= innerWidth; })`));
  await tap('Escape');
  say('back returns to the same row', (await title()) === 'Instinct' && (await p.eval(`document.querySelector('#menu .sel').textContent`)) === 'Controls');
  await click(row('Fight')); await wait(3200);
  say('a click starts the fight with those picks', (await at()) === 'fight' && (await p.eval('app.scene.battle.m.fighters[1].cpuLevel === 7 && app.scene.battle.m.fighters[1].stocks === 1')));
  await tap('Escape'); await pic('pause');
  const f0 = await p.eval<number>('app.scene.battle.m.frame'); await wait(300);
  say('Esc pauses, and the fight stands still', (await at()) === 'pause' && (await p.eval<number>('app.scene.battle.m.frame')) === f0);
  const idle = await p.eval<string>(`new Promise((d) => { let n = 0; const f = app.r.beginDraw.bind(app.r); app.r.beginDraw = () => { n++; f(); }; setTimeout(() => { app.r.beginDraw = f; d(String(n)); }, 500); })`);
  say('a paused game stops redrawing', idle === '0', `${idle} pictures in half a second`);
  await tap('Escape'); await wait(200);
  say('Esc again goes on', (await at()) === 'fight' && (await p.eval<number>('app.scene.battle.m.frame')) > f0);
  // The player is put back on the stage first, so that only the foe can fall.
  // The foe is lifted into the air: a fighter on the ground is held at the edge of the stage.
  await p.eval(`(() => { const [me, foe] = app.scene.battle.m.fighters; window.__before = [me.stocks, foe.stocks, me.state, Math.round(me.x), Math.round(me.y)].join(); me.x = 0; me.y = 2; me.go('idle'); foe.go('air'); foe.grounded = false; foe.hitlag = 0; foe.y = 40; foe.x = 900; })()`);
  await p.until(`app.scene.at === 'over'`); await wait(500); await pic('over');
const lives = await p.eval<string>(`[...document.querySelectorAll('#menu tr')].find((e) => e.textContent.startsWith('Lives')).children[1].textContent`);
  say('the result shows, with the lives of the winner', (await title()) === 'You win' && Number(lives) >= 1, `${await title()}, ${lives} left, before: ${await p.eval('__before')}`);
  await tap('Enter'); await wait(200);
  say('Enter plays again', (await at()) === 'fight' && (await p.eval<number>('app.scene.battle.m.frame')) < 60);
  await p.until(`app.scene.battle.m.phase === 'play'`); await tap('Escape'); await tap('ArrowUp', 2); await tap('Enter'); await wait(200);
  say('main menu from pause', (await at()) === 'start');
  await click(`document.querySelectorAll('#menu .card')[1]`); await pic('map');
  await click(row('Fight')); await p.until(`window.app && window.__rooftop && __rooftop.ready && app.scene.at === 'fight' && app.scene.battle.m.frame > 5`);
  say('another map loads and starts the fight', /city=neon/.test(await p.eval<string>('location.search')) && !/play/.test(await p.eval<string>('location.search')) && (await p.eval('app.scene.battle.m.fighters[1].cpuLevel')) === 7);
  await p.eval(`window.__pad = { id: 'DualSense', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0,0,0,0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })) }; navigator.getGamepads = () => [window.__pad, null, null, null];`);
  const press = async (b: number) => { await p.eval(`(() => { __pad.timestamp++; __pad.buttons[${b}] = { pressed: true, touched: true, value: 1 }; })()`); await wait(90); await p.eval(`(() => { __pad.timestamp++; __pad.buttons[${b}] = { pressed: false, touched: false, value: 0 }; })()`); await wait(200); };
  await p.until(`app.scene.battle.m.phase === 'play'`); await press(9);
  const a = await at(); await press(9);
  say('a pretend controller pauses and goes on', a === 'pause' && (await at()) === 'fight');
  await press(9); await press(13); await press(13); await press(0);
  say('and opens Controls with its own buttons listed', (await title()) === 'Controls' && (await p.eval<string>(`document.querySelector('#menu .side').textContent`)).startsWith('Controller'));
  say('settings of the original game were not written', (await p.eval('localStorage.getItem("instinct.settings")')) === null && (await p.eval('localStorage.getItem("instinct.records")')) === null);
  say('no browser errors', errs().length === 0, errs().join(' | '));
}
if (what === 'keys') {
  // The default keyboard: W A S D is the stick, up is smash, down is special, left and right tilt, Q shields, E grabs.
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await p.goto(`${base}?city=fantasy&quality=light&char=vesper&level=1`);
  await ready();
  await p.until(`app.scene.battle.m.phase === 'play'`);
  await p.eval(`(() => { const b = app.scene.battle; b.cpus[1] = null; window.__did = new Set(); const t = app.tick.bind(app); app.tick = () => { t(); const f = b.m.fighters[0]; __did.add(f.state === 'attack' ? f.moveId : f.state); }; })()`);
  const press = async (codes: string[]) => {
    await p.until(`app.scene.battle.m.fighters[0].state === 'idle'`);
    await p.eval(`(() => { const [a, d] = app.scene.battle.m.fighters; a.x = -20; a.facing = 1; d.x = 40; __did.clear(); })()`);
    await Promise.all(codes.map((c) => p.key(c, c, true)));
    await wait(170);
    for (const c of codes) await p.key(c, c, false);
    await wait(80);
    return p.eval<string>('[...__did].join()');
  };
  for (const [codes, want] of [[['KeyQ'], 'shield'], [['KeyE'], 'grab'], [['ArrowRight'], 'ftilt'], [['ArrowLeft'], 'ftilt'], [['KeyW', 'ArrowRight'], 'utilt'], [['KeyS', 'ArrowRight'], 'dtilt'], [['ArrowLeft', 'ArrowRight'], 'jab1'], [['ArrowUp'], 'fsmash'], [['KeyW', 'ArrowUp'], 'usmash'], [['KeyS', 'ArrowUp'], 'dsmash'], [['ArrowDown'], 'nspecial'], [['KeyD', 'ArrowDown'], 'sspecial'], [['KeyS', 'ArrowDown'], 'dspecial'], [['KeyW'], 'jumpSquat'], [['Space'], 'jumpSquat'], [['KeyD'], 'dash']] as const) {
    const did = await press([...codes]);
    say(`${codes.join(' + ')} gives ${want}`, did.split(',').includes(want), did);
  }
  say('no browser errors', errs().length === 0, errs().join(' | '));
}
if (what === 'swap') {
  // Going between menus and fights: the map pictures show the fighters picked, a menu press does nothing in the
  // fight, a restart forgets the old result, and Training keeps its setup.
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const tap = async (c: string, n = 1) => { for (let i = 0; i < n; i++) { await p.key(c, c, true); await wait(90); await p.key(c, c, false); await wait(90); } await wait(120); };
  const row = async (t: string) => { const e = `[...document.querySelectorAll('#menu .row')].find((e) => e.textContent.startsWith('${t}'))`; await p.until(e); await p.eval(`${e}.click()`); await wait(120); };
  const watch = () => p.eval(`(() => { window.__did = new Set(); if (!window.__spy) { window.__spy = 1; const t = app.tick.bind(app); app.tick = () => { t(); if (app.scene.at === 'fight') { const f = app.scene.battle.m.fighters[0]; __did.add(f.state === 'attack' ? f.moveId : f.state); } }; } })()`);
  const did = () => p.eval<string>('[...__did].join()');
  await p.goto(`${base}?city=fantasy&quality=light`);
  await ready(); await wait(600);
  // Fighter to Wraith, opponent to Granite, map to Neon city.
  for (let i = 0; i < 2; i++) await row('Fighter');
  for (let i = 0; i < 4; i++) await row('Opponent');
  await p.eval(`document.querySelectorAll('#menu .card')[1].click()`); await wait(700);
  const pics = await p.eval<string[]>(`[...document.querySelectorAll('#menu .still.on img'), ...document.querySelectorAll('#menu .card.now img')].map((i) => i.src.length + ':' + i.src.slice(-40) + i.naturalWidth)`);
  say('the map picture is made of the two fighters picked, large and small', (await p.eval('app.scene.picks.me + app.scene.picks.foe')) === 'wraithgranite' && pics.length === 4 && pics[0] !== pics[1] && pics[0] === pics[2] && pics[1] === pics[3], pics.map((x) => x.split(':')[0]).join());
  if (process.env.PICS) await p.shot(`${process.env.PICS}/swap.jpg`);
  await p.eval(`document.querySelectorAll('#menu .card')[0].click()`); await wait(200);
  // Up in the list to Training, and start it with Space, which is also a jump.
  await p.eval(`app.scene.menu.sel = 1`); await watch(); await tap('Space'); await wait(300);
  say('the key that starts Training does nothing in it', (await p.eval('app.scene.at')) === 'fight' && !/jump|special|air/.test(await did()), await did());
  await tap('Escape');
  say('no code marks in the move list', !(await p.eval<string>(`document.querySelector('#menu .side').textContent`)).includes('{'));
  for (let i = 0; i < 3; i++) await row('Opponent');
  const boxes = () => p.eval<boolean>('app.r.showBoxes');
  if (!(await boxes())) await row('Hit circles');
  await row('Settings'); await row('Sound effects'); await tap('Escape');
  say('a change in Settings leaves the hit circles on', await boxes());
  await row('Reset'); await wait(300);
  say('Reset keeps the partner and the hit circles', (await boxes()) && (await p.eval('app.scene.battle.cpus[1] !== null && app.scene.at === "fight" && app.scene.battle.m.frame < 60')) === true);
  await tap('Escape'); await row('Main menu'); await wait(200); await row('Fight');
  await p.until(`app.scene.at === 'fight' && app.scene.battle.m.phase === 'play'`);
  // Win, restart with R before the result comes up, then lose.
  const fall = (i: number) => p.eval(`(() => { const b = app.scene.battle; b.cpus[1] = null; const f = b.m.fighters[${i}], o = b.m.fighters[${1}-${i}]; f.stocks = 1; o.x = 0; o.y = 1; f.go('air'); f.grounded = false; f.y = 40; f.x = 900; })()`);
  await fall(1); await wait(250); await tap('KeyR');
  await p.until(`app.scene.at === 'fight' && app.scene.battle.m.phase === 'play'`);
  await fall(0); await p.until(`app.scene.at === 'over'`); await wait(200);
  say('after a restart the result is that of the new match', (await p.eval<string>(`document.querySelector('#menu h1').textContent`)) === 'You lose');
  say('no browser errors', errs().length === 0, errs().join(' | '));
}
if (what === 'training') {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const tap = async (c: string, n = 1) => { for (let i = 0; i < n; i++) { await p.key(c, c, true); await wait(50); await p.key(c, c, false); await wait(90); } await wait(150); };
  const cell = (k: string) => p.eval<string>(`[...document.querySelectorAll('#drill .cells div')].find((e) => e.textContent.startsWith('${k}')).querySelector('b').textContent`);
  await p.goto(`${base}?city=fantasy&quality=light`);
  await ready(); await wait(900);
  // Wait for the fight to open, not for a set time: a busy Mac can take longer.
  // On a busy Mac a tap can last long enough to move more than one row, so go down until Training is chosen.
  for (let i = 0; i < 14 && !(await p.eval<string>(`document.querySelector('#menu .row.sel')?.textContent ?? ''`)).startsWith('Training'); i++) await tap('ArrowDown');
  await tap('Enter'); await p.until(`app.scene.at === 'fight' && !!app.scene.battle`);
  say('training starts at once, with an opponent who stands still', (await p.eval(`app.scene.training && app.scene.at === 'fight' && app.scene.battle.m.phase === 'play' && app.scene.battle.cpus.every((c) => !c)`)) === true);
  await p.eval('app.scene.battle.m.fighters[0].x = 5'); await tap('ArrowRight'); await wait(700);
  say('the panel shows the move, its frames and its damage', /\d/.test(await cell('Hits on frame')) && /%/.test(await cell('Damage')), `${await p.eval(`document.querySelector('#drill h2').textContent`)}, ${await cell('Hits on frame')}, ${await cell('Damage')}`);
  await tap('KeyR'); await wait(200);
  say('R puts both back', (await p.eval('app.scene.battle.m.fighters.map((f) => f.percent + Math.abs(f.x)).join()')) === '14,14');
  await tap('Escape'); await tap('ArrowDown', 2); await tap('ArrowRight', 5); await tap('ArrowDown'); await tap('ArrowRight', 2); await tap('ArrowDown'); await tap('ArrowRight', 2);
  say('opponent, damage and speed can be set', (await p.eval('[!!app.scene.battle.cpus[1], app.scene.battle.m.fighters[1].percent, app.scene.battle.speed].join()')) === 'true,50,4');
  await tap('Escape');
  // Quarter speed: the fight steps 15 times a second, and the picture must still change every time.
  const r = await p.eval<{ same: number; steps: number }>(`new Promise((d) => { const V = __rooftop.fx.light.position.constructor, b = app.scene.battle, l = []; b.cpus[1] = null; b.m.fighters[0].x = -40; const f0 = b.m.frame; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' })); let n = 0; const go = () => { l.push(__rooftop.actors[0].human.bone.chest.getWorldPosition(new V()).x); if (++n < 50) requestAnimationFrame(go); else { window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' })); d({ same: l.slice(12).filter((x, i, a) => i && x === a[i - 1]).length, steps: b.m.frame - f0 }); } }; go(); })`);
  say('slow motion moves on every picture', r.same <= 2 && r.steps < 20, `${r.steps} steps in 50 pictures, ${r.same} repeated`);
  // A spinning strike must never turn the body upside down.
  const low = await p.eval<number>(`(() => { const b = app.scene.battle, V = __rooftop.fx.light.position.constructor, [f] = b.m.fighters, h = __rooftop.actors[0].human; b.speed = 1; app.tick(); let low = 99, spins = 0; for (let j = 0; j < 6; j++) { f.x = 0; f.y = 45; f.vy = 0; f.go('air'); f.grounded = false; f.startMove('dair', b.m); for (let i = 0; i < 30; i++) { app.tick(); app.draw(); if (f.state === 'attack') { spins++; low = Math.min(low, h.bone.head.getWorldPosition(new V()).y - h.bone.pelvis.getWorldPosition(new V()).y); } } } return spins ? low : -99; })()`);
  say('a spinning strike stays upright', low > 2, `head at least ${low.toFixed(1)} above the hips`);
  await tap('Escape'); await tap('ArrowUp', 2); await tap('Enter'); await wait(300);
  say('back to the main menu, with the panel gone', (await p.eval(`app.scene.at === 'start' && !document.querySelector('#drill').classList.contains('on') && !app.r.showBoxes`)) === true);
  await tap('Enter'); await wait(300);
  say('a normal fight still has a countdown and lives', (await p.eval(`!app.scene.training && app.scene.battle.m.phase === 'countdown' && app.scene.battle.m.fighters[0].stocks === 3`)) === true);
  say('no browser errors', errs().length === 0, errs().join(' | '));
}
if (what === 'window') {
  // A fighter who leaves the picture is shown in a round window: the lifelike body, never the old drawing.
  for (const city of ['fantasy', 'neon', 'la']) {
    await p.goto(`${base}?seed=7&level=1&step&city=${city}`);
    await ready();
    const r = await p.eval<any>(`(() => { app.tick(); app.draw(); const b = app.scene.battle, R = app.r, W = __rooftop; b.cpus[1] = null; b.devices[0] = null; let opening = 0; for (let i = 0; i < 260; i++) { app.tick(); app.draw(); opening = Math.max(opening, W.lenses.length); }
      let old = 0; const was = R.drawOffscreen.bind(R); R.drawOffscreen = (...a) => { old++; was(...a); };
      const programs = () => W.gl.info.programs.length;
      const go = (n) => { const ks = []; for (let i = 0; i < n; i++) { app.tick(); app.draw(); ks.push(W.lenses[0]?.k ?? 0); } return ks; };
      go(20); R.cam.hold = { x: 20, y: 22, high: 62 }; const [a, d] = b.m.fighters; d.x = 30; const p0 = programs();
      const put = (x) => { a.x = x; a.y = 30; a.go('air'); a.grounded = false; a.vx = 0; a.vy = 1.2; };
      put(0); go(30); put(0); const inside = Math.max(...go(6)); put(-62); const open = go(30); const l = W.lenses[0]; const at = [l.x * R.W, l.y * R.H, l.r * R.H]; put(0); const shut = go(26);
      return { opening, inside, open, shut, at, old, w: R.W, h: R.H, built: programs() - p0 }; })()`);
    const step = Math.max(...r.open.map((k: number, i: number) => Math.abs(k - (r.open[i - 1] ?? 0))));
    say(`${city}: opens softly, stays on screen, closes again`, r.opening === 0 && r.inside === 0 && r.open.at(-1) > 0.95 && step < 0.3 && r.shut.at(-1) === 0 && r.at[0] - r.at[2] > 0 && r.at[1] - r.at[2] > 0, `biggest step ${step.toFixed(2)}`);
    say(`${city}: the old drawing is never used, and nothing new has to be prepared mid-fight`, r.old === 0 && r.built === 0, `${r.built} built`);
  }
  say('no browser errors', errs().length === 0, errs().join(' | '));
}
if (what === 'built') {
  // Loaded the normal way, a whole match must not need one new program from the graphics chip: each costs a stutter.
  // CITY=la tries one map only.
  for (const [city, me, foe] of [['fantasy', 'wraith', 'glyph'], ['neon', 'vesper', 'cirrus'], ['la', 'nova', 'twenty']].filter(([c]) => !process.env.CITY || c === process.env.CITY)) {
    await p.goto(`${base}?auto=8&level=8&seed=5&city=${city}&char=${me}&foe=${foe}`);
    await ready();
    const r = await p.eval<any>(`(() => { const all = () => __rooftop.gl.info.programs, had = new Set(all().map((x) => x.cacheKey)), b = app.scene.battle, late = []; let i = 0, kos = 0;
      for (; i < 3000 && b.m.phase !== 'end'; i++) { app.tick(); app.draw(); for (const e of b.m.events) if (e.t === 'ko') kos++; for (const q of all()) if (!had.has(q.cacheKey)) { had.add(q.cacheKey); late.push(i + ' ' + q.name); } }
      return { steps: i, kos, late }; })()`);
    say(`${city}: nothing new has to be built during a match`, r.late.length === 0 && r.steps > 1000, `${r.steps} steps, ${r.kos} knock-outs ${r.late.slice(0, 4).join(', ')}`);
  }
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
  await p.goto(`${base}?classic`);
  await p.until('window.app');
  await new Promise((r) => setTimeout(r, 900));
  say('the classic game loads none of the lifelike one', (await p.eval('!window.__rooftop && !document.getElementById("rooftop3d")')) === true && errs().length === 0, errs().join(' | '));
  await p.goto(`${base}?quick&stage=skyline&foe=blaze`);
  await p.until('window.app');
  await new Promise((r) => setTimeout(r, 900));
  await p.shot('out/check-normal.jpg');
  say('a classic quick match still runs', (await p.eval('app.scene.battle.m.frame > 10 && !window.__rooftop')) === true && errs().length === 0);
  // Opening the game plainly shows the lifelike one, and each game leads to the other.
  const tap = async (c: string) => { await p.key(c, c, true); await new Promise((r) => setTimeout(r, 60)); await p.key(c, c, false); await new Promise((r) => setTimeout(r, 500)); };
  await p.goto(base);
  await ready();
  await new Promise((r) => setTimeout(r, 500));
  say('the game opens on the lifelike start menu in the garden', (await p.eval(`app.scene.at === 'start' && app.scene.picks.city === 'fantasy'`)) === true);
  const pages = await p.eval<number>('history.length');
  await tap('ArrowUp'); await tap('ArrowUp'); await tap('Enter');
  await p.until(`location.search === '?classic' && window.app && !window.__rooftop`);
  await new Promise((r) => setTimeout(r, 900));
  await tap('Enter'); await tap('ArrowUp'); await tap('ArrowUp'); await p.shot('out/check-classic-menu.jpg'); await tap('Enter');
  await p.until(`location.search === '' && window.app && window.__rooftop && __rooftop.ready`);
  say('classic and back again', (await p.eval(`app.scene.at`)) === 'start' && errs().length === 0, errs().join(' | '));
  // With an earlier page to go back to, the browser would refuse to close the window.
  say('Exit game can still close the window after that', (await p.eval<number>('history.length')) === pages);
}
p.close();
process.exit(ok ? 0 : 1);
