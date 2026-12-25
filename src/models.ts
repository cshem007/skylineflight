import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Procedural drone models in real-world metres, shared by the cockpit, the briefing, the flight and the Academy.
// Every fixed part is merged per material, so a whole drone is about 10 draw calls plus its propellers.
const GREEN = 0x5be38c, RED = 0xff4d4d, CYAN = 0x3fd0ff;
export type V3 = [number, number, number];
export const plastic = (color: number, rough = 0.42, coat = 0.5) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.05, clearcoat: coat, clearcoatRoughness: 0.3 });
const glow = (c: number, k = 1.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });
export const rbox = (w: number, h: number, d: number, r: number, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };

const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let shared: ReturnType<typeof makeShared> | null = null;
function makeShared() {
  const weave = canvasTex(64, 64, g => { g.fillStyle = '#15181b'; g.fillRect(0, 0, 64, 64); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 4 < 2 ? '#24292e' : '#101214'; g.fillRect(x * 8, y * 8, 8, 8); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x * 8, y * 8, (x + y) % 4 < 2 ? 8 : 2, 2); } });
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(6, 6);
  return {
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa3ab, metalness: 0.95, roughness: 0.26 }),
    gun: new THREE.MeshStandardMaterial({ color: 0x3b4148, metalness: 0.9, roughness: 0.3 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc87a3a, metalness: 0.9, roughness: 0.38 }),
    dark: plastic(0x14171a, 0.55, 0.2), black: new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.95 }),
    carbon: new THREE.MeshPhysicalMaterial({ map: weave, roughness: 0.45, clearcoat: 0.9, clearcoatRoughness: 0.12 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x07090f, metalness: 0.7, roughness: 0.03, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [180, 420] }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a1218, metalness: 0.2, roughness: 0.06, clearcoat: 1 }),
    screw: new THREE.MeshStandardMaterial({ color: 0x5d666e, metalness: 1, roughness: 0.35 }),
    green: glow(GREEN), red: glow(RED), white: glow(0xffffff, 1.2), amber: glow(0xffb020)
  };
}
export const mats = () => shared ??= makeShared();
/** Sky reflections for one flying drone (it gets its own copies of the materials, so the cockpit and briefing keep their room light). */
export function setReflections(m: THREE.Object3D, tex: THREE.Texture | null, intensity = 1) {
  const own: Map<THREE.Material, THREE.Material> = m.userData.ownMats ??= new Map();
  m.traverse(o => { const q = o as THREE.Mesh; if (!q.isMesh || !(q.material instanceof THREE.MeshStandardMaterial)) return;
    if (![...own.values()].includes(q.material)) { let c = own.get(q.material); if (!c) own.set(q.material, c = q.material.clone()); q.material = c; }
    const s = q.material as THREE.MeshStandardMaterial; s.envMap = tex; s.envMapIntensity = intensity; });
}

/** Collects geometry per material, then merges it into one mesh per material. */
export class Kit {
  private bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.applyMatrix4(this.m.compose(new THREE.Vector3(...p), this.q.setFromEuler(this.e.set(...r)), new THREE.Vector3(...s)));
    (this.bins.get(mat) ?? this.bins.set(mat, []).get(mat)!).push(g); return this;
  }
  /** A part along a line a → b (its geometry points along +Z, centred). */
  along(geo: THREE.BufferGeometry, mat: THREE.Material, a: V3, b: V3) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), o = new THREE.Object3D(); o.position.copy(A).add(B).multiplyScalar(0.5); o.lookAt(B); const e = o.rotation;
    return this.add(geo, mat, o.position.toArray() as V3, [e.x, e.y, e.z]);
  }
  build(into: THREE.Object3D) { for (const [mat, list] of this.bins) { const g = mergeGeometries(list, false)!; list.forEach(x => x.dispose()); const o = new THREE.Mesh(g, mat); o.castShadow = true; into.add(o); } }
}

