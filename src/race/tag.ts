import * as THREE from 'three';
import type { Drone, FlightMode } from '../drones';
import { DRONES } from '../drones';
import type { FlightModel } from '../flight';
import type { World } from '../world';
import type { Flyby, MotorSound } from '../audio';
import { EASY } from '../easy';
import { buildDrone } from '../fleet';
import { freeModel, setReflections, spinProps, type DroneModel } from '../models';
import { Mission, type MissionEnv, type Objective } from '../missions';
import { PH, TAG_TIME, type Party } from './party';
import { RaceRun, gridSpot, nameTag, type Rivals } from './race';

// Tag. One drone is "it"; get close to somebody and they are. Three minutes, and whoever was "it" the shortest wins.
// Everybody flies at the same speed and "it" is a little faster, inside a circle around the start, so it works in any city.

/** From this close you have tagged somebody, metres. */ export const REACH = 3.2;
/** Seconds: a head start for the others, and a pause after every tag so it does not bounce back. */ const HEAD = 5, PAUSE = 2.5;
const RADIUS = 150, TOP = 45, SPEED = 12, FASTER = 13.5, RED = 0xff5a4d;
const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const secs = (s: number) => `${Math.round(s)} s as it`;

/** Your drone with one mode, equally fast for everybody. */
export function tagDrone(d: Drone, easy: boolean): Drone {
  const m: FlightMode = easy ? { ...EASY, vmax: SPEED, yawRate: 105, accel: 9 } : { id: 'N', name: 'Normal', kind: 'assisted', vmax: SPEED, vUp: 6, vDown: 6, yawRate: 125, accel: 10, stabilisedCam: true };
  return { ...d, avoidance: false, modes: [m] };
}

/** The circle everybody stays in, and the light on whoever is "it". */
class Arena {
  readonly c = new THREE.Vector3(); private wall: THREE.Mesh; private mark = new THREE.Group(); private last = new THREE.Vector3(); private lastYaw = 0; private t = 0;
  constructor(group: THREE.Group, private world: World, home: THREE.Vector3) {
    const b = world.bounds, mid = (v: number, lo: number, hi: number) => hi - lo < 180 ? (lo + hi) / 2 : THREE.MathUtils.clamp(v, lo + 90, hi - 90); this.c.set(mid(home.x, b.min.x, b.max.x), home.y, mid(home.z, b.min.z, b.max.z)); this.last.copy(home);
    const g = new THREE.CylinderGeometry(RADIUS + 1, RADIUS + 1, 90, 72, 1, true), y = g.getAttribute('position'), a = new Float32Array(y.count * 4); for (let i = 0; i < y.count; i++) a.set([0.25, 0.82, 1, y.getY(i) > 0 ? 0 : 1], i * 4); g.setAttribute('color', new THREE.BufferAttribute(a, 4));
    this.wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, opacity: 0.1 })); this.wall.position.copy(this.c).setY(this.c.y + 25);
    const m = new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false, fog: false }), H = 60, q = new THREE.CylinderGeometry(0.5, 0.5, H, 12, 1, true).translate(0, H / 2 + 1, 0), p = q.getAttribute('position'), k = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) k.set([1, 0.35, 0.3, 0.6 * (1 - p.getY(i) / H)], i * 4); q.setAttribute('color', new THREE.BufferAttribute(k, 4));
    this.mark.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 20, 14), m), new THREE.Mesh(q, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }))); this.mark.visible = false; group.add(this.wall, this.mark);
  }
  /** Keep the drone inside, softly, and remember the last good place to come back to. */
  hold(dt: number, f: FlightModel) {
    const x = f.pos.x - this.c.x, z = f.pos.z - this.c.z, r = Math.hypot(x, z) || 1, out = (f.vel.x * x + f.vel.z * z) / r; (this.wall.material as THREE.MeshBasicMaterial).opacity = 0.06 + 0.4 * THREE.MathUtils.clamp((r - RADIUS + 45) / 45, 0, 1);
    if (f.phase === 'crashed') return;
    if (r > RADIUS && out > -1.5) { f.vel.x -= x / r * (out + 1.5); f.vel.z -= z / r * (out + 1.5); }
    if (f.pos.y > this.c.y + TOP && f.vel.y > 0) f.vel.y = 0;
    if ((this.t += dt) > 0.4 && f.phase === 'flying' && r < RADIUS) { this.t = 0; if (this.world.probe(f.pos, new THREE.Vector3(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)), 4) > 3 && f.pos.y - this.world.groundBelow(f.pos) > 1) { this.last.copy(f.pos); this.lastYaw = f.yaw; } }
  }
  /** After a crash: the last good place, a little higher. */
  back(home: THREE.Vector3) { const p = this.last.clone(); p.y += Math.min(2, Math.max(0, this.world.probe(p, new THREE.Vector3(0, 1, 0), 4) - 1)); return { p, yaw: this.lastYaw, air: p.distanceTo(home) > 2 }; }
  light(at: THREE.Vector3 | null) { this.mark.visible = !!at; if (at) this.mark.position.copy(at); }
  inside(x: number, z: number, m = 0) { return Math.hypot(x - this.c.x, z - this.c.z) < RADIUS - m; }
}
const setSpeed = (f: FlightModel, it: boolean) => { f.mode.vmax = it ? FASTER : SPEED; f.battery = 1; };

