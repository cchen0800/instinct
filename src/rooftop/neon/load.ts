// Loads the neon city's pictures and scanned props, and says when all of them have arrived.
import * as THREE from 'three';
import propsUrl from '../../assets/neon/props.glb?url';
import { model, picture } from '../files.ts';

/** Pictures count for themselves (picturesComing in files.ts). This one says the props have been put in place. */
export let neonLoaded = false;

const cache = new Map<string, THREE.Texture>();
export function tex(url: string, srgb = false): THREE.Texture {
  const k = url + srgb;
  const had = cache.get(k);
  if (had) return had;
  const t = picture(url, { srgb, repeat: true, now: true }).tex;
  cache.set(k, t);
  return t;
}

export function loadProps(then: (byName: Map<string, THREE.Object3D>) => void): void {
  void model(propsUrl)
    .then((g) => {
      const m = new Map<string, THREE.Object3D>();
      for (const o of g.scene.children) m.set(o.name, o);
      then(m);
    })
    .catch((e) => console.warn('Neon city: the props did not load', e))
    .finally(() => (neonLoaded = true));
}
