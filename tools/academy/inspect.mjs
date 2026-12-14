#!/usr/bin/env node
// Inspect a building model before it goes into the Academy.
//   node tools/academy/inspect.mjs path/to/model.glb   (or .gltf)
// Prints: size (and a guess of the units), triangles, meshes, materials and textures, node names
// (room / door / stairs / COL_ names are flagged), compression, and what to do next.
// Reads only the glTF JSON and accessor min/max, so it needs no dependencies and is fast on big files.
import { readFileSync } from 'node:fs';
import { extname, basename } from 'node:path';

const file = process.argv[2];
if (!file) { console.error('usage: node tools/academy/inspect.mjs <model.glb|model.gltf>'); process.exit(1); }
const ext = extname(file).toLowerCase();
if (!['.glb', '.gltf'].includes(ext)) { console.error(`${basename(file)}: convert it to .glb first (Blender: File › Export › glTF 2.0, format "glTF Binary").`); process.exit(1); }

const buf = readFileSync(file);
let gltf;
if (ext === '.glb') {
  if (buf.readUInt32LE(0) !== 0x46546c67) { console.error('Not a GLB file (bad magic).'); process.exit(1); }
  const len = buf.readUInt32LE(12); gltf = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
} else gltf = JSON.parse(buf.toString('utf8'));

const nodes = gltf.nodes ?? [], meshes = gltf.meshes ?? [], acc = gltf.accessors ?? [];
// world transforms (TRS or matrix) to get the real bounding box
const mul = (a, b) => { const r = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) r[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return r; };
const trs = n => {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0, 2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0, 2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
};
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
let tris = 0, colTris = 0, prims = 0, meshNodes = 0;
const names = [], collision = [];
const COL = /^(col|collision|collider)([_\-\s.]|$)/i, ROOMISH = /(room|class|lab|hall|corridor|lobby|door|stair|elevator|lift|floor|level|wc|toilet|office)/i;
const walk = (i, parent, path) => {
  const n = nodes[i], m = mul(parent, trs(n)), name = n.name ?? `node${i}`, p = [...path, name];
  names.push({ name, depth: path.length, mesh: n.mesh !== undefined });
  if (n.mesh !== undefined) {
    meshNodes++; const isCol = p.some(x => COL.test(x)); if (isCol) collision.push(name);
    for (const pr of meshes[n.mesh].primitives) {
      prims++; const a = acc[pr.attributes.POSITION]; if (!a) continue;
      const cnt = pr.indices !== undefined ? acc[pr.indices].count : a.count; if ((pr.mode ?? 4) === 4) { if (isCol) colTris += cnt / 3; else tris += cnt / 3; }
      // quantized (KHR_mesh_quantization) positions: normalized integers, scaled back by the node transform
      const nq = a.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 })[a.componentType] ?? 1 : 1;
      if (a.min && a.max && !isCol) for (let c = 0; c < 8; c++) {
        const v = [c & 1 ? a.max[0] : a.min[0], c & 2 ? a.max[1] : a.min[1], c & 4 ? a.max[2] : a.min[2]].map(x => x / nq);
        for (let k = 0; k < 3; k++) { const w = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]; min[k] = Math.min(min[k], w); max[k] = Math.max(max[k], w); }
      }
    }
  }
  for (const c of n.children ?? []) walk(c, m, p);
};
const scene = gltf.scenes?.[gltf.scene ?? 0];
for (const r of scene?.nodes ?? []) walk(r, I, []);

const size = max.map((v, k) => v - min[k]), big = Math.max(size[0], size[2]);
const unit = big > 4000 ? ['millimetres', 0.001] : big > 400 ? ['centimetres', 0.01] : big > 150 ? ['inches or a very big site', 0.0254] : ['metres', 1];
const ext2 = [...(gltf.extensionsUsed ?? [])];
const f = n => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

console.log(`\n${basename(file)}  (${(buf.length / 1048576).toFixed(1)} MB, glTF ${gltf.asset?.version ?? '?'}${gltf.asset?.generator ? `, made with ${gltf.asset.generator}` : ''})\n`);
console.log(`Size in file units   ${f(size[0])} x ${f(size[2])} wide, ${f(size[1])} tall   (Y is up in glTF)`);
console.log(`Units guess          ${unit[0]} → "scale": ${unit[1]} in building.json  →  ${f(size[0] * unit[1])} x ${f(size[2] * unit[1])} m, ${f(size[1] * unit[1])} m tall`);
console.log(`Ground level         y = ${f(min[1] * unit[1])} m after scaling (the loader does not move a configured model; set "position" to lift or lower it)`);
console.log(`Geometry             ${f(Math.round(tris))} visible triangles in ${meshNodes} mesh nodes (${prims} primitives)`);
console.log(`Materials/textures   ${(gltf.materials ?? []).length} materials, ${(gltf.images ?? []).length} images`);
console.log(`Compression          ${ext2.length ? ext2.join(', ') : 'none'}`);
console.log(`Collision meshes     ${collision.length ? `${collision.length} (COL_...), ${f(Math.round(colTris))} triangles → physics uses only these` : 'none → every mesh collides'}`);
console.log(`\nQuest 3S budget      ${tris < 300000 ? 'OK' : tris < 1000000 ? 'heavy: fine on PC, may need simplifying for Quest' : 'too heavy for Quest: simplify (Blender Decimate) or split'}`);

const flagged = names.filter(n => ROOMISH.test(n.name) || COL.test(n.name));
console.log(`\nNode names that look like rooms, doors, stairs or floors (${flagged.length}):`);
for (const n of flagged.slice(0, 60)) console.log(`  ${'  '.repeat(Math.min(n.depth, 6))}${n.name}`);
if (flagged.length > 60) console.log(`  … ${flagged.length - 60} more`);
console.log(`\nAll top-level nodes (${(scene?.nodes ?? []).length}):`);
for (const r of (scene?.nodes ?? []).slice(0, 40)) console.log(`  ${nodes[r].name ?? `node${r}`}`);
console.log('\nNext: copy the file to public/academy/models/, set "model" in public/academy/building.json, open academy.html,');
console.log('then write the rooms (bounds, doors, spawns) for this model in building.json. See public/academy/README.md.\n');
