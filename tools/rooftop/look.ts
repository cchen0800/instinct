// A new body next to the picture it is made from, in plain light. Needs the dev server: npx vite --port 4233
//   node tools/rooftop/look.ts <fighter> <picture> <background, like b85c08> [zoom] [middle height] [head zoom] [head height] [rise]
// Writes out/night/<fighter>-c.jpg: the picture, then three-quarter, side, back quarter and the head.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { chrome } from './chrome.ts';
const [id, photo, bg, zoom = '0.98', y = '8.8', hz = '3.4', hy = '14.5', yaw = '48'] = process.argv.slice(2);
const p = await chrome({ headless: true, width: 430, height: 700 });
const views = [`yaw=${yaw}&zoom=${zoom}&y=${y}&rise=-0.02`, `yaw=0&zoom=${zoom}&y=${y}`, `yaw=-40&zoom=${zoom}&y=${y}`, `yaw=${yaw}&zoom=${hz}&y=${hy}`];
const files: string[] = [];
for (const [i, v] of views.entries()) {
  await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4233/'}rooftop-viewer.html?char=${id}&frames=0&even=${bg}&${v}`);
  await p.until("document.title.startsWith('ready')", 15000).catch(() => console.log('not ready', v));
  await new Promise((r) => setTimeout(r, 250));
  files.push(`out/night/${id}-v${i}.jpg`);
  await p.shot(files[i]);
  const e = p.errors.filter((x) => !x.includes('favicon')).slice(0, 3);
  if (e.length) console.log(e.join('\n').slice(0, 1200));
}
p.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', photo, ...files.flatMap((f) => ['-i', f]), '-filter_complex', '[0]scale=-2:700[a];[a][1][2][3][4]hstack=inputs=5', `out/night/${id}-c.jpg`]);
for (const f of files) rmSync(f);
process.exit(0);
