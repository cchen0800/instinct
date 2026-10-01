// Boot: canvas, renderer, input, and the 60 Hz fixed-step loop.
import { audio } from './audio/index.ts';
import { ROSTER } from './characters/index.ts';
import { Battle } from './game/battle.ts';
import { Input } from './game/input.ts';
import { Renderer } from './render/renderer.ts';
import { STAGES } from './sim/stage.ts';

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

const params = new URLSearchParams(location.search);
const stage = STAGES.find((s) => s.id === params.get('stage')) ?? STAGES[0];
let battle = new Battle(
  {
    stage,
    players: [
      { char: ROSTER[0], palette: 0, team: 0, cpu: 0, name: 'P1' },
      { char: ROSTER[0], palette: 1, team: 1, cpu: 5, name: 'CPU' },
    ],
    stocks: 3,
    time: 0,
    teams: false,
    seed: 12345,
  },
  ['kb', null],
);

const STEP = 1000 / 60;
let acc = 0;
let last = performance.now();
function loop(now: number): void {
  acc += Math.min(250, now - last);
  last = now;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    input.poll();
    battle.tick(input, renderer);
    input.endFrame();
    acc -= STEP;
    steps++;
  }
  battle.draw(renderer);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
(window as unknown as { battle: () => Battle; renderer: Renderer }).battle = () => battle;
(window as unknown as { renderer: Renderer }).renderer = renderer;
void battle;
battle = battle;
