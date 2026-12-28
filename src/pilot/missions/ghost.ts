import * as THREE from 'three';
import { buildDrone } from '../../fleet';
import { mine } from '../profile';

// Your best run, flown again next to you. Only for courses that are the same every time (the rings).
// Saved in this browser: ten positions a second and the time at every ring.

export interface Best { time: number; splits: number[]; /** x, y, z, yaw, ten times a second */ path: number[] }
const STEP = 0.1, MAX = 240 / STEP;
const keyFor = (course: string) => { const id = mine('').slice(1); return `academy.ghost.${id || '-'}.${course}`; };

export function loadBest(course: string): Best | null {
  try { const b = JSON.parse(localStorage.getItem(keyFor(course)) ?? 'null') as Best | null; return b && b.time > 0 && Array.isArray(b.splits) && Array.isArray(b.path) && b.path.length >= 8 && [...b.splits, ...b.path].every(Number.isFinite) ? b : null; } catch { return null; }
}
export function saveBest(course: string, b: Best) { try { localStorage.setItem(keyFor(course), JSON.stringify(b)); } catch { /* storage full or blocked: no ghost */ } }

/** Writes down where you are. */
export class Recorder {
  path: number[] = [];
  add(t: number, p: THREE.Vector3, yaw: number) { while (this.path.length / 4 <= t / STEP && this.path.length / 4 < MAX) this.path.push(+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +yaw.toFixed(2)); }
}

const TAIL = 14;
export class Ghost {
  group = new THREE.Group(); private body = new THREE.Group(); private mats: THREE.MeshBasicMaterial[] = []; private line: THREE.Line; private pos = new Float32Array(TAIL * 3); private at = new THREE.Vector3(); private tmp = new THREE.Vector3();
  constructor(private best: Best) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), d = buildDrone('pip'); d.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = m; }); d.scale.multiplyScalar(1.5); this.mats.push(m);
    const h = new THREE.MeshBasicMaterial({ color: 0xff4a1c, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), halo = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.007, 6, 36), h); halo.rotation.x = Math.PI / 2; this.mats.push(h);
    this.body.add(d, halo); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); const col = new Float32Array(TAIL * 4); for (let i = 0; i < TAIL; i++) col.set([1, 0.29, 0.11, 0.8 * (1 - i / (TAIL - 1))], i * 4); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.line = new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })); this.line.frustumCulled = false; this.group.add(this.body, this.line); this.set(0, null);
  }
  /** Position at time t of that run; returns its yaw. */
  private where(t: number, out: THREE.Vector3) {
    const p = this.best.path, n = p.length / 4, f = THREE.MathUtils.clamp(t / STEP, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), k = f - i, a = i * 4, b = a + 4; out.set(p[a] + (p[b] - p[a]) * k, p[a + 1] + (p[b + 1] - p[a + 1]) * k, p[a + 2] + (p[b + 2] - p[a + 2]) * k);
    const d = Math.atan2(Math.sin(p[b + 3] - p[a + 3]), Math.cos(p[b + 3] - p[a + 3])); return p[a + 3] + d * k;
  }
  /** eye: your camera. The ghost fades when it is right in front of it, or it would fill the picture. */
  set(t: number, eye: THREE.Vector3 | null) {
    this.body.rotation.y = this.where(t, this.at); this.body.position.copy(this.at); const near = eye ? THREE.MathUtils.smoothstep(this.at.distanceTo(eye), 0.3, 0.9) : 1, over = t > this.best.time + 0.6 ? Math.max(0, 1 - (t - this.best.time - 0.6)) : 1, k = near * over;
    this.mats[0].opacity = 0.5 * k; this.mats[1].opacity = 0.85 * k; this.group.visible = k > 0.01;
    for (let i = 0; i < TAIL; i++) { this.where(t - i * 0.07, this.tmp); this.tmp.toArray(this.pos, i * 3); } this.line.geometry.attributes.position.needsUpdate = true; (this.line.material as THREE.LineBasicMaterial).opacity = k;
  }
  dispose() { this.group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material ?? []].flat()) x.dispose(); }); this.group.removeFromParent(); }
}
