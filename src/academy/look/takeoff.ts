import * as THREE from 'three';
import { Avatar, STAND, blend, pose, type Pose, type V } from './avatar';
import { clamp01, mix, smooth } from './theme';

// "You take the drone out": from your own eyes the camera steps back, your avatar swings the bag off, kneels,
// takes the drone out, puts it on the floor, takes the radio, pulls the goggles down, and the camera goes into the lens.
// What you see next is the drone's own video. It can start anywhere there is a bit of floor: no launch pad.
//
// The module knows nothing about the game. Call update(dt) every frame, draw with `camera` until `done`,
// then switch to the drone's camera and draw the video start (flyHud.ts, `boot`).
// VR: pass vr = true. The camera is never moved; you see your own bag open at your feet, and the caller lowers the goggles (drawGoggles).

export type Cue = 'shrug' | 'bag' | 'zip' | 'spin' | 'floor' | 'click' | 'goggles' | 'dive' | 'link';
export interface TakeoffOptions {
  /** Your feet and the way you face (radians, 0 = -Z). */
  feet: THREE.Vector3; yaw: number;
  drone: THREE.Object3D;
  /** Height of the floor under a world point (default: your feet). */
  floorAt?: (x: number, z: number) => number;
  /** Free distance from a point along a direction (default: no walls). Keeps the camera on your side of the wall. */
  clear?: (from: THREE.Vector3, dir: THREE.Vector3, max: number) => number;
  /** Where your eyes are now, so the first frame is exactly what you were looking at. */
  eyes: THREE.PerspectiveCamera;
  /** The drone's picture, shown on the little screen in the goggles, so the dive lands in the same image. */
  feed?: THREE.Texture | null;
  quick?: boolean; vr?: boolean;
  cue?: (c: Cue) => void;
}

const KNEEL = pose({
  hip: [0, 0.5, 0.02], hipRot: [-0.1, -0.1, 0], chest: [-0.4, -0.2, 0], head: [-0.65, -0.45, 0], handR: [0.34, 0.45, -0.3], handL: [-0.16, 0.5, -0.36], elbowR: [1, 0.1, 0.6], elbowL: [-1, 0.2, 0.4],
  footR: [0.13, 0.15, 0.42], footL: [-0.13, 0.08, -0.36], kneeR: [0.12, -1, -0.7], kneeL: [-0.12, 0.6, -1], toeR: -1, toeL: 0
});
const BAG: V = [0.42, 0, -0.34], BAG_TURN = 1.15;
export const DRONE_SPOT: V = [0.02, 0, -0.68];

