import * as THREE from 'three';
import type { Objective } from '../../missions';
import { RoomMission, clock, glow, type RoomEnv } from './room';

// Mission 4: bring something fast from room to room. A parcel hangs under the drone. Follow the marker through the
// halls (doors open for the drone), sink low over the drop circle and the parcel is delivered; the next one is hooked on there.

export interface Stop { name: string; at: THREE.Vector3; }
const NEAR = 0.5, LOW = 0.75, COLORS = [0xd9a066, 0x3fa7ff, 0xe8532f, 0x5be38c];
export class DeliveryMission extends RoomMission {
  readonly kind = 'delivery' as const; id: string; name = 'Fast delivery';
  objectives: string[]; next = 0; path: THREE.Vector3[] = []; private k = 0; private t = 0;
  private parcel = new THREE.Group(); private box: THREE.Mesh; private swing = new THREE.Vector2(); private swingV = new THREE.Vector2(); private lastV = new THREE.Vector3(); private zone = new THREE.Group(); private dots: THREE.Mesh[] = [];
  /** way: the route on foot from a point to stop i, already leading around the walls. */
  constructor(public stops: Stop[], room: string, private way: (from: THREE.Vector3, i: number) => THREE.Vector3[]) {
    super(); this.id = `academy-delivery-${room}`; this.objectives = [`Bring ${stops.length} parcels: ${stops.map(s => s.name).join(', ')}.`, 'Follow the blue dots. Doors open for the drone.', 'Sink low over the circle to drop. A crash ends the run.'];
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 0.06, 4), new THREE.MeshBasicMaterial({ color: 0x20272f })); string.position.y = -0.09; this.box = parcel(COLORS[0]); this.box.position.y = -0.15; this.parcel.add(string, this.box); this.group.add(this.parcel, this.zone);
    const ring = new THREE.Mesh(new THREE.RingGeometry(NEAR - 0.05, NEAR, 48), glow(0xffb020)), beam = new THREE.Mesh(new THREE.CylinderGeometry(NEAR, NEAR, 1.2, 40, 1, true), glow(0xffb020, 0.1)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; beam.position.y = 0.62; this.zone.add(ring, beam);
  }
  setup(env: RoomEnv) { this.leg(env.fm.pos); }
  private leg(from: THREE.Vector3) {
    const s = this.stops[this.next]; for (const d of this.dots) d.removeFromParent(); this.dots = []; if (!s) { this.zone.visible = false; return; }
    this.zone.position.copy(s.at); (this.box.material as THREE.MeshBasicMaterial).color.set(COLORS[this.next % COLORS.length]);
    const p = this.way(from, this.next); this.path = [...p.map(q => q.clone().setY(q.y + 1.3)), s.at.clone().setY(s.at.y + 1.1)]; this.k = 0;
    let run = 0; const m = glow(0x3fd0ff, 0.75), g = new THREE.SphereGeometry(0.03, 10, 8);
    for (let i = 1; i < this.path.length; i++) { run += this.path[i].distanceTo(this.path[i - 1]); if (run < 0.55) continue; run = 0; const d = new THREE.Mesh(g, m); d.position.copy(this.path[i]); d.userData.i = i; this.group.add(d); this.dots.push(d); }
  }
  update(dt: number, env: RoomEnv) {
    const f = env.fm, s = this.stops[this.next]; this.t += dt; if (f.armed) this.elapsed += dt; if (!s) return;
    // how far along the way are you: the nearest point ahead counts, so a short cut is fine
    let near = 1.3; for (let i = this.k; i < this.path.length; i++) { const d = Math.hypot(this.path[i].x - f.pos.x, this.path[i].z - f.pos.z); if (d < near) { near = d; this.k = i; } }
    for (const d of this.dots) d.visible = d.userData.i > this.k && d.position.distanceTo(f.pos) > 0.7;
    // the parcel swings behind the drone's moves
    const h = f.heading() * Math.PI / 180, ax = (f.vel.x - this.lastV.x) / Math.max(dt, 1e-3), az = (f.vel.z - this.lastV.z) / Math.max(dt, 1e-3), n = Math.min(8, Math.ceil(dt / 0.006)), q = dt / n; this.lastV.copy(f.vel);
    for (let i = 0; i < n; i++) { this.swingV.x += (-THREE.MathUtils.clamp(ax, -9, 9) * 8 - this.swing.x * 85 - this.swingV.x * 3) * q; this.swingV.y += (-THREE.MathUtils.clamp(az, -9, 9) * 8 - this.swing.y * 85 - this.swingV.y * 3) * q; this.swing.addScaledVector(this.swingV, q).clampScalar(-0.8, 0.8); }
    // it hangs from the nose, so the camera sees it at the bottom of the picture
    this.parcel.position.set(f.pos.x + Math.sin(h) * 0.13, f.pos.y - 0.02, f.pos.z - Math.cos(h) * 0.13); this.parcel.rotation.set(-this.swing.y, -h, this.swing.x, 'XZY'); this.parcel.visible = f.phase !== 'crashed';
    this.zone.children[1].scale.setScalar(1 + 0.03 * Math.sin(this.t * 4));
    if (Math.hypot(f.pos.x - s.at.x, f.pos.z - s.at.z) < NEAR && f.pos.y - s.at.y < LOW && f.pos.y > s.at.y - 0.1) {
      const b = parcel(COLORS[this.next % COLORS.length]); b.position.set(s.at.x, s.at.y + 0.055, s.at.z); b.rotation.y = -h; this.group.add(b);
      this.next++; this.events.push('gate'); this.leg(f.pos);
      if (this.next >= this.stops.length) { this.parcel.visible = false; const t = +this.elapsed.toFixed(2); this.finish(true, t, [['Time', clock(t)], ['Parcels', `${this.stops.length} / ${this.stops.length}`], ['Drone', f.drone.name]], 'All delivered', true, f.drone.id); this.onDone?.(true, t, clock(t), true); }
    }
  }
  onCrash(env: RoomEnv) { this.finish(false, 0, [['Reason', 'Crashed'], ['Parcels', `${this.next} / ${this.stops.length}`], ['Time', clock(this.elapsed)]], 'Run over', true, env.fm.drone.id); this.onDone?.(false, 0, '', true); }
  private over(f: RoomEnv['fm']) { const s = this.stops[this.next]; return !!s && Math.hypot(f.pos.x - s.at.x, f.pos.z - s.at.z) < NEAR; }
  hint(env: RoomEnv) { return this.over(env.fm) ? 'Sink down to drop the parcel' : !this.next && this.elapsed < 14 && this.stops[0] ? `Bring the parcel to: ${this.stops[0].name}. Follow the blue dots, the doors open for you` : null; }
  objective(): Objective { const s = this.stops[this.next]; return { title: `PARCEL ${Math.min(this.next + 1, this.stops.length)} / ${this.stops.length}`, detail: `To: ${s?.name ?? ''} · ${clock(this.elapsed)}`, progress: this.path.length ? this.k / this.path.length : 0 }; }
  /** The marker runs ahead of you along the way, so it never points through a wall. */
  target() { return this.stops[this.next] ? this.path[Math.min(this.path.length - 1, this.k + 5)] ?? null : null; }
}
/** A small box with a strip of tape. */
function parcel(c: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.1), new THREE.MeshBasicMaterial({ color: c })), tape = new THREE.MeshBasicMaterial({ color: 0xf3ead8 });
  m.add(new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.077, 0.022), tape), new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.0765, 0.102), tape)); return m;
}
