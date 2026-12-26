// Reads the lifelike maps' big files: pictures, bodies, props and cloth.
//
// The built game opens straight from disk, and there a browser refuses to read one file from another. It
// does run scripts, so the build turns each big file into a small script in data/ that holds the bytes as
// text (see vite.config.ts). Only what the chosen map and fighters need is read.
import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type Bytes = Uint8Array<ArrayBuffer>;
const box = ((globalThis as { __instinct?: Record<string, string> }).__instinct ??= {});
const reading = new Map<string, Promise<Bytes>>();

async function read(url: string): Promise<Bytes> {
  if (!/(^|\/)data\/[^/]+\.js$/.test(url)) return new Uint8Array(await (await fetch(url)).arrayBuffer());
  await new Promise<void>((ok, bad) => {
    const s = document.createElement('script');
    s.src = url;
    s.onload = () => (s.remove(), ok());
    s.onerror = () => (s.remove(), bad(new Error(`${url} is missing`)));
    document.head.append(s);
  });
  const text = box[url];
  delete box[url];
  const quick = (Uint8Array as unknown as { fromBase64?: (s: string) => Bytes }).fromBase64;
  return quick ? quick.call(Uint8Array, text) : new Uint8Array(await (await fetch(`data:application/octet-stream;base64,${text}`)).arrayBuffer());
}

/** The bytes of one file. Two askers at the same moment share one read. */
export function bytes(url: string): Promise<Bytes> {
  let p = reading.get(url);
  if (!p) {
    p = read(url).finally(() => reading.delete(url));
    reading.set(url, p);
  }
  return p;
}

/** A 3D model file. */
export async function model(url: string): Promise<GLTF> {
  return new GLTFLoader().parseAsync((await bytes(url)).buffer, '');
}

/** How many pictures are on their way, and the map's own that have arrived but are not on the graphics chip yet. */
let coming = 0;
const unsent: THREE.Texture[] = [];
export const picturesComing = (): boolean => coming > 0;
export const takeUnsent = (): THREE.Texture | undefined => unsent.shift();

/**
 * A picture for a surface. It comes back at once and fills in later. The browser unpacks it on another
 * thread, so the game never stands still for it. `done` settles either way: a missing picture must not
 * hold up the fight. `now` is for the map's own pictures, which are all needed: they go to the graphics
 * chip as they arrive. A body's wait until it is known which of them it wears.
 */
export function picture(url: string, o: { srgb?: boolean; flip?: boolean; repeat?: boolean; now?: boolean } = {}): { tex: THREE.Texture; done: Promise<boolean> } {
  const tex = new THREE.Texture();
  // The unpacked picture is already turned the right way up.
  tex.flipY = false;
  tex.anisotropy = 8;
  if (o.srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  coming++;
  const done = bytes(url)
    .then((b) => createImageBitmap(new Blob([b]), { imageOrientation: o.flip === false ? 'none' : 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((image) => {
      tex.image = image;
      // Once the graphics chip has it, the unpacked copy is only taking up memory.
      tex.onUpdate = () => { tex.onUpdate = null; image.close(); };
      tex.needsUpdate = true;
      if (o.now) unsent.push(tex);
      return true;
    })
    .catch((e) => (console.warn('A picture did not load:', url.slice(0, 80), e), false))
    .finally(() => coming--);
  return { tex, done };
}
