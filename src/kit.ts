import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Small shapes built from coloured triangles: cars, buses and people. Shared by the moving city (life.ts) and the parked cars (citygen.ts).
export type RGB = [number, number, number];
/* ---------- small geometry kit: flat-shaded, coloured per vertex, `tint` = takes the instance colour ---------- */
export class Kit {
  p: number[] = []; c: number[] = []; t: number[] = []; s: number[] = [];
  tri(a: number[], b: number[], c: number[], col: RGB, tint = 0, swing: [number, number] = [0, 0]) { for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.c.push(...col); this.t.push(tint); this.s.push(...swing); } }
  quad(a: number[], b: number[], c: number[], d: number[], col: RGB, tint = 0, sw: [number, number] = [0, 0]) { this.tri(a, b, c, col, tint, sw); this.tri(a, c, d, col, tint, sw); }
  /** Box between two heights, narrower at the top if asked. Forward is +z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: RGB, tint = 0, o: { tw?: number; td?: number; sw?: [number, number]; top?: RGB } = {}) {
    const a = w / 2, e = d / 2, A = a * (o.tw ?? 1), E = e * (o.td ?? 1), Y = y + h, L = [[x - a, y, z + e], [x + a, y, z + e], [x + a, y, z - e], [x - a, y, z - e]], U = [[x - A, Y, z + E], [x + A, Y, z + E], [x + A, Y, z - E], [x - A, Y, z - E]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(L[i], L[j], U[j], U[i], col, tint, o.sw); } this.quad(U[0], U[1], U[2], U[3], o.top ?? col, tint, o.sw);
  }
  /** A side view (points z, y going round) given a width that shrinks towards the top. */
  side(pts: [number, number][], w0: number, w1: number, col: RGB, tint = 0, cols: RGB[] = [], tints: number[] = []) {
    let lo = 1e9, hi = -1e9; for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } const W = (y: number) => (w0 + (w1 - w0) * (y - lo) / (hi - lo)) / 2, n = pts.length;
    for (let i = 0; i < n; i++) { const [z, y] = pts[i], [Z, Y] = pts[(i + 1) % n]; this.quad([-W(y), y, z], [W(y), y, z], [W(Y), Y, Z], [-W(Y), Y, Z], cols[i] ?? col, tints[i] ?? tint); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), [])) { const v = (i: number, s: number) => [s * W(pts[i][1]), pts[i][1], pts[i][0]]; this.tri(v(a, 1), v(c, 1), v(b, 1), col, tint); this.tri(v(a, -1), v(b, -1), v(c, -1), col, tint); }
  }
  wheel(x: number, z: number, r: number, w: number, N = 10) { const D: RGB = [0.015, 0.015, 0.017], H: RGB = [0.13, 0.135, 0.145], s = Math.sign(x), o = x + s * w / 2; for (let i = 0; i < N; i++) { const a = i / N * 6.28319, b = (i + 1) / N * 6.28319, p = (t: number, k: number, X: number) => [X, r + Math.sin(t) * r * k, z + Math.cos(t) * r * k]; this.quad(p(a, 1, x - w / 2), p(b, 1, x - w / 2), p(b, 1, x + w / 2), p(a, 1, x + w / 2), D); this.quad(p(a, 1, o), p(b, 1, o), p(b, 0.6, o), p(a, 0.6, o), D); this.tri(p(a, 0.6, o), p(b, 0.6, o), [o, r, z], H); } }
  /** Dark half round above a wheel. */
  arch(x: number, z: number, r: number, N = 10) { const R = r * 1.2, a = (i: number) => -0.25 + i / N * 3.6416, p = (i: number) => [x, r + Math.sin(a(i)) * R, z + Math.cos(a(i)) * R]; for (let i = 0; i < N; i++) this.tri([x, r, z], p(i), p(i + 1), [0.008, 0.008, 0.009]); }
  /** Rounded limb between two heights (oval: w wide, d deep), closed at both ends. */
  limb(x: number, z: number, ys: [number, number, number][], col: RGB, tint = 0, sw: [number, number] = [0, 0], n = 7) { const P = (i: number, j: number) => { const [y, w, d] = ys[i], a = j / n * 6.28319; return [x + Math.cos(a) * w, y, z + Math.sin(a) * d]; }; for (let i = 0; i + 1 < ys.length; i++) for (let j = 0; j < n; j++) this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), col, tint, sw); for (const i of [0, ys.length - 1]) for (let j = 1; j + 1 < n; j++) this.tri(P(i, 0), P(i, j), P(i, j + 1), col, tint, sw); }
  /** Soft shading: shared corners get one normal. */
  smooth() { const g = mergeVertices((() => { const q = this.geometry(); q.deleteAttribute('normal'); return q; })(), 1e-4); g.computeVertexNormals(); return g; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 1)); g.setAttribute('aSwing', new THREE.Float32BufferAttribute(this.s, 2)); g.computeVertexNormals(); return g; }
}
export const GLASS: RGB = [0.018, 0.026, 0.034], DARK: RGB = [0.02, 0.022, 0.025], WHITE: RGB = [1, 1, 1], GREY: RGB = [0.22, 0.23, 0.24];