/** Sculpted body: superellipse cross-sections lofted along Z. Section = [z, half width, half height, centre y, squareness]. */
export function hull(sec: [number, number, number, number, number][], N = 44, sm = 4) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], sub: typeof sec = [];
  for (let i = 0; i < sec.length - 1; i++) for (let k = 0; k < sm; k++) { // smooth between sections (Catmull-Rom)
    const p0 = sec[Math.max(0, i - 1)], p1 = sec[i], p2 = sec[i + 1], p3 = sec[Math.min(sec.length - 1, i + 2)], t = k / sm;
    const lin = (j: number) => p1[j] + (p2[j] - p1[j]) * t;
    const crv = (j: number) => Math.max(0.0002, 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t));
    sub.push([lin(0), crv(1), crv(2), lin(3), lin(4)]);
  }
  sub.push(sec[sec.length - 1]);
  sub.forEach(([z, w, h, y, n], i) => { for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 2 / n; pos.push(Math.sign(c) * Math.pow(Math.abs(c), e) * w, y + Math.sign(s) * Math.pow(Math.abs(s), e) * h, z); uv.push(k / N, i / sub.length); } });
  const W = N + 1; for (let i = 0; i < sub.length - 1; i++) for (let k = 0; k < N; k++) { const a = i * W + k, b = a + W; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const end of [0, sub.length - 1]) { const c = pos.length / 3, [z, , , y] = sub[end]; pos.push(0, y, z); uv.push(0.5, 0.5); for (let k = 0; k < N; k++) end ? idx.push(c, end * W + k, end * W + k + 1) : idx.push(c, k + 1, k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal; for (let i = 0; i < sub.length; i++) { const a = i * W, b = a + N, v = new THREE.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize(); nr.setXYZ(a, v.x, v.y, v.z); nr.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
/** Tapered arm / strut along Z (length L), w × h at the root, k = tip scale. */
export const strut = (L: number, w: number, h: number, k = 0.75, n = 2.8) => hull([[-L / 2, w / 2, h / 2, 0, n], [0, w / 2 * (1 + k) / 2, h / 2 * (1 + k) / 2, 0, n], [L / 2, w / 2 * k, h / 2 * k, 0, n]], 14, 1);
export const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** One propeller blade: real twist (steep at the root, flat at the tip), swept, thin airfoil. dir = spin direction. */
function bladeGeo(r: number, chord: number, dir: number) {
  const S = 16, C = 6, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const side of [1, -1]) for (let i = 0; i <= S; i++) {
    const t = i / S, x = r * (0.1 + 0.9 * t), c = chord * (0.45 + 1.5 * t - 1.35 * t * t) * (t > 0.93 ? 1 - (t - 0.93) * 8 : 1), tw = THREE.MathUtils.degToRad(27 - 18 * t) * dir, sweep = -chord * 0.35 * t * t * dir;
    for (let j = 0; j <= C; j++) { const u = j / C - 0.4, th = c * 0.09 * Math.sqrt(Math.max(0, 1 - Math.pow((j / C - 0.42) / 0.6, 2))) * side * (1.2 - t), z0 = u * c; pos.push(x, th + z0 * Math.sin(tw) + t * t * r * 0.02, z0 * Math.cos(tw) + sweep); uv.push(t, j / C); }
  }
  const W = C + 1, off = (S + 1) * W; for (let i = 0; i < S; i++) for (let j = 0; j < C; j++) { const a = i * W + j, b = a + W; idx.push(a, a + 1, b, b, a + 1, b + 1); idx.push(off + a, off + b, off + a + 1, off + b, off + b + 1, off + a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const blurTex = () => blurT ??= canvasTex(256, 256, g => { const gr = g.createRadialGradient(128, 128, 10, 128, 128, 127); gr.addColorStop(0, 'rgba(255,255,255,.15)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(0.93, 'rgba(255,255,255,.9)'); gr.addColorStop(0.97, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); });
let blurT: THREE.CanvasTexture | null = null;
const bladeMats = new Map<number, THREE.MeshPhysicalMaterial>();
export function prop(r: number, blades: number, dir: number, color = 0x15181b, tip = 0, folding = false) {
  const M = mats(), g = new THREE.Group(), k = new Kit();
  let bm = bladeMats.get(color); if (!bm) { bm = plastic(color, 0.38, 0.6); bm.side = THREE.DoubleSide; bladeMats.set(color, bm); }
  const bg = bladeGeo(r, r * (blades > 2 ? 0.3 : 0.24), dir);
  for (let i = 0; i < blades; i++) { const a = i / blades * Math.PI * 2; k.add(bg, bm, [0, 0, 0], [0, a, 0]); if (tip) k.add(rbox(r * 0.05, r * 0.012, r * 0.1, 0.0004, 1), tip === 1 ? M.amber : M.metal, [Math.cos(a) * r * 0.955, r * 0.022, -Math.sin(a) * r * 0.955], [0, a, 0]); }
  k.add(lathe([[0, r * 0.075], [r * 0.07, r * 0.07], [r * 0.12, r * 0.03], [r * 0.125, -r * 0.05], [0, -r * 0.05]], 28), M.dark);
  k.add(new THREE.CylinderGeometry(r * 0.045, r * 0.045, r * 0.03, 6), M.metal, [0, r * 0.085, 0]);
  if (folding) for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(r * 0.055, r * 0.055, r * 0.07, 16), M.gun, [s * r * 0.11, r * 0.01, 0]);
  k.build(g);
  const blur = new THREE.Mesh(new THREE.CircleGeometry(r * 1.005, 40), new THREE.MeshBasicMaterial({ map: blurTex(), color: 0xaebfce, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  blur.rotation.x = -Math.PI / 2; g.add(blur); g.userData.blur = blur; g.userData.dir = dir; return g;
}
/** Brushless motor: slotted bell, copper windings, base plate, screws. */
export function motor(k: Kit, r: number, h: number, p: V3) {
  const M = mats();
  k.add(lathe([[0, 0], [r * 1.02, 0], [r * 1.02, h * 0.12], [r * 0.7, h * 0.16], [0, h * 0.16]], 28), M.gun, p);
  k.add(new THREE.TorusGeometry(r * 0.72, r * 0.17, 8, 24), M.copper, [p[0], p[1] + h * 0.28, p[2]], [Math.PI / 2, 0, 0]);
  k.add(lathe([[r * 0.98, h * 0.38], [r * 1.04, h * 0.42], [r * 1.04, h * 0.78], [r * 0.9, h * 0.95], [r * 0.35, h * 1.02], [0, h * 1.02]], 32), M.metal, p);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; k.add(rbox(r * 0.3, h * 0.03, r * 0.16, 0.0003, 1), M.black, [p[0] + Math.cos(a) * r * 0.64, p[1] + h * 0.995, p[2] - Math.sin(a) * r * 0.64], [0, a, 0]); }
}
export const screw = (k: Kit, p: V3, r = 0.0016, rot: V3 = [0, 0, 0]) => { const M = mats(); k.add(new THREE.CylinderGeometry(r, r, r * 0.5, 14), M.screw, p, rot); k.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.55, 6), M.black, p, rot); };
/** Layered camera lens facing −Z: barrel, stepped rings, coated front element. */
export function lens(k: Kit, r: number, p: V3) {
  const M = mats(), rot: V3 = [-Math.PI / 2, 0, 0];
  k.add(lathe([[r * 1.45, -r * 0.6], [r * 1.45, r * 0.05], [r * 1.36, r * 0.16], [r * 1.15, r * 0.16], [r * 1.08, 0], [r * 1.02, 0], [r * 1.0, -r * 0.18], [r * 0.9, -r * 0.18]], 36), M.gun, p, rot);
  k.add(new THREE.TorusGeometry(r * 1.27, r * 0.03, 6, 40), M.metal, [p[0], p[1], p[2] - r * 0.17]);
  k.add(new THREE.SphereGeometry(r * 1.35, 28, 10, 0, Math.PI * 2, 0, Math.asin(1.02 / 1.35)), M.lens, [p[0], p[1], p[2] + r * 1.0], rot);
}
/** Stereo vision sensor pair behind dark glass. */
export function eyes(k: Kit, p: V3, gap: number, r: number, rot: V3 = [0, 0, 0]) {
  const M = mats(), o = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot));
  k.add(rbox(gap * 2 + r * 4.2, r * 3, r * 0.8, r * 1.2), M.glass, p, rot);
  for (const s of [-1, 1]) { const v = new THREE.Vector3(s * gap, 0, -r * 0.5).applyMatrix4(o); k.add(new THREE.SphereGeometry(r, 16, 8), M.lens, [p[0] + v.x, p[1] + v.y, p[2] + v.z], rot, [1, 1, 0.5]); }
}
export const vents = (k: Kit, p: V3, n: number, w: number, step: V3, rot: V3 = [0, 0, 0], th = 0.0011) => { for (let i = 0; i < n; i++) { const t = i - (n - 1) / 2; k.add(rbox(w, th, 0.0022, 0.0004, 1), mats().black, [p[0] + step[0] * t, p[1] + step[1] * t, p[2] + step[2] * t], rot); } };
export const wire = (k: Kit, mat: THREE.Material, pts: V3[], r = 0.0011) => k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 18, r, 6), mat);

const decals = new Map<string, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>();
/** Printed marking (transparent, sits just above the surface). */
export function decal(g: THREE.Object3D, text: string, w: number, p: V3, rot: V3, color = '#e8eef3', sub = '') {
  const key = text + color + sub; let m = decals.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ map: canvasTex(512, 128, c => { c.fillStyle = color; c.textAlign = 'center'; c.font = '700 74px "Space Grotesk", system-ui, sans-serif'; c.fillText(text, 256, sub ? 70 : 90); if (sub) { c.font = '600 28px "JetBrains Mono", monospace'; c.fillText(sub, 256, 112); } }), transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); decals.set(key, m); }
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), m); o.position.set(...p); o.rotation.set(...rot); g.add(o);
}

