// How skin and eyes take light. human.ts and portraits.ts call this when their shaders are built.
// The pictures it reads are made by tools/rooftop/skin_detail.py.
import * as THREE from 'three';
import foldU from '../assets/rooftop/face-fold.webp?url';
import poresU from '../assets/rooftop/pores.webp?url';
import zoneU from '../assets/rooftop/face-zone.webp?url';

interface Shader { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }

/** Replace one piece of a shader. Three.js changes its wording between versions, and a piece that is not found would silently do nothing. */
export function swap(src: string, from: string, to: string): string {
  if (!src.includes(from)) console.warn('Skin shader: this piece is not in this version of Three.js:', from.slice(0, 90));
  return src.replace(from, () => to);
}

const kept = new Map<string, THREE.Texture>();
function picture(url: string, repeat = false): THREE.Texture {
  let t = kept.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.flipY = false;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    kept.set(url, t);
  }
  return t;
}

export const pores = () => picture(poresU, true);

/** What the light functions below need to know about the spot being drawn. */
const SPOT = /* glsl */ `
vec3 gSmooth;            // the direction the skin faces, without its fine bumps
float gThin = 0.0;       // 1 where light can pass through: ears, nostrils
float gOpen = 1.0;       // 1 in the open, 0 deep in a fold
float gFilm = 0.22;      // share of the sharp, oily shine
`;

/**
 * Light on skin. It enters, spreads and leaves nearby, so shade begins softly and its edge is red. The shine
 * has two layers: a broad dull one and a thin sharp one from the oil on top.
 */
