#!/bin/bash
# The proof printed after every pass of the night loop. About 20 seconds.
cd "$(dirname "$0")/.."
T="$(mktemp -d)"
npx tsc --noEmit > "$T/types" 2>&1 & A=$!
npx vitest run > "$T/tests" 2>&1 < /dev/null & B=$!
node tools/smoke.ts > "$T/smoke" 2>&1 < /dev/null & C=$!
node tools/feel.ts --check > "$T/feel" 2>&1 < /dev/null & D=$!
wait $A && echo "TYPES ok" || { echo "TYPES FAIL"; head -5 "$T/types"; }
wait $B && R=ok || R=FAIL; echo "TESTS $R $(grep -E '^ +Tests' "$T/tests")"; grep -E "^ FAIL" "$T/tests" | head -5
wait $C && echo "SMOKE ok" || { echo "SMOKE FAIL"; tail -3 "$T/smoke"; }
wait $D; cat "$T/feel"
echo "BRANCH $(git branch --show-current) $(git log --oneline -1)"