/** With your group. It runs on the same rails as a race: one start for everybody, results at the end. */
export class TagRun extends RaceRun {
  id = 'race'; name = 'Tag'; objectives = ['One of you is it. Get within 3 metres to pass it on.', 'Three minutes. Whoever was it the shortest wins.'];
  private arena!: Arena; private near: { id: string; pos: THREE.Vector3; d: number } | null = null; private itAt: THREE.Vector3 | null = null; private gap = 0; private paused = false;
  constructor(party: Party, slot: number, private rivals: Rivals) { super(party, slot); }
  setup(env: MissionEnv) { this.w = env.world; this.arena = new Arena(this.group, env.world, env.fm.home); }
  /** There are no rings; the room still wants to know that this device is ready. */
  rows() { return [[this.arena.c.x, this.arena.c.y, this.arena.c.z, 0, 0, -1, 1]]; }
  course() { /* none */ }
  get mine() { return this.party.tag.it === this.party.me; }
  update(dt: number, env: MissionEnv) {
    const P = this.party, c = P.clock(), f = env.fm; this.arena.hold(dt, f); if (c === null || c < 0 || this.done) { this.arena.light(null); return; }
    this.elapsed = c; const T = P.tag, others = this.rivals.spots(); setSpeed(f, this.mine);
    this.near = null; this.itAt = null; for (const o of others) { if (!P.state.grid.includes(o.id)) continue; const d = o.pos.distanceTo(f.pos); if (o.id === T.it) { this.itAt = o.pos; this.gap = d; } if (!this.near || d < this.near.d) this.near = { id: o.id, pos: o.pos, d }; }
    this.arena.light(this.itAt);
    if (this.mine && !this.paused && c > HEAD && c - T.since > (T.n ? PAUSE : 0) && f.armed) for (const o of others) if (P.state.grid.includes(o.id) && o.ph !== PH.crash && o.ph !== PH.safe && o.ph !== PH.done && o.pos.distanceTo(f.pos) < REACH) { P.passTag(o.id, c); break; }
    const left = P.state.grid.filter(id => P.players.has(id)).length;
    if (c >= TAG_TIME || left < 2) { P.finish(+(P.tagTime(P.me, Math.min(c, TAG_TIME)) + 0.01).toFixed(2)); this.finish(true, 0, [], left < 2 ? 'Everybody else left' : '', true); this.arena.light(null); this.refresh(); }
  }
  /** Paused people cannot tag. */ pause(on: boolean) { this.paused = on; }
  spot(home: THREE.Vector3, homeYaw: number, radius: number) { const b = this.live ? this.arena.back(home) : null; return b?.air ? b : { p: gridSpot(this.w, home, homeYaw, radius, this.slot), yaw: homeYaw, air: false }; }
  target() { return this.mine && !this.done ? this.near?.pos ?? null : null; }
  banner(): string | null { const T = this.party.tag, c = this.elapsed; return c < HEAD ? this.mine ? `You are it! Wait ${Math.ceil(HEAD - c)}` : `${this.itName()} is it. Fly away!` : c - T.since < 2.5 && T.n ? this.mine ? 'You are it!' : `${this.itName()} is it now` : TAG_TIME - c < 10 ? clock(TAG_TIME - c) : null; }
  private itName() { return this.party.players.get(this.party.tag.it)?.name ?? 'Somebody'; }
  objective(): Objective {
    const c = this.party.clock(); if (c === null || c < 0) return { title: 'TAG', detail: c === null ? 'Waiting for everybody to be ready' : 'Get ready' };
    return { title: `TAG  ${clock(TAG_TIME - c)}`, detail: this.mine ? `You are it${this.near ? `. ${this.party.players.get(this.near.id)?.name ?? ''} is ${Math.round(this.near.d)} m away` : ''}` : `${this.itName()} is it${this.itAt ? `, ${Math.round(this.gap)} m away` : ''}` };
  }
  refresh() {
    const r = this.result; if (!r) return; const P = this.party, end = Math.min(this.elapsed, TAG_TIME), l = [...P.players.values()].filter(p => P.results.has(p.id) || P.state.grid.includes(p.id)).map(p => ({ id: p.id, name: p.name, t: P.tagTime(p.id, end) })).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)), me = l.findIndex(x => x.id === P.me);
    r.head = 'TAG'; r.best = null; r.newBest = false; if (l.length > 1) r.title = me === 0 ? 'You won!' : `${l[0]?.name} won`; r.rows = l.map((x, i) => [`${i + 1}  ${x.name}${x.id === P.me ? ' (you)' : ''}`, secs(x.t)]);
  }
}

