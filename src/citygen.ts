import { floats, ints, small, type Nums } from './nums';
import * as THREE from 'three';
import { crown, leafMaterial } from './foliage';
import { hatch, sedan, suv, van } from './cars';
import { SURF, surface } from './surface';

// Meridian: an original city generated in code. No downloaded models or textures, so it has no third-party licence.
// 7 x 7 blocks (about 730 x 730 m) in real metres, centred on the origin, streets at y = 0. Deterministic: the same city every time.
// Built to be flown: open parking decks, a building site with a crane, a stadium, container alleys, skybridges, a viaduct.

const P = 104, ROAD = 18, B = P - ROAD, H2 = B / 2, N = 7, C0 = -(N - 1) / 2, CURB = 0.15, TILE = 32;
const MAP = ['IIWMMRR', 'ICWMDMR', 'MWDDDMR', 'MGDQDPP', 'RMDDDPP', 'RMMDMMS', 'RRRMRRR'];
export const CITY_NAME = 'Meridian';

let seed = 1; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a: number, b: number) => a + rnd() * (b - a), ri = (a: number, b: number) => Math.floor(rr(a, b + 1)), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)], m4 = (v: number) => Math.round(v / 4) * 4;

/* ---------- textures (drawn on canvases) ---------- */
type G2 = CanvasRenderingContext2D;
function tex(w: number, h: number, draw: (g: G2) => void, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function speckle(g: G2, w: number, h: number, a: number, n: number) { for (let i = 0; i < n; i++) { const s = rr(1, 4); g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.7})`; g.fillRect(rnd() * w, rnd() * h, s, s); } }
interface Style { wall: string; wall2: string; frame: string; win: [number, number, number, number]; mull: number; glass: [string, string]; lit: number; extra?: (g: G2, s: number) => void }
const STYLES: Record<string, Style> = {   // win = x, y, w, h of the window inside a 4 x 4 m bay
  glass: { wall: '#3c4c5a', wall2: '#33424f', frame: '#8b9aa6', win: [0.02, 0.05, 0.96, 0.78], mull: 3, glass: ['#8399a6', '#33444f'], lit: 0.4 },
  brick: { wall: '#8a4b38', wall2: '#7a4030', frame: '#d8cfc0', win: [0.26, 0.2, 0.48, 0.56], mull: 2, glass: ['#6d8496', '#27343e'], lit: 0.34 },
  concrete: { wall: '#a8a49b', wall2: '#96928a', frame: '#4e5257', win: [0.1, 0.24, 0.8, 0.48], mull: 3, glass: ['#7f97a6', '#2a3a45'], lit: 0.38 },
  stucco: { wall: '#d6c8ae', wall2: '#c9ba9e', frame: '#f1ece2', win: [0.3, 0.12, 0.4, 0.68], mull: 2, glass: ['#7b909e', '#2b3942'], lit: 0.36 },
  panel: { wall: '#c3c9cd', wall2: '#5b6670', frame: '#2c3238', win: [0.06, 0.16, 0.88, 0.62], mull: 4, glass: ['#8c9fa9', '#35454f'], lit: 0.44 }
};
function facade(name: string): THREE.MeshStandardMaterial {
  const st = STYLES[name], S = 128, lit: boolean[] = Array.from({ length: 64 }, () => rnd() < st.lit), tone = Array.from({ length: 64 }, () => rnd());
  const each = (g: G2, s: number, f: (x: number, y: number, w: number, h: number, i: number) => void) => { for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) f((c + st.win[0]) * s, (r + st.win[1]) * s, st.win[2] * s, st.win[3] * s, r * 8 + c); void g; };
  const map = tex(1024, 1024, g => {
    g.fillStyle = st.wall; g.fillRect(0, 0, 1024, 1024); speckle(g, 1024, 1024, 0.035, 5000); st.extra?.(g, S);
    for (let r = 0; r < 8; r++) { g.fillStyle = st.wall2; g.fillRect(0, r * S + S * 0.92, 1024, S * 0.08); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, r * S + S - 2, 1024, 2); }
    each(g, S, (x, y, w, h, i) => {
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x - 4, y - 5, w + 8, h + 9); g.fillStyle = st.frame; g.fillRect(x - 3, y - 3, w + 6, h + 6);
      const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h); gr.addColorStop(0, st.glass[0]); gr.addColorStop(1, st.glass[1]); g.fillStyle = gr; g.fillRect(x, y, w, h);
      if (tone[i] > 0.55) { g.fillStyle = `rgba(226,216,196,${0.25 + tone[i] * 0.3})`; g.fillRect(x, y, w, h * (tone[i] - 0.35)); }                       // blinds
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y, w, 4); g.fillStyle = st.frame; for (let k = 1; k < st.mull; k++) g.fillRect(x + w * k / st.mull - 1.5, y, 3, h);
      if (name !== 'glass') { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - 6, y + h + 3, w + 12, 4); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 6, y + h + 7, w + 12, 3); }
    });
  });
  const em = tex(512, 512, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); each(g, 64, (x, y, w, h, i) => { if (!lit[i]) return; const gr = g.createLinearGradient(x, y, x, y + h); const c = tone[i] < 0.25 ? '190,215,255' : tone[i] < 0.7 ? '255,206,140' : '255,226,180'; gr.addColorStop(0, `rgba(${c},${0.55 + tone[i] * 0.45})`); gr.addColorStop(1, `rgba(${c},${0.3 + tone[i] * 0.3})`); g.fillStyle = gr; g.fillRect(x, y, w, h); }); });
  const rough = tex(512, 512, g => { g.fillStyle = '#00dd00'; g.fillRect(0, 0, 512, 512); each(g, 64, (x, y, w, h) => { g.fillStyle = '#002200'; g.fillRect(x, y, w, h); }); }, false);
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: rough, roughness: 1, metalness: 0, vertexColors: true }); m.name = 'bld_' + name; const [layer, size, strength] = ({ brick: [SURF.brick, 1.15, 1], stucco: [SURF.plaster, 2.4, 1], concrete: [SURF.concrete, 4, 1], panel: [SURF.concrete, 4, 0.5], glass: [SURF.concrete, 4, 0.25] } as Record<string, number[]>)[name]; return surface(m, { layer, size, strength, windows: 8, room: name !== 'glass' });
}
function materials() {
  const M: Record<string, THREE.MeshStandardMaterial> = {}, plain = (name: string, o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, ...o }); m.name = name; return M[name] = m; };
  for (const k of Object.keys(STYLES)) M[k] = facade(k);
  const asphalt = (g: G2) => { g.fillStyle = '#3a3d41'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 0.06, 5000); g.strokeStyle = 'rgba(20,20,22,.5)'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); let x = rnd() * 512, y = rnd() * 512; g.moveTo(x, y); for (let k = 0; k < 5; k++) g.lineTo(x += rr(-50, 50), y += rr(-50, 50)); g.stroke(); } g.fillStyle = 'rgba(0,0,0,.10)'; for (const x of [96, 176, 316, 396]) g.fillRect(x, 0, 28, 512); };
  plain('road', { map: tex(512, 512, g => { asphalt(g); g.fillStyle = '#d9a92e'; g.fillRect(250, 0, 4, 512); g.fillRect(259, 0, 4, 512); g.fillStyle = 'rgba(235,235,230,.85)'; for (let y = 0; y < 512; y += 171) { g.fillRect(142, y, 5, 90); g.fillRect(366, y, 5, 90); } g.fillRect(34, 0, 4, 512); g.fillRect(474, 0, 4, 512); g.fillStyle = 'rgba(16,17,19,.55)'; g.fillRect(292, 300, 62, 96); g.fillStyle = '#24272a'; g.beginPath(); g.arc(196, 140, 13, 0, 7); g.fill(); g.strokeStyle = '#575c61'; g.lineWidth = 2; g.beginPath(); g.arc(196, 140, 10, 0, 7); g.stroke(); g.fillStyle = '#1c1e20'; for (const x of [24, 480]) g.fillRect(x, 250, 9, 26); }) });
  plain('cross', { map: tex(512, 512, g => { asphalt(g); g.fillStyle = 'rgba(235,235,230,.85)'; for (let i = 0; i < 12; i++) { const a = 44 + i * 36; g.fillRect(a, 14, 20, 74); g.fillRect(a, 424, 20, 74); g.fillRect(14, a, 74, 20); g.fillRect(424, a, 74, 20); } }) });
  plain('walk', { map: tex(256, 256, g => { g.fillStyle = '#8f8c84'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 0.03, 900); g.strokeStyle = 'rgba(40,40,40,.06)'; g.lineWidth = 2; for (let i = 0; i <= 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } }) });
  plain('grass', { map: tex(256, 256, g => { g.fillStyle = '#5a7a3c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { g.fillStyle = pick(['rgba(40,70,25,.35)', 'rgba(130,160,80,.25)', 'rgba(90,120,55,.35)']); g.fillRect(rnd() * 256, rnd() * 256, 1.5, rr(2, 6)); } }), roughness: 1 });
  plain('roof', { map: tex(256, 256, g => { g.fillStyle = '#7d7b76'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 0.09, 6000); g.strokeStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < 256; i += 85) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); } }), roughness: 1 });
  const shopEm: [number, number, number, number, string][] = [];
  const shopMap = tex(1024, 256, g => { g.fillStyle = '#2c3035'; g.fillRect(0, 0, 1024, 256); for (let i = 0; i < 4; i++) { const x = i * 256, c = pick(['#b5482e', '#2d6a78', '#c99a2e', '#3f5a3a', '#7a3a5c', '#28446e']); g.fillStyle = '#17191c'; g.fillRect(x + 10, 70, 236, 176); const gr = g.createLinearGradient(x, 70, x + 100, 246); gr.addColorStop(0, '#89a3b2'); gr.addColorStop(1, '#33454f'); g.fillStyle = gr; g.fillRect(x + 16, 76, 148, 150); g.fillRect(x + 176, 76, 64, 164); g.fillStyle = c; g.fillRect(x + 8, 26, 240, 38); g.fillStyle = '#f4efe4'; g.font = '700 26px "Space Grotesk", sans-serif'; g.textAlign = 'center'; const name = ['CAFE NOVA', 'ROTOR & CO', 'BAKERY', 'BOOKS', 'NOODLE BAR', 'MARKET', 'STUDIO 9', 'FLORIST'][(i * 3 + 1) % 8]; g.fillText(name, x + 128, 54); shopEm.push([x + 16, 76, 148, 150, 'rgba(255,214,150,.75)'], [x + 176, 76, 64, 164, 'rgba(255,214,150,.55)'], [x + 8, 26, 240, 38, c]); } });
  plain('shop', { map: shopMap, emissive: 0xffffff, emissiveIntensity: 0, emissiveMap: tex(512, 128, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 128); g.scale(0.5, 0.5); for (const [x, y, w, h, c] of shopEm) { g.fillStyle = c; g.fillRect(x, y, w, h); } }), roughness: 0.45 });
  plain('paint', { roughness: 0.55 }); plain('metal', { roughness: 0.42, metalness: 0.55 }); plain('cement', { map: tex(256, 256, g => { g.fillStyle = '#b3b0a9'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 0.045, 2500); g.fillStyle = 'rgba(60,55,50,.10)'; for (let i = 0; i < 12; i++) g.fillRect(rnd() * 256, 0, rr(2, 9), rr(60, 256)); }) });
  plain('leaf', { roughness: 1 }); { const m = leafMaterial(false) as THREE.MeshStandardMaterial; m.name = 'leaves'; M.leaves = m; } plain('car', { roughness: 0.3, metalness: 0.25, side: THREE.DoubleSide }); plain('water', { color: 0x24485a, roughness: 0.08, metalness: 0.1 });
  plain('lamp', { color: 0x999999, emissive: 0xffe0b0, emissiveIntensity: 0, emissiveMap: tex(4, 4, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4); }) });
  // light pools under the street lamps: glow added on top of the ground, off by day
  { const m = plain('pool', { color: 0x000000, roughness: 1, emissive: 0xffc98a, emissiveIntensity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, emissiveMap: tex(128, 128, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#8a8a8a'); r.addColorStop(0.35, '#4a4a4a'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }) }); m.envMapIntensity = 0; m.fog = false; }
  plain('court', { map: tex(512, 512, g => { g.fillStyle = '#4f8a3a'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 8; i += 2) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, i * 64, 512, 64); } g.strokeStyle = '#f2f2ee'; g.lineWidth = 4; g.strokeRect(22, 22, 468, 468); g.beginPath(); g.moveTo(22, 256); g.lineTo(490, 256); g.stroke(); g.beginPath(); g.arc(256, 256, 60, 0, 7); g.stroke(); g.strokeRect(150, 22, 212, 74); g.strokeRect(150, 416, 212, 74); }) });
  // photographed surfaces on top of the drawn pictures
  const sf = (k: string, layer: number, size: number, strength = 0.9, pick = '') => surface(M[k], { layer, size, strength, pick });
  plain('bark', {}); plain('tiles', { roughness: 0.8 });
  sf('road', SURF.asphalt, 3.2, 0.9); sf('cross', SURF.asphalt, 3.2, 0.9); sf('walk', SURF.paving, 2.4, 1); sf('grass', SURF.grass, 2.6, 1); sf('court', SURF.grass, 2.2, 0.7); sf('roof', SURF.roof, 2.6, 0.9); sf('cement', SURF.concrete, 3.4, 0.9); sf('bark', SURF.bark, 0.9, 1); sf('tiles', SURF.slate, 1.5, 1, '{ if (vColor.r > vColor.b * 2.) { sfL = 8.; sfS = 2.2; } }');
  sf('paint', SURF.plaster, 2.4, 0.6, '{ float b = smoothstep(1.7, 2.6, vColor.r / max(vColor.b, .01)) * (1. - smoothstep(.3, .36, dot(vColor.rgb, vec3(.21, .72, .07)))); if (b > .5) { sfL = 5.; sfS = 1.15; sfK = 1.; } }');
  return M;
}

/* ---------- geometry collector: one merged mesh per material and 3 x 3 city sector ---------- */
type RGB = [number, number, number]; const W: RGB = [1, 1, 1]; const hex = (h: number): RGB => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
interface Bin { p: Nums; n: Nums; u: Nums; c: Nums; i: Nums<Uint32Array> }
const bins = new Map<string, Bin>();
function bin(mat: string, x: number, z: number) { const s = (v: number) => Math.min(2, Math.max(0, Math.floor((v + 364) / 243))); const k = `${mat}|${s(x)}${s(z)}`; let b = bins.get(k); if (!b) bins.set(k, b = { p: floats(), n: floats(), u: floats(), c: floats(), i: ints() }); return b; }
type V = [number, number, number]; let ao = 1;      // < 1: walls get darker towards the street, like real street canyons
/** What the moving city (src/life.ts) needs to know about the streets. steam = x, y, z, size. */
export const streetGrid = { lines: Array.from({ length: N + 1 }, (_, a) => (a - N / 2) * P), curb: CURB, viaduct: { x: -1.5 * P, y: 10.24, half: 360 }, steam: [] as number[][] };
const built: { x: number; z: number; w: number; d: number; y: number; shop: boolean; kit: boolean }[] = [];
/** Quad a b c d, counter-clockwise seen from outside. */
function quad(mat: string, a: V, b: V, c: V, d: V, uv: number[], col: RGB = W, at?: [number, number]) {
  const k = bin(mat, at ? at[0] : a[0], at ? at[1] : a[2]), o = k.p.length / 3, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = Math.abs(d[0] - a[0]) + Math.abs(d[1] - a[1]) + Math.abs(d[2] - a[2]) < 1e-6 ? c : d, e2 = [f[0] - a[0], f[1] - a[1], f[2] - a[2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], L = Math.hypot(n[0], n[1], n[2]) || 1;
  k.p.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { k.n.push(n[0] / L, n[1] / L, n[2] / L); const q = i < 2 ? ao : 1; k.c.push(col[0] * q, col[1] * q, col[2] * q); } k.u.push(...uv); k.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
}
const flat = (mat: string, x0: number, z0: number, x1: number, z1: number, y: number, t = 4, col: RGB = W) => quad(mat, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0 / t, -z1 / t, x1 / t, -z1 / t, x1 / t, -z0 / t, x0 / t, -z0 / t], col, [(x0 + x1) / 2, (z0 + z1) / 2]);
/** Box from its base centre. t = metres per texture tile, top = roof material (null = none), under = also close the bottom. */
function box(mat: string, x: number, y: number, z: number, w: number, h: number, d: number, col: RGB = W, o: { t?: number; tv?: number; top?: string | null; under?: boolean; u0?: number; v0?: number; topCol?: RGB } = {}) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h, t = o.t ?? 4, tv = o.tv ?? t, u = o.u0 ?? 0, v0 = o.v0 ?? 0, uw = u + w / t, ud = u + d / t, v1 = v0 + h / tv, at: [number, number] = [x, z];
  quad(mat, [x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], [u, v0, uw, v0, uw, v1, u, v1], col, at); quad(mat, [x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], [u, v0, uw, v0, uw, v1, u, v1], col, at);
  quad(mat, [x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], [u, v0, ud, v0, ud, v1, u, v1], col, at); quad(mat, [x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], [u, v0, ud, v0, ud, v1, u, v1], col, at);
  if (o.top !== null) quad(o.top ?? mat, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 0, w / 4, 0, w / 4, d / 4, 0, d / 4], o.topCol ?? (o.top ? W : col), at);
  if (o.under) quad(mat, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [0, 0, w / t, 0, w / t, d / t, 0, d / t], col, at);
}
function cyl(mat: string, x: number, y: number, z: number, r0: number, r1: number, h: number, col: RGB = W, seg = 14, cap = true) {
  for (let i = 0; i < seg; i++) { const a = i / seg * 6.28319, b = (i + 1) / seg * 6.28319, ca = Math.cos(a), sa = -Math.sin(a), cb = Math.cos(b), sb = -Math.sin(b); quad(mat, [x + ca * r0, y, z + sa * r0], [x + cb * r0, y, z + sb * r0], [x + cb * r1, y + h, z + sb * r1], [x + ca * r1, y + h, z + sa * r1], [i / 2, 0, (i + 1) / 2, 0, (i + 1) / 2, h / 4, i / 2, h / 4], col, [x, z]); if (cap && r1 > 0.02) quad(mat, [x, y + h, z], [x + ca * r1, y + h, z + sa * r1], [x + cb * r1, y + h, z + sb * r1], [x, y + h, z], [0, 0, 1, 0, 1, 1, 0, 1], col, [x, z]); }
}
/** Straight member between two points (crane lattice, scaffolding, pipes). */
function rod(mat: string, a: V, b: V, r: number, col: RGB = W) {
  const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), s = new THREE.Vector3(0, 1, 0); if (Math.abs(D.y) > D.length() * 0.9) s.set(1, 0, 0); const u = new THREE.Vector3().crossVectors(D, s).normalize().multiplyScalar(r), v = new THREE.Vector3().crossVectors(u, D).normalize().multiplyScalar(r);
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => new THREE.Vector3().addScaledVector(u, p).addScaledVector(v, q).add(A)), t = (q: THREE.Vector3): V => [q.x, q.y, q.z];
  for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; quad(mat, t(p), t(p.clone().add(D)), t(q.clone().add(D)), t(q), [0, 0, 0, 1, 1, 1, 1, 0], col, [a[0], a[2]]); }
}

/* ---------- props ---------- */
/** Tree crown: the core is solid, the leaves around it are only picture. lod 1 = small or far. */
function blob(x: number, y: number, z: number, r: number, ry: number, col: RGB, lod = 0) {
  const { core, cards } = crown(lod ? 0 : 1, lod ? (thin ? 6 : 16) : thin ? 14 : 44, x * 13.7 + z * 3.1 + y); for (const [mat, q] of [['leaf', core], ['leaves', cards]] as const) { const k = bin(mat, x, z), o = k.p.length / 3; for (let i = 0; i < q.s.length; i++) { k.p.push(x + q.p[i * 3] * r, y + q.p[i * 3 + 1] * ry, z + q.p[i * 3 + 2] * r); k.n.push(q.n[i * 3], q.n[i * 3 + 1], q.n[i * 3 + 2]); const s = q.s[i]; k.c.push(col[0] * s, col[1] * s, col[2] * s); k.u.push(q.u[i * 2], q.u[i * 2 + 1]); k.i.push(o + i); } }
}
const DARK = hex(0x11161a);
const LEAF = [0x4f7a35, 0x5d8a3c, 0x3f6b33, 0x7a8f3a, 0xa8762e].map(hex), BARK = hex(0x5a4634);
function tree(x: number, z: number, y = CURB, s = rr(0.8, 1.3)) { const h = 2.6 * s, c = LEAF[rnd() < 0.9 ? ri(0, 3) : 4]; cyl('bark', x, y, z, 0.3 * s, 0.19 * s, 0.5 * s, BARK, 9, false); cyl('bark', x, y + 0.5 * s, z, 0.19 * s, 0.13 * s, h - 0.5 * s, BARK, 9, false); blob(x, y + h + 1.5 * s, z, 2.1 * s, 2.0 * s, c); blob(x + rr(-1, 1) * s, y + h + 0.6 * s, z + rr(-1, 1) * s, 1.4 * s, 1.1 * s, c, 1); }
const CAR = [0xb8bec4, 0x1c1f23, 0x7c1f1c, 0x24466e, 0xd8d6cf, 0x5c6066, 0x2f4d3a, 0xc4882a].map(hex);
/** Where the parked cars of Meridian stand: x, y, z, direction x, direction z, model. */
const cars: number[][] = [];
/** What you bump into: two boxes per car, body and cabin. All their curves as well would take more memory than the whole city. */
export function carHulls() {
  const v: number[] = [], ix: number[] = [], box = parked.map(({ p }) => { let H = 0; for (let i = 1; i < p.length; i += 3) H = Math.max(H, p[i]); return [0, 1].map(up => { const b = [1e9, up ? H * 0.5 : 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) if (up ? p[i + 1] > H * 0.68 : p[i + 1] < H * 0.62) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[i + k]); b[k + 3] = Math.max(b[k + 3], p[i + k]); } return b; }); });
  for (const [x, y, z, fx, fz, m] of cars) for (const b of box[m]) { const o = v.length / 3; for (let i = 0; i < 8; i++) { const a = b[i & 1 ? 3 : 0], h = b[i & 2 ? 4 : 1], c = b[i & 4 ? 5 : 2]; v.push(x + a * fz + c * fx, y + h, z - a * fx + c * fz); } for (const [p, q, r, s] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) ix.push(o + p, o + q, o + r, o + p, o + r, o + s); }
  return { verts: new Float32Array(v), ind: new Uint32Array(ix) };
}
const parked: { p: ArrayLike<number>; n: ArrayLike<number>; c: ArrayLike<number>; t: ArrayLike<number> }[] = [];
function car(x: number, z: number, alongX: boolean, y = 0) {
  if (!parked.length) for (const g of [sedan, hatch, suv, van].map(f => f(thin ? 7 : 14).geo)) parked.push({ p: g.getAttribute('position').array, n: g.getAttribute('normal').array, c: g.getAttribute('color').array, t: g.getAttribute('aTint').array });
  const col = pick(CAR), f = rnd() < 0.5 ? 1 : -1, fx = alongX ? f : 0, fz = alongX ? 0 : f, w = [0, 1, 2, 0, 1, 3, 1][Math.abs(Math.round(x * 3 + z * 7)) % 7], q = parked[w], k = bin('car', x, z), o = k.p.length / 3;
  cars.push([x, y, z, fx, fz, w]);
  for (let i = 0; i < q.t.length; i++) { const a = i * 3, t = q.t[i]; k.p.push(x + q.p[a] * fz + q.p[a + 2] * fx, y + q.p[a + 1], z - q.p[a] * fx + q.p[a + 2] * fz); k.n.push(q.n[a] * fz + q.n[a + 2] * fx, q.n[a + 1], -q.n[a] * fx + q.n[a + 2] * fz); for (let e = 0; e < 3; e++) k.c.push(q.c[a + e] * (t ? col[e] : 1)); k.u.push(0, 0); k.i.push(o + i); }
}
function lamp(x: number, z: number, dx: number, dz: number) { const g = hex(0x3a4046); cyl('metal', x, CURB, z, 0.1, 0.06, 7, g, 6, false); rod('metal', [x, CURB + 6.9, z], [x + dx * 2, CURB + 7.2, z + dz * 2], 0.05, g); box('lamp', x + dx * 2, CURB + 7.08, z + dz * 2, 0.9, 0.12, 0.9, W, { under: true }); const px = x + dx * 2, pz = z + dz * 2, r = 9, y = CURB + 0.03; quad('pool', [px - r, y, pz + r], [px + r, y, pz + r], [px + r, y, pz - r], [px - r, y, pz - r], [0, 0, 1, 0, 1, 1, 0, 1], W, [px, pz]); }

/* ---------- buildings ---------- */
const tint = (a = 0.82, b = 1.1): RGB => { const k = rr(a, b); return [k * rr(0.96, 1.04), k, k * rr(0.95, 1.03)]; };
function roofKit(x: number, y: number, z: number, w: number, d: number, tank = false) {
  const pc = tint(0.7, 0.9); for (const s of [-1, 1]) { box('cement', x, y, z + s * (d / 2 - 0.2), w, 0.9, 0.4, pc); box('cement', x + s * (w / 2 - 0.2), y, z, 0.4, 0.9, d - 0.8, pc); }
  if (w > 9 && d > 9) { box('cement', x + rr(-0.2, 0.2) * w, y, z + rr(-0.25, 0.25) * d, 4, 3, 5, tint()); for (let i = 0; i < Math.min(6, w * d / 110); i++) { const ax = x + rr(-0.38, 0.38) * w, az = z + rr(-0.38, 0.38) * d; box('metal', ax, y, az, rr(1.6, 3), rr(1, 1.8), rr(1.6, 3), tint(0.6, 0.85)); } }
  if (tank && w > 11) { const tx = x + w * 0.25, tz = z - d * 0.25; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) rod('metal', [tx + a, y, tz + b], [tx + a, y + 2.4, tz + b], 0.09, hex(0x444444)); cyl('paint', tx, y + 2.4, tz, 1.7, 1.7, 2.8, hex(0x6b4a30), 12); cyl('paint', tx, y + 5.2, tz, 1.85, 0.05, 1.1, hex(0x4a3524), 12, false); }
}
function building(x: number, z: number, w: number, d: number, h: number, st: string, shop = true, kit = true) {
  w = m4(w); d = m4(d); h = m4(h); const c = tint(), u0 = ri(0, 7) / 8, v0 = ri(0, 7) / 8, base = shop ? 4 : 0;
  if (shop) box('shop', x, CURB, z, w, 4, d, W, { t: 32, tv: 4, top: null, u0: ri(0, 3) / 4 });
  if (shop) box('cement', x, CURB + 3.9, z, w + 0.7, 0.35, d + 0.7, tint(0.8, 1), { under: true });
  ao = 0.66; box(st, x, CURB + base, z, w, h - base, d, c, { t: TILE, top: 'roof', u0, v0 }); ao = 1; built.push({ x, z, w, d, y: CURB + h, shop, kit });
  const y = CURB + h; if (st === 'brick' || st === 'stucco') box('cement', x, y - 0.5, z, w + 0.9, 0.55, d + 0.9, tint(0.85, 1), { under: true, top: 'roof' });
  if (kit) roofKit(x, y + 0.02, z, w, d, st === 'brick');
  if (st === 'stucco' && h > 12) for (let f = 1; f < h / 4; f++) for (let b = 0; b < w / 4; b += 2) for (const s of [-1, 1]) { const bx = x - w / 2 + 2 + b * 4, bz = z + s * (d / 2 + 0.6); if (f * 4 < base + 1) continue; box('cement', bx, CURB + f * 4 + 0.25, bz, 3.2, 0.16, 1.2, W, { under: true }); box('metal', bx, CURB + f * 4 + 0.41, bz + s * 0.56, 3.2, 0.95, 0.06, hex(0x2a2f34)); }
  return y;
}
function tower(x: number, z: number, w: number, h: number, st: string) {
  let y = building(x, z, w + 8, w + 8, pick([8, 12]), pick(['concrete', 'panel']), true, false); const c = tint(0.85, 1.08), v0 = ri(0, 7) / 8; let cw = m4(w), left = m4(h) - y + CURB; const steps = ri(1, 3);
  for (let i = 0; i < steps; i++) { const sh = i === steps - 1 ? m4(left) : m4(left * rr(0.45, 0.65)); if (sh < 4 || cw < 12) break; ao = 0.74; box(st, x, y, z, cw, sh, cw, c, { t: TILE, top: 'roof', v0 }); ao = 1; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box('metal', x + a * cw / 2, y, z + b * cw / 2, 0.9, sh + 0.8, 0.9, tint(0.55, 0.75)); y += sh; left -= sh; box('metal', x, y, z, cw + 0.8, 0.5, cw + 0.8, tint(0.6, 0.8), { top: 'roof' }); y += 0.5; cw -= 8; }
  cw += 8; const k = rnd(); roofKit(x, y, z, cw, cw);
  if (k < 0.35) { cyl('metal', x, y, z, 0.7, 0.12, 18, hex(0x9aa2a8), 8); box('lamp', x, y + 18, z, 0.6, 0.6, 0.6, [1, 0.2, 0.15]); }
  else if (k < 0.65) { cyl('cement', x, y, z, cw * 0.32, cw * 0.32, 3.4, W, 20); cyl('cement', x, y + 3.4, z, cw * 0.44, cw * 0.44, 0.5, hex(0x6a7076), 24); }  // helipad
  return y;
}
const HOUSE = [0xe2d8c5, 0xc9b79a, 0xb7c3c6, 0xd9c3b0, 0xa6573f, 0xeae7df].map(hex), TILEC = [0x7a3b2c, 0x4a4f56, 0x5d4636].map(hex);
function house(x: number, z: number, face: number) {
  const w = rr(9, 12), d = rr(8, 10), h = 5.6, c = pick(HOUSE), r = pick(TILEC), y = CURB, t = y + h, e = 0.6, pk = t + 3, x0 = x - w / 2 - e, x1 = x + w / 2 + e, z0 = z - d / 2 - e, z1 = z + d / 2 + e, at: [number, number] = [x, z];
  box('paint', x, y, z, w, h, d, c, { top: null }); quad('tiles', [x0, t - 0.2, z1], [x1, t - 0.2, z1], [x1, pk, z], [x0, pk, z], [0, 0, 1, 0, 1, 1, 0, 1], r, at); quad('tiles', [x1, t - 0.2, z0], [x0, t - 0.2, z0], [x0, pk, z], [x1, pk, z], [0, 0, 1, 0, 1, 1, 0, 1], r, at);
  for (const s of [-1, 1]) { const gx = x + s * w / 2, p: V[] = [[gx, t, z + s * d / 2], [gx, t, z - s * d / 2], [gx, pk - 0.2, z], [gx, pk - 0.2, z]]; quad('paint', p[0], p[1], p[2], p[3], [0, 0, 1, 0, 1, 1, 0, 1], c, at); }
  for (const s of [-1, 1]) for (const fy of [0.9, 3.5]) for (const o of [-0.28, 0.28]) { if (fy < 1 && s === face && o > 0) { box('paint', x + o * w, y, z + s * d / 2, 1.1, 2.2, 0.12, pick(TILEC)); continue; } box('paint', x + o * w, y + fy - 0.1, z + s * d / 2, 1.9, 1.5, 0.1, hex(0xf2efe8)); box('lamp', x + o * w, y + fy, z + s * d / 2, 1.6, 1.25, 0.16, rnd() < 0.6 ? hex(0x9db3c0) : hex(0x2c3a44)); }
  box('paint', x - w * 0.28, t + 1, z - 1.2, 0.8, 2.8, 0.8, hex(0x7a4636));
}

/* ---------- blocks ---------- */
const slab = (x: number, z: number, inner: string, t = 4, ring = 4) => { const a = H2, b = H2 - ring; flat('walk', x - a, z - a, x + a, z - b, CURB); flat('walk', x - a, z + b, x + a, z + a, CURB); flat('walk', x - a, z - b, x - b, z + b, CURB); flat('walk', x + b, z - b, x + a, z + b, CURB); flat(inner, x - b, z - b, x + b, z + b, CURB, t); for (const s of [-1, 1]) { const g = hex(0x8b8881); if (s > 0) { quad('cement', [x - a, 0, z + a], [x + a, 0, z + a], [x + a, CURB, z + a], [x - a, CURB, z + a], [0, 0, 20, 0, 20, 0.1, 0, 0.1], g, [x, z]); quad('cement', [x + a, 0, z + a], [x + a, 0, z - a], [x + a, CURB, z - a], [x + a, CURB, z + a], [0, 0, 20, 0, 20, 0.1, 0, 0.1], g, [x, z]); } else { quad('cement', [x + a, 0, z - a], [x - a, 0, z - a], [x - a, CURB, z - a], [x + a, CURB, z - a], [0, 0, 20, 0, 20, 0.1, 0, 0.1], g, [x, z]); quad('cement', [x - a, 0, z - a], [x - a, 0, z + a], [x - a, CURB, z + a], [x - a, CURB, z - a], [0, 0, 20, 0, 20, 0.1, 0, 0.1], g, [x, z]); } } };
const BLOCK: Record<string, (x: number, z: number, i: number, j: number) => void> = {
  D(x, z, i, j) { // downtown: two or four towers around a paved court
    slab(x, z, 'walk'); const n = (i + j) % 2;
    for (const [a, b] of n ? [[-1, -1], [1, 1]] : [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tower(x + a * 20, z + b * 20, n ? 28 : 20, rr(48, 108), pick(['glass', 'glass', 'panel', 'concrete']));
    if (n) { building(x + 21, z - 21, 24, 24, ri(5, 8) * 4, 'concrete'); for (let k = 0; k < 5; k++) tree(x - 32 + k * 6, z + 33); }
  },
  M(x, z) { // mid-rise blocks around a courtyard, alleys between them
    slab(x, z, 'walk'); const st = () => pick(['brick', 'brick', 'stucco', 'concrete', 'panel']);
    for (const [a, b, w, d] of [[-26, -26, 24, 24], [0, -28, 20, 20], [26, -26, 24, 24], [28, 2, 20, 24], [26, 28, 24, 20], [-2, 28, 24, 20], [-28, 27, 20, 20], [-28, 0, 20, 20]]) if (rnd() < 0.93) building(x + a, z + b, w, d, ri(3, 9) * 4, st());
    tree(x - 4, z - 4); tree(x + 6, z + 3); tree(x - 5, z + 8);
  },
  R(x, z) { // houses with gardens
    slab(x, z, 'grass'); for (const b of [-1, 1]) for (let a = -2; a <= 2; a++) { const hx = x + a * 15.5, hz = z + b * 25; house(hx, hz, b); if (rnd() < 0.8) tree(hx + rr(-5, 5), z + b * rr(7, 12)); if (rnd() < 0.6) car(hx + 6.8, z + b * 35, false, CURB); }
    for (let a = -36; a <= 36; a += 3) box('paint', x + a, CURB, z, 2.8, 1.5, 0.1, hex(0x8a6a48));
  },
  P(x, z, i, j) { // park
    slab(x, z, 'grass', 6); for (let k = 0; k < 26; k++) { const a = rnd() * 6.283, r = rr(20, 37); tree(x + Math.cos(a) * r, z + Math.sin(a) * r, CURB, rr(0.9, 1.7)); }
    if ((i + j) % 2) { for (let k = 0; k < 20; k++) { const a = k / 20 * 6.28319, b = (k + 1) / 20 * 6.28319, y = CURB + 0.06; quad('water', [x, y, z], [x + Math.cos(a) * 14, y, z - Math.sin(a) * 11], [x + Math.cos(b) * 14, y, z - Math.sin(b) * 11], [x, y, z], [0, 0, 1, 0, 1, 1, 0, 1], W, [x, z]); } for (const s of [-1, 1]) rod('paint', [x + s * 1.2, CURB + 1.6, z - 15], [x + s * 1.2, CURB + 1.6, z + 15], 0.08, hex(0x6b4a30)); box('paint', x, CURB + 0.6, z, 2.6, 0.2, 30, hex(0x7d5a3c), { under: true }); }
    else { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; cyl('cement', x + Math.cos(a) * 6, CURB, z + Math.sin(a) * 6, 0.35, 0.3, 4.2, W, 10); } cyl('cement', x, CURB + 4.2, z, 7, 7, 0.4, W, 24); cyl('metal', x, CURB + 4.6, z, 7.2, 0.3, 3, hex(0x4d7a6c), 24, false); }
  },
  Q(x, z) { // central plaza: the launch site, kept open; a gate monument at the north end
    slab(x, z, 'walk', 8); for (const s of [-1, 1]) for (let k = -4; k <= 4; k++) tree(x + s * 35, z + k * 8.5, CURB, 1); const m = hex(0xd8dce0);
    for (const s of [-1, 1]) box('metal', x + s * 9, CURB, z - 33, 3, 17, 3, m); box('metal', x, CURB + 17, z - 33, 25, 3, 4, m, { under: true }); box('metal', x, CURB + 20.5, z - 33, 15, 0.8, 3, hex(0x3fb8e0), { under: true });
    cyl('cement', x, CURB, z + 31, 6, 6, 0.6, W, 28); cyl('water', x, CURB + 0.61, z + 31, 5.4, 5.4, 0.04, W, 28); cyl('cement', x, CURB, z + 31, 0.7, 0.4, 2.6, W, 12);
  },
  G(x, z) { // open parking garage: fly in one side, out of the other
    slab(x, z, 'walk'); const w = 64, d = 44, fh = 3.8;
    for (let f = 0; f <= 5; f++) { const y = CURB + f * fh; if (f) { const hole = 9; box('cement', x - hole / 2, y - 0.35, z, w - hole, 0.35, d, W, { under: true }); box('cement', x + w / 2 - hole / 2, y - 0.35, z - d / 4 - 4, hole, 0.35, d / 2 - 8, W, { under: true }); box('cement', x + w / 2 - hole / 2, y - 0.35, z + d / 4 + 4, hole, 0.35, d / 2 - 8, W, { under: true });
        for (const s of [-1, 1]) { box('cement', x, y, z + s * (d / 2 - 0.15), w, 0.95, 0.3, tint(0.85, 1)); box('cement', x - w / 2 + 0.15, y, z + s * 13, 0.3, 0.95, 17, tint(0.85, 1)); } }
      if (f < 5) { for (let a = 0; a <= 6; a++) for (const s of [-1, 0, 1]) { if (a === 6 && s === 0) continue; box('cement', x - w / 2 + 0.6 + a * (w - 1.2) / 6, y, z + s * (d / 2 - 0.7), 0.7, fh, 0.7, W, { top: null }); } for (let a = 0; a < 18; a++) if (rnd() < 0.5) car(x - w / 2 + 6 + a * 2.7, z + pick([-1, 1]) * 16, false, y + 0.02); } }
    box('paint', x - 18, CURB + 5 * fh, z, 0.5, 6, 8, hex(0x1f5fae)); box('cement', x - 25, CURB, z + 36, 8, 4, 6, W);
  },
  C(x, z) { // building site: bare concrete frame with an open shaft, scaffolding, tower crane
    slab(x, z, 'roof', 8); const w = 40, fh = 4, F = 9;
    for (let f = 0; f <= F; f++) { const y = CURB + f * fh; if (f && !(f === 6)) { for (const s of [-1, 1]) { box('cement', x, y - 0.35, z + s * 13.5, w, 0.35, 13, W, { under: true }); box('cement', x + s * 13.5, y - 0.35, z, 13, 0.35, 14, W, { under: true }); } } if (f < F) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) box('cement', x - 19 + a * 12.67, y, z - 19 + b * 12.67, 0.9, fh, 0.9, W, { top: f === F - 1 ? undefined : null }); }
    const sc = hex(0xc8a030); for (let a = 0; a <= 8; a++) { const sx = x - 20 + a * 5; for (const o of [21, 22.6]) rod('metal', [sx, CURB, z + o], [sx, CURB + 30, z + o], 0.06, sc); } for (let f = 1; f < 8; f++) { box('paint', x, CURB + f * fh, z + 21.8, 40, 0.08, 1.4, hex(0x8f7350), { under: true }); rod('metal', [x - 20, CURB + f * fh + 1, z + 22.6], [x + 20, CURB + f * fh + 1, z + 22.6], 0.05, sc); }
    const cx = x + 30, cz = z - 28, top = 62, y = hex(0xe0a11c); box('cement', cx, CURB, cz, 6, 1.2, 6);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) rod('metal', [cx + a, CURB, cz + b], [cx + a, top, cz + b], 0.12, y);
    for (let k = 0; k < 15; k++) { const h = 1.2 + k * 4; for (const s of [-1, 1]) { rod('metal', [cx - 1, h, cz + s], [cx + 1, h + 4, cz + s], 0.06, y); rod('metal', [cx + s, h, cz + 1], [cx + s, h + 4, cz - 1], 0.06, y); } }
    box('paint', cx - 1.8, top - 2, cz + 1.4, 1.8, 2.2, 1.8, hex(0xe8e8e8)); for (const s of [-1, 1]) rod('metal', [cx + 14, top + 0.5, cz + s * 0.8], [cx - 46, top + 0.5, cz + s * 0.8], 0.11, y); rod('metal', [cx, top + 2.6, cz], [cx - 46, top + 1.4, cz], 0.11, y);
    for (let k = 0; k < 15; k++) { const a = cx - k * 3; for (const s of [-1, 1]) rod('metal', [a, top + 0.5, cz + s * 0.8], [a - 1.5, top + 2.4 - k * 0.07, cz], 0.05, y); } rod('metal', [cx, top + 8, cz], [cx - 30, top + 2, cz], 0.05, y); rod('metal', [cx, top + 8, cz], [cx + 13, top + 0.6, cz], 0.05, y); rod('metal', [cx, top, cz], [cx, top + 8, cz], 0.16, y); box('cement', cx + 12, top - 1.6, cz, 3, 2.4, 1.8); rod('metal', [cx - 30, top + 0.4, cz], [cx - 30, 40, cz], 0.04, DARK); box('paint', cx - 30, 38.8, cz, 5, 1.2, 0.5, hex(0x9a4a2c));
  },
  I(x, z) { // tank farm, chimney, pipes
    slab(x, z, 'roof', 8); for (const [a, b] of [[-24, -24], [-24, 0], [0, -24], [0, 0]]) { cyl('metal', x + a, CURB, z + b, 9, 9, 13, tint(0.85, 1.05), 28); cyl('metal', x + a, CURB + 13, z + b, 9.1, 0.4, 2, tint(0.8, 0.95), 28, false); rod('metal', [x + a + 9.2, CURB, z + b], [x + a + 9.2, CURB + 14, z + b], 0.15, hex(0x9a3a2a)); }
    cyl('cement', x + 28, CURB, z - 26, 3.4, 2.1, 58, hex(0xc9c2b8), 22); for (const yy of [40, 50]) cyl('paint', x + 28, yy, z - 26, 2.75 - (yy - 40) * 0.02, 2.55 - (yy - 40) * 0.02, 4, hex(0xb03a2a), 22, false);
    box('cement', x + 14, CURB, z + 27, 48, 12, 22, tint(0.75, 0.95), { top: 'roof' }); for (const k of [0, 1, 2, 3]) rod('metal', [x - 36, 6 + k * 0.7, z + 13], [x + 36, 6 + k * 0.7, z + 13], 0.24, pick([hex(0x9aa4aa), hex(0x4f7f9a), hex(0xb08a3a)])); for (let a = -32; a <= 32; a += 16) { rod('metal', [x + a, CURB, z + 12.4], [x + a, 8.8, z + 12.4], 0.16, hex(0x555b60)); rod('metal', [x + a, CURB, z + 13.6], [x + a, 8.8, z + 13.6], 0.16, hex(0x555b60)); }
  },
  W(x, z) { // warehouses + container alleys
    slab(x, z, 'roof', 8); for (const s of [-1, 1]) { const bx = x + s * 24; box('metal', bx, CURB, z - 18, 32, 9, 40, pick([hex(0x9fb0b8), hex(0xb9a68a), hex(0x8296a6)]), { top: null }); for (let k = 0; k < 4; k++) { const z0 = z - 38 + k * 10, y = CURB + 9; quad('metal', [bx - 16, y, z0 + 10], [bx + 16, y, z0 + 10], [bx + 16, y + 3.4, z0], [bx - 16, y + 3.4, z0], [0, 0, 8, 0, 8, 3, 0, 3], hex(0x7d868c), [bx, z]); quad('lamp', [bx + 16, y, z0], [bx - 16, y, z0], [bx - 16, y + 3.4, z0], [bx + 16, y + 3.4, z0], [0, 0, 1, 0, 1, 1, 0, 1], hex(0x4e616e), [bx, z]); } for (const o of [-9, 0, 9]) box('paint', bx + o, CURB, z + 2, 5, 5.4, 0.3, hex(0x3b4248)); }
    const CC = [0xa63a2c, 0x2b5f8a, 0x3a7a4c, 0xc98a2a, 0x7d8388, 0x6a3f7a].map(hex); for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) { const n = ri(0, 4); for (let k = 0; k < n; k++) box('metal', x - 29 + c * 14.5, CURB + k * 2.6, z + 13 + r * 7, 12.2, 2.55, 2.44, pick(CC)); }
  },
  S(x, z) { // stadium: open bowl with two tunnels
    slab(x, z, 'walk'); const K = 44, at: [number, number] = [x, z], pt = (r: number, a: number, y: number): V => [x + Math.cos(a) * r * 0.8, y, z - Math.sin(a) * r]; flat('court', x - 17, z - 25, x + 17, z + 25, CURB + 0.04, 34);
    { const k = bin('court', x, z), n = k.u.length; k.u.a.set([0, 0, 1, 0, 1, 1, 0, 1], n - 8); }
    for (let i = 0; i < K; i++) { const a = i / K * 6.28319, b = (i + 1) / K * 6.28319, mid = (a + b) / 2, tun = Math.abs(Math.cos(mid)) < 0.1, y0 = tun ? 6.5 : CURB + 1; for (let r = tun ? 3 : 0; r < 8; r++) { const r0 = 31 + r * 1.55, y = CURB + 1 + r * 1.75, col = (i % 6 < 3 ? hex(0x2f6fa8) : hex(0xd8dde0)); quad('paint', pt(r0, b, y), pt(r0, a, y), pt(r0, a, y + 1.75), pt(r0, b, y + 1.75), [0, 0, 1, 0, 1, 1, 0, 1], hex(0x9a9a96), at); void col; quad('paint', pt(r0, a, y + 1.75), pt(r0 + 1.55, a, y + 1.75), pt(r0 + 1.55, b, y + 1.75), pt(r0, b, y + 1.75), [0, 0, 1, 0, 1, 1, 0, 1], col, at); }
      quad('cement', pt(43.4, a, tun ? 6.5 : CURB), pt(43.4, b, tun ? 6.5 : CURB), pt(43.4, b, 17), pt(43.4, a, 17), [i, 0, i + 1, 0, i + 1, 4, i, 4], W, at); quad('cement', pt(43.4, b, 14), pt(43.4, a, 14), pt(43.4, a, 17), pt(43.4, b, 17), [i, 0, i + 1, 0, i + 1, 1, i, 1], W, at); if (tun) quad('cement', pt(43.4, a, y0), pt(35.6, a, y0), pt(35.6, b, y0), pt(43.4, b, y0), [0, 0, 1, 0, 1, 1, 0, 1], W, at); }
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { cyl('metal', x + a * 36, CURB, z + b * 38, 0.6, 0.35, 28, hex(0x8a9298), 8); box('lamp', x + a * 36, 28, z + b * 38, 5, 3, 0.6, W, { under: true }); }
  }
};

/* ---------- street life that stands still: trees, benches, bus stops, awnings, billboards ---------- */
const ADS = [['UPSYFLY', 'FLY HIGHER', '#0b5f86', '#ffffff'], ['NOVA', 'COFFEE 24H', '#c2452a', '#fff3dc'], ['VOLT', 'CITY BIKES', '#e2b21c', '#15181b'], ['ORBIT FM', '98.4', '#4a2a7a', '#ffd6f2'], ['METRO', 'EVERY 4 MIN', '#14614a', '#eafff4'], ['AERIA', 'NON-STOP', '#e9ecef', '#13324a'], ['PIXEL', 'ARCADE', '#111417', '#46e0c0'], ['HALO', 'HOTELS', '#7a1f38', '#ffe2c8']];
function adTexture() { return tex(1024, 512, g => ADS.forEach(([a, b, c, f], i) => { const x = (i % 4) * 256, y = i > 3 ? 256 : 0; g.fillStyle = c; g.fillRect(x, y, 256, 256); g.fillStyle = f; g.globalAlpha = 0.14; g.beginPath(); g.arc(x + 206, y + 60, 90, 0, 7); g.fill(); g.globalAlpha = 1; g.textAlign = 'left'; g.font = '700 50px "Space Grotesk", sans-serif'; g.fillText(a, x + 18, y + 142, 222); g.font = '600 26px "Space Grotesk", sans-serif'; g.fillText(b, x + 20, y + 184, 220); g.fillRect(x + 20, y + 206, 60, 6); })); }
/** A lit picture: centre, right vector (x, z), size. Two sides. */
function ad(i: number, x: number, y: number, z: number, rx: number, rz: number, w: number, h: number) { const u = (i % 4) / 4, v = i > 3 ? 0 : 0.5, a = 0.004, uv = [u + a, v + a, u + 0.25 - a, v + a, u + 0.25 - a, v + 0.5 - a, u + a, v + 0.5 - a], q = (s: number, o: number) => { const X = rx * w / 2 * s, Z = rz * w / 2 * s, nx = -rz * o, nz = rx * o; quad('ads', [x - X + nx, y - h / 2, z - Z + nz], [x + X + nx, y - h / 2, z + Z + nz], [x + X + nx, y + h / 2, z + Z + nz], [x - X + nx, y + h / 2, z - Z + nz], uv, W, [x, z]); }; q(1, 0.09); q(-1, -0.09); }
function decor(lite: boolean) {
  seed = 777; const e = ROAD / 2, L = streetGrid.lines, kind = (i: number, j: number) => MAP[j]?.[i] ?? ' ', g = hex(0x3a4046), wood = hex(0x7a5433), AW = [0xa8322a, 0x20586e, 0xc9932a, 0x3c6b46, 0xd9d4c8].map(hex);
  // along every street, both pavements
  for (let a = 0; a <= N; a++) for (let b = 0; b < N; b++) for (const sd of [-1, 1]) for (const ax of [0, 1]) {
    const bi = sd > 0 ? a : a - 1; if (bi < 0 || bi >= N) continue; const k = ax ? kind(b, bi) : kind(bi, b); if ('IWC'.includes(k)) continue; const s = L[b] + e, len = P - ROAD, off = L[a] + sd * (e + 0.95), at = (q: number, o = 0): [number, number] => ax ? [s + len * q, off + sd * o] : [off + sd * o, s + len * q], stop = k !== 'R' && rnd() < 0.24;
    for (const q of lite ? [0.33, 0.62, 0.9] : [0.09, 0.33, 0.46, 0.62, 0.9]) { if (stop && q === 0.46 || rnd() < 0.1) continue; const [x, z] = at(q); flat('roof', x - 0.7, z - 0.7, x + 0.7, z + 0.7, CURB + 0.02, 2, [0.42, 0.32, 0.24]); const t = rr(0.8, 1.12), h = 2.7 * t, c = LEAF[ri(0, 3)]; cyl('bark', x, CURB, z, 0.16, 0.1, h, BARK, 8, false); blob(x, CURB + h + 1.3 * t, z, 1.7 * t, 1.8 * t, c, lite ? 1 : 0); if (!lite) blob(x + 0.5, CURB + h + 2.3 * t, z - 0.4, 1.1 * t, 1.1 * t, c, 1); }
    if (stop) { const [x, z] = at(0.46, 0.7), l = 4.4, w = (v: number, u: number): [number, number] => ax ? [x + v, z + sd * u] : [x + sd * u, z + v]; for (const v of [-l / 2, l / 2]) { const [px, pz] = w(v, 0.7); box('metal', px, CURB, pz, 0.09, 2.5, 0.09, g); } const [rx, rz] = w(0, 0.1); box('metal', rx, CURB + 2.5, rz, ax ? l + 0.5 : 1.8, 0.1, ax ? 1.8 : l + 0.5, g, { under: true }); const [bx, bz] = w(0, 0.55); box('paint', bx, CURB + 0.42, bz, ax ? 2.8 : 0.4, 0.07, ax ? 0.4 : 2.8, wood, { under: true }); const [qx, qz] = w(l / 2 + 0.1, 0.05); ad(ri(0, 7), qx, CURB + 1.35, qz, ax ? 0 : 1, ax ? 1 : 0, 1.25, 1.9); }
    else if (k !== 'R') { const [x, z] = at(0.525, 1.15); box('paint', x, CURB + 0.4, z, ax ? 1.8 : 0.45, 0.07, ax ? 0.45 : 1.8, wood, { under: true }); for (const v of [-0.7, 0.7]) box('metal', x + (ax ? v : 0), CURB, z + (ax ? 0 : v), 0.12, 0.4, 0.12, g); const [tx, tz] = at(0.57, 0.6); cyl('metal', tx, CURB, tz, 0.24, 0.28, 0.85, hex(0x24524a), 8); }
  }
  // shop awnings, billboards, roof gardens, vents
  let boards = 0; for (const b of built) {
    if (b.shop) for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const len = nx ? b.d : b.w, n = Math.floor(len / 8), c = pick(AW); for (let i = 0; i < n; i++) { if (rnd() < 0.45) continue; const t = (i + 0.5) * len / n - len / 2, w = 3.1, y = CURB + 3.35, cx = b.x + nx * b.w / 2 + (nx ? 0 : t), cz = b.z + nz * b.d / 2 + (nx ? t : 0), rx = nz, rz = -nx, p = (s: number, o: number, h: number): V => [cx + rx * s * w + nx * o, y + h, cz + rz * s * w + nz * o], uv = [0, 0, 1, 0, 1, 1, 0, 1]; quad('paint', p(-1, 1.5, -0.55), p(1, 1.5, -0.55), p(1, 0.03, 0.2), p(-1, 0.03, 0.2), uv, c, [b.x, b.z]); quad('paint', p(1, 1.5, -0.56), p(-1, 1.5, -0.56), p(-1, 0.03, 0.18), p(1, 0.03, 0.18), uv, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], [b.x, b.z]); quad('paint', p(-1, 1.5, -0.8), p(1, 1.5, -0.8), p(1, 1.5, -0.55), p(-1, 1.5, -0.55), uv, W, [b.x, b.z]); } }
    if (!b.kit) continue; const q = rnd();
    if (q < 0.2 && b.y > 11 && b.w > 15 && boards < 26) { boards++; const ax = rnd() < 0.5, s = rnd() < 0.5 ? 1 : -1, x = b.x + (ax ? 0 : s * (b.w / 2 - 1.4)), z = b.z + (ax ? s * (b.d / 2 - 1.4) : 0); ad(ri(0, 7), x, b.y + 5.4, z, ax ? 1 : 0, ax ? 0 : 1, 12, 6); for (const v of [-4.5, 0, 4.5]) { const px = x + (ax ? v : 0), pz = z + (ax ? 0 : v); box('metal', px, b.y, pz, 0.22, 8.4, 0.22, g); rod('metal', [px, b.y + 6, pz], [px - (ax ? 0 : s * 3), b.y, pz - (ax ? s * 3 : 0)], 0.07, g); } }
    else if (q < 0.42 && b.w > 15) { const gx = b.x - b.w * 0.24, gz = b.z + b.d * 0.24; box('cement', gx, b.y, gz, b.w * 0.36, 0.5, b.d * 0.36, W, { top: 'grass' }); for (let i = 0; i < 4; i++) blob(gx + rr(-0.13, 0.13) * b.w, b.y + 1.1, gz + rr(-0.13, 0.13) * b.d, rr(0.7, 1.2), rr(0.7, 1.1), pick(LEAF), 1); }
    else if (q < 0.62) { const ax = b.x + rr(-0.3, 0.3) * b.w, az = b.z + rr(-0.3, 0.3) * b.d; rod('metal', [ax, b.y, az], [ax, b.y + rr(4, 8), az], 0.05, g); for (const h of [2.4, 3.2]) rod('metal', [ax - 1, b.y + h, az], [ax + 1, b.y + h, az], 0.03, g); cyl('metal', ax + 2, b.y, az, 0.1, 0.1, 1, g, 6); cyl('paint', ax + 2, b.y + 1, az, 0.15, 0.8, 0.35, hex(0xd8dcdf), 12); }
    if (streetGrid.steam.length < 14 && rnd() < 0.16) { const x = b.x + b.w * 0.3, z = b.z + b.d * 0.3; cyl('metal', x, b.y, z, 0.5, 0.5, 1.8, hex(0x8a9298), 10); streetGrid.steam.push([x, b.y + 1.7, z, rr(0.35, 0.6)]); }
  }
}

let thin = false;      // Quest: fewer leaves
/** `far`: nobody comes near the parked cars (the airplane), so they can be simple. */
export function buildCity(lite = false, far = lite): THREE.Group {
  thin = far; parked.length = cars.length = 0;
  seed = 20261; bins.clear(); built.length = 0; streetGrid.steam.length = 0; const M = materials(), g = new THREE.Group(); g.name = CITY_NAME;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (C0 + i) * P, z = (C0 + j) * P; BLOCK[MAP[j][i]](x, z, i, j); }
  // streets: road pieces between crossings, one texture tile = 18 m
  const L = -((N / 2) * P), e = ROAD / 2, col: RGB = W;
  for (let a = 0; a <= N; a++) { const c = L + a * P; for (let b = 0; b <= N; b++) { const d = L + b * P; quad('cross', [c - e, 0, d + e], [c + e, 0, d + e], [c + e, 0, d - e], [c - e, 0, d - e], [0, 0, 1, 0, 1, 1, 0, 1], col); if (b === N) continue; const s = d + e, t = d + P - e, k = (t - s) / ROAD; quad('road', [c - e, 0, t], [c + e, 0, t], [c + e, 0, s], [c - e, 0, s], [0, 0, 1, 0, 1, k, 0, k], col, [c, (s + t) / 2]); quad('road', [s, 0, c + e], [t, 0, c + e], [t, 0, c - e], [s, 0, c - e], [0, 0, 0, k, 1, k, 1, 0], col, [(s + t) / 2, c]);
      for (const sd of [-1, 1]) { for (const q of [0.2, 0.75]) { if (a > 0 && a < N || (a === 0 ? sd > 0 : sd < 0)) { lamp(c + sd * (e + 0.8), s + (t - s) * q, -sd, 0); lamp(s + (t - s) * q, c + sd * (e + 0.8), 0, -sd); } } for (let n = 0; n < 5; n++) { if (rnd() < 0.42) car(c + sd * 7.4, s + 12 + n * 14, false); if (rnd() < 0.42) car(s + 12 + n * 14, c + sd * 7.4, true); } } } }
  // elevated viaduct above the street at x = -156
  const vx = -1.5 * P, V = 360; for (let z = -V; z < V; z += 24) { box('cement', vx, 9, z + 12, 14, 1.2, 24, W, { under: true, top: null }); quad('road', [vx - 6.6, 10.22, z + 24], [vx + 6.6, 10.22, z + 24], [vx + 6.6, 10.22, z], [vx - 6.6, 10.22, z], [0, 0, 1, 0, 1, 1.33, 0, 1.33], W, [vx, z]); for (const s of [-1, 1]) box('cement', vx + s * 6.8, 10.2, z + 12, 0.4, 1.1, 24); if (z % 48 === 0) { box('cement', vx, 0, z + 12, 1.8, 7.8, 1.8); box('cement', vx, 7.6, z + 12, 11, 1.4, 2, W, { under: true }); } if (rnd() < 0.35) car(vx + pick([-3.5, 3.5]), z + 12, false, 10.24); }
  // skybridges across downtown streets
  for (const [x, z, w, d, y] of [[-52, 124, 44, 5, 24], [52, 84, 44, 5, 32], [84, -52, 5, 44, 28], [-124, -52, 5, 44, 20]] as number[][]) { box('panel', x, y, z, w, 4, d, W, { t: TILE, top: 'roof' }); box('metal', x, y - 0.5, z, w, 0.5, d + 0.6, hex(0x6a7278), { under: true }); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (MAP[j][i] === 'I') streetGrid.steam.push([(C0 + i) * P + 28, CURB + 58, (C0 + j) * P - 26, 1.7]);
  decor(lite); { const t = adTexture(), m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0, vertexColors: true, roughness: 0.4 }); m.name = 'ads'; M.ads = m; }
  for (const [k, b] of bins) { const mat = k.split('|')[0], geo = new THREE.BufferGeometry(), n = b.p.length / 3; geo.setAttribute('position', new THREE.BufferAttribute(b.p.take(), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(b.n.take(), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(b.u.take(), 2)); geo.setAttribute('color', new THREE.BufferAttribute(b.c.take(), 3)); geo.setIndex(new THREE.BufferAttribute(small(b.i.take(), n), 1)); const m = new THREE.Mesh(geo, M[mat]); m.name = k; g.add(m); }
  bins.clear(); return g;
}
