import * as THREE from 'three';

// Shared 3D value noise / FBM helper for organic billowing fire tongues (zero horizontal stripes).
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
    p = p * 2.07 + vec3(1.7, 9.2, 4.3);
    a *= 0.48;
  }
  return v;
}
`;

// Real anatomical MakeHuman faceless head/ears/neck melting seamlessly into the cyan-to-white fire brow.
const OBSIDIAN_HEAD_FRAG = /* glsl */ `
  vec3 n = normalize(normal);
  vec3 v = normalize(vViewPosition);
  vec3 r = reflect(-v, n);
  float ndv = max(0.0, dot(n, v));
  float rim = pow(1.0 - ndv, 2.2);
  float sharpRim = pow(1.0 - ndv, 4.2);
  float t = uClock;
  float y = vRest.y - 16.44;
  float backX = -vRest.z + 0.42;

  // Match FIRE_FRAG turbulence & height formula so head->flame brow blend has zero visible seam!
  vec3 flow = vec3(vRest.x * 2.2, y * 1.75 - t * 1.95, backX * 2.15 + t * 0.55);
  float warp = fbm3(flow + vec3(0.0, 2.1, 0.0));
  float turb = fbm3(flow * 1.38 + vec3(warp * 1.35, -t * 0.95, warp * 0.9));
  float curve = 0.14 * backX - 0.52 * backX * smoothstep(0.12, 1.45, y);
  float h = y + curve + (turb - 0.42) * 0.45 - uEffort * 0.12;

  vec3 col = vec3(0.008, 0.006, 0.020);
  float glossStrip = exp(-pow(abs(r.x - 0.44) * 14.0, 2.0) - pow(abs(r.y - 0.40) * 3.8, 2.0));
  col += glossStrip * vec3(0.30, 0.48, 0.95) * 0.52 * (1.0 - smoothstep(-0.45, -0.10, h));
  // Subtle fiery red bounce under the chin from the collar rim
  col += vec3(0.55, 0.06, 0.08) * smoothstep(15.65, 15.10, vRest.y) * rim * 0.72;
  // Seamless transition matching FIRE_FRAG: obsidian -> indigo -> cobalt -> cyan -> incandescent white at brow
  col = mix(col, vec3(0.03, 0.04, 0.46), smoothstep(-0.62, -0.20, h));
  col = mix(col, vec3(0.01, 0.24, 1.00), smoothstep(-0.42, -0.02, h));
  col = mix(col, vec3(0.04, 0.90, 1.00), smoothstep(-0.18, 0.14, h));
  col = mix(col, vec3(1.00, 0.98, 0.94), smoothstep(0.00, 0.28, h));
  // Above the brow the skin burns with the very same fire as the flame over it, so no edge shows where they meet.
  col = mix(col, fireAt(vRest, 1.0), smoothstep(-0.16, 0.10, h));
  // Warm rose/magenta bounce along the back of the ear and nape
  float earBack = smoothstep(0.58, 0.82, abs(vRest.x)) * smoothstep(0.18, -0.35, vRest.z);
  col += vec3(0.68, 0.06, 0.36) * earBack * smoothstep(15.55, 16.35, vRest.y) * (0.55 + 0.45 * rim);
  col += (rim * vec3(0.08, 0.16, 0.62) + sharpRim * vec3(0.10, 0.48, 0.92)) * (1.0 - smoothstep(-0.1, 0.2, h));
  outgoingLight = pow(max(col, vec3(0.0)), vec3(2.15)) + totalEmissiveRadiance;
