// Photographs every fighter on one map for the start menu, from the built game:
//   npx vite preview --port 4219   then   node tools/rooftop/menu-pics.ts <fantasy|neon|la> [fighters, joined with commas]
// Each picture shows the same fighter on both sides, saved as src/assets/menu/<map>-<fighter>.webp.
// The menu joins the left side of your fighter's picture to the right side of the opponent's.
// Run it again for all three maps when a fighter's body or a map changes.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.ts';

const city = process.argv[2];
if (!['fantasy', 'neon', 'la'].includes(city)) throw new Error('Name a map: fantasy, neon or la');
const base = process.env.URL_BASE ?? 'http://localhost:4219/';
// Two of these at once can starve each other of the graphics chip, so run one map at a time.
setTimeout(() => { console.error(`${city}: gave up after 45 seconds`); process.exit(1); }, 45_000).unref();
const p = await chrome({ headless: true, width: 2560, height: 1440 });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
await p.goto(`${base}?city=${city}`);
await p.until('window.app && window.__rooftop && __rooftop.ready && app.scene.lobby', 40000);
// Stop the game's own clock and draw by hand: a screenshot of a page that never rests can wait forever.
await p.eval(`(() => { window.requestAnimationFrame = () => 0; const s = document.createElement('style'); s.textContent = '#menu { display: none !important }'; document.head.append(s); })()`);
const run = (n: number) => p.eval(`(() => { for (let i = 0; i < ${n}; i++) { app.tick(); if (i >= ${n} - 4) app.draw(); } })()`);
console.log(`${city} loaded`);
const t0 = Date.now();
await run(5);
console.log(`four pictures drawn in ${Date.now() - t0} ms`);
// JPEG: a PNG of the garden is too large for the browser connection, and the picture never arrives.
const tmp = join(mkdtempSync(join(tmpdir(), 'instinct-pics-')), 'p.jpg');
const done: [string, Buffer][] = [];
for (const id of process.argv[3]?.split(',') ?? ['blaze', 'vesper', 'wraith', 'talos', 'granite', 'nova', 'twenty', 'glyph', 'pocket', 'cirrus']) {
  await p.eval(`(() => { const s = app.scene; s.picks.me = s.picks.foe = '${id}'; s.stand(-1); })()`);
  await run(70);
  await wait(150);
  await run(1);
  await p.shot(tmp);
  const img = await loadImage(tmp);
  const c = createCanvas(2560, 1440);
  c.getContext('2d').drawImage(img, 0, 0, 2560, 1440);
  const out = `src/assets/menu/${city}-${id}.webp`;
  done.push([out, await c.encode('webp', 82)]);
}
// Written together at the end: the dev server reloads the page when one of these files changes, and the next picture would show the menu.
for (const [out, file] of done) {
  writeFileSync(out, file);
  console.log(out);
}
p.close();
process.exit(0);
