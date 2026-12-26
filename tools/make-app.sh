#!/bin/bash
# Build Instinct (one page, and a folder of big files that it reads when it needs them) and install a launcher at ~/Applications/Instinct.app.
# The launcher opens the game full screen in its own Chrome window (Exit game in the menus, or Cmd+Q, quits).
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
cp -R dist/data "$APP/Contents/Resources/data"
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

# Already open? Then show that window, or a second game would run behind the first and slow it down.
# A copy opened before the last update, or one with no window left, is closed first.
running() { pgrep -o -f "^/Applications/Google Chrome.app/Contents/MacOS/Google Chrome .*--user-data-dir=$PROFILE( |$)"; }
if game="$(running)"; then
  answer="$(osascript -l JavaScript - "$game" "$HERE/index.html" <<'JS'
ObjC.import("AppKit");
ObjC.import("CoreGraphics");
function run([pid, file]) {
  const game = $.NSRunningApplication.runningApplicationWithProcessIdentifier(+pid);
  const made = $.NSFileManager.defaultManager.attributesOfItemAtPathError(file, null).objectForKey("NSFileModificationDate");
  const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(0, 0)));
  const open = list.some((w) => w.kCGWindowOwnerPID === +pid && w.kCGWindowBounds.Height > 100);
  if (open && game.launchDate.timeIntervalSinceDate(made) > 0) {
    game.activateWithOptions(3);
    return "shown";
  }
  game.terminate;
  return "closed";
}
JS
)"
  [ "$answer" = "shown" ] && exit 0
  for _ in $(seq 20); do running >/dev/null || break; sleep 0.25; done
fi

open -na "Google Chrome" --args \
  --app="file://$HERE/index.html" \
  --user-data-dir="$PROFILE" \
  --no-first-run --no-default-browser-check \
  --autoplay-policy=no-user-gesture-required \
  --start-fullscreen

# On a Mac, Chrome goes on running after its last window closes. So wait for this copy of Chrome to
# have no window left, then quit it. Its menu bar strips also count as windows, so skip the thin ones.
export PROFILE
export -f running
/bin/bash -c '
for _ in $(seq 40); do
  game="$(running)" && break
  sleep 0.5
done
[ -n "$game" ] && exec osascript -l JavaScript - "$game" <<"JS"
ObjC.import("AppKit");
ObjC.import("CoreGraphics");
function run([pid]) {
  const game = $.NSRunningApplication.runningApplicationWithProcessIdentifier(+pid);
  let seen = false;
  for (let gone = 0; !game.terminated; delay(1)) {
    const list = ObjC.castRefToObject($.CGWindowListCopyWindowInfo(0, 0));
    const open = ObjC.deepUnwrap(list).some((w) => w.kCGWindowOwnerPID === +pid && w.kCGWindowBounds.Height > 100);
    list.release; // Without this the list stays in memory: 250 MB after an hour.
    seen = seen || open;
    gone = open ? 0 : gone + 1;
    if (seen && gone >= 2) return void game.terminate;
  }
}
JS
' >/dev/null 2>&1 &
disown
SH
chmod +x "$APP/Contents/MacOS/instinct"

# An older copy also sits in /Applications (the one Spotlight and the Dock open). Keep its game
# file, launcher and icon the same, or it goes on opening the old game.
if [ -d "/Applications/Instinct.app/Contents/Resources" ]; then
  rm -rf "/Applications/Instinct.app/Contents/Resources/data"
  cp -R dist/data "/Applications/Instinct.app/Contents/Resources/data"
  cp dist/index.html "/Applications/Instinct.app/Contents/Resources/index.html"
  cp "$APP/Contents/MacOS/instinct" "/Applications/Instinct.app/Contents/MacOS/instinct"
  cp "$APP/Contents/Resources/Instinct.icns" "/Applications/Instinct.app/Contents/Resources/Instinct.icns"
  touch "/Applications/Instinct.app"
  echo "Updated /Applications/Instinct.app"
fi

# Make Finder notice the new icon.
touch "$APP"
echo "Installed $APP"
