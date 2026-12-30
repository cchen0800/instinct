# Rooftop assets

Where every outside file in `src/assets/rooftop/` comes from. All are CC0 (public domain), so no credit is required. The game uses local copies only.

## Fighter

| Part | Source | Author | License |
|---|---|---|---|
| Body shape, bones, skin pictures (young, middle-aged and old men, blended), face shapes and expressions, eyes, eyebrows, eyelashes, teeth | MakeHuman base mesh and system assets, `github.com/makehumancommunity/makehuman` (`makehuman/data`) and `files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip` | MakeHuman team (Data Collection AB, Joel Palmius, Jonas Hauquier) | CC0 1.0, see `LICENSE.ASSETS.md` in that repository |
| Jacket and jeans (`male_casualsuit05`), shoes (`shoes02`), hair (`short01`, `short02`) | The same system assets pack | MakeHuman team | CC0 1.0 |
| Gloves | Original: grown from the MakeHuman base hands (CC0) by `build_fighter.py` | This project | CC0 base |
| Leather grain in the jacket sleeves and gloves (`fabric_leather_02`) | Poly Haven, `polyhaven.com/a/fabric_leather_02` | Rob Tuytel | CC0 1.0 |

The outfits are original: colors, sleeve bands, the flame on the back, wear and dust are painted by `tools/rooftop/build_fighter.py`. Two shoe models from the pack (`shoes05`, `shoes06`) show real brand marks, so they are not used. A community glove model was also rejected: its pack lists CC0, but the file itself says AGPL3.

## The three portraits

On 2026-12-25 the owner clarified that each picture describes a separate fighter. The first attempt mixed a human face, flower and loose clothing. That obscured the first portrait's defining feature, the uninterrupted transition from a blank black face to fire. The flower is out. The owner added a trench coat to the first design.

| Part | Source | Author | License |
|---|---|---|---|
| Flare on Wraith, body, joints, face and eye controls, boots | MakeHuman base and system pack above, including shoes02 | MakeHuman team | CC0 1.0 |
| Flare's head, fire, ear shapes, coat, belt, hardware, glove finish and collar | tools/rooftop/flare.py, tools/rooftop/tailor.py and src/rooftop/flare.ts | This project | Original, private project rights retained |
| Cloth and leather surface detail | Poly Haven denim_fabric_04 and leather_white, listed below | colormass, Rico Cilliers and Rob Tuytel | CC0 1.0 |
| Three private design references | Supplied locally by the owner | Creators unknown | No redistribution rights assumed. Used for visual comparison only. |

### Compare a revision

Keep the source pictures under `references/`. Git ignores this folder and the development server denies access to it. The model builder never reads the pictures. The comparison page opens from disk and links to the selected picture.

1. Run `npm run dev` on port 5222. Run `node tools/rooftop/compare.ts wraith references/photo.jpg pass-1` with the actual local filename.
2. Open `out/wraith/pass-1/index.html`. Compare the outline and proportions before the colors. Then check the light and dark areas, garment texture and small details.
3. Compare the two poses 40 frames apart. Check the front, back and attack for gaps. Change one part and repeat with a fresh pass name. Keep both pages for comparison.
4. Run `npm run rooftop` to build the game and start the preview on port 4222. Open `http://localhost:4222/?rooftop&char=wraith&foe=blaze` for the match.

### Flare

The first picture has an unbroken black face, blue and cyan at the brow, a broad white center and a warm red edge below a dark blue crest. The fire leans back. A glossy collar catches narrow reflections. The first cut cropped the crest and exposed the shoulder under the collar. The latest cut follows the scalp into the fire, hides the covered body and divides the coat at the front and back. Each side follows the nearest thigh. The cloth can still cross a leg in deep bends.

Append `--flare` to the fighter build command below. The builder reports 56,876 triangles, including 8,580 for the hidden face and eyes. The game draws 48,296 body triangles and six more for the three glowing areas. The model keeps Blaze's 22 bone names, resting positions and 11 face controls. Effort, pain and shouting raise the flame. The eyes and mouth stay hidden.

