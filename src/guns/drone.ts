import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hull, rbox } from '../models';

// The battle drones. Big and simple on purpose: you have to read them in a split second from 40 metres away. 5 draw calls each.

export const LOOKS = [
  { name: 'Hornet', ducts: [[-0.86, -0.62, 0.43], [0.86, -0.62, 0.43], [-0.8, 0.66, 0.43], [0.8, 0.66, 0.43]], w: 0.3, h: 0.23, l: 1.02, fins: 2 },
  { name: 'Manta', ducts: [[-1.02, -0.16, 0.56], [1.02, -0.16, 0.56], [-0.42, 0.95, 0.3], [0.42, 0.95, 0.3]], w: 0.42, h: 0.18, l: 0.96, fins: 1 },
  { name: 'Anvil', ducts: [[-0.98, -0.66, 0.36], [0.98, -0.66, 0.36], [-1.08, 0.06, 0.36], [1.08, 0.06, 0.36], [-0.94, 0.76, 0.36], [0.94, 0.76, 0.36]], w: 0.4, h: 0.27, l: 0.9, fins: 0 }
] as const;
let blur: THREE.Texture | null = null;
function blurTex() { if (blur) return blur; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.translate(64, 64); for (let i = 0; i < 3; i++) { g.rotate(Math.PI * 2 / 3); for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(205,215,225,${0.02 + k * 0.0011})`; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 62, -k * 0.035, 0.1 + k * 0.012); g.fill(); } } g.strokeStyle = 'rgba(235,240,245,.25)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 60, 0, 7); g.stroke(); return blur = new THREE.CanvasTexture(c); }

export interface Body { root: THREE.Group; /** Tilts and rolls inside root. */ tilt: THREE.Group; guns: THREE.Object3D; discs: THREE.Object3D[]; muzzles: THREE.Object3D[]; paint: THREE.MeshStandardMaterial; glow: THREE.MeshBasicMaterial; color: THREE.Color }
export function buildBody(look: number, color: string, env: THREE.Texture): Body {
  const K = LOOKS[look], dark: THREE.BufferGeometry[] = [], paint: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [], gun: THREE.BufferGeometry[] = [];
  const put = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, p: [number, number, number], shade = 0.06, r: [number, number, number] = [0, 0, 0]) => { const q = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); q.rotateX(r[0]).rotateY(r[1]).rotateZ(r[2]).translate(...p); const n = q.getAttribute('position').count; q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(shade), 3)); list.push(q); };
  const { w, h, l } = K;
  // body: a dark keel, a painted shell, a glass nose with one glowing slit
  put(dark, hull([[-l, w * 0.25, h * 0.35, -0.04, 2.6], [-l * 0.6, w * 0.86, h * 0.8, -0.05, 3], [0, w, h, -0.06, 3.4], [l * 0.65, w * 0.8, h * 0.8, -0.03, 3], [l, w * 0.5, h * 0.45, 0, 3]], 20, 2), [0, 0, 0], 0.035);
  put(paint, hull([[-l * 0.52, w * 0.5, h * 0.3, h * 0.45, 2.6], [-l * 0.2, w * 0.92, h * 0.5, h * 0.52, 3], [l * 0.35, w * 0.94, h * 0.5, h * 0.52, 3], [l * 0.98, w * 0.42, h * 0.28, h * 0.42, 3]], 20, 2), [0, 0, 0], 1);
  put(light, rbox(w * 1.15, 0.045, 0.05, 0.02, 1), [0, h * 0.14, -l * 0.84]); put(light, rbox(w * 0.9, 0.05, 0.04, 0.02, 1), [0, h * 0.2, l * 1.0]);
  for (let i = 0; i < 3; i++) put(dark, rbox(w * 0.9, 0.02, 0.07, 0.008, 1), [0, h * 1.02, l * (0.1 + i * 0.2)], 0.02);
  for (let i = 0; i < K.fins; i++) { const s = K.fins === 1 ? 0 : i ? 1 : -1; put(paint, rbox(0.035, 0.44, 0.34, 0.015, 1), [s * w * 0.62, h + 0.24, l * 0.72], 1, [-0.35, 0, -s * 0.3]); put(light, rbox(0.045, 0.05, 0.2, 0.015, 1), [s * (w * 0.62 + 0.065), h + 0.45, l * 0.8], 1, [-0.35, 0, -s * 0.3]); }
  const discs: THREE.Object3D[] = [], dg = [] as THREE.BufferGeometry[];
  for (const [x, z, r] of K.ducts) {
    const a = Math.atan2(x, z), len = Math.hypot(x, z * 0.8) - r * 0.6, ring = new THREE.LatheGeometry([[r, -0.1], [r + 0.075, -0.07], [r + 0.085, 0.03], [r + 0.05, 0.1], [r, 0.1], [r - 0.01, 0], [r, -0.1]].map(p => new THREE.Vector2(...p as [number, number])), 28);
    put(dark, ring, [x, 0.04, z], 0.05); put(light, new THREE.TorusGeometry(r + 0.083, 0.017, 5, 32).rotateX(Math.PI / 2), [x, 0.06, z]); put(paint, new THREE.LatheGeometry([[r + 0.09, 0.0], [r + 0.096, -0.045], [r + 0.082, -0.075]].map(p => new THREE.Vector2(...p as [number, number])), 28), [x, 0.04, z], 0.8);
    put(dark, rbox(0.14, 0.1, len, 0.04, 1), [x * 0.42, 0, z * 0.5], 0.07, [0, a, 0]); put(paint, rbox(0.09, 0.03, len * 0.8, 0.01, 1), [x * 0.45, 0.065, z * 0.52], 0.9, [0, a, 0]);
    put(dark, new THREE.CylinderGeometry(0.075, 0.095, 0.17, 12), [x, 0.02, z], 0.12); for (let i = 0; i < 3; i++) put(dark, rbox(r * 2, 0.03, 0.04, 0.01, 1), [x, -0.055, z], 0.06, [0, i * 1.047, 0]);
    dg.push(new THREE.PlaneGeometry(r * 1.98, r * 1.98).rotateX(-Math.PI / 2).translate(x, 0.07, z));
  }
  // guns on a cradle of their own, so they follow what you aim at
  const gx = w + 0.16; for (const s of [-1, 1]) { put(gun, rbox(0.15, 0.17, 0.66, 0.05, 2), [s * gx, 0, -0.05], 0.09); put(gun, new THREE.CylinderGeometry(0.042, 0.048, 0.62, 10).rotateX(Math.PI / 2), [s * gx, 0.005, -0.62], 0.16); put(gun, new THREE.CylinderGeometry(0.066, 0.066, 0.13, 10).rotateX(Math.PI / 2), [s * gx, 0.005, -0.92], 0.05); put(gun, rbox(0.1, 0.06, 0.1, 0.02, 1), [s * (gx - 0.1), 0.05, 0.02], 0.05); }
  const C = new THREE.Color(color), base = { envMap: env, envMapIntensity: 0.9 }, mDark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55, ...base }), mPaint = new THREE.MeshStandardMaterial({ color: C.clone().lerp(new THREE.Color(0xffffff), 0.04), vertexColors: true, roughness: 0.34, metalness: 0.12, ...base }), mGlow = new THREE.MeshBasicMaterial({ color: C.clone().multiplyScalar(2.2), toneMapped: false });
  const root = new THREE.Group(), tilt = new THREE.Group(), guns = new THREE.Group(), M = (l: THREE.BufferGeometry[], m: THREE.Material, into: THREE.Object3D) => { const o = new THREE.Mesh(mergeGeometries(l), m); o.castShadow = true; into.add(o); return o; };
  root.add(tilt); M(dark, mDark, tilt); M(paint, mPaint, tilt); M(light, mGlow, tilt).castShadow = false; guns.position.set(0, -h * 0.55, -0.08); M(gun, mDark, guns); tilt.add(guns);
  const disc = new THREE.Mesh(mergeGeometries(dg), new THREE.MeshBasicMaterial({ map: blurTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide })); disc.renderOrder = 2; tilt.add(disc); discs.push(disc);
  const muzzles = [-1, 1].map(s => { const o = new THREE.Object3D(); o.position.set(s * gx, 0.005, -1); guns.add(o); return o; });
  return { root, tilt, guns, discs, muzzles, paint: mPaint, glow: mGlow, color: C };
}
