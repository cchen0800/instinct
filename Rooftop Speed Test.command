#!/bin/bash
# Double-click to measure drawing speed: 5 minutes on the roof, then 5 minutes in the original look.
# A separate Chrome window opens. Leave it in front and do not use the Mac until it closes.
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:$PATH"
[ -f dist/index.html ] || npm run build
curl -s -o /dev/null "http://localhost:4219/" || { npx vite preview --port 4219 --strictPort >/dev/null 2>&1 & sleep 2; }
caffeinate -d -i node tools/rooftop/bench.ts "${1:-300}" rooftop balanced
caffeinate -d -i node tools/rooftop/bench.ts "${1:-300}" original
echo "Results are in $(pwd)/out"