export interface DroneModel extends THREE.Group { userData: { props: THREE.Group[]; gimbal?: THREE.Object3D; strobes?: THREE.Mesh[]; t?: number } }

/** Spin props; blur discs fade in with speed; the tail strobe blinks twice a second while the motors run. */
export function spinProps(m: DroneModel, throttle: number, running: boolean, dt: number) {
  const w = running ? 60 + throttle * 140 : 0;
  m.userData.props.forEach(p => { p.rotation.y += p.userData.dir * w * dt; (p.userData.blur.material as THREE.MeshBasicMaterial).opacity = running ? 0.13 + throttle * 0.12 : 0; });
  const t = m.userData.t = (m.userData.t ?? 0) + dt; m.userData.strobes?.forEach(s => s.scale.setScalar(!running || t % 1 < 0.07 || (t % 1 > 0.18 && t % 1 < 0.25) ? 1.6 : 0.5));
}
/** Point the camera gimbal (degrees, 0 = level). `bodyPitch` (rad) is cancelled so the camera stays level like a real gimbal. */
export function aimGimbal(m: DroneModel, deg: number, bodyPitch = 0) { if (m.userData.gimbal) m.userData.gimbal.rotation.x = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(deg) - bodyPitch, -1.6, 0.8); }

/** Handheld remote with a live screen (texture = drone camera feed). */
export function buildRemote(screenTex: THREE.Texture, overlayTex: THREE.Texture) {
  const g = new THREE.Group();
  const body = new THREE.MeshPhysicalMaterial({ color: 0x23282e, roughness: 0.55, clearcoat: 0.3 });
  g.add(mesh(rbox(0.19, 0.03, 0.09, 0.02), body));
  for (const sx of [-1, 1]) g.add(mesh(rbox(0.05, 0.035, 0.11, 0.02), body, sx * 0.095, -0.004, 0.012));
  const sticks: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const base = new THREE.Group(); base.position.set(sx * 0.06, 0.016, 0.012); g.add(base);
    base.add(mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.004, 20), mats().gun));
    const stick = new THREE.Group(); base.add(stick);
    stick.add(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.018, 8), mats().metal, 0, 0.009, 0));
    stick.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 16), plastic(0x111316), 0, 0.019, 0));
    sticks.push(stick);
  }
  const mount = new THREE.Group(); mount.position.set(0, 0.03, -0.035); mount.rotation.x = -0.4; mount.scale.setScalar(2.4); g.add(mount); g.userData.mount = mount;   // much bigger than a real remote so it is easy to read in VR (Settings › Remote screen)
  mount.add(mesh(rbox(0.17, 0.1, 0.012, 0.008), body, 0, 0.05, 0));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.087), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  scr.position.set(0, 0.05, 0.0065); mount.add(scr);
  const ov = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.087), new THREE.MeshBasicMaterial({ map: overlayTex, transparent: true, toneMapped: false, depthWrite: false }));
  ov.position.set(0, 0.05, 0.007); mount.add(ov);
  g.add(mesh(new THREE.BoxGeometry(0.12, 0.003, 0.003), glow(CYAN), 0, 0.016, 0.046));
  g.userData.sticks = sticks;
  return g;
}

/** Take a model out of the scene and give its graphics memory back. */
export function freeModel(o: THREE.Object3D) { o.removeFromParent(); o.traverse(c => (c as THREE.Mesh).geometry?.dispose()); }
