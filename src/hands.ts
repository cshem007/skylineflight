import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// The pilot's arms: a rigged hand in a flight glove, a jacket sleeve with a cuff, and a watch on the left wrist.
// Hands follow the controllers. When they hold something they close around that thing and stay on it, so the hand never floats next to a lever.
// Axes are those of a WebXR grip: fingers of an open hand point to -y, the thumb side is -z, the back of the RIGHT hand is +x (of the left hand -x).
// Hand models: WebXR Input Profiles, MIT licence (assets/hand-LICENSE.md).

export type Side = 'left' | 'right';
export interface Hold { pos: THREE.Vector3; quat: THREE.Quaternion }
export interface ArmInput { pos: THREE.Vector3; quat: THREE.Quaternion; trig: number; grip: number; near?: boolean; point?: boolean; hold?: Hold | null; shoulder: THREE.Vector3 }

const URLS = { left: new URL('./assets/hand-left.glb', import.meta.url).href, right: new URL('./assets/hand-right.glb', import.meta.url).href };
const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'] as const, PARTS = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'], THUMB = ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'];
const UPPER = 0.29, FORE = 0.26, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
interface Joint { bone: THREE.Object3D; parent: number; p: THREE.Vector3; q: THREE.Quaternion; finger: number; part: number }

/** Hand on an upright grip (stick, yoke horn): thumb up, fingers around the front. */
export const UPRIGHT = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2);
/** Hand on top of a bar that lies left to right (T-handle, lever). */
export const onBar = (side: Side) => new THREE.Quaternion().setFromRotationMatrix(side === 'right' ? new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)) : new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)));

