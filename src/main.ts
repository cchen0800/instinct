// Boot: canvas, renderer, input, the scene app, and the 60 Hz fixed-step loop.
import { audio } from './audio/index.ts';
import { ROSTER } from './characters/index.ts';
import { App } from './game/app.ts';
import { Input } from './game/input.ts';
import { BattleScene } from './game/scenes/battle-scene.ts';
import { TitleScene } from './game/scenes/title.ts';
import { Renderer } from './render/renderer.ts';
import { stageById } from './sim/stage.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const input = new Input(window);
window.addEventListener('resize', () => renderer.resize());
input.onToggleBoxes = () => (renderer.showBoxes = !renderer.showBoxes);
input.onFullscreen = () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
};
const unlock = () => audio.unlock();
window.addEventListener('keydown', unlock);
window.addEventListener('pointerdown', unlock);
window.addEventListener('gamepadconnected', unlock);

// ?quick jumps straight into a fight (handy while testing): ?quick&stage=forge&level=7&char=wraith
const params = new URLSearchParams(location.search);
const first = params.has('quick')
  ? new BattleScene(
      {
        mode: 'battle',
        slots: [
          { kind: 'human', dev: 'kb', char: params.get('char') ?? ROSTER[0].id, palette: 0, level: 5 },
          { kind: 'cpu', dev: null, char: params.get('foe') ?? 'random', palette: 1, level: Number(params.get('level') ?? 5) },
        ],
      },
      stageById(params.get('stage') ?? 'proving'),
    )
  : new TitleScene();
const app = new App(renderer, input, first);

const STEP = 1000 / 60;
let acc = 0;
let last = performance.now();
function loop(now: number): void {
  acc += Math.min(250, now - last);
  last = now;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    app.tick();
    acc -= STEP;
    steps++;
  }
  app.draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
(window as unknown as { app: App }).app = app;