On 2026-12-25 the owner marked the front view as too broad and awkward. The feet lined up and a fist overlapped the hip. The revision narrows the coat, sleeves and legs. Wraith stands straighter with the feet apart and the hands clear of the belt. The glow around the head, light on the fabric and flames around both fists come from this project's original code in `src/rooftop/flare.ts`. The first glow washed out the hands. The revised flames leave a dark center over each fist. They have no hit areas. Compare the front and attack in `coat-2` and `aura-4` under `out/wraith/`.

The second front view on 2026-12-25 still looked too broad at the shoulders. Wraith now draws with the shoulders closer to the neck, narrower sleeves, longer legs and a longer torso. The first taller cut left pointed sleeve tops. The revised seams tuck into the coat. The comparison in `out/wraith/stance.html` scales the earlier picture by 0.985 / 1.1 to match the new camera. The exported rest pose stays the same. The taller silhouette extends above the original hit area. On 2026-12-25 the owner asked for slightly wider shoulders on the taller version. The shoulder joints and upper coat moved outward together. Height and waist stayed the same. Compare the two front views in `out/wraith/shoulders.html` or see all poses in `out/wraith/tall-3/index.html`.

### Flare's ranged attacks

On 2026-12-25 the owner approved the wider shoulders and specified a projectile fighter. Wraith already throws grenades, guides a missile, fires a mortar and plants a charge. The new art changes how those four attacks look on the rooftop. Missiles and mortar shells trail fire. Grenades and planted charges have a blue glow and a blinking fuse. The first live missile check ended when Blaze hit Wraith during startup. With the fighters spaced apart, the preview showed all four projectiles. The screenshots are in `out/sspecial.jpg`, `out/nspecial.jpg`, `out/usmash.jpg` and `out/dspecial.jpg`.

### Cirrus and Veil

I chose Talos for the floating cloud because he can sustain flight. I chose Granite for the violet silhouette because his heavy stance suits the wide trousers. Both keep their existing moves. Add either `--cirrus` or `--veil` to the fighter build command below.

| Part | Source | Author | License |
|---|---|---|---|
| Fire trails, glowing projectiles and fuse | src/rooftop/flare-shot.ts | This project | Original, private project rights retained |
| Bodies, joints, hidden face and eye shapes, bare hands and feet, Cirrus skin and Veil boots | MakeHuman base and system pack above, young_lightskinned_male_diffuse.png, low-poly eyes and shoes02 | MakeHuman team | CC0 1.0 |
| Cloud shapes, pink wisps, knotted sash, both outfits, mask, shifting violet edge and color gradients | tools/rooftop/portraits.py, tools/rooftop/tailor.py and src/rooftop/portraits.ts | This project | Original, private project rights retained |
| Cloth weave and leather grain | Poly Haven denim_fabric_04 and leather_white in the city assets below | colormass, Rico Cilliers and Rob Tuytel | CC0 1.0 |

Cirrus wears a loose cream shirt and cropped charcoal trousers. The first pass hid a hand and left flat ends on the legs. The arms now fall clear of the sash. Pink wisps connect the knees and feet. At rest he floats, so the visible feet can sit above the game's ground contact. The low camera hid the feet behind the viewer floor. The comparison now uses a plain blue background for that angle. Check `out/talos/cloud-4/index.html`.

Veil has a smooth black head, broad white sleeves and wide black trousers. The first pass turned the cuffs purple. The next filled both legs with bright violet. The final version shades the cuffs separately and draws the glow around the trouser edges. Check `out/granite/violet-3/index.html`.

All three models keep the 22 original joints and 11 named expression and gaze controls. The faces stay hidden. The builder's triangle totals agree with the exported index counts divided by three. Cirrus has 55,330 triangles including 8,718 hidden ones. Veil has 29,604 including 8,718 hidden ones. Five extra copies of the 2,392 trouser triangles add 11,960, bringing Veil to 32,846 visible triangles. These counts exclude shadow passes. The checks cover selected poses and matches. They do not cover every animation frame.

### Hyper-realistic polish (`hyper-4`)

On 2026-12-25 the owner asked to push all three custom fighters even further toward realism. Blaze remains unchanged.