let cloth: THREE.MeshStandardMaterial | null = null, knit: THREE.MeshStandardMaterial | null = null, glove: THREE.MeshStandardMaterial | null = null;
function grain(size: number, f: (g: CanvasRenderingContext2D) => void, rep: [number, number]) { const c = document.createElement('canvas'); c.width = c.height = size; f(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function materials() {
  cloth ??= new THREE.MeshStandardMaterial({ roughness: 0.88, map: grain(128, g => { g.fillStyle = '#2b3850'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) { g.fillStyle = (x + y) % 8 < 4 ? `rgba(255,255,255,${Math.random() * 0.07})` : `rgba(0,0,0,${Math.random() * 0.16})`; g.fillRect(x, y, 2, 2); } }, [5, 6]) });
  knit ??= new THREE.MeshStandardMaterial({ roughness: 0.95, map: grain(64, g => { g.fillStyle = '#1a2334'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(0,0,0,.45)'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 3, 64); g.fillStyle = 'rgba(255,255,255,.07)'; for (let x = 5; x < 64; x += 8) g.fillRect(x, 0, 2, 64); }, [8, 1]) });
  glove ??= new THREE.MeshStandardMaterial({ roughness: 0.62, vertexColors: true, map: grain(128, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 2600; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.10)' : 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 0.6 + Math.random(), 0, 7); g.fill(); } }, [6, 6]) });
  return { cloth, knit, glove };
}
/** A sleeve along +y from 0 to `l`, with folds that get stronger towards `fold` (0..1 of its length). */
function sleeve(l: number, r0: number, r1: number, fold: number, seed: number) {
  const g = new THREE.CylinderGeometry(1, 1, l, 28, 26, true).translate(0, l / 2, 0), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / l, a = Math.atan2(p.getZ(i), p.getX(i)), k = Math.exp(-(((y - fold) * 2.6) ** 2)), w = Math.sin(y * 34 + Math.sin(a * 2 + seed) * 1.7 + seed) * 0.0032 * k + Math.sin(a * 3 + y * 9 + seed) * 0.0013; const r = r0 + (r1 - r0) * y + w; p.setX(i, Math.cos(a) * r); p.setZ(i, Math.sin(a) * r * 0.93); }
  g.computeVertexNormals(); return g;
}

export class PilotArm {
  hand = new THREE.Group(); group = new THREE.Group(); ready = false;
  /** Tip of the index finger, in the space of the parent. */
  tip = new THREE.Vector3();
  private joints: Joint[] = []; private wq: THREE.Quaternion[] = []; private wp: THREE.Vector3[] = []; private curl = [0.3, 0.4, 0.45, 0.5]; private thumb = 0.3; private w = 0; private last: Hold = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  private fore = new THREE.Group(); private upper = new THREE.Group(); private wrist = new THREE.Vector3(); private e = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private q = new THREE.Quaternion(); private hh?: THREE.Object3D; private mm?: THREE.Object3D;

  constructor(readonly side: Side, parent: THREE.Object3D) {
    const m = materials(), s = side === 'left' ? 1 : -1, mesh = (g: THREE.BufferGeometry, k: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, k); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; p.add(o); return o; };
    mesh(sleeve(FORE + 0.01, 0.0385, 0.054, 0.75, s), m.cloth, this.fore, 0, 0.012); mesh(new THREE.TorusGeometry(0.0375, 0.0052, 10, 32).rotateX(Math.PI / 2).scale(1, 1.5, 0.94), m.knit, this.fore, 0, 0.012); mesh(sleeve(0.03, 0.036, 0.0385, 0, 0), m.knit, this.fore, 0, -0.012); mesh(new THREE.SphereGeometry(0.056, 24, 16), m.cloth, this.fore, 0, FORE + 0.012); mesh(sleeve(UPPER, 0.055, 0.068, 0.1, s * 2), m.cloth, this.upper); mesh(new THREE.SphereGeometry(0.0685, 24, 16), m.cloth, this.upper, 0, UPPER);
    if (side === 'left') {
      const steel = new THREE.MeshStandardMaterial({ color: 0xb9c0c6, metalness: 0.95, roughness: 0.25 }), strap = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.8 }), w = new THREE.Group(); w.position.y = 0.036; this.fore.add(w); mesh(new THREE.TorusGeometry(0.041, 0.003, 8, 36).rotateX(Math.PI / 2).scale(1, 3.4, 0.96), strap, w); const f = new THREE.Group(); f.position.x = -0.0435; f.rotation.z = Math.PI / 2; w.add(f); mesh(new THREE.CylinderGeometry(0.0195, 0.0205, 0.009, 36), steel, f);
      const dial = document.createElement('canvas'); dial.width = dial.height = 128; const g = dial.getContext('2d')!; g.fillStyle = '#0b1016'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#eef3f6'; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; g.lineWidth = i % 3 ? 4 : 8; g.beginPath(); g.moveTo(64 + Math.sin(a) * 42, 64 - Math.cos(a) * 42); g.lineTo(64 + Math.sin(a) * 55, 64 - Math.cos(a) * 55); g.stroke(); } const t = new THREE.CanvasTexture(dial); t.colorSpace = THREE.SRGBColorSpace; mesh(new THREE.CircleGeometry(0.0165, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.15 }), f, 0, 0.0047); const lum = new THREE.MeshBasicMaterial({ color: 0xdff5e6 }); this.hh = mesh(new THREE.BoxGeometry(0.0016, 0.0006, 0.009).translate(0, 0, -0.0035), lum, f, 0, 0.0053); this.mm = mesh(new THREE.BoxGeometry(0.0011, 0.0006, 0.0135).translate(0, 0, -0.0055), lum, f, 0, 0.0059);
    }
    this.group.add(this.hand, this.fore, this.upper); this.group.visible = false; parent.add(this.group); void this.load(m.glove);
  }
  private async load(mat: THREE.Material) {
    const { scene } = await new GLTFLoader().loadAsync(URLS[this.side]), get = (n: string) => scene.getObjectByName(n)!, add = (n: string, parent: number, finger: number, part: number) => { const bone = get(n); this.joints.push({ bone, parent, p: bone.position.clone(), q: bone.quaternion.clone(), finger, part }); this.wq.push(new THREE.Quaternion()); this.wp.push(new THREE.Vector3()); return this.joints.length - 1; };
    const wr = add('wrist', -1, -1, 0); FINGERS.forEach((f, i) => { let p = wr; PARTS.forEach((n, k) => { p = add(`${f}-${n}`, p, i, k); }); }); { let p = wr; THUMB.forEach((n, k) => { p = add(`thumb-${n}`, p, 4, k); }); }
    // rest pose → each joint relative to the one before it
    const rest = this.joints.map(j => ({ p: j.p.clone(), q: j.q.clone() })); this.joints.forEach(j => { if (j.parent < 0) return; const r = rest[j.parent], i = r.q.clone().invert(); j.p.sub(r.p).applyQuaternion(i); j.q.premultiply(i); });
    // glove: charcoal cloth on the back, tan leather on the palm and fingertips
    scene.traverse(o => { const k = o as THREE.SkinnedMesh; if (!k.isSkinnedMesh) return; const g = k.geometry, n = g.getAttribute('normal'), p = g.getAttribute('position'), c = new Float32Array(n.count * 3), back = new THREE.Color(0x2c3238), palm = new THREE.Color(0x6b5a49), col = new THREE.Color(), s = this.side === 'left' ? 1 : -1; for (let i = 0; i < n.count; i++) { const t = THREE.MathUtils.smoothstep(n.getX(i) * s, -0.15, 0.3), band = p.getY(i) > 0.05 ? 0.55 : 1; col.copy(back).lerp(palm, t).multiplyScalar(band); c.set([col.r, col.g, col.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); k.material = mat; k.frustumCulled = false; k.castShadow = k.receiveShadow = true; });
    this.hand.add(scene); this.ready = true;
  }
  /** Fingers from curl values, forward through the joints. */
  private fk() {
    const J = this.joints, T = this.thumb; for (let i = 0; i < J.length; i++) { const j = J[i], q = this.wq[i], p = this.wp[i]; if (j.parent < 0) { q.copy(j.q); p.copy(j.p); } else { const pq = this.wq[j.parent]; p.copy(j.p).applyQuaternion(pq).add(this.wp[j.parent]); q.copy(pq).multiply(j.q); let c = 0; if (j.finger === 4) c = [T * 0.25, T * 0.75, T * 0.95, 0][j.part]; else { const k = this.curl[j.finger]; c = [0, k * 1.12, k * 1.45, k * 0.85, 0][j.part]; } if (c) q.multiply(this.q.setFromAxisAngle(X, -c)); } j.bone.position.copy(p); j.bone.quaternion.copy(q); }
  }
  hide() { this.group.visible = false; this.w = 0; }
  update(dt: number, i: ArmInput) {
    if (!this.ready) return; this.group.visible = true; const ease = 1 - Math.exp(-dt * 20), H = this.hand; if (i.hold) { this.last.pos.copy(i.hold.pos); this.last.quat.copy(i.hold.quat); } this.w += ((i.hold ? 1 : 0) - this.w) * ease; if (this.w < 0.01) this.w = 0; if (this.w > 0.99) this.w = 1;
    H.position.lerpVectors(i.pos, this.last.pos, this.w); H.quaternion.copy(i.quat).slerp(this.last.quat, this.w);
    const free = i.point ? [0.03, 0.85, 0.95, 1] : i.near ? [0.3, 0.34, 0.38, 0.42] : [0.26 + i.trig * 0.6, 0.42 + i.grip * 0.5, 0.5 + i.grip * 0.45, 0.56 + i.grip * 0.4], want = i.hold ? [0.94, 1, 1, 0.98] : free; for (let k = 0; k < 4; k++) this.curl[k] += (want[k] - this.curl[k]) * ease; this.thumb += ((i.hold ? 0.75 : i.point ? 0.8 : 0.35) - this.thumb) * ease; this.fk();
    H.updateMatrix(); this.tip.copy(this.wp[5]).applyMatrix4(H.matrix); this.wrist.copy(this.wp[0]).applyMatrix4(H.matrix);
    // elbow: two lengths, bent down and outwards
    const s = this.side === 'left' ? -1 : 1, d = this.a.copy(this.wrist).sub(i.shoulder), L = d.length(), max = (UPPER + FORE) * 0.995, l = Math.min(L, max); d.normalize(); const c = (UPPER * UPPER - FORE * FORE + l * l) / (2 * l), h = Math.sqrt(Math.max(0, UPPER * UPPER - c * c)); this.b.set(s * 0.55, -1, 0.25); this.b.addScaledVector(d, -this.b.dot(d)).normalize(); this.e.copy(i.shoulder).addScaledVector(d, L - l + c).addScaledVector(this.b, h);
    this.fore.position.copy(this.wrist); this.aim(this.fore, this.a.copy(this.e).sub(this.wrist)); this.upper.position.copy(this.e); this.aim(this.upper, this.a.copy(i.shoulder).sub(this.e)); this.upper.visible = L < max + 0.25;
    if (this.hh && this.mm) { const n = new Date(), m = n.getMinutes() / 60; this.mm.rotation.y = -m * 6.2832; this.hh.rotation.y = -((n.getHours() % 12) + m) / 12 * 6.2832; }
  }
  /** +y along v, and the sleeve turns with the hand so the watch stays on the back of the wrist. */
  private aim(o: THREE.Object3D, v: THREE.Vector3) { const y = v.normalize(), x = this.b.set(1, 0, 0).applyQuaternion(this.hand.quaternion); x.addScaledVector(y, -x.dot(y)); if (x.lengthSq() < 1e-4) x.copy(Y); x.normalize(); const z = new THREE.Vector3().crossVectors(x, y); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
}
