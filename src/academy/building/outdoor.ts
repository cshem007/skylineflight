import * as THREE from 'three';
import type { Manifest, Bounds } from './manifest';
import type { Physics } from '../physics';

// Outdoor buildings (a drone scan of the school from outside): the world around the scan.
//   terrain  the scan's own ground, carried on smoothly past its ragged edge, so there is no void to fall into
//   trees    scenery and obstacles outside the scan
//   fence    the edge of the playable area (walker and drone both stop at it)
//   sky      gradient sky, sun and fog
//   shade    an untextured scan is coloured by surface: paving, walls, roofs (it reads as a building, not grey clay)
// Everything here is generated at load time from the manifest's "outdoor" block and the scan's collision mesh.

export interface Outdoor {
  /** [x0, z0, x1, z1]: the fence. Walking and flying stay inside it. */
  fence: Bounds;
  /** Mean wind, m/s, before the Settings wind slider. Default 3. */
  wind?: number;
  /** Where the wind blows from, degrees (0 = north, 90 = east). Default 270 (the sea breeze, from the west). */
  windFrom?: number;
  /** Highest the drone may fly above its take-off point, metres. Default 40. */
  maxAlt?: number;
  /** Number of trees around the scan. Default 70. */
  trees?: number;
  /** Colour an untextured scan by surface (default true). */
  shade?: boolean;
}

export interface OutdoorWorld {
  group: THREE.Group;
  /** Terrain height under a point (the scan's ground where there is scan). */
  groundAt(x: number, z: number): number;
  /** Is this point over the scan (not the generated terrain)? */
  onScan(x: number, z: number): boolean;
  stats: { cells: number; scanCells: number; trees: number };
}

const CELL = 2, MARGIN = 45;     // grid spacing, and how far the terrain runs past the fence (scenery, lost in the fog)

