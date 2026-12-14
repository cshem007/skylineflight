import * as THREE from 'three';
import type { Physics } from './physics';

/** First-person walking: capsule with steps, stairs and sliding along walls (Rapier character controller). */
export class Walker {
  yaw = 0; pitch = 0;
  feet = new THREE.Vector3();
  eyeHeight = 1.62;
  private vy = 0; grounded = true;
  private bob = 0;

  constructor(private phys: Physics) { }

  place(feet: THREE.Vector3, yaw: number) {
    this.phys.placeWalker(feet); this.feet.copy(this.phys.walkerFeet()); this.yaw = yaw; this.pitch = 0; this.vy = 0;
  }

  /** move: x = right, z = forward, each -1..1. look: radians to turn this frame. */
  update(dt: number, move: { x: number; z: number }, run: boolean, look: { yaw: number; pitch: number }) {
    this.yaw += look.yaw; this.pitch = THREE.MathUtils.clamp(this.pitch + look.pitch, -1.35, 1.35);
    let mx = move.x, mz = move.z; const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }
    const speed = run ? 3.6 : 2.0, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const vx = (-s * mz + c * mx) * speed, vz = (-c * mz - s * mx) * speed;
    this.vy = this.grounded ? -2 : Math.max(-20, this.vy - 9.81 * dt);
    this.grounded = this.phys.moveWalker(new THREE.Vector3(vx * dt, this.vy * dt, vz * dt));
    this.phys.world.step();
    this.feet.copy(this.phys.walkerFeet());
    this.bob += Math.hypot(vx, vz) * dt * (this.grounded ? 1 : 0);
  }

  /** Camera pose for PC (eyes, with a very small step bob). */
  applyTo(cam: THREE.Camera) {
    cam.position.set(this.feet.x, this.feet.y + this.eyeHeight + Math.sin(this.bob * 5.2) * 0.012, this.feet.z);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
  forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
}