- **Shared PBR baking & sculpting (`tools/rooftop/bake_pbr.py`)** generates isotropic 1024×1024 normal + ORM (R=AO, G=Roughness, B=Metalness) WebP maps without periodic stripe patterns (`flare-coat-{normal,orm}.webp`, `cirrus-cloth-{normal,orm}.webp`, `veil-cloth-{normal,orm}.webp`), extracts smoothed faceless MakeHuman head/ear/neck anatomy (CC0 1.0 base) with eyelid/mouth openings sealed and 45 Taubin iterations applied to the front facial mask while preserving skull/jaw/ears, and projects smooth-min (metaball) SDF lobe unions into watertight crease-free cloud and flame meshes.
- **Flare (`wraith`, `flare.glb`)** has 59,466 triangles (including 8,580 hidden face/eyes, 8,846 for real smoothed MakeHuman `obsidianHead`, 7,344 for lower, wider backward-sweeping SDF `flame` with `k=0.28`, and 3,648 for `flameShell1`). Coats and lapels combine baked wool twill/tension-AO maps with high-frequency `denim_fabric_04` micro-weave (CC0 1.0, colormass & Rico Cilliers). `obsidianHead` shares the flame's 3D FBM height/color ramp for a seamless cyan-to-white brow transition.
- **Cirrus (`talos`, `cirrus.glb`)** has 49,886 triangles (including 8,718 hidden face/eyes, 9,672 for the crisp billowing SDF cumulus `cloud` with `k=0.22`, 4,536 for `cloudMist`, 1,960 for `cloudWisp`, and 3,304 for `mist`). Unpinched MakeHuman shins dissolve organically in the `skin` shader via 3D FBM alpha-discard with an incandescent magenta burn rim, paired with body-UV `cirrus-skin.webp` and `cirrus-skin-normal.webp` (MakeHuman CC0 1.0 scans + procedural pores and charcoal markings) and baked raw-linen slub PBR maps.
- **Veil (`granite`, `veil.glb`)** has 34,256 triangles (including 8,718 hidden face/eyes and 8,380 for the real smoothed MakeHuman oval `mask`; five grainy translucent `violet` aura layers add 14,040, bringing visible drawn triangles to 39,578). Features a clean minimalist ivory-white silk kimono top (no floating collar strips), slimmed hands inside wider/longer kimono sleeves, and baked raw-silk / subtle-drape PBR maps paired with high-frequency micro-weave.
- **Locomotion & biomechanics (`src/rooftop/motion.ts`, `src/rooftop/human.ts`)**: Flare sprints with a low-center athletic lean and tight boxer arm pump; Cirrus floats through both walks and wire-fu wind-glide sprints with swept-back balance arms; Veil uses a heavy low *suriashi* / Bajiquan charge with sweeping kimono sleeves. All three add rear-foot martial pivots on active forward strikes, cascading spine whip lag, style-authentic wrist alignment, and opponent-locked head stabilization.

All three models preserve Blaze's 22 bones, bind pose, and 11 morph targets. Compare reports are in `out/wraith/hyper-4/index.html`, `out/talos/hyper-4/index.html`, and `out/granite/hyper-4/index.html`; live-match captures are in `out/live-wraith-blaze.jpg` and `out/live-talos-granite.jpg`.

### Elemental attacks, particles, and move choreography

On 2026-12-25 all three custom fighters received original elemental attack VFX (`src/rooftop/attack-fx.ts`), character-matched 3D rooftop particles and dynamic point lighting (`src/rooftop/particles.ts`), and precision 3D signature move choreography (`src/rooftop/human.ts`). All effects read simulation state and events only; Blaze, maps, `src/sim/`, `src/characters/`, and `tests/` remain unchanged.

