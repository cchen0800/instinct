// Human fighters in their own clothes, posed every frame from the game's
// own 2D skeleton. Nothing here changes the fight.
//
// The game's skeleton is short: its legs are about a third of its height, a person's are half. So
// this body does not copy joint for joint. It keeps the game's feet, and the fists and feet that are
// hitting, exactly where the game has them, and works out hips, spine, shoulders, elbows and knees
// for a person of normal build. Depth is added here too: hips and shoulders turn into each strike.
//
// Body frame: x forward (the way the fighter faces), y up, z toward the camera. The model's right
// side is the near side. Lengths are game units unless a name ends in "0" (the model at rest).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Fighter } from '../sim/fighter.ts';
import { type Joints, type PoseN, type Pt, armLen, computeJoints, legLen } from '../sim/rig.ts';
import denimN from '../assets/neon/denim_fabric_04-normal.webp?url';
import denimC from '../assets/neon/denim_fabric_04-color.webp?url';
import denimR from '../assets/neon/denim_fabric_04-rough.webp?url';
import hideN from '../assets/neon/leather_white-normal.webp?url';
import hideR from '../assets/neon/leather_white-rough.webp?url';
import { rooftop } from './mode.ts';
import { Cloth, loadCloth } from './cloth.ts';
import { Motion, type Style } from './motion.ts';
import { cirrusMaterials, veilMaterials, veilEdges } from './portraits.ts';
import cirrusUrl from '../assets/rooftop/cirrus.glb?url';
import veilUrl from '../assets/rooftop/veil.glb?url';
import cirrusSkin from '../assets/rooftop/cirrus-skin.webp?url';
import cirrusSkinN from '../assets/rooftop/cirrus-skin-normal.webp?url';
import flareCoatN from '../assets/rooftop/flare-coat-normal.webp?url';
import flareCoatOrm from '../assets/rooftop/flare-coat-orm.webp?url';
import cirrusClothN from '../assets/rooftop/cirrus-cloth-normal.webp?url';
import cirrusClothOrm from '../assets/rooftop/cirrus-cloth-orm.webp?url';
import veilClothN from '../assets/rooftop/veil-cloth-normal.webp?url';
import veilClothOrm from '../assets/rooftop/veil-cloth-orm.webp?url';
import flareUrl from '../assets/rooftop/flare.glb?url';
import { addFire, flareMaterials, swapColors } from './flare.ts';
import { type Held, novaMaterials, novaSword, twentyMaterials, twentyRifle } from './outfits.ts';
import { glyphCane, glyphMaterials } from './letters.ts';
import { goneness } from './letter-fx.ts';
import glyphUrl from '../assets/rooftop/glyph.glb?url';
import twentyUrl from '../assets/rooftop/twenty.glb?url';
import twentyPlate from '../assets/rooftop/twenty-plate.webp?url';
import twentyMark from '../assets/rooftop/twenty-mark.webp?url';
import twentyBone from '../assets/rooftop/twenty-bone.webp?url';
import novaUrl from '../assets/rooftop/nova.glb?url';
import novaSkin from '../assets/rooftop/nova-skin.webp?url';
import novaJacket from '../assets/rooftop/nova-jacket.webp?url';
import novaSleeves from '../assets/rooftop/nova-sleeves.webp?url';
import novaPack from '../assets/rooftop/nova-pack.webp?url';
import novaTag from '../assets/rooftop/nova-tag.webp?url';
import novaLegs from '../assets/rooftop/nova-legs.webp?url';
import novaArmor from '../assets/rooftop/nova-armor.webp?url';
import novaBoots from '../assets/rooftop/nova-boots.webp?url';
import glbUrl from '../assets/rooftop/blaze.glb?url';
import browsUrl from '../assets/rooftop/brows.webp?url';
import eyeUrl from '../assets/rooftop/eye.webp?url';
import gloveAUrl from '../assets/rooftop/gloves-ember.webp?url';
import gloveBUrl from '../assets/rooftop/gloves-tide.webp?url';
import hairAUrl from '../assets/rooftop/hair-ember.webp?url';
import hairBUrl from '../assets/rooftop/hair-tide.webp?url';
import shoeAUrl from '../assets/rooftop/shoes-ember.webp?url';
import shoeBUrl from '../assets/rooftop/shoes-tide.webp?url';
import skinAUrl from '../assets/rooftop/skin-a.webp?url';
import skinBUrl from '../assets/rooftop/skin-b.webp?url';
import skinNUrl from '../assets/rooftop/skin-normal.webp?url';
import skinMUrl from '../assets/rooftop/skin-mask.webp?url';
import lashUrl from '../assets/rooftop/lashes.webp?url';
import teethUrl from '../assets/rooftop/teeth.webp?url';
import eyeBUrl from '../assets/rooftop/eye-b.webp?url';
import suitAUrl from '../assets/rooftop/suit-ember.webp?url';
import suitNUrl from '../assets/rooftop/suit-normal.webp?url';
import suitOrmUrl from '../assets/rooftop/suit-orm.webp?url';
import suitBUrl from '../assets/rooftop/suit-tide.webp?url';

const V = THREE.Vector3;
type V3 = THREE.Vector3;
const DEG = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/** Game units for one model unit (the model is in tenths of a meter). Sets how tall he stands. */
const SIZE = 0.845;

/** The face shapes stored in the model, in order. The first is fighter B's own face; the rest are expressions. */
const FACES = ['faceB', 'angry', 'effort', 'pain', 'blink'] as const;
const HAIR_LAYERS = 18;
/** Heights of the hair layers. The first ten are spread evenly, so they can be used alone. */
const LAYER_ORDER = [...Array.from({ length: 10 }, (_, i) => (i + 1) / 10), ...Array.from({ length: 8 }, (_, i) => (i + 0.5) / 10)];

// ---------------------------------------------------------------- loading

interface Kit { scene: THREE.Group; tex: Record<string, THREE.Texture> }
interface Model {
  url: string;
  materials: (t: Kit['tex'], o: 'A' | 'B') => Record<string, THREE.MeshStandardMaterial>;
  textures: [string, string, boolean][];
  kit?: Kit;
  waiting?: Promise<void>;
}
export function humanState(id: string) {
  const model = models.get(id);
  return model?.kit ? 'ready' : model?.waiting ? 'loading' : 'fallback';
}

const TEX: [string, string, boolean][] = [
  ['suitA', suitAUrl, true], ['suitB', suitBUrl, true], ['suitN', suitNUrl, false], ['suitOrm', suitOrmUrl, false],
  ['gloveA', gloveAUrl, true], ['gloveB', gloveBUrl, true], ['shoeA', shoeAUrl, true], ['shoeB', shoeBUrl, true],
  ['hairA', hairAUrl, true], ['hairB', hairBUrl, true], ['skinA', skinAUrl, true], ['skinB', skinBUrl, true], ['skinN', skinNUrl, false], ['skinM', skinMUrl, false],
  ['lashes', lashUrl, true], ['teeth', teethUrl, true], ['eyeA', eyeUrl, true], ['eyeB', eyeBUrl, true], ['brows', browsUrl, true],
];

const models = new Map<string, Model>([
  ['blaze', { url: glbUrl, textures: TEX, materials: (_, o) => materials(o) }],
  ['wraith', {
    url: flareUrl,
    materials: flareMaterials,
    textures: [['coatN', flareCoatN, false], ['coatOrm', flareCoatOrm, false], ['grain', hideN, false], ['grainR', hideR, false], ['weave', denimN, false], ['weaveC', denimC, true], ['weaveR', denimR, false]],
  }],
  ['cirrus', {
    url: cirrusUrl,
    materials: cirrusMaterials,
    textures: [['skin', cirrusSkin, true], ['skinN', cirrusSkinN, false], ['clothN', cirrusClothN, false], ['clothOrm', cirrusClothOrm, false], ['grain', hideN, false], ['grainR', hideR, false], ['weave', denimN, false], ['weaveC', denimC, true], ['weaveR', denimR, false]],
  }],
  ['granite', {
    url: veilUrl,
    materials: veilMaterials,
    textures: [['clothN', veilClothN, false], ['clothOrm', veilClothOrm, false], ['weave', denimN, false], ['weaveC', denimC, true], ['weaveR', denimR, false]],
  }],
  ['nova', {
    url: novaUrl,
    materials: novaMaterials,
    textures: [['skin', novaSkin, true], ['jacket', novaJacket, true], ['sleeves', novaSleeves, true], ['pack', novaPack, true], ['tag', novaTag, true], ['legs', novaLegs, true], ['armor', novaArmor, true], ['boots', novaBoots, true],
      ['eye', eyeUrl, true], ['brows', browsUrl, true], ['lashes', lashUrl, true], ['weave', denimN, false]],
  }],
  ['twenty', { url: twentyUrl, materials: twentyMaterials, textures: [['plate', twentyPlate, true], ['mark', twentyMark, true], ['bone', twentyBone, true]] }],
  ['glyph', { url: glyphUrl, materials: glyphMaterials, textures: [] }],
]);
/** Which way each body moves. See motion.ts. */
const STYLE: Record<string, Style> = { wraith: 'flare', cirrus: 'cirrus', granite: 'veil', nova: 'nova', twenty: 'twenty', glyph: 'glyph' };
/** Proportions other than the model's own: shoulders narrower, legs and trunk longer. */
const BUILD: Record<string, { shoulders: number; legs: number; trunk: number }> = { wraith: { shoulders: 0.78, legs: 1.16, trunk: 1.29 }, nova: { shoulders: 0.84, legs: 1.13, trunk: 1 }, twenty: { shoulders: 1.16, legs: 1.0, trunk: 1.02 } };
/** How large each body is drawn, so that it fills the area that can be hit. */
const LARGE: Record<string, number> = { granite: 1.17, twenty: 1.2 };
/** What a fighter holds in the near hand, if anything. The length comes from the game's rules. */
const HELD: Record<string, (length: number) => Held> = { nova: novaSword, twenty: twentyRifle, glyph: glyphCane };

export const modelIds = [...models.keys()];

export function loadHuman(id = 'blaze'): Promise<void> {
  const model = models.get(id);
  if (!model) return Promise.resolve();
  if (model.waiting) return model.waiting;
  const { textures } = model;
  const tl = new THREE.TextureLoader();
  // ?breakmodel tests the fallback: the model "fails" and the original body must appear.
  const broken = new URLSearchParams(location.search).has('breakmodel');
  const glb = broken ? Promise.reject(new Error('breakmodel')) : new GLTFLoader().loadAsync(model.url);
  // Without the cloth pattern the clothes simply follow the body, as they did before.
  const cloth = id === 'blaze' ? loadCloth().catch((e) => console.warn('Cloth pattern did not load', e)) : Promise.resolve();
  model.waiting = Promise.all([glb, ...textures.map(([, u]) => tl.loadAsync(u))])
    .then(async ([g, ...ts]) => {
      await cloth;
      const tex: Record<string, THREE.Texture> = {};
      textures.forEach(([k, , srgb], i) => {
        const t = ts[i] as THREE.Texture;
        if (/^(weave|grain|coat|cloth)/.test(k)) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.flipY = false;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        tex[k] = t;
      });
      const scene = (g as { scene: THREE.Group }).scene;
      // Short hair is the scalp drawn again and again, each copy a little further out and with fewer strands.
      scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (m.name !== 'scalp' || !m.isMesh) return;
        const ig = new THREE.InstancedBufferGeometry().copy(m.geometry as THREE.InstancedBufferGeometry);
        ig.instanceCount = HAIR_LAYERS;
        ig.setAttribute('aLayer', new THREE.InstancedBufferAttribute(Float32Array.from(LAYER_ORDER), 1));
        m.geometry = ig;
      });
      model.kit = { scene, tex };
    })
    .catch((e) => {
      models.delete(id);
      console.warn('Rooftop fighter did not load. The original body is used instead.', e);
    });
  return model.waiting;
}

