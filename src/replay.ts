import * as THREE from 'three';
import type { World } from './world';

/** The last seconds before a crash, seen from outside, slower and slower. */
const KEEP = 5, SLOW = 1.1;      // seconds kept; the last bit before the hit runs at a quarter of the speed
export class Replay {
  private tape: number[][] = []; private now = 0; private hit = 0; private t = -1; private start = 0;
  private a = new THREE.Vector3(); private q = new THREE.Quaternion(); private look = new THREE.Matrix4(); private eye = new THREE.Vector3(); private aim = new THREE.Vector3();
  readonly cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 4000);
  clear() { this.tape = []; this.now = this.hit = 0; this.t = -1; }
  /** Every frame in the air, and a moment longer after the crash. */
  record(dt: number, p: THREE.Vector3, q: THREE.Quaternion, throttle: number, crashed: boolean) {
    this.now += dt; if (crashed && !this.hit) this.hit = this.now; if (!crashed && this.hit) { this.clear(); return; }
    if (this.hit && this.now - this.hit > 1) return;
    this.tape.push([this.now, p.x, p.y, p.z, q.x, q.y, q.z, q.w, throttle]); while (this.tape.length && this.tape[0][0] < this.now - KEEP - 1) this.tape.shift();
  }
  get ready() { return this.hit > 0 && this.tape.length > 20 && this.hit - this.tape[0][0] > 0.8; }
  get on() { return this.t >= 0; }
  stop() { this.t = -1; }
  /** Picks a spot like a cameraman would: beside the last bit of the flight, a little higher, with a free view of the hit. */
  play(world: World) {
    this.start = this.t = Math.max(this.tape[0][0], this.hit - KEEP); const at = this.sample(this.hit).clone(), from = this.sample(this.hit - 1).clone(), way = at.clone().sub(from).setY(0); if (way.lengthSq() < 0.01) way.set(0, 0, 1); way.normalize();
    let best = -1; const d = new THREE.Vector3(), c = new THREE.Vector3(), base = at.clone().addScaledVector(way, -0.6).add(d.set(0, 0.5, 0));
    for (const deg of [115, -115, 90, -90, 145, -145, 60, -60, 180]) for (const up of [0.25, 0.6]) {
      d.copy(way).applyAxisAngle(THREE.Object3D.DEFAULT_UP, deg * Math.PI / 180).setY(up).normalize(); const free = Math.min(8, world.probe(base, d, 8.5) - 0.4); c.copy(base).addScaledVector(d, Math.max(0.6, free));
      const l = d.copy(from).sub(c), n = l.length(), sees = world.probe(c, l.divideScalar(Math.max(n, 0.01)), n) > n - 0.5 ? 1 : 0, s = Math.min(free, 6) + sees * 3; if (s > best) { best = s; this.eye.copy(c); }
    }
    this.aim.copy(this.sample(this.start));
  }
  private sample(t: number) {
    const T = this.tape; let i = T.findIndex(r => r[0] > t); if (i < 0) i = T.length - 1; i = Math.max(1, i); const a = T[i - 1], b = T[i], k = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-6, b[0] - a[0])));
    this.a.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k); this.q.set(a[4], a[5], a[6], a[7]).slerp(new THREE.Quaternion(b[4], b[5], b[6], b[7]), k); return this.a;
  }
  /** Moves the drone and the camera one frame on. False when the film is over. */
  step(dt: number, drone: THREE.Object3D, radius: number): { slow: boolean; throttle: number; hitNow: boolean } | null {
    const slow = this.t > this.hit - SLOW, was = this.t; this.t += dt * (slow ? 0.25 : 1); const end = this.tape[this.tape.length - 1][0]; if (this.t > Math.min(end, this.hit + 0.9)) { this.t = -1; return null; }
    const p = this.sample(this.t); drone.position.copy(p); drone.quaternion.copy(this.q); this.aim.lerp(p, 1 - Math.exp(-dt * 9));
    this.cam.position.copy(this.eye); this.look.lookAt(this.eye, this.aim, THREE.Object3D.DEFAULT_UP); this.cam.quaternion.setFromRotationMatrix(this.look);
    const far = this.eye.distanceTo(p), fov = THREE.MathUtils.clamp(2 * Math.atan(Math.max(0.7, radius * 4.5) / Math.max(1, far)) * 57.3, 5, 55); this.cam.fov += (fov - this.cam.fov) * (was === this.start ? 1 : 1 - Math.exp(-dt * 5));
    const i = Math.max(0, this.tape.findIndex(r => r[0] > this.t)); return { slow, throttle: this.t < this.hit ? this.tape[i][8] : 0, hitNow: was < this.hit && this.t >= this.hit };
  }
}
