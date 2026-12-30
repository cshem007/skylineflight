import * as THREE from 'three';
import { STRIP, type Look3 } from './style';
import type { Bag } from './capital';

// The parts of a building that stick out: cornices, eaves, balconies, awnings, signs, gables, dormers, chimneys and what stands on the roof.
type P2 = number[]; type V = number[];
export interface Site {
  st: Look3; o: P2; free: boolean[]; inset: (o: P2, off: (i: number) => number, most: number) => P2; wall: THREE.Color; roof: THREE.Color; parts: Bag; solid: Bag; roofs: Bag; /** Solid but not drawn. */ hard: Bag; lite: boolean; kind: string;
  ye: number; yg: number; H: number; floors: number; rs: number; rh: number; inn: P2 | null; area: number; cx: number; cz: number; tall: number; low: boolean; shop: boolean; street: number; id: string; ground: boolean; R: () => number;
}
const PLAIN: [number, number, number, number] = [0.5, 0.095, 0.5, 0.095], ZERO: [number, number, number, number] = [0.002, 0.002, 0.002, 0.002], A = new THREE.Vector3(), B = new THREE.Vector3(), W = new THREE.Color();
/** Four corners going round; `out` says which side is the front. uv = left, bottom, right, top (corner a is left bottom, c is right top). */
function quad(b: Bag, a: V, c: V, d: V, e: V, out: V, col: THREE.Color, uv = ZERO, k = 1) {
  A.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); B.set(e[0] - a[0], e[1] - a[1], e[2] - a[2]); A.cross(B).normalize(); const f = A.x * out[0] + A.y * out[1] + A.z * out[2] < 0; if (f) A.negate();
  const i = b.v(a[0], a[1], a[2], A.x, A.y, A.z, uv[0], uv[1], col, k); b.v(c[0], c[1], c[2], A.x, A.y, A.z, uv[2], uv[1], col, k); b.v(d[0], d[1], d[2], A.x, A.y, A.z, uv[2], uv[3], col, k); b.v(e[0], e[1], e[2], A.x, A.y, A.z, uv[0], uv[3], col, k); if (f) b.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
