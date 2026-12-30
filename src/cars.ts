import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DARK, GLASS, GREY, Kit, WHITE, type RGB } from './kit';

// Cars, taxis and buses. A body is a row of cross-sections joined into a skin, so bonnets, screens and roofs are really curved.
// Everything marked `tint` takes the colour of the instance. Forward is +z.
export interface Vehicle { geo: THREE.BufferGeometry; /** Length, half width, half height. */ L: number; hw: number; hh: number; /** Night lights: x, y, z in front and behind. */ front: [number, number, number]; back: [number, number, number]; board?: number }
const LAMP: RGB = [0.66, 0.68, 0.7], TAIL: RGB = [0.3, 0.012, 0.01], PLATE: RGB = [0.7, 0.7, 0.66], RIM: RGB = [0.34, 0.35, 0.37], TYRE: RGB = [0.014, 0.014, 0.016], rgb = (h: number): RGB => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

/** One cross-section: z, half width, underside, belt line, and roof height + half width where there is a cabin. */
type Cut = [number, number, number, number, number?, number?];
/** What lies between two cuts: b body, s screen, g side window, p pillar or closed panel. */
function skin(k: Kit, n: number, cuts: Cut[], kinds: string, roof: RGB | null = null, sill: RGB = DARK) {
  // n < 12: headset, so nothing underneath; n < 8: parked cars on a headset, fewer corners
  const js = n < 8 ? [1, 3, 5, 6, 8] : n < 12 ? [1, 2, 3, 5, 6, 7, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const sec = ([, w, y, b, r, rw]: Cut) => r ? [[0, y], [w * 0.88, y], [w * 0.97, y + 0.1], [w, y + (b - y) * 0.52], [w * 0.985, b - 0.07], [w * 0.95, b], [rw!, r - 0.1], [rw! * 0.86, r - 0.018], [0, r + 0.012]] : [[0, y], [w * 0.88, y], [w * 0.97, y + 0.1], [w, y + (b - y) * 0.52], [w * 0.985, b - 0.07], [w * 0.93, b], [w * 0.8, b + 0.028], [w * 0.45, b + 0.048], [0, b + 0.056]];
  for (let i = 0; i + 1 < cuts.length; i++) { const A = sec(cuts[i]), B = sec(cuts[i + 1]), z = cuts[i][0], Z = cuts[i + 1][0], t = kinds[i]; for (let q = 0; q + 1 < js.length; q++) { const j = js[q], J = js[q + 1], glass = t === 's' && j > 5 || t === 'g' && j === 5, paint = (j > 1 || n < 8) && !glass, two = paint && roof && (j > 5 && t !== 'b' || j === 5 && t !== 'b'), col = glass ? GLASS : j === 0 ? DARK : j === 1 && n > 7 ? sill : two ? roof! : WHITE; for (const s of [1, -1]) { const v = (p: number[], Q: number) => [s * p[0], p[1], Q], a = v(A[j], z), b = v(A[J], z), c = v(B[J], Z), d = v(B[j], Z); if (s > 0) k.quad(a, b, c, d, col, paint && !two ? 1 : 0); else k.quad(a, d, c, b, col, paint && !two ? 1 : 0); } } }
  for (const [i, s] of [[0, -1], [cuts.length - 1, 1]]) { const P = js.map(j => sec(cuts[i])[j]), z = cuts[i][0], ring = [...P.map(p => [p[0], p[1], z]), ...P.slice(js[0] ? 0 : 1, -1).reverse().map(p => [-p[0], p[1], z])], m = [0, (cuts[i][2] + cuts[i][3]) / 2, z]; for (let j = 0; j < ring.length; j++) { const a = ring[j], b = ring[(j + 1) % ring.length]; if (s > 0) k.tri(m, a, b, WHITE, 1); else k.tri(m, b, a, WHITE, 1); } }
}
/** Tyre, rim and five spokes in a dark wheel arch. */
function wheel(k: Kit, x: number, z: number, r: number, w: number, n: number, skinX: number) {
  const s = Math.sign(x), o = s * (skinX + 0.014), i = o - s * w, p = (t: number, q: number, X: number) => [X, r + Math.sin(t) * r * q, z + Math.cos(t) * r * q]; k.arch(s * skinX, z, r * 0.94, n < 12 ? 6 : n);
  if (n < 12) { const m = n < 8 ? 7 : 9; for (let j = 0; j < m; j++) { const a = j / m * 6.28319, b = (j + 1) / m * 6.28319; k.quad(p(a, 1, i), p(b, 1, i), p(b, 1, o), p(a, 1, o), TYRE); k.tri(p(a, 1, o), p(b, 1, o), [o, r, z], TYRE); if (n > 7 || j % 2) k.tri(p(a, 0.62, o + s * 0.012), p(b, 0.62, o + s * 0.012), [o + s * 0.012, r, z], RIM); } return; }
  for (let j = 0; j < n; j++) { const a = j / n * 6.28319, b = (j + 1) / n * 6.28319; k.quad(p(a, 1, i), p(b, 1, i), p(b, 1, o), p(a, 1, o), TYRE); k.quad(p(a, 1, o), p(b, 1, o), p(b, 0.68, o + s * 0.012), p(a, 0.68, o + s * 0.012), TYRE); k.quad(p(a, 0.68, o + s * 0.013), p(b, 0.68, o + s * 0.013), p(b, 0.6, o), p(a, 0.6, o), RIM); k.tri(p(a, 0.6, o - s * 0.02), p(b, 0.6, o - s * 0.02), [o - s * 0.02, r, z], [0.03, 0.03, 0.034]); }
  for (let j = 0; j < 5; j++) { const a = j / 5 * 6.28319 + 0.3; k.quad(p(a - 0.7, 0.13, o + s * 0.006), p(a - 0.13, 0.62, o + s * 0.004), p(a + 0.13, 0.62, o + s * 0.004), p(a + 0.7, 0.13, o + s * 0.006), RIM); }
}
const finish = (k: Kit) => toCreasedNormals(k.geometry(), 0.7);
const shadow = (k: Kit, w: number, l: number) => k.quad([-w, 0.03, l], [w, 0.03, l], [w, 0.03, -l], [-w, 0.03, -l], [0.004, 0.004, 0.005]);
/** Lines and small parts every car has. `doors`: where the gaps are. */
function trim(k: Kit, o: { w: number; belt: number; z: number; b: number; hx: number; hy: number; tx: number; ty: number; doors: number[]; mirror: number; y0: number; tall?: boolean }, n: number) {
  for (const s of [-1, 1]) { const X = s * (o.w + 0.003); if (n > 11) o.doors.forEach((z, i) => { k.quad([X, o.y0 + 0.14, z], [X, o.y0 + 0.14, z + 0.016], [X * 0.99, o.belt - 0.06, z + 0.016], [X * 0.99, o.belt - 0.06, z], DARK); if (i + 1 < o.doors.length) k.box(X * 0.995, o.belt - 0.17, z + 0.17, 0.03, 0.03, 0.17, GREY); });
    if (n > 7) k.box(s * (o.w + 0.09), o.belt, o.mirror, 0.17, 0.13, 0.1, WHITE, 1, { tw: 0.8 }); k.box(s * o.hx, o.hy, o.z - 0.085, 0.28, 0.1, 0.17, LAMP, 0, { tw: 0.92, td: 0.6 }); k.box(s * o.tx, o.ty, o.b + 0.075, o.tall ? 0.12 : 0.28, o.tall ? 0.34 : 0.1, 0.14, TAIL); }
  if (n < 8) return; k.box(0, o.y0 + 0.05, o.z - 0.05, 1.3, 0.15, 0.13, DARK); k.box(0, o.hy - 0.02, o.z - 0.04, 0.62, 0.09, 0.12, DARK); k.box(0, o.y0 + 0.24, o.z + 0.0, 0.5, 0.1, 0.05, PLATE); k.box(0, o.y0 + 0.36, o.b - 0.02, 0.5, 0.1, 0.05, PLATE); k.box(0, o.y0 + 0.04, o.b + 0.05, 1.3, 0.15, 0.13, DARK);
}
export interface Extra { roof?: number; stripe?: number; sign?: number; check?: boolean }
const extras = (k: Kit, e: Extra | undefined, w: number, belt: number, top: number, z: number) => { if (!e) return; if (e.sign !== undefined) { k.box(0, top, z, 0.5, 0.16, 0.2, rgb(e.sign), 0, { tw: 0.85, td: 0.7 }); } if (e.stripe !== undefined) for (const s of [-1, 1]) { const X = s * (w + 0.006), c = rgb(e.stripe); if (e.check) for (let i = 0; i < 16; i++) k.quad([X, belt - 0.24 + (i % 2) * 0.07, -1.25 + i * 0.16], [X, belt - 0.24 + (i % 2) * 0.07, -1.09 + i * 0.16], [X, belt - 0.17 + (i % 2) * 0.07, -1.09 + i * 0.16], [X, belt - 0.17 + (i % 2) * 0.07, -1.25 + i * 0.16], c); else k.quad([X, belt - 0.27, -1.3], [X, belt - 0.27, 1.25], [X, belt - 0.13, 1.25], [X, belt - 0.13, -1.3], c); } };

export function sedan(n = 14, e?: Extra): Vehicle {
  const k = new Kit(), r = e?.roof !== undefined ? rgb(e.roof) : null;
  skin(k, n, [[-2.3, 0.72, 0.4, 0.86], [-2.22, 0.83, 0.3, 0.96], [-1.75, 0.9, 0.22, 1.0], [-1.45, 0.91, 0.2, 1.0], [-0.78, 0.91, 0.2, 0.99, 1.41, 0.61], [-0.2, 0.91, 0.2, 0.98, 1.46, 0.64], [-0.1, 0.91, 0.2, 0.975, 1.46, 0.64], [0.42, 0.91, 0.2, 0.965, 1.41, 0.62], [1.14, 0.9, 0.2, 0.94], [1.75, 0.88, 0.22, 0.85], [2.12, 0.81, 0.27, 0.74], [2.28, 0.68, 0.33, 0.62]], 'bbbsgpgsbbb', r);
  for (const x of [-0.79, 0.79]) for (const z of [-1.38, 1.38]) wheel(k, x, z, 0.33, 0.22, n, 0.915); trim(k, { w: 0.91, belt: 0.98, z: 2.28, b: -2.3, hx: 0.5, hy: 0.56, tx: 0.55, ty: 0.76, doors: [-1.0, -0.14, 0.86], mirror: 0.82, y0: 0.24 }, n); extras(k, e, 0.91, 0.98, 1.46, -0.1); shadow(k, 0.95, 2.35);
  return { geo: finish(k), L: 4.6, hw: 0.95, hh: 0.73, front: [0.5, 0.61, 2.29], back: [0.55, 0.81, -2.31] };
}
export function hatch(n = 14, e?: Extra): Vehicle {
  const k = new Kit(), r = e?.roof !== undefined ? rgb(e.roof) : null;
  skin(k, n, [[-1.94, 0.74, 0.38, 0.86], [-1.87, 0.83, 0.28, 0.99], [-1.52, 0.87, 0.2, 1.01, 1.45, 0.64], [-1.28, 0.88, 0.2, 1.0, 1.49, 0.66], [-0.36, 0.88, 0.2, 0.98, 1.52, 0.67], [-0.26, 0.88, 0.2, 0.975, 1.52, 0.67], [0.42, 0.88, 0.2, 0.96, 1.46, 0.64], [1.16, 0.87, 0.2, 0.93], [1.62, 0.84, 0.23, 0.83], [1.9, 0.76, 0.28, 0.72], [2.02, 0.64, 0.34, 0.6]], 'bspgpgsbbb', r);
  for (const x of [-0.76, 0.76]) for (const z of [-1.22, 1.28]) wheel(k, x, z, 0.31, 0.2, n, 0.885); trim(k, { w: 0.88, belt: 0.98, z: 2.02, b: -1.94, hx: 0.47, hy: 0.55, tx: 0.68, ty: 0.82, doors: [-1.05, -0.3, 0.84], mirror: 0.8, y0: 0.24, tall: true }, n); extras(k, e, 0.88, 0.98, 1.52, -0.3); shadow(k, 0.9, 2.05);
  return { geo: finish(k), L: 4, hw: 0.92, hh: 0.76, front: [0.47, 0.6, 2.03], back: [0.68, 0.98, -1.95] };
}
export function suv(n = 14, e?: Extra): Vehicle {
  const k = new Kit(), r = e?.roof !== undefined ? rgb(e.roof) : null;
  skin(k, n, [[-2.3, 0.8, 0.44, 0.98], [-2.23, 0.9, 0.34, 1.11], [-1.94, 0.94, 0.3, 1.13, 1.6, 0.7], [-1.66, 0.95, 0.28, 1.12, 1.68, 0.73], [-1.02, 0.95, 0.28, 1.11, 1.71, 0.74], [-0.94, 0.95, 0.28, 1.11, 1.71, 0.74], [-0.2, 0.95, 0.28, 1.1, 1.72, 0.74], [-0.1, 0.95, 0.28, 1.1, 1.72, 0.74], [0.6, 0.95, 0.28, 1.08, 1.66, 0.71], [1.18, 0.94, 0.28, 1.07], [1.85, 0.92, 0.3, 1.0], [2.18, 0.85, 0.35, 0.88], [2.3, 0.74, 0.42, 0.74]], 'bspgpgpgsbbb', r, GREY);
  for (const x of [-0.82, 0.82]) for (const z of [-1.4, 1.42]) wheel(k, x, z, 0.38, 0.24, n, 0.957); trim(k, { w: 0.95, belt: 1.1, z: 2.3, b: -2.3, hx: 0.56, hy: 0.68, tx: 0.72, ty: 0.86, doors: [-0.98, -0.14, 0.88], mirror: 0.9, y0: 0.32, tall: true }, n); for (const s of [-1, 1]) k.box(s * 0.62, 1.71, -0.6, 0.05, 0.06, 1.9, DARK); extras(k, e, 0.95, 1.1, 1.72, -0.1); shadow(k, 1, 2.35);
  return { geo: finish(k), L: 4.65, hw: 1, hh: 0.88, front: [0.56, 0.73, 2.31], back: [0.72, 1.02, -2.31] };
}
/** The London cab: upright, round at both ends, a lit sign above the screen. */
export function cab(n = 14, e?: Extra): Vehicle {
  const k = new Kit(); skin(k, n, [[-2.38, 0.74, 0.4, 0.96], [-2.28, 0.86, 0.3, 1.1], [-1.92, 0.91, 0.24, 1.13, 1.72, 0.68], [-1.55, 0.92, 0.22, 1.12, 1.83, 0.72], [-0.75, 0.92, 0.22, 1.11, 1.86, 0.74], [-0.66, 0.92, 0.22, 1.11, 1.86, 0.74], [0.16, 0.92, 0.22, 1.1, 1.85, 0.74], [0.25, 0.92, 0.22, 1.1, 1.84, 0.74], [0.72, 0.92, 0.22, 1.09, 1.76, 0.71], [1.16, 0.91, 0.22, 1.08], [1.9, 0.86, 0.24, 1.01], [2.2, 0.76, 0.28, 0.9], [2.33, 0.6, 0.34, 0.74]], 'bspgpgpgsbbb');
  for (const x of [-0.79, 0.79]) for (const z of [-1.45, 1.5]) wheel(k, x, z, 0.35, 0.2, n, 0.925); trim(k, { w: 0.92, belt: 1.1, z: 2.33, b: -2.38, hx: 0.44, hy: 0.68, tx: 0.58, ty: 0.8, doors: [-1.2, -0.05, 0.92], mirror: 0.95, y0: 0.26 }, n); k.box(0, 0.5, 2.3, 0.56, 0.36, 0.08, GREY); k.box(0, 1.8, 0.5, 0.56, 0.17, 0.22, rgb(e?.sign ?? 0xffa52a), 0, { tw: 0.8 }); shadow(k, 0.96, 2.42);
  return { geo: finish(k), L: 4.75, hw: 0.97, hh: 0.94, front: [0.44, 0.73, 2.34], back: [0.58, 0.85, -2.39] };
}
/** `windows`: a minibus with glass all along (Nairobi's matatu). */
export function van(n = 14, windows = false): Vehicle {
  const k = new Kit(), z = windows ? 'g' : 'p';
  skin(k, n, [[-2.68, 0.93, 0.4, 1.24, 2.1, 0.84], [-2.6, 0.98, 0.34, 1.26, 2.2, 0.88], [-1.5, 1, 0.3, 1.26, 2.25, 0.9], [-1.4, 1, 0.3, 1.26, 2.25, 0.9], [-0.2, 1, 0.3, 1.25, 2.26, 0.9], [-0.1, 1, 0.3, 1.25, 2.26, 0.9], [0.72, 1, 0.3, 1.24, 2.25, 0.89], [0.82, 1, 0.3, 1.24, 2.24, 0.88], [1.36, 1, 0.3, 1.22, 2.1, 0.84], [2.12, 0.98, 0.32, 1.18], [2.48, 0.92, 0.36, 1.02], [2.68, 0.78, 0.42, 0.8]], `p${z}p${z}p${z}pgsbb`);
  for (const x of [-0.86, 0.86]) for (const q of [-1.7, 1.78]) wheel(k, x, q, 0.37, 0.24, n, 1.006); for (const s of [-1, 1]) { const X = s * 1.004; if (n > 11) for (const q of [-1.45, -0.15, 0.77, 1.6]) k.quad([X, 0.45, q], [X, 0.45, q + 0.018], [X * 0.99, 1.2, q + 0.018], [X * 0.99, 1.2, q], DARK); k.box(X, 1.02, 0.62, 0.03, 0.035, 0.16, DARK); k.box(X, 1.02, 0.9, 0.03, 0.035, 0.16, DARK); k.box(s * 1.13, 1.25, 1.62, 0.18, 0.3, 0.1, DARK); k.box(s * 0.68, 0.74, 2.6, 0.36, 0.17, 0.18, LAMP); k.box(s * 0.87, 0.95, -2.66, 0.14, 0.42, 0.08, TAIL); }
  k.box(0, 0.38, 2.66, 1.5, 0.2, 0.1, DARK); k.box(0, 0.68, 2.65, 0.8, 0.12, 0.08, DARK); k.box(0, 0.5, 2.71, 0.5, 0.11, 0.03, PLATE); k.box(0, 0.36, -2.68, 1.7, 0.18, 0.1, DARK); k.quad([0.01, 0.6, -2.688], [-0.01, 0.6, -2.688], [-0.01, 2.05, -2.688], [0.01, 2.05, -2.688], DARK); shadow(k, 1.05, 2.75);
  return { geo: finish(k), L: 5.4, hw: 1.03, hh: 1.13, front: [0.68, 0.82, 2.71], back: [0.87, 1.16, -2.72] };
}
/** City bus; `deck` = double-decker, `left` = doors for traffic on the left. `band` = second colour, else all in the colour of the instance. */
export function bus(deck = false, band?: number, n = 12, left = false): Vehicle {
  const k = new Kit(), T = deck ? 4.35 : 2.95, B = band === undefined ? null : rgb(band), rows: [number, number, RGB, number][] = [[0.32, 0.46, DARK, 0], [0.46, 0.8, B ?? WHITE, B ? 0 : 1], [0.8, 1.2, WHITE, 1], [1.2, 2.3, GLASS, 0], [2.3, 2.62, WHITE, 1]]; if (deck) rows.push([2.62, 3.02, WHITE, 1], [3.02, 3.95, GLASS, 0], [3.95, 4.2, WHITE, 1]); else rows.push([2.62, 2.8, WHITE, 1]);
  const plan = [[-1.02, -5.7], [-1.22, -5.5], [-1.25, -5.2], [-1.25, 5.1], [-1.2, 5.45], [-0.98, 5.7]], ring = [...plan, ...plan.map(([x, z]) => [-x, z]).reverse()], m = ring.length;
  for (let i = 0; i < m; i++) { const [x, z] = ring[i], [X, Z] = ring[(i + 1) % m]; for (const [a, b, c, t] of rows) k.quad([X, a, Z], [x, a, z], [x, b, z], [X, b, Z], c, t); const y = rows[rows.length - 1][1], q = 0.93, w = 0.985; k.quad([X, y, Z], [x, y, z], [x * q, T, z * w], [X * q, T, Z * w], WHITE, 1); k.tri([X * q, T, Z * w], [x * q, T, z * w], [0, T + 0.03, 0], WHITE, 1); }
  const bands = deck ? [[1.2, 2.3], [3.02, 3.95]] : [[1.2, 2.3]]; for (const [a, b] of bands) for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) k.box(s * 1.252, a, i * 1.12 - 0.2, 0.02, b - a, 0.07, DARK); if (deck) { k.box(0, 2.3, 5.6, 1.96, 0.72, 0.21, WHITE, 1); k.box(0, 2.45, 5.72, 1.7, 0.4, 0.03, DARK); } else k.box(0, 2.34, 5.6, 1.9, 0.36, 0.22, DARK);
  const door = left ? 1 : -1; for (const z of [4.3, -0.3]) { k.box(door * 1.255, 0.42, z, 0.025, 1.95, 1.25, [0.03, 0.045, 0.055]); for (const d of [-0.62, 0, 0.62]) k.box(door * 1.262, 0.42, z + d, 0.03, 1.95, 0.05, DARK); }
  for (const x of [-1.1, 1.1]) for (const z of [-3.2, 3.05]) wheel(k, x, z, 0.48, 0.28, n, 1.256); for (const s of [-1, 1]) { k.box(s * 0.84, 0.62, 5.62, 0.36, 0.18, 0.14, LAMP); k.box(s * 0.94, 0.8, -5.66, 0.16, 0.5, 0.08, TAIL); k.box(s * 1.36, 2.0, 5.5, 0.12, 0.42, 0.16, DARK); } k.box(0, 0.36, 5.66, 1.7, 0.18, 0.1, DARK); k.box(0, 0.52, 5.72, 0.5, 0.11, 0.03, PLATE); k.box(0, 0.7, -5.7, 1.5, 0.45, 0.04, DARK); if (!deck) { k.box(0, T, -2.6, 1.6, 0.24, 2.6, GREY, 0, { tw: 0.9, td: 0.92 }); k.box(0, T, 2.2, 1.4, 0.18, 1.8, GREY, 0, { tw: 0.9, td: 0.9 }); }
  shadow(k, 1.35, 5.85); return { geo: finish(k), L: 11.6, hw: 1.3, hh: T / 2, front: [0.84, 0.7, 5.71], back: [0.94, 1.05, -5.72], board: deck ? 2.65 : 2.52 };
}