`;

// Volumetric billowing fire crown emerging seamlessly out of the obsidian brow & scalp.
const FIRE_FN = /* glsl */ `
vec3 fireAt(vec3 p, float ndv) {
  float t = uClock;
  float y = p.y - 16.44;
  float backX = -p.z + 0.42;
  float rim = pow(1.0 - ndv, 2.1);

  vec3 flow = vec3(p.x * 2.2, y * 1.75 - t * 1.95, backX * 2.15 + t * 0.55);
  float warp = fbm3(flow + vec3(0.0, 2.1, 0.0));
  float turb = fbm3(flow * 1.38 + vec3(warp * 1.35, -t * 0.95, warp * 0.9));
  float licks = fbm3(vec3(p.x * 4.4, y * 2.9 - t * 3.2, backX * 4.1 + 1.4));

  float curve = 0.14 * backX - 0.52 * backX * smoothstep(0.12, 1.45, y);
  float h = y + curve + (turb - 0.42) * (0.45 + 0.55 * smoothstep(-0.1, 1.25, y))
          + (licks - 0.5) * 0.30 * smoothstep(0.08, 1.4, y)
          - uEffort * 0.12;

  // Velvet midnight-cobalt base -> electric cyan -> creamy white-gold incandescent core -> vermilion tongues -> magenta -> deep blue crest
  vec3 col = vec3(0.02, 0.03, 0.36);
  col = mix(col, vec3(0.01, 0.24, 1.00), smoothstep(-0.42, -0.02, h));
  col = mix(col, vec3(0.04, 0.90, 1.00), smoothstep(-0.18, 0.16, h));
  float core = smoothstep(0.00, 0.34, h) * (1.0 - smoothstep(0.74 + 0.20 * turb, 1.22 + 0.22 * licks, h));
  vec3 coreCol = mix(vec3(1.00, 0.98, 0.94), vec3(1.00, 0.92, 0.68), smoothstep(0.32, 0.88, h));
  col = mix(col, coreCol * (1.08 + 0.18 * turb), core);

  float warmZone = smoothstep(0.56, 0.90, h + (licks - 0.5) * 0.24) * (1.0 - smoothstep(1.18, 1.56, h));
  vec3 warmCol = mix(vec3(1.00, 0.72, 0.16), vec3(1.00, 0.16, 0.05), smoothstep(0.66, 1.28, h));
  col = mix(col, warmCol * (1.05 + 0.25 * licks), warmZone * 0.96);

  float magBand = smoothstep(1.04, 1.32, h + (turb - 0.5) * 0.18) * (1.0 - smoothstep(1.42, 1.72, h));
  col = mix(col, vec3(0.95, 0.07, 0.50), magBand * 0.94);

  // The round lobes at the edge of the fire: near-black blue inside, a bright blue line around them, as in the picture.
  float out1 = length(vec3(y - 0.62, (backX - 0.52) * 0.92, max(abs(p.x) - 0.35, 0.0) * 1.25)) + (turb - 0.45) * 0.34;
  float lobes = smoothstep(1.06, 1.46, out1) * smoothstep(0.75, 1.25, y + max(backX - 0.4, 0.0));
  // A tongue of red and yellow runs into the foot of each lobe.
  float foot = smoothstep(0.86, 1.10, out1) * (1.0 - smoothstep(1.20, 1.46, out1)) * smoothstep(0.65, 1.1, y + max(backX - 0.4, 0.0));
  col = mix(col, mix(vec3(1.00, 0.52, 0.10), vec3(1.00, 0.10, 0.16), smoothstep(0.95, 1.28, out1 + (licks - 0.5) * 0.3)), foot * 0.92);
  float crest = max(smoothstep(1.24, 1.60, h) * 0.6, lobes);
  float edge = pow(1.0 - ndv, 1.7);
  vec3 crestCol = mix(vec3(0.02, 0.03, 0.34), vec3(0.03, 0.40, 1.12), smoothstep(0.04, 0.55, edge));
  // Streaks of orange run up into the lobes.
  float streak = smoothstep(0.60, 0.74, fbm3(vec3(p.x * 3.6, y * 1.5 - t * 1.7, backX * 3.4))) * (1.0 - smoothstep(1.35, 1.95, out1));
  crestCol = mix(crestCol, vec3(1.00, 0.34, 0.12), streak * 0.85);
  col = mix(col, crestCol, crest);

  col += vec3(0.08, 0.66, 1.00) * rim * smoothstep(0.15, 1.15, y) * (0.45 + 0.45 * turb) * (1.0 - 0.75 * lobes);
  float napeGlow = exp(-pow(abs(y - 0.08) * 2.0, 2.0)) * smoothstep(0.28, 1.05, backX);
  col += vec3(0.62, 0.08, 0.36) * napeGlow * (0.45 + 0.45 * turb);
  return col;
}
`;
const FIRE_FRAG = /* glsl */ `
  vec3 col = fireAt(vRest, max(0.0, dot(normalize(normal), normalize(vViewPosition))));
  outgoingLight = pow(max(col, vec3(0.0)), vec3(2.15)) + totalEmissiveRadiance;
