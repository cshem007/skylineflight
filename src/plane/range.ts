import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex } from './model';
import { CITY, landAt, type Scenery } from './scenery';

// The practice range: open fields far from any house, three painted circles, and blue training bombs that carry no charge, only smoke.
export const BOMBS = 6, TARGET_R = 90;
const GAP = 1500, DRAG = 2e-5, G = 9.81, UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, -1);
/** Points for one bomb, 100 = in the very middle. */
export const worth = (d: number) => THREE.MathUtils.clamp(100 - d * 0.6, 0, 100);
/** Where one bomb fell: metres from the middle, past it (+) or short (-) along the flight, and to the right (+). */
export interface Fall { target: number; d: number; along: number; side: number }
/** who: '' = yours, otherwise the friend who let it go. */
interface Drop { m: THREE.Object3D; v: THREE.Vector3; hdg: number; who: string; color: string }
interface Puff { s: THREE.Sprite[]; at: THREE.Vector3; t: number }

export class Range {
  targets: THREE.Vector3[] = []; left = BOMBS; drops: Drop[] = []; on = false; /** Where a bomb would land if it came off now, and how long it would fall. */ fall = new THREE.Vector3(); time = 0;
  egg: THREE.Object3D | null = null; wind = new THREE.Vector3(); private group = new THREE.Group(); private site = new THREE.Group(); private ground!: THREE.Material; private paint!: THREE.Material; private ring: THREE.Mesh | null = null; private puffs: Puff[] = []; private smoke: THREE.Texture | null = null; private gy = 0; private p = new THREE.Vector3(); private v = new THREE.Vector3(); private q = new THREE.Quaternion();
  constructor(private S: Scenery, private lite: boolean) {}

  reset(on: boolean) { if (on && !this.ring) this.build(); this.on = on; this.group.visible = on; this.left = BOMBS; this.fall.set(1e6, 0, 1e6); /* nothing worked out yet: nothing may come off */ for (const d of this.drops) d.m.removeFromParent(); this.drops = []; for (const p of this.puffs) { p.t = 99; for (const s of p.s) s.visible = false; } }

