import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildInstruments, type Panel } from './instruments';
import type { Airplane } from './physics';

// The Skylark 180, one model for inside and outside. Metres, origin at the centre of gravity, nose = -z, right wing = +x.
export const EYE = new THREE.Vector3(-0.27, 0.57, 0.12);
export type ControlId = 'yoke' | 'throttle' | 'mixture' | 'flaps' | 'trim' | 'park' | 'master' | 'mags' | 'beacon' | 'landing' | 'strobe' | 'panel' | 'qnh' | 'bug';
export interface Control { id: ControlId; name: string; obj: THREE.Object3D; hit: THREE.Mesh; kind: 'drag' | 'switch' | 'grab' }
type V = [number, number, number];
const FONT = '"Space Grotesk", system-ui, sans-serif', D = Math.PI / 180;

/** Skin between cross sections. Each section is a closed or open row of [x, y] at depth z. */
function loft(sec: { z: number; p: [number, number][] }[], caps = false) {
  const n = sec[0].p.length, pos: number[] = [], uv: number[] = [], ix: number[] = [];
  for (const s of sec) for (const [x, y] of s.p) { pos.push(x, y, s.z); uv.push((s.z + 2.3) / 8.6, (y + 0.7) / 1.7); }
  for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; ix.push(a, b, a + 1, a + 1, b, b + 1); }
  if (caps) for (const k of [0, sec.length - 1]) { const o = pos.length / 3; let cx = 0, cy = 0; for (const [x, y] of sec[k].p) { cx += x / n; cy += y / n; pos.push(x, y, sec[k].z); uv.push(0.02, 0.9); } pos.push(cx, cy, sec[k].z); uv.push(0.02, 0.9); for (let j = 0; j < n - 1; j++) k ? ix.push(o + j, o + n, o + j + 1) : ix.push(o + j + 1, o + n, o + j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const oval = (w: number, y0: number, y1: number, e = 3, n = 36): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = 2 / e; return [Math.sign(c) * Math.abs(c) ** q * w, (y0 + y1) / 2 + Math.sign(s) * Math.abs(s) ** q * (y1 - y0) / 2]; });
/** Wing piece from chord fraction f0 to f1, over spanwise stations. t = thickness ratio. axis x = wing, y = fin. */
function aero(st: { s: number; le: number; ch: number; up: number }[], f0: number, f1: number, t: number, fin = false, o: V = [0, 0, 0]) {
  const N = 9, sec: V[][] = st.map(q => { const pt = (f: number, sg: number): V => { const th = 5 * t * q.ch * (0.2969 * Math.sqrt(f) - 0.126 * f - 0.3516 * f * f + 0.2843 * f ** 3 - 0.1015 * f ** 4), cam = fin ? 0 : q.ch * 0.025 * 4 * f * (1 - f); return fin ? [sg * th - o[0], q.s - o[1], q.le + f * q.ch - o[2]] : [q.s - o[0], q.up + cam + sg * th - o[1], q.le + f * q.ch - o[2]]; }; const r: V[] = []; for (let i = 0; i <= N; i++) { const k = i / N; r.push(pt(f1 + (f0 - f1) * (1 - (1 - k) ** 1.6), 1)); } for (let i = 0; i <= N; i++) { const k = i / N; r.push(pt(f0 + (f1 - f0) * k ** 1.6, -1)); } r.push(r[0]); return r; });
  const pos: number[] = [], uv: number[] = [], ix: number[] = [], n = sec[0].length; for (const r of sec) for (const p of r) { pos.push(...p); uv.push(0.02, 0.9); }
  for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const k of [0, sec.length - 1]) for (let j = 0; j < N; j++) { const a = k * n + j, b = k * n + n - 2 - j; ix.push(a, a + 1, b, a + 1, b - 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const at = <T extends THREE.BufferGeometry>(g: T, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => at(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
/** Box with soft edges. */
function soft(w: number, h: number, d: number, r: number, x = 0, y = 0, z = 0, rx = 0) { const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, Math.PI / 2); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5); s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2); const v = Math.min(r, d / 2) * 0.6; const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * v, bevelSize: v, bevelThickness: v, bevelOffset: -v, bevelSegments: 3, curveSegments: 5 }); g.translate(0, 0, -d / 2 + v); return at(g, x, y, z, rx); }
const cyl = (r0: number, r1: number, l: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', n = 20) => at(new THREE.CylinderGeometry(r0, r1, l, n), x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0);
/** Tube between two points. */
function rod(a: V, b: V, w: number, d = w, n = 10) { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), l = p.distanceTo(q), g = new THREE.CylinderGeometry(w, w, l, n); g.scale(1, 1, d / w); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())); const m = p.add(q).multiplyScalar(0.5); return g.translate(m.x, m.y, m.z); }
const tube = (pts: V[], r: number, seg = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 10);
const quad4 = (a: V, b: V, c: V, d: V) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); g.computeVertexNormals(); return g; };

