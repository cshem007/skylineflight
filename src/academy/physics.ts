import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { collisionBuffers } from './building/loader';

// One Rapier world for the building. Collision groups keep the walker and the drone apart:
// both hit the building and the people in it, never each other, and rays only see the building.
const G_STATIC = 0x0001, G_WALKER = 0x0002, G_DRONE = 0x0004, G_PEOPLE = 0x0008;
const groups = (member: number, filter: number) => (member << 16) | filter;
export const RAY_STATIC = groups(0xffff, G_STATIC);

export class Physics {
  world!: RAPIER.World;
  building!: RAPIER.Collider;
  drone!: RAPIER.RigidBody; droneCol!: RAPIER.Collider;
  walker!: RAPIER.RigidBody; walkerCol!: RAPIER.Collider;
  cc!: RAPIER.KinematicCharacterController;
  /** walker capsule: feet at the body origin minus this */
  readonly walkerHalf = 0.55; readonly walkerRadius = 0.26;

  async init() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });   // gravity: the flight model and the walker apply their own
    this.world.timestep = 1 / 120;
  }

  setBuilding(meshes: THREE.Mesh[]) {
    const { verts, ind } = collisionBuffers(meshes);
    if (!ind.length) throw new Error('The building has no collision triangles');
    this.building = this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, ind).setFriction(0.6).setRestitution(0.1).setCollisionGroups(groups(G_STATIC, 0xffff)));

    this.walker = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1, 0));
    this.walkerCol = this.world.createCollider(RAPIER.ColliderDesc.capsule(this.walkerHalf, this.walkerRadius).setCollisionGroups(groups(G_WALKER, G_STATIC)), this.walker);
    this.cc = this.world.createCharacterController(0.02);
    this.cc.enableAutostep(0.32, 0.18, false);
    this.cc.enableSnapToGround(0.35);
    this.cc.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(50));
    this.cc.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(60));
    this.cc.setApplyImpulsesToDynamicBodies(false);

    this.drone = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -50, 0).lockRotations().setCcdEnabled(true).setGravityScale(0));
    this.droneCol = this.world.createCollider(RAPIER.ColliderDesc.ball(0.06).setRestitution(0.25).setFriction(0.3).setCollisionGroups(groups(G_DRONE, G_STATIC | G_PEOPLE)), this.drone);
    this.world.step();   // build the broad phase so rays work at once
  }

  /** Extra static geometry (outdoor terrain, trees, fence): collides like the building. */
  addStatic(meshes: THREE.Mesh[]) {
    const { verts, ind } = collisionBuffers(meshes); if (!ind.length) return;
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(verts, ind).setFriction(0.7).setRestitution(0.1).setCollisionGroups(groups(G_STATIC, 0xffff)));
    this.world.step();
  }

  /** A door leaf: a box that can be moved and switched off while it swings. */
  addDoor(w: number, h: number) { return this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, 0.022).setFriction(0.5).setRestitution(0.1).setCollisionGroups(groups(G_STATIC, 0xffff))); }
  /** Somebody in the school: an upright post that the drone and you cannot go through. Straight sides, so nobody climbs on it. */
  addPerson(tall: number) { const c = this.world.createCollider(RAPIER.ColliderDesc.cylinder(tall / 2, 0.19).setFriction(0.2).setRestitution(0.1).setCollisionGroups(groups(G_PEOPLE, G_DRONE | G_WALKER))); c.setEnabled(false); return c; }
  /** Is there room for an upright body (radius r, from 0.25 m above y to the top) here? Doors do not count: they open. */
  standFree(x: number, y: number, z: number, r = 0.24, top = 1.7) {
    const half = (top - 0.25) / 2 - r;
    return !this.world.intersectionWithShape({ x, y: y + 0.25 + r + half, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(half, r), undefined, groups(0xffff, G_STATIC), undefined, undefined, c => c.handle === this.building.handle);
  }

  setDroneRadius(r: number) { this.world.removeCollider(this.droneCol, false); this.droneCol = this.world.createCollider(RAPIER.ColliderDesc.ball(r).setRestitution(0.25).setFriction(0.3).setCollisionGroups(groups(G_DRONE, G_STATIC | G_PEOPLE)), this.drone); }

  /** Distance to the building along a ray, or Infinity. */
  ray(from: THREE.Vector3, dir: THREE.Vector3, max: number) {
    const hit = this.world.castRay(new RAPIER.Ray(from, dir), max, true, undefined, RAY_STATIC);
    return hit ? hit.timeOfImpact : Infinity;
  }
  rayNormal(from: THREE.Vector3, dir: THREE.Vector3, max: number) {
    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(from, dir), max, true, undefined, RAY_STATIC);
    return hit ? { t: hit.timeOfImpact, n: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z) } : null;
  }
  /** Height of the first surface below a point (within 30 m), or -Infinity. */
  groundBelow(p: THREE.Vector3, lift = 0.3) {
    const from = new THREE.Vector3(p.x, p.y + lift, p.z), d = this.ray(from, DOWN, 30);
    return Number.isFinite(d) ? from.y - d : -Infinity;
  }

  /* ---------- walker ---------- */
  walkerFeet() { const t = this.walker.translation(); return new THREE.Vector3(t.x, t.y - this.walkerHalf - this.walkerRadius, t.z); }
  placeWalker(feet: THREE.Vector3) {
    const y = feet.y + this.walkerHalf + this.walkerRadius + 0.02;
    this.walker.setTranslation({ x: feet.x, y, z: feet.z }, true); this.walker.setNextKinematicTranslation({ x: feet.x, y, z: feet.z });
    this.world.step();
  }
  /** Move the walker by `delta` (metres) with sliding, steps and stairs. Returns true when standing on something. */
  moveWalker(delta: THREE.Vector3) {
    this.cc.computeColliderMovement(this.walkerCol, delta, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, groups(G_WALKER, G_STATIC | G_PEOPLE));
    const m = this.cc.computedMovement(), t = this.walker.translation();
    this.walker.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    return this.cc.computedGrounded();
  }

  /* ---------- drone ---------- */
  placeDrone(p: THREE.Vector3) { this.drone.setTranslation(p, true); this.drone.setLinvel({ x: 0, y: 0, z: 0 }, true); }
  /** Spots to stand on along a column: floor heights with at least `headroom` of free space above, highest first. */
  standingSpots(x: number, z: number, top: number, bottom: number, headroom = 2.0) {
    const out: number[] = []; let y = top;
    for (let i = 0; i < 200 && y > bottom; i++) {
      const from = new THREE.Vector3(x, y, z), d = this.ray(from, DOWN, y - bottom); if (!Number.isFinite(d)) break;
      const hy = y - d, up = this.ray(new THREE.Vector3(x, hy + 0.05, z), UP, headroom);
      if (up >= headroom - 0.05) out.push(hy);
      y = hy - 0.05;
    }
    return out;
  }
}
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
