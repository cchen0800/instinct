#!/usr/bin/env bash
# Every pair of fighters, CPU level 9 against level 9, on every stage, all at once.
# Prints each fighter's total wins. Usage: tools/round-robin.sh [games per pair per stage=3]
set -u
G=${1:-3}
C=(blaze wraith harrier kestrel)
D=$(mktemp -d "${TMPDIR:-/tmp}/rr.XXXX")
for s in proving final skyline forge; do
  for ((i = 0; i < 4; i++)); do for ((j = i + 1; j < 4; j++)); do
    node tools/cpu-test.ts 9 9 "$G" "$s" "${C[$i]}" "${C[$j]}" > "$D/$s-${C[$i]}-${C[$j]}.txt" 2>&1 &
  done; done
done
wait
node -e '
const fs = require("fs"), d = process.argv[1], w = {}, sd = {}; let to = 0;
for (const f of fs.readdirSync(d)) {
  const [, a, b] = f.replace(".txt", "").split("-");
  const line = fs.readFileSync(d + "/" + f, "utf8").split("\n").find((l) => l.startsWith("{\"wins\""));
  if (!line) { console.log("no result in " + f); continue; }
  const r = JSON.parse(line);
  w[a] = (w[a] || 0) + r.wins[0]; w[b] = (w[b] || 0) + r.wins[1];
  sd[a] = (sd[a] || 0) + r.sds[0]; sd[b] = (sd[b] || 0) + r.sds[1]; to += r.timeouts;
}
console.log("wins", JSON.stringify(w), "self-KOs", JSON.stringify(sd), "timeouts", to);
' "$D"
echo "details in $D"