- **Flare (`wraith`)**: electric-cyan/cobalt/magenta fire slash ribbons, roaring forward `fsmash` plasma blast cone with expanding shockwave rings, upward `usmash` plasma column, twin downward `uspecial` jet plumes, casting-hand ignition halos, blue-cyan-magenta `blast` detonations, and double-palm thrust choreography.
- **Cirrus (`talos`)**: sunlit-cream and rose-pink wind ribbons, helical magenta-white `ray`/`superRay` beams, spinning pink-cream `top` cloud cyclone orbs, pink-white `fsmash` lightning burst, orbiting `sspecial`/`dsmash` cyclone rings, cloud-head `nspecial` charge flash, hovering `uspecial` vortex rings, and Bagua double-palm / spinning palm choreography.
- **Veil (`granite`)**: sumi-e ink-black and electric-violet slash arcs, billowing obsidian-violet `magma` shadow-flames, massive `fsmash`/`usmash` obsidian-violet crescent shockwaves, whirling `uspecial` shadow vortex, vertical `dspecial` plunge streak, twin-sided ground-rupturing landing shockwaves, and rooted Bajiquan coil/snap choreography.

Showcase captures are in `out/atk-flare-fsmash.jpg`, `out/atk-flare-special.jpg`, `out/atk-cirrus-beam.jpg`, `out/atk-cirrus-smash.jpg`, `out/atk-veil-smash.jpg`, and `out/atk-veil-breath.jpg`.

## Roof

| Part | Source | Author | License |
|---|---|---|---|
| Floor scratches and bumps (`concrete_floor_worn_001`) | `polyhaven.com/a/concrete_floor_worn_001` | Dimitrios Savva, Rico Cilliers | CC0 1.0 |
| Wall concrete (`concrete_wall_008`) | `polyhaven.com/a/concrete_wall_008` | Dario Barresi, Charlotte Baglioni | CC0 1.0 |

Everything else is made in code: the sky, city, hills, traffic, machines, crane, dust and sparks.

## Neon city (`src/assets/neon/`)