/** A straight piece of wall: s along it, d outwards, y up. */
class Edge {
  ux: number; uz: number; nx: number; nz: number;
  constructor(public x: number, public z: number, X: number, Z: number, public len: number) { this.ux = (X - x) / len; this.uz = (Z - z) / len; this.nx = this.uz; this.nz = -this.ux; }
  p(s: number, d: number, y: number): V { return [this.x + this.ux * s + this.nx * d, y, this.z + this.uz * s + this.nz * d]; }
  /** Box on the wall without a back. */
  box(b: Bag, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, col: THREE.Color, uv = PLAIN, o: { bottom?: boolean; top?: boolean; ends?: boolean } = {}) {
    quad(b, this.p(s0, d1, y0), this.p(s1, d1, y0), this.p(s1, d1, y1), this.p(s0, d1, y1), [this.nx, 0, this.nz], col, uv); if (o.top !== false) quad(b, this.p(s0, d0, y1), this.p(s1, d0, y1), this.p(s1, d1, y1), this.p(s0, d1, y1), [0, 1, 0], col, uv); if (o.bottom !== false) quad(b, this.p(s0, d0, y0), this.p(s1, d0, y0), this.p(s1, d1, y0), this.p(s0, d1, y0), [0, -1, 0], col, uv, 0.8);
    if (o.ends !== false) for (const [s, k] of [[s0, -1], [s1, 1]]) quad(b, this.p(s, d0, y0), this.p(s, d1, y0), this.p(s, d1, y1), this.p(s, d0, y1), [this.ux * k, 0, this.uz * k], col, uv, 0.92);
  }
  strip(b: Bag, s0: number, s1: number, y0: number, y1: number, d: number, kind: keyof typeof STRIP, col: THREE.Color, m = 8) { const [v0, v1] = STRIP[kind]; quad(b, this.p(s0, d, y0), this.p(s1, d, y0), this.p(s1, d, y1), this.p(s0, d, y1), [this.nx, 0, this.nz], col, [s0 / m, v0, s1 / m, v1]); }
}
/** Free-standing box, turned like the edge. */
function block(b: Bag, e: Edge, x: number, z: number, y: number, w: number, h: number, d: number, col: THREE.Color, uv = PLAIN) { const f = new Edge(x - e.ux * w / 2 - e.nx * d / 2, z - e.uz * w / 2 - e.nz * d / 2, x + e.ux * w / 2 - e.nx * d / 2, z + e.uz * w / 2 - e.nz * d / 2, w); f.box(b, 0, w, y, y + h, 0, d, col, uv, { bottom: false }); quad(b, f.p(0, 0, y), f.p(w, 0, y), f.p(w, 0, y + h), f.p(0, 0, y + h), [-f.nx, 0, -f.nz], col, uv); }
const within = (o: P2, x: number, z: number) => { let c = false; for (let a = 0, b = o.length - 2; a < o.length; b = a, a += 2) if (o[a + 1] > z !== o[b + 1] > z && x < (o[b] - o[a]) * (z - o[a + 1]) / (o[b + 1] - o[a + 1]) + o[a]) c = !c; return c; };
const COL = new Map<string, THREE.Color>(), hue = (c: string) => { let q = COL.get(c); if (!q) COL.set(c, q = new THREE.Color(c)); return q; };
/** Outlines of the Amsterdam gables: step, neck, bell, spout. x 0..1, y 0..1. */
const GABLES: V[][] = [
  [[0, 0], [0, .2], [.12, .2], [.12, .4], [.24, .4], [.24, .6], [.36, .6], [.36, .8], [.43, .8], [.43, 1], [.57, 1], [.57, .8], [.64, .8], [.64, .6], [.76, .6], [.76, .4], [.88, .4], [.88, .2], [1, .2], [1, 0]],
  [[0, 0], [0, .06], [.12, .1], [.2, .24], [.25, .42], [.25, .82], [.32, .84], [.5, 1], [.68, .84], [.75, .82], [.75, .42], [.8, .24], [.88, .1], [1, .06], [1, 0]],
  [[0, 0], [0, .1], [.1, .16], [.2, .32], [.27, .55], [.32, .78], [.4, .92], [.5, 1], [.6, .92], [.68, .78], [.73, .55], [.8, .32], [.9, .16], [1, .1], [1, 0]],
  [[0, 0], [.42, .82], [.42, 1], [.58, 1], [.58, .82], [1, 0]]
];
/** The same with fewer corners, for headsets. */
const LIGHT: V[][] = [[[0, 0], [0, .33], [.2, .33], [.2, .66], [.4, .66], [.4, 1], [.6, 1], [.6, .66], [.8, .66], [.8, .33], [1, .33], [1, 0]], [[0, 0], [.22, .3], [.25, .8], [.5, 1], [.75, .8], [.78, .3], [1, 0]], GABLES[3]];

