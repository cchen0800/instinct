// One fighter in 3D. Each frame it reads the fighter's 2D skeleton (the same joints that place the
// hitboxes) and poses a body of simple flat shapes to match, so every existing animation carries over.
// Most fighters use ShapeBody, which builds itself from the character's look and palette. A few
// fighters have their own body: TALOS (a rigid robot), HARRIER (a hound with its bird)
// VESPER (a floating lamp-tending machine), OPAL (a hooded figure in a soft gown) and TANGO (a box with a screen for a face).
import * as THREE from 'three';
import type { Fighter } from '../sim/fighter.ts';
import { type Joints, computeJoints } from '../sim/rig.ts';
import { Figure } from './figure.ts';
import { HarrierBody } from './harrier-body.ts';
import { OpalBody } from './opal-body.ts';
import { RobotBody } from './robot-body.ts';
import { ShapeBody } from './shape-body.ts';
import { TangoBody } from './tango-body.ts';
import { VesperBody } from './vesper-body.ts';

type Body = ShapeBody | RobotBody | HarrierBody | VesperBody | OpalBody | TangoBody;

/** Fighters with a body of their own. Everyone else uses ShapeBody. */
const BODIES: Record<string, (f: Fighter) => Body> = {
  talos: (f) => new RobotBody(f),
  harrier: (f) => new HarrierBody(f),
  vesper: (f) => new VesperBody(f),
  opal: (f) => new OpalBody(f),
  tango: (f) => new TangoBody(f),
};

const tmpJ = {} as Joints;
const WHITE = new THREE.Color('#ffffff');
const CHARGE = new THREE.Color('#fff2b0');

export class FighterView {
  readonly root = new THREE.Group();
  private body: Body;
  f: Fighter;
  /** Drawn step after step in a match, so soft bodies may lag behind the pose. */
  live = false;

  constructor(f: Fighter) {
    this.f = f;
    this.body = (BODIES[f.char.id] ?? ((x: Fighter) => new ShapeBody(x)))(f);
    this.root.add(this.body.root);
  }

  /** The head's place in the world, after the last update. */
  headPos(out: THREE.Vector3): THREE.Vector3 {
    return this.body.headPos(out);
  }

  /** Use this view for another fighter of the same character and palette (menus reuse views). */
  bind(f: Fighter): void {
    this.f = f;
    this.body.f = f;
  }

  update(t: number, tintOverride?: string | null): void {
    const f = this.f;
    const blink = f.isIntangible() && (f.invincible > 0 || f.state === 'respawn') && t % 8 < 4;
    this.root.visible = f.state !== 'dead' && !blink;
    if (!this.root.visible) return;
    let tint: THREE.Color | null = null;
    if (f.hitlag > 0 && f.pending && f.hitlag % 4 < 2) tint = WHITE;
    if (f.state === 'attack' && f.charging && t % 6 < 3) tint = CHARGE;
    if (tintOverride) tint = new THREE.Color(tintOverride);
    if (this.body instanceof Figure) this.body.live = this.live;
    this.body.update(computeJoints(f.char.rig, f.display, tmpJ), tint, t);
  }
}