| Part | Source | Author | License |
|---|---|---|---|
| `exterior_aircon_unit` | `polyhaven.com/a/exterior_aircon_unit` | Monsta3D | CC0 1.0 |
| `rollershutter_door` | `polyhaven.com/a/rollershutter_door` | MP | CC0 1.0 |
| `modular_airduct_rectangular_01` | `polyhaven.com/a/modular_airduct_rectangular_01` | James Ray Cock | CC0 1.0 |
| `modular_airduct_circular_01` | `polyhaven.com/a/modular_airduct_circular_01` | Riley Queen | CC0 1.0 |
| `modular_industrial_pipes_01` | `polyhaven.com/a/modular_industrial_pipes_01` | Jorge Camacho | CC0 1.0 |
| `security_camera_01` | `polyhaven.com/a/security_camera_01` | Alexander Otterbeck, Yann Kervran | CC0 1.0 |
| `utility_box_01` | `polyhaven.com/a/utility_box_01` | James Ray Cock | CC0 1.0 |
| `utility_box_02` | `polyhaven.com/a/utility_box_02` | James Ray Cock | CC0 1.0 |
| `trashbag` | `polyhaven.com/a/trashbag` | Benny Weimer | CC0 1.0 |
| `cardboard_box_01` | `polyhaven.com/a/cardboard_box_01` | Rahul Chaudhary | CC0 1.0 |
| `plastic_crate_02` | `polyhaven.com/a/plastic_crate_02` | Fabi_G | CC0 1.0 |
| `barrel_03` | `polyhaven.com/a/barrel_03` | Serhii Khromov | CC0 1.0 |
| `metal_trash_can` | `polyhaven.com/a/metal_trash_can` | GurJas Studios | CC0 1.0 |
| `korean_fire_extinguisher_01` | `polyhaven.com/a/korean_fire_extinguisher_01` | UM JOORIN | CC0 1.0 |
| `modular_fire_escape` | `polyhaven.com/a/modular_fire_escape` | Juniix | CC0 1.0 |
| `metal_plate_02` | `polyhaven.com/a/metal_plate_02` | Rob Tuytel | CC0 1.0 |
| `metal_plate` | `polyhaven.com/a/metal_plate` | Rob Tuytel | CC0 1.0 |
| `asphalt_04` | `polyhaven.com/a/asphalt_04` | Jenelle van Heerden, Sergej Majboroda | CC0 1.0 |
| `rusty_metal_grid` | `polyhaven.com/a/rusty_metal_grid` | Amal Kumar | CC0 1.0 |
| `painted_metal_shutter` | `polyhaven.com/a/painted_metal_shutter` | Dario Barresi, Rico Cilliers, Charlotte Baglioni | CC0 1.0 |
| `blue_metal_plate` | `polyhaven.com/a/blue_metal_plate` | Rob Tuytel | CC0 1.0 |
| `container_side` | `polyhaven.com/a/container_side` | Dimitrios Savva | CC0 1.0 |
| `long_life_food` | `polyhaven.com/a/long_life_food` | Mia Pecina Zorko | CC0 1.0 |
| `russian_food_cans_01` | `polyhaven.com/a/russian_food_cans_01` | Kosan Aziz | CC0 1.0 |
| `cleaner_tin_01` | `polyhaven.com/a/cleaner_tin_01` | Tom Phillips | CC0 1.0 |
| `multi_cleaner_bottle` | `polyhaven.com/a/multi_cleaner_bottle` | James Ray Cock | CC0 1.0 |
| `all_purpose_cleaner` | `polyhaven.com/a/all_purpose_cleaner` | Kuutti Siitonen | CC0 1.0 |
| `spray_paint_bottles` | `polyhaven.com/a/spray_paint_bottles` | James Ray Cock | CC0 1.0 |
| `wine_bottles_01` | `polyhaven.com/a/wine_bottles_01` | Rico Cilliers, Jurita Burger | CC0 1.0 |
| `steel_frame_shelves_01` | `polyhaven.com/a/steel_frame_shelves_01` | James Ray Cock | CC0 1.0 |
| `food_apple_01` | `polyhaven.com/a/food_apple_01` | Oliver Harries | CC0 1.0 |
| `television_02` | `polyhaven.com/a/television_02` | Benny Weimer | CC0 1.0 |
| `CashRegister_01` | `polyhaven.com/a/CashRegister_01` | Joe Seabuhr | CC0 1.0 |
| `vintage_microwave` | `polyhaven.com/a/vintage_microwave` | Adam Nekola | CC0 1.0 |
| `brass_pot_02` | `polyhaven.com/a/brass_pot_02` | Rico Cilliers | CC0 1.0 |
| `pot_enamel_01` | `polyhaven.com/a/pot_enamel_01` | Kuutti Siitonen | CC0 1.0 |
| `wooden_bowl_02` | `polyhaven.com/a/wooden_bowl_02` | Kuutti Siitonen | CC0 1.0 |
| `plastic_container` | `polyhaven.com/a/plastic_container` | PierreB3D | CC0 1.0 |
| `boombox` | `polyhaven.com/a/boombox` | Thomas Paul Mouilleron | CC0 1.0 |
| `hanging_industrial_lamp` | `polyhaven.com/a/hanging_industrial_lamp` | Kuutti Siitonen | CC0 1.0 |
| `multi_cleaner_5_litre` | `polyhaven.com/a/multi_cleaner_5_litre` | James Ray Cock | CC0 1.0 |
| `leather_cleaner_can` | `polyhaven.com/a/leather_cleaner_can` | James Ray Cock | CC0 1.0 |
| `drain_cleaner` | `polyhaven.com/a/drain_cleaner` | James Ray Cock | CC0 1.0 |
| `hamburger_buns` | `polyhaven.com/a/hamburger_buns` | Alexander Shulha | CC0 1.0 |
| `denim_fabric_04` | `polyhaven.com/a/denim_fabric_04` | colormass, Rico Cilliers | CC0 1.0 |
| `leather_white` | `polyhaven.com/a/leather_white` | Rob Tuytel | CC0 1.0 |
| `long_white_tiles` | `polyhaven.com/a/long_white_tiles` | Jenelle van Heerden, Sergej Majboroda | CC0 1.0 |
| `rectangular_facade_tiles` | `polyhaven.com/a/rectangular_facade_tiles` | Charlotte Baglioni | CC0 1.0 |
| `ribbed_concrete_wall` | `polyhaven.com/a/ribbed_concrete_wall` | Charlotte Baglioni | CC0 1.0 |
| Tower walls: Facade007, 009, 012, 013, 015, 016, 017, 021A | `ambientcg.com` | ambientCG (Lennart Demes) | CC0 1.0 |