/** [time, pose]: the body passes through each pose at that time. */
const HOLD = pose({ chest: [-0.12, -0.08, 0], head: [-0.42, -0.22, 0.04], handR: [0.15, 0.98, -0.43], handL: [-0.12, 0.56, -0.32], elbowR: [1, -0.5, 0.2] }, KNEEL);
const RADIO = pose({ hip: [0, 0.925, 0], chest: [0.02, 0, 0], head: [-0.04, 0, 0], handR: [0.1, 1.1, -0.25], handL: [-0.1, 1.1, -0.25], elbowR: [0.7, -0.6, 0.5], elbowL: [-0.7, -0.6, 0.5], footR: [0.13, 0.08, 0.06], footL: [-0.13, 0.08, -0.06] });
const KEYS: [number, Pose][] = [
  [0, STAND],
  [0.5, pose({ hip: [0, 0.92, 0], chest: [-0.06, 0.3, 0.05], head: [-0.12, -0.25, 0], handR: [0.13, 1.27, -0.2], handL: [-0.2, 1.05, -0.02], elbowR: [1, -0.4, 0.2] })],
  [1.05, pose({ hip: [0, 0.8, 0], chest: [-0.35, -0.3, 0], head: [-0.4, -0.5, 0], handR: [0.42, 0.85, -0.18], handL: [-0.3, 0.9, -0.12], elbowR: [1, 0.2, 0.6], footR: [0.13, 0.11, 0.26], toeR: -0.4, footL: [-0.13, 0.08, -0.24] })],
  [1.65, KNEEL], [1.95, pose({ handR: [0.3, 0.52, -0.24] }, KNEEL)],
  [2.25, pose({ hip: [0.02, 0.48, -0.02], chest: [-0.62, -0.35, 0], handR: [0.4, 0.42, -0.34] }, KNEEL)],
  [2.8, HOLD], [3.45, pose({ handR: [0.13, 1.0, -0.45], head: [-0.36, -0.16, 0.06] }, HOLD)],
  [4.05, pose({ hip: [0, 0.45, -0.08], hipRot: [-0.4, 0, 0], chest: [-1.12, 0, 0], head: [-0.75, 0, 0], handR: [0.05, 0.17, -0.68], elbowR: [1, 0.5, 0.2], handL: [-0.2, 0.42, -0.42] }, KNEEL)],
  [4.5, pose({ chest: [-0.6, -0.35, 0], head: [-0.6, -0.5, 0], handR: [0.4, 0.44, -0.34] }, KNEEL)],
  [5.15, pose({ head: [-0.2, 0, 0], handR: [0.12, 1.1, -0.27], handL: [-0.09, 1.44, -0.2], elbowL: [-1, -0.5, 0.1] }, RADIO)],
  [5.38, pose({ head: [0.06, 0, 0], handL: [-0.095, 1.71, -0.14], elbowL: [-1, -0.2, -0.1] }, RADIO)],
  [5.68, pose({ head: [-0.02, 0, 0], handL: [-0.095, 1.62, -0.17], elbowL: [-1, -0.3, -0.1] }, RADIO)], [6.1, RADIO]
];
/** [time, angle around you in degrees (0 = behind, 90 = your right, 180 = in front), distance, height, what it looks at, field of view] */
type Shot = [number, number, number, number, V, number];
const SHOTS: Shot[] = [
  [0, 14, 1.0, 1.68, [0, 1.35, -0.4], 60], [0.75, 30, 1.8, 1.58, [0, 1.12, 0], 52], [1.15, 52, 1.8, 1.4, [0.1, 0.98, -0.05], 52], [1.65, 84, 1.7, 1.08, [0.1, 0.7, -0.15], 50], [2.35, 126, 1.5, 1.0, [0.14, 0.72, -0.24], 48],
  [2.95, 146, 0.92, 1.1, [0.08, 1.04, -0.42], 38], [3.4, 158, 0.86, 1.08, [0.07, 1.03, -0.44], 34], [4.1, 150, 1.7, 0.5, [0.05, 0.5, -0.24], 48], [4.65, 158, 1.75, 0.8, [0.04, 0.82, -0.1], 50],
  [5.25, 168, 1.35, 1.5, [0, 1.47, -0.02], 46], [5.68, 176, 0.98, 1.62, [0, 1.62, -0.05], 42], [6.2, 180, 0.185, 1.632, [0, 1.632, -0.05], 32]
];
const CUES: [number, Cue][] = [[0.35, 'shrug'], [1.5, 'bag'], [1.78, 'zip'], [2.98, 'spin'], [4.05, 'floor'], [4.6, 'click'], [5.45, 'goggles'], [5.75, 'dive']];
export const FULL = 6.2, QUICK_FROM = 3.3, VR_TIME = 3.4;

const eased = (keys: { t: number }[], t: number) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++; return { i, k: clamp01((t - keys[i].t) / (keys[i + 1].t - keys[i].t)) }; };
/** A smooth curve through numbers at uneven times (cubic, no overshoot at stops). */
function curve(ts: number[], vs: number[], t: number) {
  const n = ts.length; if (t <= ts[0]) return vs[0]; if (t >= ts[n - 1]) return vs[n - 1];
  let i = 0; while (t > ts[i + 1]) i++;
  const h = ts[i + 1] - ts[i], s = (t - ts[i]) / h, d = (j: number) => {
    if (j === 0 || j === n - 1) return 0; const a = (vs[j] - vs[j - 1]) / (ts[j] - ts[j - 1]), b = (vs[j + 1] - vs[j]) / (ts[j + 1] - ts[j]); return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  };
  const m0 = d(i) * h, m1 = d(i + 1) * h, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * vs[i] + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * vs[i + 1] + (s3 - s2) * m1;
}
const ST = SHOTS.map(s => s[0]), col = (f: (s: Shot) => number) => SHOTS.map(f), ANG = col(s => s[1]), RAD = col(s => s[2]), HGT = col(s => s[3]), LX = col(s => s[4][0]), LY = col(s => s[4][1]), LZ = col(s => s[4][2]), FOV = col(s => s[5]);

/** Where the pilot stands so that the drone ends up exactly on `pad`, nose along `yaw`. Pass the result as `feet`, with the same yaw. */
export function feetFor(pad: THREE.Vector3, yaw: number, out = new THREE.Vector3()) {
  const [x, , z] = DRONE_SPOT, c = Math.cos(yaw), s = Math.sin(yaw); return out.set(pad.x - (x * c + z * s), pad.y, pad.z - (-x * s + z * c));
}