/** How a passer-by stands or sits: turns in degrees for each bone, [x, y, z]. */
export type Stance = Partial<Record<string, [number, number, number]>>;
/**
 * A person in the background: the same body, frozen in a stance, in other clothes. The shape is worked
 * out once, so a bystander costs no more than a barrel. Feet at y = 0, facing +z, in game units.
 */
export function bystander(stance: Stance, o: 'A' | 'B', cloth: number, skin: number, hairColor: number, face = 0): THREE.Group {
  const out = new THREE.Group();
  const kit = models.get('blaze')?.kit;
  if (!kit) return out;
  const model = cloneSkinned(kit.scene) as THREE.Group;
  model.traverse((b) => {
    const r = stance[b.name];
    if (r) b.rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
  });
  model.updateMatrixWorld(true);
  const mats = materials(o, true);
  mats.suit.color.setHex(cloth);
  mats.skin.color.setHex(skin);
  mats.hairA.color.setHex(hairColor);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  model.traverse((x) => {
    const m = x as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || /^(scalp|teeth|lashes|suit|skin)$/.test(m.name) || m.name === (o === 'A' ? 'hairB' : 'hairA')) return;
    m.skeleton.update();
    const g = m.geometry.clone();
    const pa = g.attributes.position;
    const na = g.attributes.normal;
    // Mix in some of the second face, so no two people look the same.
    const mp = g.morphAttributes.position?.[FACES.indexOf('faceB')];
    for (let i = 0; i < pa.count; i++) {
      p.fromBufferAttribute(pa, i);
      if (mp) p.add(n.fromBufferAttribute(mp, i).multiplyScalar(face));
      n.fromBufferAttribute(na, i).multiplyScalar(0.01).add(p);
      m.applyBoneTransform(i, p);
      m.applyBoneTransform(i, n);
      n.sub(p).normalize();
      pa.setXYZ(i, p.x, p.y, p.z);
      na.setXYZ(i, n.x, n.y, n.z);
    }
    g.morphAttributes = {};
    g.deleteAttribute('skinIndex');
    g.deleteAttribute('skinWeight');
    // Bare hands: the fighting gloves are tinted like skin.
    if (m.name === 'gloves') mats.gloves.color.setHex(0x3a3634);
    const s = new THREE.Mesh(g, mats[m.name.replace('far_', '')] ?? mats.skin);
    s.receiveShadow = true;
    s.castShadow = m.name !== 'brows';
    out.add(s);
  });
  out.scale.setScalar(SIZE);
  return out;
}

/** The resting body's shapes, for the city's hologram. Empty if the body did not load. */
export function bodyParts(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  models.get('blaze')?.kit?.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && /^(skin|suit|hairA|gloves)$/.test(o.name)) out.push((o as THREE.Mesh).geometry); });
  return out;
}

/** Which outfit a palette wears. Even palettes: red jacket, dark jeans. Odd: white jacket, blue sleeves. */
export const outfitOf = (f: Fighter): 'A' | 'B' => (Math.max(0, f.char.palettes.indexOf(f.palette)) % 2 ? 'B' : 'A');

const fabrics = new Map<string, THREE.Texture>();
/** A small repeating picture of cloth, loaded the first time it is needed. */
function fabric(url: string): THREE.Texture {
  let t = fabrics.get(url);
  if (!t) {
    t = new THREE.TextureLoader().load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    fabrics.set(url, t);
  }
  return t;
}

function materials(o: 'A' | 'B', plain = false): Record<string, THREE.MeshStandardMaterial> {
  const t = models.get('blaze')!.kit!.tex;
  const M = (p: THREE.MeshStandardMaterialParameters, kind: 'plain' | 'cloth' | 'skin' | 'eye' = 'plain') => {
    const m = new THREE.MeshStandardMaterial({ envMapIntensity: 1, ...p });
    // A thin edge of evening sky around the body, so he stands out against a dark tower.
    m.onBeforeCompile = (sh) => {
      const city = rooftop.city !== 'la';
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${city ? '4.5' : '3.2'});
        outgoingLight += edge * ${rooftop.city === 'fantasy' ? 'mix(vec3(0.16, 0.15, 0.11), vec3(0.07, 0.10, 0.14), smoothstep(-0.35, 0.35, normal.x))' : city ? 'mix(vec3(0.04, 0.22, 0.29), vec3(0.32, 0.08, 0.15), smoothstep(-0.35, 0.35, normal.x))' : 'mix(vec3(0.95, 0.46, 0.20), vec3(0.30, 0.44, 0.80), smoothstep(-0.5, 0.35, normal.x))'} * (0.55 + 0.45 * max(normal.y, 0.0));
        ${rooftop.city === 'fantasy' ? '// Fill light for the fighters alone, so a face in the shade can still be read.\n        outgoingLight += diffuseColor.rgb * vec3(0.27, 0.25, 0.23) * (0.55 + 0.45 * clamp(dot(normal, normalize(vec3(-0.35, 0.35, 0.87))), 0.0, 1.0));' : ''}
        #include <opaque_fragment>`);
      if (kind === 'eye') {
        // The lids shade the ball: darkest at the rim and under the upper lid. The white is never pure white.
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = objectNormal;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEye;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            { vec3 e = normalize(vEye); float rim = smoothstep(0.98, 0.55, e.z); float lid = smoothstep(0.05, 0.42, e.y);
              diffuseColor.rgb *= mix(vec3(1.0), vec3(0.40, 0.27, 0.24), max(rim * 0.8, lid * 0.75)); }`);
      }
      if (!city || kind === 'plain' || kind === 'eye') return;
      Object.assign(sh.uniforms, { uWeaveN: { value: fabric(denimN) }, uWeaveC: { value: fabric(denimC) }, uHideN: { value: fabric(hideN) } });
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uWeaveN, uWeaveC, uHideN; float gCav = 1.0;
        float hs(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }`);
      if (kind === 'cloth') sh.fragmentShader = sh.fragmentShader
        // Jeans take the weave of scanned denim, the jacket the grain of scanned leather. Folds hold dirt and shadow.
        .replace('#include <map_fragment>', `#include <map_fragment>
          float jean = step(0.556, vMapUv.y) * step(vMapUv.x, 0.603);
          ${plain ? 'if (jean < 0.5) diffuseColor.rgb = diffuse * 0.42; // a plain jacket, without the fighters\' emblem' : ''}
          { float weave = dot(texture2D(uWeaveC, vMapUv * 13.0).rgb, vec3(0.333)) / 0.12; float fine = ns(vMapUv * 60.0) * 0.6 + ns(vMapUv * 170.0) * 0.4;
            gCav = texture2D(aoMap, vAoMapUv).r; diffuseColor.rgb *= mix(1.0, clamp(weave, 0.45, 1.7), jean * 0.75) * (0.78 + 0.44 * fine) * mix(0.36, 1.04, smoothstep(0.25, 1.0, gCav)) * mix(1.0, 0.82, jean); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 d = mix(texture2D(uHideN, vNormalMapUv * 17.0).xyz, texture2D(uWeaveN, vNormalMapUv * 13.0).xyz, jean) * 2.0 - 1.0; normal = normalize(normal + tbn * vec3(d.xy * mix(0.75, 1.1, jean), 0.0)); }`)
        // Rain has soaked in: shoulders and the tops of folds shine.
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * mix(1.18, 1.05, jean) - 0.15 * smoothstep(0.45, 0.75, ns(vMapUv * 26.0)) * (1.0 - jean), 0.36, 1.0);');
      if (kind === 'skin') {
        sh.uniforms.uMask = { value: t.skinM };
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uMask; vec3 gMask; vec3 gSmooth;')
          .replace('#include <normal_fragment_maps>', 'gSmooth = normal;\n#include <normal_fragment_maps>')
          .replace('#include <map_fragment>', '#include <map_fragment>\ngMask = texture2D(uMask, vMapUv).rgb;')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(gMask.r, 0.2, 0.9);')
          // Light enters skin and comes out nearby: shade begins softly, and its edge is red.
          .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', `
            { vec3 L0 = directLight.direction; float na = dot(gSmooth, L0), nb = dot(geometryNormal, L0); vec3 nl = vec3(mix(nb, na, 0.92), mix(nb, na, 0.62), mix(nb, na, 0.45)); vec3 w = vec3(0.48, 0.19, 0.11); vec3 soft = clamp((nl + w) / (1.0 + w), 0.0, 1.0); soft = soft * soft * (1.0 + 0.5 * w) ;
              reflectedLight.directDiffuse += mix(clamp(nl, 0.0, 1.0), soft, 0.9) * directLight.color * BRDF_Lambert(material.diffuseColor); }`))
          // Thin parts (ears, nostrils) glow a little when lit from behind.
          .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(0.050, 0.014, 0.008);\n#include <opaque_fragment>');
      }
    };
    m.customProgramCacheKey = () => kind + plain;
    return m;
  };
  // Strands: each cell of the scalp holds one hair. Further out, fewer and thinner ones are left.
  const scalp = new THREE.MeshStandardMaterial({ map: t['skin' + o], roughness: 0.72, alphaToCoverage: true, side: THREE.DoubleSide });
  scalp.onBeforeCompile = (sh) => {
    sh.uniforms.uMask = { value: t.skinM };
    sh.uniforms.uLen = { value: o === 'A' ? 0.26 : 0.46 };
    sh.uniforms.uRoot = { value: new THREE.Color(o === 'A' ? 0x0a0706 : 0x6e4f2a) };
    sh.uniforms.uTip = { value: new THREE.Color(o === 'A' ? 0x4a3426 : 0xe8c78c) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLayer; uniform sampler2D uMask; uniform float uLen; varying float vLay, vLen;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLay = aLayer; vLen = texture2D(uMask, uv).g; float hl = uLen * vLen;
        // Hair lies back over the skull and sweeps to the front on top.
        vec3 lie = normalize(vec3(objectNormal.x * 0.2 + 0.15, -0.35 + 0.35 * objectNormal.y, 0.75 * objectNormal.y - 0.25)); lie -= objectNormal * dot(lie, objectNormal);
        transformed += (objectNormal * aLayer + lie * aLayer * aLayer * 0.75) * hl;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec3 uRoot, uTip; varying float vLay, vLen; float hh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <map_fragment>', `
        { vec2 q = vMapUv * vec2(330.0, 470.0); vec2 id = floor(q); float r = hh(id), r2 = hh(id + 31.7); vec2 c = vec2(hh(id + 5.1), hh(id + 9.4)) * 0.5 + 0.25; float w = max(fwidth(q.x), fwidth(q.y));
          float lock = hh(floor(q / 13.0 + 0.8 * vec2(sin(q.y * 0.11), sin(q.x * 0.09)))); float tuft = 0.5 + 0.5 * mix(hh(floor(q / 6.0)), lock, 0.6); float tall = (0.55 + 0.45 * r) * tuft * smoothstep(0.02, 0.25, vLen - 0.15 * r2); float rad = 0.46 * (1.0 - 0.65 * vLay / max(tall, 0.01));
          float hard = step(vLay, tall) * (1.0 - smoothstep(rad - w * 0.5, rad + w * 0.5, length(fract(q) - c)));
          float far = 1.0 - smoothstep(0.55 * tuft, 0.95 * tuft, vLay); far *= smoothstep(0.12, 0.5, vLen) * 0.8 + 0.2; float a = mix(hard, far, smoothstep(0.55, 1.4, w)); if (a < 0.04) discard;
          float clump = hh(floor(q / 9.0)); diffuseColor = vec4(mix(uRoot, uTip, vLay * vLay * (0.55 + 0.6 * r2)) * (0.45 + 0.6 * clump + 0.55 * lock) * mix(0.35, 1.15, vLay), a); }`)
      .replace('#include <opaque_fragment>', `${rooftop.city === 'fantasy' ? `outgoingLight += diffuseColor.rgb * vec3(${o === 'A' ? '0.30, 0.28, 0.26' : '0.62, 0.56, 0.48'});` : ''}\n#include <opaque_fragment>`);
  };
  scalp.customProgramCacheKey = () => 'scalp' + o;
  const hair = M({ map: t['hair' + o], roughness: 0.5, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide });
  const suit = M({ map: t['suit' + o], normalMap: t.suitN, roughnessMap: t.suitOrm, aoMap: t.suitOrm, roughness: 1, side: THREE.DoubleSide }, 'cloth');
  suit.normalScale.setScalar(rooftop.city !== 'la' ? 1.9 : 1.5);
  suit.aoMapIntensity = rooftop.city !== 'la' ? 1.5 : 1;
  return {
    suit,
    gloves: M({ map: t['glove' + o], roughness: 0.42, side: THREE.DoubleSide }),
    shoes: M({ map: t['shoe' + o], roughness: 0.6 }),
    skin: M({ map: t['skin' + o], normalMap: t.skinN, normalScale: new THREE.Vector2(0.65, 0.65), roughness: 0.52 }, 'skin'),
    // Wet eyes: almost a mirror, a little dark, so the signs show in them as small bright points.
    eyes: Object.assign(M({ map: t['eye' + o], color: rooftop.city === 'fantasy' ? 0xf4ebe4 : 0xb8b0ac, roughness: rooftop.city === 'fantasy' ? 0.12 : 0.04, envMapIntensity: rooftop.city === 'fantasy' ? 0.8 : 1.6 }, 'eye'), {}),
    lashes: M({ map: t.lashes, roughness: 0.7, alphaTest: 0.25, alphaToCoverage: true, side: THREE.DoubleSide }),
    teeth: M({ map: t.teeth, color: 0xd8c8b0, roughness: 0.55, envMapIntensity: 0.45 }),
    scalp,
    brows: M({ map: t.brows, roughness: 0.8, transparent: true, depthWrite: false }),
    hairA: hair,
    hairB: hair,
  };
}

