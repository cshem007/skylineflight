import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Hand-made landmarks, where the map data only has a box. Simple shapes from public dimensions, metres.
// The Eiffel Tower has no night light show on purpose: that show is protected by copyright.
type V = [number, number, number];
class Kit {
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
  mesh(o: THREE.MeshStandardMaterialParameters = {}) { const g = mergeGeometries(this.g.map(q => { q.deleteAttribute('uv'); return q; })); g.rotateY(this.rot).translate(this.at.x, this.at.y, this.at.z); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, ...o })); m.name = 'landmark'; return m; }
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
  if (id === 'paris') return [eiffel(K(-110, -140, 44)).mesh({ metalness: 0.15 })];
  if (id === 'rome') return [colosseum(at(319, 137), 7 * D)];
  if (id === 'tokyo') return [tokyoTower(K(-50, 3, -56)).mesh()];
  if (id === 'cairo') return [cairoTower(K(-452, -92)).mesh()];
  if (id === 'washington') return [monument(K(5, 114)).mesh()];
  if (id === 'brasilia') return [congress(K(144, 24, 18)).mesh(), cathedral(K(-1076, -128)).mesh()];
  if (id === 'berlin') return [tvTower(K(2167, -425)).mesh()];
  if (id === 'thimphu') return [chorten(K(-59, 603, 45)).mesh()];
  return [];
}
