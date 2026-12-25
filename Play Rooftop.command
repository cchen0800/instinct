#!/bin/bash
# Double-click to play the rooftop experiment. It builds the game if needed, starts it on this Mac
# only, and opens it in the browser. Close the Terminal window to stop it.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:$PATH"
[ -d node_modules ] || npm ci
[ -f dist/index.html ] || npm run build
URL="http://localhost:4219/?rooftop"
if curl -s -o /dev/null "http://localhost:4219/"; then
  open "$URL"
else
  (sleep 1.5; open "$URL") &
  npx vite preview --port 4219 --strictPort
fi
