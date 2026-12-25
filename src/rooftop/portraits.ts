import * as THREE from 'three';

type Textures = Record<string, THREE.Texture>;
const material = (color: number, roughness: number, extras: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide, ...extras });

function fabric(t: Textures, color: number) {
  return material(color, .86, { normalMap: t.weave, normalScale: new THREE.Vector2(.38,.38) });
}

// Shade by height on the unposed body so the gradients stay sewn into the cloth during a flip.
function shade(m: THREE.MeshStandardMaterial, fragment: string, motion = '') {
  const clock = {value: 0};
  m.userData.clock = clock;
  m.customProgramCacheKey = () => fragment + motion;
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = clock;
    const header = 'varying vec3 vBody; uniform float uTime;\n';
    sh.vertexShader = header + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvBody = position;\n' + motion);
    sh.fragmentShader = header + sh.fragmentShader.replace('#include <opaque_fragment>',
      fragment + '\n#include <opaque_fragment>');
  };
  return m;
}

export function cirrusMaterials(t: Textures) {
  const cloud = shade(material(0xfff9ee, 1), `
    float sun = smoothstep(15.36,18.25,vBody.y+.4*normal.y);
    vec3 fluff = mix(vec3(.56,.32,.38), vec3(1.47,1.4,1.24),sun);
    fluff += vec3(.52,.008,.09)*exp(-pow(abs(vBody.y-15.76)*3.,2.));
    outgoingLight = fluff*(.8+.31*normal.y)+min(outgoingLight*.19,vec3(.46));
  `, `
    transformed.y += .072*sin(position.x*4.+uTime*1.8)+.035*cos(position.z*4.-uTime);
    transformed.z -= .13*sin(1.7*uTime+position.y*1.6);
  `);
  const mist = shade(material(0xf63683,.6), `
    outgoingLight = mix(vec3(.84,.014,.19), vec3(1.6,.31,.75),.5+.5*sin(7.*vBody.y-4.*uTime));
  `, `
    transformed.x += .13*sin(position.y*5.-uTime*3.+position.z);
    transformed.z += .16*cos(position.y*4.-uTime*3.);
  `);
  return {
    cloud, mist, linen: fabric(t,0xfff5df), trousers: fabric(t,0x484f49),
    leather: material(0x382524,.48,{normalMap:t.grain}), sash: fabric(t,0xb68d69),
    skin: material(0xe7b6a4,.52,{map:t.skin,bumpMap:t.skin,bumpScale:.01}),
  };
}

export function veilMaterials(t: Textures) {
  const fade = `
    float h = vBody.y+.37*sin(7.*vBody.x+sin(3.*vBody.y+uTime))+.18*cos(6.*vBody.z);
    float rim = pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.);
    float violet = exp(-pow(abs(h-10.24)*.94,2.));
    vec3 ink = vec3(.004,.0006,.012)+vec3(.12,.003,.69)*(rim+.43*violet);
    ink += vec3(.17,.012,.76)*violet*(.5+rim);
    outgoingLight = mix(ink+totalEmissiveRadiance, .54*outgoingLight+vec3(.46),smoothstep(10.15,11.57,h));
  `;
  const cloth = shade(fabric(t,0xffffff),fade);
  const mask = shade(material(0x080313,.91),`
    float rim = pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
    outgoingLight = vec3(.003,.0003,.008)+vec3(.075,.001,.24)*rim+totalEmissiveRadiance;
  `);
  const sleeves = shade(fabric(t,0xffffff),'outgoingLight = .48*outgoingLight+vec3(.52);');
  return { linen: cloth, sleeves, trousers: cloth, mask, gloves: mask, boots: mask, skin: mask };
}

// Thin translucent layers soften the outside edge without blurring the stage behind it.
export function veilEdges(model: THREE.Group) {
  const legs = model.getObjectByName('trousers') as THREE.SkinnedMesh;
  for (let i = 1; i <= 5; i++) {
    const layer = legs.clone(false);
    layer.name = 'violet' + i;
    const m = new THREE.MeshBasicMaterial({
      color: 0x5913ff, transparent: true, opacity: .29 / i, side: THREE.BackSide,
      depthWrite: false, toneMapped: false,
    });
    m.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normal * ' + (.076*i).toFixed(3) + ';');
    };
    m.customProgramCacheKey = () => 'violet' + i;
    layer.material = m;
    layer.castShadow = layer.receiveShadow = false;
    model.add(layer);
  }
}
