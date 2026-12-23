import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Procedural drone models in real-world metres, shared by the cockpit, the briefing, the flight and the Academy.
// Every fixed part is merged per material, so a whole drone is about 10 draw calls plus its propellers.
const GREEN = 0x5be38c, RED = 0xff4d4d, CYAN = 0x3fd0ff;
type V3 = [number, number, number];
const plastic = (color: number, rough = 0.42, coat = 0.5) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, metalness: 0.05, clearcoat: coat, clearcoatRoughness: 0.3 });
const glow = (c: number, k = 1.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });
const rbox = (w: number, h: number, d: number, r: number, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2));
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };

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
const mats = () => shared ??= makeShared();
/** Sky reflections for one flying drone (it gets its own copies of the materials, so the cockpit and briefing keep their room light). */
export function setReflections(m: THREE.Object3D, tex: THREE.Texture | null, intensity = 1) {
  const own: Map<THREE.Material, THREE.Material> = m.userData.ownMats ??= new Map();
  m.traverse(o => { const q = o as THREE.Mesh; if (!q.isMesh || !(q.material instanceof THREE.MeshStandardMaterial)) return;
    if (![...own.values()].includes(q.material)) { let c = own.get(q.material); if (!c) own.set(q.material, c = q.material.clone()); q.material = c; }
    const s = q.material as THREE.MeshStandardMaterial; s.envMap = tex; s.envMapIntensity = intensity; });
}

/** Collects geometry per material, then merges it into one mesh per material. */
class Kit {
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
function hull(sec: [number, number, number, number, number][], N = 44, sm = 4) {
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
const strut = (L: number, w: number, h: number, k = 0.75, n = 2.8) => hull([[-L / 2, w / 2, h / 2, 0, n], [0, w / 2 * (1 + k) / 2, h / 2 * (1 + k) / 2, 0, n], [L / 2, w / 2 * k, h / 2 * k, 0, n]], 14, 1);
const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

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
function prop(r: number, blades: number, dir: number, color = 0x15181b, tip = 0, folding = false) {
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
function motor(k: Kit, r: number, h: number, p: V3) {
  const M = mats();
  k.add(lathe([[0, 0], [r * 1.02, 0], [r * 1.02, h * 0.12], [r * 0.7, h * 0.16], [0, h * 0.16]], 28), M.gun, p);
  k.add(new THREE.TorusGeometry(r * 0.72, r * 0.17, 8, 24), M.copper, [p[0], p[1] + h * 0.28, p[2]], [Math.PI / 2, 0, 0]);
  k.add(lathe([[r * 0.98, h * 0.38], [r * 1.04, h * 0.42], [r * 1.04, h * 0.78], [r * 0.9, h * 0.95], [r * 0.35, h * 1.02], [0, h * 1.02]], 32), M.metal, p);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; k.add(rbox(r * 0.3, h * 0.03, r * 0.16, 0.0003, 1), M.black, [p[0] + Math.cos(a) * r * 0.64, p[1] + h * 0.995, p[2] - Math.sin(a) * r * 0.64], [0, a, 0]); }
}
const screw = (k: Kit, p: V3, r = 0.0016, rot: V3 = [0, 0, 0]) => { const M = mats(); k.add(new THREE.CylinderGeometry(r, r, r * 0.5, 14), M.screw, p, rot); k.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.55, 6), M.black, p, rot); };
/** Layered camera lens facing −Z: barrel, stepped rings, coated front element. */
function lens(k: Kit, r: number, p: V3) {
  const M = mats(), rot: V3 = [-Math.PI / 2, 0, 0];
  k.add(lathe([[r * 1.45, -r * 0.6], [r * 1.45, r * 0.05], [r * 1.36, r * 0.16], [r * 1.15, r * 0.16], [r * 1.08, 0], [r * 1.02, 0], [r * 1.0, -r * 0.18], [r * 0.9, -r * 0.18]], 36), M.gun, p, rot);
  k.add(new THREE.TorusGeometry(r * 1.27, r * 0.03, 6, 40), M.metal, [p[0], p[1], p[2] - r * 0.17]);
  k.add(new THREE.SphereGeometry(r * 1.35, 28, 10, 0, Math.PI * 2, 0, Math.asin(1.02 / 1.35)), M.lens, [p[0], p[1], p[2] + r * 1.0], rot);
}
/** Stereo vision sensor pair behind dark glass. */
function eyes(k: Kit, p: V3, gap: number, r: number, rot: V3 = [0, 0, 0]) {
  const M = mats(), o = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot));
  k.add(rbox(gap * 2 + r * 4.2, r * 3, r * 0.8, r * 1.2), M.glass, p, rot);
  for (const s of [-1, 1]) { const v = new THREE.Vector3(s * gap, 0, -r * 0.5).applyMatrix4(o); k.add(new THREE.SphereGeometry(r, 16, 8), M.lens, [p[0] + v.x, p[1] + v.y, p[2] + v.z], rot, [1, 1, 0.5]); }
}
const vents = (k: Kit, p: V3, n: number, w: number, step: V3, rot: V3 = [0, 0, 0], th = 0.0011) => { for (let i = 0; i < n; i++) { const t = i - (n - 1) / 2; k.add(rbox(w, th, 0.0022, 0.0004, 1), mats().black, [p[0] + step[0] * t, p[1] + step[1] * t, p[2] + step[2] * t], rot); } };
const wire = (k: Kit, mat: THREE.Material, pts: V3[], r = 0.0011) => k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 18, r, 6), mat);

