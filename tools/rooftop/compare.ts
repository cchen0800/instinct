// Capture the same views after each edit. Open the report from disk so photos stay off the server.
// node tools/rooftop/compare.ts wraith references/photo.jpg pass-1
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { chrome } from './chrome.ts';

const [id, photo, pass] = process.argv.slice(2);
if (!/^[a-z]+$/.test(id ?? '') || !/^[a-z0-9-]+$/.test(pass ?? '') ||
    !photo || resolve(photo) !== resolve('references', basename(photo)) || !existsSync(photo)) {
  throw new Error('Choose a fighter, a photo in references/ and a name for this pass.');
}
const dir = `out/${id}/${pass}`;
mkdirSync(dir, { recursive: true });
const portrait = id === 'wraith' ? 'zoom=3.6&y=15.50&x=-.78&face=-1' : id === 'talos' ? 'zoom=.97&y=8.98&yaw=33&rise=-.14&sky' : 'zoom=1.09&face=-1&yaw=-26';
const views = {
  reference: portrait + '&frames=0',
  motion: portrait + '&frames=40',
  front: 'frames=0&zoom=.985&y=8.94&yaw=44',
  back: 'frames=0&zoom=.985&y=8.94&yaw=-124',
  strike: 'move=fsmash&frames=18&zoom=.98',
};
const page = await chrome({ headless: true, width: 736, height: 920 });
try {
  for (const [name, query] of Object.entries(views)) {
    await page.goto(`http://localhost:5222/rooftop-viewer.html?studio&char=${id}&${query}`);
    await page.until('document.title.startsWith("ready")');
    const errors = page.errors.filter(e => !e.includes('favicon'));
    if (errors.length) throw new Error(errors.join('\n'));
    await page.shot(`${dir}/${name}.jpg`);
  }
} finally {
  page.close();
}
const source = '../../../references/' + encodeURIComponent(basename(photo));
const row = (src: string, label: string) => `<figure><img src="${src}"><figcaption>${label}</figcaption></figure>`;
const html = `<!doctype html><meta charset=utf-8><title>${id} / ${pass}</title>
<style>body{background:#141414;color:white;font:15px system-ui;display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}
figure{margin:0}img{width:100%;aspect-ratio:4/5;object-fit:contain}figcaption{padding:.5rem}</style>
${row(source,'Original')}${row('reference.jpg','Game')}${row('motion.jpg','After 40 frames')}
${row('front.jpg','Front')}${row('back.jpg','Back')}${row('strike.jpg','Attack')}`;
writeFileSync(`${dir}/index.html`, html);
console.log(`${dir}/index.html`);
process.exit(0);
