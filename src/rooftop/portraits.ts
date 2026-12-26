import * as THREE from 'three';

type Textures = Record<string, THREE.Texture>;

const NOISE_GLSL = /* glsl */ `
float h31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h31(i + vec3(0,0,0)), h31(i + vec3(1,0,0)), f.x),
        mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
        mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}
float fbm3(vec3 p) {
  float v = 0.0, a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * n3(p);
    p = p * 2.05 + vec3(3.1, 7.4, 2.2);
    a *= 0.48;
  }
  return v;
}
`;

// Woven textile MeshPhysicalMaterial with baked PBR normal/ORM maps + high-frequency micro-weave tiling.
function textile(t: Textures, color: number, roughness: number, sheen: number, sheenColor: number, key: string, microScale = 16.0) {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    normalMap: t.clothN ?? t.weave,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughnessMap: t.clothOrm ?? t.weaveR ?? null,
    aoMap: t.clothOrm ?? null,
    aoMapIntensity: 1.25,
    sheen,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(sheenColor),
    side: THREE.DoubleSide,
  });
  m.userData.weaveC = t.weaveC;
  m.userData.microN = t.weave;
  m.userData.microScale = microScale;
  m.customProgramCacheKey = () => 'textile-v3-' + key;
  m.onBeforeCompile = (sh) => {
    if (t.weaveC) sh.uniforms.uWeaveC = { value: t.weaveC };
    if (t.weave) sh.uniforms.uMicroN = { value: t.weave };
    sh.fragmentShader = (t.weaveC ? 'uniform sampler2D uWeaveC;\n' : '')
      + (t.weave ? 'uniform sampler2D uMicroN;\n' : '')
      + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          ${t.weaveC ? `float wv = dot(texture2D(uWeaveC, vNormalMapUv * ${microScale.toFixed(1)}).rgb, vec3(0.333)); diffuseColor.rgb *= mix(0.85, 1.15, clamp(wv * 2.5, 0.0, 1.0));` : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          ${t.weave ? `{ vec3 md = texture2D(uMicroN, vNormalMapUv * ${microScale.toFixed(1)}).xyz * 2.0 - 1.0; normal = normalize(normal + tbn * vec3(md.xy * 0.42, 0.0)); }` : ''}`);
  };
  return m;
}

// Shade by height on the unposed body so gradients stay sewn into the cloth during flips.
function shade(m: THREE.MeshStandardMaterial, fragment: string, motion = '', key = '', useNoise = false) {
  const clock = { value: 0 };
  m.userData.clock = clock;
  m.customProgramCacheKey = () => key || (fragment + motion);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock;
    const microScale = (m.userData.microScale as number | undefined) ?? 16.0;
    if (m.userData.weaveC) sh.uniforms.uWeaveC = { value: m.userData.weaveC };
    if (m.userData.microN) sh.uniforms.uMicroN = { value: m.userData.microN };
    const vHeader = 'varying vec3 vBody; uniform float uTime;\n' + (useNoise ? 'varying vec3 vRestN;\n' : '');
    const fHeader = 'varying vec3 vBody; uniform float uTime;\n'
      + (m.userData.weaveC ? 'uniform sampler2D uWeaveC;\n' : '')
      + (m.userData.microN ? 'uniform sampler2D uMicroN;\n' : '')
      + (useNoise ? 'varying vec3 vRestN;\n' + NOISE_GLSL : '');
    sh.vertexShader = vHeader + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvBody = position;\n' + motion);
    sh.fragmentShader = fHeader + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${m.userData.weaveC ? `float wv = dot(texture2D(uWeaveC, vNormalMapUv * ${microScale.toFixed(1)}).rgb, vec3(0.333)); diffuseColor.rgb *= mix(0.85, 1.15, clamp(wv * 2.5, 0.0, 1.0));` : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${m.userData.microN ? `{ vec3 md = texture2D(uMicroN, vNormalMapUv * ${microScale.toFixed(1)}).xyz * 2.0 - 1.0; normal = normalize(normal + tbn * vec3(md.xy * 0.42, 0.0)); }` : ''}`)
      .replace('#include <opaque_fragment>', fragment + '\n#include <opaque_fragment>');
  };
  return m;
}