`;

// Deep glossy lacquered turtleneck catching crisp narrow red/cyan studio specular strips
const LACQUER_FRAG = /* glsl */ `
  vec3 n = normalize(normal);
  vec3 v = normalize(vViewPosition);
  vec3 r = reflect(-v, n);
  float ndv = max(dot(n, v), 0.0);
  float edge = pow(1.0 - ndv, 3.0);
  float tightEdge = pow(1.0 - ndv, 5.0);
  vec3 col = vec3(0.004, 0.003, 0.008);
  col += edge * mix(vec3(0.18, 0.015, 0.045), vec3(0.025, 0.06, 0.34), smoothstep(-0.7, 0.7, n.x));
  float strip = exp(-pow(abs(r.x - 0.42) * 18.0, 2.0) - pow(abs(r.y - 0.48) * 3.4, 2.0));
  col += vec3(0.76, 0.88, 1.0) * strip * strip * 1.15;
  col += vec3(1.0, 0.12, 0.03) * exp(-pow(abs(r.x + 0.56) * 14.0, 2.0) - pow(abs(r.y - 0.68) * 16.0, 2.0)) * 0.85;
  float topLip = smoothstep(15.20, 15.38, vRest.y);
  col += vec3(0.12, 0.52, 0.92) * topLip * edge * 0.75;
  col += vec3(0.95, 0.12, 0.06) * topLip * tightEdge * 0.9;
  outgoingLight = col + min(outgoingLight * 0.08, vec3(0.05)) + totalEmissiveRadiance;
