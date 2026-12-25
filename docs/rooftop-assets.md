# Rooftop assets

Where every outside file in `src/assets/rooftop/` comes from. All are CC0 (public domain), so no credit is required. The game uses local copies only.

## Fighter

| Part | Source | Author | License |
|---|---|---|---|
| Body shape, bones, skin picture, eyes, eyebrows | MakeHuman base mesh and system assets, `github.com/makehumancommunity/makehuman` (`makehuman/data`) and `files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip` | MakeHuman team (Data Collection AB, Joel Palmius, Jonas Hauquier) | CC0 1.0, see `LICENSE.ASSETS.md` in that repository |
| Jacket and jeans (`male_casualsuit05`), shoes (`shoes02`), hair (`short01`, `short02`) | The same system assets pack | MakeHuman team | CC0 1.0 |
| Gloves | Original: grown from the MakeHuman base hands (CC0) by `build_fighter.py` | This project | CC0 base |
| Leather grain in the jacket sleeves and gloves (`fabric_leather_02`) | Poly Haven, `polyhaven.com/a/fabric_leather_02` | Rob Tuytel | CC0 1.0 |

The outfits are original: colors, sleeve bands, the flame on the back, wear and dust are painted by `tools/rooftop/build_fighter.py`. Two shoe models from the pack (`shoes05`, `shoes06`) show real brand marks, so they are not used. A community glove model was also rejected: its pack lists CC0, but the file itself says AGPL3.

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
| `rollershutter_window_01` | `polyhaven.com/a/rollershutter_window_01` | MP | CC0 1.0 |
| `modular_airduct_rectangular_01` | `polyhaven.com/a/modular_airduct_rectangular_01` | James Ray Cock | CC0 1.0 |
| `modular_airduct_circular_01` | `polyhaven.com/a/modular_airduct_circular_01` | Riley Queen | CC0 1.0 |
| `modular_industrial_pipes_01` | `polyhaven.com/a/modular_industrial_pipes_01` | Jorge Camacho | CC0 1.0 |
| `security_camera_01` | `polyhaven.com/a/security_camera_01` | Alexander Otterbeck, Yann Kervran | CC0 1.0 |
| `utility_box_01` | `polyhaven.com/a/utility_box_01` | James Ray Cock | CC0 1.0 |
| `utility_box_02` | `polyhaven.com/a/utility_box_02` | James Ray Cock | CC0 1.0 |
| `power_box_01` | `polyhaven.com/a/power_box_01` | Rico Cilliers, Yann Kervran | CC0 1.0 |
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
| Tower walls: Facade007, 009, 012, 013, 015, 016, 017, 021A | `ambientcg.com` | ambientCG (Lennart Demes) | CC0 1.0 |

The hologram uses the fighter's MakeHuman body. Signs, screens, shop names, rooms behind glass, cars and rain are original and made in code. Sign lettering uses fonts already on the Mac. Rebuild with `python3 tools/rooftop/build_props.py <folder>`.

## Rebuild the fighter

1. Put the source files in `assets/models/mh/` (git ignores this folder). The copies used on 2026-12-24 are there on this Mac.
2. Make a Python environment with `numpy`, `scipy` and `Pillow`.
3. Run `python tools/rooftop/build_fighter.py assets/models/mh src/assets/rooftop`. It takes about 15 seconds.