export function skinLight(sh: Shader): void {
  let f = swap(sh.fragmentShader, '#include <common>', `#include <common>\n${SPOT}`);
  f = swap(f, '#include <lights_physical_pars_fragment>', skinChunk());
  // The edge of a shadow on skin is red too: red light travels furthest inside it.
  f = swap(f, '#include <lights_fragment_begin>', swap(THREE.ShaderChunk.lights_fragment_begin,
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]', 'if ( directLight.visible && receiveShadow ) directLight.color *= softEdge( getShadow( directionalShadowMap[ i ]')
    .replace(/(softEdge\( getShadow\( directionalShadowMap\[ i \][^;]*?\)) : 1\.0;/, '$1 );'));
  f = swap(f, '#include <lights_fragment_end>', `#include <lights_fragment_end>
    reflectedLight.indirectDiffuse *= pow(vec3(gOpen), vec3(0.45, 0.85, 1.0));
    reflectedLight.indirectSpecular *= gOpen * gOpen * 0.8;`);
  // A tiny wet spot in full sun can be brighter than the picture format can hold.
  sh.fragmentShader = swap(f, '#include <opaque_fragment>', 'outgoingLight = clamp(outgoingLight, 0.0, 40.0);\n#include <opaque_fragment>');
}
function skinChunk(): string {
  let c: string = THREE.ShaderChunk.lights_physical_pars_fragment;
  c = swap(c, 'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', `
    PhysicalMaterial film = material; film.roughness = max(material.roughness * 0.52, 0.15);
    vec3 specularBRDF = mix(BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material ), BRDF_GGX( directLight.direction, geometryViewDir, normalize(mix(geometryNormal, gSmooth, 0.35)), film ), gFilm) * 0.78 * gOpen;`);
  c = swap(c, 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );', `
    { // Fine bumps show most in blue light and hardly at all in red, which spreads furthest.
      vec3 L0 = directLight.direction; float na = dot(gSmooth, L0), nb = dot(geometryNormal, L0);
      vec3 nl = vec3(mix(nb, na, 0.80), mix(nb, na, 0.45), mix(nb, na, 0.30)), w = vec3(0.21, 0.10, 0.06);
      vec3 soft = clamp((nl + w) / (1.0 + w), 0.0, 1.0); soft *= mix(vec3(1.0), soft, w * 1.6);
      vec3 through = gThin * vec3(0.85, 0.16, 0.07) * (0.35 + 0.65 * pow(saturate(dot(geometryViewDir, -L0)), 2.0)) * saturate(-na + 0.35);
      reflectedLight.directDiffuse += (soft * mix(0.7, 1.0, gOpen) + through) * directLight.color * BRDF_Lambert(material.diffuseContribution) * (1.0 - F); }`);
  return `vec3 softEdge(float s) { return mix(vec3(s), pow(vec3(s), vec3(0.70, 1.08, 1.20)), 0.85); }\n${c}`;
}

/** Skin with a face: pores, zones, and folds that follow the expression. `mask` holds shine, hair length and lips. */
export function faceSkin(sh: Shader, mask: THREE.Texture): void {
  Object.assign(sh.uniforms, { uMask: { value: mask }, uPore: { value: pores() }, uFold: { value: picture(foldU) }, uZone: { value: picture(zoneU) } });
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', '#include <common>\nvarying vec4 vFold; varying float vFlush;'), '#include <begin_vertex>', `#include <begin_vertex>
    vFold = vec4(0.0); vFlush = 0.0;
    #if defined( USE_MORPHTARGETS ) && ! defined( USE_INSTANCING_MORPH )
    #if MORPHTARGETS_COUNT > 8
    { // The expressions, in the order the body stores them (see MORPHS in tools/rooftop/build_fighter.py).
      float angry = morphTargetInfluences[1], effort = morphTargetInfluences[2], pain = morphTargetInfluences[3], shut = morphTargetInfluences[4], fear = morphTargetInfluences[5], shout = morphTargetInfluences[6], grin = morphTargetInfluences[7], pant = morphTargetInfluences[8];
      vFold = clamp(vec4(fear + 0.55 * pain + 0.30 * pant + 0.20 * grin + 0.10, angry + 0.8 * effort + shout + 0.6 * pain, 0.18 + 0.25 * angry + 0.8 * effort + 0.8 * pain + 0.75 * shout + 0.9 * grin + 0.3 * fear, 0.12 + 0.25 * angry + 0.5 * effort + pain + 0.45 * shout + 0.9 * grin + 0.3 * shut), 0.0, 1.0);
      vFlush = clamp(0.35 * angry + 0.6 * effort + 0.5 * pain + 0.9 * shout, 0.0, 1.0);
      // The inside of the cheeks (the part of the picture above its top edge) used to come through the skin in a shout.
      if (uv.y > 1.0) transformed.x = sign(transformed.x) * (min(abs(transformed.x), 0.18) + max(abs(transformed.x) - 0.18, 0.0) * mix(1.0, 0.15, clamp(shout * 1.6 + effort + pain + fear, 0.0, 1.0))); }
    #endif
    #endif`);
  skinLight(sh);
  let f = sh.fragmentShader;
  f = swap(f, '#include <common>', `#include <common>
    uniform sampler2D uMask, uPore, uFold, uZone; varying vec4 vFold; varying float vFlush; vec3 gMask, gZone; vec2 gFoldUv, gPoreUv; float gFold;
    float foldAt(vec2 q) { return dot(texture2D(uFold, q) - 0.6, vFold) * 2.38; }`);
  f = swap(f, '#include <map_fragment>', `#include <map_fragment>
    gMask = texture2D(uMask, vMapUv).rgb; gZone = texture2D(uZone, vMapUv).rgb;
    gPoreUv = vMapUv * (vMapUv.x > 0.665 ? 76.0 : 19.0); // the neck and chest are small on the picture
    gFoldUv = clamp((vMapUv - vec2(0.20, 0.22)) / 0.46, 0.0, 1.0); gFold = clamp(foldAt(gFoldUv), -1.0, 1.0);
    gThin = gZone.g; gOpen = mix(0.35, 1.0, gZone.r) * (1.0 + 0.45 * min(gFold, 0.0));
    diffuseColor.rgb *= 1.0 + min(gFold, 0.0) * vec3(0.30, 0.48, 0.50);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 0.84, 0.82), vFlush * (1.0 - gMask.g) * 0.45);`);
  f = swap(f, '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    float porous = texture2D(uPore, gPoreUv).b;
    roughnessFactor = clamp(gMask.r + 0.45 * (0.80 - porous), 0.24, 0.9); roughnessFactor = mix(roughnessFactor, 0.12, gZone.b * 0.9);
    gFilm = mix(0.12 + 0.55 * clamp(0.56 - gMask.r, 0.0, 0.4), 0.55, max(gMask.b, gZone.b));
    diffuseColor.rgb *= 1.0 - 0.35 * clamp(0.80 - porous, 0.0, 0.6) * (1.0 - gMask.b);`);
  f = swap(f, '#include <normal_fragment_maps>', `gSmooth = normal;
    #include <normal_fragment_maps>
    { vec2 a = texture2D(uPore, gPoreUv).xy - 0.5, b = texture2D(uPore, vMapUv.yx * vec2(6.1, -6.1) + 0.37).yx - 0.5;
      // Pores are widest on the nose and cheeks. Lips and lids have none.
      float k = clamp(1.5 - 1.6 * gMask.r, 0.45, 1.1) * (1.0 - gMask.b) * (1.0 - gZone.b);
      const float e = 1.3 / 1024.0; vec2 g = vec2(foldAt(gFoldUv + vec2(e, 0.0)) - foldAt(gFoldUv - vec2(e, 0.0)), foldAt(gFoldUv + vec2(0.0, e)) - foldAt(gFoldUv - vec2(0.0, e)));
      normal = normalize(normal + tbn * vec3(a * 0.85 * k + vec2(b.x, -b.y) * 0.42 * k - g * 1.6, 0.0));
      gSmooth = normalize(gSmooth - tbn * vec3(g * 1.1, 0.0)); }`);
  sh.fragmentShader = f;
}

/**
 * Eyes: a clear wet dome over an iris that lies deeper, so the iris shifts as the head turns. Light that enters
 * on one side brightens the other side of the iris, as in a real eye.
 */
export function wetEye(sh: Shader, catchlight: number): void {
  sh.vertexShader = swap(swap(sh.vertexShader, '#include <common>', '#include <common>\nvarying vec3 vEye;'), '#include <begin_vertex>', '#include <begin_vertex>\nvEye = objectNormal;');
  let f = swap(sh.fragmentShader, '#include <common>', '#include <common>\nvarying vec3 vEye; vec3 gT, gB; vec2 gAt; float gR;');
  f = swap(f, '#include <map_fragment>', `
    { vec2 one = vec2(149.0, 363.0) / 512.0, two = vec2(361.0, 152.0) / 512.0, mid = distance(vMapUv, one) < distance(vMapUv, two) ? one : two;
      const float R = 58.0 / 512.0; gAt = (vMapUv - mid) / R; gR = length(gAt);
      vec3 N = normalize(vNormal), V = normalize(vViewPosition), q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
      vec3 a = cross(q1, N), b = cross(N, q0); gT = a * s0.x + b * s1.x; gB = a * s0.y + b * s1.y; gT /= max(length(gT), 1e-9); gB /= max(length(gB), 1e-9);
      float in1 = 1.0 - smoothstep(0.86, 1.04, gR); vec2 sink = vec2(dot(V, gT), dot(V, gB)) / max(dot(V, N), 0.4) * 0.30 * (1.0 - min(gR * gR, 1.0));
      diffuseColor.rgb *= texture2D(map, vMapUv - sink * R).rgb;
      #if NUM_DIR_LIGHTS > 0
      { vec3 L = directionalLights[0].direction; diffuseColor.rgb *= mix(1.0, clamp(1.15 - 1.1 * dot(gAt, vec2(dot(L, gT), dot(L, gB))), 0.45, 2.2), in1); }
      #endif
      // The lids shade the ball: darkest at the rim and under the upper lid. The white is never pure white.
      vec3 e = normalize(vEye); float rim = smoothstep(0.98, 0.55, e.z), lid = smoothstep(0.05, 0.42, e.y);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.36, 0.25, 0.22), max(rim * 0.8, lid * 0.8)); }`);
  f = swap(f, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    normal = normalize(normal + (gT * gAt.x + gB * gAt.y) * 0.30 * (1.0 - smoothstep(0.85, 1.2, gR)));`);
  f = swap(f, '#include <opaque_fragment>', `{ // The sky or the lamps as a small soft window in the wet dome.
      vec3 r = reflect(-normalize(vViewPosition), normal); vec3 e = normalize(vEye);
      outgoingLight += vec3(0.95, 0.97, 1.0) * ${catchlight.toFixed(2)} * smoothstep(0.972, 0.992, dot(r, normalize(vec3(-0.42, 0.50, 0.75)))) * (1.0 - smoothstep(0.10, 0.45, e.y)); }
    #include <opaque_fragment>`);
  sh.fragmentShader = f;
}
