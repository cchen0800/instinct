// A soft studio surrounding for reflections. Metal only looks like metal when it has something
// to reflect, so every 3D scene uses this as its environment light.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const cache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

export function studioEnv(gl: THREE.WebGLRenderer): THREE.Texture {
  let t = cache.get(gl);
  if (!t) {
    const pm = new THREE.PMREMGenerator(gl);
    t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    cache.set(gl, t);
  }
  return t;
}
