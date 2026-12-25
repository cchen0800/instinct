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

## Rebuild the fighter

1. Put the source files in `assets/models/mh/` (git ignores this folder). The copies used on 2026-12-24 are there on this Mac.
2. Make a Python environment with `numpy`, `scipy` and `Pillow`.
3. Run `python tools/rooftop/build_fighter.py assets/models/mh src/assets/rooftop`. It takes about 15 seconds.
