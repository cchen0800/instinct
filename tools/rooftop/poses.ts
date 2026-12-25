// Pictures of the rooftop Blaze in chosen poses.   node tools/rooftop/poses.ts <out folder> "move=jab1&every=2" ...
import { mkdirSync } from 'node:fs';
import { chrome } from './chrome.ts';
const [out, ...qs] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const p = await chrome({ width: 1800, height: 700, headless: true });
for (const q of qs) {
  const name = q.replace(/[^a-z0-9]+/gi, '_');
  await p.goto(`http://localhost:5219/rooftop-viewer.html?${q}`);
  await p.until('document.title.startsWith("ready")');
  console.log(name, await p.eval('document.title.slice(6)'), p.errors.slice(0, 3).join(' | '));
  await p.shot(`${out}/${name}.jpg`);
}
p.close();
process.exit(0);
