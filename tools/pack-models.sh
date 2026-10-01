#!/usr/bin/env bash
# Pack the raw 3D models in assets/models into small .glb files in src/assets, which the build
# inlines. Textures shrink to 1024 px and turn into WebP.
# Raw sources (CC0, public domain), downloaded 2026-09-30:
#   Quaternius "Universal Base Characters" (free version), Godot - UE folder, from the mirror
#   github.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender. Two texture paths in the .gltf files
#   were fixed by hand (T_Eye_Normal_png.png and T_Hair_1_Normal_png.png drop the "_png").
#   Quaternius medieval sword, from github.com/trebeljahr/quaternius-showcase (public/glb/medieval_weapons_pack/Sword.glb).
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d)
for s in Male Female; do
  low=$(echo "$s" | tr 'A-Z' 'a-z')
  npx gltf-transform resize "assets/models/base/Superhero_${s}_FullBody.gltf" "$T/$low.glb" --width 1024 --height 1024
  npx gltf-transform webp "$T/$low.glb" "src/assets/hero-$low.glb"
done
cp assets/models/Sword.glb src/assets/sword.glb
ls -la src/assets
