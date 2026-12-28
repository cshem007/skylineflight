import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from '../physics';
import type { DoorLeaf, Manifest, ShutDoor } from './manifest';
import { space } from './manifest';
import { Panel } from '../ui/panel';

// The doors of the school. A room that was scanned has a leaf that swings: press the button, or just walk into it.
// It also opens by itself in front of a flying drone, which has no hands. Doors of rooms that were not scanned
// stay shut and carry a sign, so they never look like a door that is broken.

const SWING = 0.8, UP = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();

export class Door {
  /** 0 = shut, 1 = open. */
  t = 0; want = 0; private push = 0;
  readonly name: string;
  readonly center: THREE.Vector3; readonly normal: THREE.Vector3;      // of the shut leaf
  private pivot = new THREE.Group();
  private col: RAPIER.Collider;
  constructor(readonly def: DoorLeaf, leaf: THREE.Object3D, name: string, phys: Physics) {
    this.name = name;
    const hinge = new THREE.Vector3(def.hinge[0], def.y, def.hinge[1]), along = new THREE.Vector3(def.along[0], 0, def.along[1]);
    this.center = hinge.clone().addScaledVector(along, def.w / 2); this.normal = new THREE.Vector3(along.z, 0, -along.x);
    // the leaf is modelled open, in world coordinates: hang it on a pivot at the hinge
    const parent = leaf.parent!; this.pivot.position.copy(hinge); parent.add(this.pivot); this.pivot.add(leaf); leaf.position.sub(hinge);
    this.col = phys.addDoor(def.w, def.h); this.pose(); this.solid(true);
  }
  private pose() {
    const d = this.def, e = this.t * this.t * (3 - 2 * this.t), a = d.open * e; this.pivot.rotation.y = a - d.open;
    const dir = tmp.set(d.along[0], 0, d.along[1]).applyAxisAngle(UP, a), q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-dir.z, dir.x));
    this.col.setTranslation({ x: d.hinge[0] + dir.x * d.w / 2, y: d.y + d.h / 2, z: d.hinge[1] + dir.z * d.w / 2 }); this.col.setRotation(q);
  }
  private solid(on: boolean) { if (this.col.isEnabled() !== on) this.col.setEnabled(on); }
  /** Distance from a point to the leaf where it hangs now (on the floor plan). */
  private gap(p: THREE.Vector3) {
    const d = this.def, dir = tmp.set(d.along[0], 0, d.along[1]).applyAxisAngle(UP, d.open * this.t), x = p.x - d.hinge[0], z = p.z - d.hinge[1], s = THREE.MathUtils.clamp(x * dir.x + z * dir.z, 0, d.w);
    return Math.hypot(x - dir.x * s, z - dir.z * s);
  }
  near(p: THREE.Vector3, r: number) { return Math.abs(p.y - this.def.y) < 2.4 && Math.hypot(p.x - this.center.x, p.z - this.center.z) < r; }
  get shut() { return this.want === 0; }
  /** Walking into a shut door opens it: `move` is the direction you walk in (zero when you stand still). */
  lean(p: THREE.Vector3, move: THREE.Vector3, dt: number) {
    if (this.want || !this.near(p, 0.95)) { this.push = 0; return false; }
    const side = Math.sign(tmp.subVectors(p, this.center).dot(this.normal)) || 1, into = -move.dot(this.normal) * side;
    this.push = into > 0.4 ? this.push + dt : 0;
    if (this.push > 0.12) { this.want = 1; this.push = 0; return true; } return false;
  }
  update(dt: number, bodies: THREE.Vector3[]) {
    if (this.t !== this.want) { this.t = THREE.MathUtils.clamp(this.t + Math.sign(this.want - this.t) * dt / SWING, 0, 1); this.pose(); this.solid(false); return true; }
    // a leaf only becomes solid once it hangs still and nobody stands in it
    else if (!this.col.isEnabled() && bodies.every(b => Math.abs(b.y - this.def.y) > 2.4 || this.gap(b) > 0.34)) { this.solid(true); return true; }
    return false;
  }
}

export class Doors {
  list: Door[] = []; shut: ShutDoor[]; signs = new THREE.Group();
  constructor(m: Manifest, root: THREE.Object3D, phys: Physics) {
    root.updateMatrixWorld(true);
    for (const d of m.doors ?? []) { const leaf = root.getObjectByName(d.node); if (leaf) this.list.push(new Door(d, leaf, space(m, d.room)?.name ?? d.room, phys)); else console.warn(`door ${d.node} is not in the model`); }
    this.shut = m.shut ?? []; for (const s of this.shut) this.signs.add(sign(s));
  }
  update(dt: number, bodies: THREE.Vector3[], drone: THREE.Vector3 | null) {
    let moved = false; for (const d of this.list) { if (drone && !d.want && d.near(drone, 2)) d.want = 1; moved = d.update(dt, bodies) || moved; } return moved;
  }
  /** The closest door; with a yaw, a door you look at wins over one beside you. */
  nearest(p: THREE.Vector3, r: number, yaw?: number) {
    const far = (d: Door) => { const x = d.center.x - p.x, z = d.center.z - p.z, l = Math.hypot(x, z) || 1; return yaw === undefined ? l : l + (1 + (x * Math.sin(yaw) + z * Math.cos(yaw)) / l) * 0.8; };
    return this.list.filter(d => d.near(p, r)).sort((a, b) => far(a) - far(b))[0] ?? null;
  }
  shutNear(p: THREE.Vector3, r: number) { return this.shut.find(s => Math.abs(p.y - s.y) < 1.5 && Math.hypot(p.x - s.x, p.z - s.z) < r) ?? null; }
}
/** Red and white tape sign across a door that does not open. */
function sign(s: ShutDoor) {
  const p = new Panel(640, 200), g = p.g; p.begin();
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 640, 200); g.save(); g.beginPath(); g.rect(0, 0, 640, 30); g.rect(0, 170, 640, 30); g.clip(); g.fillStyle = '#c8322b';
  for (let x = -200; x < 700; x += 60) { g.beginPath(); g.moveTo(x, 200); g.lineTo(x + 30, 200); g.lineTo(x + 230, 0); g.lineTo(x + 200, 0); g.fill(); } g.restore();
  p.text('CLOSED', 320, 98, 60, '#c8322b', 'center', 700); p.text(`${s.name}: not scanned yet`, 320, 146, 32, '#23303a', 'center', 600); p.end();
  const m = p.mesh(Math.min(0.8, s.w - 0.14)); m.position.set(s.x + Math.sin(s.yaw) * 0.075, s.y + 1.32, s.z + Math.cos(s.yaw) * 0.075); m.rotation.y = s.yaw; (m.material as THREE.MeshBasicMaterial).color.set(0xd8d8d8); return m;
}
