import * as THREE from 'three';

// Evaluate the colour before the post-processing pass so it also works in the pose viewer.
const fire = `
  vec3 p = vRest;
  float y = p.y-16.44;
  float x = -p.z+.40;
  float t = uClock;
  float rim = pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.);
  float wave = sin(7.*x-3.*y+t*2.)*.032+sin(12.*x+4.*y-2.2*t)*.019;
  float h = y + .075 + wave + .028*sin(15.*x-5.*y+t) + .18*x - .63*x*smoothstep(.12,1.45,y);
  float tip = smoothstep(.5,1.6,y);
  h += tip*.16*sin(4.9*x-3.7*y+t*1.8);
  h -= .22*exp(-pow(abs(x+.38)*1.45,2.))*smoothstep(.2,1.35,y);
  h += (.3+.23*sin(9.*y+2.*t))*smoothstep(.55,1.2,x);
  h -= uEffort*.12;
  vec3 ink = vec3(.058,.037,.08);
  vec3 indigo = vec3(.095,.058,.56);
  vec3 c = mix(ink,indigo,.49*rim+.2*smoothstep(.1,1.,x));
  c = mix(c,indigo,smoothstep(-.47,.01,h));
  c = mix(c,vec3(0.,.26,1.),smoothstep(-.21,.035,h));
  c = mix(c,vec3(.025,.92,1.),smoothstep(-.12,.2,h));
  c = mix(c,vec3(1.,.984,1.),smoothstep(.045,.43,h));
  c = mix(c,vec3(1.,.82,.34),smoothstep(.69,1.16,h));
  c = mix(c,vec3(1.,.11,.055),smoothstep(.97,1.34,h));
  c = mix(c,vec3(.92,.06,.5),smoothstep(1.23,1.56,h));
  c = mix(c,vec3(.085,.04,.18),smoothstep(1.34,1.74,h));
  c = mix(c,vec3(.02,.25,1.),smoothstep(1.89,2.55,h)+.51*rim*tip);
  c = mix(c,vec3(.05,.77,1.),.68*rim*tip);
  c += vec3(.19,.2,.27)*exp(-pow(abs(h-.62)*3.,2.));
  c += rim*vec3(.05,.08,.27);
  c += vec3(.34,.02,.17)*smoothstep(.6,1.3,x)*exp(-pow(abs(y-.12)*3.,2.));
  outgoingLight = pow(max(c,vec3(0.)),vec3(2.2));
`;

const ear = `
  float h = smoothstep(16.12,16.81,vRest.y);
  vec3 col = mix(vec3(.02,.001,.09),vec3(.0,.025,.72),h);
  col += vec3(0.,.52,.63)*pow(h,4.);
  col += vec3(.47,.005,.25)*exp(-pow(abs(vRest.y-16.31)*9.,2.))*(1.-smoothstep(-.11,.11,vRest.z));
  outgoingLight = col;
`;

const lacquer = `
  vec3 n = normalize(normal);
  vec3 v = normalize(vViewPosition);
  vec3 r = reflect(-v,n);
  float edge = pow(1.-max(dot(n,v),0.),3.);
  vec3 col = vec3(.005,.003,.008);
  col += edge*mix(vec3(.14,.013,.035),vec3(.02,.036,.22),smoothstep(-.8,.75,n.x));
  float strip = exp(-pow(abs(r.x-.49)*15.,2.)-pow(abs(r.y-.56)*4.,2.));
  col += vec3(.73,.85,1.)*strip*strip;
  col += vec3(1.,.09,.02)*exp(-pow(abs(r.x+.61)*13.,2.)-pow(abs(r.y-.71)*19.,2.));
  col += vec3(.03,.12,.65)*exp(-pow(abs(r.x-.72)*6.,2.)-pow(abs(r.y-.67)*6.,2.));
  outgoingLight = col + min(outgoingLight*.035,vec3(.02)) + totalEmissiveRadiance;
`;

