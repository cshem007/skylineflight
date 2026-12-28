import * as THREE from 'three';
import { dark } from '../building/dark';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rbox } from '../../models';
import { HOT, INK, mix, rng } from './theme';

// The pilot: a figure cut from red-orange crystal, with a backpack, FPV goggles and a radio.
// Everything is generated here (no model file). One pose is a handful of numbers; the elbows and knees
// are solved from where the hands and feet are, so poses blend cleanly.
// Figure space: feet at the origin, facing -Z, right hand on +X, metres. The figure is 1.74 m tall.

export type V = [number, number, number];
export interface Pose {
  hip: V; hipRot: V; chest: V; head: V;             // hip position; rotations are absolute (x = lean forward when negative)
  handR: V; handL: V; elbowR: V; elbowL: V;         // where the wrists are, and which way the elbows point
  footR: V; footL: V; kneeR: V; kneeL: V;           // where the ankles are, and which way the knees point
  toeR: number; toeL: number;                       // foot pitch
}
export const STAND: Pose = {
  hip: [0, 0.93, 0], hipRot: [0, 0, 0], chest: [-0.02, 0, 0], head: [0, 0, 0],
  handR: [0.27, 0.87, -0.05], handL: [-0.27, 0.87, -0.05], elbowR: [0.5, 0, 1], elbowL: [-0.5, 0, 1],
  footR: [0.12, 0.08, 0.02], footL: [-0.12, 0.08, -0.02], kneeR: [0.12, 0, -1], kneeL: [-0.12, 0, -1], toeR: 0, toeL: 0
};
export const pose = (p: Partial<Pose>, from: Pose = STAND): Pose => ({ ...from, ...p });
export function blend(a: Pose, b: Pose, k: number, out: Pose): Pose {
  for (const n in a) {
    const key = n as keyof Pose, x = a[key], y = b[key];
    if (typeof x === 'number') (out[key] as number) = mix(x, y as number, k);
    else out[key] = [mix(x[0], (y as V)[0], k), mix(x[1], (y as V)[1], k), mix(x[2], (y as V)[2], k)] as never;
  }
  return out;
}

const UP_ARM = 0.285, FOREARM = 0.25, THIGH = 0.425, SHIN = 0.425;

/** A crystal: rings of [y, radius x, radius z, centre x, centre z], every second ring turned half a step, so the sides become triangles. */
type Ring = [number, number, number, number?, number?];
function crystal(rings: Ring[], sides: number, seed: number, rough = 0.09) {
  const r = rng(seed), pts: THREE.Vector3[][] = rings.map(([y, rx, rz, cx = 0, cz = 0], i) => Array.from({ length: sides }, (_, k) => {
    const a = (k + (i % 2) / 2) / sides * Math.PI * 2, j = 1 + (r() - 0.5) * 2 * rough;
    return new THREE.Vector3(cx + Math.cos(a) * rx * j, y + (r() - 0.5) * rough * Math.min(rx, rz), cz + Math.sin(a) * rz * j);
  }));
  const pos: number[] = [], tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) {
    const n = (k + 1) % sides, A = pts[i], B = pts[i + 1];
    if (i % 2) { tri(A[k], B[n], A[n]); tri(A[k], B[k], B[n]); } else { tri(A[k], B[k], A[n]); tri(A[n], B[k], B[n]); }
  }
  const cap = (ring: THREE.Vector3[], flip: boolean) => { const c = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / sides); for (let k = 0; k < sides; k++) flip ? tri(c, ring[k], ring[(k + 1) % sides]) : tri(c, ring[(k + 1) % sides], ring[k]); };
  cap(pts[0], true); cap(pts[pts.length - 1], false);
  return finish(new Float32Array(pos), seed);
}
/** Flat facets, each a touch lighter or darker than its neighbours, wound so that they face outward. */
function finish(pos: Float32Array, seed: number) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  let vol = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 9) vol += a.fromArray(pos, i).dot(b.fromArray(pos, i + 3).cross(c.fromArray(pos, i + 6)));
  if (vol < 0) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
  const r = rng(seed + 77), col = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 9) { const v = 0.72 + r() * 0.42; for (let k = 0; k < 9; k++) col[i + k] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));

export interface AvatarOptions { env?: THREE.Texture | null }