export function sedan(n = 10) {
  const k = new Kit();
  k.side([[-2.12, 0.34], [-2.2, 0.72], [-2.05, 0.96], [-1.35, 1.0], [0.85, 0.97], [1.9, 0.8], [2.18, 0.6], [2.14, 0.3]], 1.74, 1.72, WHITE, 1, [DARK], [0]);
  k.side([[-1.72, 0.98], [-1.0, 1.41], [0.12, 1.43], [0.98, 0.95]], 1.62, 1.24, GLASS); k.quad([-0.6, 1.435, 0.12], [0.6, 1.435, 0.12], [0.6, 1.42, -1.0], [-0.6, 1.42, -1.0], WHITE, 1);
  for (const x of [-0.8, 0.8]) for (const z of [-1.32, 1.36]) { k.wheel(x, z, 0.33, 0.22, n); k.arch(Math.sign(x) * 0.876, z, 0.33, n); } for (const s of [-1, 1]) k.box(s * 0.93, 0.92, 0.62, 0.2, 0.13, 0.1, WHITE, 1); k.box(0, 0.3, 2.13, 1.4, 0.2, 0.1, DARK); k.box(0, 0.62, 2.13, 0.72, 0.09, 0.06, DARK);
  // door gaps, handles, window posts, lamps, number plates
  if (n > 7) for (const s of [-1, 1]) { const X = s * 0.8745; for (const z of [0.86, -0.28, -1.0]) k.quad([X, 0.4, z], [X, 0.4, z + 0.018], [X, 0.94, z + 0.018], [X, 0.94, z], DARK); for (const z of [-0.12, -0.9]) k.quad([X, 0.8, z], [X, 0.8, z + 0.17], [X, 0.835, z + 0.17], [X, 0.835, z], GREY); k.quad([X, 0.36, 0.95], [X, 0.36, -0.95], [X, 0.42, -0.95], [X, 0.42, 0.95], DARK); k.quad([s * 0.81, 0.98, -0.3], [s * 0.81, 0.98, -0.21], [s * 0.632, 1.42, -0.26], [s * 0.632, 1.42, -0.34], WHITE, 1); k.box(s * 0.64, 0.6, 2.13, 0.38, 0.13, 0.09, [0.62, 0.64, 0.66]); k.box(s * 0.66, 0.7, -2.16, 0.36, 0.12, 0.07, [0.28, 0.012, 0.01]); }
  k.box(0, 0.38, 2.18, 0.5, 0.11, 0.02, [0.7, 0.7, 0.66]); k.box(0, 0.56, -2.21, 0.5, 0.11, 0.02, [0.7, 0.7, 0.66]); k.quad([-0.95, 0.03, 2.3], [0.95, 0.03, 2.3], [0.95, 0.03, -2.3], [-0.95, 0.03, -2.3], [0.004, 0.004, 0.005]);
  return k.geometry();
}
export function van(n = 10) {
  const k = new Kit();
  k.side([[-2.6, 0.38], [-2.65, 1.2], [-2.6, 2.2], [1.2, 2.25], [2.0, 1.32], [2.65, 1.12], [2.7, 0.36]], 1.98, 1.84, WHITE, 1, [WHITE, WHITE, WHITE, GLASS, WHITE, DARK, DARK], [1, 1, 1, 0, 1, 0, 0]);
  for (const s of [-1, 1]) k.quad([s * 0.985, 1.25, 1.75], [s * 0.985, 1.25, 0.75], [s * 0.945, 1.95, 0.75], [s * 0.945, 1.95, 1.25], GLASS); for (const x of [-0.88, 0.88]) for (const z of [-1.7, 1.75]) { k.wheel(x, z, 0.37, 0.24, n); k.arch(Math.sign(x) * 0.995, z, 0.37, n); }
  k.quad([-1.05, 0.03, 2.8], [1.05, 0.03, 2.8], [1.05, 0.03, -2.8], [-1.05, 0.03, -2.8], [0.004, 0.004, 0.005]); return k.geometry();
}
export function bus() {
  const k = new Kit(); k.box(0, 0.36, 0, 2.5, 1.05, 11.4, WHITE, 1); k.box(0, 1.41, 0, 2.5, 1.1, 11.4, GLASS); k.box(0, 2.51, 0, 2.5, 0.5, 11.4, WHITE, 1, { tw: 0.94, td: 0.985 }); k.box(0, 3.0, -2.6, 1.7, 0.24, 2.6, GREY); k.box(0, 3.0, 2.2, 1.5, 0.18, 1.8, GREY);
  for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) k.box(s * 1.252, 1.41, i * 1.25, 0.03, 1.1, 0.1, WHITE, 1); for (const x of [-1.12, 1.12]) for (const z of [-3.1, 3.4]) k.wheel(x, z, 0.48, 0.3); k.quad([-1.35, 0.03, 5.9], [1.35, 0.03, 5.9], [1.35, 0.03, -5.9], [-1.35, 0.03, -5.9], [0.004, 0.004, 0.005]);
  return k.geometry();
}
export function person(n = 7) {
  const k = new Kit(), skin: RGB = [0.52, 0.33, 0.23], leg: RGB = [0.035, 0.045, 0.075], shoe: RGB = [0.02, 0.02, 0.02], hair: RGB = [0.05, 0.035, 0.025];
  for (const s of [-1, 1]) {
    const L: [number, number] = [s * 0.55, 0.86], A: [number, number] = [-s * 0.5, 1.38]; k.limb(s * 0.088, 0, [[0.07, 0.048, 0.055], [0.3, 0.058, 0.066], [0.48, 0.06, 0.068], [0.86, 0.086, 0.1]], leg, 0, L, n); k.limb(s * 0.088, 0.045, [[0, 0.05, 0.13], [0.05, 0.048, 0.125], [0.095, 0.036, 0.07]], shoe, 0, L, n);
    k.limb(s * 0.218, 0, [[0.86, 0.034, 0.038], [1.12, 0.044, 0.05], [1.36, 0.054, 0.062], [1.43, 0.03, 0.036]], WHITE, 1, A, n); k.limb(s * 0.218, 0.01, [[0.74, 0.022, 0.034], [0.8, 0.032, 0.044], [0.87, 0.027, 0.032]], skin, 0, A, n);
  }
  k.limb(0, 0, [[0.82, 0.15, 0.105], [0.98, 0.148, 0.1], [1.2, 0.178, 0.118], [1.36, 0.19, 0.11], [1.45, 0.11, 0.075], [1.47, 0.05, 0.05]], WHITE, 1, [0, 0], n + 2); k.limb(0, 0.004, [[1.44, 0.048, 0.05], [1.54, 0.046, 0.05]], skin, 0, [0, 0], n);
  k.limb(0, 0.012, [[1.5, 0.042, 0.05], [1.545, 0.068, 0.083], [1.62, 0.079, 0.1], [1.69, 0.076, 0.096], [1.74, 0.05, 0.06]], skin, 0, [0, 0], n + 1); k.limb(0, -0.012, [[1.6, 0.074, 0.09], [1.67, 0.087, 0.1], [1.73, 0.074, 0.088], [1.77, 0.03, 0.04]], hair, 0, [0, 0], n + 1);
  return k.smooth();
}
