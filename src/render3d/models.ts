// Loads the 3D models once at startup. They are packed into the build as data, so the game still
// runs from one file. Until they finish loading, fighters show simple stand-in bodies.
//
// Models: Quaternius "Universal Base Characters" (Superhero male and female) and a medieval sword,
// all CC0 (public domain). Packed from assets/models by tools/pack-models.sh.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import maleUrl from '../assets/hero-male.glb?url';
import femaleUrl from '../assets/hero-female.glb?url';
import swordUrl from '../assets/sword.glb?url';

export type ModelId = 'male' | 'female' | 'sword';

const loaded = new Map<ModelId, THREE.Group>();
let started = false;

export function loadModels(): void {
  if (started) return;
  started = true;
  const loader = new GLTFLoader();
  const urls: [ModelId, string][] = [['male', maleUrl], ['female', femaleUrl], ['sword', swordUrl]];
  for (const [id, url] of urls) {
    loader.load(
      url,
      (g) => loaded.set(id, g.scene),
      undefined,
      (e) => console.warn('model failed to load', id, e),
    );
  }
}

/** For checking models from the browser console while tuning. */
(globalThis as unknown as { __models: typeof loaded }).__models = loaded;

export function model(id: ModelId): THREE.Group | null {
  return loaded.get(id) ?? null;
}
