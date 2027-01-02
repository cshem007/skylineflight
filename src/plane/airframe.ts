import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sharp } from '../sharp';
import { canvasTex, grain, type Control, type ControlId } from './model';

// Workbench for building an aircraft: geometry is collected per material and merged at the end, so a whole aircraft is a few dozen draw calls.
export const FONT = '"Space Grotesk", system-ui, sans-serif', MONO = '"JetBrains Mono", ui-monospace, monospace';
export const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const clean = (q: THREE.BufferGeometry) => { const k = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(k.attributes)) if (!['position', 'normal', 'uv'].includes(n)) k.deleteAttribute(n); return k; };
/** New texture coordinates from the place on the aircraft. */
export function wrapUv<T extends THREE.BufferGeometry>(g: T, f: (x: number, y: number, z: number) => [number, number]): T { const p = g.getAttribute('position'), uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) uv.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; }
export const screen = (w: number, h: number, clear = false) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; return { cv, tex, g: cv.getContext('2d')!, m: sharp(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false, transparent: clear, depthWrite: !clear })) as THREE.MeshBasicMaterial }; };

export class Airframe {
  root = new THREE.Group(); controls: Control[] = []; private bins = new Map<THREE.Object3D, Map<THREE.Material, THREE.BufferGeometry[]>>(); private ghost = new THREE.MeshBasicMaterial({ visible: false }); private open = new Set<THREE.Material>(); surf: Record<string, THREE.Object3D> = {};
  metal = std({ color: 0xb8bcc0, roughness: 0.32, metalness: 0.85 }); black = std({ color: 0x1a1c1f, roughness: 0.55 }); rubber = std({ color: 0x121212, roughness: 0.9 }); dark = std({ color: 0xffffff, roughness: 0.85, map: canvasTex(128, 128, grain([66, 71, 78], 14), 1) });
  glass = std({ color: 0xbfd6e4, transparent: true, opacity: 0.07, roughness: 0.04, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
  constructor() { this.open.add(this.glass); }
  group(x = 0, y = 0, z = 0, p: THREE.Object3D = this.root) { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; }
  add(p: THREE.Object3D, m: THREE.Material, ...g: THREE.BufferGeometry[]) { const b = this.bins.get(p) ?? new Map<THREE.Material, THREE.BufferGeometry[]>(); this.bins.set(p, b); b.set(m, [...(b.get(m) ?? []), ...g.map(clean)]); }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; p.add(o); return o; }
  /** A moving surface: geometry is given relative to the hinge point o. */
  hinge(n: string, o: [number, number, number], g: THREE.BufferGeometry, m: THREE.Material, ry = 0, rz = 0, p: THREE.Object3D = this.root) { const h = this.group(...o, p); h.rotation.set(0, ry, rz); const k = new THREE.Group(); h.add(k); this.add(k, m, g); this.surf[n] = k; return k; }
  ctl(id: ControlId, name: string, kind: Control['kind'], obj: THREE.Object3D, w: number, h: number, d: number, at: [number, number, number] = [0, 0, 0], grip?: Control['grip']) { const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.ghost); hit.userData.id = id; hit.position.set(...at); obj.add(hit); this.controls.push({ id, name, obj, hit, kind, grip }); }
  lamp(c: number, x: number, y: number, z: number, r = 0.05, p: THREE.Object3D = this.root) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); p.add(m); return m; }
  plate(w: number, h: number, x: number, y: number, z: number, m: THREE.Material, p: THREE.Object3D = this.root, rx = 0) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.x = rx; p.add(o); return o; }
  /** Panel switches for the lights. Returns an updater. */
  switches(p: THREE.Object3D, x0: number, y: number, z: number, step: number, lights: Record<'beacon' | 'landing' | 'strobe' | 'panel', boolean>) { const white = std({ color: 0xe8e8e8, roughness: 0.6 }), L = (['beacon', 'landing', 'strobe', 'panel'] as const).map((id, i) => { const g = this.group(x0 + i * step, y, z + 0.002, p); this.add(p, this.black, new THREE.BoxGeometry(0.022, 0.03, 0.004).translate(x0 + i * step, y, z)); this.mesh(new THREE.BoxGeometry(0.014, 0.022, 0.01), white, g); this.ctl(id, ['Beacon light', 'Landing light', 'Strobe lights', 'Panel lights'][i], 'switch', g, step * 0.9, 0.042, 0.04); return [id, g] as const; }); return () => { for (const [id, g] of L) g.rotation.x = lights[id] ? -0.3 : 0.3; }; }
  finish() { for (const [p, b] of this.bins) for (const [m, g] of b) { const o = new THREE.Mesh(mergeGeometries(g), m); o.castShadow = o.receiveShadow = !this.open.has(m); if (this.open.has(m)) o.renderOrder = 4; p.add(o); } this.bins.clear(); }
}

/** The card with the coach's words, for the headset. */
export function coachCard(x: number, y: number, z: number, ry: number, p: THREE.Object3D, k = 1) { const s = screen(1024, 512, true), mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * k, 0.25 * k), s.m); mesh.position.set(x, y, z); mesh.rotation.set(-0.08, ry, 0, 'YXZ'); mesh.renderOrder = 6; mesh.visible = false; p.add(mesh); return { cv: s.cv, tex: s.tex, mesh }; }

/** A person in a flight suit, sitting, seen from outside: x, seat height, z, with a helmet. */
export function sitter(f: Airframe, x: number, y: number, z: number, suit: number, helmet: number, visor = true) {
  const g = f.group(); g.visible = false; const coat = std({ color: suit, roughness: 0.9 }), hat = std({ color: helmet, roughness: 0.35 }), skin = std({ color: 0xb98362, roughness: 0.7 }), ball = (r: number, a: number, b: number, c: number, dx: number, dy: number, dz: number) => { const q = new THREE.SphereGeometry(r, 18, 12); q.scale(a, b, c); return q.translate(x + dx, y + dy, z + dz); };
  f.add(g, coat, ball(0.2, 0.95, 1.4, 0.62, 0, -0.36, 0.05), ball(0.2, 1.08, 0.55, 0.6, 0, -0.19, 0.05)); f.add(g, skin, ball(0.1, 0.8, 1.1, 0.95, 0, 0, 0)); f.add(g, hat, ball(0.135, 0.92, 0.98, 1.05, 0, 0.035, 0.015)); if (visor) f.add(g, f.black, ball(0.13, 0.86, 0.5, 0.9, 0, 0.03, -0.035));
  for (const s of [-1, 1]) { const arm = (a: [number, number, number], b: [number, number, number], r: number) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), l = p.distanceTo(q), c = new THREE.CapsuleGeometry(r, l, 4, 10); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())); return c.translate((a[0] + b[0]) / 2 + x, (a[1] + b[1]) / 2 + y, (a[2] + b[2]) / 2 + z); }; f.add(g, coat, arm([s * 0.19, -0.18, 0.05], [s * 0.26, -0.42, -0.08], 0.05), arm([s * 0.26, -0.42, -0.08], [s * 0.22, -0.45, -0.3], 0.042), arm([s * 0.09, -0.6, 0], [s * 0.12, -0.56, -0.42], 0.075)); }
  return g;
}