/** Seeded random, so the trees are in the same place every visit. */
function rng(seed: number) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function buildOutdoor(m: Manifest, o: Outdoor, phys: Physics, scanBounds: THREE.Box3, keepClear: THREE.Vector2[]): OutdoorWorld {
  const group = new THREE.Group(); group.name = 'outdoor';
  const [fx0, fz0, fx1, fz1] = o.fence;
  const x0 = Math.min(fx0, scanBounds.min.x) - MARGIN, z0 = Math.min(fz0, scanBounds.min.z) - MARGIN;
  const x1 = Math.max(fx1, scanBounds.max.x) + MARGIN, z1 = Math.max(fz1, scanBounds.max.z) + MARGIN;
  const nx = Math.ceil((x1 - x0) / CELL) + 1, nz = Math.ceil((z1 - z0) / CELL) + 1, N = nx * nz;
  const h = new Float32Array(N), known = new Uint8Array(N), roofOnly = new Uint8Array(N);
  const gx = (i: number) => x0 + i * CELL, gz = (j: number) => z0 + j * CELL;

  // 1. sample the scan's ground: the lowest surface in each column (not a roof). Columns with only a roof stay unknown.
  const top = scanBounds.max.y + 1, bottom = scanBounds.min.y - 2, cap = scanBounds.min.y + 6;
  const edge: number[] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = gx(i), z = gz(j);
    if (x < scanBounds.min.x - 1 || x > scanBounds.max.x + 1 || z < scanBounds.min.z - 1 || z > scanBounds.max.z + 1) continue;
    const spots = phys.standingSpots(x, z, top, bottom, 0.3), y = spots[spots.length - 1];
    if (y !== undefined && y < cap) { h[j * nx + i] = y; known[j * nx + i] = 1; }
    else if (Number.isFinite(phys.groundBelow(new THREE.Vector3(x, top, z), 0))) roofOnly[j * nx + i] = 1;   // under the building: a roof, no ground
  }
  // photogrammetry cannot see under overhangs: there the lowest surface is a ledge, not the ground. A known cell well above
  // its known neighbours is one of those; give it their level so the terrain never pokes up through the scan
  const fixedH = h.slice();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!known[k]) continue; const near: number[] = [];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ii = i + di, jj = j + dj; if ((di || dj) && ii >= 0 && jj >= 0 && ii < nx && jj < nz && known[jj * nx + ii]) near.push(h[jj * nx + ii]); }
    if (near.length < 3) continue; near.sort((a, b) => a - b); const med = near[near.length >> 1];
    if (h[k] > med + 0.5) fixedH[k] = med;
  }
  h.set(fixedH);
  let scanCells = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!known[k]) continue; scanCells++;
    // edge samples: known cells next to an unknown one set the level the terrain settles to far away
    if ((i > 0 && !known[k - 1]) || (i < nx - 1 && !known[k + 1]) || (j > 0 && !known[k - nx]) || (j < nz - 1 && !known[k + nx])) edge.push(h[k]);
  }
  if (!scanCells) throw new Error('outdoor: found no ground in the scan');
  edge.sort((a, b) => a - b);
  const base = edge[Math.floor(edge.length * 0.3)] ?? 0;     // low side of the edge: the land falls away a little, it does not climb

  // 2. fill the rest smoothly (Laplace relaxation from the scan's edge out to the base level at the far border)
  // under the building the terrain dips below the ground, so it can never poke up through the scan's walls or paving
  for (let k = 0; k < N; k++) if (!known[k]) h[k] = roofOnly[k] ? Math.min(base, edge[0]) - 0.8 : base;
  const fixed = (i: number, j: number) => known[j * nx + i] || roofOnly[j * nx + i] || i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
  for (let it = 0; it < 500; it++) {
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      if (fixed(i, j)) continue; const k = j * nx + i;
      h[k] += 1.6 * ((h[k - 1] + h[k + 1] + h[k - nx] + h[k + nx]) * 0.25 - h[k]);   // over-relaxed Gauss-Seidel: converges in a few hundred passes
    }
  }
  // distance from the scan, in cells (for colour, tree spacing and gentle rolling far away)
  const dist = new Float32Array(N).fill(1e9);
  for (let k = 0; k < N; k++) if (known[k] || roofOnly[k]) dist[k] = 0;
  for (let pass = 0; pass < 2; pass++) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {   // two-pass chamfer distance
    const jj = pass ? nz - 1 - j : j, ii = pass ? nx - 1 - i : i, k = jj * nx + ii, s = pass ? 1 : -1;
    if (ii + s >= 0 && ii + s < nx) dist[k] = Math.min(dist[k], dist[k + s] + 1);
    if (jj + s >= 0 && jj + s < nz) dist[k] = Math.min(dist[k], dist[k + s * nx] + 1);
    if (ii + s >= 0 && ii + s < nx && jj + s >= 0 && jj + s < nz) dist[k] = Math.min(dist[k], dist[k + s * nx + s] + 1.414);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (known[k]) { h[k] -= 0.1; continue; } if (roofOnly[k]) continue;          // under the scan: just below it, so the scan's own ground shows
    const far = THREE.MathUtils.smoothstep(dist[k], 4, 20), x = gx(i), z = gz(j);
    h[k] += far * (0.35 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.06) + 0.2 * Math.sin(x * 0.17 + z * 0.11));
  }
  const groundAt = (x: number, z: number) => {
    const fi = THREE.MathUtils.clamp((x - x0) / CELL, 0, nx - 1.001), fj = THREE.MathUtils.clamp((z - z0) / CELL, 0, nz - 1.001);
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * nx + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + nx] * (1 - u) + h[k + nx + 1] * u) * v;
  };
  const distAt = (x: number, z: number) => dist[THREE.MathUtils.clamp(Math.round((z - z0) / CELL), 0, nz - 1) * nx + THREE.MathUtils.clamp(Math.round((x - x0) / CELL), 0, nx - 1)];
  const onScan = (x: number, z: number) => distAt(x, z) < 1;

  // 3. terrain mesh: grass, worn to dirt along the scan's edge
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), uv = new Float32Array(N * 2), r = rng(7);
  const grass = new THREE.Color(0x6f8f4a), dry = new THREE.Color(0x9a9a62), dirt = new THREE.Color(0x8b7d66), c = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = gx(i), z = gz(j);
    pos.set([x, h[k], z], k * 3); uv.set([x / 4, z / 4], k * 2);
    c.copy(grass).lerp(dry, 0.35 + 0.35 * Math.sin(x * 0.13) * Math.cos(z * 0.09) + 0.15 * r()).lerp(dirt, 1 - THREE.MathUtils.smoothstep(dist[k], 0.5, 3));
    col.set([c.r, c.g, c.b], k * 3);
  }
  const ind: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; ind.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tg.setIndex(ind); tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: grassTexture(), vertexColors: true, roughness: 1 }));
  terrain.name = 'terrain'; terrain.userData.collide = true; group.add(terrain);

  // 4. trees: outside the scan, off the fence line, not on the pad or the spawn
  const want = o.trees ?? 70, trees: { x: number; z: number; s: number; y: number }[] = [], tr = rng(11);
  for (let tries = 0; trees.length < want && tries < want * 40; tries++) {
    const x = x0 + 6 + tr() * (x1 - x0 - 12), z = z0 + 6 + tr() * (z1 - z0 - 12), d = distAt(x, z) * CELL;
    if (d < 5) continue;
    const nearFence = (Math.abs(x - fx0) < 3 || Math.abs(x - fx1) < 3) && z > fz0 - 3 && z < fz1 + 3 || (Math.abs(z - fz0) < 3 || Math.abs(z - fz1) < 3) && x > fx0 - 3 && x < fx1 + 3;
    if (nearFence || keepClear.some(p => Math.hypot(p.x - x, p.y - z) < 9) || trees.some(t => Math.hypot(t.x - x, t.z - z) < 5.5)) continue;
    // fewer trees in the open field right around the school, more toward the edge
    if (d < 14 && tr() < 0.6) continue;
    trees.push({ x, z, s: 0.75 + tr() * 0.6, y: groundAt(x, z) });
  }
  if (trees.length) { const t = treeMesh(trees, tr); t.userData.collide = true; group.add(t); }

  // 5. fence: posts, rails and a see-through mesh panel that follows the ground
  group.add(fenceMesh(o.fence, groundAt));

  return { group, groundAt, onScan, stats: { cells: N, scanCells, trees: trees.length } };
}

