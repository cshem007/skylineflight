import * as THREE from 'three';
import type { MissionEnv, Objective } from '../missions';
import type { MotorSound } from '../audio';
import { GUN_TIME, PH, type Party, type Player } from './party';
import { gridSpot, type Rivals } from './race';
import { ScoreRun } from './score';
import { Arena, type Step } from './tag';

// Guns & Rotors: drones with light guns, only in a room with friends. Everything that decides a fight is the same for every drone:
// speed, shield, gun and how big a target you are. The shooter's device sees the hit, the other one decides what it does.

/** Metres per second, the same for everybody. */ export const GUN_SPEED = 13;
/** Hits until you are out. */ const SHIELD = 5;
const ZONE: Step[] = [{ at: 0, r: 110, over: 0 }, { at: 60, r: 70, over: 18 }, { at: 120, r: 42, over: 15 }];
const EVERY = 0.2, COST = 0.09, SPEED = 55, LIFE = 1.25, RANGE = 60, TURN = 1.3, SIZE = 1, SIDE = 0.24, UPDOWN = 0.9;
interface Bolt { mesh: THREE.Mesh; v: THREE.Vector3; t: number; to: string; mine: boolean }
const F = new THREE.Vector3(0, 0, 1), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();

export class GunRun extends ScoreRun {
  name = 'Guns & Rotors'; objectives = ['Turn towards somebody. A red box means you have them.', 'Five hits and they are out for a moment. That is one point.', 'Your shield grows back when nobody hits you for 4 seconds. The circle closes twice.'];
  protected readonly head = 'GUNS & ROTORS'; protected readonly time = GUN_TIME; private arena!: Arena; private bolts: Bolt[] = []; private geo = new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6).rotateX(Math.PI / 2); private mats = new Map<string, THREE.MeshBasicMaterial>();
  shield = SHIELD; private charge = 1; private hot = false; private wait = 0; private quiet = 0; private lock: string | null = null; private goal: THREE.Vector3 | null = null; private trigger = false;
  constructor(party: Party, slot: number, private rivals: Rivals, private sound: MotorSound) { super(party, slot); }
  protected unit(n: number) { return `${n} ${n === 1 ? 'point' : 'points'}`; }
  get locked() { return !!this.lock; }
  setup(env: MissionEnv) { this.w = env.world; this.arena = new Arena(this.group, env.world, env.fm.home, ZONE); }
  rows() { return [[this.arena.c.x, this.arena.c.y, this.arena.c.z, 0, 0, -1, 1]]; }
  /** auto = a thumb cannot leave the stick on a phone: there it fires by itself when you have somebody. */
  fire(held: boolean, auto: boolean) { this.trigger = held || auto && !!this.lock; }
  update(dt: number, env: MissionEnv) {
    const P = this.party, c = P.clock(), f = env.fm; this.arena.at(Math.max(0, c ?? 0)); this.arena.hold(dt, f); this.fly(dt, f.pos); if (c === null || c < 0 || this.done) return;
    this.elapsed = c; f.battery = 1; const up = f.armed || f.phase === 'landed';
    if ((this.quiet += dt) > 4 && this.shield < SHIELD && up) this.shield = Math.min(SHIELD, this.shield + dt * 2);
    this.aim(env); this.wait -= dt; this.charge = Math.min(1, this.charge + dt * 0.3); if (this.hot && this.charge > 0.45) this.hot = false;
    if (this.trigger && !this.hot && this.wait <= 0 && f.armed && !this.rivals.safe) this.shoot(env);
    if (this.over(c)) { this.goal = this.lock = null; }
  }
  /** Who is in front of the camera, in reach and not behind a wall. A level camera cannot look up, so up and down is forgiving. */
  private aim(env: MissionEnv) {
    const f = env.fm, cam = q.copy(env.droneCam.quaternion).invert(); this.goal = null; this.lock = null; let near = 1e9, best = 1e9;
    for (const o of this.rivals.spots()) {
      if (!this.party.state.grid.includes(o.id) || o.ph !== PH.fly && o.ph !== PH.wait) continue; const d = o.pos.distanceTo(f.pos); if (d < near && !this.lock) { near = d; this.goal = o.pos; }
      a.copy(o.pos).sub(f.pos).applyQuaternion(cam); const side = Math.abs(Math.atan2(a.x, -a.z)), rise = Math.abs(Math.atan2(a.y, Math.hypot(a.x, a.z))), s = side * 40 + d; if (d > RANGE || side > SIDE + 0.8 / Math.max(1, d) || rise > UPDOWN || s >= best || d > 1 && this.w.probe(f.pos, b.copy(o.pos).sub(f.pos).divideScalar(d), d) < d - 0.6) continue;
      best = s; this.lock = o.id; this.goal = o.pos;
    }
  }
  private shoot(env: MissionEnv) {
    const f = env.fm, o = this.lock ? this.rivals.spots().find(x => x.id === this.lock) : null, p = f.pos.clone(); p.y -= 0.12; const d = new THREE.Vector3();
    if (o) d.copy(o.pos).addScaledVector(o.vel, o.pos.distanceTo(p) / SPEED).sub(p).normalize(); else env.droneCam.getWorldDirection(d);
    p.addScaledVector(d, 0.6); this.wait = EVERY; this.charge -= COST; if (this.charge < COST) this.hot = true; this.add(this.party.me, p, d, this.lock ?? '', true); this.party.shot(p.toArray(), d.toArray(), this.lock ?? ''); this.sound.zap(0);
  }
  private add(who: string, p: THREE.Vector3, d: THREE.Vector3, to: string, mine: boolean) {
    if (this.bolts.length > 90) return; const color = this.party.color(who); let m = this.mats.get(color); if (!m) this.mats.set(color, m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), toneMapped: false, fog: false }));
    const mesh = new THREE.Mesh(this.geo, m); mesh.position.copy(p); mesh.quaternion.setFromUnitVectors(F, d); this.group.add(mesh); this.bolts.push({ mesh, v: d.clone().multiplyScalar(SPEED), t: 0, to, mine });
  }
  /** Somebody else fired: show it. */
  seen(from: Player, p: number[], d: number[], to: string, ear: THREE.Vector3) { const at = new THREE.Vector3().fromArray(p), v = new THREE.Vector3().fromArray(d); if (v.lengthSq() < 0.5) return; this.add(from.id, at, v.normalize(), to, false); this.sound.zap(at.distanceTo(ear)); }
  private fly(dt: number, me: THREE.Vector3) {
    const all = this.bolts.length ? this.rivals.spots() : [];
    this.bolts = this.bolts.filter(x => {
      const p = x.mesh.position, goal = x.to === this.party.me ? me : all.find(o => o.id === x.to)?.pos, step = SPEED * dt; let gone = (x.t += dt) > LIFE;
      if (goal) { a.copy(goal).sub(p).normalize(); const now = b.copy(x.v).divideScalar(SPEED), ang = now.angleTo(a); if (ang > 0.001 && ang < 1.2) x.v.copy(now.lerp(a, Math.min(1, TURN * dt / ang)).normalize().multiplyScalar(SPEED)); }      // it bends a little: turn hard and it misses
      const dir = a.copy(x.v).divideScalar(SPEED);
      if (x.mine) for (const o of all) { if (o.ph !== PH.fly && o.ph !== PH.wait || !this.party.state.grid.includes(o.id)) continue; b.copy(o.pos).sub(p); const along = THREE.MathUtils.clamp(b.dot(dir), 0, step); if (b.addScaledVector(dir, -along).length() < SIZE) { this.party.strike(o.id); this.sound.ping(); gone = true; break; } }
      else if (goal && goal.distanceTo(p) < SIZE + step) gone = true;
      if (!gone && this.w.probe(p, dir, step) < step) gone = true; if (gone) { x.mesh.removeFromParent(); return false; }
      p.addScaledVector(dir, step); x.mesh.quaternion.setFromUnitVectors(F, dir); return true;
    });
  }
  /** A bolt reached you. True = that was the last of your shield. */
  struck() { this.quiet = 0; this.shield = Math.floor(this.shield) - 1; return this.shield <= 0; }
  moved() { this.shield = SHIELD; this.charge = 1; this.hot = false; this.quiet = 0; }
  /** Back in the air, away from the others. */
  spot(home: THREE.Vector3, homeYaw: number, radius: number) { const s = this.live ? this.arena.back(this.rivals.spots().map(o => o.pos)) : null; return s?.air ? { p: s.p, yaw: s.yaw!, air: true } : { p: gridSpot(this.w, home, homeYaw, radius, this.slot), yaw: homeYaw, air: false }; }
  target() { return this.done ? null : this.goal; }
  banner() { return this.countdown() ?? (this.hot ? 'Gun too hot' : this.arena.note()); }
  objective(): Objective { const s = this.standing(); return this.line(`Shield ${Math.max(0, Math.ceil(this.shield))} of ${SHIELD}. ${this.unit(this.points)}${s ? `. ${s}` : ''}`, this.charge); }
  dispose() { super.dispose(); this.geo.dispose(); for (const m of this.mats.values()) m.dispose(); }
}