The hologram uses the fighter's MakeHuman body. The labels on the shop goods are the scan authors' own invented brands. Signs, screens, shop names, rooms behind glass, cars and rain are original and made in code. Sign lettering uses fonts already on the Mac. Rebuild with `python3 tools/rooftop/build_props.py <folder>`.

## Fantasy land (`src/assets/fantasy/`)

| Part | Source | Author | License |
|---|---|---|---|
| `golden_gate_hills` | `polyhaven.com/a/golden_gate_hills` | Dimitrios Savva, Jarod Guest | CC0 1.0 |
| `modular_fort_01` | `polyhaven.com/a/modular_fort_01` | Rico Cilliers | CC0 1.0 |
| `rock_face_01` | `polyhaven.com/a/rock_face_01` | Dario Barresi | CC0 1.0 |
| `rock_face_02` | `polyhaven.com/a/rock_face_02` | Dario Barresi, Rico Cilliers | CC0 1.0 |
| `rock_moss_set_01` | `polyhaven.com/a/rock_moss_set_01` | Kless Gyzen | CC0 1.0 |
| `rock_moss_set_02` | `polyhaven.com/a/rock_moss_set_02` | Kless Gyzen | CC0 1.0 |
| `fern_02` | `polyhaven.com/a/fern_02` | Rob Tuytel, Rico Cilliers | CC0 1.0 |
| `flower_gazania` | `polyhaven.com/a/flower_gazania` | James Ray Cock, Jenelle van Heerden | CC0 1.0 |
| `flower_ursinia` | `polyhaven.com/a/flower_ursinia` | Jenelle van Heerden, Rico Cilliers | CC0 1.0 |
| `periwinkle_plant` | `polyhaven.com/a/periwinkle_plant` | Amal Kumar | CC0 1.0 |
| `shrub_03` | `polyhaven.com/a/shrub_03` | Rico Cilliers | CC0 1.0 |
| `gothic_statue` | `polyhaven.com/a/gothic_statue` | Benny Weimer | CC0 1.0 |
| Blossom trees: trunk and branches | Jacaranda Tree (`jacaranda_tree`), Poly Haven, `polyhaven.com/a/jacaranda_tree` | Rob Tuytel, Rico Cilliers | CC0 1.0 |
| `leafy_grass` | `polyhaven.com/a/leafy_grass` | Charlotte Baglioni | CC0 1.0 |
| `mossy_cobblestone` | `polyhaven.com/a/mossy_cobblestone` | Sơn Nguyễn | CC0 1.0 |
| `mossy_rock` | `polyhaven.com/a/mossy_rock` | Rob Tuytel | CC0 1.0 |

The sky photo shows the Golden Gate Highlands in South Africa. Grass, the floating slab, its carved marks and the drifting dust are original and made in code. Nothing comes from another game. Rebuild with `tools/rooftop/build_fantasy.py`.

## Closer faces and wet ground (2026-12-29)

Chris asked for "faces hyper-realistic, even more realistic with shading textures" and "reflections kind of on the ground". Before and after: `docs/rooftop/faces2-*.jpg` (before on the left) and `docs/rooftop/mirror-*.jpg` (before on top).