/** Colour an untextured scan by what each surface is: ground paving, walls, roofs, undersides. */
export function shadeScan(root: THREE.Object3D, groundAt: (x: number, z: number) => number) {
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  const pave = new THREE.Color(0xa8a297), wall = new THREE.Color(0xe9e2d2), wallLow = new THREE.Color(0xc9bfac), roof = new THREE.Color(0x8e8a86), under = new THREE.Color(0xb5ae9f);
  root.updateMatrixWorld(true);
  root.traverse(o => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh || !mesh.visible) return;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[];
    if (mats.some(mt => mt.map)) return;                                   // it has a real texture: leave it
    const g = mesh.geometry, P = g.getAttribute('position'), Nn = g.getAttribute('normal'); if (!Nn) return;
    nm.getNormalMatrix(mesh.matrixWorld);
    const out = new Uint8Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); n.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize();
      const above = v.y - groundAt(v.x, v.z), noise = 0.94 + 0.06 * Math.sin(v.x * 3.1 + v.z * 2.3) * Math.sin(v.y * 4.7);
      if (n.y > 0.7) c.copy(above < 1.2 ? pave : roof);
      else if (n.y < -0.5) c.copy(under);
      else c.copy(wallLow).lerp(wall, THREE.MathUtils.smoothstep(above, 0.2, 1.6));
      c.multiplyScalar(noise);
      out[i * 3] = c.r * 255; out[i * 3 + 1] = c.g * 255; out[i * 3 + 2] = c.b * 255;
    }
    g.setAttribute('color', new THREE.BufferAttribute(out, 3, true));
    for (const mt of mats) { mt.vertexColors = true; mt.color?.set(0xffffff); mt.roughness = 0.92; mt.metalness = 0; mt.needsUpdate = true; }
  });
}

/** Gradient sky dome, sun, and fog for an outdoor building. */
export function outdoorSky(scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2f6fb8'); gr.addColorStop(0.47, '#a9cbe8'); gr.addColorStop(0.5, '#d4e2ec'); gr.addColorStop(0.53, '#8f9a86'); gr.addColorStop(1, '#5d6650');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.name = 'sky'; sky.renderOrder = -1; scene.add(sky);
  scene.background = new THREE.Color(0xa9cbe8);
  scene.fog = new THREE.Fog(0xc8dbe8, 90, 420);
  sun.position.set(-60, 90, 40); sun.intensity = 2.1; sun.color.set(0xfff0d8);
  hemi.intensity = 1.2; hemi.color.set(0xdfeaff); hemi.groundColor.set(0x6b6a55);
  return sky;
}

