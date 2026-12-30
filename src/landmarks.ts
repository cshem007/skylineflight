import * as THREE from 'three';
import { parisMeshes } from './paris';
import { SURF, surface } from './surface';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Hand-made landmarks, where the map data only has a box. Simple shapes from public dimensions, metres.
// The Eiffel Tower has no night light show on purpose: that show is protected by copyright.
type V = [number, number, number];
export class Kit {
  private g: THREE.BufferGeometry[] = [];
  constructor(private at: THREE.Vector3, private rot = 0) {}
  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation) { const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), k = n.getAttribute('position').count, a = new Float32Array(k * 3); for (let i = 0; i < k; i++) a.set([c.r, c.g, c.b], i * 3); n.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.g.push(n); return this; }
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.ColorRepresentation) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c); }
  lathe(p: [number, number][], c: THREE.ColorRepresentation, x = 0, z = 0, seg = 28) { return this.add(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), seg).translate(x, 0, z), c); }
  beam(a: V, b: V, t: number, c: THREE.ColorRepresentation) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B); if (l < 0.01) return this; const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()), new THREE.Vector3(1, 1, 1)); return this.add(new THREE.BoxGeometry(t, l, t).applyMatrix4(m), c); }
  /** Four-legged lattice tower. half = outer half width at a height, leg = width of one leg (0 = legs have merged). */
  lattice(hs: number[], half: (h: number) => number, leg: (h: number) => number, col: (h: number) => string, t: (h: number) => number) {
    for (let i = 0; i + 1 < hs.length; i++) { const a = hs[i], b = hs[i + 1], A = half(a), B = half(b), la = leg(a), lb = leg(b), c = col((a + b) / 2), w = t(a);
      const face = (p: V, q: V, r: V, s: V) => { this.beam(p, s, w * 0.6, c); this.beam(q, r, w * 0.6, c); this.beam(r, s, w * 0.6, c); };
      if (la > 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const P = (h: number, H: number, l: number, u: number, v: number): V => [sx * (H - u * l), h, sz * (H - v * l)], c4 = [[0, 0], [1, 0], [1, 1], [0, 1]]; c4.forEach(([u, v], k) => { const [u2, v2] = c4[(k + 1) % 4]; this.beam(P(a, A, la, u, v), P(b, B, lb, u, v), w, c); face(P(a, A, la, u, v), P(a, A, la, u2, v2), P(b, B, lb, u, v), P(b, B, lb, u2, v2)); }); }
      else { const c4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; c4.forEach(([x, z], k) => { const [X, Z] = c4[(k + 1) % 4]; this.beam([x * A, a, z * A], [x * B, b, z * B], w, c); face([x * A, a, z * A], [X * A, a, Z * A], [x * B, b, z * B], [X * B, b, Z * B]); }); } }
    return this;
  }
  mesh(o: THREE.MeshStandardMaterialParameters = {}) { const g = mergeGeometries(this.g.map(q => { q.deleteAttribute('uv'); return q; })); g.rotateY(this.rot).translate(this.at.x, this.at.y, this.at.z); const t = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, ...o }), m = new THREE.Mesh(g, o.metalness ? t : surface(t, { layer: SURF.concrete, size: 3.2, strength: 0.85 })); m.name = 'landmark'; return m; }
}
const curve = (p: [number, number][]) => (h: number) => { for (let i = 1; i < p.length; i++) if (h <= p[i][0]) { const [a, x] = p[i - 1], [b, y] = p[i], f = (h - a) / (b - a); return x + (y - x) * f; } return p[p.length - 1][1]; };
const steps = (...r: [number, number, number][]) => { const o: number[] = []; for (const [a, b, n] of r) for (let i = 0; i < n; i++) o.push(a + (b - a) * i / n); o.push(r[r.length - 1][1]); return o; };

