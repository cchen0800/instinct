# Rooftop graphics experiment: progress

- Start: 2026-12-24 20:09 PST. Starting commit `9dd5227` on `main`. The original checkout at `~/instinct` was clean and level with GitHub.
- Worktree: `~/instinct-rooftop`. Branch: `experiment/rooftop-graphics`.
- Nothing in `~/instinct` or `~/Applications/Instinct.app` is touched.
- 20:30: `src/rooftop/human.ts` works. The body is MakeHuman (CC0), built by `tools/rooftop/build_fighter.py`. All fists hit within 0.0 units of the game's point (usmash 0.7), feet within 0.5. Pictures: `node tools/rooftop/poses.ts <folder> "move=jab1&over=1"` with the dev server on port 5219.
- Next: `src/rooftop/` roof, city, effects, camera, then hook into `src/render/renderer.ts`, then measure.
- 20:40: roof, city, effects and camera done. A fresh reviewer looked at the captures; fixes applied. All checks in `tools/rooftop/check.ts` pass. Final 5-minute speed tests running (results in `out/bench-*.json`).
- Then: short uncapped tests, final pictures and video into `docs/rooftop/`, `MORNING-REPORT.md`, squash the local commits (the first ones contain a glove model with an unclear license).
