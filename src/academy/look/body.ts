import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mix, rng } from './theme';

// A body cut from crystal, and how it moves. The pilot (avatar.ts) and the people of the school (people/person.ts) share it.
// One pose is a handful of numbers; the elbows and knees are solved from where the hands and feet are, so poses blend cleanly.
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
export type Ring = [number, number, number, number?, number?];
export function crystal(rings: Ring[], sides: number, seed: number, rough = 0.09) {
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
export const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));


export const LIMBS = ['armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR', 'armL', 'foreL', 'handL', 'thighL', 'shinL', 'footL'] as const;
export type Bone = 'pelvis' | 'chest' | 'head' | typeof LIMBS[number];
export type Bones = Record<Bone, THREE.Object3D>;

/** The parts of a body, each around its own joint. */
export function bodyParts(): Record<Bone, THREE.BufferGeometry> {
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
  const out = {
    pelvis: crystal([[-0.12, 0.07, 0.06], [-0.05, 0.135, 0.1], [0.04, 0.14, 0.1], [0.12, 0.115, 0.082], [0.16, 0.09, 0.07]], 8, 11),
    chest: crystal([[-0.02, 0.1, 0.075], [0.06, 0.122, 0.088], [0.16, 0.148, 0.104, 0, -0.008], [0.27, 0.172, 0.112, 0, -0.012], [0.35, 0.178, 0.1], [0.41, 0.13, 0.08], [0.455, 0.055, 0.052]], 9, 23),
    head: mergeGeometries([
      crystal([[-0.03, 0.05, 0.052, 0, 0.012], [0.05, 0.048, 0.05, 0, 0.008]], 6, 5),
      crystal([[0.02, 0.034, 0.04, 0, -0.045], [0.06, 0.062, 0.076, 0, -0.024], [0.115, 0.076, 0.094, 0, -0.008], [0.175, 0.08, 0.102, 0, 0.004], [0.225, 0.066, 0.086, 0, 0.01], [0.252, 0.03, 0.04, 0, 0.012]], 8, 31, 0.06)
    ])!
  } as Record<Bone, THREE.BufferGeometry>;
  for (const [n, side, sd] of [['R', 1, 100], ['L', -1, 200]] as ['R' | 'L', number, number][]) {
    out[`arm${n}`] = arm(sd); out[`fore${n}`] = fore(sd + 10); out[`hand${n}`] = hand(side, sd + 20); out[`thigh${n}`] = thigh(sd + 30); out[`shin${n}`] = shin(sd + 40); out[`foot${n}`] = foot(sd + 50);
  }
  return out;
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), joint = new THREE.Vector3(), tip = new THREE.Vector3(), y = new THREE.Vector3(), side = new THREE.Vector3(), z = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion(), mt = new THREE.Matrix4();
/** Puts the bones where a pose says. Makes no new objects: it runs for every person in every frame. */
export class Rig {
  constructor(private o: Bones) { }
  apply(p: Pose) {
    const o = this.o;
    o.pelvis.position.set(...p.hip); o.pelvis.rotation.set(...p.hipRot);
    q.setFromEuler(e.set(...p.hipRot)); o.chest.position.copy(a.set(0, 0.1, 0).applyQuaternion(q)).add(o.pelvis.position); o.chest.rotation.set(...p.chest);
    limb(o.thighR, o.shinR, a.set(0.092, -0.035, 0).applyQuaternion(q).add(o.pelvis.position), b.set(...p.footR), p.kneeR, THIGH, SHIN, true);
    limb(o.thighL, o.shinL, a.set(-0.092, -0.035, 0).applyQuaternion(q).add(o.pelvis.position), b.set(...p.footL), p.kneeL, THIGH, SHIN, true);
    o.footR.position.set(...p.footR); o.footR.rotation.set(p.toeR, -0.16, 0, 'YXZ'); o.footL.position.set(...p.footL); o.footL.rotation.set(p.toeL, 0.16, 0, 'YXZ');
    q.setFromEuler(e.set(...p.chest));
    limb(o.armR, o.foreR, a.set(0.176, 0.362, 0).applyQuaternion(q).add(o.chest.position), b.set(...p.handR), p.elbowR, UP_ARM, FOREARM, false, o.handR);
    limb(o.armL, o.foreL, a.set(-0.176, 0.362, 0).applyQuaternion(q).add(o.chest.position), b.set(...p.handL), p.elbowL, UP_ARM, FOREARM, false, o.handL);
    o.head.position.copy(a.set(0, 0.45, 0).applyQuaternion(q)).add(o.chest.position); o.head.rotation.set(p.head[0], p.head[1], p.head[2], 'YXZ');
  }
}
/** Two bones from `root` to `end`; the joint bends towards `pole`. */
function limb(up: THREE.Object3D, low: THREE.Object3D, root: THREE.Vector3, end: THREE.Vector3, pole: V, l1: number, l2: number, leg: boolean, hand?: THREE.Object3D) {
  const dir = c.subVectors(end, root), dist = Math.min(dir.length(), (l1 + l2) * 0.999); dir.normalize();
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  d.set(...pole); d.addScaledVector(dir, -d.dot(dir)); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize();
  joint.copy(root).addScaledVector(dir, x).addScaledVector(d, h); tip.copy(root).addScaledVector(dir, dist);
  bone(up, root, joint, d, leg); bone(low, joint, tip, d, leg);
  if (hand) { hand.position.copy(tip); hand.quaternion.copy(low.quaternion); }
}
/** Lay a bone (it hangs along -Y) from `from` to `to`; its back faces `back` (a leg: its front). */
function bone(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, back: THREE.Vector3, leg: boolean) {
  y.subVectors(from, to).normalize(); side.crossVectors(y, back).normalize(); z.crossVectors(side, y); if (leg) { side.negate(); z.negate(); }
  o.position.copy(from); o.quaternion.setFromRotationMatrix(mt.makeBasis(side, y, z));
}