`;

export function flareMaterials(t: Record<string, THREE.Texture>): Record<string, THREE.MeshStandardMaterial> {
  const clock = { value: 0 };
  const effort = { value: 0 };

  function finish(mode: 'flame' | 'head' | 'lacquer') {
    const isFlame = mode === 'flame';
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x050409,
      roughness: mode === 'lacquer' ? 0.12 : mode === 'head' ? 0.11 : 0.18,
      metalness: mode === 'lacquer' ? 0.25 : 0.35,
      clearcoat: mode === 'flame' ? 0.0 : 1.0,
      clearcoatRoughness: mode === 'head' ? 0.08 : 0.06,
    });
    m.userData.clock = clock;
    m.userData.effort = effort;
    m.customProgramCacheKey = () => 'flare-v6-' + mode;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uClock = clock;
      sh.uniforms.uEffort = effort;
      const vHeader = 'varying vec3 vRest; uniform float uClock, uEffort;\n';
      const fHeader = 'varying vec3 vRest; uniform float uClock, uEffort;\n' + ((isFlame || mode === 'head') ? NOISE_GLSL + FIRE_FN : '');
      sh.vertexShader = vHeader + sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vRest = position;
        ${isFlame ? `
          float fh = position.y - 16.50;
          float amp = smoothstep(-0.15, 1.35, fh);
          float w = sin(5.6 * position.z + 2.8 * fh - 2.3 * uClock + position.x * 2.9)
                  + 0.42 * sin(7.4 * position.x - 5.2 * fh + uClock * 2.7);
          transformed += amp * objectNormal * (0.085 * w);
          transformed.z += 0.06 * amp * sin(3.8 * fh - 2.6 * uClock);
          float sweep = smoothstep(0.18, 0.92, -position.z + 0.39);
          transformed.z -= sweep * (0.22 + 0.09 * sin(fh * 6.0 - uClock * 1.4)) * smoothstep(-0.4, 0.18, fh);
          transformed.y += amp * (0.06 + 0.18 * uEffort);
        ` : ''}
      `);
      const body = mode === 'flame' ? FIRE_FRAG : mode === 'head' ? OBSIDIAN_HEAD_FRAG : LACQUER_FRAG;
      sh.fragmentShader = fHeader + sh.fragmentShader.replace('#include <opaque_fragment>', body + '\n#include <opaque_fragment>');
    };
    return m;
  }

  function auraShell() {
    const m = new THREE.MeshStandardMaterial({
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    m.userData.clock = clock;
    m.userData.effort = effort;
    m.customProgramCacheKey = () => 'flare-shell-v4';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uClock = clock;
      sh.uniforms.uEffort = effort;
      const vHeader = 'varying vec3 vRest; uniform float uClock, uEffort;\n';
      const fHeader = 'varying vec3 vRest; uniform float uClock, uEffort;\n' + NOISE_GLSL;
      sh.vertexShader = vHeader + sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vRest = position;
        float fh = position.y - 16.50;
        float amp = smoothstep(-0.1, 1.35, fh);
        float w = sin(4.8 * position.z + 2.4 * fh - 2.0 * uClock + position.x * 2.5);
        transformed += amp * objectNormal * (0.075 * w);
        transformed.y += amp * (0.06 + 0.20 * uEffort);
      `);
      sh.fragmentShader = fHeader + sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 n = normalize(normal);
        vec3 v = normalize(vViewPosition);
        float ndv = max(0.0, dot(n, v));
        float y = vRest.y - 16.40;
        float backX = -vRest.z + 0.42;
        vec3 fp = vec3(vRest.x * 2.2, y * 1.9 - uClock * 2.4, backX * 2.2);
        float turb = fbm3(fp);
        float edge = pow(1.0 - ndv, 1.55) * smoothstep(0.0, 0.48, ndv);
        float hFade = smoothstep(-0.45, 0.22, y + (turb - 0.5) * 0.25);
        float alpha = edge * hFade * (0.45 + 0.55 * turb) * 0.36 * (1.0 + 0.30 * uEffort);
        vec3 col = mix(vec3(0.04, 0.48, 1.00), vec3(0.18, 0.26, 1.00), smoothstep(0.0, 0.8, y));
        col = mix(col, vec3(0.40, 0.24, 1.00), smoothstep(1.2, 2.3, y) * (0.35 + 0.35 * turb));
        outgoingLight = col * (1.10 + 0.30 * uEffort);
        diffuseColor.a = clamp(alpha, 0.0, 0.36);
        #include <opaque_fragment>
      `);
    };
    return m;
  }

  // Deep matte tailored wool with baked 1024x1024 coat PBR maps (normal + ORM) + Blaze-grade micro-weave at uv * 14
  function tailoredWool(color: number, roughness: number, sheen: number, sheenColor: number) {
    const m = new THREE.MeshPhysicalMaterial({
      color,
      roughness,
      normalMap: t.coatN ?? t.weave,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: t.coatOrm ?? t.weaveR ?? null,
      aoMap: t.coatOrm ?? null,
      aoMapIntensity: 1.25,
      metalness: 0.02,
      sheen,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(sheenColor),
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uClock = clock;
      if (t.weave) sh.uniforms.uMicroN = { value: t.weave };
      if (t.weaveC) sh.uniforms.uWeaveC = { value: t.weaveC };
      sh.fragmentShader = 'uniform float uClock;\n'
        + (t.weave ? 'uniform sampler2D uMicroN;\n' : '')
        + (t.weaveC ? 'uniform sampler2D uWeaveC;\n' : '')
        + sh.fragmentShader
          .replace('#include <map_fragment>', `#include <map_fragment>
            ${t.weaveC ? 'float wv = dot(texture2D(uWeaveC, vNormalMapUv * 14.0).rgb, vec3(0.333)); diffuseColor.rgb *= mix(0.84, 1.18, clamp(wv * 2.5, 0.0, 1.0));' : ''}`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            ${t.weave ? '{ vec3 md = texture2D(uMicroN, vNormalMapUv * 14.0).xyz * 2.0 - 1.0; normal = normalize(normal + tbn * vec3(md.xy * 0.45, 0.0)); }' : ''}`)
          .replace('#include <opaque_fragment>', `
            float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.4);
            outgoingLight += fres * mix(vec3(0.03, 0.10, 0.55), vec3(0.14, 0.04, 0.34), 0.5 + 0.5 * normal.x)
                           * (0.55 + 0.12 * sin(uClock * 3.0));
            #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `flare-wool-v3-${color}-${sheen}`;
    return m;
  }

  function leather(color: number, roughness: number, clearcoat: number) {
    return new THREE.MeshPhysicalMaterial({
      color,
      roughness,
      roughnessMap: t.grainR ?? null,
      normalMap: t.grain,
      normalScale: new THREE.Vector2(0.65, 0.65),
      metalness: 0.05,
      clearcoat,
      clearcoatRoughness: 0.28,
      side: THREE.DoubleSide,
    });
  }

  const suit = finish('lacquer');
  return {
    obsidianHead: finish('head'),
    skin: suit,
    suit,
    collar: suit,
    flame: finish('flame'),
    flameShell1: auraShell(),
    boots: leather(0x09090e, 0.52, 0.38),
    coat: tailoredWool(0x0d0e14, 1.0, 0.55, 0x26324d),
    belt: leather(0x09090e, 0.48, 0.42),
    lapels: tailoredWool(0x0b0c12, 0.90, 0.42, 0x26324d),
    steel: new THREE.MeshPhysicalMaterial({
      color: 0xbec5d6,
      metalness: 0.88,
      roughness: 0.20,
      clearcoat: 0.3,
      side: THREE.DoubleSide,
    }),
  };
}

/** The second player's colors: red and blue trade places in the finished picture of these materials. */
export function swapColors(mats: Record<string, THREE.Material>): void {
  for (const [name, m] of Object.entries(mats)) {
    if (name === 'skin' || m.userData.swapped) continue;
    m.userData.swapped = true;
    const first = m.onBeforeCompile.bind(m);
    const key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (sh, gl) => {
      first(sh, gl);
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = outgoingLight.bgr;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => key() + '-swap';
  }
}

// Keep the fire anchored to the knuckles and head. Tips rise upward even when wrists rotate.
const glowPlane = new THREE.PlaneGeometry(1, 1);
export function addFire(bones: Record<string, THREE.Bone>, flame: THREE.MeshStandardMaterial, swap = false) {
  for (const [part, side] of [['head', 0], ['handR', -1], ['handL', 1]] as const) {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // A fighter who faces left is drawn mirrored, which turns this card around.
      side: THREE.DoubleSide,
      uniforms: { clock: flame.userData.clock, effort: flame.userData.effort, side: { value: side } },
      vertexShader: /* glsl */ `
        uniform float side, effort;
        varying vec2 p;
        void main() {
          p = position.xy * 2.0;
          vec4 center = modelViewMatrix[3];
          float scale = side == 0.0 ? (2.68 + 0.25 * effort) : (2.15 + 0.48 * effort);
          center.xy += p * scale;
          // The head's glow stands behind the whole head, or it would cut through the fire.
          center.z += side == 0.0 ? -3.2 : 0.48;
          gl_Position = projectionMatrix * center;
        }`,
      fragmentShader: /* glsl */ `
        uniform float clock, effort, side;
        varying vec2 p;
        float bell(float x) { return exp(-x * x); }
        float h21(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 q) {
          vec2 i = floor(q), f = fract(q);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y);
        }
        void main() {
          float t = clock * 4.4 + side * 1.93;
          float radius = length(p);
          float edge = 1.0 - smoothstep(0.68, 0.99, radius);
          vec3 color;
          float opacity;
          if (side == 0.0) {
            float n = n2(p * 3.8 + vec2(0.0, -t * 0.45));
            float r = length(p * vec2(1.02, 0.88)) + (n - 0.5) * 0.14;
            float glow = bell(r * 2.25) * (0.78 + 0.18 * sin(t * 0.9) + 0.24 * effort);
            opacity = glow * 0.82;
            color = mix(vec3(0.02, 0.36, 1.0), vec3(0.48, 0.06, 0.98), smoothstep(-0.08, 0.58, p.y));
            color = mix(color, vec3(0.95, 0.28, 0.62), smoothstep(0.28, 0.72, p.y) * n * 0.55);
          } else {
            float y = max(p.y, 0.0);
            float n = n2(vec2(p.x * 4.2, p.y * 3.5 - t * 1.15));
            float wave = sin(12.0 * y - t * 2.0) * 0.052 + sin(5.5 * y - t) * 0.088;
            float d = length(vec2(p.x - wave * y, p.y * 0.80));
            color = vec3(0.015, 0.08, 0.96) * bell(d * 2.65);
            float ring = bell((d - 0.19 - 0.028 * sin(7.0 * atan(p.y, p.x) - t)) * 22.0);
            color += vec3(0.45, 0.90, 1.35) * ring * 0.92;
            for (int i = 0; i < 5; i++) {
              float k = float(i) - 2.0;
              float h = (0.86 - 0.11 * abs(k) + 0.14 * sin(t * 1.15 + 2.7 * k)) * (1.0 + 0.18 * effort);
              float x = p.x - wave * (0.45 + y) - k * (0.14 - 0.055 * y) + 0.045 * sin(t + 4.3 * k - 11.0 * y);
              float u = clamp(y / h, 0.0, 1.0);
              float tongue = bell(x / (0.095 * (1.0 - u) + 0.008)) * (1.0 - smoothstep(0.58, 1.0, u));
              vec3 tint = mix(vec3(0.85, 0.98, 1.35), vec3(0.04, 0.36, 1.18), smoothstep(0.05, 0.42, u));
              tint = mix(tint, vec3(1.0, 0.08, 0.42), smoothstep(0.52, 0.86, u));
              color += tint * tongue * smoothstep(-0.12, 0.16, p.y) * (1.15 + 0.45 * n);
            }
            for (int i = 0; i < 8; i++) {
              float k = float(i);
              float u = fract(0.28 * t + 0.37 * k);
              vec2 q = p - vec2(0.38 * sin(31.0 * k + u * 2.2), -0.10 + u * 1.08);
              color += mix(vec3(0.35, 0.85, 1.3), vec3(1.0, 0.25, 0.65), u) * bell(length(q * vec2(62.0, 26.0))) * sin(u * 3.14159);
            }
            opacity = min(0.95, max(color.r, max(color.g, color.b)) * 0.80);
            opacity *= 0.42 + 0.58 * smoothstep(0.10, 0.23, d);
          }
          gl_FragColor = vec4(${swap ? 'color.bgr' : 'color'}, edge * opacity);
          #include <colorspace_fragment>
        }`,
    });
    const halo = new THREE.Mesh(glowPlane, material);
    halo.frustumCulled = false;
    halo.renderOrder = 5;
    halo.position.set(0.34 * side, side ? -0.47 : 1.42, side ? 0.72 : -0.39);
    bones[part].add(halo);
  }
}