const decals = new Map<string, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>();
/** Printed marking (transparent, sits just above the surface). */
function decal(g: THREE.Object3D, text: string, w: number, p: V3, rot: V3, color = '#e8eef3', sub = '') {
  const key = text + color + sub; let m = decals.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ map: canvasTex(512, 128, c => { c.fillStyle = color; c.textAlign = 'center'; c.font = '700 74px "Space Grotesk", system-ui, sans-serif'; c.fillText(text, 256, sub ? 70 : 90); if (sub) { c.font = '600 28px "JetBrains Mono", monospace'; c.fillText(sub, 256, 112); } }), transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); decals.set(key, m); }
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), m); o.position.set(...p); o.rotation.set(...rot); g.add(o);
}

export interface DroneModel extends THREE.Group { userData: { props: THREE.Group[]; gimbal?: THREE.Object3D; strobes?: THREE.Mesh[]; t?: number } }

export function buildDrone(id: string): DroneModel {
  const M = mats(), g = new THREE.Group() as DroneModel, k = new Kit(), props: THREE.Group[] = [], strobes: THREE.Mesh[] = [];
  const gimbal = new THREE.Group(), gk = new Kit();
  const addProp = (p: THREE.Group, x: number, y: number, z: number) => { p.position.set(x, y, z); g.add(p); props.push(p); };
  const strobe = (x: number, y: number, z: number, mat: THREE.Material, r = 0.0028) => { const o = mesh(new THREE.SphereGeometry(r, 12, 8), mat, x, y, z); o.castShadow = false; g.add(o); strobes.push(o); };
  const up: V3 = [-Math.PI / 2, 0, 0], QUAD: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

  if (id === 'avata2') {
    // Ducted cinewhoop: sculpted centre pod, four full ducts with foam bumpers, slide-in battery, tilting HD camera
    const shell = plastic(0x2f353c, 0.44), accent = plastic(0x6a7178, 0.34), pop = plastic(0xe8a020, 0.4);
    k.add(hull([[-0.074, 0.012, 0.01, 0.022, 2.6], [-0.066, 0.026, 0.017, 0.022, 2.8], [-0.04, 0.035, 0.022, 0.023, 3], [0, 0.036, 0.024, 0.024, 3.2], [0.045, 0.034, 0.024, 0.026, 3.2], [0.072, 0.026, 0.02, 0.028, 3], [0.078, 0.02, 0.015, 0.028, 2.8]]), shell);
    k.add(hull([[-0.034, 0.018, 0.006, 0.054, 3.4], [-0.026, 0.029, 0.014, 0.056, 4], [0.03, 0.031, 0.017, 0.058, 4.4], [0.076, 0.03, 0.017, 0.058, 4.4], [0.084, 0.026, 0.013, 0.057, 4]]), accent);   // battery
    k.add(rbox(0.05, 0.0012, 0.02, 0.0005, 1), M.dark, [0, 0.0752, 0.058]);
    for (let i = 0; i < 4; i++) k.add(new THREE.SphereGeometry(0.0013, 8, 6), i < 3 ? M.green : M.black, [-0.009 + i * 0.006, 0.0757, 0.062]);
    k.add(new THREE.CylinderGeometry(0.004, 0.004, 0.0014, 24), M.gun, [0.019, 0.0757, 0.058]);
    vents(k, [0, 0.0748, 0.027], 7, 0.034, [0, 0, 0.0052]);
    for (const s of [-1, 1]) { k.add(rbox(0.0016, 0.012, 0.03, 0.0007), pop, [s * 0.0312, 0.057, 0.03]); vents(k, [s * 0.0355, 0.03, 0.02], 6, 0.0016, [0, 0, 0.005], [0, 0, 0], 0.011); }
    // camera cage + gimbal
    for (const s of [-1, 1]) { k.add(rbox(0.004, 0.028, 0.026, 0.002), shell, [s * 0.021, 0.028, -0.08]); screw(k, [s * 0.0233, 0.028, -0.082], 0.0022, [0, 0, Math.PI / 2]); }
    gimbal.position.set(0, 0.028, -0.08);
    gk.add(hull([[-0.015, 0.0125, 0.0115, 0, 3.4], [-0.012, 0.0145, 0.0135, 0, 3.8], [0.008, 0.0145, 0.0135, 0, 3.8], [0.014, 0.01, 0.009, 0, 3]], 32), M.dark); lens(gk, 0.0078, [0, 0, -0.0165]); gk.add(rbox(0.018, 0.0012, 0.012, 0.0005, 1), pop, [0, 0.0136, -0.002]);
    // ducts: aerofoil lip outside, straight wall inside
    const duct = lathe([[0.0505, -0.015], [0.0535, -0.0175], [0.058, -0.0165], [0.0612, -0.008], [0.0622, 0.004], [0.061, 0.0125], [0.0575, 0.0172], [0.0535, 0.0165], [0.0512, 0.0105], [0.0502, 0], [0.0505, -0.015]], 64);
    QUAD.forEach(([sx, sz]) => {
      const x = sx * 0.082, z = sz * 0.076, y = 0.022, dir = sx * sz > 0 ? 1 : -1;
      k.add(duct, shell, [x, y, z]); k.add(new THREE.TorusGeometry(0.0622, 0.0024, 10, 64), M.rubber, [x, y + 0.002, z], up);          // foam bumper
      k.add(new THREE.TorusGeometry(0.0563, 0.0007, 6, 64), sz < 0 ? pop : accent, [x, y + 0.0172, z], up);                              // coloured pinstripe on the lip
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3; k.along(strut(0.044, 0.0052, 0.0034, 0.8), shell, [x + Math.cos(a) * 0.008, y - 0.0145, z + Math.sin(a) * 0.008], [x + Math.cos(a) * 0.052, y - 0.0125, z + Math.sin(a) * 0.052]); }
      k.add(new THREE.CylinderGeometry(0.0125, 0.011, 0.005, 28), shell, [x, y - 0.0145, z]); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283; screw(k, [x + Math.cos(a) * 0.0075, y - 0.0175, z + Math.sin(a) * 0.0075], 0.0013); }
      motor(k, 0.0098, 0.0125, [x, y - 0.012, z]); addProp(prop(0.0472, 3, dir, 0x191c20, sz < 0 ? 1 : 2), x, y + 0.004, z);
      k.along(strut(0.05, 0.02, 0.013, 0.7), shell, [sx * 0.022, 0.022, sz * 0.03], [sx * 0.0445, 0.02, sz * 0.0405]);
      k.add(rbox(0.014, 0.0025, 0.004, 0.001), sz < 0 ? M.green : M.red, [x + sx * 0.03, y - 0.0165, z + sz * 0.044], [0, -sx * sz * 0.6, 0]);
    });
    k.add(rbox(0.012, 0.012, 0.05, 0.003), shell, [0, 0.022, -0.055]);
    for (const s of [-1, 1]) { k.add(rbox(0.012, 0.02, 0.012, 0.004), shell, [s * 0.082, 0.024, 0]); wire(k, M.dark, [[s * 0.012, 0.034, 0.076], [s * 0.016, 0.046, 0.094], [s * 0.022, 0.07, 0.104]], 0.0015); k.add(new THREE.CapsuleGeometry(0.0026, 0.018, 4, 12), M.rubber, [s * 0.0248, 0.0795, 0.1075], [0.35, 0, -s * 0.3]); } // antennas
    wire(k, M.copper, [[-0.006, 0.03, 0.077], [-0.008, 0.036, 0.088], [-0.006, 0.05, 0.087]], 0.0012); wire(k, M.black, [[0.006, 0.03, 0.077], [0.008, 0.036, 0.088], [0.006, 0.05, 0.087]], 0.0012);
    eyes(k, [0, -0.0015, 0.02], 0.009, 0.0032, [Math.PI / 2, 0, 0]); strobe(0, 0.03, 0.0795, M.red);
    decal(g, 'SKYLINE', 0.046, [0, 0.0738, -0.004], [-Math.PI / 2 + 0.07, 0, 0], '#d8dee4');
  } else if (id === 'mini4pro' || id === 'mavic3pro') {
    // Folding camera drones: lofted body, hinged arms, 3-axis gimbal, vision sensors all round, slide-in battery
    const big = id === 'mavic3pro', K = big ? 1.6 : 1, v = (x: number, y: number, z: number): V3 => [x * K, y * K, z * K];
    const shell = plastic(big ? 0x474d53 : 0xb4b9be, big ? 0.46 : 0.4), top = plastic(big ? 0x3a3f45 : 0xc6cace, 0.36), S = (a: [number, number, number, number, number][]) => a.map(s => [s[0] * K, s[1] * K, s[2] * K, s[3] * K, s[4]] as [number, number, number, number, number]);
    k.add(hull(S([[-0.086, 0.015, 0.009, 0.026, 2.4], [-0.078, 0.022, 0.0145, 0.024, 2.6], [-0.055, 0.0285, 0.021, 0.021, 3], [-0.015, 0.0305, 0.0245, 0.02, 3.4], [0.035, 0.0305, 0.0245, 0.02, 3.6], [0.07, 0.028, 0.022, 0.021, 3.4], [0.079, 0.024, 0.018, 0.021, 3]])), shell);
    k.add(hull(S([[-0.052, 0.012, 0.003, 0.043, 2.6], [-0.03, 0.021, 0.0045, 0.0445, 3], [0.03, 0.0225, 0.005, 0.0445, 3.4], [0.066, 0.02, 0.004, 0.0425, 3.2]])), top);     // spine
    for (const z of [-0.046, 0.0]) k.add(hull(S([[z - 0.0003, 0.0296 + (z > -0.02 ? 0.0011 : 0), 0.0229 + (z > -0.02 ? 0.0019 : 0), 0.0205, 3.2], [z + 0.0003, 0.0296 + (z > -0.02 ? 0.0011 : 0), 0.0229 + (z > -0.02 ? 0.0019 : 0), 0.0205, 3.2]])), M.black);   // panel seams
    // battery at the tail: latch, power button, charge LEDs
    k.add(hull(S([[0.022, 0.0312, 0.0135, 0.0265, 4], [0.076, 0.0288, 0.0125, 0.0262, 3.8], [0.0825, 0.0245, 0.0095, 0.0262, 3.4]])), M.dark);
    k.add(new THREE.CylinderGeometry(0.0048 * K, 0.0048 * K, 0.0012 * K, 28), M.gun, v(0, 0.0408, 0.056)); for (let i = 0; i < 4; i++) k.add(new THREE.SphereGeometry(0.0009 * K, 8, 6), i < 3 ? M.green : M.black, v(-0.0105 + i * 0.007, 0.0402, 0.066));
    for (const s of [-1, 1]) { k.add(rbox(0.0014 * K, 0.007 * K, 0.014 * K, 0.0005 * K), M.gun, v(s * 0.0312, 0.026, 0.05)); vents(k, v(s * 0.0302, 0.014, 0.036), 8, 0.0014 * K, v(0, 0, 0.0042), [0, 0, 0], 0.008 * K); }
    vents(k, v(0, 0.026, 0.0826), 5, 0.026 * K, v(0, 0.0032, 0));
    eyes(k, v(0, 0.031, -0.0835), 0.0105 * K, 0.0031 * K, [0.25, 0, 0]); eyes(k, v(0, 0.0125, 0.0815), 0.0095 * K, 0.0024 * K, [0, Math.PI, 0]);
    k.add(rbox(0.026 * K, 0.0012 * K, 0.05 * K, 0.0005 * K), M.dark, v(0, -0.0046, 0.022)); eyes(k, v(0, -0.0048, 0.008), 0.0085 * K, 0.0028 * K, [Math.PI / 2, 0, 0]); eyes(k, v(0, -0.0048, 0.034), 0.004 * K, 0.0016 * K, [Math.PI / 2, 0, 0]); k.add(new THREE.CylinderGeometry(0.004 * K, 0.004 * K, 0.001 * K, 20), M.white, v(0, -0.0053, 0.045));
    // 3-axis gimbal on rubber dampers
    k.add(rbox(0.034 * K, 0.003 * K, 0.02 * K, 0.0012 * K), M.dark, v(0, 0.0078, -0.082)); for (const s of [-1, 1]) for (const z of [-0.088, -0.076]) k.add(new THREE.SphereGeometry(0.0024 * K, 12, 8), M.rubber, v(s * 0.0145, 0.0105, z));
    k.add(new THREE.CylinderGeometry(0.0062 * K, 0.0062 * K, 0.006 * K, 24), M.gun, v(0, 0.0032, -0.082));
    const side = big ? 0.0255 : 0.0175; k.along(strut(side * K, 0.005 * K, 0.0045 * K, 0.95), M.dark, v(0, 0.0005, -0.082), v(side, 0.0005, -0.082)); k.along(strut(0.0165 * K, 0.0045 * K, 0.0055 * K, 1), M.dark, v(side, 0.002, -0.082), v(side, -0.0135, -0.082)); k.add(new THREE.CylinderGeometry(0.0052 * K, 0.0052 * K, 0.0048 * K, 24), M.gun, v(side - 0.001, -0.0115, -0.082), [0, 0, Math.PI / 2]);
    gimbal.position.set(0, -0.0115 * K, -0.084 * K);
    if (big) { gk.add(hull(S([[-0.0125, 0.0165, 0.0135, 0, 3.6], [-0.0105, 0.0185, 0.0155, 0, 4], [0.008, 0.0185, 0.0155, 0, 4], [0.012, 0.015, 0.012, 0, 3.4]]), 36), M.dark); lens(gk, 0.0072 * K, [-0.0055 * K, -0.0035 * K, -0.014 * K]); lens(gk, 0.0036 * K, [0.0108 * K, 0.0062 * K, -0.0135 * K]); lens(gk, 0.0036 * K, [0.0108 * K, -0.0055 * K, -0.0135 * K]); }
    else { gk.add(hull([[-0.0125, 0.0105, 0.0095, 0, 3.4], [-0.01, 0.0125, 0.0115, 0, 3.8], [0.007, 0.0125, 0.0115, 0, 3.8], [0.011, 0.009, 0.008, 0, 3]], 32), M.dark); lens(gk, 0.0062, [0, 0, -0.0135]); }
    for (const [sx, sz] of QUAD) {
      const f = sz < 0, A = v(sx * 0.0275, f ? 0.027 : 0.012, f ? -0.05 : 0.052), B = v(sx * (f ? 0.112 : 0.1), f ? 0.022 : -0.002, f ? -0.08 : 0.088), dir = sx * sz > 0 ? 1 : -1;
      k.add(new THREE.CylinderGeometry(0.0088 * K, 0.0088 * K, 0.0145 * K, 28), M.dark, [A[0], A[1], A[2]]); k.add(new THREE.CylinderGeometry(0.0055 * K, 0.0055 * K, 0.0155 * K, 24), M.gun, [A[0], A[1], A[2]]);     // hinge
      const L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]); k.along(strut(L, 0.0125 * K, 0.0105 * K, 0.78, 3), shell, A, B);
      k.along(rbox(0.0035 * K, 0.0008 * K, L * 0.55, 0.0003 * K, 1), M.dark, [A[0] * 0.8 + B[0] * 0.2, A[1] * 0.8 + B[1] * 0.2 + 0.0053 * K, A[2] * 0.8 + B[2] * 0.2], [A[0] * 0.25 + B[0] * 0.75, A[1] * 0.25 + B[1] * 0.75 + 0.0046 * K, A[2] * 0.25 + B[2] * 0.75]);
      k.add(lathe([[0, -0.006], [0.0085, -0.006], [0.0115, -0.002], [0.0118, 0.0035], [0, 0.0035]], 32), shell, B, [0, 0, 0], [K, K, K]);
      motor(k, 0.0102 * K, 0.0125 * K, [B[0], B[1] + 0.0035 * K, B[2]]); addProp(prop(0.074 * K, 2, dir, 0x1c1f22, 2, true), B[0], B[1] + 0.0185 * K, B[2]);
      k.add(rbox(0.007 * K, 0.0018 * K, 0.007 * K, 0.0008 * K), f ? M.green : M.red, [B[0], B[1] - 0.0066 * K, B[2]]);
      if (f) k.along(strut(0.03 * K, 0.009 * K, 0.0055 * K, 0.7), shell, [B[0], B[1] - 0.003 * K, B[2]], [B[0] + sx * 0.002 * K, B[1] - 0.033 * K, B[2] + 0.004 * K]);        // landing legs
      else k.add(rbox(0.008 * K, 0.008 * K, 0.008 * K, 0.003 * K), M.rubber, [B[0], B[1] - 0.009 * K, B[2]]);
    }
    strobe(0, 0.0495 * K, 0.03 * K, M.red, 0.0022 * K);
    decal(g, 'SKYLINE', 0.036 * K, v(0, 0.0498, 0.004), up, big ? '#c9d2da' : '#4a5258'); for (const s of [-1, 1]) decal(g, big ? 'PRO III' : 'MINI', 0.026 * K, v(s * 0.0312, 0.02, -0.022), [0, s * Math.PI / 2, 0], big ? '#c9d2da' : '#4a5258');
  } else {
    // Palm drone: white pod, full cages, one-axis camera, mode dial on top
    const shell = plastic(0xe8ebee, 0.36), grey = plastic(0x9ba2a8, 0.4);
    k.add(hull([[-0.043, 0.018, 0.008, 0.016, 2.8], [-0.037, 0.028, 0.013, 0.016, 3.2], [0, 0.0335, 0.0158, 0.016, 3.6], [0.034, 0.031, 0.0148, 0.016, 3.4], [0.043, 0.023, 0.01, 0.016, 3]]), shell);
    k.add(hull([[0.0125, 0.0342, 0.0162, 0.016, 3.6], [0.0132, 0.0342, 0.0162, 0.016, 3.6]]), grey);
    k.add(new THREE.CylinderGeometry(0.0115, 0.0122, 0.0016, 40), M.dark, [0, 0.0322, -0.006]); k.add(new THREE.TorusGeometry(0.0115, 0.0005, 6, 48), M.green, [0, 0.033, -0.006], up); k.add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.001, 24), M.metal, [0, 0.0332, -0.006]);
    vents(k, [0, 0.0318, 0.024], 5, 0.026, [0, 0, 0.0036]); vents(k, [0, 0.016, 0.0432], 4, 0.024, [0, 0.0028, 0]);
    for (const s of [-1, 1]) { k.add(rbox(0.0035, 0.018, 0.014, 0.0015), grey, [s * 0.0145, 0.017, -0.046]); screw(k, [s * 0.0163, 0.017, -0.047], 0.0016, [0, 0, Math.PI / 2]); }
    gimbal.position.set(0, 0.017, -0.046); gk.add(hull([[-0.009, 0.0092, 0.0078, 0, 3.2], [-0.007, 0.0112, 0.0095, 0, 3.6], [0.006, 0.0112, 0.0095, 0, 3.6], [0.009, 0.008, 0.007, 0, 3]], 30), M.dark); lens(gk, 0.0049, [0, 0, -0.0098]);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.06, z = sz * 0.058, dir = sx * sz > 0 ? 1 : -1;
      for (const y of [0.0085, 0.0245]) k.add(new THREE.TorusGeometry(0.0375, y > 0.02 ? 0.0019 : 0.0024, 10, 56), shell, [x, y, z], up);
      for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; k.along(strut(0.016, 0.0022, 0.0022, 1, 2), shell, [x + Math.cos(a) * 0.0375, 0.0085, z + Math.sin(a) * 0.0375], [x + Math.cos(a) * 0.0375, 0.0245, z + Math.sin(a) * 0.0375]); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.26; k.along(strut(0.033, 0.0032, 0.0022, 0.7), shell, [x + Math.cos(a) * 0.005, 0.0062, z + Math.sin(a) * 0.005], [x + Math.cos(a) * 0.037, 0.0085, z + Math.sin(a) * 0.037]); k.along(strut(0.034, 0.0016, 0.0014, 0.8, 2), shell, [x + Math.cos(a) * 0.004, 0.0262, z + Math.sin(a) * 0.004], [x + Math.cos(a) * 0.037, 0.0245, z + Math.sin(a) * 0.037]); }
      k.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.002, 20), shell, [x, 0.0265, z]); k.add(new THREE.CylinderGeometry(0.0085, 0.0078, 0.004, 24), shell, [x, 0.005, z]);
      motor(k, 0.0062, 0.0085, [x, 0.0065, z]); addProp(prop(0.0335, 3, dir, 0x7d848a, 0), x, 0.0178, z);
      k.along(strut(0.022, 0.014, 0.012, 0.8), shell, [sx * 0.02, 0.0155, sz * 0.025], [sx * 0.037, 0.016, sz * 0.037]);
      k.add(rbox(0.006, 0.0016, 0.003, 0.0006), sz < 0 ? M.green : M.red, [x, 0.0024, z]);
    }
    eyes(k, [0, -0.0002, 0.004], 0.006, 0.0022, [Math.PI / 2, 0, 0]); strobe(0, 0.0265, 0.0405, M.red, 0.0018);
    decal(g, 'SKYLINE', 0.03, [0, 0.0326, 0.0135], up, '#59626a');
  }
  k.build(g); gk.build(gimbal); g.add(gimbal);
  // centre the model on its collision sphere (measured without the antennas' tips moving it much)
  const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
  g.children.forEach(ch => ch.position.sub(c));
  g.userData.props = props; g.userData.gimbal = gimbal; g.userData.strobes = strobes; g.userData.t = 0;
  return g;
}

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