function canvasTex(w: number, h: number, f: (g: CanvasRenderingContext2D) => void, repeat = 0) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); } return t; }
const grain = (base: [number, number, number], amt: number) => (g: CanvasRenderingContext2D) => { const im = g.createImageData(128, 128); for (let i = 0; i < 128 * 128; i++) { const n = (Math.random() - 0.5) * amt; im.data.set([base[0] + n, base[1] + n, base[2] + n, 255], i * 4); } g.putImageData(im, 0, 0); };

export interface Skylark {
  root: THREE.Group; day: { k: number }; panel: Panel; controls: Control[]; screen: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture }; coach: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; mesh: THREE.Mesh };
  lights: { beacon: boolean; landing: boolean; strobe: boolean; panel: boolean }; spot: THREE.SpotLight; hide: THREE.Object3D[];
  update(a: Airplane, dt: number, env: { qnh: number; bug: number }): void;
}

export function buildSkylark(): Skylark {
  const root = new THREE.Group(), parts = new Map<THREE.Material, THREE.BufferGeometry[]>(), std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const paint = std({ roughness: 0.32, metalness: 0.05, side: THREE.DoubleSide, map: canvasTex(1024, 512, g => {      // livery: white over deep blue, orange line
    g.fillStyle = '#f3f4f2'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#17375f'; g.beginPath(); g.moveTo(0, 300); g.bezierCurveTo(260, 330, 520, 330, 1024, 150); g.lineTo(1024, 230); g.bezierCurveTo(620, 400, 400, 420, 330, 512); g.lineTo(0, 512); g.fill(); g.strokeStyle = '#f08a24'; g.lineWidth = 9; g.beginPath(); g.moveTo(0, 284); g.bezierCurveTo(260, 314, 520, 314, 1024, 134); g.stroke(); }) });
  const white = std({ color: 0xf0f1ef, roughness: 0.35, side: THREE.DoubleSide }), blue = std({ color: 0x17375f, roughness: 0.35, side: THREE.DoubleSide }), rubber = std({ color: 0x141414, roughness: 0.9 }), metal = std({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.85 });
  const dark = std({ color: 0xffffff, roughness: 0.82, map: canvasTex(128, 128, grain([78, 82, 88], 14), 1) }), trim = std({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide, map: canvasTex(128, 128, grain([186, 180, 166], 16), 3) }), seat = std({ color: 0xffffff, roughness: 0.75, map: canvasTex(128, 128, grain([128, 104, 82], 18), 1) }), carpet = std({ color: 0xffffff, roughness: 1, map: canvasTex(128, 128, grain([84, 86, 94], 34), 4) });
  const black = std({ color: 0x1d1f21, roughness: 0.5 }), glass = new THREE.MeshStandardMaterial({ color: 0xbfd6e4, transparent: true, opacity: 0.09, roughness: 0.04, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
  const add = (m: THREE.Material, ...g: THREE.BufferGeometry[]) => { parts.set(m, [...(parts.get(m) ?? []), ...g.map(q => { const k = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(k.attributes)) if (!['position', 'normal', 'uv'].includes(n)) k.deleteAttribute(n); return k; })]); };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = root) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };

  // ---- fuselage ----
  add(paint, loft([{ z: -2.06, p: oval(0.2, -0.22, 0.12) }, { z: -2.02, p: oval(0.36, -0.36, 0.17) }, { z: -1.8, p: oval(0.45, -0.48, 0.2) }, { z: -1.4, p: oval(0.5, -0.56, 0.235, 3.4) }, { z: -1.02, p: oval(0.53, -0.58, 0.27, 4) }], true));
  add(paint, loft([{ z: 2.05, p: oval(0.4, -0.42, 0.6, 3) }, { z: 3, p: oval(0.29, -0.2, 0.57, 2.8) }, { z: 4.4, p: oval(0.16, 0.08, 0.54, 2.5) }, { z: 5.75, p: oval(0.07, 0.24, 0.5, 2.2) }], true));
  const sill = 0.23, side = (w: number, y0: number): [number, number][] => [[w, sill], [w * 1.02, 0], [w, y0 + 0.16], [w * 0.8, y0], [0, y0 - 0.02], [-w * 0.8, y0], [-w, y0 + 0.16], [-w * 1.02, 0], [-w, sill]];
  add(paint, loft([{ z: -1.02, p: side(0.53, -0.58) }, { z: 0.9, p: side(0.54, -0.6) }, { z: 2.06, p: side(0.4, -0.42) }]));
  for (const s of [-1, 1]) {
    add(trim, box(0.03, 0.66, 1.75, s * 0.5, -0.12, 0.05)); add(dark, soft(0.05, 0.03, 1.8, 0.012, s * 0.505, sill + 0.005, 0.02)); add(dark, soft(0.05, 0.05, 0.42, 0.02, s * 0.46, 0.06, 0.12)); add(metal, soft(0.012, 0.022, 0.1, 0.005, s * 0.478, 0.15, -0.05));
    add(white, rod([s * 0.52, sill, -0.99], [s * 0.5, 0.9, -0.42], 0.02, 0.032), rod([s * 0.53, sill, 0.56], [s * 0.51, 0.9, 0.5], 0.022, 0.05), rod([s * 0.5, sill, 1.3], [s * 0.48, 0.9, 1.06], 0.02, 0.05), rod([s * 0.4, 0.5, 2.06], [s * 0.46, 0.9, 1.06], 0.02, 0.03), rod([s * 0.52, sill, 0.56], [s * 0.4, 0.42, 2.06], 0.012));
    add(paint, quad4([s * 0.5, sill, 1.3], [s * 0.4, 0.18, 2.06], [s * 0.4, 0.56, 2.06], [s * 0.45, sill + 0.22, 1.5]));
    add(glass, quad4([s * 0.525, sill, -0.97], [s * 0.53, sill, 0.56], [s * 0.51, 0.88, 0.5], [s * 0.505, 0.88, -0.4]), quad4([s * 0.53, sill, 0.6], [s * 0.5, sill, 1.28], [s * 0.48, 0.88, 1.04], [s * 0.51, 0.88, 0.52]));
  }
  const ws: { z: number; p: [number, number][] }[] = []; for (let i = 0; i <= 6; i++) { const k = i / 6; ws.push({ z: -1.0 + k * 0.6, p: Array.from({ length: 13 }, (_, j) => { const x = (j / 12 * 2 - 1), bow = (1 - x * x) * 0.03; return [x * (0.52 - k * 0.02), 0.25 + k * 0.63 + bow] as [number, number]; }) }); } add(glass, loft(ws)); add(glass, quad4([-0.46, 0.9, 1.08], [0.46, 0.9, 1.08], [0.39, 0.58, 2.05], [-0.39, 0.58, 2.05]));
  add(white, box(1.06, 0.05, 0.05, 0, 0.895, -0.41)); add(trim, box(1.02, 0.02, 1.5, 0, 0.885, 0.34)); add(carpet, box(1, 0.02, 3, 0, -0.5, 0.5)); add(trim, box(0.94, 0.7, 0.02, 0, 0.02, 1.95)); add(black, box(1, 0.8, 0.02, 0, -0.14, -0.98));
  { const reg = canvasTex(512, 128, g => { g.fillStyle = '#17375f'; g.font = `700 104px ${FONT}`; g.textAlign = 'center'; g.fillText('SKY-180', 256, 102); }), rm = new THREE.MeshStandardMaterial({ map: reg, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }); for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.22), rm); d.position.set(s * 0.312, 0.26, 2.95); d.rotation.y = s * (Math.PI / 2 - 0.105); root.add(d); } }
  // ---- wings, struts, tail ----
  const surf: Record<string, THREE.Object3D> = {}, hinge = (n: string, x: number, y: number, z: number, g: THREE.BufferGeometry, m: THREE.Material, rz = 0) => { const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.z = rz; h.rotation.order = 'ZXY'; const k = new THREE.Group(); h.add(k); mesh(g, m, k); root.add(h); surf[n] = k; };
  const wy = 0.97, dih = 1.7 * D, ST = (s: number) => { const a = Math.abs(s), k = Math.max(0, (a - 2.7) / 2.8); return { s, le: -0.56 + k * 0.16, ch: 1.63 - k * 0.5, up: wy + Math.max(0, a - 0.5) * Math.tan(dih) }; };
  for (const s of [-1, 1]) {
    add(white, aero([0, 0.55, 2.7, 5.42].map(x => ST(s * x)), 0, 0.76, 0.12), aero([0, 0.6].map(x => ST(s * x)), 0.76, 1, 0.12), aero([5.36, 5.5].map(x => ST(s * x)), 0.6, 1, 0.12)); add(blue, aero([5.42, 5.5].map(x => ST(s * x)), 0, 0.98, 0.11));
    const part = (n: string, a: number, b: number) => { const p = ST(s * a), o: V = [p.s, p.up, p.le + 0.77 * p.ch]; hinge(n + (s < 0 ? 'L' : 'R'), o[0], o[1], o[2], aero([a, (a + b) / 2, b].map(x => { const q = ST(s * x); return q; }), 0.77, 1, 0.12, false, o), white); };
    part('flap', 0.62, 2.68); part('ail', 2.72, 5.34);
    add(white, rod([s * 0.53, -0.36, 0.0], [s * 2.75, wy - 0.03, 0.02], 0.024, 0.055, 14)); 
    add(white, rod([s * 0.42, -0.5, 0.42], [s * 1.2, -0.92, 0.48], 0.022, 0.05)); add(rubber, at(new THREE.TorusGeometry(0.135, 0.065, 12, 28), s * 1.27, -0.97, 0.48, 0, Math.PI / 2)); add(metal, cyl(0.09, 0.09, 0.1, s * 1.27, -0.97, 0.48, 'x')); add(white, at(new THREE.SphereGeometry(1, 20, 12, 0, 6.3, 0, 1.75), s * 1.27, -0.95, 0.52).applyMatrix4(new THREE.Matrix4()));
    parts.get(white)!.pop(); const spat = new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, 1.8); spat.scale(0.11, 0.2, 0.42); add(white, at(spat, s * 1.27, -0.93, 0.56));
    const tl = (x: number) => ({ s: s * x, le: 4.75 + x * 0.12, ch: 1.12 - x * 0.24, up: 0.36 }); add(white, aero([0.04, 1.68].map(tl), 0, 0.58, 0.09)); const p = tl(0.08), o: V = [p.s, p.up, p.le + 0.59 * p.ch]; hinge('elev' + (s < 0 ? 'L' : 'R'), ...o, aero([0.08, 1.7].map(tl), 0.59, 1, 0.09, false, o), white);
  }
  const fn = (y: number) => ({ s: y, le: 4.35 + (y - 0.45) * 0.72, ch: 1.42 - (y - 0.45) * 0.42, up: 0 }); add(blue, aero([0.45, 1.95].map(fn), 0, 0.62, 0.08, true), aero([{ s: 0.5, le: 3.2, ch: 1.6, up: 0 }, { s: 0.85, le: 4.6, ch: 0.4, up: 0 }], 0, 1, 0.03, true)); { const q = fn(0.5), o: V = [0, q.s, q.le + 0.63 * q.ch]; hinge('rud', ...o, aero([0.5, 1.93].map(fn), 0.63, 1, 0.08, true, o), blue); }
  add(rubber, at(new THREE.TorusGeometry(0.12, 0.055, 12, 28), 0, -0.99, -1.15, 0, Math.PI / 2)); add(metal, rod([0, -0.5, -1.2], [0, -0.99, -1.15], 0.022)); { const sp = new THREE.SphereGeometry(1, 20, 12, 0, 6.3, 0, 1.8); sp.scale(0.095, 0.17, 0.36); add(white, at(sp, 0, -0.95, -1.08)); }
  add(black, box(0.24, 0.1, 0.03, -0.2, 0.0, -2.04), box(0.24, 0.1, 0.03, 0.2, 0.0, -2.04)); add(metal, cyl(0.03, 0.03, 0.25, 0.22, -0.58, -1.5, 'y'));
  // propeller
  const prop = new THREE.Group(); prop.position.set(0, -0.03, -2.1); root.add(prop); mesh(new THREE.ConeGeometry(0.15, 0.3, 28).rotateX(-Math.PI / 2).translate(0, 0, -0.12), blue, prop); const blades = new THREE.Group(); prop.add(blades);
  for (const s of [1, -1]) { const g = new THREE.BoxGeometry(0.11, 0.86, 0.018, 1, 8, 1), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.43, k = y / 0.86, tw = (48 - 32 * k) * D, w = p.getX(i) * (0.6 + 0.9 * Math.sin(Math.min(1, k * 1.1) * 2.6)), d = p.getZ(i); p.setXYZ(i, w * Math.cos(tw) + d * Math.sin(tw), (y + 0.1) * s, (d * Math.cos(tw) - w * Math.sin(tw)) * s); } g.computeVertexNormals(); mesh(g, black, blades); }
  const blurM = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, map: canvasTex(256, 256, g => { const r = g.createRadialGradient(128, 128, 10, 128, 128, 126); r.addColorStop(0, 'rgba(20,20,20,.9)'); r.addColorStop(0.88, 'rgba(40,40,40,.55)'); r.addColorStop(0.9, 'rgba(150,130,60,.6)'); r.addColorStop(0.97, 'rgba(150,130,60,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }) }), blur = new THREE.Mesh(new THREE.CircleGeometry(0.965, 48), blurM); prop.add(blur);

  // ---- cockpit ----
  const PZ = -0.6, TOP = 0.335, cab = new THREE.Group(); root.add(cab);
  add(dark, box(1.0, 0.46, 0.05, 0, TOP - 0.23, PZ - 0.031), box(0.34, 0.36, 0.1, 0.03, -0.28, PZ + 0.01), box(1.0, 0.012, 0.42, 0, TOP - 0.03, PZ - 0.2, -0.13)); { const gs = soft(1.02, 0.03, 0.12, 0.014, 0, TOP + 0.006, PZ + 0.0); add(black, gs); }
  const ix = -0.27, iy = 0.185, inst = buildInstruments(); inst.group.position.set(ix, iy, PZ); cab.add(inst.group);
  const pm = new THREE.MeshStandardMaterial({ roughness: 0.85, map: canvasTex(3000, 1380, g => {                          // panel face: 3 px = 1 mm
    g.fillStyle = '#585e65'; g.fillRect(0, 0, 3000, 1380); for (let i = 0; i < 26000; i++) { g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.06)'; g.fillRect(Math.random() * 3000, Math.random() * 1380, 3, 3); }
    const X = (x: number) => 1500 + x * 3000, Y = (y: number) => (TOP - y) * 3000, t = (s: string, x: number, y: number, z = 20, c = '#e4e8ea', al: CanvasTextAlign = 'center') => { g.fillStyle = c; g.font = `600 ${z}px ${FONT}`; g.textAlign = al; g.fillText(s, X(x), Y(y)); };
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; for (const [a, b, w, h] of [[-0.495, 0.315, 0.525, 0.27], [0.035, 0.315, 0.2, 0.27], [0.24, 0.315, 0.25, 0.27], [-0.495, 0.035, 0.985, 0.13]]) g.strokeRect(X(a), Y(b), w * 3000, h * 3000);
    for (const [a, b] of [[-0.487, 0.305], [0.022, 0.305], [-0.487, 0.055], [0.022, 0.055], [0.25, 0.305], [0.48, 0.305], [0.25, 0.055], [0.48, 0.055]]) { g.fillStyle = '#6a6e72'; g.beginPath(); g.arc(X(a), Y(b), 9, 0, 7); g.fill(); g.strokeStyle = '#222'; g.beginPath(); g.moveTo(X(a) - 6, Y(b) - 6); g.lineTo(X(a) + 6, Y(b) + 6); g.stroke(); }
    t('MASTER', -0.462, 0.02); t('BEACON', -0.412, 0.02); t('LANDING', -0.366, 0.02); t('STROBE', -0.32, 0.02); t('PANEL', -0.274, 0.02); t('MAGNETOS', -0.462, -0.082, 18); t('PARK BRAKE', -0.4, -0.082, 18); t('THROTTLE', 0.0, -0.085); t('MIXTURE', 0.075, -0.085, 20, '#ff9a92'); t('FLAPS', 0.16, 0.022); ['0°', '10°', '20°', '30°'].forEach((s, i) => t(s, 0.192, -0.004 - i * 0.026, 20, i ? '#fff' : '#9fe0b0', 'left'));
    t('SKYLARK 180', 0.365, 0.278, 36); t('MANOEUVRING 105   NEVER EXCEED 163 KT', 0.365, 0.26, 20);
  }) }); const face = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.46), pm); face.position.set(0, TOP - 0.23, PZ - 0.004); face.receiveShadow = true; cab.add(face);
  add(dark, soft(0.22, 0.13, 0.014, 0.012, 0.365, 0.17, PZ + 0.003)); add(metal, soft(0.03, 0.012, 0.012, 0.004, 0.365, 0.215, PZ + 0.014));                                                      // glove box
  // screen: moving map and numbers
  const sc = document.createElement('canvas'); sc.width = 640; sc.height = 840; const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace; add(black, soft(0.186, 0.243, 0.022, 0.01, 0.135, 0.182, PZ + 0.004)); const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.168, 0.2205), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); scr.position.set(0.135, 0.182, PZ + 0.0158); cab.add(scr);
  // coach card above the glareshield (used in the headset, where there is no page text)
  const cc = document.createElement('canvas'); cc.width = 1024; cc.height = 512; const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace; const coach = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: ct, transparent: true, toneMapped: false, depthWrite: false })); coach.position.set(0.2, TOP + 0.15, PZ - 0.04); coach.rotation.set(-0.08, -0.5, 0, 'YXZ'); coach.renderOrder = 6; coach.visible = false; cab.add(coach);
  // compass on the windscreen
  const cg = new THREE.Group(); cg.position.set(0, 0.79, -0.44); cab.add(cg); mesh(soft(0.085, 0.07, 0.07, 0.015), black, cg); add(black, rod([0, 0.82, -0.44], [0, 0.89, -0.4], 0.006)); const cardT = canvasTex(1440, 64, g => { g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, 1440, 64); for (let d = 0; d < 360; d += 5) { const x = 1440 - (d * 4) % 1440; g.fillStyle = '#fff'; for (const o of [0, -1440]) { g.fillRect(x + o - 1.5, 64 - (d % 10 ? 12 : 20), 3, 22); if (d % 30 === 0) { g.font = `700 32px ${FONT}`; g.textAlign = 'center'; g.fillText(d % 90 ? String(d / 10) : 'NESW'[d / 90], x + o, 34); } } } }); cardT.wrapS = THREE.RepeatWrapping; cardT.repeat.x = 0.16; const cw = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.028), new THREE.MeshBasicMaterial({ map: cardT, toneMapped: false })); cw.position.z = 0.0365; cg.add(cw); { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.001, 0.028), new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false })); l.position.z = 0.037; cg.add(l); }

  const controls: Control[] = [], ghost = new THREE.MeshBasicMaterial({ visible: false }), ctl = (id: ControlId, name: string, kind: Control['kind'], obj: THREE.Object3D, w: number, h: number, d: number, p: THREE.Object3D = obj) => { const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ghost); hit.userData.id = id; p.add(hit); controls.push({ id, name, obj, hit, kind }); return hit; };
  // yokes
  const yokes: THREE.Group[] = []; for (const x of [ix, 0.27]) {
    const y = new THREE.Group(); y.position.set(x, 0.045, PZ); cab.add(y); mesh(cyl(0.013, 0.013, 0.36, 0, 0, 0.02, 'z'), metal, y); const w = new THREE.Group(); w.position.z = 0.185; y.add(w); w.name = 'wheel';
    mesh(tube([[-0.118, 0.092, 0.012], [-0.134, 0.055, 0.008], [-0.138, 0.005, 0], [-0.115, -0.035, 0], [-0.06, -0.034, 0], [0, -0.012, 0], [0.06, -0.034, 0], [0.115, -0.035, 0], [0.138, 0.005, 0], [0.134, 0.055, 0.008], [0.118, 0.092, 0.012]], 0.0135, 70), black, w);
    for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(0.0138, 12, 10).translate(s * 0.118, 0.092, 0.012), black, w); mesh(tube([[s * 0.137, 0.0, 0.001], [s * 0.135, 0.05, 0.007], [s * 0.122, 0.084, 0.012]], 0.0165, 16), rubber, w); } mesh(soft(0.085, 0.05, 0.03, 0.014, 0, -0.012, 0.002), black, w); mesh(cyl(0.006, 0.006, 0.008, -0.118, 0.1, 0.0, 'z'), std({ color: 0xd2332a, roughness: 0.5 }), w); yokes.push(y);
  } ctl('yoke', 'Yoke', 'grab', yokes[0].getObjectByName('wheel')!, 0.31, 0.17, 0.06);
  // throttle, mixture
  const push = (x: number, m: THREE.Material, r: number, id: ControlId, name: string) => { const g = new THREE.Group(); g.position.set(x, -0.045, PZ); cab.add(g); mesh(cyl(0.005, 0.005, 0.12, 0, 0, -0.02, 'z'), metal, g); mesh(cyl(r, r * 0.82, 0.026, 0, 0, 0.05, 'z', 24), m, g); mesh(cyl(0.011, 0.011, 0.008, 0, 0, 0.002, 'z'), metal); add(metal, cyl(0.012, 0.012, 0.01, x, -0.045, PZ + 0.001, 'z')); ctl(id, name, 'drag', g, 0.055, 0.055, 0.07).position.z = 0.045; return g; };
  const thr = push(0, black, 0.021, 'throttle', 'Throttle'), mix = push(0.075, std({ color: 0xb3261e, roughness: 0.5 }), 0.016, 'mixture', 'Mixture');
  const flapL = new THREE.Group(); flapL.position.set(0.16, 0, PZ + 0.004); cab.add(flapL); mesh(box(0.008, 0.02, 0.03, 0, 0, 0.012), metal, flapL); mesh(soft(0.05, 0.014, 0.02, 0.006, 0, 0, 0.034), white, flapL); add(black, box(0.01, 0.1, 0.004, 0.16, -0.04, PZ - 0.001)); ctl('flaps', 'Flaps', 'drag', flapL, 0.07, 0.05, 0.06).position.z = 0.03;
  const trimW = new THREE.Group(); trimW.position.set(0.0, -0.21, PZ + 0.075); cab.add(trimW); const wheel = new THREE.Group(); trimW.add(wheel); mesh(cyl(0.062, 0.062, 0.024, 0, 0, 0, 'x', 40), black, wheel); for (let i = 0; i < 24; i++) mesh(box(0.027, 0.004, 0.01, 0, Math.cos(i / 24 * 6.2832) * 0.062, Math.sin(i / 24 * 6.2832) * 0.062, i / 24 * 6.2832), rubber, wheel); mesh(box(0.028, 0.006, 0.008, 0, 0.063, 0), std({ color: 0xffffff }), wheel); ctl('trim', 'Elevator trim', 'drag', trimW, 0.06, 0.15, 0.15);
  const pk = new THREE.Group(); pk.position.set(-0.4, -0.05, PZ); cab.add(pk); mesh(cyl(0.005, 0.005, 0.07, 0, 0, 0, 'z'), metal, pk); mesh(soft(0.05, 0.016, 0.016, 0.007, 0, 0, 0.036), black, pk); ctl('park', 'Parking brake', 'switch', pk, 0.06, 0.04, 0.06).position.z = 0.03;
  const key = new THREE.Group(); key.position.set(-0.462, -0.05, PZ); cab.add(key); mesh(cyl(0.013, 0.013, 0.008, 0, 0, 0.003, 'z'), metal, key); mesh(soft(0.008, 0.032, 0.022, 0.003, 0, 0, 0.018), metal, key); ctl('mags', 'Ignition key', 'switch', key, 0.045, 0.05, 0.05).position.z = 0.02;
  const day = { k: 1 }, lights = { beacon: true, landing: true, strobe: true, panel: true }, sw: [ControlId, string, number, THREE.Object3D][] = []; for (const [id, nm, x, c] of [['master', 'Master switch', -0.462, 0xc0392b], ['beacon', 'Beacon light', -0.412, 0xe8e8e8], ['landing', 'Landing light', -0.366, 0xe8e8e8], ['strobe', 'Strobe lights', -0.32, 0xe8e8e8], ['panel', 'Panel lights', -0.274, 0xe8e8e8]] as const) { add(black, box(0.026, 0.036, 0.004, x, -0.008, PZ - 0.001)); const g = new THREE.Group(); g.position.set(x, -0.008, PZ + 0.002); cab.add(g); mesh(soft(0.018, 0.028, 0.012, 0.003, 0, 0, 0.002), std({ color: c, roughness: 0.6 }), g); ctl(id, nm, 'switch', g, 0.038, 0.05, 0.04); sw.push([id, nm, x, g]); }
  ctl('qnh', 'Altimeter setting', 'drag', inst.knobs.qnh, 0.026, 0.026, 0.026); ctl('bug', 'Heading bug', 'drag', inst.knobs.bug, 0.026, 0.026, 0.026);
  // pedals, seats
  const ped: THREE.Object3D[] = []; for (const x of [ix, 0.27]) for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(x + s * 0.09, -0.36, -0.8); cab.add(g); mesh(soft(0.075, 0.11, 0.014, 0.008, 0, 0, 0, -0.4), metal, g); g.userData.s = s; ped.push(g); }
  for (const [x, z] of [[ix, 0.24], [0.27, 0.24], [-0.24, 1.2], [0.24, 1.2]]) { add(seat, soft(0.44, 0.13, 0.46, 0.05, x, -0.2, z), soft(0.43, 0.6, 0.13, 0.055, x, 0.1, z + 0.27, 0.16), soft(0.24, 0.15, 0.08, 0.035, x, 0.49, z + 0.34, 0.1)); add(metal, box(0.04, 0.2, 0.36, x - 0.15, -0.38, z), box(0.04, 0.2, 0.36, x + 0.15, -0.38, z)); }
  for (const x of [-0.27, 0.27]) add(dark, soft(0.34, 0.13, 0.01, 0.02, x, 0.835, -0.24, 1.25));

  for (const [m, g] of parts) { const o = new THREE.Mesh(mergeGeometries(g), m); o.castShadow = m !== glass; o.receiveShadow = m !== glass; if (m === glass) o.renderOrder = 4; root.add(o); }
  // lights outside
  const lamp = (c: number, x: number, y: number, z: number, r = 0.035) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); root.add(m); return m; };
  lamp(0xff2a1a, -5.52, 1.1, 0.1); lamp(0x22e05a, 5.52, 1.1, 0.1); const beac = lamp(0xff2a1a, 0, 2.0, 5.75, 0.05), str = [lamp(0xffffff, -5.52, 1.1, 0.25, 0.05), lamp(0xffffff, 5.52, 1.1, 0.25, 0.05)];
  const spot = new THREE.SpotLight(0xfff3dc, 0, 160, 0.28, 0.7, 1.2); spot.position.set(-2.4, 0.95, -0.7); spot.target.position.set(-1, -5, -40); root.add(spot, spot.target);
  const fill = new THREE.PointLight(0xfff0dc, 0.5, 2.6, 1.4); fill.position.set(-0.05, 0.8, 0.0); root.add(fill);          // sky light bouncing around the cabin; the panel lamp at night
  let t = 0;
  return {
    root, day, panel: inst, controls, screen: { cv: sc, tex: st }, coach: { cv: cc, tex: ct, mesh: coach }, lights, spot, hide: [blur],
    update(a, dt, env) {
      t += dt; const c = a.ctl; inst.update(a, dt, env); const el = THREE.MathUtils.clamp(c.el, -1, 1);
      for (const y of yokes) { y.position.z = PZ + 0.015 + el * 0.075; y.getObjectByName('wheel')!.rotation.z = -c.ai * 1.25; }
      thr.position.z = PZ + 0.075 * (1 - c.throttle); mix.position.z = PZ + 0.075 * (1 - c.mixture); flapL.position.y = -0.0 - c.flaps / 10 * 0.026; wheel.rotation.x = c.trim * 6; pk.position.z = PZ + (c.park ? 0.045 : 0); pk.rotation.z = c.park ? -0.5 : 0; key.rotation.z = c.starter ? -1.1 : c.mags ? -0.55 : 0.55;
      for (const [id, , , g] of sw) g.rotation.x = (id === 'master' ? c.master : lights[id as 'beacon']) ? -0.28 : 0.28; for (const p of ped) p.position.z = -0.8 - p.userData.s * c.ru * 0.05 * 1;
      const de = -(el + c.trim * 0.45) * 0.38; surf.elevL.rotation.x = surf.elevR.rotation.x = -de; surf.rud.rotation.y = c.ru * 0.32; surf.ailL.rotation.x = -c.ai * -0.3; surf.ailR.rotation.x = -c.ai * 0.3; surf.flapL.rotation.x = surf.flapR.rotation.x = a.flap * D;
      prop.rotation.z -= a.rpm / 60 * Math.PI * 2 * dt; const fast = THREE.MathUtils.clamp((a.rpm - 250) / 500, 0, 1); blades.visible = fast < 0.95; blur.visible = fast > 0.1; blurM.opacity = 0.16 * fast;
      cardT.offset.x = 1 - a.euler.hdg / (Math.PI * 2) - 0.08; const on = c.master; fill.intensity = day.k > 0.6 ? (on && lights.panel ? 0.42 : 0.03) : day.k > 0.2 ? 0.75 : 1.5; beac.visible = on && lights.beacon && t % 1.2 < 0.15; for (const s of str) s.visible = on && lights.strobe && (t % 1.1 < 0.05 || (t % 1.1 > 0.14 && t % 1.1 < 0.19)); spot.intensity = on && lights.landing ? 900 * day.k : 0;
    }
  };
}