/** What drives in which capital. */
interface Fleet { cab?: 'sedan' | 'hatch' | 'suv' | 'cab' | 'tall'; paint: number; x?: Extra; bus: number[]; band?: number; deck?: boolean; mini?: boolean; vans?: number[] }
const FLEETS: Record<string, Fleet> = {
  meridian: { paint: 0xf2b51c, x: { sign: 0xfff3c4, stripe: 0x111111, check: true }, bus: [0xb3221c, 0x1b6a8c, 0xd9d9d4] },
  paris: { paint: 0x17191c, x: { sign: 0xf4fff0 }, bus: [0xe9ebe6, 0x6fb9a4], band: 0x3f9f86 }, london: { cab: 'cab', paint: 0x0c0d0f, bus: [0xb5121b], deck: true }, rome: { cab: 'hatch', paint: 0xf1f1ee, x: { sign: 0xffffff }, bus: [0xa31d24, 0xc9ccca], band: 0x7a1420 },
  berlin: { paint: 0xe6d9b0, x: { sign: 0xffd84a }, bus: [0xf0c312], deck: true }, washington: { paint: 0xb01e24, x: { sign: 0xffffff, stripe: 0xb9bcc0 }, bus: [0xc9ccd0, 0xb01e24], band: 0xa5161f }, tokyo: { cab: 'tall', paint: 0x141b33, x: { sign: 0xffe9a8 }, bus: [0xe9e6d2, 0x7fae5a], band: 0x2f7a4a },
  cairo: { paint: 0xf4f4f0, x: { sign: 0xffe14a, stripe: 0x111111, check: true }, bus: [0xc22a22, 0x2f7a5a], mini: true, vans: [0xf0f0ec, 0xd9dde0, 0x5a8fb5] }, nairobi: { cab: 'hatch', paint: 0xe9e9e4, x: { stripe: 0xf2c21c, sign: 0xf2c21c }, bus: [0x2a8a4a, 0x2a4fa0, 0xd97a1c], mini: true, vans: [0x7a1fa0, 0xd9201c, 0x1f9a4a, 0xf2b51c, 0x141414, 0x1f5fc0] },
  brasilia: { paint: 0xf4f4f0, x: { sign: 0xffffff, stripe: 0x2a7a4a }, bus: [0xe9ece8, 0x2a5fa8], band: 0x2a7a4a }, thimphu: { cab: 'hatch', paint: 0xf1f1ec, x: { roof: 0xe8a21c, sign: 0xf6f0d2 }, bus: [0xd9a21c, 0xa52a1c] }, madrid: { paint: 0xf4f4f1, x: { sign: 0x9af08a, stripe: 0xc2181c }, bus: [0x1f5fae, 0xe9ecec], band: 0x174a8a },
  athens: { paint: 0xf4c81c, x: { sign: 0xffffff }, bus: [0xe9ecec, 0x2a6fb5], band: 0x2a6fb5 }, lisbon: { paint: 0x141414, x: { roof: 0x2aa58a, sign: 0xffffff }, bus: [0xf2c41c], band: 0xe9e9e2 }, vienna: { paint: 0x202327, x: { sign: 0xffe07a }, bus: [0xc21a1f], band: 0xe6e6e2 },
  prague: { paint: 0xe9e9e6, x: { sign: 0xffc21c, stripe: 0xf2c21c }, bus: [0xb5161c], band: 0xf0ead4 }, amsterdam: { paint: 0x15171a, x: { sign: 0xffffff }, bus: [0x2a6fc0, 0xe9ecec], band: 0xe9ecec }, budapest: { paint: 0xf4c21c, x: { sign: 0x111111, stripe: 0x111111, check: true }, bus: [0x5fa9d9, 0x3f8fc9] },
  seoul: { paint: 0xe07a1c, x: { sign: 0xffffff }, bus: [0x2a5fc0, 0x3f9a4a, 0xc9302a] }, ottawa: { paint: 0x1a1c1f, x: { sign: 0xffffff }, bus: [0xe9ecec, 0xc2201f], band: 0xc2201f }, buenosaires: { paint: 0x101114, x: { roof: 0xf4c21c, sign: 0xffffff }, bus: [0xc9242a, 0x2a5fae, 0x2f8a4a, 0xf0a51c], band: 0xf0ece0 }
};
export interface Traffic { v: Vehicle; share: number; paint?: number[]; kind: 'car' | 'van' | 'bus' }
/** The mix of traffic for one city ('' = Meridian). */
export function traffic(id: string, lite: boolean, left: boolean): Traffic[] {
  const f = FLEETS[id] ?? FLEETS.meridian, n = lite ? 9 : 16, taxi = f.cab === 'cab' ? cab(n, f.x) : f.cab === 'tall' ? suv(n, f.x) : f.cab === 'hatch' ? hatch(n, f.x) : sedan(n, f.x);
  return [{ v: sedan(n), share: 0.27, kind: 'car' }, { v: hatch(n), share: 0.27, kind: 'car' }, { v: suv(n), share: 0.18, kind: 'car' }, { v: van(n, f.mini), share: f.mini ? 0.16 : 0.09, paint: f.vans, kind: 'van' }, { v: taxi, share: f.mini ? 0.1 : 0.13, paint: [f.paint], kind: 'car' }, { v: bus(f.deck, f.band, n, left), share: 0.06, paint: f.bus, kind: 'bus' }];
}