/** The computer drone: looks around, picks the best way out (or in), and goes there. */
class Bot {
  readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); private want = new THREE.Vector3(0, 0, -1); private think = 0; private mesh: DroneModel; private tag: THREE.Sprite; private hum: Flyby | null; private turn = 1; private yaw = 0;
  constructor(private group: THREE.Group, private world: World, private arena: Arena, sound: MotorSound, home: THREE.Vector3) {
    const d = DRONES.find(x => x.id === 'wren') ?? DRONES[0]; this.mesh = buildDrone(d.id); this.mesh.scale.setScalar(1.6); setReflections(this.mesh, world.envTex, world.envLevel); this.tag = nameTag(BOT, '#5BE38C'); this.tag.visible = true; group.add(this.mesh, this.tag); this.hum = sound.flyby(d.id);
    const up = home.clone(); up.y += Math.min(6, Math.max(0.5, world.probe(home, new THREE.Vector3(0, 1, 0), 9) - 1.5)); let best = -1; for (let k = 0; k < 12; k++) { const v = this.dir(k * Math.PI / 6, 0), room = Math.min(16, world.probe(up, v, 18) - 2); if (room > best) { best = room; this.pos.copy(up).addScaledVector(v, Math.max(0, room)); } }
  }
  private dir(a: number, y: number) { return new THREE.Vector3(Math.sin(a), y, Math.cos(a)).normalize(); }
  /** goal = whom it hunts or runs from. */
  update(dt: number, goal: THREE.Vector3, hunt: boolean, speed: number, cam: THREE.Camera, ear: THREE.Vector3) {
    const p = this.pos, to = goal.clone().sub(p), far = to.length() || 1; to.divideScalar(far);
    if ((this.think -= dt) <= 0) {
      this.think = 0.18; if (Math.random() < 0.05) this.turn *= -1; let best = -1e9; const gnd = this.world.groundBelow(p), now = this.vel.clone().normalize(), tries: THREE.Vector3[] = hunt && this.world.probe(p, to, far) >= far - 0.5 ? [to.clone()] : [];
      if (!tries.length) for (let k = 0; k < 14; k++) for (const y of [-0.35, 0, 0.45, 1.6]) tries.push(this.dir(k * Math.PI / 7, y));
      for (const v of tries) {
        const room = Math.min(24, this.world.probe(p, v, 24)), q = p.clone().addScaledVector(v, Math.min(room, 12)); if (room < 3 && tries.length > 1) continue;
        const h = q.y - gnd, high = q.y - this.arena.c.y, edge = this.arena.inside(q.x, q.z, 20) ? 0 : 30; let s = room * 0.35 + v.dot(now) * 3 - edge - (h < 2 ? 20 : 0) - Math.max(0, high - 28) * 1.5;
        if (hunt) s -= q.distanceTo(goal) * 1.2; else s += Math.min(60, q.distanceTo(goal)) * 0.9 + (v.x * to.z - v.z * to.x) * this.turn * 2 - Math.max(0, high - 14) * 0.25;
        if (s > best) { best = s; this.want.copy(v); }
      }
    }
    const goalV = this.want.clone().multiplyScalar(speed).sub(this.vel), a = 10 * dt; if (goalV.length() > a) goalV.setLength(a); this.vel.add(goalV);
    const l = this.vel.length(); if (l > 0.1) { const hit = this.world.wall(p, this.vel.clone().divideScalar(l), l * dt + 0.7); if (hit) { this.vel.addScaledVector(hit.n, Math.max(0, -this.vel.dot(hit.n)) + 0.5); this.think = 0; } }
    p.addScaledVector(this.vel, dt); const low = this.world.groundBelow(p) + 0.8; if (p.y < low && low - p.y < 2) { p.y = low; this.vel.y = Math.max(0, this.vel.y); }
    const y = Math.atan2(-this.vel.x, -this.vel.z); if (l > 1) this.yaw += Math.atan2(Math.sin(y - this.yaw), Math.cos(y - this.yaw)) * (1 - Math.exp(-dt * 6));
    this.mesh.position.copy(p); this.mesh.rotation.set(-0.025 * Math.min(12, l), this.yaw, 0, 'YXZ'); spinProps(this.mesh, 0.5, true, dt);
    const d = cam.position.distanceTo(p), k = THREE.MathUtils.clamp(d * 0.045, 0.16, 6), side = p.clone().sub(cam.position).divideScalar(Math.max(0.1, d)), away = this.vel.clone().sub(ear).dot(side); side.applyQuaternion(cam.quaternion.clone().invert()); this.hum?.set(true, 0.55, d, side.x, -side.z, away);
    this.tag.position.set(p.x, p.y + 0.22, p.z); this.tag.scale.set(k * 4, k, 1);
  }
  dispose() { this.hum?.stop(); this.group.remove(this.mesh, this.tag); freeModel(this.mesh); this.tag.material.map?.dispose(); this.tag.material.dispose(); }
}
const BOT = 'Robo';