// ---------------------------------------------------------------- pose solving

const SIDES = ['R', 'L'] as const;
type Side = (typeof SIDES)[number];
/** Near = the model's right. */
const SGN: Record<Side, number> = { R: 1, L: -1 };

const basis = (dir: V3, n: V3, out = new THREE.Matrix4()): THREE.Matrix4 => {
  const x = dir.clone().normalize();
  const z = new V().copy(n).addScaledVector(x, -n.dot(x)).normalize();
  const y = new V().crossVectors(z, x);
  return out.makeBasis(x, y, z);
};
const mA = new THREE.Matrix4();
const mB = new THREE.Matrix4();
/** The turn that takes a resting bone (direction d0, bend axis n0) to direction d1, bend axis n1. */
function turn(d0: V3, n0: V3, d1: V3, n1: V3): THREE.Quaternion {
  basis(d0, n0, mA);
  basis(d1, n1, mB);
  return new THREE.Quaternion().setFromRotationMatrix(mB.multiply(mA.transpose()));
}
const qAxis = (x: number, y: number, z: number, deg: number) => new THREE.Quaternion().setFromAxisAngle(new V(x, y, z), deg * DEG);
/** Rest pose faces +z; the body frame faces +x. */
const FACE = qAxis(0, 1, 0, 90);

/** Two-bone reach. Gives the middle joint, and the bend axis for turning the bones. */
function reachIK(a: V3, target: V3, l1: number, l2: number, pole: V3): { mid: V3; end: V3; n: V3 } {
  const ax = new V().subVectors(target, a);
  let d = ax.length();
  if (d < 1e-4) ax.set(0, -1, 0);
  ax.normalize();
  d = clamp(d, Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.02);
  const e = new V().copy(pole).addScaledVector(ax, -pole.dot(ax));
  if (e.lengthSq() < 1e-5) e.set(0, 0, 1).addScaledVector(ax, -ax.z);
  e.normalize();
  const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const mid = new V().copy(a).addScaledVector(ax, l1 * c).addScaledVector(e, l1 * Math.sqrt(1 - c * c));
  const end = new V().copy(a).addScaledVector(ax, d);
  return { mid, end, n: new V().crossVectors(e, ax).normalize() };
}

interface Rest {
  pos: Record<string, V3>;
  /** From the wrist to the middle of the fist. */
  fist: number;
}


function readRest(model: THREE.Object3D): Rest {
  model.updateMatrixWorld(true);
  const pos: Record<string, V3> = {};
  model.traverse((o) => {
    if ((o as THREE.Bone).isBone) pos[o.name] = new V().setFromMatrixPosition(o.matrixWorld);
  });
  return { pos, fist: 0.85 };
}

const flat: PoseN = {} as PoseN;
const J = {} as Joints;

export class HumanBody {
  readonly root = new THREE.Group();
  /** Tilts and flips the whole body around the game's own pivot. */
  private spin = new THREE.Group();
  private model: THREE.Group;
  private rest: Rest;
  private bone: Record<string, THREE.Bone> = {};
  private mats: Record<string, THREE.MeshStandardMaterial>;
  f: Fighter;
  readonly outfit: 'A' | 'B';
  private lastFacing: number;
  /** Quick turn after a change of direction: 1 = just turned, 0 = done. */
  private turning = 0;
  /** Extra knee bend after a landing, as a small spring, and forward or backward sway. */
  private dip = 0;
  private dipV = 0;
  private sway = 0;
  private swayV = 0;
  private lastVx = 0;
  private wasAir = false;
  private fallV = 0;
  private lastFrame = -1;
  private motion: Motion;
  /** Where each ankle was last step, to lift a foot that has to move along the floor. */
  private lastFoot: Record<Side, number> = { R: 0, L: 0 };
  private lift: Record<Side, number> = { R: 0, L: 0 };
  /** 0 in the air to 1 on the feet, and 0 to 1 lying down. They ease over a few steps, so nothing snaps. */
  private onFeet = -1;
  private lying = 0;
  /** The width of the drawing last step, and which half of a turn the body is in. See the spin in update(). */
  private lastWide = 1;
  private half = 1;
  /** Which way each elbow pointed last step. It damps sudden flips from one side to the other. */
  private elbow: Partial<Record<Side, V3>> = {};
  /** World places of the fists and feet after the last update, for effects and checks. */
  /** How large the body is drawn. Veil's is larger, so that it fills the area that can be hit. */
  private readonly size: number;
  readonly tips = { handN: new V(), handF: new V(), footN: new V(), footF: new V(), head: new V() };

