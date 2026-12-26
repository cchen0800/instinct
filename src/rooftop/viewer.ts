// Dev page: freezes the rooftop fighter in chosen poses, with the game's own skeleton and hit circles
// drawn on top, so a fist or foot that misses its hit area shows at once.
//   rooftop-viewer.html?move=fsmash&every=3          a row of frames of one move
//   rooftop-viewer.html?move=anim:run&frames=0,6,12  chosen frames of a looping movement
//   &even=c06010   plain studio light on a background of that color, to compare a body with its picture
//   &over=1 overlay   &pal=1 second outfit   &face=-1 facing left   &yaw=40 orbit   &zoom=3&y=12 close-up
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { charById } from '../characters/index.ts';
import { BLAZE } from '../characters/blaze.ts';
import { defaultAnims } from '../sim/anims.ts';
import { Fighter } from '../sim/fighter.ts';
import { type Joints, basePose, compileAnim, computeJoints, sampleAnim } from '../sim/rig.ts';
import type { AnimId } from '../sim/types.ts';
import { PocketBody } from '../render3d/pocket-body.ts';
import { HumanBody, loadHuman, modelIds } from './human.ts';
import { sunset } from './light.ts';

const q = new URLSearchParams(location.search);
const id = q.get('char') ?? 'blaze';
const fighter = id === 'pocket' || modelIds.includes(id) ? charById(id) : BLAZE;
const what = q.get('move') ?? 'anim:idle';
const mv = what.startsWith('anim:') ? null : fighter.moves[what];
const anim = mv ? mv.anim : (fighter.anims[what.slice(5) as AnimId] ?? defaultAnims(fighter)[what.slice(5) as AnimId]);
const every = Number(q.get('every') ?? 4);
const len = mv ? mv.len : Math.max(1, ...anim.keys.map((k) => k.f));
let frames = q.get('frames')?.split(',').map(Number) ?? [];
if (!frames.length) for (let f = mv ? 1 : 0; f <= len; f += every) frames.push(f);
const gap = Number(q.get('gap') ?? 17);
const face = Number(q.get('face') ?? 1) as 1 | -1;

const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
gl.setSize(innerWidth, innerHeight);
gl.setPixelRatio(devicePixelRatio);
document.body.appendChild(gl.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(q.has('sky') ? '#a6c9e0' : q.has('studio') ? '#d4d4dc' : '#59606e');
const rig = sunset(gl, scene, 4096);
const W = gap * frames.length;
Object.assign(rig.sun.shadow.camera, { left: -W / 2 - 20, right: W / 2 + 20, top: 50, bottom: -40 });
rig.aim(W / 2 - gap / 2, 0);
const floor = new THREE.Mesh(new THREE.BoxGeometry(W + 60, 1, 50), new THREE.MeshStandardMaterial({ color: 0x8b8680, roughness: 0.9 }));
floor.position.set(W / 2 - gap / 2, -0.5, 0);
floor.receiveShadow = true;
if (q.has('even')) {
  scene.background = new THREE.Color('#' + q.get('even'));
  scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.45;
  rig.sun.color.set('#fff4e6');
  rig.sun.intensity = 1.9;
  rig.sun.position.set(W / 2 - 120, 220, 260);
  floor.material.color.set('#d8d8d8');
}
if (!q.has('sky')) scene.add(floor);

const line = (pts: [number, number][], color: number) => {
  const g = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false, toneMapped: false }));
  l.renderOrder = 9;
  scene.add(l);
};

void loadHuman(fighter.id).then(() => {
  const worst: Record<string, number> = {};
  frames.forEach((fr, i) => {
    const f = new Fighter(0, fighter, { palette: Number(q.get('pal') ?? 0), team: 0, stocks: 1, cpuLevel: 0, name: 'x' });
    f.spawn(i * gap, 0, face);
    const p = sampleAnim(compileAnim(fighter.rig, anim, basePose(fighter.rig)), fr);
    f.pose = f.display = p;
    f.state = mv ? 'attack' : what === 'anim:ledgeHang' ? 'ledgeHang' : what === 'anim:run' ? 'run' : 'idle';
    f.move = mv;
    f.mf = fr;
    f.grounded = mv ? !mv.air : !/jump|fall|air|helpless|tumble|hurtAir|ledge/i.test(what);
    if (fighter.id === 'pocket') {
      const k = new PocketBody(f);
      k.root.traverse((o) => { o.receiveShadow = true; });
      for (let n = 0; n < 12; n++) k.update(computeJoints(fighter.rig, p), null, 100 + fr);
      scene.add(k.root);
      return;
    }
    const b = new HumanBody(f);
    b.update(p, null, fr);
    b.drape();
    scene.add(b.root);
    const j: Joints = computeJoints(fighter.rig, p);
    f.joints = j;
    const P = (k: keyof Joints): [number, number] => { const v = j[k] as { x: number; y: number }; return [f.x + v.x * face, f.y + v.y]; };
    if (mv) {
      for (const h of mv.hit) {
        if (!h.bone || fr < h.f[0] || fr > h.f[1] || !(h.bone in b.tips)) continue;
        const [x, y] = P(h.bone as keyof Joints);
        const tip = b.tips[h.bone as keyof typeof b.tips];
        worst[h.bone] = Math.max(worst[h.bone] ?? 0, Math.hypot(tip.x - x, tip.y - y));
      }
    }
    if (q.has('over')) {
      line([P('hip'), P('neck'), P('head')], 0x00ffff);
      line([P('shoulderN'), P('elbowN'), P('handN')], 0x33ff66);
      line([P('shoulderF'), P('elbowF'), P('handF')], 0xffff00);
      line([P('hipN'), P('kneeN'), P('footN')], 0x33ff66);
      line([P('hipF'), P('kneeF'), P('footF')], 0xffff00);
      if (mv) for (const h of mv.hit) {
        if (fr < h.f[0] || fr > h.f[1]) continue;
        const [cx, cy] = P(h.bone as keyof Joints);
        const c: [number, number][] = [];
        for (let k = 0; k <= 28; k++) c.push([cx + Math.cos((k / 28) * 6.2832) * h.r, cy + Math.sin((k / 28) * 6.2832) * h.r]);
        line(c, 0xff2020);
      }
    }
  });
  const cam = new THREE.PerspectiveCamera(16, innerWidth / innerHeight, 1, 5000);
  const zoom = Number(q.get('zoom') ?? 0);
  const half = zoom ? 10 / zoom : Math.max(W / 2 / cam.aspect, 12);
  const dist = half / Math.tan(8 * (Math.PI / 180));
  const yaw = (Number(q.get('yaw') ?? 0) * Math.PI) / 180;
  const cx = q.has('x') ? Number(q.get('x')) : zoom ? Number(q.get('at') ?? 0) * gap : W / 2 - gap / 2;
  const cy = Number(q.get('y') ?? 8);
  cam.position.set(cx + Math.sin(yaw) * dist, cy + dist * Number(q.get('rise') ?? .06), Math.cos(yaw) * dist);
  cam.lookAt(cx, cy, 0);
  gl.render(scene, cam);
  document.title = 'ready ' + JSON.stringify(worst);
});