// The round lumps of the cloud, the same list as in tools/rooftop/portraits.py: middle and size.
const LUMPS = [[0.95, 16.75, 1.05, 0.72], [-0.85, 16.7, 1.15, 0.78], [0.05, 17.05, 1.55, 0.76], [0.05, 16.25, 1.35, 0.6], [1.3, 17.05, 0.05, 0.76], [-1.3, 17.1, 0.1, 0.78], [0.62, 17.62, 0.72, 0.76], [-0.62, 17.72, 0.55, 0.8], [1.1, 16.85, -1.1, 0.76], [-1.12, 16.9, -1.05, 0.74], [0.95, 17.75, -0.55, 0.74], [-0.95, 17.85, -0.75, 0.74], [0.1, 18.25, -0.35, 0.78], [0.42, 18.65, -1.15, 0.76], [-0.45, 18.45, -1.45, 0.7], [0.55, 17.95, -1.9, 0.72], [-0.4, 17.45, -1.95, 0.72], [0.35, 16.9, -1.8, 0.64], [0.1, 18.95, -1.95, 0.5], [0.35, 18.75, -2.55, 0.36], [0, 16, 0.2, 0.75], [0.9, 16.1, 0.1, 0.6], [-0.9, 16.1, 0.2, 0.6], [0, 16.1, -0.9, 0.65]];