export function flareMaterials(t: Record<string, THREE.Texture>): Record<string, THREE.MeshStandardMaterial> {
  const clock = { value: 0 };
  const effort = { value: 0 };
  function finish(flame: boolean, isEar = false) {
    const m = new THREE.MeshStandardMaterial({color: 0x100c1a, roughness: .16, metalness: .6});
    m.userData.clock = clock;
    m.userData.effort = effort;
    m.customProgramCacheKey = () => flame ? 'gradient-fire' : isEar ? 'ear' : 'lacquer';
    m.onBeforeCompile = sh => {
      sh.uniforms.uClock = clock;
      sh.uniforms.uEffort = effort;
      const header = 'varying vec3 vRest; uniform float uClock, uEffort;\n';
      sh.vertexShader = header + sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vRest = position;
        ${flame ? `
          float h = position.y-16.6;
          float a = smoothstep(-.22,1.28,h);
          float w = sin(6.9*position.z+3.*h-2.1*uClock+position.x*3.1)
                  + .47*sin(8.*position.x-6.*h+uClock*2.5);
          transformed += a*objectNormal*(.146*w);
          transformed.z += .084*a*sin(4.*h-2.7*uClock);
          float back = smoothstep(.2,.93,-position.z+.39);
          transformed.z -= back*(.34+.14*sin(h*7.-uClock))*smoothstep(-.6,.06,h);
          transformed.y += a*(.09+.16*uEffort);
          transformed.x *= 1.+.11*a;
        ` : ''}
      `);
      sh.fragmentShader = header + sh.fragmentShader.replace('#include <opaque_fragment>',
        (flame ? fire : isEar ? ear : lacquer) + '\n#include <opaque_fragment>');
    };
    return m;
  }
  const suit = finish(false);
  const ears = finish(false, true);
  function cloth(color: number, roughness: number, texture: THREE.Texture) {
    const m = new THREE.MeshStandardMaterial({
      color, roughness, normalMap: texture, normalScale: new THREE.Vector2(.36,.36),
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = sh => {
      sh.uniforms.uClock = clock;
      sh.fragmentShader = 'uniform float uClock;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        float fresnel = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight += fresnel * mix(vec3(.025,.08,.66),vec3(.17,.032,.42),.5+.5*normal.x)
                       * (.62+.13*sin(uClock*3.));
        #include <opaque_fragment>`);
    };
    return m;
  }
  return {
    earL: ears, earR: ears, skin: suit, suit, collar: suit, throat: suit, flame: finish(true),
    boots: cloth(0x0e0c17, .33, t.grain),
    coat: cloth(0x11111b, .52, t.weave),
    belt: cloth(0x0b0912, .24, t.grain),
    lapels: cloth(0x212032, .27, t.grain),
    steel: new THREE.MeshStandardMaterial({ color: 0xb1b7c8, metalness: .79, roughness: .22, side: THREE.DoubleSide }),
  };
}

// Keep the fire anchored to the knuckles. The tips rise even as a wrist turns over.
const glowPlane = new THREE.PlaneGeometry(1, 1);
export function addFire(bones: Record<string, THREE.Bone>, flame: THREE.MeshStandardMaterial) {
  for (const [part, side] of [['head', 0], ['handR', -1], ['handL', 1]] as const) {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { clock: flame.userData.clock, effort: flame.userData.effort, side: { value: side } },
      vertexShader: `
        uniform float side, effort;
        varying vec2 p;
        void main(){
          p = position.xy * 2.;
          vec4 center = modelViewMatrix[3];
          center.xy += p * (side == 0. ? 2.38 : 1.96 + .3*effort);
          center.z += side == 0. ? .28 : .52;
          gl_Position = projectionMatrix*center;
        }`,
      fragmentShader: `
        uniform float clock, effort, side;
        varying vec2 p;
        float bell(float x) {return exp(-x*x);}
        void main(){
          float t = clock * 4. + side*1.83;
          float radius = length(p);
          float edge = 1. - smoothstep(.69,.99,radius);
          vec3 color;
          float opacity;
          if(side == 0.) {
            float r = length(p*vec2(1.,.91))+.036*sin(10.*p.y+t)+.034*sin(12.*p.x-t);
            float glow = bell(r*2.31)*(.88+.12*sin(t)+.15*effort);
            opacity = glow;
            color = mix(vec3(.015,.24,1.),vec3(.35,.05,1.),smoothstep(-.1,.52,p.y));
          } else {
            float y = max(p.y,0.);
            float wave = sin(13.*y-t*1.9)*.048 + sin(6.*y-t)*.085;
            float d = length(vec2(p.x-wave*y,p.y*.82));
            color = vec3(.009,.043,.82)*bell(d*2.88);
            float ring = bell((d-.207-.024*sin(7.*atan(p.y,p.x)-t))*24.);
            color += vec3(.09,.52,1.12)*ring*.74;
            for(int i=0;i<3;i++) {
              float k = float(i)-1.;
              float h = .85-.17*abs(k)+.11*sin(t+3.*k);
              float x = p.x-wave*(.4+y)-k*(.24-.085*y)+.048*sin(t+5.*k-12.*y);
              float u = clamp(y/h,0.,1.);
              float tongue = bell(x/(.108*(1.-u)+.008))*(1.-smoothstep(.64,1.,u));
              vec3 tint = mix(vec3(.27,.85,1.3),vec3(.04,.09,1.),u);
              tint = mix(tint,vec3(1.,.045,.29),smoothstep(.53,.84,u));
              color += tint*tongue*smoothstep(-.13,.18,p.y)*1.75;
            }
            for(int i=0;i<6;i++) {
              float k = float(i);
              float u = fract(.29*t+.38*k);
              vec2 q = p-vec2(.37*sin(36.*k+u*2.),-.13+u*1.03);
              color += vec3(.23,.65,1.)*bell(length(q*vec2(64.,28.)))*sin(u*3.14159);
            }
            opacity = min(.94, max(color.r,max(color.g,color.b))*.78);
            opacity *= .48+.52*smoothstep(.12,.24,d);
          }
          gl_FragColor = vec4(color,edge*opacity);
          #include <colorspace_fragment>
        }`,
    });
    const halo = new THREE.Mesh(glowPlane, material);
    halo.frustumCulled = false;
    halo.position.set(.34*side, side ? -.47 : 1.41, side ? .72 : -.39);
    bones[part].add(halo);
  }
}
