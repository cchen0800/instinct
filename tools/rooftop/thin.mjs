// Fewer triangles for a scanned shape, keeping its outline and picture coordinates.
//   node thin.mjs <folder with node_modules/meshoptimizer> <positions f32> <indices u32> <triangles wanted> <out>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const [lib, pos, idx, want, out] = process.argv.slice(2);
const { MeshoptSimplifier: S } = createRequire(`${lib}/`)('meshoptimizer');
await S.ready;
const f32 = (p) => { const b = readFileSync(p); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const i = readFileSync(idx);
const index = new Uint32Array(i.buffer.slice(i.byteOffset, i.byteOffset + i.length));
let [r] = S.simplify(index, f32(pos), 3, want * 3, 0.08, []);
if (r.length > want * 4.5) [r] = S.simplifySloppy(index, f32(pos), 3, null, want * 3, 0.2);
writeFileSync(out, Buffer.from(r.buffer, r.byteOffset, r.byteLength));