export function cirrusMaterials(t: Textures): Record<string, THREE.MeshStandardMaterial> {
  // Cinema-grade sunlit cumulus shader with 3D FBM crevice AO, silver-lining rim, and backlit rose underside
  const cloud = shade(new THREE.MeshStandardMaterial({ color: 0xfff9ee, roughness: 1.0, side: THREE.DoubleSide }), `
    // Every spot is lit as if it sat on the round lumps near it, mixed softly, so the lumps show without a line between them.
    vec3 n0 = normalize(normal), o = normalize(vRestN);
    vec3 wob = vBody + (vec3(n3(vBody * 2.6), n3(vBody * 2.6 + 5.0), n3(vBody * 2.6 + 11.0)) - 0.5) * 0.5;
    vec3 sum = vec3(0.0);
    float near = 0.0, best = 0.0;
    ${LUMPS.map(([x, y, z, r]) => `{ vec3 q = wob - vec3(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}); float w = exp(-7.5 * (length(q) - ${r.toFixed(2)})); sum += normalize(q) * w; near += w; best = max(best, w); }`).join('\n    ')}
    float fold = 1.0 - smoothstep(0.38, 0.85, best / near);
    vec3 n = normalize(mix(sum / near, o, 0.25));
    vec3 v = normalize(vViewPosition);
    float ndv = max(0.0, dot(n0, v));
    float rim = pow(1.0 - ndv, 2.1);
    float fluffN = fbm3(vBody * 1.45 + vec3(0.0, -uTime * 0.16, uTime * 0.10));
    float creviceAO = 1.0 - 0.16 * fold;
    // Soft multi-directional cumulus lighting matching bright sky + warm backlit base
    float sun = smoothstep(-0.38, 0.80, n.y * 0.80 + n.z * 0.24 + (vBody.y - 17.05) * 0.20 - fold * 0.25 + (fluffN - 0.5) * 0.12);
    // Two steps of shade with a soft edge, like the drawing.
    sun = 0.55 * smoothstep(0.18, 0.40, sun) + 0.45 * smoothstep(0.48, 0.74, sun);
    vec3 shadowCol = vec3(0.60, 0.585, 0.64);
    vec3 litCol = vec3(0.98, 0.95, 0.88);
    vec3 col = mix(shadowCol, litCol, sun) * creviceAO;
    float baseRose = exp(-pow(abs(vBody.y - 15.88) * 1.45, 2.0)) * (1.0 - smoothstep(0.0, 0.65, n.y));
    float sideRose = smoothstep(0.15, -0.85, n.y) * smoothstep(15.4, 17.6, vBody.y);
    col = mix(col, vec3(0.96, 0.50, 0.60), clamp((baseRose * 0.62 + sideRose * 0.16) * (1.0 - 0.6 * sun), 0.0, 0.6));
    // Soft silver-lining scattering around backlit sunlit crests
    col += vec3(0.32, 0.12, 0.19) * rim * (1.0 - sun * 0.58);
    col += vec3(0.16, 0.15, 0.13) * pow(1.0 - ndv, 1.7) * sun;
    outgoingLight = pow(max(col, vec3(0.0)), vec3(1.85)) + totalEmissiveRadiance;
  `, `
    vRestN = objectNormal;
    transformed.y += 0.05 * sin(position.x * 3.5 + uTime * 1.5) + 0.025 * cos(position.z * 3.8 - uTime * 1.1);
    transformed.z -= 0.09 * sin(1.5 * uTime + position.y * 1.4) * smoothstep(15.8, 18.8, position.y);
  `, 'cirrus-cloud-v11', true);

  const cloudMist = shade(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  }), `
    vec3 n = normalize(normal);
    vec3 v = normalize(vViewPosition);
    float ndv = max(0.0, dot(n, v));
    float puff = fbm3(vBody * 2.1 + vec3(uTime * 0.14, -uTime * 0.22, 0.0));
    float edge = pow(1.0 - ndv, 1.4) * smoothstep(0.0, 0.36, ndv);
    float sun = smoothstep(-0.3, 0.7, n.y + (vBody.y - 16.5) * 0.35);
    vec3 col = mix(vec3(0.95, 0.62, 0.72), vec3(1.08, 1.04, 0.96), sun);
    outgoingLight = col;
    diffuseColor.a = clamp(edge * (0.35 + 0.65 * puff) * 0.24, 0.0, 0.24);
  `, `
    transformed.y += 0.06 * sin(position.x * 3.2 + uTime * 1.6);
    transformed.z -= 0.10 * sin(1.4 * uTime + position.y * 1.35);
  `, 'cirrus-cloud-mist-v4', true);

  const mist = shade(new THREE.MeshStandardMaterial({
    color: 0xff3b8d,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), `
    vec3 fp = vBody * vec3(1.7, 1.5, 1.7) + vec3(0.0, -uTime * 2.6, uTime * 0.6);
    float n1 = fbm3(fp);
    float n2 = fbm3(fp * 2.15 + vec3(4.1, -uTime * 2.5, 1.3));
    float erosion = n1 * 0.85 + n2 * 0.15;
    float alpha = smoothstep(0.40, 0.44, erosion);
    if (alpha < 0.05) discard;
    float core = smoothstep(0.55, 0.78, erosion);
    vec3 col = mix(vec3(0.95, 0.03, 0.24), vec3(1.05, 0.22, 0.48), core);
    outgoingLight = col + totalEmissiveRadiance;
    diffuseColor.a = alpha * 0.92;
  `, `
    transformed.x += 0.08 * sin(position.y * 5.2 - uTime * 3.2 + position.z);
    transformed.z += 0.10 * cos(position.y * 4.4 - uTime * 3.0);
  `, 'cirrus-mist-v4', true);

  // Real unpinched MakeHuman shins with organic 3D FBM dissolve + incandescent magenta burn rim!
  const skinClock = { value: 0 };
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: t.skin,
    normalMap: t.skinN ?? null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.52,
    metalness: 0.0,
    sheen: 0.15,
    sheenColor: new THREE.Color(0xffb5a0),
    side: THREE.DoubleSide,
  });
  skin.userData.clock = skinClock;
  skin.customProgramCacheKey = () => 'cirrus-skin-dissolve-v4';
  skin.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = skinClock;
    sh.vertexShader = 'varying vec3 vBody;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;');
    sh.fragmentShader = 'varying vec3 vBody; uniform float uTime;\n' + NOISE_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dissolveGlow = 0.0;
        if (vBody.y > 0.85 && vBody.y < 4.55 && abs(vBody.x) < 3.1) {
          float n = fbm3(vec3(vBody.x * 2.4, vBody.y * 2.2 - uTime * 1.4, vBody.z * 2.4));
          // Distance from mid-shin gap center (y = 2.65)
          float gap = abs(vBody.y - 2.65) + (n - 0.48) * 1.38;
          if (gap < 1.05) discard;
          dissolveGlow = 1.0 - smoothstep(1.05, 1.48, gap);
        }`)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
        `{
          float nl = dot(geometryNormal, directLight.direction);
          vec3 w = vec3(0.42, 0.17, 0.10);
          vec3 soft = clamp((vec3(nl) + w) / (1.0 + w), 0.0, 1.0);
          soft = soft * soft * (1.0 + 0.5 * w);
          reflectedLight.directDiffuse += mix(vec3(clamp(nl, 0.0, 1.0)), soft, 0.85) * directLight.color * BRDF_Lambert(material.diffuseColor);
        }`,
      ))
      .replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * vec3(0.045, 0.014, 0.010);
        if (dissolveGlow > 0.001) {
          vec3 edgeCol = mix(vec3(0.95, 0.05, 0.28), vec3(1.15, 0.40, 0.62), pow(dissolveGlow, 3.0));
          outgoingLight = mix(outgoingLight, edgeCol, clamp(dissolveGlow * 1.25, 0.0, 1.0));
        }
        #include <opaque_fragment>`);
  };

  const leather = new THREE.MeshPhysicalMaterial({
    color: 0x3b2622,
    roughness: 0.50,
    roughnessMap: t.grainR ?? null,
    normalMap: t.grain,
    normalScale: new THREE.Vector2(0.55, 0.55),
    side: THREE.DoubleSide,
  });

  return {
    cloud,
    cloudWisp: cloud,
    cloudMist,
    mist,
    linen: textile(t, 0xfff5e2, 1.0, 0.48, 0xfff8eb, 'cirrus-linen', 16.0),
    trousers: textile(t, 0x3f4641, 1.0, 0.55, 0x626b64, 'cirrus-trousers', 16.0),
    leather,
    sash: textile(t, 0xb88f68, 1.0, 0.45, 0xd8b48e, 'cirrus-sash', 14.0),
    skin,
  };
}

