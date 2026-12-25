# Rooftop fighters

All three separate fighters are built and saved locally on `experiment/characters` through `e2a22df`. The next step is a visual review with Chris. No further design change is pending. The older general game notes remain available with `git show e2a22df:HANDOFF.md`.

## Goal

Chris said “Those are three individual characters. You weren't supposed to combine them.” He asked to “mirror the photo as much as possible” and “Develop a loop where you bite by bite analyze each one.” For the first fighter he added “build it, this guy is a projectile based”.

## State

The names below describe the artwork. Choose the existing fighter in parentheses to play it in rooftop mode.

- **Flare (Wraith)** has a smooth black face without features, gradient fire, a high collar, a split trench coat and flaming hands. Chris wanted him tall and slim, then slightly widened the shoulders. Keep the fit from `e3e963c`. Blue flame trails and blinking fuses distinguish Wraith’s existing missile, mortar, grenade and planted charge. No new moves.
- **Cirrus (Talos)** has a cloud head, loose cream shirt, sash, cropped dark trousers and pink wisps above bare feet. He floats at rest.
- **Veil (Granite)** has a small dark head, white sleeves and wide black trousers with violet light along the edges.

The build passed and all 38 tests passed. See `out/all-build.log` and `out/all-tests.log`. The previous session checked all four ranged attacks in the built game and watched Talos fight Granite. It checked the exported models against Blaze’s 22 joints, resting pose and 11 face controls. Every model is below 80,000 triangles. See `docs/rooftop-assets.md` for counts, sources, licenses and rebuild instructions.

Only selected poses were checked. Loose clothes may clip during deep bends. The flame rises above the hit area and Cirrus’s feet float above ground contact. The art does not change where hits land. No uncommitted source changes remain. The local gallery, photos and MakeHuman files stay outside Git.

## Rules and decisions

Work only in `/Users/cchen/instinct-characters`. Read `CLAUDE.md` and `docs/rooftop-assets.md`. Check `tools/rooftop/build_fighter.py` and `src/rooftop/human.ts`, `src/rooftop/motion.ts` and `src/rooftop/world.ts` before editing. Leave Blaze, maps, `src/sim`, `src/characters` and `tests` unchanged. Preserve timing, speed and hit areas.

Keep `references/` private and ignored. Never upload photos, use them as textures or put personal details or the project in web requests. Use original or CC0 art. Record each asset’s source, author and license. Do not copy faces or existing characters.

## What failed

The plant on a human head mixed the references and missed the faceless flame. Broad shoulders and heavy legs made the coat look bulky. Cirrus’s first pose hid one hand and the viewer floor hid his feet from below. Use the sky view for that angle. Veil’s early glow colored the cuffs and filled both legs. Keep the cuffs separate and the violet near the edges.

## Next steps

1. Open `out/fighters.html` from disk with `open out/fighters.html`. Check each Compare link against its own reference. Start with Flare’s head, shoulders and coat. Report the most visible mismatch for each fighter. Wait for Chris’s choice before another design pass.
2. For a requested revision, run `npm run dev` on port 5222. Change one feature at a time. For mesh edits use the local MakeHuman files in `assets/models/mh`. Append exactly one of `--flare`, `--cirrus` or `--veil` to the documented Python build command. Omitting the flag rebuilds Blaze. For effects see `src/rooftop/flare.ts`, `src/rooftop/flare-shot.ts` and `src/rooftop/portraits.ts`.
3. Capture the same views with a fresh pass name. For example, run `node tools/rooftop/compare.ts wraith references/2bf0b0feecc5c890ea47f90c7c7c775d.jpg review-a`. For Talos use the PNG starting with `codex-clipboard-8ac6`, for Granite use `codex-clipboard-b29b`. Compare the new report with the gallery before keeping the change.
4. To play, run `npm run rooftop` to build and start preview on port 4222. Open http://localhost:4222/?rooftop&char=wraith&foe=blaze or use the gallery’s Play links. Check the revised fighter in motion and confirm Blaze still looks the same. After changes run `npm test` once, update the asset notes and commit only your files locally.

## Limits

Local work only. No paid services, new accounts, publishing, pushing or merging. No external account is needed. Before downloading an image-to-3D tool, explain its license, download size and Mac compatibility and wait for Chris’s yes.

## Owner

Handed over at 2026-12-25 12:52 PST. The old session has stopped. Both local servers were stopped.