  /** Flat open land, with a free run in from the south. */
  private place() {
    let best = 1e9, bx = -6000, bz = 2000; for (let x = -11000; x <= -4000; x += 250) for (let z = -2000; z <= 8000; z += 250) {
      let s = 0; for (let k = 0; k < 3 && s < best; k++) { const Z = z - k * GAP, h = landAt(x, Z); if (h < 8) s += 999; for (let i = 0; i < 8; i++) { const a = i * 0.785; s += Math.abs(landAt(x + Math.cos(a) * TARGET_R, Z + Math.sin(a) * TARGET_R) - h); } s += this.S.wood(x, Z) > 0.2 ? 60 : 0; if (this.S.thingAt(x, Z) || Math.hypot(x - CITY.x, Z - CITY.z) < 5000) s += 500; }
      const h0 = landAt(x, z); for (let d = 500; d <= 6500 && s < best; d += 500) s += Math.max(0, landAt(x, z + d) - h0 - 60) * 2; if (s < best) { best = s; bx = x; bz = z; } }
    for (let k = 0; k < 3; k++) this.targets.push(new THREE.Vector3(bx, landAt(bx, bz - k * GAP), bz - k * GAP));
  }
  private build() {
    const paint = canvasTex(512, 512, g => { const q = g.createRadialGradient(256, 256, 0, 256, 256, 256); q.addColorStop(0, 'rgba(178,150,104,1)'); q.addColorStop(0.88, 'rgba(170,142,98,.95)'); q.addColorStop(1, 'rgba(150,130,90,0)'); g.fillStyle = q; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 2600; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 232; g.fillStyle = Math.random() > 0.5 ? 'rgba(255,240,205,.10)' : 'rgba(70,50,25,.12)'; g.fillRect(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 3 + Math.random() * 9, 3); } g.strokeStyle = '#f4f2ea'; for (const [r, w] of [[218, 11], [140, 10], [71, 10]]) { g.lineWidth = w; g.beginPath(); g.arc(256, 256, r, 0, 7); g.stroke(); } g.lineWidth = 8; g.beginPath(); for (const s of [-1, 1]) { g.moveTo(256 + s * 80, 256); g.lineTo(256 + s * 212, 256); g.moveTo(256, 256 + s * 80); g.lineTo(256, 256 + s * 212); } g.stroke(); });
    this.ground = new THREE.MeshStandardMaterial({ map: paint, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }); this.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }); this.group.add(this.site);
    const cross = mergeGeometries([new THREE.RingGeometry(0.86, 1, 40), new THREE.CircleGeometry(0.1, 16)]).rotateX(-Math.PI / 2); this.ring = new THREE.Mesh(cross, new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false, fog: false, depthTest: false, transparent: true, side: THREE.DoubleSide })); this.ring.renderOrder = 5; this.ring.frustumCulled = false; this.group.add(this.ring);
    this.smoke = canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(0.5, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
    for (let i = 0; i < (this.lite ? 10 : 20); i++) { const mat = new THREE.SpriteMaterial({ map: this.smoke, transparent: true, depthWrite: false, toneMapped: false }); this.puffs.push({ t: 99, at: new THREE.Vector3(), s: Array.from({ length: this.lite ? 5 : 9 }, () => { const s = new THREE.Sprite(mat); s.visible = false; this.group.add(s); return s; }) }); } this.S.scene.add(this.group); this.place(); this.lay();
  }
  /** Paint the circles and put the containers down. */
  private lay() {
    for (const o of [...this.site.children]) { o.removeFromParent(); (o as THREE.Mesh).geometry.dispose(); }
    const boxes: THREE.BufferGeometry[] = [], tint = (g: THREE.BufferGeometry, hex: number) => { const c = new THREE.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); return g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
    for (const t of this.targets) {
      const d = new THREE.RingGeometry(0.01, TARGET_R, 48, 12).rotateX(-Math.PI / 2), a = d.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) a.setY(i, landAt(t.x + a.getX(i), t.z + a.getZ(i)) + 0.25); d.computeVertexNormals(); const m = new THREE.Mesh(d, this.ground); m.position.set(t.x, 0, t.z); m.receiveShadow = true; m.renderOrder = 1; this.site.add(m);
      // old freight containers in the middle, something to aim at from a mile away
      const y = landAt(t.x, t.z); for (const [x, h, z, r, c] of [[-3.4, 0, 0, 0, 0xd8571c], [0, 0, 0.3, 0.03, 0xe9e4d6], [3.4, 0, -0.2, -0.04, 0xd8571c], [-1.7, 1, 0, 0.05, 0xe9e4d6], [1.8, 1, 0.1, -0.02, 0xd8571c], [0, 2, 0, 0.08, 0xd8571c]]) boxes.push(tint(new THREE.BoxGeometry(2.6, 2.6, 9), c).rotateY(r).translate(t.x + x * 0.82, y + 1.2 + h * 2.62, t.z + z)); for (let i = 0; i < 4; i++) { const q = i * 1.571 + 0.785; boxes.push(tint(new THREE.CylinderGeometry(0.5, 0.5, 5, 6), 0xd8571c).translate(t.x + Math.cos(q) * (TARGET_R + 6), landAt(t.x + Math.cos(q) * (TARGET_R + 6), t.z + Math.sin(q) * (TARGET_R + 6)) + 2.3, t.z + Math.sin(q) * (TARGET_R + 6))); }
    }
    const b = new THREE.Mesh(mergeGeometries(boxes), this.paint); b.castShadow = b.receiveShadow = true; this.site.add(b);
  }
  /** The circles as rows, the way a friend's device gets them: all aim at the same place, even if this device has fewer trees and would have picked another field. */
  rows() { return this.targets.map(t => [+t.x.toFixed(1), +t.y.toFixed(1), +t.z.toFixed(1), 0, 0, -1, TARGET_R]); }
  use(rows: number[][]) { if (rows.length !== 3 || rows.every((q, i) => Math.hypot(q[0] - this.targets[i].x, q[2] - this.targets[i].z) < 1)) return; this.targets = rows.map(q => new THREE.Vector3(q[0], landAt(q[0], q[2]), q[2])); this.lay(); }

  private fly(p: THREE.Vector3, v: THREE.Vector3, dt: number) { const wind = this.wind, ax = v.x - wind.x, az = v.z - wind.z, k = DRAG * Math.hypot(ax, v.y, az), gx = -ax * k, gy = -G - v.y * k, gz = -az * k; p.x += (v.x + gx * dt / 2) * dt; p.y += (v.y + gy * dt / 2) * dt; p.z += (v.z + gz * dt / 2) * dt; v.x += gx * dt; v.y += gy * dt; v.z += gz * dt; }
  /** Work out the falling point: the same sums as the real fall, in bigger steps. */
  aim(pos: THREE.Vector3, vel: THREE.Vector3) { const p = this.p.copy(pos), v = this.v.copy(vel); let t = 0, y = p.y, x = p.x, z = p.z; while (p.y > this.gy && t < 45) { x = p.x; y = p.y; z = p.z; this.fly(p, v, 0.12); t += 0.12; } const k = y > p.y ? THREE.MathUtils.clamp((y - this.gy) / (y - p.y), 0, 1) : 1; this.fall.set(x + (p.x - x) * k, this.gy, z + (p.z - z) * k); this.time = t; this.gy = this.fall.y = landAt(this.fall.x, this.fall.z); }
  /** The target nearest to a place. */
  near(x: number, z: number) { let b = 0, d = 1e9; this.targets.forEach((t, i) => { const q = Math.hypot(t.x - x, t.z - z); if (q < d) { d = q; b = i; } }); return { i: b, d }; }
  /** Let one go from the rack it hangs on. */
  drop(from: THREE.Object3D, a: { pos: THREE.Vector3; quat: THREE.Quaternion; vel: THREE.Vector3 }, color = '#ffffff') { const m = this.egg!.clone(); m.position.copy(from.position).applyQuaternion(a.quat).add(a.pos); m.quaternion.copy(a.quat).multiply(from.quaternion); this.add(m, a.vel, '', color); this.left--; return m.position; }
  /** One from a friend: you see it fall, it does not count for you. */
  ghost(p: number[], v: number[], who: string, color: string) { if (!this.on || !this.egg || this.drops.filter(d => d.who === who).length >= BOMBS) return; const m = this.egg.clone(); m.position.fromArray(p); const w = new THREE.Vector3().fromArray(v); m.quaternion.setFromUnitVectors(FWD, this.p.copy(w).normalize()); this.add(m, w, who, color); }
  private add(m: THREE.Object3D, v: THREE.Vector3, who: string, color: string) { m.visible = true; this.S.scene.add(m); this.drops.push({ m, v: v.clone(), hdg: Math.atan2(v.x, -v.z), who, color }); }
  /** Yours that are still in the air. */
  get falling() { return this.drops.some(d => !d.who); }
  /** Moves falling bombs. Gives back yours that landed. */
  tick(dt: number): Fall[] {
    const out: Fall[] = []; for (const d of [...this.drops]) {
      this.fly(d.m.position, d.v, dt); d.m.quaternion.slerp(this.q.setFromUnitVectors(FWD, this.p.copy(d.v).normalize()), Math.min(1, dt * 2.5)); const { x, y, z } = d.m.position, g = landAt(x, z); if (y > g && y > -5) continue;
      this.drops.splice(this.drops.indexOf(d), 1); d.m.removeFromParent(); const n = this.near(x, z), t = this.targets[n.i], dx = x - t.x, dz = z - t.z, s = Math.sin(d.hdg), c = Math.cos(d.hdg); if (!d.who) out.push({ target: n.i, d: n.d, along: dx * s - dz * c, side: dx * c + dz * s }); const p = this.puffs.reduce((q, w) => w.t > q.t ? w : q); p.t = 0; p.at.set(x, g, z); p.s[0].material.color.set(d.color); 
    } return out;
  }
  /** Smoke, and the yellow ring on the ground. */
  show(dt: number, cam: THREE.Vector3, ring: boolean) { const wind = this.wind;
    if (!this.on) return; const r = this.ring!; r.visible = ring && this.left > 0; if (r.visible) { const k = Math.max(14, cam.distanceTo(this.fall) * 0.014); r.position.copy(this.fall).addScaledVector(UP, 0.8); r.scale.set(k, 1, k); }
    for (const p of this.puffs) { if (p.t > 90) continue; p.t += dt; const k = p.t / 26, m = p.s[0].material; if (k >= 1) { p.t = 99; for (const s of p.s) s.visible = false; continue; } m.opacity = Math.min(1, p.t * 4) * (1 - k) ** 1.3; p.s.forEach((s, i) => { s.visible = true; const a = i * 2.4, q = Math.min(1, p.t * 0.8), up = (i / p.s.length) * (14 + p.t * 5) + 4; s.position.set(p.at.x + Math.cos(a) * (3 + q * 9 + p.t) + wind.x * p.t * 0.6, p.at.y + up, p.at.z + Math.sin(a) * (3 + q * 9 + p.t) + wind.z * p.t * 0.6); s.scale.setScalar(10 + q * 22 + p.t * 2); }); }
  }
}
