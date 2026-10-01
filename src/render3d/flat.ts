// The flat look: every 3D surface uses a few solid bands of its color instead of smooth, shiny
// shading, so the 3D scene reads like clean 2D art. All 3D scenes (matches and menus) share the
// materials and lights made here, so the look stays the same everywhere.
import * as THREE from 'three';

let bands: THREE.DataTexture | null = null;

/** Three steps of light: shadow, mid, and lit. The steps are close, so colors stay rich in shadow. */
function gradient(): THREE.DataTexture {
  if (bands) return bands;
  const v = [110, 190, 255];
  const data = new Uint8Array(v.length * 4);
  v.forEach((x, i) => data.set([x, x, x, 255], i * 4));
  bands = new THREE.DataTexture(data, v.length, 1, THREE.RGBAFormat);
  bands.minFilter = THREE.NearestFilter;
  bands.magFilter = THREE.NearestFilter;
  bands.needsUpdate = true;
  return bands;
}

/** A flat-banded material in one color. `glow` makes it shine on its own (eyes, cores, fire). */
export function flatMat(color: THREE.ColorRepresentation, glow = 0): THREE.MeshToonMaterial {
  const c = new THREE.Color(color);
  return new THREE.MeshToonMaterial({ color: c, gradientMap: gradient(), emissive: glow ? c : 0x000000, emissiveIntensity: glow });
}

/** A material with no light at all: one solid color (far scenery, skies). */
export function solidMat(color: THREE.ColorRepresentation): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color) });
}

/** Renderer settings for the flat look: true colors, no film-style color curve. */
export function flatRenderer(gl: THREE.WebGLRenderer): void {
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.NoToneMapping;
}

/** Soft fill plus one key light from the upper front left. Returns the key light. */
export function flatLights(scene: THREE.Scene): THREE.DirectionalLight {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a80a0, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(-60, 140, 160);
  scene.add(key);
  scene.add(key.target);
  return key;
}
