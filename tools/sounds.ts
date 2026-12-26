// Measures sounds without a speaker: peak, loudness and length. Needs the dev server: npx vite --port 4233
//   node tools/sounds.ts [names]    none: every shot, and hits of 3, 8 and 16 damage of each kind
import { chrome } from './rooftop/chrome.ts';
const p = await chrome({ headless: true, width: 300, height: 200 });
await p.goto(`${process.env.URL_BASE ?? 'http://localhost:4233/'}viewer.html`);
const names = process.argv.slice(2);
const rows = await p.eval<[string, number, number, number][]>(`(async () => {
  const { Engine } = await import('/src/audio/engine.ts'), { SFX_NAMES, playSfx, playHit } = await import('/src/audio/sfx.ts');
  const want = ${JSON.stringify(names)}, list = want.length ? want : SFX_NAMES.filter((n) => n.startsWith('shoot_'));
  const jobs = list.map((n) => [n, (e) => playSfx(e, n)]);
  if (!want.length) for (const fx of ['normal', 'fire', 'elec', 'slash', 'wind', 'dark', 'rock']) for (const d of [3, 8, 16]) jobs.push(['hit ' + fx + ' ' + d, (e) => playHit(e, d, fx, d > 14, 0)]);
  const out = [];
  for (const [n, f] of jobs) {
    const c = new OfflineAudioContext(2, 48000, 48000); f(new Engine(c, { master: 1, sfx: 1, music: 0, voice: 1, announcer: 1 }));
    const b = (await c.startRendering()).getChannelData(0); let peak = 0, sum = 0, end = 0;
    for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > peak) peak = a; }
    for (let i = 0; i < b.length; i++) if (Math.abs(b[i]) > peak * 0.05) end = i;
    for (let i = 0; i < 9600; i++) sum += b[i] * b[i];
    out.push([n, +peak.toFixed(2), +(10 * Math.log10(sum / 9600 + 1e-9)).toFixed(1), Math.round(end / 48)]);
  }
  return out; })()`);
console.log('sound                peak  loudness  length');
for (const [n, a, b, c] of rows) console.log(n.padEnd(20), String(a).padEnd(5), `${b} dB`.padEnd(9), `${c} ms`);
p.close();
process.exit(0);
