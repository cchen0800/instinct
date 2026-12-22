// The game's two typefaces, loaded from files built into the game so it works offline.
// Geist is the reading face. Geist Mono is for labels, keys and the letters that draw a match.
import geistUrl from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
import monoUrl from '@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url';

export const SANS = `Geist, 'Helvetica Neue', Arial, sans-serif`;
export const MONO = `'Geist Mono', ui-monospace, Menlo, monospace`;

/** Goes up when the typefaces finish loading, so anything drawn ahead of time knows to redraw. */
export const fonts = { version: 0 };

async function load(): Promise<void> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return;
  const faces = [new FontFace('Geist', `url(${geistUrl})`, { weight: '100 900' }), new FontFace('Geist Mono', `url(${monoUrl})`, { weight: '100 900' })];
  for (const f of faces) {
    try {
      document.fonts.add(await f.load());
    } catch {
      // The system typeface stands in.
    }
  }
  fonts.version++;
}

export const fontsReady = load();