function eiffel(k: Kit) {
  const c = '#8a7053', half = curve([[0, 62.5], [20, 52], [40, 42], [57, 35], [80, 27], [115, 19], [150, 13.5], [200, 9], [276, 5.2], [300, 3]]), leg = (h: number) => h < 57 ? 25 - h * 0.17 : h < 116 ? 15.3 - (h - 57) * 0.075 : 0;
  k.lattice(steps([0, 57, 5], [57, 115, 5], [115, 116.5, 1]), half, leg, () => c, h => 1.7 - h * 0.005).lattice(steps([116.5, 200, 9], [200, 276, 11]), half, () => 0, () => c, h => 1.7 - h * 0.004);
  for (const [h, w, t] of [[56, 72, 5], [114, 41, 4.5], [274, 17, 5], [281, 10, 6]]) k.box(w, t, w, 0, h, 0, c); k.box(74, 1, 74, 0, 60.5, 0, '#6d583f').box(43, 1, 43, 0, 118, 0, '#6d583f');
  for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, R = (x: number, y: number, z: number): V => [x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)]; for (let i = 0; i < 14; i++) { const u = Math.PI * i / 14, v = Math.PI * (i + 1) / 14, p = (q: number, r: number) => { const y = 12 + Math.sin(q) * r; return R(Math.cos(q) * r, y, half(y) - 1); }; k.beam(p(u, 37), p(v, 37), 1.5, c).beam(p(u, 41), p(v, 41), 1.2, c).beam(p(u, 37), p(v, 41), 0.8, c); } for (const x of [-52, 52]) for (const z of [-52, 52]) if (s === 0) k.box(27, 4, 27, x * 0.96, -2, z * 0.96, '#b9ae99'); }
  return k.lathe([[3.2, 287], [3.4, 292], [1.6, 298], [1, 300], [0.7, 312], [0.35, 330], [0, 330]], c, 0, 0, 10);
}
function tokyoTower(k: Kit) {
  const O = '#e2532b', W = '#f1eee8', half = curve([[0, 44], [22, 34], [40, 28], [80, 19], [120, 13], [145, 10], [223, 5], [255, 3], [262, 1.4], [333, 0.5]]), col = (h: number) => h < 40 || (h > 78 && h < 120) || (h > 160 && h < 185) || (h > 205 && h < 222) || (h > 262 && h < 285) || h > 308 ? O : W;
  k.lattice(steps([0, 40, 4], [40, 78, 4]), half, h => 13 - h * 0.1, () => O, () => 1.3).lattice(steps([78, 143, 8], [153, 222, 10], [230, 262, 5]), half, () => 0, col, h => 1.2 - h * 0.002);
  k.box(24, 9, 24, 0, 143, 0, W).box(25, 1.2, 25, 0, 147, 0, '#39434d').box(11, 6, 11, 0, 223, 0, W).box(11.6, 1.4, 11.6, 0, 225.5, 0, '#39434d'); for (let h = 262; h < 333; h += 11.8) k.box(2.6 - (h - 262) * 0.024, 11.8, 2.6 - (h - 262) * 0.024, 0, h, 0, col(h + 5));
  return k.box(66, 20, 42, 0, -1, 0, '#d8d3c8').box(68, 1, 44, 0, 18.5, 0, '#a8a49b');
}
function cairoTower(k: Kit) {
  const c = '#dcc3a0', r = curve([[0, 8], [30, 6.7], [100, 6.2], [140, 6.4], [150, 7.4], [157, 9.4]]); k.lathe([[11, 0], [11, 5], [8, 5.2]], '#b79c78').lathe([[3.6, 0], [3.6, 150]], '#c2a783', 0, 0, 16);
  const n = 16; for (let i = 0; i < n; i++) for (const s of [1, -1]) for (let h = 0; h < 156; h += 13) { const a = (i + s * h / 26) / n * 6.283, b = (i + s * (h + 13) / 26) / n * 6.283, h2 = Math.min(157, h + 13); k.beam([Math.cos(a) * r(h), h, Math.sin(a) * r(h)], [Math.cos(b) * r(h2), h2, Math.sin(b) * r(h2)], 0.7, c); }
  return k.lathe([[9.4, 155], [9.8, 158], [9.4, 163], [6.5, 164], [6.5, 169], [4, 170], [3.4, 172], [0.8, 173], [0.5, 187], [0, 187]], '#cfb48e');
}
const monument = (k: Kit) => { const m = (h: number, a: number, H: number, b: number, c: string) => k.add(new THREE.CylinderGeometry(b * Math.SQRT2, a * Math.SQRT2, H - h, 4, 1).rotateY(Math.PI / 4).translate(0, (h + H) / 2, 0), c); k.lathe([[36, 0.25], [36, 0.5], [0, 0.5]], '#cbc5b8'); m(-1, 8.4, 46, 7.6, '#e9e4d8'); m(46, 7.6, 152.4, 5.25, '#ded5c4'); m(152.4, 5.25, 169.3, 0.05, '#e9e4d8'); for (let i = 0; i < 50; i++) { const a = i / 50 * 6.283; k.beam([Math.cos(a) * 34, 0, Math.sin(a) * 34], [Math.cos(a) * 34, 8, Math.sin(a) * 34], 0.18, '#d8d8d8').box(0.05, 1.1, 1.7, Math.cos(a) * 34, 6.7, Math.sin(a) * 34 + 0.9, i % 2 ? '#a83a40' : '#3a4a78'); } return k; };
function congress(k: Kit) {                                                                              // x = towards the lake, z = south
  const w = '#f2f0ea', g = '#5b7482'; k.box(80, 8, 200, 0, 0, 0, g).box(84, 1.4, 204, 0, 8, 0, w).box(84, 1, 204, 0, 0, 0, w); for (let i = -9; i <= 9; i++) k.box(0.9, 8, 0.9, -40.6, 0, i * 10.6, w).box(0.9, 8, 0.9, 40.6, 0, i * 10.6, w);
  k.lathe([[19, 9.4], [18, 13], [14.5, 16.4], [8, 18.8], [0, 19.6]], w, 0, -58, 40).lathe([[14, 9.4], [20, 11.5], [27, 15.5], [31, 19.8], [30.2, 19.8], [0, 18.6]], w, 0, 56, 44);
  for (const z of [-9.5, 9.5]) { k.box(42, 96, 0.8, 80, 0, z - 6, w).box(42, 96, 0.8, 80, 0, z + 6, w).box(41, 95, 11, 80, 0, z, g).box(42, 1.5, 12.4, 80, 95.5, z, w); for (let f = 1; f < 28; f++) k.box(41.4, 0.35, 11.2, 80, f * 3.4, z, w); } k.box(12, 10, 8, 80, 44, 0, w); return k.box(2, 0.6, 14, -46, 0, 0, w).box(26, 0.7, 13, -54, 4, 0, w);
}
function cathedral(k: Kit) { const r = curve([[0, 30], [8, 21.5], [16, 15], [24, 11], [30, 10], [36, 12], [40, 15.5]]); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; for (let h = 0; h < 40; h += 4) k.beam([Math.cos(a) * r(h), h, Math.sin(a) * r(h)], [Math.cos(a) * r(h + 4), h + 4, Math.sin(a) * r(h + 4)], 1.7, '#f4f2ec'); } return k.lathe([[29, 0.3], [20.5, 8], [14, 16], [10.2, 24], [9, 30], [0, 31]], '#6f9fb4', 0, 0, 32).beam([0, 30, 0], [0, 46, 0], 0.5, '#f4f2ec').beam([-2.5, 42, 0], [2.5, 42, 0], 0.5, '#f4f2ec'); }
// Korean palace buildings: red columns, green beams, dark tiled roofs with corners that sweep up.
const TILE = '#4b5054', RED = '#8e3a2c', GREEN = '#3f7a68', GRANITE = '#c9c4b8';
/** Tiled roof over w x d (without the eaves): y = eaves, h = height, out = overhang, top = size of the flat top relative to the wall (0 = ridge). */
function sweep(k: Kit, w: number, d: number, y: number, h: number, out: number, top = 0) {
  const N = 14, M = 7, ring = (t: number) => { const a = w / 2 + out, b = d / 2 + out, r = top ? top : (a - b * 0.62) / a, A = a + (a * r - a) * t, B = b + ((top ? b * top : 0.35) - b) * t, Y = y + h * (0.55 * t + 0.45 * t * t), o: V[] = [];
    for (const [p, q, u, v] of [[-A, B, A, B], [A, B, A, -B], [A, -B, -A, -B], [-A, -B, -A, B]]) for (let i = 0; i < N; i++) { const f = i / N, c = Math.abs(2 * f - 1) ** 3 * (1 - t) ** 2; o.push([p + (u - p) * f, Y + c * out * 0.42, q + (v - q) * f]); } return o; };
  const quads = (P: V[], Q: V[], c: string) => { const a: number[] = []; for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length; a.push(...P[i], ...P[j], ...Q[j], ...P[i], ...Q[j], ...Q[i]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(a.length / 3 * 2), 2)); g.computeVertexNormals(); k.add(g, c); };
  const R = Array.from({ length: M + 1 }, (_, i) => ring(i / M)); for (let i = 0; i < M; i++) quads(R[i], R[i + 1], TILE);
  const low = R[0].map(([x, q, z]): V => [x, q - 0.35, z]); quads(low, R[0], '#8b8a84'); quads(low.map(([x, , z]): V => [x * (w / 2) / (w / 2 + out), y - 0.2, z * (d / 2) / (d / 2 + out)]), low, GREEN);
  for (const c of [0, N, 2 * N, 3 * N]) for (let i = 0; i < M; i++) k.beam(R[i][c], R[i + 1][c], 0.5, '#5b6064'); if (!top) { const [x, q] = R[M][N]; k.box(x * 2 + 0.8, 0.9, 0.7, 0, q - 0.2, 0, '#d9d6cc').box(0.7, 1.7, 0.8, x, q, 0, TILE).box(0.7, 1.7, 0.8, -x, q, 0, TILE); } return k;
}
function hall(k: Kit, w: number, d: number, y: number, h: number, nx: number, nz: number, open = false) { for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (i === 0 || j === 0 || i === nx || j === nz) k.lathe([[0.42, y], [0.38, y + h]], RED, -w / 2 + w * i / nx, -d / 2 + d * j / nz, 8); if (!open) { k.box(w - 1.2, h, d - 1.2, 0, y, 0, '#5a3a2e').box(w - 1, 0.9, d - 1, 0, y, 0, '#b9b2a2'); for (let i = 0; i < nx; i++) for (const s of [-1, 1]) k.box(w / nx - 1.6, h - 2.2, 0.15, -w / 2 + w * (i + 0.5) / nx, y + 1.1, s * (d / 2 - 0.55), '#6f8d7c'); } return k.box(w + 0.6, 1, d + 0.6, 0, y + h - 1, 0, GREEN).box(w + 0.7, 0.25, d + 0.7, 0, y + h - 1.1, 0, '#b5533c'); }
function throneHall(k: Kit) { k.box(52, 3.4, 43, 0, -2, 0, GRANITE).box(43, 1.4, 34, 0, 1.4, 0, '#d6d1c5'); for (const s of [-1, 1]) for (let i = 0; i < 12; i++) k.box(0.4, 1.1, 0.4, s * 21.2, 2.8, -16 + i * 2.9, GRANITE).box(0.4, 1.1, 0.4, s * 25.6, 1.4, -21 + i * 3.8, GRANITE); for (let i = 0; i < 7; i++) k.box(8, 0.4, 0.8, 0, 2.4 - i * 0.4, 17.3 + i * 0.8, '#bdb8ab'); hall(k, 30, 21, 2.8, 6, 5, 5); sweep(k, 30, 21, 8.8, 4, 4.2, 0.72); hall(k, 24, 15, 12.4, 3.2, 5, 5); return sweep(k, 24, 15, 15.6, 7.6, 4); }
function palaceGate(k: Kit, w: number, d: number, y = 1) { k.box(w + 4, y + 2, d + 4, 0, -2, 0, GRANITE); hall(k, w, d, y, 4.6, 3, 2, true); for (let i = 0; i < 3; i++) k.box(w / 3 - 1.6, 3.6, 0.2, (i - 1) * w / 3, y, 0, RED); sweep(k, w, d, y + 4.6, 2.6, 2.8, 0.74); k.box(w * 0.78, 2.4, d * 0.72, 0, y + 6.8, 0, '#6b4032'); return sweep(k, w * 0.8, d * 0.74, y + 9.2, 4.8, 2.9); }
function gwanghwamun(k: Kit) { const w = 34, d = 14; for (const [x, c] of [[-13.7, 6.6], [-4.75, 2.5], [4.75, 2.5], [13.7, 6.6]]) k.box(c, 8, d, x, -1, 0, GRANITE); for (const x of [-8.2, 0, 8.2]) k.box(x ? 4.4 : 7, 2.6, d, x, 5, 0, GRANITE).box(x ? 4.4 : 7, 0.6, d + 0.2, x, 4.6, 0, '#b3aea1'); k.box(w + 0.6, 0.6, d + 0.6, 0, 7.4, 0, '#dcd7cb').box(w, 1, 0.4, 0, 8, d / 2, '#8d8a83').box(w, 1, 0.4, 0, 8, -d / 2, '#8d8a83'); for (const s of [-1, 1]) k.box(22, 5.5, 2.4, s * 28, -1, 0, GRANITE).box(22.4, 0.8, 3.2, s * 28, 4.5, 0, TILE); hall(k, 26, 8.5, 8, 3.6, 3, 2); sweep(k, 26, 8.5, 11.6, 2, 2.6, 0.78); k.box(21, 2.2, 6.4, 0, 13.2, 0, '#6b4032'); return sweep(k, 21, 6.4, 15.3, 4, 2.7); }
/** Parthenon as it stands today: 8 x 17 columns, 69.5 x 30.9 m, no roof, the middle of the long sides broken. */
function parthenon(k: Kit) {
  const w = '#e3d3b2', d = '#d2bf9b', X = 33.8, Z = 14.5, H = 1.7; for (let i = 0; i < 3; i++) k.box(72.5 - i * 1.5, 0.6 + (i ? 0 : 2), 33.9 - i * 1.5, 0, i * 0.55 - (i ? 0 : 2), 0, i % 2 ? d : w);
  const col = (x: number, z: number, h = 10.4) => { k.lathe([[0.95, H], [0.93, H + h * 0.4], [0.76, H + h * 0.93]], w, x, z, 14); if (h > 9) k.lathe([[0.76, H + 9.67], [1.05, H + 10.05]], d, x, z, 14).box(2.1, 0.36, 2.1, x, H + 10.04, z, w); };
  for (let i = 0; i < 17; i++) for (const s of [-1, 1]) { const f = i > 6 && i < 11 && s > 0; col(-X + i * X / 8, s * Z, f && i === 9 ? 4.2 : 10.4); } for (let i = 1; i < 7; i++) for (const s of [-1, 1]) { col(s * X, -Z + i * Z / 3.5); col(s * (X - 5.6), -Z + i * Z / 3.5, 10); }
  const T = H + 10.4; for (const s of [-1, 1]) { k.box(2, 1.4, 31, s * X, T, 0, w).box(1.8, 1.35, 31, s * X, T + 1.4, 0, d).box(2.6, 0.5, 31.6, s * X, T + 2.75, 0, w); for (let i = 0; i < 15; i++) k.box(2.15, 1.35, 0.8, s * X, T + 1.4, -14.4 + i * 2.06, w); }
  for (const [a, b, s] of [[-34, 34, -1], [-34, -9, 1], [13, 34, 1]]) k.box(b - a, 1.4, 1.9, (a + b) / 2, T, s * Z, w).box(b - a, 1.35, 1.7, (a + b) / 2, T + 1.4, s * Z, d);
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = -15 + i * 3.6, h = 4.1 * (1 - Math.abs(z) / 15.6); if (h > 0.3 && !(s > 0 && Math.abs(i - 4) < 3)) k.box(1.2, h, 3.6, s * X, T + 3.2, z, i % 2 ? w : d); }
  for (const s of [-1, 1]) k.box(30, 6 + s * 2, 1.2, -9, H, s * 9.6, d).box(12, 3, 1.2, 14, H, s * 9.6, w); return k.box(1.3, 9, 19, -24, H, 0, d);
}
/** Obelisco, Buenos Aires: 67.5 m, base 6.8 m. */
const obelisk = (k: Kit) => { const w = '#e9e5da', m = (h: number, a: number, H: number, b: number) => k.add(new THREE.CylinderGeometry(b * Math.SQRT2, a * Math.SQRT2, H - h, 4, 1).rotateY(Math.PI / 4).translate(0, (h + H) / 2, 0), w); m(-1, 3.4, 63, 1.75); m(63, 1.75, 67.5, 0.05); k.box(9.5, 1.1, 9.5, 0, -0.4, 0, '#cfc9bb'); for (const [x, z] of [[1.72, 0], [-1.72, 0], [0, 1.72], [0, -1.72]]) k.box(0.5, 1.6, 0.5, x * 0.98, 60.6, z * 0.98, '#2c3338'); return k; };
const tvTower = (k: Kit) => { k.lathe([[16, -1], [10, 8], [8, 30], [6.5, 100], [4.8, 200]], '#cfccc4').lathe(Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + i / 12 * Math.PI; return [Math.max(0.01, Math.cos(a) * 16), 213 + Math.sin(a) * 16] as [number, number]; }), '#b8c0c6').lathe([[16.3, 208], [16.6, 210], [16.3, 212]], '#3c4750').lathe([[3.2, 228], [3, 250]], '#cfccc4', 0, 0, 12); for (let i = 0; i < 9; i++) { const r = 2.4 - i * 0.22; k.lathe([[r, 250 + i * 13.1], [r, 263.1 + i * 13.1]], i % 2 ? '#e9e6e0' : '#c8402e', 0, 0, 10); } return k; };
const chorten = (k: Kit) => { const w = '#f4f1e8', y = '#d9a43a', r = '#a23a2c'; k.box(34, 1.2, 34, 0, 0, 0, '#c9c2b2').box(25, 5, 25, 0, 1.2, 0, w).box(25.6, 0.9, 25.6, 0, 5.4, 0, r).box(27, 0.6, 27, 0, 6.3, 0, y).box(19, 4, 19, 0, 6.9, 0, w).box(19.6, 0.8, 19.6, 0, 10.2, 0, r).box(20.8, 0.5, 20.8, 0, 11, 0, y); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; k.box(6, 5.6, 6, Math.cos(a) * 13, 1.2, Math.sin(a) * 13, w).box(7.4, 0.7, 7.4, Math.cos(a) * 13, 6.8, Math.sin(a) * 13, y); } return k.lathe([[6, 11.5], [7.6, 15], [8.2, 18.5], [7.2, 21], [3, 22.3]], w).box(4.6, 2.4, 4.6, 0, 22, 0, w).lathe([[2, 24.4], [0.7, 33.5], [2.2, 34], [2, 34.8], [0.6, 35.4], [0.9, 36.4], [0, 38]], y, 0, 0, 14); };
/** Colosseum: arcade picture on elliptical walls, the outer ring only where it still stands. */
function colosseum(at: THREE.Vector3, rot: number) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d')!; g.fillStyle = '#cfb68f'; g.fillRect(0, 0, 128, 512); for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(90,60,30,.10)' : 'rgba(255,240,210,.12)'; g.fillRect(Math.random() * 128, Math.random() * 512, 5, 3); } for (let f = 0; f < 4; f++) { const y = 512 - f * 128; g.fillStyle = '#b99d76'; g.fillRect(0, y - 128, 128, 9); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y - 119, 128, 3); g.fillStyle = '#dcc6a2'; g.fillRect(2, y - 119, 13, 119); g.fillRect(113, y - 119, 13, 119); g.fillStyle = '#2b2119'; if (f < 3) { g.beginPath(); g.arc(64, y - 66, 34, Math.PI, 0); g.lineTo(98, y); g.lineTo(30, y); g.fill(); } else g.fillRect(50, y - 78, 28, 30); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const P: number[] = [], U: number[] = [], C: number[] = [], w3 = [1, 1, 1], st = [0.62, 0.49, 0.34], N = 80;
  const pt = (i: number, k: number, y: number) => { const a = i / N * 6.2832; return [Math.cos(a) * (94 - k), y, Math.sin(a) * (78 - k)]; }, quad = (a: number[], b: number[], d: number[], e: number[], uv: number[], q: number[]) => { P.push(...a, ...b, ...d, ...a, ...d, ...e); U.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]); for (let i = 0; i < 6; i++) C.push(...q); }, B = [0.06, 0.985, 0.06, 0.985];
  for (let i = 0; i < N; i++) { const j = i + 1, out = i > 38 && i < 79; if (out) { quad(pt(i, 0, -1), pt(j, 0, -1), pt(j, 0, 48), pt(i, 0, 48), [i, 0, j, 1], w3); quad(pt(i, 0, 48), pt(j, 0, 48), pt(j, 3, 48), pt(i, 3, 48), B, st); quad(pt(i, 3, 30), pt(j, 3, 30), pt(j, 3, 48), pt(i, 3, 48), [i, 0.6, j, 1], st); if (i === 39 || i === 78) { const q = i === 39 ? i : j; quad(pt(q, 0, -1), pt(q, 14, -1), pt(q, 14, 31), pt(q, 0, 48), B, st); } } quad(pt(i, 13, -1), pt(j, 13, -1), pt(j, 13, 31), pt(i, 13, 31), [i, 0, j, 0.5], w3); for (const [a, h, b, H, k] of [[13, 31, 18, 31, 1], [18, 31, 32, 20, 0.8], [32, 20, 33, 14, 0.6], [33, 14, 50, 5, 0.85], [50, 5, 51, 0.5, 0.55]]) quad(pt(i, a, h), pt(j, a, h), pt(j, b, H), pt(i, b, H), B, st.map(v => v * k * (i % 5 ? 1 : 0.8))); quad(pt(i, 51, 0.5), pt(j, 51, 0.5), [0, 0.5, 0], [0, 0.5, 0], B, [0.8, 0.7, 0.55]); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.computeVertexNormals(); G.rotateY(rot).translate(at.x, at.y, at.z); const m = new THREE.Mesh(G, new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })); m.name = 'landmark'; return m;
}

