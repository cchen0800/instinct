#!/usr/bin/env bash
# Every pair of fighters, CPU level 9 against level 9, on every stage.
# Prints the share of games each fighter wins. Usage: tools/round-robin.sh [games per pair per stage=3] [fighters...]
set -u
G=${1:-3}
shift || true
C=("$@")
[ ${#C[@]} -eq 0 ] && C=($(node -e 'import("./src/characters/index.ts").then((m) => console.log(m.EVERYONE.map((c) => c.id).join(" ")))'))
D=$(mktemp -d "${TMPDIR:-/tmp}/rr.XXXX")
for s in proving final skyline forge; do
  for ((i = 0; i < ${#C[@]}; i++)); do for ((j = i + 1; j < ${#C[@]}; j++)); do
    echo "$s ${C[$i]} ${C[$j]}"
  done; done
done | xargs -P 10 -L 1 bash -c 'node tools/cpu-test.ts 9 9 '"$G"' "$0" "$1" "$2" > "'"$D"'/$0-$1-$2.txt" 2>&1'
node -e '
const fs = require("fs"), d = process.argv[1], w = {}, n = {}, sd = {}, vs = {}; let to = 0;
for (const f of fs.readdirSync(d)) {
  const [, a, b] = f.replace(".txt", "").split("-");
  const line = fs.readFileSync(d + "/" + f, "utf8").split("\n").find((l) => l.startsWith("{\"wins\""));
  if (!line) { console.log("no result in " + f); continue; }
  const r = JSON.parse(line), all = r.wins[0] + r.wins[1];
  for (const [x, y, k] of [[a, b, 0], [b, a, 1]]) {
    w[x] = (w[x] || 0) + r.wins[k]; n[x] = (n[x] || 0) + all; sd[x] = (sd[x] || 0) + r.sds[k];
    const v = ((vs[x] ??= {})[y] ??= [0, 0]); v[0] += r.wins[k]; v[1] += all;
  }
  to += r.timeouts;
}
for (const x of Object.keys(w).sort((p, q) => w[q] / n[q] - w[p] / n[p])) console.log(x.padEnd(9), String(Math.round(100 * w[x] / n[x])).padStart(3) + "%", " self-KOs", String(sd[x]).padStart(3), " against:", Object.entries(vs[x]).map(([y, [k, m]]) => y + " " + Math.round(100 * k / m)).join(", "));
console.log("timeouts", to);
' "$D"
echo "details in $D"