export function bits(q: Site) {
  const { st, o, free, parts, solid, wall, lite, ye, yg, R } = q, n = o.length / 2, old = q.kind === 'a' || q.kind === 'b', E: Edge[] = [], order: number[] = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(o[j * 2] - o[i * 2], o[j * 2 + 1] - o[i * 2 + 1]) || 1e-3; E.push(new Edge(o[i * 2], o[i * 2 + 1], o[j * 2], o[j * 2 + 1], l)); if (free[i]) order.push(i); } order.sort((a, b) => E[b].len - E[a].len);
  const mains = order.slice(0, 2), slope = q.rs === 3 || q.rs === 4 || q.rs === 5, gab = new Set<number>(), white = hue('#ffffff');

  // Amsterdam: every house front ends in its own gable
  if (st.gable && old && q.ground && q.tall > 7 && q.tall < 23 && q.area < 260 && (q.rs === 5 || q.rs === 0)) for (const i of lite ? mains.slice(0, 1) : mains) {
    const e = E[i], SET = lite ? LIGHT : GABLES; if (e.len < 3.6 || e.len > 9.5 || R() < 0.14) continue; gab.add(i); const G = SET[Math.floor(R() * SET.length)], h = Math.max(q.rs ? q.rh + 0.7 : 0, Math.min(4.6, e.len * 0.62)), tris = THREE.ShapeUtils.triangulateShape(G.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const [d, s] of [[0.03, 1], [-0.32, -1]]) { const k = solid.pos.length / 3; for (const [t, y] of G) { const p = e.p(t * e.len, d, ye - (y ? 0 : 0.1) + y * h); solid.v(p[0], p[1], p[2], e.nx * s, 0, e.nz * s, 0.002, 0.002, wall); } for (const [a, b, c] of tris) { const f = (G[b][0] - G[a][0]) * (G[c][1] - G[a][1]) - (G[c][0] - G[a][0]) * (G[b][1] - G[a][1]) > 0 === s > 0; solid.idx.push(k + a, k + (f ? c : b), k + (f ? b : c)); } }
    for (let j = 0; j + 1 < G.length; j++) { const [t, y] = G[j], [T, Y] = G[j + 1], up: V = [(y - Y) * e.ux, Math.abs(T - t) + 0.01, (y - Y) * e.uz]; quad(solid, e.p(t * e.len, 0.12, ye + y * h), e.p(T * e.len, 0.12, ye + Y * h), e.p(T * e.len, -0.34, ye + Y * h), e.p(t * e.len, -0.34, ye + y * h), up, hue('#efeadc')); if (lite) continue; const b = 0.16; quad(solid, e.p(t * e.len, 0.12, ye + y * h), e.p(T * e.len, 0.12, ye + Y * h), e.p(T * e.len, 0.12, ye + Y * h - b), e.p(t * e.len, 0.12, ye + y * h - b), [e.nx, 0, e.nz], hue('#efeadc')); }
    const m = e.len / 2; quad(parts, e.p(m - 0.5, 0.05, ye + h * 0.22), e.p(m + 0.5, 0.05, ye + h * 0.22), e.p(m + 0.5, 0.05, ye + h * 0.22 + 1.15), e.p(m - 0.5, 0.05, ye + h * 0.22 + 1.15), [e.nx, 0, e.nz], white, [0, STRIP.dormer[0], 0.125, STRIP.dormer[1]]); e.box(parts, m - 0.09, m + 0.09, ye + h * 0.72, ye + h * 0.72 + 0.2, 0, 1.05, hue('#2a2420'));
  }

  // cornice: one mitred ring around all free walls
  const co = st.cornice, plainTop = !co || q.tall < 5 || q.area < 24; if (!plainTop) {
    const over = !!st.eave && slope, d = co.d * (old ? 1 : 0.5), h = co.h, b = lite ? parts : solid, uv = lite ? PLAIN : ZERO, col = W.copy(co.col ? hue(co.col) : wall); if (!co.col) col.lerp(white, 0.22); const ring = q.inset(o, i => free[i] && !gab.has(i) ? -d : 0, d * 2.2);
    for (let i = 0; i < n; i++) { if (!free[i] || gab.has(i) || q.rs === 3 && Math.abs(E[i].len) < 1) continue; const j = (i + 1) % n, e = E[i], a = (y: number): V => [o[i * 2], y, o[i * 2 + 1]], c = (y: number): V => [o[j * 2], y, o[j * 2 + 1]], a2 = (y: number): V => [ring[i * 2], y, ring[i * 2 + 1]], c2 = (y: number): V => [ring[j * 2], y, ring[j * 2 + 1]], N = [e.nx, 0, e.nz], y1 = ye + (over ? -0.3 : 0.04), y2 = y1 - h * 0.42, y3 = y1 - h;
      quad(b, a2(y2), c2(y2), c2(y1), a2(y1), N, col, uv); quad(b, a(y3), c(y3), c2(y2), a2(y2), [e.nx, -1, e.nz], col, uv, 0.74); if (!over) quad(b, a2(y1), c2(y1), c(y1 + 0.06), a(y1 + 0.06), [0, 1, 0], col, uv, 0.95); if (co.teeth && !lite && e.len > 2) e.strip(parts, 0, e.len, y3 - 0.3, y3 + 0.02, 0.05, 'teeth', col); }
  }
  // roof edges that hang over the wall
  if (st.eave && slope && q.area > 20) { const d = Math.min(st.eave, Math.sqrt(q.area) * 0.18), y1 = ye - d * 0.32, ring = q.inset(o, i => free[i] ? -d : 0, d * 2.2); if (q.rs !== 3) for (let i = 0; i < n; i++) { if (!free[i]) continue; const j = (i + 1) % n, a: V = [o[i * 2], ye + 0.1, o[i * 2 + 1]], c: V = [o[j * 2], ye + 0.1, o[j * 2 + 1]], a2: V = [ring[i * 2], y1, ring[i * 2 + 1]], c2: V = [ring[j * 2], y1, ring[j * 2 + 1]]; quad(q.roofs, a, c, c2, a2, [0, 1, 0], q.roof); quad(q.roofs, [a[0], a[1] - 0.14, a[2]], [c[0], c[1] - 0.14, c[2]], [c2[0], y1 - 0.12, c2[2]], [a2[0], y1 - 0.12, a2[2]], [0, -1, 0], hue(q.id === 'thimphu' ? '#8a4a2a' : '#7a6850')); quad(q.roofs, [a2[0], y1 - 0.12, a2[2]], [c2[0], y1 - 0.12, c2[2]], c2, a2, [E[i].nx, 0, E[i].nz], q.roof, ZERO, 0.7); } }

  // balconies on the two longest walls
  const bal = st.bal; if (bal && old && !q.low && q.tall > 6 && R() < bal.share * (lite ? 0.45 : 1)) {
    const fh = (ye - yg) / q.floors, col = hue(bal.rail === 3 ? '#ffffff' : bal.rail === 2 ? '#7a5030' : '#1b1e20'), slab = W.copy(bal.col ? hue(bal.col) : wall).lerp(white, 0.05).multiplyScalar(0.86).clone();
    for (const i of mains) { const e = E[i]; if (e.len < 3) continue; const bays = Math.max(1, Math.round(e.len / st.bay)), bw = e.len / bays, spans: [number, number][] = []; if (bal.run || bays > 9 || lite) spans.push([0.35, e.len - 0.35]); else for (let k = 0; k < bays; k++) spans.push([(k + 0.12) * bw, (k + 0.88) * bw]);
      for (let f = 0; f < q.floors; f++) { if (!bal.floors(f % 8, q.floors) || ye - yg - f * fh < 2) continue; const y = yg + f * fh; for (const [a, b] of spans) {
        if (bal.rail === 3) { quad(parts, e.p(a, 0, y), e.p(b, 0, y), e.p(b, bal.d, y), e.p(a, bal.d, y), [0, -1, 0], slab, PLAIN, 0.75); quad(parts, e.p(a, bal.d, y - 0.12), e.p(b, bal.d, y - 0.12), e.p(b, bal.d, y + 0.95), e.p(a, bal.d, y + 0.95), [e.nx, 0, e.nz], slab, PLAIN); if (!lite) for (const s of [a, b]) quad(parts, e.p(s, 0, y - 0.12), e.p(s, bal.d, y - 0.12), e.p(s, bal.d, y + 0.95), e.p(s, 0, y + 0.95), [s === a ? -e.ux : e.ux, 0, s === a ? -e.uz : e.uz], slab, PLAIN, 0.85); }
        else { e.box(parts, a, b, y - 0.14, y, 0, bal.d, slab, PLAIN, { ends: !lite && !!bal.run }); const kind = bal.rail === 0 ? 'iron' : bal.rail === 1 ? 'bars' : 'wood', [v0, v1] = STRIP[kind]; e.strip(parts, a, b, y, y + 0.95, bal.d - 0.04, kind, col); if (!lite) for (const s of [a, b]) quad(parts, e.p(s, 0, y), e.p(s, bal.d - 0.04, y), e.p(s, bal.d - 0.04, y + 0.95), e.p(s, 0, y + 0.95), [e.ux, 0, e.uz], col, [0, v0, bal.d / 8, v1]); }
        quad(q.hard, e.p(a, 0, y - 0.12), e.p(b, 0, y - 0.12), e.p(b, bal.d, y - 0.12), e.p(a, bal.d, y - 0.12), [0, -1, 0], slab); quad(q.hard, e.p(a, bal.d, y - 0.12), e.p(b, bal.d, y - 0.12), e.p(b, bal.d, y + 0.95), e.p(a, bal.d, y + 0.95), [e.nx, 0, e.nz], slab);
        // Athens: an awning over some of them
        if (st.awn && bal.d > 1.2 && R() < (lite ? 0.12 : 0.3)) { const c = hue(st.awn[Math.floor(R() * st.awn.length)]), w = Math.min(b - a, 3.2 + R() * 4), s = a + R() * (b - a - w), t = y + fh - 0.3, [v0, v1] = STRIP.awning; quad(parts, e.p(s, bal.d + 0.25, t - 0.95), e.p(s + w, bal.d + 0.25, t - 0.95), e.p(s + w, 0.05, t), e.p(s, 0.05, t), [0, 1, 0], c, [s / 8, v0, (s + w) / 8, v1]); }
      } } }
  }
  // awnings over the shops
  if (st.awn && q.shop && !q.low) for (const i of mains) { const e = E[i]; if (e.len < 4 || R() < (lite ? 0.65 : 0.35)) continue; const c = hue(st.awn[Math.floor(R() * st.awn.length)]), m = Math.max(1, Math.round(e.len / st.bay / 2)), w = e.len / m, y = q.street + 3.05, [v0, v1] = STRIP.awning; for (let k = 0; k < m; k++) { if (R() < 0.25) continue; const a = (k + 0.04) * w, b = (k + 0.96) * w; quad(parts, e.p(a, 1.15, y - 0.6), e.p(b, 1.15, y - 0.6), e.p(b, 0.03, y), e.p(a, 0.03, y), [0, 1, 0], c, [a / 8, v0, b / 8, v1]); quad(parts, e.p(a, 1.15, y - 0.82), e.p(b, 1.15, y - 0.82), e.p(b, 1.15, y - 0.6), e.p(a, 1.15, y - 0.6), [e.nx, 0, e.nz], c, [a / 8, v0, b / 8, v1], 0.9); } }
  // signs across the pavement
  if (st.sign && q.ground && q.tall > 9) for (const i of mains) { const e = E[i]; if (e.len < 5 || R() < 0.4) continue; const s = R() < 0.5 ? 0.7 : e.len - 0.7, w = 1 + R() * 0.45, h = w * 2.9, [v0, v1] = STRIP.sign, m = lite ? 1 : 1 + Math.floor(R() * Math.min(3, (q.tall - 6) / 6)); for (let k = 0; k < m; k++) { const y = yg + 0.3 + k * (h + 0.35), c = Math.floor(R() * 8) / 8; if (y + h > ye) break; for (const d of [-1, 1]) { const S = s + d * 0.12; quad(parts, e.p(S, d < 0 ? 0.15 : 0.15 + w, y), e.p(S, d < 0 ? 0.15 + w : 0.15, y), e.p(S, d < 0 ? 0.15 + w : 0.15, y + h), e.p(S, d < 0 ? 0.15 : 0.15 + w, y + h), [e.ux * d, 0, e.uz * d], white, d < 0 ? [c + 0.124, v0, c + 0.001, v1] : [c + 0.124, v0, c + 0.001, v1]); } quad(parts, e.p(s - 0.12, 0.15 + w, y), e.p(s + 0.12, 0.15 + w, y), e.p(s + 0.12, 0.15 + w, y + h), e.p(s - 0.12, 0.15 + w, y + h), [e.nx, 0, e.nz], hue('#3a3c3e'), PLAIN); } }

  // windows in the roof
  if (st.dormer && old && q.inn && q.rs === 5 && q.rh > 1.7 && R() < st.dormer) for (const i of mains) { const e = E[i], p = q.inn, dx = p[i * 2] - e.x, dz = p[i * 2 + 1] - e.z, want = -(dx * e.nx + dz * e.nz); if (gab.has(i) || e.len < 4 || want < 0.4) continue; const m = Math.floor(e.len / st.bay / (lite ? 2 : 1.25)), h = Math.min(1.75, q.rh - 0.15); for (let k = 0; k < m; k++) { const s = (k + 0.5) * e.len / m, a = s - 0.55, b = s + 0.55, y = ye + 0.12, back = -Math.min(want * 1.6, h / q.rh * want + 0.1), d = -0.12, c = Math.floor(R() * 8) / 8, dark = W.copy(q.roof).multiplyScalar(0.85).clone(); quad(parts, e.p(a, d, y), e.p(b, d, y), e.p(b, d, y + h), e.p(a, d, y + h), [e.nx, 0, e.nz], white, [c, STRIP.dormer[0], c + 0.125, STRIP.dormer[1]]); quad(parts, e.p(a - 0.1, d + 0.12, y + h), e.p(b + 0.1, d + 0.12, y + h), e.p(b + 0.1, back, y + h + 0.05), e.p(a - 0.1, back, y + h + 0.05), [0, 1, 0], dark, PLAIN); for (const [S, g] of [[a, -1], [b, 1]]) quad(parts, e.p(S, d, y), e.p(S, back, y + h - 0.02), e.p(S, back, y + h), e.p(S, d, y + h), [e.ux * g, 0, e.uz * g], dark, PLAIN); } }
  // chimneys with clay pots
  if (st.chimney && old && q.area > 40 && q.area < 1500 && q.ground && q.tall > 5 && R() < st.chimney) { const m = lite || q.area < 160 ? 1 : 2, party = E.map((e, i) => ({ e, i })).filter(a => !free[a.i] && a.e.len > 4), pool = party.length ? party : order.map(i => ({ e: E[i], i })); for (let k = 0; k < m && pool.length; k++) { const { e } = pool[Math.floor(R() * pool.length)], t = 0.25 + R() * 0.5, x = e.p(e.len * t, -0.7, 0)[0], z = e.p(e.len * t, -0.7, 0)[2]; if (!within(o, x, z)) continue; const w = 1.3 + R() * 1.4, y = ye - 0.2, top = q.H + 1.2 + R() * 0.5, c = W.copy(wall).lerp(hue('#8a5a46'), 0.6).clone(); block(parts, e, x, z, y, w, top - y, 0.65, c); if (!lite && st.pots) for (let i = 0; i < Math.floor(w / 0.42); i++) { const s = (i + 0.5) * 0.42 - w / 2 + 0.05; block(parts, e, x + e.ux * s, z + e.uz * s, top, 0.22, 0.45, 0.22, hue(st.pots)); } } }
  // what stands on a flat roof
  if (q.rs === 0 && st.top && q.area > 45 && q.tall > 5) { const e = E[order[0] ?? 0], sq = Math.sqrt(q.area), spot = (f: (x: number, z: number) => void, m: number) => { for (let k = 0; k < m; k++) { const x = q.cx + (R() - 0.5) * sq * 0.7, z = q.cz + (R() - 0.5) * sq * 0.7; if (within(o, x, z)) f(x, z); } }, y = q.H, few = lite ? 1 : Math.min(6, 2 + Math.floor(q.area / 90));
    if (q.area > 90) spot((x, z) => block(parts, e, x, z, y, 3.2, 2.5, 2.8, wall), 1);
    if (st.top === 'solar') spot((x, z) => { const c = hue('#1c2a3f'), w = 1.7; quad(parts, [x - w / 2, y + 0.35, z + 0.8], [x + w / 2, y + 0.35, z + 0.8], [x + w / 2, y + 1.35, z - 0.5], [x - w / 2, y + 1.35, z - 0.5], [0, 1, 1], c, PLAIN); block(parts, new Edge(0, 0, 1, 0, 1), x, z - 0.6, y + 1.2, w, 0.55, 0.55, hue('#e6e8e8')); }, few);
    else if (st.top === 'dish') spot((x, z) => { const c = hue('#cfcdc6'), r = 0.55 + R() * 0.3, Y = y + 1; const P = (a: number): V => [x + Math.cos(a) * r, Y + Math.sin(a) * r * 0.8, z - Math.sin(a) * r * 0.6]; for (const a of [0, 2.094, 4.189]) quad(parts, [x, Y, z - 0.12], P(a), P(a + 1.047), P(a + 2.094), [0, 0.6, 0.8], c, PLAIN); quad(parts, [x - 0.04, y, z], [x + 0.04, y, z], [x + 0.04, Y, z], [x - 0.04, Y, z], [0, 0, 1], hue('#777'), PLAIN); }, few + 1);
    else if (st.top === 'ac') spot((x, z) => block(parts, e, x, z, y, 1 + R(), 1.1 + R() * 0.6, 0.9, hue('#c9ccca')), few);
    else { const c = hue(q.id === 'nairobi' ? '#17181a' : q.id === 'seoul' ? '#d9b93a' : '#b9b4a8'); spot((x, z) => { const r = 0.85, h = 1.8, P = (k: number, Y: number): V => [x + Math.cos(k * 1.0472) * r, Y, z + Math.sin(k * 1.0472) * r]; for (let k = 0; k < 6; k++) quad(parts, P(k, y + 0.4), P(k + 1, y + 0.4), P(k + 1, y + 0.4 + h), P(k, y + 0.4 + h), [Math.cos((k + 0.5) * 1.0472), 0, Math.sin((k + 0.5) * 1.0472)], c, PLAIN); quad(parts, P(0, y + h + 0.4), P(1, y + h + 0.4), P(2, y + h + 0.4), P(3, y + h + 0.4), [0, 1, 0], c, PLAIN); quad(parts, P(3, y + h + 0.4), P(4, y + h + 0.4), P(5, y + h + 0.4), P(0, y + h + 0.4), [0, 1, 0], c, PLAIN); }, lite ? 1 : 2); }
  }
}
