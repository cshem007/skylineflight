import * as THREE from 'three';
import { barkOn } from './surface';

// Trees that read as trees: a dark, lumpy core with leaf clusters (cut-out pictures) all around it, lit as one round crown.
// Used by the drone cities, the real capitals and the countryside of the airplane.

/** Corner of the leaf picture that is solid: the core uses it, so core and leaves can share one material. */
export const SOLID = 0.03;
let pic: THREE.DataTexture | null = null;
function picture() {
  if (pic) return pic; const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 430; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 100, x = 134 + Math.cos(a) * d, y = 124 + Math.sin(a) * d, l = 118 + (i / 430) * 120 + r() * 20, L = 8.5 + r() * 6; g.save(); g.translate(x, y); g.rotate(a + (r() - 0.5) * 2.2); g.fillStyle = `rgb(${l},${l},${l * 0.92})`; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * 0.62, L, 0); g.quadraticCurveTo(0, L * 0.62, -L, 0); g.fill(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore(); }
  g.fillStyle = '#d2d2c8'; g.fillRect(0, S - 18, 18, 18);
  // see-through texels get leaf colour too, or the leaves would have black edges
  const d = new Uint8Array(g.getImageData(0, 0, S, S).data), f = new Uint8Array(d.length); for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 128) d[i] = d[i + 1] = d[i + 2] = 175; for (let y = 0; y < S; y++) f.set(d.subarray(y * S * 4, (y + 1) * S * 4), (S - 1 - y) * S * 4);
  pic = new THREE.DataTexture(f, S, S, THREE.RGBAFormat); pic.colorSpace = THREE.SRGBColorSpace; pic.generateMipmaps = true; pic.minFilter = THREE.LinearMipmapLinearFilter; pic.magFilter = THREE.LinearFilter; pic.anisotropy = 4; pic.needsUpdate = true;
  // the drawn leaves are only there until the photographed ones arrive (public/tex/leaf.webp)
  const p = pic, im = new Image(); im.onload = () => { const W = im.width, k = document.createElement('canvas'); k.width = k.height = W; const q = k.getContext('2d')!; q.drawImage(im, 0, 0); const s = q.getImageData(0, 0, W, W).data, o = new Uint8Array(s.length); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = ((W - 1 - y) * W + x) * 4, v = s[a + 3] < 100; for (let e = 0; e < 3; e++) o[b + e] = v ? 190 : Math.min(255, s[a + e] * 1.42); o[b + 3] = s[a + 3]; } p.dispose(); p.image = { data: o, width: W, height: W }; p.needsUpdate = true; }; im.src = './tex/leaf.webp'; return pic;
}
/** Material for leaves. Both sides of a leaf card take the light of the crown. */
export function leafMaterial(cheap: boolean) {
  const o = { vertexColors: true, map: picture(), alphaTest: 0.42, side: THREE.DoubleSide }, m = cheap ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: 1 });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); }; m.customProgramCacheKey = () => 'leaves'; barkOn(m); return m;
}
export interface Crown { p: number[]; n: number[]; u: number[]; /** Brightness: darker inside and below. */ s: number[] }
const cores = new Map<number, Float32Array>(), ico = (d: number) => { let a = cores.get(d); if (!a) { const g = new THREE.IcosahedronGeometry(1, d); cores.set(d, a = (g.index ? g.toNonIndexed() : g).getAttribute('position').array as Float32Array); } return a; };
/** Unit crown (radius 1, centre 0). `core` and `cards` come apart, for cities where only the core is solid. */
export function crown(det: number, cards: number, seed: number): { core: Crown; cards: Crown } {
  let sd = Math.floor(Math.abs(seed) * 7919) % 2147483646 + 1; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, ph = r() * 6, core: Crown = { p: [], n: [], u: [], s: [] }, out: Crown = { p: [], n: [], u: [], s: [] }, a = ico(det), k0 = cards > 15 ? 0.66 : cards ? 0.6 : 0.95; r();
  for (let i = 0; i < a.length; i += 3) { const x = a[i], y = a[i + 1], z = a[i + 2], k = k0 * (1 + 0.13 * Math.sin(x * 4.1 + ph) * Math.cos(z * 3.7 + ph * 2) + 0.08 * Math.sin(y * 5.3 + x * 2 + ph)); core.p.push(x * k, y * k, z * k); core.n.push(x, y, z); core.u.push(SOLID, SOLID); core.s.push((cards ? 0.36 : 0.62) + (cards ? 0.22 : 0.38) * (y * 0.5 + 0.5)); }
  const d = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const y = 1 - (i + 0.5) / cards * 1.86, h = Math.sqrt(Math.max(0, 1 - y * y)), an = i * 2.39996 + ph; d.set(Math.cos(an) * h, y, Math.sin(an) * h); q.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5).add(d).normalize(); t.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(q).normalize(); b.crossVectors(q, t);
    const sz = (0.5 + r() * 0.16) * (cards < 16 ? 1.28 : 1), c = d.clone().multiplyScalar(0.72 + r() * 0.12), sh = (0.62 + 0.42 * (d.y * 0.5 + 0.5)) * (0.86 + r() * 0.26);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { q.copy(c).addScaledVector(t, (u - 0.5) * 2 * sz).addScaledVector(b, (v - 0.5) * 2 * sz); n.copy(q).normalize().lerp(d, 0.4).normalize(); out.p.push(q.x, q.y, q.z); out.n.push(n.x, n.y, n.z); out.u.push(0.09 + u * 0.88, 0.09 + v * 0.88); out.s.push(sh); }
  }
  return { core, cards: out };
}
/** A whole tree standing at the origin, one geometry with vertex colours. */
export function treeGeometry(o: { det: number; cards: number; rx: number; ry: number; y: number; trunk: number; leaf: [number, number, number]; bark?: [number, number, number]; seed?: number }) {
  const { core, cards } = crown(o.det, o.cards, o.seed ?? 3), p: number[] = [], n: number[] = [], u: number[] = [], c: number[] = [], bark = o.bark ?? [0.13, 0.09, 0.06];
  for (const k of [core, cards]) for (let i = 0; i < k.s.length; i++) { p.push(k.p[i * 3] * o.rx, k.p[i * 3 + 1] * o.ry + o.y, k.p[i * 3 + 2] * o.rx); const x = k.n[i * 3] / o.rx, y = k.n[i * 3 + 1] / o.ry, z = k.n[i * 3 + 2] / o.rx, l = Math.hypot(x, y, z); n.push(x / l, y / l, z / l); u.push(k.u[i * 2], k.u[i * 2 + 1]); c.push(o.leaf[0] * k.s[i], o.leaf[1] * k.s[i], o.leaf[2] * k.s[i]); }
  const t = new THREE.CylinderGeometry(o.trunk * 0.55, o.trunk, o.y, o.det ? 9 : 6, o.det ? 4 : 1, true).translate(0, o.y / 2 - 0.1, 0).toNonIndexed(), tu = t.getAttribute('uv'), tp = t.getAttribute('position'), tn = t.getAttribute('normal'); for (let i = 0; i < tp.count; i++) { const h = Math.max(0, tp.getY(i)) / o.y, w = o.det ? 1 + 0.75 * Math.exp(-h * 14) + 0.08 * Math.sin(tp.getY(i) * 2.3 + tp.getX(i) * 9) : 1; p.push(tp.getX(i) * w + (o.det ? Math.sin(h * 3) * 0.1 : 0), tp.getY(i), tp.getZ(i) * w); n.push(tn.getX(i), tn.getY(i), tn.getZ(i)); u.push(-2 + tu.getX(i), tp.getY(i) / 1.7); c.push(...bark); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
