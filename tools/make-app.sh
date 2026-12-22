#!/bin/bash
# Build Instinct into one HTML file and install a launcher at ~/Applications/Instinct.app.
# The launcher opens the game full screen in its own Chrome window (Cmd+Q quits).
# Run again after any change to update the installed game.
set -euo pipefail
cd "$(dirname "$0")/.."

npm run build
node tools/icon.ts >/dev/null

APP="$HOME/Applications/Instinct.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

# Icon: every size macOS wants, from the 1024 px render.
ICONSET="out/Instinct.iconset"
rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z "$s" "$s" out/icon-1024.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) out/icon-1024.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/Instinct.icns"

# The game itself travels inside the app, so it keeps working if the repo moves.
cp dist/index.html "$APP/Contents/Resources/index.html"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Instinct</string>
  <key>CFBundleDisplayName</key><string>Instinct</string>
  <key>CFBundleIdentifier</key><string>com.chris.instinct</string>
  <key>CFBundleVersion</key><string>0.1</string>
  <key>CFBundleShortVersionString</key><string>0.1</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>instinct</string>
  <key>CFBundleIconFile</key><string>Instinct</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

cat > "$APP/Contents/MacOS/instinct" <<'SH'
#!/bin/bash
# Open the game in a dedicated Chrome profile: no tabs, no extensions, saves kept between runs.
HERE="$(cd "$(dirname "$0")/../Resources" && pwd)"
PROFILE="$HOME/Library/Application Support/Instinct/chrome"
mkdir -p "$PROFILE"
exec open -na "Google Chrome" --args \
  --app="file://$HERE/index.html" \
  --user-data-dir="$PROFILE" \
  --no-first-run --no-default-browser-check \
  --autoplay-policy=no-user-gesture-required \
  --start-fullscreen
SH
chmod +x "$APP/Contents/MacOS/instinct"

# An older copy also sits in /Applications (the one Spotlight and the Dock open). Keep its game
# file the same, or it goes on showing the old game.
if [ -d "/Applications/Instinct.app/Contents/Resources" ]; then
  cp dist/index.html "/Applications/Instinct.app/Contents/Resources/index.html"
  echo "Updated /Applications/Instinct.app"
fi

# Make Finder notice the new icon.
touch "$APP"
echo "Installed $APP"
