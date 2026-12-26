// Draw the app icon (1024 px PNG): WRAITH's burning head on a dark blue tile. His face is lit for this picture only; in the game it is black.
// Usage: node tools/icon.ts  -> out/icon-1024.png
// The picture of the head, tools/icon-wraith.webp, is a square cut from the body viewer in a 1600 x 1600 window:
//   rooftop-viewer.html?char=wraith&frames=0&even=141a3c&zoom=3.5&y=16.5&x=0.35&yaw=48&lit=0.85&brow=0.35   (needs npx vite --port 4233)
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const S = 1024;
const cv = createCanvas(S, S);
const ctx = cv.getContext('2d');

// Rounded tile (macOS style).
const m = S * 0.09;
ctx.beginPath();
ctx.roundRect(m, m, S - 2 * m, S - 2 * m, S * 0.2);
ctx.clip();
const head = await loadImage(fileURLToPath(new URL('icon-wraith.webp', import.meta.url)));
ctx.drawImage(head, m, m, S - 2 * m, S - 2 * m);

mkdirSync('out', { recursive: true });
writeFileSync('out/icon-1024.png', cv.toBuffer('image/png'));
console.log('out/icon-1024.png');
