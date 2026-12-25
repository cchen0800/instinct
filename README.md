# Instinct

A local platform fighter in the style of Super Smash Bros. Ultimate, built with TypeScript, Three.js, and Vite. Runs in the browser or as a standalone offline bundle with keyboard and PS5 controller support.

The game opens on the lifelike maps, where Blaze fights a CPU Blaze. The classic game, with six fighters, Gauntlet and Training, is under "Classic game" in the start menu or at `?classic`.

## Architecture

- **Deterministic simulation (`src/sim/`):** Pure TypeScript running at a fixed 60 steps/sec with no browser dependencies, allowing headless execution in Node for tests and CPU benchmarks.
- **3D + 2D rendering (`src/render3d/`, `src/render/`):** Three.js 3D character bodies posed from the 2D skeleton behind a 2D canvas for effects, projectiles, HUD, and menus.
- **CPU AI (`src/sim/ai/`):** Reaction-delayed CPU opponents (levels 1–9) that read actual move hitboxes and frame data.
- **Procedural audio (`src/audio/`):** Web Audio API sound effects and announcer synthesized in code with no external audio assets.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5199
```

## Testing & tools

```bash
npm test                                    # Vitest headless suite
npm run build                               # Self-contained dist/index.html
node tools/smoke.ts                         # Random match invariant check
node tools/cpu-test.ts 9 9 6 final wraith harrier
```