export function veilMaterials(t: Textures): Record<string, THREE.MeshStandardMaterial> {
  const waistFade = /* glsl */ `
    vec3 n = normalize(normal);
    vec3 v = normalize(vViewPosition);
    float ndv = max(0.0, dot(n, v));
    float smoke = fbm3(vec3(vBody.x * 0.95, vBody.y * 0.85 - uTime * 0.25, vBody.z * 0.95));
    float fineGrain = n3(vBody * 19.0 + vec3(0.0, uTime * 0.2, 0.0)) - 0.5;
    float arch = -0.32 * abs(vBody.x) + (smoke - 0.48) * 0.95 + fineGrain * 0.16;
    float h = vBody.y + arch;

    // Strictly grazing outer silhouette rim on dark velvet hakama (inner pleats stay deeply matte black)
    float silMask = smoothstep(0.70, 0.97, 1.0 - ndv);
    float violetBand = exp(-pow(abs(h - 9.95) * 0.82, 2.0));
    vec3 hakama = vec3(0.005, 0.002, 0.012);
    hakama += vec3(0.22, 0.02, 0.82) * silMask * (0.22 + 0.18 * smoke);
    hakama += vec3(0.32, 0.04, 0.96) * violetBand * (0.55 + 0.45 * smoke);
    hakama += vec3(0.08, 0.01, 0.28) * pow(1.0 - ndv, 2.2) * 0.14;

    float whiteMix = smoothstep(10.05, 11.95, h);
    float greyBuffer = smoothstep(9.55, 10.65, h) * (1.0 - smoothstep(10.85, 12.15, h));
    vec3 kimono = outgoingLight * 0.84 + vec3(0.16, 0.16, 0.17);
    vec3 blended = mix(hakama + totalEmissiveRadiance, kimono, whiteMix);
    blended = mix(blended, vec3(0.22, 0.20, 0.26) + vec3(0.14, 0.04, 0.32) * (1.0 - greyBuffer), greyBuffer * 0.42);
    outgoingLight = blended;
  `;

  const clothBase = textile(t, 0xf2f2f5, 1.0, 0.62, 0x5624a8, 'veil-cloth', 18.0);
  const cloth = shade(clothBase, waistFade, '', 'veil-waist-v3', true);
  const sleeves = textile(t, 0xf3f3f6, 1.0, 0.55, 0xffffff, 'veil-sleeves', 18.0);
  const linenBase = textile(t, 0xf2f2f5, 1.0, 0.58, 0xffffff, 'veil-linen', 18.0);
  const torsoCloth = shade(linenBase, waistFade, '', 'veil-torso-v3', true);

  const mask = shade(new THREE.MeshPhysicalMaterial({
    color: 0x05030b,
    roughness: 0.78,
    metalness: 0.05,
    sheen: 0.45,
    sheenColor: new THREE.Color(0x2d0b6e),
  }), `
    float rim = pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 3.4);
    outgoingLight = vec3(0.004, 0.002, 0.010) + vec3(0.15, 0.01, 0.46) * rim + totalEmissiveRadiance;
  `, '', 'veil-mask-v3', false);

  return {
    linen: torsoCloth,
    sleeves,
    trousers: cloth,
    mask,
    gloves: mask,
    boots: mask,
    skin: mask,
  };
}

