// Loads the neon city's pictures and scanned props, and says when all of them have arrived.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import propsUrl from '../../assets/neon/props.glb?url';

const manager = new THREE.LoadingManager();
export let neonLoaded = false;
manager.onLoad = () => (neonLoaded = true);
manager.onError = (u) => console.warn('Neon city: a picture did not load', u.slice(0, 80));

const cache = new Map<string, THREE.Texture>();
export function tex(url: string, srgb = false): THREE.Texture {
  const k = url + srgb;
  const had = cache.get(k);
  if (had) return had;
  const t = new THREE.TextureLoader(manager).load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(k, t);
  return t;
}

export function loadProps(then: (byName: Map<string, THREE.Object3D>) => void): void {
  new GLTFLoader(manager).load(propsUrl, (g) => {
    const m = new Map<string, THREE.Object3D>();
    for (const o of g.scene.children) m.set(o.name, o);
    then(m);
  });
}