function grassTexture() {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d')!, r = rng(3);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) { const v = 170 + Math.floor(r() * 85); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * s, r() * s, 1 + r() * 1.5, 2 + r() * 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function treeMesh(trees: { x: number; z: number; s: number; y: number }[], r: () => number) {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (geo: THREE.BufferGeometry, color: THREE.Color) => {
    const n = geo.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const k = 0.85 + 0.3 * r(); a.set([color.r * k, color.g * k, color.b * k], i * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
  };
  for (const t of trees) {
    const trunkH = 2.2 * t.s, crown = 1.8 * t.s * (0.85 + r() * 0.3);
    const trunk = new THREE.CylinderGeometry(0.14 * t.s, 0.2 * t.s, trunkH, 7).toNonIndexed(); trunk.translate(t.x, t.y + trunkH / 2 - 0.1, t.z);
    parts.push(paint(trunk, new THREE.Color(0x5a4332)));
    const top = new THREE.IcosahedronGeometry(crown, 1).toNonIndexed(); top.scale(1, 1.15, 1); top.translate(t.x, t.y + trunkH + crown * 0.8, t.z);
    parts.push(paint(top, new THREE.Color(r() < 0.5 ? 0x4d6b35 : 0x5f7a3a)));
  }
  const g = mergeNonIndexed(parts); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })); m.name = 'trees'; return m;
}

function fenceMesh(b: Bounds, groundAt: (x: number, z: number) => number) {
  const [x0, z0, x1, z1] = b, parts: THREE.BufferGeometry[] = [], panel: number[] = [], H = 1.8;
  const corners: [number, number][] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
  const post = (x: number, z: number) => { const g = new THREE.BoxGeometry(0.07, H + 0.1, 0.07).toNonIndexed(); g.translate(x, groundAt(x, z) + (H + 0.1) / 2 - 0.05, z); parts.push(g); };
  for (let s = 0; s < 4; s++) {
    const [ax, az] = corners[s], [bx, bz] = corners[s + 1], len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 2.5);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, px = ax + (bx - ax) * t0, pz = az + (bz - az) * t0, qx = ax + (bx - ax) * t1, qz = az + (bz - az) * t1;
      const gp = groundAt(px, pz), gq = groundAt(qx, qz);
      post(px, pz);
      // chain-link panel (two triangles), from 2 cm above the ground to the top rail
      panel.push(px, gp + 0.02, pz, qx, gq + 0.02, qz, qx, gq + H, qz, px, gp + 0.02, pz, qx, gq + H, qz, px, gp + H, pz);
    }
  }
  const posts = mergeNonIndexed(parts); posts.computeVertexNormals();
  const group = new THREE.Group(); group.name = 'fence';
  const postMesh = new THREE.Mesh(posts, new THREE.MeshStandardMaterial({ color: 0x7d858c, metalness: 0.6, roughness: 0.45 })); group.add(postMesh);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(panel, 3));
  const uv: number[] = []; for (let i = 0; i < panel.length / 18; i++) uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.computeVertexNormals();
  const link = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: chainTexture(), alphaTest: 0.4, side: THREE.DoubleSide, color: 0xa7b0b8, metalness: 0.5, roughness: 0.5 }));
  link.userData.collide = true; group.add(link);                 // the panels collide (walker and drone stop at them); posts are visual only
  return group;
}

function chainTexture() {
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff'; g.lineWidth = 2.2;
  for (let i = -s; i < s * 2; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke(); g.beginPath(); g.moveTo(i + s, 0); g.lineTo(i, s); g.stroke(); }
  g.fillRect(0, 0, s, 3);                                         // a rail along the top of each panel
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2.5, 1.8); t.anisotropy = 4; return t;
}

function mergeNonIndexed(parts: THREE.BufferGeometry[]) {
  let n = 0; for (const p of parts) n += p.getAttribute('position').count;
  const pos = new Float32Array(n * 3), hasCol = parts.every(p => p.getAttribute('color')), col = hasCol ? new Float32Array(n * 3) : null; let o = 0;
  for (const p of parts) {
    const a = p.getAttribute('position'); pos.set(a.array as Float32Array, o * 3);
    if (col) col.set(p.getAttribute('color').array as Float32Array, o * 3);
    o += a.count; p.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}

/** A take-off pad (amber ring and H) lying on the ground. */
export function padMarker(x: number, y: number, z: number) {
  const g = new THREE.Group(); g.name = 'pad';
  const base = new THREE.Mesh(new THREE.CircleGeometry(0.75, 40), new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.8 })); base.rotation.x = -Math.PI / 2; g.add(base);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb020).multiplyScalar(1.3), toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; g.add(ring);
  const c = document.createElement('canvas'); c.width = c.height = 128; const x2 = c.getContext('2d')!;
  x2.fillStyle = '#ffb020'; x2.font = '700 92px "Space Grotesk", system-ui, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.fillText('H', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const hm = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false })); hm.rotation.x = -Math.PI / 2; hm.position.y = 0.006; g.add(hm);
  g.position.set(x, y + 0.01, z); return g;
}
