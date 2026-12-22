// Dev page: freezes fighters in chosen poses so the 3D models can be checked by eye.
// http://localhost:5199/viewer.html                         all four fighters standing
// ?move=fsmash&frame=13                                     all four on one frame of a move
// ?char=kestrel&move=fsmash&every=6                         one fighter, a row of frames
// ?move=anim:run&frame=8                                    a looping animation instead of a move
import * as THREE from 'three';
import { ROSTER, charById } from '../characters/index.ts';
import { defaultAnims } from '../sim/anims.ts';
import { Fighter } from '../sim/fighter.ts';
import { basePose, compileAnim, computeJoints, sampleAnim } from '../sim/rig.ts';
import type { AnimDef, AnimId } from '../sim/types.ts';
import { FighterView } from '../render3d/fighter-view.ts';
import { flatLights, flatMat, flatRenderer, setLook, skyLight } from '../render3d/flat.ts';

const q = new URLSearchParams(location.search);
// ?look=flat shows the flat look. Bodies read the look when they are built, so set it first.
if (q.get('look') === 'flat') setLook('flat');
else setLook('real');
const what = q.get('move') ?? 'anim:idle';
const one = q.get('char');
const every = Number(q.get('every') ?? 6);
const frame0 = Number(q.get('frame') ?? 0);
/** Focus on one slot (index) up close. */
const focus = q.get('focus');
/** Close-up zoom (1 = whole body, 4 = head). */
const zoom = Number(q.get('zoom') ?? 1);
/** Height the close-up looks at. */
const lookY = Number(q.get('y') ?? 10);

interface Slot { f: Fighter; view: FighterView; fr: number }
const slots: Slot[] = [];

function poseAt(f: Fighter, fr: number): void {
  const ch = f.char;
  const mv = what.startsWith('anim:') ? null : ch.moves[what];
  let anim: AnimDef;
  if (mv) anim = mv.anim;
  else {
    const id = what.slice(5) as AnimId;
    anim = ch.anims[id] ?? defaultAnims(ch)[id];
  }
  const pose = sampleAnim(compileAnim(ch.rig, anim, basePose(ch.rig)), fr);
  f.pose = f.display = pose;
  f.joints = computeJoints(ch.rig, pose);
  f.state = mv ? 'attack' : 'idle';
  f.move = mv ?? null;
  f.mf = fr;
}

const chars = one ? [one] : ROSTER.map((c) => c.id);
let x = 0;
if (one) {
  const ch = charById(one);
  const mv = ch.moves[what];
  const len = mv ? mv.len : 48;
  for (let fr = mv ? 1 : 0; fr <= len; fr += every) {
    const f = new Fighter(0, ch, { palette: Number(q.get('pal') ?? 0), team: 0, stocks: 1, cpuLevel: 0, name: 'x' });
    f.spawn(x, 0, 1);
    slots.push({ f, view: new FighterView(f), fr });
    x += 22;
  }
} else {
  for (const id of chars) {
    const f = new Fighter(0, charById(id), { palette: Number(q.get('pal') ?? 0), team: 0, stocks: 1, cpuLevel: 0, name: 'x' });
    f.spawn(x, 0, 1);
    slots.push({ f, view: new FighterView(f), fr: frame0 });
    x += 26;
  }
}

const gl = new THREE.WebGLRenderer({ antialias: true });
gl.shadowMap.type = THREE.PCFShadowMap;
flatRenderer(gl);
gl.shadowMap.enabled = true;
document.body.appendChild(gl.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a2a38');
const sun = flatLights(scene);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: x + 40, top: 60, bottom: -20, near: 10, far: 500 });
sun.shadow.normalBias = 0.4;
sun.shadow.radius = 3.5;
skyLight(gl, scene);
const floor = new THREE.Mesh(new THREE.BoxGeometry(x + 40, 1, 30), flatMat(0x55556a, 0, 'stone'));
floor.receiveShadow = true;
floor.position.set(x / 2 - 13, -0.5, 0);
scene.add(floor);
for (const s of slots) scene.add(s.view.root);
const cam = new THREE.PerspectiveCamera(24, 1, 5, 4000);

function draw(): void {
  const w = innerWidth;
  const h = innerHeight;
  gl.setPixelRatio(devicePixelRatio);
  gl.setSize(w, h);
  cam.aspect = w / h;
  const t = Math.tan((12 * Math.PI) / 180);
  if (focus !== null) {
    const s = slots[Number(focus)];
    const cx = s ? s.f.x : 0;
    cam.position.set(cx, lookY, 26 / 2 / t / zoom);
    cam.lookAt(cx, lookY, 0);
  } else {
    const halfW = x / 2 + 4;
    const dist = Math.max(halfW / cam.aspect, 12) / t;
    cam.position.set(x / 2 - 13, 10, dist);
    cam.lookAt(x / 2 - 13, 9, 0);
  }
  cam.updateProjectionMatrix();
  for (const s of slots) {
    poseAt(s.f, s.fr);
    s.view.update(0);
  }
  gl.render(scene, cam);
  requestAnimationFrame(draw);
}
draw();