export class Takeoff {
  camera: THREE.PerspectiveCamera; t: number; done = false;
  /** 0..1: how far the goggles are down (VR: draw them over your own view; PC: the avatar wears them). */
  goggles = 0;
  /** 0..1: how black the picture is as you go through the lens. */
  dark = 0;
  /** Where the drone stands at the end, and its heading. */
  readonly spot = new THREE.Vector3(); readonly yaw: number;
  private now: Pose = structuredClone(STAND); private cued = 0; private eyeP = new THREE.Vector3(); private eyeQ = new THREE.Quaternion(); private eyeFov: number; private end: number; private spin = 0;
  private v = new THREE.Vector3(); private w = new THREE.Vector3(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();

  constructor(private scene: THREE.Object3D, readonly avatar: Avatar, private o: TakeoffOptions) {
    this.camera = o.eyes.clone(); o.eyes.getWorldPosition(this.eyeP); o.eyes.getWorldQuaternion(this.eyeQ); this.eyeFov = o.eyes.fov; this.yaw = o.yaw;
    const r = avatar.root; r.position.copy(o.feet); r.rotation.set(0, o.yaw, 0); scene.add(r); r.updateMatrixWorld(true);
    r.localToWorld(this.spot.set(...DRONE_SPOT)); this.spot.y = o.floorAt?.(this.spot.x, this.spot.z) ?? o.feet.y;
    this.t = o.quick && !o.vr ? QUICK_FROM : 0; this.end = o.vr ? VR_TIME : FULL; while (CUES[this.cued]?.[0] < this.t) this.cued++;
    avatar.body.visible = !o.vr; avatar.bag.visible = true; avatar.setFade(1); avatar.wear(1, BAG, BAG_TURN); avatar.setLid(0); avatar.setGoggles(0); avatar.setFeed(o.feed ?? null); avatar.setScreen(0); avatar.radio.visible = false;
    scene.add(o.drone); this.update(0);
  }
  private cueAt(list: [number, Cue][]) { while (this.cued < list.length && this.t >= list[this.cued][0]) { const c = list[this.cued++][1]; this.o.cue?.(c); } }

  /** Jump to the end (any key, or a click). */
  skip() { this.t = this.end; this.cued = 99; this.update(0); }

  update(dt: number) {
    if (this.done) return;
    this.t = Math.min(this.end, this.t + dt);
    if (this.o.vr) this.vr(dt); else this.pc(dt);
    if (this.t >= this.end) { this.done = true; this.settle(); this.o.cue?.('link'); }
  }
  private body(t: number) {
    const { i, k } = eased(KEYS.map(x => ({ t: x[0] })), t); blend(KEYS[i][1], KEYS[i + 1][1], smooth(k), this.now); this.avatar.apply(this.now);
  }
  private pc(dt: number) {
    const a = this.avatar, t = this.t;
    a.wear(1 - smooth((t - 0.62) / 0.95), BAG, BAG_TURN); a.setLid(smooth((t - 1.75) / 0.35) * (1 - smooth((t - 4.75) / 0.4)));
    a.setGoggles(this.goggles = smooth((t - 5.36) / 0.32)); a.setScreen(smooth((t - 5.6) / 0.2) * (t < 5.95 ? 0.8 + 0.2 * Math.sin(t * 90) : 1));
    this.body(t); a.root.updateMatrixWorld(true);
    // the radio: out of the bag in the right hand, then between both hands
    a.radio.visible = t > 4.42; if (a.radio.visible) { const k = smooth((t - 5) / 0.35); a.palmR.getWorldPosition(this.v); a.root.worldToLocal(this.v); a.radio.position.set(mix(this.v.x, 0, k), mix(this.v.y, 1.09, k), mix(this.v.z, -0.335, k)); a.radio.rotation.set(mix(0.2, 0.45, k), mix(0.4, 0, k), 0); }
    this.placeDrone(t, dt, a.palmR, [2.25, 2.35], [3.75, 4.1]);
    this.shoot(t);
    this.dark = 0; this.cueAt(CUES);
  }
  /** The drone: hidden in the bag, then in the hand, then on the floor. */
  private placeDrone(t: number, dt: number, hand: THREE.Object3D, show: [number, number], down: [number, number]) {
    const d = this.o.drone, k = smooth((t - down[0]) / (down[1] - down[0])); d.visible = t > show[0];
    hand.getWorldPosition(this.v); this.v.y += 0.035 * (1 - k); d.position.lerpVectors(this.v, this.w.copy(this.spot).setY(this.spot.y + 0.012), k);
    // held up: nose turned a little to the camera so you see its face; on the floor: straight ahead
    const up = 1 - k; d.quaternion.setFromEuler(this.e.set(0.35 * up, this.yaw + up * (0.5 + Math.sin(t * 1.6) * 0.25), 0.18 * up, 'YXZ'));
    // the props blip once in the hand: it is alive
    const on = t > 2.95 && t < 3.5; this.spin = mix(this.spin, on ? 1 : 0, 1 - Math.exp(-dt * (on ? 9 : 4)));
    const props = (d.userData as { props?: THREE.Object3D[] }).props; props?.forEach((p, i) => { p.rotation.y += (i % 2 ? 1 : -1) * this.spin * dt * 60; });
  }
  private shoot(t: number) {
    const c = this.camera, a = THREE.MathUtils.degToRad(curve(ST, ANG, t)), r = curve(ST, RAD, t), root = this.avatar.root;
    const look = root.localToWorld(this.w.set(curve(ST, LX, t), curve(ST, LY, t), curve(ST, LZ, t)));
    const at = root.localToWorld(this.v.set(Math.sin(a) * r, curve(ST, HGT, t), Math.cos(a) * r));
    if (this.o.clear) { const dir = at.clone().sub(look), far = dir.length(), free = this.o.clear(look, dir.normalize(), far + 0.2) - 0.2; if (free < far) at.copy(look).addScaledVector(dir, Math.max(0.35, free)); }
    this.q.setFromRotationMatrix(this.m.lookAt(at, look, THREE.Object3D.DEFAULT_UP));
    // the first moment: leave your own eyes
    const k = this.o.quick ? 1 : smooth(t / 0.8);
    c.position.lerpVectors(this.eyeP, at, k); c.quaternion.slerpQuaternions(this.eyeQ, this.q, k); c.fov = mix(this.eyeFov, curve(ST, FOV, t), k); c.updateProjectionMatrix();
    // the end: straight in front of the little screen, until the drone's picture fills yours exactly
    const z = smooth((t - 5.8) / 0.4);
    if (z > 0) { const g = this.avatar.goggles, p = g.localToWorld(this.v.set(0, 0, -0.0935 - 0.0292 / Math.tan(THREE.MathUtils.degToRad(16)))), s = g.localToWorld(this.w.set(0, 0, -0.0935)); this.q.setFromRotationMatrix(this.m.lookAt(p, s, THREE.Object3D.DEFAULT_UP)); c.position.lerp(p, z); c.quaternion.slerp(this.q, z); c.fov = mix(c.fov, 32, z); c.updateProjectionMatrix(); }
    // your own head must not fill the picture while the camera is still inside it
    this.avatar.body.visible = c.position.distanceTo(root.localToWorld(this.v.set(0, 1.6, 0))) > 0.36 || t > 5;
  }
  private vr(dt: number) {
    const a = this.avatar, t = this.t; a.wear(0, BAG, BAG_TURN); a.setLid(smooth((t - 0.2) / 0.4)); a.apply(STAND); a.root.updateMatrixWorld(true);
    this.hold.position.set(0.16, 1.16, -0.45); if (!this.hold.parent) a.root.add(this.hold);
    // out of the bag, up to where you can see it, a blip, down to the floor. Slow and always in front of you.
    const up = smooth((t - 0.6) / 0.7); this.hold.position.lerpVectors(this.v.set(BAG[0], 0.42, BAG[2]), this.w.set(0.1, 1.12, -0.6), up); a.root.updateMatrixWorld(true);
    this.placeDrone(t + 1.55, dt, this.hold, [2.1, 2.2], [3.6, 4.3]);
    this.goggles = smooth((t - 2.75) / 0.55); this.dark = smooth((t - 3.2) / 0.2); this.cueAt([[0.15, 'zip'], [1.4, 'spin'], [2.6, 'floor'], [2.8, 'goggles']]);
  }
  private hold = new THREE.Object3D();
  /** The end state: you stand there with goggles and radio, the drone in front of you. */
  private settle() {
    const a = this.avatar; this.hold.removeFromParent(); a.body.visible = true; a.wear(0, BAG, BAG_TURN); a.setLid(0); a.setGoggles(1); a.setScreen(1); a.apply(RADIO); a.radio.visible = true; a.radio.position.set(0, 1.09, -0.335); a.radio.rotation.set(0.45, 0, 0);
    const d = this.o.drone; d.visible = true; d.position.copy(this.spot).setY(this.spot.y + 0.012); d.rotation.set(0, this.yaw, 0); this.goggles = 1; a.root.updateMatrixWorld(true);
  }
  private idleT = 0;
  /** While you fly: your avatar stays in the room, breathes, and its thumbs do what yours do. */
  idle(dt: number, sticks: { throttle: number; yaw: number; pitch: number; roll: number }) {
    this.idleT += dt; const b = Math.sin(this.idleT * 1.7), a = this.avatar; blend(RADIO, RADIO, 0, this.now);
    this.now.chest = [0.02 + b * 0.008, sticks.yaw * -0.05, 0]; this.now.head = [-0.04 + b * 0.01, sticks.yaw * -0.12, sticks.roll * -0.06]; this.now.hip = [Math.sin(this.idleT * 0.5) * 0.008, 0.925, 0];
    a.setSticks(sticks); a.apply(this.now);
  }
  dispose() { this.scene.remove(this.avatar.root); this.hold.removeFromParent(); }
}