  constructor(f: Fighter) {
    const model = models.get(f.char.id);
    const kit = model?.kit;
    if (!model || !kit) throw new Error('model not loaded');
    this.f = f;
    this.size = SIZE * (LARGE[f.char.id] ?? 1);
    this.outfit = outfitOf(f);
    this.lastFacing = f.facing;
    const style: Style = STYLE[f.char.id] ?? 'blaze';
    this.motion = new Motion(f, style);
    this.model = cloneSkinned(kit.scene) as THREE.Group;
    // Change only the drawing's proportions, before solving where the feet and fists land.
    const build = BUILD[f.char.id];
    if (build) {
      const ankle = this.model.getObjectByName('footR')!;
      const floor = ankle.getWorldPosition(new V()).y;
      this.model.traverse(o => {
        if (!(o as THREE.Bone).isBone) return;
        if (/^arm[RL]$/.test(o.name)) o.position.x *= build.shoulders;
        if (/^(shin|foot)[RL]$/.test(o.name)) o.position.y *= build.legs;
        if (/^(spine1|spine2|chest)$/.test(o.name)) o.position.y *= build.trunk;
      });
      const pelvis = this.model.getObjectByName('pelvis')!;
      pelvis.position.y += floor - ankle.getWorldPosition(new V()).y;
    }
    this.rest = readRest(this.model);
    this.mats = model.materials(kit.tex, this.outfit);
    // Blaze has two sets of clothes. The other bodies swap red and blue light for the second player.
    if (f.char.id !== 'blaze' && this.outfit === 'B') swapColors(this.mats);
    // Cirrus is mostly white, so the second one also wears a slate-blue shirt (written before the swap).
    if (f.char.id === 'cirrus' && this.outfit === 'B') this.mats.linen?.color.setHex(0xc48a72);
    const other = this.outfit === 'A' ? 'hairB' : 'hairA';
    this.model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bone[o.name] = o as THREE.Bone;
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.material = this.mats[m.name] ?? this.mats.skin;
      m.castShadow = m.name !== 'brows' && m.name !== 'eyes';
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.visible = !m.name.startsWith('hidden') && m.name !== other && !m.name.startsWith('far_') && !(this.outfit === 'A' && m.name === 'hairA');
      if (/^(scalp|lashes|teeth|flameShell|cloudMist|mist)/.test(m.name)) m.castShadow = false;
      if (/^(flameShell|cloudMist|mist)/.test(m.name)) {
        m.receiveShadow = false;
        m.renderOrder = 4;
      }
      if (m.name === 'scalp') this.scalp = m;
      if (m.morphTargetInfluences && (m.visible || m.name.startsWith('hidden'))) this.faces.push(m);
    });
    if (this.mats.mask) veilEdges(this.model);
    if (this.mats.flame) addFire(this.bone, this.mats.flame, this.outfit === 'B');
    const held = HELD[f.char.id]?.(f.char.rig.weapon);
    if (held) {
      this.held = held;
      held.root.scale.setScalar(1 / this.size);
      this.model.add(held.root);
      if (held.off) {
        held.off.scale.setScalar(1 / this.size);
        this.model.add(held.off);
      }
    }
    this.model.scale.setScalar(this.size);
    this.spin.add(this.model);
    this.root.add(this.spin);
    const suit = this.model.getObjectByName('suit') as THREE.SkinnedMesh | undefined;
    // ?nocloth: clothes that only follow the body, to compare speed.
    if (f.char.id === 'blaze' && suit?.isSkinnedMesh && Cloth.ready() && !/[?&]nocloth/.test(location.search)) {
      this.cloth = new Cloth(suit, SIZE);
      suit.visible = false;
      this.root.add(this.cloth.mesh);
    }
  }
  /** Give back the graphics memory that belongs to this body alone: the bone pictures and the moving cloth. */
  dispose(): void {
    this.model.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.dispose());
    this.cloth?.mesh.geometry.dispose();
  }

  /** Fewer rounds of cloth work on a busy Mac. */
  set clothRounds(n: number) {
    if (this.cloth) this.cloth.rounds = n;
  }

  private cloth: Cloth | null = null;
  private held: Held | null = null;
  private heldAt = { x: 0, y: 0, a: 0, vx: 0, vy: 0 };
  /** Loose cloth trails behind the body, as one spring for the whole outfit. */
  private drag = new V();
  private dragV = new V();
  /** The held thing stands in the fist, turned the way the game's own pose turns it. */
  private aimHeld(j: Joints, stepped: boolean): void {
    if (!this.held || !stepped) return;
    const s = this.f.state;
    const at = this.heldAt;
    const free = this.held.rest !== undefined && /^(idle|walk|run|dash|runBrake|runTurn|air|land|landLag|jumpSquat|crouch|shield|shieldDrop|shieldStun)$/.test(s);
    const want = free ? this.held.rest! + (s === 'run' || s === 'dash' ? 0.35 : 0) : Math.atan2(j.wpnTip.y - j.wpn.y, j.wpnTip.x - j.wpn.x);
    const turn = Math.atan2(Math.sin(want - at.a), Math.cos(want - at.a));
    const quick = s === 'attack' ? 1 : s === 'idle' || s === 'walk' ? 0.24 : 0.5;
    at.a += turn * (this.motion.advance < 0 ? 1 : quick);
  }
  private hold(stepped: boolean): void {
    const h = this.held;
    if (!h) return;
    const f = this.f;
    const at = this.heldAt;
    const p = this.tips.handN;
    if (stepped) {
      const dx = p.x - at.x, dy = p.y - at.y;
      h.step?.(clamp(dx, -3, 3) + f.vx * f.facing, clamp(dy, -3, 3) + (f.grounded ? 0 : f.vy), at.a);
      at.x = p.x;
      at.y = p.y;
    }
    h.root.position.copy(p).divideScalar(this.size);
    h.root.rotation.set(0, 0, at.a);
    if (h.draw) {
      const mv = f.move, out = f.state === 'attack' && !!mv && mv.hit.some((x) => x.bone === 'wpn') && f.mf >= Math.min(...mv.hit.filter((x) => x.bone === 'wpn').map((x) => x.f[0])) - 2 && f.mf <= mv.len * 0.72;
      h.draw(out);
      h.off!.position.copy(this.tips.handF).divideScalar(this.size);
      h.off!.rotation.set(0, 0, -2.5);
    }
    if (h.flash) {
      const mv = f.move, shot = f.state === 'attack' && !!mv && (mv.hit.some((x) => x.bone === 'wpn' && x.fx === 'fire' && f.mf >= x.f[0] && f.mf <= x.f[0] + 1) || (f.moveId === 'nspecial' && f.mf >= 11 && f.mf <= 20 && (f.mf - 11) % 4 < 2) || (f.moveId === 'sspecial' && f.mf >= 20 && f.mf <= 21));
      h.flash.visible = shot;
      h.flash.rotation.x = f.mf * 1.7;
    }
  }
  private scalp: THREE.SkinnedMesh | null = null;
  private faces: THREE.SkinnedMesh[] = [];
  /** Every strand of hair in close-ups, about a third of them at fighting distance. */
  detail(close: boolean): void {
    if (this.scalp) (this.scalp.geometry as THREE.InstancedBufferGeometry).instanceCount = close ? HAIR_LAYERS : 7;
  }
  private mood: Record<string, number> = {};
  private moodAt = -1;
  private blinkAt = 60;
  private glance = 0;
  private glee = 0;

  /**
   * The face follows the fight: a set jaw in guard, bared teeth on a strike and a shout on a big one, a
   * wince when hit, fear on a long fall, open-mouthed breathing when worn out, a grin after a KO.
   * The eyes blink, stay on the other fighter, and flick away now and then.
   */
  private express(t: number, foe: Fighter | null, foeOut: boolean): void {
    if (t === this.moodAt) return;
    this.moodAt = t;
    const f = this.f;
    const mo = this.motion;
    const st = f.state;
    const w = { angry: 0.45, effort: 0, pain: 0, fear: 0, shout: 0, grin: 0, pant: 0, blink: 0 };
    let quick = 0.3;
    const worn = clamp(mo.tired * 0.9 + f.percent / 220, 0, 1);
    this.glee = foeOut ? 90 : Math.max(0, this.glee - 1);
    if (st === 'hitstun' || st === 'tumble' || st === 'grabbed' || (f.hitlag > 0 && !!f.pending)) {
      Object.assign(w, { angry: 0, pain: 1 });
      quick = 0.6;
    } else if (st === 'knockdown' || st === 'downWait' || st === 'dizzy' || st === 'shieldBreak') Object.assign(w, { angry: 0, pain: 0.55, pant: 0.4 });
    else if (st === 'attack' && f.move) {
      w.angry = 0.9;
      let power = 0;
      for (const h of f.move.hit) if (f.mf >= h.f[0] - 4 && f.mf <= h.f[1] + 7) power = Math.max(power, h.dmg);
      if (f.charging) Object.assign(w, { angry: 0.7, effort: 0.55 });
      else if (power >= 9) Object.assign(w, { angry: 0.3, shout: 1 });
      else if (power > 0) Object.assign(w, { angry: 0.4, effort: 0.85 });
      quick = 0.5;
    } else if (mo.drop > 0.05) Object.assign(w, { angry: 0.3 * (1 - mo.drop), fear: mo.drop });
    else if (st === 'ledgeHang' || st === 'ledgeClimb' || st === 'getup') Object.assign(w, { angry: 0.3, effort: 0.6 });
    else if (/^(shield|shieldStun|spotDodge|roll|airDodge|tech|techRoll)$/.test(st)) w.angry = 1;
    else if (st === 'taunt' || st === 'victory' || this.glee > 0) Object.assign(w, { angry: 0.15, grin: 1 });
    else {
      // Worn out: the mouth opens with each breath.
      w.pant = worn * (0.35 + 0.5 * mo.breath);
      w.angry = mix(0.5, 0.15, worn) + 0.15 * mo.drift(260, 11);
      if (st === 'run' || st === 'dash') w.pant = Math.max(w.pant, 0.4);
    }
    // Blinks come at uneven times, now and then two in a row. Nobody blinks in the middle of a blow or a scare.
    if (t > this.blinkAt + 7 || t < this.blinkAt - 400) {
      const r = Math.abs(Math.sin(t * 12.9898 + f.id * 78.2)) * 7 % 1;
      this.blinkAt = t + (r < 0.18 ? 9 : 70 + r * 190);
      this.glance = r > 0.6 ? (r - 0.8) * 4 : 0;
    }
    if (t >= this.blinkAt && t <= this.blinkAt + 5 && w.pain + w.fear + w.shout < 0.3) w.blink = 1;
    // Eyes: toward the other fighter; down at the ground on a long fall.
    let up = 0, side = 0.45;
    if (foe) up = clamp(Math.atan2(foe.y - f.y, Math.abs(foe.x - f.x) + 5) / 0.6, -1, 1) * 0.35;
    if (mo.drop > 0.3) {
      up = -0.35;
      side = 0.5 * mo.drift(70, 12);
    } else if (mo.calm > 0.5) side -= Math.abs(this.glance) * 0.9;
    // NOVA keeps a still face: only a hit or a big swing shows on it.
    if (mo.style === 'nova') Object.assign(w, { angry: st === 'attack' ? w.angry * 0.35 : 0, shout: 0, effort: w.effort * 0.5, grin: 0, pant: 0 });
    const all: Record<string, number> = { ...w, lookUp: up, lookSide: side, faceB: this.outfit === 'B' ? 1 : 0 };
    for (const n in all) {
      const k = n === 'faceB' ? 1 : n === 'blink' ? 0.6 : n.startsWith('look') ? 0.45 : quick;
      this.mood[n] = (this.mood[n] ?? all[n]) + (all[n] - (this.mood[n] ?? all[n])) * k;
      this.shape(n, this.mood[n]);
    }
  }

  /** Set one shape of the face or hands, 0 to 1. */
  private shape(n: string, k: number): void {
    for (const m of this.faces) {
      const at = m.morphTargetDictionary?.[n];
      if (at !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[at] = k;
    }
  }

  /** The body's own give when it is struck: the head whips and the trunk bends away from the blow, then swings back. */
  private blow = 0;
  private blowV = 0;
  private whip = 0;
  private whipV = 0;
  private struck = false;
  /** 0 to 1 over a few steps: the hands reach for the ledge and close on it. */
  private hang = 0;
  private recoil(foe: Fighter | null): void {
    const f = this.f;
    const hit = f.hitlag > 0 && !!f.pending;
    this.hang = /^ledge(Hang|Climb)$/.test(f.state) ? Math.min(1, this.hang + 0.25) : 0;
    if (hit && !this.struck && f.pending) {
      const from = foe ? Math.sign(f.x - foe.x) * f.facing || -1 : -1;
      const power = clamp(f.pending.kb / 110, 0.25, 1);
      const up = Math.sin((f.pending.ang * Math.PI) / 180);
      this.blowV += from * 2.6 * power;
      // An uppercut throws the head back, a straight blow snaps it the way it travels.
      this.whipV += (from * 4.2 - Math.max(0, up) * 2.6) * power;
    }
    this.struck = hit;
    this.blowV += -this.blow * 0.05 - this.blowV * 0.2;
    this.blow = clamp(this.blow + this.blowV, -13, 13);
    this.whipV += -(this.whip - this.blow * 0.4) * 0.075 - this.whipV * 0.19;
    this.whip = clamp(this.whip + this.whipV, -24, 24);
  }

  /** Fists in a fight, open hands at rest, on the run, in a fall and when struck. */
  private hands(calm: number, run: number, air: number, limp: number, stepped: boolean): void {
    if (!stepped) return;
    const f = this.f;
    const mo = this.motion;
    let to = 0.3;
    if (f.state === 'attack' || /^(shield|shieldStun)$/.test(f.state)) to = 0;
    else if (/^(ledgeHang|ledgeClimb|grabHold)$/.test(f.state)) to = 0.25;
    else if (/^(hitstun|tumble|knockdown|downWait|dizzy|shieldBreak|getup|grabbed)$/.test(f.state)) to = 0.75;
    else to = Math.max(mix(0.3, mix(0.95, 0.12, mo.ready), calm), 0.45 * run, 0.9 * air, 0.8 * limp);
    this.mood.open = (this.mood.open ?? to) + (to - (this.mood.open ?? to)) * (to < (this.mood.open ?? to) ? 0.32 : 0.1);
    this.shape('open', this.mood.open);
  }

  /** Cloth that hangs free swings back when the body speeds up, floats up in a fall and settles again. */
  private trail(steps: number): void {
    const f = this.f;
    const vx = clamp((f.vx + f.kbx) * f.facing, -3, 3), vy = clamp(f.grounded ? 0 : f.vy + f.kby, -3, 3);
    if (steps < 0) this.drag.set(0, 0, 0);
    for (let i = 0; i < Math.max(0, steps); i++) {
      this.dragV.x += (-vx * 0.85 - this.drag.x) * 0.16 - this.dragV.x * 0.34;
      this.dragV.y += (-vy * 0.75 - this.drag.y) * 0.16 - this.dragV.y * 0.34;
      this.drag.add(this.dragV);
    }
    for (const n in this.mats) (this.mats[n].userData.drag as { value: V3 } | undefined)?.value.copy(this.drag).divideScalar(this.size);
  }

  /** Every joint's place and turn at the last step and the one before it, for pictures drawn between steps. */
  private poses: { at: Float32Array; side: number; tips: V3[]; mood: Record<string, number> }[] = [];
  private parts: THREE.Object3D[] = [];
  /** Call once per step, after update. */
  keep(): void {
    if (!this.parts.length) this.parts = [this.root, this.spin, this.model, ...Object.values(this.bone), ...(this.held ? [this.held.root] : [])];
    // The older of the two is written over, unless both are still the same one.
    const at = this.poses.length > 1 && this.poses[0].at !== this.poses[1].at ? this.poses[0].at : new Float32Array(this.parts.length * 7);
    this.parts.forEach((o, i) => { o.position.toArray(at, i * 7); o.quaternion.toArray(at, i * 7 + 3); });
    const now = { at, side: this.root.scale.x, tips: Object.values(this.tips).map((v) => v.clone()), mood: { ...this.mood } };
    this.poses = [this.poses[1] ?? this.poses[0] ?? now, now];
    this.cloth?.settle();
  }
  /** Hand the cloth over as this step left it. */
  drape(): void {
    this.cloth?.show(1);
  }
  /** Out of sight: start afresh when back. */
  forget(): void {
    this.poses = [];
  }
  /** Stand a share k of the way from the step before to the last one. */
  show(k: number): void {
    const [a, b] = this.poses;
    if (!b) return;
    // In the one step where the body is mirrored, or a fighter is put somewhere else, there is no in-between.
    if (a.side !== b.side || Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) > 14) k = 1;
    const q = new THREE.Quaternion();
    this.parts.forEach((o, i) => {
      const n = i * 7;
      o.position.set(mix(a.at[n], b.at[n], k), mix(a.at[n + 1], b.at[n + 1], k), mix(a.at[n + 2], b.at[n + 2], k));
      o.quaternion.fromArray(a.at, n + 3).slerp(q.fromArray(b.at, n + 3), k);
    });
    this.root.scale.x = b.side;
    this.root.updateMatrixWorld(true);
    Object.values(this.tips).forEach((v, i) => v.lerpVectors(a.tips[i], b.tips[i], k));
    this.cloth?.show(k);
    for (const n in b.mood) this.shape(n, mix(a.mood[n] ?? b.mood[n], b.mood[n], k));
  }

  headPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.tips.head);
  }

  /** 0 to 1: a soft light over the body while nothing can hit it. */
  pulse = 0;
  private shine = 0;
  private shone = new THREE.Color();
  /** Light one color over the whole body (a hit, or a held smash). It comes and goes over a few steps. */
  private glow(c: THREE.Color | null, k: number): void {
    const to = c ? k : this.pulse * 0.05;
    if (c) this.shone.copy(c);
    else if (to > 0) this.shone.set('#dfe9ff');
    this.shine += (to - this.shine) * (c ? 0.5 : 0.22);
    if (this.shine < 0.0005) this.shine = 0;
    for (const n in this.mats) {
      this.mats[n].emissive.copy(this.shone);
      this.mats[n].emissiveIntensity = this.shine;
    }
  }

  /**
   * How much each striking limb must follow the game's own point: 0 in ordinary movement (natural
   * arms), 1 while its hitbox is out. It rises over the three frames before and falls after.
   */
  private pin(bone: string): number {
    const f = this.f;
    if (f.state === 'ledgeHang' || f.state === 'ledgeClimb') return bone.startsWith('hand') ? smooth(this.hang) : 0;
    if (f.state !== 'attack' || !f.move) return 0;
    let k = 0;
    const alt = bone.replace('hand', 'elbow');
    // A blade must be where the game has it, so the hand that holds it goes along.
    const armed = bone === 'handN' && this.f.char.rig.weapon > 0;
    for (const h of f.move.hit) {
      if (h.bone !== bone && h.bone !== alt && !(armed && h.bone === 'wpn')) continue;
      k = Math.max(k, Math.min(smooth((f.mf - (h.f[0] - 4)) / 3), 1 - smooth((f.mf - h.f[1] - 2) / 7)));
    }
    return k;
  }

  /** Steps until this strike's first hit can land (0 once it has). */
  private untilHit(): number {
    const f = this.f;
    if (f.state !== 'attack' || !f.move || f.move.hit.length === 0) return 6;
    return Math.max(0, f.move.hit.reduce((n, h) => Math.min(n, h.f[0]), 99) - f.mf);
  }

  /** The springs run once per game step, however often the screen draws. */
  private springs(t: number, down: boolean): void {
    const feet = this.f.grounded && !down ? 1 : 0;
    if (this.onFeet < 0) {
      this.onFeet = feet;
      this.lying = down ? 1 : 0;
    }
    if (t === this.lastFrame) return;
    this.onFeet += clamp(feet - this.onFeet, -0.25, 0.34);
    this.lying += clamp((down ? 1 : 0) - this.lying, -0.2, 0.25);
    this.lastFrame = t;
    const f = this.f;
    if (f.facing !== this.lastFacing) {
      // Turning back before a turn is done starts from the angle the body has reached.
      this.turning = 1 - this.turning;
      // A blow that lands at once cannot wait for the whole turn.
      if (f.state === 'attack' && this.untilHit() < 4) this.turning = Math.min(this.turning, 0.6);
      this.lastFacing = f.facing;
    }
    if (f.hitlag > 0) return;
    this.turning = Math.max(0, this.turning - (f.state === 'attack' ? clamp(this.turning / Math.max(1, this.untilHit() - 1), 0.12, 0.34) : f.state === 'dash' ? 1 / 8 : 1 / 11));
    if (this.wasAir && f.grounded) this.dipV += clamp(-this.fallV * 0.26, 0.1, 0.62);
    this.wasAir = !f.grounded;
    this.fallV = f.vy;
    this.dipV += -this.dip * 0.10 - this.dipV * 0.34;
    this.dip = clamp(this.dip + this.dipV, -0.2, 1.7);
    const ax = clamp((f.vx - this.lastVx) * f.facing, -0.6, 0.6);
    this.lastVx = f.vx;
    this.swayV += -ax * 5.5 - this.sway * 0.09 - this.swayV * 0.36;
    this.sway = clamp(this.sway + this.swayV, -14, 14);
  }

  update(p: PoseN, tint: THREE.Color | null, t: number, foe: Fighter | null = null, foeOut = false): void {
    const f = this.f;
    const mo = this.motion;
    const stepped = t !== this.lastFrame;
    mo.begin(f, t, foe);
    // How far the legs are driven by the ground covered. Standing at ease only counts once they have stopped.
    const go = mo.gait.on;
    const run = mo.gait.run;
    const swing = mo.gait.swing;
    const calm = smooth(mo.calm) * (1 - go);
    // In a strike the body is loose: it goes past the end of the blow and settles back.
    const loose = mo.strike > 0;
    // Falling. `air`: any drop, the limbs float up and trail. `drop`: a long one, the arms wheel and the
    // legs kick for a floor that is not there. `limp`: knocked away, the limbs are thrown about.
    const air = smooth(mo.air);
    const drop = smooth(mo.drop);
    const limp = mo.limp;
    const wheel = mo.wheel;
    // Tired or not, the chest moves less in the middle of a strike.
    const breath = mo.breath * (f.state === 'attack' || f.state === 'hitstun' ? 0.35 : 1);
    this.express(t, foe, foeOut);
    if (f.char.id === 'blaze') this.hands(calm, run * go, air, limp, stepped);
    if (this.mats.cloud) {
      this.mats.cloud.userData.clock.value = this.mats.mist.userData.clock.value = t / 60;
      if (this.mats.cloudMist?.userData.clock) this.mats.cloudMist.userData.clock.value = t / 60;
      if (this.mats.skin?.userData.clock) this.mats.skin.userData.clock.value = t / 60;
    }
    if (this.mats.mask) this.mats.linen.userData.clock.value = t / 60;
    if (this.mats.flame) {
      const fire = this.mats.flame.userData;
      fire.clock.value = t / 60;
      const castBoost = /^(nspecial|sspecial|dspecial|usmash)$/.test(mo.moveId) ? 0.55 : 0;
      fire.effort.value = clamp(Math.max(this.mood.effort, this.mood.shout, this.mood.pain, mo.windup * 0.45 + mo.active * 0.8 + castBoost), 0, 1.25);
    }
    const R = this.rest;
    const r0 = R.pos;
    const rig = f.char.rig;
    // The pose with no flip and no squash: those are put back on the whole body at the end.
    Object.assign(flat, p);
    flat.rot = 0;
    flat.sx = flat.sy = 1;
    const j = computeJoints(rig, flat, J);
    const L = legLen(rig);
    const A = armLen(rig);
    const S = this.size;
    const down = Math.abs(((p.rot % 360) + 360) % 360 - 270) < 40 && f.grounded;
    if (stepped) this.recoil(foe);
    this.springs(t, down);
    const planted = f.grounded && !down;
    const g = smooth(this.onFeet);
    const flatOut = smooth(this.lying);
    const st = mo.style;
    const isFlare = st === 'flare';
    const isCirrus = st === 'cirrus';
    const isVeil = st === 'veil';
    const isCustom = st !== 'blaze';
    // Cirrus levitates gracefully even while walking AND wire-fu wind-gliding during sprints!
    const float = isCirrus ? Math.max(calm * (1 - mo.ready * 0.45), go * mix(0.65, 0.42, run)) * g : 0;
    // Suppress goofy arm-wheeling during normal jumps for the three martial-arts fighters.
    const wheelAir = isCustom ? air * smooth((mo.drop - 0.32) / 0.45) : air;
    const poiseAir = isCustom ? air * (1 - smooth((mo.drop - 0.32) / 0.45)) * (1 - limp) : 0;
    // Kinetic chain signals (coil on windup, whip forward on active impact, carry through on recovery).
    const coil = isCustom ? mo.windup * (0.45 + 0.55 * mo.heavy) * (isVeil ? 1.35 : isFlare ? 1.15 : 0.9) : 0;
    const snap = isCustom ? mo.active * (0.5 + 0.5 * mo.heavy) * (isVeil ? 1.3 : isFlare ? 1.15 : 0.85) : 0;
    const follow = isCustom ? mo.recover * (0.4 + 0.6 * mo.heavy) * (isVeil ? 1.2 : 1.0) : 0;
    const casting = isFlare && /^(nspecial|sspecial|dspecial|usmash)$/.test(mo.moveId);

    // Halfway through a turn the body is square to the camera with both sides alike. The picture is
    // mirrored at that moment, and because both sides match, the change cannot be seen.
    const about = smooth(this.turning) * 180;
    const even = smooth(1 - Math.abs(about - 90) / 75);
    const pair = (a: number, b: number): [number, number] => [mix(a, (a + b) / 2, even), mix(b, (a + b) / 2, even)];

    // ---- hips
    const legV = r0.pelvis.y * S;
    const lowFoot = Math.min(j.footN.y, j.footF.y);
    const ext = clamp((j.hip.y - lowFoot) / L, 0, 1);
    // Standing at ease: taller, feet under the body, weight drifting from one leg to the other.
    const side = mo.drift(isVeil ? 540 : 410, 1);
    const readyBounce = isFlare ? 0.14 * mo.ready * mo.bounce : isCirrus ? 0.04 * mo.bounce : isVeil ? 0.015 * mo.bounce : 0.07 * mo.ready * mo.bounce;
    const stanceY = isFlare ? mix(1.015, 0.96, mo.ready) : isCirrus ? mix(1.0, 0.98, mo.ready) : isVeil ? mix(0.955, 0.92, mo.ready) : mix(0.985, 0.955, mo.ready);
    const pelvis = new V(
      mo.to('px', mix(mix(j.hip.x, 0.35 * run, go), 0.05 + (isVeil ? 0.08 : 0.24) * mo.drift(530, 2), calm), loose ? 0.8 : 1, loose) - coil * 0.35 + snap * 0.42,
      mo.to('py', mix(mix(j.hip.y + (legV - L) * ext, legV * mix(isVeil ? 0.935 : 0.955, isVeil ? 0.90 : 0.93, run) + mix(0.12, 0.42, run) * mo.gait.bob, go), legV * stanceY - 0.05 * Math.abs(side) + readyBounce, calm), 1) - coil * 0.45 * g,
      mo.to('pz', (isVeil ? 0.14 : 0.34) * side * calm) * (1 - even),
    );
    pelvis.y -= this.dip * g;
    const stride = (j.footN.x - j.footF.x) / L;
    const baseHipYaw = isFlare ? mix(-18, -26, mo.ready) : isCirrus ? mix(-14, -22, mo.ready) : isVeil ? mix(-16, -24, mo.ready) : -14;
    const hipYaw = (mo.to('hipYaw', mix(mix(clamp(-24 + 26 * stride, -52, 22), -8 + 9 * swing, go), baseHipYaw + (isVeil ? 1.5 : 4) * mo.drift(610, 3), calm), loose ? 0.75 : 1, loose)
      - coil * 14 + snap * 18) * (1 - even);

    // ---- chest: turns into the reach of whichever hand is ahead
    const pinN = this.pin('handN');
    const pinF = this.pin('handF');
    const lead = (j.handN.x - j.handF.x) / A;
    let chestYaw = clamp(-32 + 62 * lead, -66, 40);
    const baseChestYaw = isFlare ? mix(-30, -38, mo.ready) : isCirrus ? mix(-20, -28, mo.ready) : isVeil ? mix(-22, -30, mo.ready) : -27;
    // The chest follows the hips a moment later, and the head after that, as in any real movement.
    chestYaw = mo.to('chestYaw', mix(mix(chestYaw, -10 - mix(8, 17, run) * swing, go), baseChestYaw + (isVeil ? 1.5 : 4) * mo.drift(470, 4), calm), loose ? 0.65 : 0.85, loose) * (1 - even);
    chestYaw += (-coil * 18 + snap * 14 + follow * 8) * (1 - even);
    chestYaw += drop * 20 * Math.sin(wheel) * (isCustom ? 0.45 : 1) + limp * 14 * Math.sin(wheel * 0.9 + 1);
    chestYaw = clamp(chestYaw, hipYaw - 48, hipYaw + 48);
    // Cascading spine whip lag across hip -> spine1 -> spine2 -> chest -> head
    const spineYaw1 = isCustom ? mo.to('sYaw1', hipYaw + (chestYaw - hipYaw) * 0.34, 0.72) : hipYaw + (chestYaw - hipYaw) * 0.33;
    const spineYaw2 = isCustom ? mo.to('sYaw2', hipYaw + (chestYaw - hipYaw) * 0.70, 0.62) : hipYaw + (chestYaw - hipYaw) * 0.68;
    // A blow with the head or the chest, or fire from the mouth: the body leans just as the game's own pose does.
    const butt = f.state === 'attack' && f.moveId === 'nspecial' && isVeil ? 1 : Math.max(this.pin('head'), this.pin('neck'), this.pin('chest'));
    const runLean = isFlare ? 20 : isCirrus ? 14 : isVeil ? 9 : 17;
    const attackLean = isVeil ? mix(flat.t * 0.45 + snap * 6, flat.t, butt) : isCirrus ? flat.t * 0.55 + snap * 3 : flat.t;
    const calmLean = isVeil ? mix(2, 4, mo.ready) : isCirrus ? mix(0, 3, mo.ready) : isFlare ? mix(1, 8, mo.ready) : mix(1, 7, mo.ready);
    const lean = mo.to('lean', mix(mix(attackLean, mix(isVeil ? 2 : 3, runLean, run) * (mo.gait.speed < 0 ? -0.3 : 1), go), calmLean + (isVeil ? 0.5 : 1.2) * mo.drift(390, 5), calm), loose ? 0.7 : 0.9, loose)
      + this.sway * mix(0.4, 1, g) - coil * 4 + snap * 5 + follow * 3
      + (isCustom ? poiseAir * 5 + wheelAir * (6 + clamp(f.vx * f.facing, -1, 1) * 6) : air * (6 + clamp(f.vx * f.facing, -1, 1) * 7))
      + drop * (4 + 11 * Math.sin(wheel * 0.62)) * (isCustom ? 0.45 : 1) + limp * 9 * Math.sin(wheel * 1.3) + this.blow;

    const place = (yaw: number, tilt: number) => qAxis(0, 0, 1, -tilt).multiply(qAxis(0, 1, 0, yaw)).multiply(FACE);
    const qp = place(hipYaw, lean * 0.35);
    // The hips tip a little toward the lifted leg.
    qp.premultiply(qAxis(1, 0, 0, mo.to('hipRoll', mix(clamp((j.footN.y - j.footF.y) * -1.6, -9, 9) * (1 - go), 3.2 * side, calm)) * (1 - even)));
    const q1 = place(spineYaw1, lean * 0.6);
    const q2 = place(spineYaw2, lean * 0.85 - breath * 0.9);
    // The model's chest bends forward at rest less than a fighter's guard does.
    const crunch = mix(2, 5, g);
    const qc = place(chestYaw, lean + mo.to('crunch', mix(crunch, 2, calm)) - breath * 2.3);
    // Level shoulders while the hips tip: the spine takes up the difference.
    qc.premultiply(qAxis(1, 0, 0, -1.6 * side * calm * (1 - even)));

    // ---- feet
    const sole = r0.footR.y * S;
    const feet: Record<Side, { pt: Pt; knee: Pt; hip: Pt }> = { R: { pt: j.footN, knee: j.kneeN, hip: j.hipN }, L: { pt: j.footF, knee: j.kneeF, hip: j.hipF } };
    const wide = f.state === 'run' || f.state === 'dash' ? 1.22 : 1;
    const ankles = {} as Record<Side, V3>;
    const footQ = {} as Record<Side, THREE.Quaternion>;
    const step = {} as Record<Side, { x: number; y: number; pitch: number }>;
    for (const s of SIDES) {
      const { pt, knee } = feet[s];
      // Direction of the shin in the game's pose decides how the foot points when it is off the floor.
      const sh = Math.atan2(pt.x - knee.x, -(pt.y - knee.y)) / DEG;
      const kick = f.state === 'attack' && this.f.move?.hit.some((h) => h.bone === (s === 'R' ? 'footN' : 'footF')) ? 1 : 0;
      const off = mix(mix(1, 0.5, flatOut), smooth((pt.y - 0.25) / 1.6), g);
      // + = toes up. In the air the toes hang; a kicking foot flexes back to hit with the sole.
      const hang = sh + (kick ? 8 : -34);
      const kickPin = this.pin(s === 'R' ? 'footN' : 'footF');
      const raw = clamp(hang * off, -88, 150);
      let pitch = mix(mo.to('pitch' + s, raw * (1 - calm)), raw, kickPin);
      // The two feet settle one after the other, and a foot that has to travel along the floor is picked up.
      pitch -= 39 * float * (1 - kickPin);
      const fw = calm > 0 && s === 'L' ? 0.7 : 1;
      const stance = f.char.id !== 'blaze' ? (s === 'R' ? -0.64 : 0.86) : (s === 'R' ? 1.3 : -1.4);
      let fx = mix(mo.to('fx' + s, mix(pt.x * wide, stance, calm), fw), pt.x * wide, kickPin);
      let fy = mix(mo.to('fy' + s, planted ? Math.max(0, pt.y) : pt.y), pt.y, kickPin);
      // Roll the rear boot onto its toe in a kneeling pose, keeping the sole above the floor.
      if (this.mats.flame && planted && !kick && !down && f.state === 'attack') {
        const bend = clamp(sh + 28, -62, 0) * (1 - kickPin);
        pitch += bend;
        fy -= 1.83 * S * Math.sin(bend * DEG);
      }
      if (go > 0) {
        const w = mo.gait.foot(s === 'R');
        const k = smooth(go);
        fx = mix(fx, w.x, k);
        fy = mix(fy, w.y, k);
        pitch = mix(pitch, w.pitch, k);
        if (go === 1) {
          mo.put('fx' + s, fx);
          mo.put('fy' + s, fy);
          mo.put('pitch' + s, pitch);
        }
      }
      if (kickPin > 0) {
        mo.put('fx' + s, fx);
        mo.put('fy' + s, fy);
        mo.put('pitch' + s, pitch);
      }
      if (wheelAir > 0 || limp > 0) {
        // The legs pedal, one against the other, wider and higher the longer the fall.
        const a = wheel * 0.9 + (s === 'R' ? 0 : Math.PI);
        const amp = wheelAir * mix(0.35, 1, drop) * (1 - kickPin);
        fx += amp * (2.6 * Math.sin(a) + 0.5) + limp * 1.1 * Math.sin(a * 1.2);
        fy += amp * (0.8 + 1.9 * Math.max(0, Math.cos(a)) + 0.7 * drop) + limp * 0.7 * Math.cos(a * 1.1);
        pitch += amp * 20 * Math.cos(a) + limp * 16 * Math.sin(a);
      } else if (poiseAir > 0) {
        // Poised martial-arts aerial form: one knee lightly tucked, trailing leg graceful.
        const isLead = s === 'R';
        if (isCirrus) {
          fx += poiseAir * (isLead ? 1.4 : -1.2) * (1 - kickPin);
          fy += poiseAir * (isLead ? 1.6 : 0.2) * (1 - kickPin);
          pitch -= poiseAir * 32 * (1 - kickPin);
        } else if (isFlare) {
          fx += poiseAir * (isLead ? 1.3 : -1.1) * (1 - kickPin);
          fy += poiseAir * (isLead ? 1.4 : 0.5) * (1 - kickPin);
          pitch -= poiseAir * 18 * (1 - kickPin);
        } else if (isVeil) {
          fx += poiseAir * (isLead ? 0.8 : -0.9) * (1 - kickPin);
          fy += poiseAir * (isLead ? 0.9 : 0.2) * (1 - kickPin);
          pitch -= poiseAir * 22 * (1 - kickPin);
        }
      }
      if (stepped) {
        const fast = planted && f.state !== 'attack' && go < 1 ? clamp((Math.abs(fx - this.lastFoot[s]) - 0.04) * 3.2, 0, 0.75) : 0;
        this.lift[s] += (fast - this.lift[s]) * 0.4;
        this.lastFoot[s] = fx;
      }
      step[s] = { x: fx, y: (planted ? Math.max(0, fy) : fy) + this.lift[s], pitch };
    }
    for (const q of ['x', 'y', 'pitch'] as const) [step.R[q], step.L[q]] = pair(step.R[q], step.L[q]);
    const [outR, outL] = [mix(-mix(8, mix(26, 7, go), g), -13, even), mix(mix(8, 5 * go, g), 13, even)];
    // Rear-foot martial pivot outward as the hips whip into forward strikes
    const rearPivot = isCustom ? snap * g * (isVeil ? 34 : isFlare ? 30 : 24) : 0;
    for (const s of SIDES) {
      const pivot = s === 'L' ? rearPivot : -rearPivot * 0.25;
      footQ[s] = qAxis(0, 0, 1, step[s].pitch).multiply(qAxis(0, 1, 0, (s === 'R' ? outR : outL) + pivot)).multiply(FACE);
      const z = SGN[s] * (mix(1, 1.25, g) + 0.3 * calm) * mix(1, mix(0.7, 0.42, run), go) * S;
      ankles[s] = new V(step[s].x, step[s].y, z).add(new V(0, sole, 0).applyQuaternion(footQ[s]).setZ(0));
    }
    // Move the hips if a leg cannot reach its foot. Both legs get a say.
    const thigh = r0.thighR.distanceTo(r0.shinR) * S;
    const shin = r0.shinR.distanceTo(r0.footR) * S;
    const hipOf = (s: Side) => new V().subVectors(r0['thigh' + s], r0.pelvis).multiplyScalar(S).applyQuaternion(qp).add(pelvis);
    for (let i = 0; i < 4; i++) {
      for (const s of SIDES) {
        const h = hipOf(s);
        const d = new V().subVectors(ankles[s], h);
        const over = d.length() - (thigh + shin) * 0.985;
        if (over > 0) pelvis.addScaledVector(d.normalize(), over * mix(0.55, 0.7, g));
      }
    }

    // ---- shoulders and hands
    const up = (o: string, from: string, q: THREE.Quaternion, at: V3) => new V().subVectors(r0[o], r0[from]).multiplyScalar(S).applyQuaternion(q).add(at);
    const upperL = r0.armR.distanceTo(r0.foreR) * S;
    const foreL = (r0.foreR.distanceTo(r0.handR) + R.fist) * S;
    const arms: Record<Side, { hand: Pt; elbow: Pt; sh: Pt; pin: number }> = {
      R: { hand: j.handN, elbow: j.elbowN, sh: j.shoulderN, pin: pinN },
      L: { hand: j.handF, elbow: j.elbowF, sh: j.shoulderF, pin: pinF },
    };
    let chestAt = new V();
    const solveSpine = () => {
      const s1 = up('spine1', 'pelvis', qp, pelvis);
      const s2 = up('spine2', 'spine1', q1, s1);
      chestAt = up('chest', 'spine2', q2, s2);
    };
    solveSpine();
    const clavQ = {} as Record<Side, THREE.Quaternion>;
    const shoulderAt = (s: Side) => up('arm' + s, 'clav' + s, clavQ[s], up('clav' + s, 'chest', qc, chestAt));
    const targets = {} as Record<Side, V3>;
    for (const s of SIDES) {
      const a = arms[s];
      clavQ[s] = qc.clone();
      const near = s === 'R' ? 1 : 0;
      const base = shoulderAt(s);
      // Raise and push the collarbone with the arm, as a real shoulder does.
      const rise = mo.to('rise' + s, clamp(mix(mix((a.hand.y - a.sh.y) / A, -0.4, go), mix(-0.4, -0.2, mo.ready), calm), -0.4, 1));
      const push = mo.to('push' + s, clamp(mix(mix((a.hand.x - a.sh.x) / A, (near ? -0.5 : 0.5) * swing, go), 0.25 * mo.ready, calm), -0.7, 1));
      clavQ[s].premultiply(qAxis(1, 0, 0, -SGN[s] * (Math.max(0, rise) * 22 + breath * 3.4))).premultiply(qAxis(0, 1, 0, SGN[s] * push * 14));
      const free = new V(base.x + (a.hand.x - a.sh.x) * 0.96, base.y + (a.hand.y - a.sh.y) * 0.96, 0);
      // The arm that is not striking pulls back to the ribs, elbow behind, as a boxer's does.
      // Custom fighters skip this on two-handed blasts/spins so both arms drive signature moves together.
      const twoHanded = isCustom && /^(fsmash|usmash|sspecial|nspecial|dsmash)$/.test(mo.moveId);
      if (f.state === 'attack' && g > 0 && !twoHanded) {
        const back = smooth((-(a.hand.x - a.sh.x) / A + (isCustom ? 0.08 : 0.05)) / 0.3) * (1 - a.pin) * g;
        const high = smooth(((a.hand.y - a.sh.y) / A + 0.75) / 0.4);
        let rx = base.x + A * 0.12;
        let ry = base.y - A * 0.42;
        if (isFlare && !casting) {
          rx = base.x + A * 0.26;
          ry = base.y + A * 0.16;
        } else if (isFlare && casting) {
          rx = base.x + A * 0.34;
          ry = base.y - A * 0.14;
        } else if (isCirrus) {
          rx = base.x - A * 0.42;
          ry = base.y - A * 0.18;
        } else if (isVeil) {
          rx = base.x + A * 0.06;
          ry = base.y - A * 0.38;
        }
        free.x += (rx - free.x) * back * high;
        free.y += (ry - free.y) * back * high;
      }
      // Signature 3D martial-arts choreography for custom fighters' headline attacks (never overrides active pin()).
      if (f.state === 'attack' && isCustom && a.pin < 0.15) {
        const mv = mo.moveId;
        if (isFlare) {
          if (mv === 'fsmash') {
            if (mo.windup > 0) {
              free.x = base.x - A * 0.18;
              free.y = base.y - A * 0.18;
            } else {
              // Double-palm explosive pyrokinetic blast thrust
              free.x = base.x + A * 0.92;
              free.y = base.y + A * (near ? 0.06 : -0.02);
            }
          } else if (mv === 'usmash') {
            free.x = base.x + A * 0.35;
            free.y = base.y + A * 0.85;
          } else if (mv === 'dspecial') {
            free.x = base.x + A * 0.35;
            free.y = base.y - A * 0.65;
          } else if (mv === 'uspecial') {
            free.x = base.x - A * 0.28;
            free.y = base.y - A * 0.68;
          } else if (/^(nspecial|grenadeFwd|grenadeBack|sspecial)$/.test(mv) && !near) {
            free.x = base.x + A * 0.38;
            free.y = base.y - A * 0.14;
          }
        } else if (isCirrus) {
          if (mv === 'fsmash') {
            if (mo.windup > 0) {
              free.x = base.x - A * 0.12;
              free.y = base.y - A * 0.10;
            } else {
              // Bagua double-palm force thrust
              free.x = base.x + A * 0.88;
              free.y = base.y + A * (near ? 0.08 : -0.02);
            }
          } else if (mv === 'nspecial') {
            free.x = base.x + A * (near ? 0.18 : -0.22);
            free.y = base.y - A * 0.45;
          } else if (mv === 'sspecial' || mv === 'dsmash') {
            free.x = base.x + A * (near ? 0.78 : -0.78);
            free.y = base.y - A * 0.05;
          } else if (mv === 'uspecial' || mv === 'uspecialAir') {
            free.x = base.x + A * (near ? 0.42 : -0.35);
            free.y = base.y - A * 0.12;
          }
        } else if (isVeil) {
          if (mv === 'nspecial') {
            // Imposing upright looming shadow stance while violet flames erupt forward
            free.x = base.x - A * 0.22;
            free.y = base.y - A * 0.42;
          } else if (mv === 'uspecial' || mv === 'uspecialAir') {
            free.x = base.x + A * (near ? 0.55 : -0.55);
            free.y = base.y - A * 0.22;
          } else if (mv === 'dspecialLand' || mv === 'dspecialAirLand') {
            free.x = base.x + A * (near ? 0.42 : -0.35);
            free.y = base.y - A * 0.62;
          }
        }
      }
      // Style-specific running arm mechanics: Flare tight boxer pump, Cirrus swept-back Wushu wind-glide, Veil low flowing sleeves
      const sw = near ? -swing : swing;
      let wx = mix(0.35 + 1.5 * sw, 0.75 + 2.35 * sw, run);
      let wy = mix(-4.85 + 0.25 * sw * sw, -2.75 + 1.25 * sw, run);
      if (isFlare) {
        wx = mix(0.45 + 1.4 * sw, 0.55 + 1.85 * sw, run);
        wy = mix(-4.65 + 0.25 * sw * sw, -2.35 + 1.05 * sw, run);
      } else if (isCirrus) {
        // Wire-fu wind-runner silhouette: arms trail gracefully back & out during sprints
        wx = mix(0.30 + 0.9 * sw, -2.15 + 0.55 * sw, run);
        wy = mix(-4.80 + 0.2 * sw * sw, -2.95 + 0.45 * sw, run);
      } else if (isVeil) {
        // Low commanding samurai stride: arms stay low so kimono sleeves sweep back cleanly
        wx = mix(0.25 + 0.95 * sw, -0.55 + 1.15 * sw, run);
        wy = mix(-4.95 + 0.15 * sw * sw, -3.75 + 0.55 * sw, run);
      }
      // At ease the arms hang a little bent. With the other fighter close each style raises its own martial guard!
      const ez = 0.16 * mo.drift(near ? 290 : 350, 6 + near);
      let rxGuard = near ? 2.75 : 1.9;
      let ryGuard = near ? -1.25 : 0.05;
      if (isFlare) {
        // Bladed Muay Thai / CQC guard: lead flaming fist probes forward, rear fist guards jaw.
        rxGuard = near ? 2.75 : 1.55;
        ryGuard = near ? -0.68 : 0.35;
      } else if (isCirrus) {
        // Open-palm Wing Chun / Bagua guard: lead palm extended forward, rear palm at solar plexus.
        rxGuard = near ? 2.90 : 1.45;
        ryGuard = near ? -0.58 : -1.18;
      } else if (isVeil) {
        // Imposing calm shadow-hakama guard: lead arm gracefully poised across centerline.
        rxGuard = near ? 1.85 : 0.65;
        ryGuard = near ? -1.95 : -3.45;
      }
      else if (mo.style === 'twenty') {
        // The rifle hangs across him, ready to come up.
        rxGuard = near ? 1.35 : 2.4;
        ryGuard = near ? -3.3 : -3.6;
      } else if (mo.style === 'glyph') {
        // The cane at his hip: the near hand on the grip, the far one on the wood below it, ready to draw.
        rxGuard = near ? 1.5 : 1.9;
        ryGuard = near ? -3.9 : -4.5;
      } else if (mo.style === 'nova') {
        // The sword stays low behind her: the hand at the hip, the other one loose in its sleeve.
        rxGuard = near ? 1.15 : 1.25;
        ryGuard = near ? -4.1 : -3.7;
      }
      const ex = mix(near ? 0.75 : 0.55, rxGuard, mo.ready) + ez;
      const ey = mix(near ? -4.75 : -4.85, ryGuard, mo.ready) + ez * 0.5;
      const hx = base.x + mo.to('hx' + s, mix(mix(free.x - base.x, wx, go), ex, calm), loose ? 0.7 : 0.9, loose);
      const hy = base.y + mo.to('hy' + s, mix(mix(free.y - base.y, wy, go), ey, calm), loose ? 0.7 : 0.9, loose) + breath * 0.12;
      let ax = hx, ay = hy, out = 0;
      if (wheelAir > 0 || limp > 0) {
        // The air pushes the arms up and away from the body. In a long fall they go round like wheels.
        const c = -wheel + (near ? 0 : 2.4);
        const size = mix(0.45, 2.3, drop);
        ax = mix(hx, base.x + (near ? 1.0 : 0.2) + size * Math.cos(c), wheelAir) + limp * 1.5 * Math.cos(c * 1.3);
        ay = mix(hy, base.y + mix(0.2, 1.2, drop) + size * Math.sin(c), wheelAir) + limp * 1.5 * Math.sin(c * 1.1);
        out = wheelAir * mix(2.2, 3.0, drop) + limp * 0.8;
      } else if (poiseAir > 0) {
        if (isCirrus) {
          ax = mix(hx, base.x + (near ? 2.2 : -1.6), poiseAir * 0.75);
          ay = mix(hy, base.y + (near ? 0.4 : -0.8), poiseAir * 0.75);
          out = poiseAir * 1.4;
        } else if (isFlare) {
          ax = mix(hx, base.x + (near ? 1.8 : 1.1), poiseAir * 0.65);
          ay = mix(hy, base.y + (near ? -0.3 : 0.2), poiseAir * 0.65);
          out = poiseAir * 0.6;
        }
      }
      const x = ax + (a.hand.x - ax) * a.pin;
      const y = ay + (a.hand.y - ay) * a.pin;
      const reach = clamp(Math.hypot(a.hand.x - a.sh.x, a.hand.y - a.sh.y) / A, 0, 1);
      // Hands close toward the middle line in guard and at full reach; hanging arms stay wide.
      const z = base.z * (0.45 + 0.5 * clamp(-rise * 2, 0, 1)) * (1 - 0.35 * reach * a.pin) + SGN[s] * (0.35 + out * (1 - a.pin));
      const relaxed = this.mats.flame ? calm * (1 - mo.ready) * (1 - a.pin) : 0;
      const hand = new V(x - relaxed * (near ? .53 : .08), y - relaxed * .42, z + SGN[s] * relaxed * .59);
      const idle = calm * (1 - mo.ready) * (1 - a.pin);
      if (this.mats.cloud) {
        hand.z += SGN[s] * idle * .94;
        hand.x -= idle * (near ? 1.22 : .3);
        hand.y -= idle * .28;
      }
      if (this.mats.mask) {
        hand.x += idle * (near ? -.66 : 2.94);
        hand.y += idle * (near ? 0 : 2.15);
        hand.z += SGN[s] * idle * .7;
      }
      // NOVA's arms hang well away from her body, so the wide sleeves stand clear of it.
      if (mo.style === 'nova') hand.z += SGN[s] * idle * 0.9;
      targets[s] = hand;
      // Once a fist has been at the game's point, it starts back from there, also when a hit cuts the blow short.
      if (a.pin > 0) {
        mo.put('hx' + s, hand.x - base.x);
        mo.put('hy' + s, hand.y - base.y);
      }
    }
    if (even > 0 && pinN + pinF === 0) {
      for (const q of ['x', 'y'] as const) [targets.R[q], targets.L[q]] = pair(targets.R[q], targets.L[q]);
      [targets.R.z, targets.L.z] = [mix(targets.R.z, (targets.R.z - targets.L.z) / 2, even), mix(targets.L.z, (targets.L.z - targets.R.z) / 2, even)];
      // Arms swing down past the hips on the way round, so the elbows stay in.
      for (const q of SIDES) {
        targets[q].y -= 1.5 * even;
        targets[q].z += SGN[q] * 0.8 * even;
      }
    }
    // A rifle is held with both hands, unless the far one is striking, reaching or thrown about.
    this.aimHeld(j, stepped);
    if (this.held?.grip && limp < 0.3 && !/^(grab|dashGrab|pummel|.throw|dspecial|ledgeAttack|getupAttack|jab2|nair|fsmash)$/.test(mo.moveId) && !/^(grabHold|ledgeHang|ledgeClimb|knockdown|downWait|dizzy|shieldBreak|grabbed|buried|respawn)$/.test(f.state)) {
      const g2 = this.held.grip, an = this.heldAt.a, two = (1 - pinF) * (1 - wheelAir) * (1 - even);
      const to = new V(targets.R.x + Math.cos(an) * g2, targets.R.y + Math.sin(an) * g2, targets.R.z - 0.35);
      targets.L.lerp(to, mo.to('grip', two, 0.6));
    }
    // A strike that is out of reach pulls the body after it.
    for (let i = 0; i < 3; i++) {
      for (const s of SIDES) {
        if (arms[s].pin < 0.05) continue;
        const d = new V().subVectors(targets[s], shoulderAt(s));
        const over = d.length() - (upperL + foreL) * 0.99;
        if (over > 0) {
          pelvis.addScaledVector(d.normalize(), Math.min(over, 1.4) * 0.8 * arms[s].pin);
          pelvis.z *= 0.6;
          solveSpine();
        }
      }
    }

    // ---- write the bones
    const world: Record<string, THREE.Quaternion> = { pelvis: qp, spine1: q1, spine2: q2, chest: qc };
    // The eyes stay on the other fighter: over the shoulder if they are behind, up or down if they are.
    let headTilt = flat.t + flat.h;
    // The face is turned partly to the camera, so its expression can be read. The eyes make up the difference.
    let faceYaw = clamp(-38 + chestYaw * 0.15, -50, -26);
    const watch = calm > 0.5 ? 0.85 : /^(idle|walk|crouch|shield|runBrake|land|landLag)$/.test(f.state) ? 0.7 : /^(run|dash|air|jumpSquat)$/.test(f.state) ? (isCustom ? 0.55 : 0.35) : (isCustom && mo.active > 0 ? 0.4 : 0);
    if (foe && foe.state !== 'dead' && watch > 0) {
      const dx = (foe.x - f.x) * f.facing;
      const up = Math.atan2(foe.y - f.y, Math.abs(dx) + 6) / DEG;
      headTilt = mix(headTilt, clamp(-up * 0.7, -32, 24) - 4, watch);
      faceYaw = mix(faceYaw, dx < -2 ? clamp(chestYaw - 58, -100, -70) : -42, watch);
    }
    headTilt = mix(headTilt, flat.t + flat.h, butt);
    if (air > 0 && !butt) {
      // Look for the ground, then around for something to hold on to.
      headTilt = mix(headTilt, 18 + drop * (12 + 20 * mo.drift(74, 13)), air * 0.85);
      faceYaw = mix(faceYaw, -40 + drop * 40 * mo.drift(96, 14), air * 0.85);
    }
    if (limp > 0) {
      // The head is heavy: it swings behind the body as it is thrown.
      headTilt += limp * 20 * Math.sin(wheel * 1.1 + 0.8);
      faceYaw += limp * 18 * Math.sin(wheel * 0.8);
    }
    faceYaw = mo.to('faceYaw', faceYaw + 5 * calm * mo.drift(330, 8), 0.75) * (1 - even);
    // The head nods on a landing, and whips when the body is struck.
    headTilt = mo.to('headTilt', headTilt + 1.8 * calm * mo.drift(270, 9), 0.75) - breath * 0.5 + this.whip + clamp(this.dip, 0, 1.7) * 7 * g;
    world.head = place(faceYaw, headTilt + 6);
    world.neck = qc.clone().slerp(world.head, 0.5);
    this.bone.pelvis.position.copy(pelvis).divideScalar(S);
    for (const s of SIDES) {
      const a = arms[s];
      world['clav' + s] = clavQ[s];
      const sh = shoulderAt(s);
      const mid = { x: (a.sh.x + a.hand.x) / 2, y: (a.sh.y + a.hand.y) / 2 };
      // Elbows hang down, back and a little out. Only a striking arm borrows the game's elbow.
      const above = smooth((targets[s].y - sh.y) / A + 0.1);
      const pole = new V(a.elbow.x - mid.x, a.elbow.y - mid.y, 0).multiplyScalar(0.8 * a.pin).add(new V(-0.55 + above * 1.1, -0.95 + above * 0.5, SGN[s] * 0.6));
      const axis = new V().subVectors(targets[s], sh).normalize();
      pole.addScaledVector(axis, -pole.dot(axis)).normalize();
      const was = this.elbow[s];
      if (was) pole.addScaledVector(was, 1.6 * (1 - a.pin)).normalize();
      this.elbow[s] = pole.clone();
      let k = 1;
      const gap = sh.distanceTo(targets[s]) / (upperL + foreL);
      if (a.pin > 0.5 && gap > 0.99) k = Math.min(1.07, gap / 0.99);
      const ik = reachIK(sh, targets[s], upperL * k, foreL * k, pole);
      const u0 = new V().subVectors(r0['fore' + s], r0['arm' + s]);
      const f0 = new V().subVectors(r0['hand' + s], r0['fore' + s]);
      const n0 = new V().crossVectors(u0, f0).normalize();
      world['arm' + s] = turn(u0, n0, new V().subVectors(ik.mid, sh), ik.n);
      world['fore' + s] = turn(f0, n0, new V().subVectors(ik.end, ik.mid), ik.n);
      const fd = new V().subVectors(ik.end, ik.mid).normalize();
      // Style-authentic wrist pronation & palm alignment at full strike extension
      const straight = smooth((gap - 0.6) / 0.38);
      const roll = isCirrus
        ? SGN[s] * (straight * 12 - 22) // crisp Wing Chun vertical open-palm alignment
        : isVeil
          ? SGN[s] * (straight * 24 - 8) // heavy grounded Bajiquan palm-heel/forearm alignment
          : SGN[s] * (straight * (isFlare ? 48 : 38) - 12); // sharp boxer pronation
      world['twist' + s] = new THREE.Quaternion().setFromAxisAngle(fd, roll * 0.5 * DEG).multiply(world['fore' + s]);
      world['hand' + s] = new THREE.Quaternion().setFromAxisAngle(fd, roll * DEG).multiply(world['fore' + s]);
      for (const b of ['fore', 'twist']) {
        const par = b === 'fore' ? 'arm' : 'fore';
        this.bone[b + s].position.subVectors(r0[b + s], r0[par + s]).multiplyScalar(k);
      }
      this.tips[s === 'R' ? 'handN' : 'handF'].copy(ik.end);

      const h = hipOf(s);
      const fk = feet[s];
      const m2 = { x: (fk.hip.x + fk.pt.x) / 2, y: (fk.hip.y + fk.pt.y) / 2 };
      const kp = new V(mo.to('kx' + s, (fk.knee.x - m2.x) * (1 - calm) * (1 - go)), mo.to('ky' + s, (fk.knee.y - m2.y) * (1 - calm) * (1 - go)), 0).multiplyScalar(1.2).add(new V(0.55, 0.12, SGN[s] * mix(0.24, 0.42, g)));
      const lk = reachIK(h, ankles[s], thigh, shin, kp);
      const t0 = new V().subVectors(r0['shin' + s], r0['thigh' + s]);
      const s0 = new V().subVectors(r0['foot' + s], r0['shin' + s]);
      const ln = new V(1, 0, 0);
      world['thigh' + s] = turn(t0, ln, new V().subVectors(lk.mid, h), lk.n);
      world['shin' + s] = turn(s0, ln, new V().subVectors(lk.end, lk.mid), lk.n);
      world['foot' + s] = footQ[s];
      this.tips[s === 'R' ? 'footN' : 'footF'].copy(lk.end).sub(new V(0, sole * 0.5, 0).applyQuaternion(footQ[s]));
    }
    // Lungs: the rib cage swells a little. The arms and neck undo the growth, so only the ribs change size.
    const ribs = 1 + 0.022 * breath;
    this.bone.chest.scale.setScalar(ribs);
    for (const n of ['neck', 'clavR', 'clavL']) this.bone[n].scale.setScalar(1 / ribs);
    this.hold(stepped);
    if (stepped) this.trail(mo.advance);
    const inv = new THREE.Quaternion();
    for (const n in this.bone) {
      const b = this.bone[n];
      const par = b.parent as THREE.Bone;
      const q = world[n];
      if (!q) continue;
      const pq = par?.isBone ? world[par.name] : null;
      b.quaternion.copy(q);
      if (pq) b.quaternion.premultiply(inv.copy(pq).invert());
    }

    // ---- the whole body: flips around the game's pivot, faces left or right, stands in the world
    const facing = about > 90 ? -f.facing : f.facing;
    let px = p.hx;
    let py = p.hy + rig.torso * 0.35;
    if (f.state === 'attack') {
      mo.put('pivotX', px);
      mo.put('pivotY', py);
    } else {
      px = mo.to('pivotX', px);
      py = mo.to('pivotY', py);
    }
    this.spin.position.set(px, py, 0);
    const tilt = -(mo.roll(p.rot, f.state === 'attack', f.state === 'hitstun') + drop * 9 * Math.sin(wheel * 0.45 + 0.6)) * DEG;
    // The drawings show a spin by squeezing the picture from its full width to its mirror image. Here the body
    // really turns: the width is the cosine of the angle, so the fists stay on the game's hit points.
    const cos = clamp(p.sx, -1, 1);
    if (Math.abs(cos - this.lastWide) > 0.01) this.half = cos < this.lastWide ? 1 : -1;
    this.lastWide = cos;
    // All three angles are set each time: show() may have left the same pose written in another way.
    this.spin.rotation.set(0, this.half * Math.acos(cos), tilt);
    this.model.position.set(-px, -py + float * (1.53 + .15 * mo.drift(150, 8)), 0);
    this.spin.position.y = mix(py, Math.max(py - 0.55, 1.25), flatOut);
    this.root.position.set(f.x, f.y, 0);
    // The game flips a fighter in one step. Here they turn around: from the old side, past the camera, to the new one.
    this.root.scale.set(facing, 1, 1);
    // GLYPH comes apart letter by letter, and together again.
    const gone = this.mats.robe?.userData.gone as { value: number } | undefined;
    if (gone) {
      gone.value = goneness(f);
      this.model.visible = gone.value < 0.98;
      if (this.held) this.held.root.visible = gone.value < 0.5;
    }
    const mirror = this.mats.mark?.userData.mirror as { value: number } | undefined;
    if (mirror) mirror.value = facing < 0 ? 1 : 0;
    this.root.rotation.set(0, -(about > 90 ? 180 - about : about) * DEG * facing, 0);
    this.root.updateMatrixWorld(true);
    for (const k of ['handN', 'handF', 'footN', 'footF'] as const) this.tips[k].applyMatrix4(mA.copy(this.model.matrixWorld).multiply(mB.makeScale(1 / S, 1 / S, 1 / S)));
    this.cloth?.update(mo.advance, this.root.matrixWorld, t);
    this.bone.head.getWorldPosition(this.tips.head);
    this.tips.head.y += 0.9;
    // Steady light needs far less than a flicker did, or the clothes wash out.
    this.glow(tint, f.state === 'attack' ? 0.035 : 0.014);
  }
}
