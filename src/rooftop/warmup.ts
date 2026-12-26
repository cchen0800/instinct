// Gets a scene ready for the graphics chip in small portions, so the menu keeps moving while a map loads.
// Two things take the time: sending the pictures over, and building the chip's programs (one for each
// kind of surface). Pictures go a few at a time. Programs are built on other threads, and nothing here
// waits for them: it only asks whether they are finished.
import * as THREE from 'three';
import { takeUnsent } from './files.ts';

/** Things to draw, and where they are drawn to. The chip needs a separate program for the screen itself. */
export interface Part { what: THREE.Object3D; to: THREE.WebGLRenderTarget | null }

export class Warmup {
  private gl: THREE.WebGLRenderer;
  private sent = new WeakSet<THREE.Texture>();
  private pics: THREE.Texture[] = [];
  private jobs: { o: THREE.Object3D; home: THREE.Scene | THREE.Object3D; to: THREE.WebGLRenderTarget | null }[] = [];
  private fence: WebGLSync | null = null;

  constructor(gl: THREE.WebGLRenderer) {
    this.gl = gl;
  }

  /** Put everything in `parts` on the list. Surfaces in `scene` are lit by its lamps. */
  plan(parts: Part[], scene: THREE.Scene): void {
    for (const { what, to } of parts) what.traverse((o) => {
      if ((o as THREE.Mesh).material) this.jobs.push({ o, home: what.userData.alone ? what : scene, to });
    });
  }

  /** Kept, because a program is thrown away with the last material that uses it. */
  private shades: THREE.Material[] = [];
  /**
   * The programs that draw shadows. three.js uses one shadow material for everything and changes it from
   * body to body, with and without a picture, so which programs it asks for depends on who is drawn first.
   * Building each kind both ways means none is left for the middle of a fight. `to` is any off-screen picture.
   */
  planShadows(what: THREE.Object3D, scene: THREE.Scene, to: THREE.WebGLRenderTarget): void {
    const back = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
    const seen = new Set<string>();
    what.traverse((o) => {
      const m = o as THREE.SkinnedMesh & THREE.InstancedMesh;
      if (!m.isMesh || !m.castShadow) return;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
        const cut = mat.alphaToCoverage ? 0.5 : mat.alphaTest;
        const kind = [m.isSkinnedMesh, m.isInstancedMesh, !!m.instanceColor, mat.side, cut > 0, Object.keys(m.geometry.morphAttributes), m.geometry.morphAttributes.position?.length, Object.keys(m.geometry.attributes)].join();
        if (seen.has(kind)) continue;
        seen.add(kind);
        for (const map of cut > 0 ? [mat.map] : [null, mat.map ?? this.blank]) {
          const shade = new THREE.MeshDepthMaterial({ side: back[mat.side], map, alphaTest: cut });
          this.shades.push(shade);
          this.jobs.push({ o: Object.create(m, { material: { value: shade } }) as THREE.Object3D, home: scene, to });
        }
      }
    });
  }
  private blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

  /**
   * Send pictures until the chip has a few to chew on. It takes one large picture in 3 milliseconds, but
   * the next one has to wait until the chip is done with the last, and the game would stand still with it.
   */
  private send(end: number): boolean {
    if (!this.drawn()) return false;
    for (let room = 2048 * 2048; ;) {
      const t = this.pics.pop() ?? takeUnsent();
      if (!t) return true;
      const image = t.image as { width?: number; height?: number } | null;
      // Pictures the chip makes itself, and those without content yet, have nothing to send.
      if (this.sent.has(t) || t.isRenderTargetTexture || !t.version || !image?.width) continue;
      this.sent.add(t);
      room -= image.width * (image.height ?? 1);
      this.gl.initTexture(t);
      if (room > 0 && performance.now() < end) continue;
      this.mark();
      return false;
    }
  }

  /** Work for up to `ms` milliseconds. True when the list is empty. */
  work(cam: THREE.Camera, ms: number): boolean {
    const end = performance.now() + ms;
    const was = this.gl.getRenderTarget();
    let job;
    while (performance.now() < end && (job = this.jobs.shift())) {
      // One lot at a time: neighbours that share a scene and a destination.
      const lot = [job];
      while (lot.length < 8 && this.jobs[0]?.home === job.home && this.jobs[0].to === job.to) lot.push(this.jobs.shift()!);
      this.gl.setRenderTarget(job.to);
      // Stands in for a scene that holds only this lot. The lamps come from `home`.
      const some = { traverse: (f: (o: THREE.Object3D) => void) => lot.forEach((j) => f(j.o)), traverseVisible: () => {} };
      for (const m of this.gl.compile(some as unknown as THREE.Object3D, cam, job.home as THREE.Scene)) this.wears(m);
    }
    this.gl.setRenderTarget(was);
    return this.send(end) && !this.jobs.length;
  }

  /** Put the pictures of one surface on the list. Some surfaces only name theirs once their program is made. */
  private wears(m: THREE.Material): void {
    const add = (v: unknown) => { if ((v as THREE.Texture | null)?.isTexture) this.pics.push(v as THREE.Texture); };
    Object.values(m).forEach(add);
    const made = (this.gl.properties.get(m) as { uniforms?: Record<string, THREE.IUniform> }).uniforms;
    for (const u of Object.values(made ?? (m as THREE.ShaderMaterial).uniforms ?? {})) add(u?.value);
  }

  /** True when no program is still being built. */
  built(): boolean {
    return (this.gl.info.programs ?? []).every((p) => (p as unknown as { isReady(): boolean }).isReady());
  }

  /** Ask the graphics chip to report when everything sent so far is drawn. */
  mark(): void {
    const c = this.gl.getContext() as WebGL2RenderingContext;
    this.fence = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
    c.flush();
  }

  /** True once it has. */
  drawn(): boolean {
    const c = this.gl.getContext() as WebGL2RenderingContext;
    if (this.fence && c.getSyncParameter(this.fence, c.SYNC_STATUS) !== c.SIGNALED) return false;
    if (this.fence) c.deleteSync(this.fence);
    this.fence = null;
    return true;
  }
}

/** A flat sheet over the whole picture, as the finishing steps use, for the list above. */
export function sheet(m: THREE.Material): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  o.userData.alone = true;
  return o;
}