export function veilEdges(model: THREE.Group) {
  const legs = model.getObjectByName('trousers') as THREE.SkinnedMesh;
  for (let i = 1; i <= 5; i++) {
    const layer = legs.clone(false);
    layer.name = 'violet' + i;
    const expand = 0.068 * i;
    const m = new THREE.MeshBasicMaterial({
      color: 0x6218ff,
      transparent: true,
      opacity: 0.34 / i,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying vec3 vAuraP; varying vec3 vAuraN; varying vec3 vAuraV;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vAuraP = position;
         transformed += normal * ${expand.toFixed(3)};`,
      ).replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vAuraN = normalize(normalMatrix * normal);
         vec4 auraMv = modelViewMatrix * vec4(transformed, 1.0);
         vAuraV = normalize(-auraMv.xyz);`,
      );
      shader.fragmentShader = 'varying vec3 vAuraP; varying vec3 vAuraN; varying vec3 vAuraV;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float grain = fract(sin(dot(floor(vAuraP.xy * 18.0), vec2(12.9898, 78.233))) * 43758.5453);
         float hFade = 1.0 - smoothstep(10.0, 11.4, vAuraP.y);
         float grazing = smoothstep(0.02, 0.45, abs(dot(normalize(vAuraN), normalize(vAuraV))));
         diffuseColor.a *= hFade * (0.68 + 0.32 * grain) * mix(0.65, 1.0, grazing);
         #include <opaque_fragment>`,
      );
    };
    m.customProgramCacheKey = () => 'violet-v3-' + i;
    layer.material = m;
    layer.castShadow = layer.receiveShadow = false;
    layer.renderOrder = 3;
    model.add(layer);
  }
}
