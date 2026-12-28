import * as THREE from 'three';
import { HOT } from './theme';

/** Arrows on the floor that show the way: a light runs along them towards the goal. One draw call.
 *  The caller finds the route (points on the floor, from you to the goal). */
export class Trail {
  mesh: THREE.InstancedMesh; private n = 0; private t = 0; private at: number[] = []; private col = new THREE.Color();
  constructor(private max = 90) {
    const s = new THREE.Shape(); s.moveTo(0, 0.13); s.lineTo(0.17, -0.05); s.lineTo(0.17, -0.13); s.lineTo(0, 0.045); s.lineTo(-0.17, -0.13); s.lineTo(-0.17, -0.05); s.closePath();
    this.mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), max); this.mesh.frustumCulled = false; this.mesh.count = 0;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, this.col.set(HOT));
  }
  set(pts: THREE.Vector3[], gap = 0.75) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1); this.n = 0; this.at = []; let left = gap * 0.8, run = 0;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), l = d.length(); if (l < 1e-3) continue; d.divideScalar(l); let s = left; for (; s < l && this.n < this.max; s += gap) { q.setFromAxisAngle(up, Math.atan2(-d.x, -d.z)); m.compose(a.clone().addScaledVector(d, s).add(new THREE.Vector3(0, 0.015, 0)), q, one); this.mesh.setMatrixAt(this.n++, m); this.at.push(run + s); } left = s - l; run += l; }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(dt: number) { this.t += dt * 5; for (let i = 0; i < this.n; i++) { const w = ((this.at[i] - this.t) % 7 + 7) % 7, k = Math.max(0, 1 - w / 2.2); this.mesh.setColorAt(i, this.col.set(HOT).lerp(new THREE.Color(0xffffff), k * 0.75)); } if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}
