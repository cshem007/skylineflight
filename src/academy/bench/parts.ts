import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The parts of a small racing drone, in metres. Front is -Z. Built from simple shapes, about 1.4 times real size so that they are easy to pick up.
export type PartType = 'motor' | 'esc' | 'fc' | 'rx' | 'cam' | 'top' | 'prop' | 'battery';
/** Which way a motor turns, seen from above: 1 = clockwise. Order: front left, front right, back left, back right (the usual "props in" set-up). */
export const SPIN = [1, -1, -1, 1] as const;
export const ARM = 0.105, CORNER: [number, number][] = [[-ARM, -ARM], [ARM, -ARM], [-ARM, ARM], [ARM, ARM]];
export const NAMES = ['front left', 'front right', 'back left', 'back right'];

const mat = (color: number, metalness = 0.1, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
export const M = { carbon: mat(0x48525d, 0.1, 0.5), edge: mat(0x3b434c, 0.3, 0.5), steel: mat(0xb9c1c9, 0.8, 0.3), dark: mat(0x15181c, 0.4, 0.5), red: mat(0xd0432a, 0.5, 0.35), pcb: mat(0x15573a, 0.1, 0.55), pcb2: mat(0x1d2b63, 0.1, 0.55), gold: mat(0xd9a63a, 0.8, 0.3), black: mat(0x2b3036, 0.1, 0.4), glass: mat(0x20304a, 0.6, 0.1), wire: mat(0xc22a20, 0, 0.7), pack: mat(0x3a4049, 0, 0.8) };
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
const cyl = (r: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, r2 = r, n = 28) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, h, n), m); o.position.set(x, y, z); return o; };
/** A picture on a small flat plate, lying on top of something. */
export function decal(w: number, d: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * d / w); draw(c.getContext('2d')!, c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); m.rotation.x = -Math.PI / 2; return m;
}
/** An arrow going round: dir 1 = clockwise from above. */
const around = (g: CanvasRenderingContext2D, W: number, dir: number, color: string, r = 0.36, lw = 0.09) => {
  const c = W / 2, R = W * r, a0 = -Math.PI * 0.85, a1 = Math.PI * 0.55; g.strokeStyle = g.fillStyle = color; g.lineWidth = W * lw; g.lineCap = 'butt'; g.beginPath(); g.arc(c, c, R, a0, a1); g.stroke();
  const a = dir > 0 ? a1 : a0, s = dir > 0 ? 1 : -1, x = c + Math.cos(a) * R, y = c + Math.sin(a) * R, tx = -Math.sin(a) * s, ty = Math.cos(a) * s, k = W * lw * 1.5; g.beginPath(); g.moveTo(x + tx * k * 1.9, y + ty * k * 1.9); g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); g.lineTo(x - Math.cos(a) * k, y - Math.sin(a) * k); g.fill();
};
const word = (g: CanvasRenderingContext2D, t: string, x: number, y: number, s: number, c: string) => { g.font = `700 ${s}px "Space Grotesk", system-ui, sans-serif`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); };