export function landmarks(id: string, base: (x: number, z: number) => number): THREE.Mesh[] {
  const at = (x: number, z: number) => new THREE.Vector3(x, base(x, z), z), D = Math.PI / 180, K = (x: number, z: number, deg = 0) => new Kit(at(x, z), -deg * D);
  if (id === 'paris') return [eiffel(K(-110, -140, 44)).mesh({ metalness: 0.15 }), ...parisMeshes(base)];
  if (id === 'rome') return [colosseum(at(319, 137), 7 * D)];
  if (id === 'tokyo') return [tokyoTower(K(-50, 3, -56)).mesh()];
  if (id === 'cairo') return [cairoTower(K(-452, -92)).mesh()];
  if (id === 'washington') return [monument(K(5, 114)).mesh()];
  if (id === 'brasilia') return [congress(K(144, 24, 18)).mesh(), cathedral(K(-1076, -128)).mesh()];
  if (id === 'berlin') return [tvTower(K(2167, -425)).mesh()];
  if (id === 'seoul') return [throneHall(K(-1, -895, 4)).mesh(), gwanghwamun(K(-16, -604, 4)).mesh(), palaceGate(K(-9, -718, 4), 20, 11).mesh(), palaceGate(K(-5, -804, 4), 19, 10).mesh()];
  if (id === 'athens') return [parthenon(K(-34, 77, -13)).mesh({ roughness: 0.95 })];
  if (id === 'buenosaires') return [obelisk(K(-241, -144)).mesh()];
  if (id === 'thimphu') return [chorten(K(-59, 603, 45)).mesh()];
  return [];
}