**Faces.** `tools/rooftop/skin_detail.py` is a second step after `build_fighter.py`. It reads the finished body and the first skin pictures, and draws everything new itself. Run `python3 tools/rooftop/skin_detail.py src/assets/rooftop` (about 40 seconds). `src/rooftop/skin.ts` holds how skin and eyes take light.
- **Color:** redder nose, cheeks and ears, freckles and a few moles, cooler skin under the eyes, short beard hairs drawn one by one, a soft hairline, and hair-by-hair eyebrows. A patch of the wrong color on the neck is gone.
- **Light:** the shine has two layers, a dull one and a thin oily one. Shade starts softly with a red edge. Light passes through the ears and nostrils. Lips and lid rims are wet.
- **Folds:** the forehead, the frown, the lines beside the mouth and the corners of the eyes fold with each expression. The shader reads the expression from the body's own face shapes, so `HumanBody` did not change.
- **Eyes:** new irises that lie behind a clear wet dome.
- **A fault found on the way:** the older "light enters skin" code had no effect. Three.js had reworded the line it replaced, so the swap silently did nothing. `swap()` in `skin.ts` now warns in the browser console when a line is missing. In a shout, the inside of the cheek also came through the skin beside the mouth. It no longer does.
- **Cirrus** has the same skin light and pores on his arms and feet. Flare, Veil and VESPER did not change.

**Ground.** `src/rooftop/mirror.ts` draws the fighters and their sparks a second time from below the ground, right before the main picture and from the same pose. The Garden road has puddles, the Neon deck is wetter in front, and the Rooftop has standing water that also mirrors the machines and the sky.
- **Not a true mirror:** the lens is low, so a true mirror shows only shoes before the ground ends. The reflection is pressed to between a third and a fifth of its height and starts just behind the heels (`PRESS` in `world.ts`).
- **The lens sits slightly higher** on the Neon and Rooftop maps, so more ground shows. Nothing on the fight's own plane moves.
- **Not in the reflection:** slashes, shields and other effects drawn on the 2D canvas, and the finest hair.
- **Off on a busy Mac:** the separate fighter reflection stops when the game goes into its lighter mode.

**Tried and rejected:** a true-height reflection (only shoes showed), stronger red in cheeks and lids (looked like a rash), deeper frown lines (looked carved), and painted damp patches on the Rooftop (looked like pale stains until they mirrored the machines).

**Speed**, at the default quality with no frame limit, old and new builds in turn on this MacBook, pictures a second:

| Map | Before | After | Change |
|---|---|---|---|
| Garden (3 runs each) | 77 | 74 | 4% slower |
| Neon city (3 runs each) | 71 | 67 | 5% slower |
| Rooftop (2 runs each) | 222 and 169 | 185 and 181 | up to 17% slower, about 1 ms a picture |

With the normal limit all three maps held 60 a second before and after, with no late pictures in 6 seconds. The last color changes came after these runs.

## OPAL

OPAL has no model or picture files. The body is built in code (`src/render3d/opal-body.ts`). Its look follows a picture Chris pasted on 2026-12-29: a round cream hood with a smile-shaped opening, a peach face with two black eyes, a bell gown and bell sleeves. The picture carried an "AI modified" label and no artist's name. Check who made it before showing the game in public.

`docs/rooftop/opal.jpg` shows OPAL standing, rolling and striking on the three maps. In 24 CPU games at level 9 against each fighter, OPAL won 11 against BLAZE, 15 against WRAITH, GRANITE and VESPER, 6 against KESTREL, 22 against HARRIER and 23 against TALOS.

## TANGO

TANGO has no model or picture files either. The body is built in code (`src/render3d/tango-body.ts`). Its look follows the second picture Chris pasted on 2026-12-29: an orange enamel box with a dark screen, a lens on each side, teardrop arms with black hose hands, a white canister, an antenna, a red heart light and red boots. The picture names no artist. Check who made it before showing the game in public.

`docs/rooftop/tango.jpg` shows TANGO standing and in four moves on the three maps. In 24 CPU games at level 9 against each fighter, TANGO won 13 against BLAZE, GRANITE and VESPER, 19 against WRAITH, 17 against OPAL, 4 against KESTREL, 23 against HARRIER and 24 against TALOS.

## Rebuild the fighter

1. Put the source files in `assets/models/mh/` (git ignores this folder). The copies used on 2026-12-24 are there on this Mac.
2. Make a Python environment with `numpy`, `scipy` and `Pillow`.
3. Run `python tools/rooftop/build_fighter.py assets/models/mh src/assets/rooftop`. It takes about 15 seconds.
4. Run `python3 tools/rooftop/skin_detail.py src/assets/rooftop` to draw the face pictures again from the new body.