/** Pieces of one material become one mesh: a part is drawn in two or three steps instead of fifteen. Named pieces and decals stay apart. */
function join(g: THREE.Group) {
  const by = new Map<THREE.Material, THREE.Mesh[]>(); for (const o of g.children as THREE.Mesh[]) if (o.isMesh && !o.children.length && !o.name && (o.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) by.set(o.material as THREE.Material, [...by.get(o.material as THREE.Material) ?? [], o]);
  for (const [m, l] of by) { if (l.length < 2) continue; const q = mergeGeometries(l.map(o => { o.updateMatrix(); return o.geometry.applyMatrix4(o.matrix); })); if (!q) continue; g.remove(...l); for (const o of l) o.geometry.dispose(); g.add(new THREE.Mesh(q, m)); }
  return g;
}

export function frame() {
  const g = new THREE.Group(); g.add(box(0.075, 0.006, 0.15, M.carbon));
  CORNER.forEach(([x, z], i) => { const l = Math.hypot(x, z), a = box(0.032, 0.007, l * 2 - 0.02, M.carbon); if (i === 1 || i === 0) { a.rotation.y = Math.atan2(x, z); g.add(a); } g.add(cyl(0.027, 0.008, M.carbon, x, 0, z)); const f = cyl(0.005, 0.02, M.black, x, -0.014, z, 0.007, 12); g.add(f); const d = decal(0.034, 0.034, (q, W) => around(q, W, SPIN[i], '#ffffff', 0.33, 0.12)); d.position.set(x * 0.62, 0.0045, z * 0.62); g.add(d); });
  const f = decal(0.05, 0.022, (q, W, H) => { word(q, 'FRONT ▲', W / 2, H / 2, 52, '#ffb020'); }); f.position.set(0, 0.0042, -0.062); g.add(f); return join(g);
}
export function part(t: PartType, v = 0): THREE.Group {
  const g = new THREE.Group();
  if (t === 'motor') { g.add(cyl(0.021, 0.006, M.dark, 0, 0.003), cyl(0.0205, 0.014, M.red, 0, 0.014, 0, 0.0205), cyl(0.0205, 0.003, M.steel, 0, 0.0225, 0, 0.017), cyl(0.0035, 0.018, M.steel, 0, 0.031, 0, 0.0035, 12)); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, c = box(0.004, 0.009, 0.0015, M.dark, Math.cos(a) * 0.0206, 0.014, Math.sin(a) * 0.0206); c.rotation.y = -a + Math.PI / 2; g.add(c); } }
  else if (t === 'esc') { g.add(box(0.056, 0.003, 0.056, M.pcb2, 0, 0.0015)); for (let i = 0; i < 8; i++) g.add(box(0.008, 0.003, 0.008, M.black, -0.018 + (i % 4) * 0.012, 0.0045, i < 4 ? -0.014 : 0.012)); for (const [x, z] of CORNER) g.add(box(0.008, 0.001, 0.005, M.gold, Math.sign(x) * 0.022, 0.0035, Math.sign(z) * 0.022)); const w1 = cyl(0.0025, 0.03, M.wire, -0.005, 0.003, 0.04, 0.0025, 10), w2 = cyl(0.0025, 0.03, M.black, 0.005, 0.003, 0.04, 0.0025, 10); w1.rotation.x = w2.rotation.x = Math.PI / 2; g.add(w1, w2, box(0.018, 0.009, 0.014, M.gold, 0, 0.004, 0.058)); const d = decal(0.022, 0.009, (q, W, H) => word(q, 'ESC', W / 2, H / 2, 90, '#dfe8ff')); d.position.y = 0.0034; g.add(d); }
  else if (t === 'fc') { g.add(box(0.05, 0.003, 0.05, M.pcb, 0, 0.0015), box(0.012, 0.003, 0.012, M.black, 0, 0.0045, 0.014), box(0.008, 0.004, 0.006, M.steel, -0.018, 0.005, 0.016)); for (const [x, z] of CORNER) g.add(cyl(0.003, 0.002, M.gold, Math.sign(x) * 0.02, 0.003, Math.sign(z) * 0.02, 0.003, 12)); const d = decal(0.03, 0.03, (q, W) => { q.fillStyle = '#fff'; q.beginPath(); q.moveTo(W / 2, 10); q.lineTo(W * 0.86, W * 0.5); q.lineTo(W * 0.63, W * 0.5); q.lineTo(W * 0.63, W * 0.94); q.lineTo(W * 0.37, W * 0.94); q.lineTo(W * 0.37, W * 0.5); q.lineTo(W * 0.14, W * 0.5); q.fill(); }); d.position.set(0, 0.0036, -0.008); g.add(d); }
  else if (t === 'rx') { g.add(box(0.022, 0.004, 0.016, M.pcb2, 0, 0.002), box(0.008, 0.003, 0.008, M.steel, 0, 0.005)); for (const s of [-1, 1]) { const w = cyl(0.0014, 0.05, M.black, s * 0.02, 0.012, 0.018, 0.0014, 8); w.rotation.set(0.9, 0, -s * 0.7); g.add(w); } }
  else if (t === 'cam') { g.add(box(0.026, 0.026, 0.02, M.black, 0, 0.013)); const l = cyl(0.01, 0.012, M.dark, 0, 0.013, -0.015, 0.0085), e = cyl(0.0075, 0.002, M.glass, 0, 0.013, -0.0215); l.rotation.x = e.rotation.x = -Math.PI / 2; g.add(l, e); }
  else if (t === 'top') { g.add(box(0.062, 0.004, 0.14, M.carbon, 0, 0.037), box(0.05, 0.001, 0.03, M.edge, 0, 0.0395, -0.045)); for (const x of [-1, 1]) for (const z of [-0.058, 0.058]) g.add(cyl(0.004, 0.034, M.red, x * 0.024, 0.018, z, 0.004, 12)); }
  else if (t === 'battery') { const six = v === 6; g.add(box(0.042, six ? 0.046 : 0.032, 0.096, M.pack, 0, six ? 0.023 : 0.016)); const w = cyl(0.003, 0.034, M.wire, -0.006, 0.02, 0.06, 0.003, 10), w2 = cyl(0.003, 0.034, M.black, 0.006, 0.02, 0.06, 0.003, 10); w.rotation.x = w2.rotation.x = Math.PI / 2 - 0.3; g.add(w, w2, box(0.02, 0.01, 0.015, M.gold, 0, 0.014, 0.078));
    const d = decal(0.04, 0.09, (q, W, H) => { q.fillStyle = six ? '#e0482c' : '#1f8fc4'; q.fillRect(0, 0, W, H); word(q, `${v}S`, W / 2, H * 0.3, 150, '#fff'); word(q, six ? '22.2 V' : '14.8 V', W / 2, H * 0.6, 66, '#fff'); word(q, `${v} cells`, W / 2, H * 0.76, 50, 'rgba(255,255,255,.85)'); }); d.position.y = six ? 0.0465 : 0.0325; g.add(d); }
  else { // propeller: three twisted blades, the leading edge on the side it turns to
    const c = mat(v > 0 ? 0xff8a1f : 0x35b5e6, 0, 0.45); c.transparent = true; c.opacity = 0.92; c.side = THREE.DoubleSide; g.add(cyl(0.0085, 0.008, c, 0, 0.004, 0, 0.0075));
    for (let i = 0; i < 3; i++) { const s = new THREE.Shape(); s.moveTo(0.004, -0.004); s.quadraticCurveTo(0.03, -0.013, 0.063, -0.004); s.lineTo(0.063, 0.004); s.quadraticCurveTo(0.03, 0.007, 0.004, 0.004); const b = new THREE.Mesh(new THREE.ShapeGeometry(s), c); b.rotation.set(-Math.PI / 2 - v * 0.35, 0, 0); const h = new THREE.Group(); h.add(b); h.rotation.y = i * Math.PI * 2 / 3; h.position.y = 0.004; if (v < 0) b.scale.y = -1; g.add(h); }
    const d = decal(0.036, 0.036, (q, W) => { q.fillStyle = 'rgba(8,18,26,.78)'; q.beginPath(); q.arc(W / 2, W / 2, W / 2, 0, 7); q.fill(); around(q, W, v, '#ffffff', 0.32, 0.12); }); d.position.y = 0.0095; d.name = 'arrow'; g.add(d);
  }
  return join(g);
}
