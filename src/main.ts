// Boot: canvas, renderer, input, the scene app, and the 60 Hz game loop, locked to the screen when it can be.
import { pace } from './game/pace.ts';
import { audio } from './audio/index.ts';
import { ROSTER } from './characters/index.ts';
import { App } from './game/app.ts';
import { Input } from './game/input.ts';
import { type BattleHooks, BattleScene } from './game/scenes/battle-scene.ts';
import { LifelikeScene } from './game/scenes/lifelike.ts';
import { TitleScene } from './game/scenes/title.ts';
import { Renderer } from './render/renderer.ts';
import { rooftop } from './rooftop/mode.ts';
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
// Without ?quick or ?classic the lifelike game opens (see src/rooftop/mode.ts).
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) : undefined;
const fight = (hooks: BattleHooks = {}, level?: number, mode: 'battle' | 'training' = 'battle', me?: string, foe?: string) =>
  new BattleScene(
      {
        mode,
        slots: [
          params.has('auto')
            ? { kind: 'cpu', dev: null, char: params.get('char') ?? ROSTER[0].id, palette: 0, level: Number(params.get('auto')) || 7 }
            : { kind: 'human', dev: 'kb', char: me ?? params.get('char') ?? ROSTER[0].id, palette: 0, level: 5 },
          { kind: 'cpu', dev: null, char: foe ?? params.get('foe') ?? (rooftop.on ? 'blaze' : 'random'), palette: 1, level: level ?? Number(params.get('level') ?? 5) },
        ],
      },
      stageById(params.get('stage') ?? (rooftop.on ? 'skyline' : 'proving')),
      hooks,
      seed,
    );
// Tests that play by themselves (?auto, ?step) get the bare fight, with no menu around it.
const bare = params.has('quick') || (rooftop.on && (params.has('auto') || params.has('step')));
const first = bare ? fight() : new TitleScene();
const app = new App(renderer, input, first);
if (rooftop.on && !bare) {
  // An address that sets up a match plays that match. Otherwise the start menu comes first.
  const direct = ['level', 'foe', 'char', 'stage', 'seed', 'view'].some((k) => params.has(k));
  app.start(new LifelikeScene(app, direct, (level, mode, me, foe) => fight({}, level ?? undefined, mode, me, foe)));
  if (rooftop.play) {
    // So that opening the page again shows the menu.
    const u = new URL(location.href);
    u.searchParams.delete('play');
    history.replaceState(null, '', u);
  }
}

if (rooftop.on) {
  window.addEventListener('keydown', (e) => {
    if (e.repeat || rooftop.menu) return;
    if (e.code === 'KeyV') rooftop.view = rooftop.view === 'rooftop' ? 'original' : 'rooftop';
    if (e.code === 'KeyR') rooftop.restart = true;
  });
}

/** Time between game steps at full speed. */
const BASE = 1000 / 60;
let acc = 0;
let last = performance.now();
/** The screen's time between frames: the middle value of the last 31 frames, so one late frame does not move it. */
let frameMs = BASE;
const recent: number[] = [];
/** Screen frames since the last game step, when the game is locked to the screen. */
let sub = 0;
/** Real time that has passed minus game time that has been played, in milliseconds. */
let debt = 0;

/**
 * The game steps 60 times a second (times the Game speed setting). The browser's clock wobbles by
 * a millisecond or two each frame, so adding up real time makes some frames run two steps and
 * others none, which shows as stutter. On a screen that draws at 60, 120, 180 or 240 a second, the
 * loop counts screen frames instead: one step every 1, 2, 3 or 4 frames, evenly spaced.
 *
 * Counting frames alone can drift from the real clock (until 2026-12-22 a late frame followed by
 * an early one added a step, so the game ran fast whenever frames came unevenly). So the loop also
 * keeps `debt`: real time passed minus game time played. Only when that is off by more than a step
 * and a half does it add or drop one step. The game can never run faster or slower than the clock.
 */
function loop(now: number): void {
  const dt = Math.min(250, now - last);
  last = now;
  const STEP = BASE / (app.settings.speed || 1);
  recent.push(dt);
  if (recent.length > 31) recent.shift();
  if (recent.length >= 9) frameMs = [...recent].sort((a, b) => a - b)[recent.length >> 1];
  const per = Math.round(STEP / frameMs);
  const locked = per >= 1 && per <= 4 && Math.abs(frameMs * per - STEP) < 0.7;
  let steps = 0;
  debt += dt;
  if (locked) {
    sub++;
    if (sub >= per) {
      sub = 0;
      steps = 1;
    }
    // Catch up after a long frame, or wait out a burst of early ones.
    while (debt - steps * STEP > STEP * 1.5 && steps < 5) steps++;
    if (steps > 0 && debt - steps * STEP < -STEP * 1.5) steps--;
    acc = 0;
  } else {
    acc += dt;
    while (acc >= STEP && steps < 5) {
      acc -= STEP;
      steps++;
    }
    sub = 0;
  }
  debt -= steps * STEP;
  // After a long pause (a hidden tab), start level instead of racing to catch up.
  if (Math.abs(debt) > STEP * 6) debt = 0;
  for (let i = 0; i < steps; i++) app.tick();
  pace.step += steps;
  pace.between = !(locked && per === 1);
  pace.part = !pace.between ? 1 : locked ? sub / per : Math.min(1, acc / STEP);
  pace.perStep = Math.max(1, STEP / frameMs);
  if (steps > 0 || !locked || (rooftop.on && pace.between)) app.draw();
  requestAnimationFrame(loop);
}
// ?step: no clock. A test page moves the game one step at a time with app.tick() and app.draw().
if (!params.has('step')) requestAnimationFrame(loop);
(window as unknown as { app: App; pace: typeof pace }).app = app;
(window as unknown as { pace: typeof pace }).pace = pace;