/** Alone, against the computer. You start as "it". */
export class TagSolo extends Mission {
  id = 'tag'; name = 'Tag'; objectives = [`You are it. Get within 3 metres of ${BOT} to pass it on.`, 'Then get away. Three minutes.'];
  private arena!: Arena; bot!: Bot; mine = true; private since = 0; private n = 0; private times = [0, 0]; private gap = 0;
  constructor(private sound: MotorSound) { super(); }
  setup(env: MissionEnv) { this.arena = new Arena(this.group, env.world, env.fm.home); this.bot = new Bot(this.group, env.world, this.arena, this.sound, env.fm.home); }
  update(dt: number, env: MissionEnv) {
    const f = env.fm, go = this.elapsed > 0 || f.armed; this.arena.hold(dt, f); setSpeed(f, this.mine); if (go) { this.elapsed += dt; this.times[this.mine ? 0 : 1] += dt; }
    const t = this.elapsed - this.since, still = !go || !this.mine && t < PAUSE;      // it gives you time to get away
    this.bot.update(dt, f.pos, !this.mine, still ? 0.5 : this.mine ? 9.5 : 10.8, env.droneCam, f.vel); this.gap = this.bot.pos.distanceTo(f.pos); this.arena.light(this.mine ? null : this.bot.pos);
    if (go && f.armed && t > (this.n ? PAUSE : 1) && this.gap < REACH) { this.mine = !this.mine; this.since = this.elapsed; this.n++; this.events.push(this.mine ? 'tagged' : 'gate'); }
    if (this.elapsed >= TAG_TIME) { const [a, b] = this.times, won = a < b; this.finish(won, +a.toFixed(1), [['You', secs(a)], [BOT, secs(b)], ['Tags', String(this.n)]], won ? 'You won!' : `${BOT} won`, true, 'any'); if (this.result) this.result.head = 'TAG'; this.arena.light(null); }
  }
  onCrash() { /* you come back where you were */ }
  spot(home: THREE.Vector3) { return this.arena.back(home); }
  target() { return this.mine && !this.done ? this.bot.pos : null; }
  banner(): string | null { const t = this.elapsed - this.since; return !this.elapsed || this.done ? null : t < 2.5 ? this.mine ? 'You are it!' : `${BOT} is it. Fly away!` : TAG_TIME - this.elapsed < 10 ? clock(TAG_TIME - this.elapsed) : null; }
  objective(): Objective { return { title: `TAG  ${clock(TAG_TIME - this.elapsed)}`, detail: !this.elapsed ? `You are it. Get within 3 m of ${BOT}` : this.mine ? `You are it. ${BOT} is ${Math.round(this.gap)} m away` : `${BOT} is it, ${Math.round(this.gap)} m away` }; }
  dispose() { this.bot?.dispose(); super.dispose(); }
}
