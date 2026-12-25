// The rooftop's light: one low sun from the left, a cool evening sky, and reflections taken from the
// same sky the player sees. Every rooftop surface gets its light from here, so nothing disagrees.
import * as THREE from 'three';

/** Toward the sun. Low, from the left, a little in front of the fighters so faces are not black. */
export const SUN = new THREE.Vector3(-0.8, 0.44, 0.42).normalize();
/** Where the bright part of the sky sits: low and to the left, off to the side of the fight. */
export const GLOW = new THREE.Vector3(-0.86, 0.02, -0.5).normalize();

export const SUN_COLOR = new THREE.Color('#ffa860');

/** The sky's color in any direction. Shared by the sky itself, far haze, and window reflections. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uGlow;
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  vec2 a = normalize(d.xz + 1e-5), g = normalize(uGlow.xz);
  float side = clamp(dot(a, g) * 0.5 + 0.5, 0.0, 1.0);
  vec3 zenith = vec3(0.045, 0.092, 0.225);
  vec3 mid = mix(vec3(0.110, 0.150, 0.300), vec3(0.520, 0.265, 0.215), side * side);
  vec3 low = mix(vec3(0.330, 0.200, 0.215), vec3(1.750, 0.700, 0.190), pow(side, 3.0));
  vec3 c = mix(low, mid, smoothstep(0.0, 0.14, h));
  c = mix(c, zenith, smoothstep(0.06, 0.42, h));
  float s = max(dot(normalize(d), uGlow), 0.0);
  c += vec3(1.5, 0.62, 0.2) * pow(s, 26.0) * 0.8 + vec3(3.0, 1.6, 0.7) * pow(s, 420.0);
  if (d.y < 0.0) c = mix(c, vec3(0.115, 0.100, 0.125), 1.0 - smoothstep(-0.25, 0.0, d.y));
  return c;
}
`;

export function skyUniforms(): { uGlow: { value: THREE.Vector3 } } {
  return { uGlow: { value: GLOW } };
}

let env: { gl: THREE.WebGLRenderer; tex: THREE.Texture } | null = null;

/** Reflections and soft fill from the sky, blurred for rough surfaces. Made once. */
export function skyEnvironment(gl: THREE.WebGLRenderer): THREE.Texture {
  if (env?.gl === gl) return env.tex;
  const s = new THREE.Scene();
  s.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(50, 32, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: skyUniforms(),
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // Below the horizon: the sunlit roof and city, which bounce warm light up under chins and sleeves.
        fragmentShader: `${SKY_GLSL} varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = skyColor(d); c = mix(c, vec3(0.30,0.215,0.17), 1.0 - smoothstep(-0.3,0.02,d.y)); gl_FragColor = vec4(c, 1.0); }`,
      }),
    ),
  );
  const pm = new THREE.PMREMGenerator(gl);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  env = { gl, tex };
  return tex;
}

export interface Rig {
  sun: THREE.DirectionalLight;
  /** Keep the shadow picture centered on the stage. */
  aim(x: number, y: number): void;
}

export function sunset(gl: THREE.WebGLRenderer, scene: THREE.Scene, shadowSize: number): Rig {
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = 1.0;
  gl.shadowMap.enabled = shadowSize > 0;
  gl.shadowMap.type = THREE.PCFShadowMap;
  scene.environment = skyEnvironment(gl);
  scene.environmentIntensity = 1.55;
  const sun = new THREE.DirectionalLight(SUN_COLOR, 6.4);
  sun.castShadow = shadowSize > 0;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.12;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  // Cool light from behind on the right: the open sky opposite the sun draws the far edge of each body.
  const rim = new THREE.DirectionalLight('#8fb4ff', 1.5);
  rim.position.set(120, 90, -150);
  scene.add(rim, rim.target);
  // Soft light from the camera side, so the shaded half of a fighter still shows its cloth.
  const fill = new THREE.DirectionalLight('#b9c4e6', 0.75);
  fill.position.set(60, 40, 200);
  scene.add(fill, fill.target);
  const cam = sun.shadow.camera;
  cam.near = 10;
  cam.far = 700;
  return {
    sun,
    aim(x, y) {
      sun.target.position.set(x, y, 0);
      sun.position.copy(SUN).multiplyScalar(320).add(sun.target.position);
      sun.target.updateMatrixWorld();
    },
  };
}