export class Avatar {
  root = new THREE.Group();
  /** The body only (hidden when you look through your own eyes). */
  body = new THREE.Group();
  private shade: THREE.Mesh[] = [];
  bag = new THREE.Group(); private lid = new THREE.Group(); private straps: THREE.Object3D;
  goggles = new THREE.Group(); private screen: THREE.MeshBasicMaterial;
  radio = new THREE.Group(); private sticks: THREE.Object3D[] = [];
  /** Where a thing sits when the right hand holds it. */
  readonly palmR = new THREE.Object3D(); readonly palmL = new THREE.Object3D();
  private pelvis: THREE.Mesh; private chest: THREE.Mesh; private head: THREE.Group;
  private limbs: Record<string, THREE.Object3D> = {};
  private skin: THREE.MeshStandardMaterial;

  constructor(o: AvatarOptions = {}) {
    const skin = this.skin = new THREE.MeshStandardMaterial({ color: 0xf42c0c, vertexColors: true, flatShading: true, roughness: 0.28, metalness: 0.05, envMap: o.env ?? null, envMapIntensity: 0.7, emissive: 0xff2a08, emissiveIntensity: 0.14 });
    const m = (g: THREE.BufferGeometry, parent: THREE.Object3D = this.body) => { const x = new THREE.Mesh(g, skin); x.castShadow = true; parent.add(x); return x; };
    this.root.add(this.body);

    this.pelvis = m(crystal([[-0.12, 0.07, 0.06], [-0.05, 0.135, 0.1], [0.04, 0.14, 0.1], [0.12, 0.115, 0.082], [0.16, 0.09, 0.07]], 8, 11));
    this.chest = m(crystal([[-0.02, 0.1, 0.075], [0.06, 0.122, 0.088], [0.16, 0.148, 0.104, 0, -0.008], [0.27, 0.172, 0.112, 0, -0.012], [0.35, 0.178, 0.1], [0.41, 0.13, 0.08], [0.455, 0.055, 0.052]], 9, 23));
    this.head = new THREE.Group(); this.body.add(this.head);
    m(mergeGeometries([
      crystal([[-0.03, 0.05, 0.052, 0, 0.012], [0.05, 0.048, 0.05, 0, 0.008]], 6, 5),
      crystal([[0.02, 0.034, 0.04, 0, -0.045], [0.06, 0.062, 0.076, 0, -0.024], [0.115, 0.076, 0.094, 0, -0.008], [0.175, 0.08, 0.102, 0, 0.004], [0.225, 0.066, 0.086, 0, 0.01], [0.252, 0.03, 0.04, 0, 0.012]], 8, 31, 0.06)
    ])!, this.head);

    const arm = (s: number) => crystal([[0.045, 0.034, 0.036], [0.0, 0.062, 0.06], [-0.09, 0.053, 0.053], [-0.2, 0.043, 0.044], [-UP_ARM - 0.015, 0.036, 0.036]], 6, s);
    const fore = (s: number) => crystal([[0.02, 0.03, 0.03], [-0.02, 0.042, 0.042], [-0.09, 0.045, 0.043], [-0.19, 0.033, 0.031], [-FOREARM, 0.026, 0.024]], 6, s);
    const hand = (side: number, s: number) => mergeGeometries([
      crystal([[0.012, 0.02, 0.024], [-0.03, 0.021, 0.042], [-0.085, 0.019, 0.044], [-0.1, 0.014, 0.036]], 6, s, 0.05),
      moved(crystal([[0.01, 0.016, 0.036], [-0.045, 0.015, 0.036], [-0.075, 0.009, 0.026]], 6, s + 1, 0.05), -side * 0.012, -0.095, 0, 0, 0, -side * 0.55),
      moved(crystal([[0.01, 0.015, 0.015], [-0.035, 0.013, 0.013], [-0.062, 0.008, 0.008]], 5, s + 2, 0.05), -side * 0.012, -0.035, -0.042, 0.75, 0, -side * 0.35)
    ])!;
    const thigh = (s: number) => crystal([[0.06, 0.058, 0.06], [0.0, 0.088, 0.09], [-0.12, 0.08, 0.084], [-0.28, 0.06, 0.063], [-THIGH, 0.05, 0.052], [-THIGH - 0.035, 0.034, 0.036]], 7, s);
    const shin = (s: number) => crystal([[0.03, 0.034, 0.036], [-0.02, 0.05, 0.053], [-0.12, 0.05, 0.06, 0, 0.012], [-0.28, 0.036, 0.04], [-SHIN - 0.01, 0.031, 0.034]], 7, s);
    const foot = (s: number) => moved(crystal([[-0.075, 0.032, 0.04], [-0.03, 0.043, 0.047], [0.07, 0.047, 0.038, 0, 0.01], [0.15, 0.041, 0.024, 0, 0.022], [0.185, 0.024, 0.014, 0, 0.026]], 7, s, 0.05), 0, -0.032, 0, -Math.PI / 2);
    for (const [n, side, sd] of [['R', 1, 100], ['L', -1, 200]] as [string, number, number][]) {
      this.limbs[`arm${n}`] = m(arm(sd)); this.limbs[`fore${n}`] = m(fore(sd + 10)); this.limbs[`hand${n}`] = m(hand(side, sd + 20));
      this.limbs[`thigh${n}`] = m(thigh(sd + 30)); this.limbs[`shin${n}`] = m(shin(sd + 40)); this.limbs[`foot${n}`] = m(foot(sd + 50));
    }
    this.limbs.handR.add(this.palmR); this.limbs.handL.add(this.palmL); this.palmR.position.set(-0.03, -0.1, 0); this.palmL.position.set(0.03, -0.1, 0);

    /* ---- gear: ink, with a little of the hot colour ---- */
    const std = (color: number, rough = 0.7, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMap: o.env ?? null, envMapIntensity: 0.6 });
    const cloth = std(0x262a32, 0.85), cloth2 = std(0x343944, 0.85), hot = std(HOT, 0.6), black = std(INK, 0.35), gloss = std(0x08090c, 0.08, 0.2), metal = std(0xb9c0c8, 0.3, 0.9);
    const put = (g: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const q = new THREE.Mesh(g, mat); q.position.set(x, y, z); q.rotation.set(rx, ry, rz); q.castShadow = true; p.add(q); return q; };
    // backpack: origin at the middle of its bottom, its back panel (the side you wear) towards -Z
    put(rbox(0.29, 0.4, 0.15, 0.045), cloth, this.bag, 0, 0.2, 0); put(rbox(0.23, 0.18, 0.055, 0.022), cloth2, this.bag, 0, 0.13, 0.088); put(rbox(0.235, 0.012, 0.06, 0.005), hot, this.bag, 0, 0.222, 0.088);
    for (const s of [-1, 1]) { put(rbox(0.022, 0.3, 0.012, 0.005), cloth2, this.bag, s * 0.088, 0.22, 0.076); put(rbox(0.05, 0.16, 0.09, 0.02), cloth2, this.bag, s * 0.15, 0.13, 0); }
    put(new THREE.TorusGeometry(0.035, 0.007, 8, 20, Math.PI), cloth2, this.bag, 0, 0.395, -0.045);
    this.lid.position.set(0, 0.395, -0.062); put(rbox(0.285, 0.045, 0.16, 0.02), cloth2, this.lid, 0, 0.005, 0.072); put(rbox(0.05, 0.07, 0.012, 0.005), hot, this.lid, 0, -0.025, 0.155); this.bag.add(this.lid);
    put(rbox(0.24, 0.01, 0.1, 0.004), black, this.bag, 0, 0.392, 0);
    // shoulder straps stay on the body only while you wear the bag
    this.straps = new THREE.Group(); this.chest.add(this.straps);
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([[s * 0.075, 0.39, 0.1], [s * 0.095, 0.437, 0.02], [s * 0.1, 0.385, -0.095], [s * 0.1, 0.25, -0.137], [s * 0.115, 0.1, -0.112], [s * 0.128, 0.03, 0.0], [s * 0.1, 0.05, 0.1]].map(p => new THREE.Vector3(...p as V)));
      const g = new THREE.TubeGeometry(c, 28, 0.02, 6); put(g, cloth2, this.straps); put(rbox(0.045, 0.02, 0.012, 0.004), hot, this.straps, s * 0.1, 0.25, -0.158);
    }
    // goggles: origin at the eyes
    this.screen = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
    put(rbox(0.17, 0.088, 0.075, 0.02), black, this.goggles, 0, 0, -0.05); put(rbox(0.15, 0.066, 0.012, 0.012), gloss, this.goggles, 0, 0, -0.087); put(new THREE.PlaneGeometry(0.104, 0.0585), this.screen, this.goggles, 0, 0, -0.0935, 0, Math.PI, 0);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 4, 28, Math.PI * 1.1), cloth2); strap.scale.set(0.086, 0.118, 0.16); strap.rotation.set(Math.PI / 2, 0, -Math.PI * 0.05); strap.position.set(0, 0.002, -0.004); this.goggles.add(strap);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.0035, 0.0035, 0.05, 8), black, this.goggles, s * 0.066, 0.064, -0.06, 0, 0, -s * 0.3); put(new THREE.CylinderGeometry(0.0075, 0.0075, 0.02, 10), black, this.goggles, s * 0.0755, 0.095, -0.06, 0, 0, -s * 0.3); }
    this.head.add(this.goggles);
    // radio: held in both hands, sticks up
    put(rbox(0.17, 0.034, 0.1, 0.015), black, this.radio); put(rbox(0.065, 0.004, 0.034, 0.002), gloss, this.radio, 0, 0.018, 0.022); put(new THREE.CylinderGeometry(0.006, 0.007, 0.075, 10), black, this.radio, 0, 0.02, -0.075, -0.9);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.02, 0.022, 0.008, 18), metal, this.radio, s * 0.046, 0.018, -0.012); const st = new THREE.Group(); st.position.set(s * 0.046, 0.02, -0.012); put(new THREE.CylinderGeometry(0.0028, 0.0028, 0.024, 8), metal, st, 0, 0.012, 0); put(new THREE.CylinderGeometry(0.006, 0.005, 0.007, 10), hot, st, 0, 0.026, 0); this.radio.add(st); this.sticks.push(st); }
    this.root.add(this.bag, this.radio);
    // soft shadows on the floor (the school's own light is baked, so nothing else grounds the figure)
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d')!, rg = sg.createRadialGradient(64, 64, 4, 64, 64, 64); rg.addColorStop(0, 'rgba(10,12,18,.62)'); rg.addColorStop(0.45, 'rgba(10,12,18,.28)'); rg.addColorStop(1, 'rgba(10,12,18,0)'); sg.fillStyle = rg; sg.fillRect(0, 0, 128, 128);
    const sm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, toneMapped: false });
    for (const [w, d] of [[1, 0.9], [0.62, 0.5]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d), sm); q.rotation.x = -Math.PI / 2; q.position.y = 0.006; q.renderOrder = 1; this.root.add(q); this.shade.push(q); }
    // the figure goes dark with the room, the little screen does not
    this.root.traverse(q => { const mat = (q as THREE.Mesh).material as THREE.Material | undefined; if (mat && mat !== this.screen) dark.patch(mat); });
    this.wear(1); this.setGoggles(0); this.setLid(0); this.radio.visible = false; this.apply(STAND);
  }

  private worn = 1; private bagAt = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  /** 1 = the bag is on your back, 0 = it stands at `at` (figure space), in between it swings there. */
  wear(k: number, at?: V, turn = 0) { this.worn = k; this.straps.visible = k > 0.92; if (at) { this.bagAt.p.set(...at); this.bagAt.q.setFromEuler(new THREE.Euler(0, turn, 0)); } }
  setLid(k: number) { this.lid.rotation.x = -k * 1.9; }
  /** 0 = pushed up on the forehead, 1 = over the eyes. */
  setGoggles(k: number) { this.goggles.position.set(0, mix(0.212, 0.142, k), mix(-0.048, -0.076, k) + Math.sin(k * Math.PI) * -0.05); this.goggles.rotation.x = mix(0.62, 0, k); }
  /** Light of the video picture inside the goggles, 0..1. */
  setScreen(k: number) { const f = this.screen.map; this.screen.color.setRGB((f ? 1 : 0.55) * k, (f ? 1 : 0.8) * k, (f ? 1 : 1.1) * k); }
  setFeed(t: THREE.Texture | null) { this.screen.map = t; this.screen.needsUpdate = true; }
  /** The thumbs follow your real sticks. */
  setSticks(s: { throttle: number; yaw: number; pitch: number; roll: number }) { const a = 0.42; this.sticks[0]?.rotation.set(-s.throttle * a, 0, -s.yaw * a); this.sticks[1]?.rotation.set(-s.pitch * a, 0, -s.roll * a); }
  setFade(k: number) { this.skin.transparent = k < 1; this.skin.opacity = k; }

  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private d = new THREE.Vector3(); private e = new THREE.Euler(); private q = new THREE.Quaternion(); private mt = new THREE.Matrix4();
  apply(p: Pose) {
    const { a, b, e, q } = this;
    this.pelvis.position.set(...p.hip); this.pelvis.rotation.set(...p.hipRot);
    q.setFromEuler(e.set(...p.hipRot)); this.chest.position.copy(a.set(0, 0.1, 0).applyQuaternion(q)).add(this.pelvis.position); this.chest.rotation.set(...p.chest);
    this.limb('thighR', 'shinR', a.set(0.092, -0.035, 0).applyQuaternion(q).add(this.pelvis.position), b.set(...p.footR), p.kneeR, THIGH, SHIN);
    this.limb('thighL', 'shinL', a.set(-0.092, -0.035, 0).applyQuaternion(q).add(this.pelvis.position), b.set(...p.footL), p.kneeL, THIGH, SHIN);
    for (const n of ['R', 'L'] as const) { const f = this.limbs[`foot${n}`], at = p[`foot${n}`]; f.position.set(...at); f.rotation.set(p[`toe${n}`], n === 'R' ? -0.16 : 0.16, 0, 'YXZ'); }
    q.setFromEuler(e.set(...p.chest));
    this.limb('armR', 'foreR', a.set(0.176, 0.362, 0).applyQuaternion(q).add(this.chest.position), b.set(...p.handR), p.elbowR, UP_ARM, FOREARM, 'handR');
    this.limb('armL', 'foreL', a.set(-0.176, 0.362, 0).applyQuaternion(q).add(this.chest.position), b.set(...p.handL), p.elbowL, UP_ARM, FOREARM, 'handL');
    this.head.position.copy(a.set(0, 0.45, 0).applyQuaternion(q)).add(this.chest.position); this.head.rotation.set(p.head[0], p.head[1], p.head[2], 'YXZ');
    // the bag: on the back, on the floor, or between the two
    a.set(0, -0.035, 0.185).applyQuaternion(q).add(this.chest.position);
    const k = this.worn, swing = Math.sin(Math.PI * k) * 0.22;
    this.bag.position.lerpVectors(this.bagAt.p, a, k); this.bag.position.x += swing; this.bag.quaternion.slerpQuaternions(this.bagAt.q, q, k);
    this.shade[0].position.set(p.hip[0], 0.006, (p.footR[2] + p.footL[2]) / 2); this.shade[0].visible = this.body.visible; this.shade[1].position.set(this.bagAt.p.x, 0.007, this.bagAt.p.z); this.shade[1].visible = this.bag.visible && k < 0.5;
  }
  /** Two bones from `root` to `end`; the joint bends towards `pole`. */
  private limb(up: string, low: string, root: THREE.Vector3, end: THREE.Vector3, pole: V, l1: number, l2: number, tip?: string) {
    const { c, d } = this, dir = c.subVectors(end, root), dist = Math.min(dir.length(), (l1 + l2) * 0.999); dir.normalize();
    const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    d.set(...pole); d.addScaledVector(dir, -d.dot(dir)); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize();
    const joint = root.clone().addScaledVector(dir, x).addScaledVector(d, h), tipAt = root.clone().addScaledVector(dir, dist);
    this.bone(this.limbs[up], root, joint, d); this.bone(this.limbs[low], joint, tipAt, d);
    if (tip) { this.limbs[tip].position.copy(tipAt); this.limbs[tip].quaternion.copy(this.limbs[low].quaternion); }
  }
  /** Lay a bone (it hangs along -Y) from `from` to `to`; its back faces `back`. */
  private bone(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, back: THREE.Vector3) {
    const y = from.clone().sub(to).normalize(), side = new THREE.Vector3().crossVectors(y, back).normalize(), z = new THREE.Vector3().crossVectors(side, y);
    if (o.userData.leg ??= /thigh|shin/.test(this.nameOf(o))) { side.negate(); z.negate(); }
    o.position.copy(from); o.quaternion.setFromRotationMatrix(this.mt.makeBasis(side, y, z));
  }
  private nameOf(o: THREE.Object3D) { return Object.keys(this.limbs).find(k => this.limbs[k] === o) ?? ''; }

  /** World position of the goggles' lens and the direction it looks. */
  lens(out: THREE.Vector3) { return this.goggles.localToWorld(out.set(0, 0, -0.09)); }
  eye(out: THREE.Vector3) { return this.head.localToWorld(out.set(0, 0.14, -0.07)); }
  dispose() { this.root.removeFromParent(); this.root.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}
