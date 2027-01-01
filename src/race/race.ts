import * as THREE from 'three';
import { DRONES } from '../drones';
import type { FlightModel } from '../flight';
import type { World } from '../world';
import type { Flyby, MotorSound } from '../audio';
import { GateRun, fmt, type MissionEnv, type Objective } from '../missions';
import { buildDrone } from '../fleet';
import { freeModel, setReflections, spinProps, type DroneModel } from '../models';
import { PH, type Party, type Player, type Pose } from './party';

const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const UP = new THREE.Vector3(0, 1, 0);

/** Your own place next to the others around the start point. */
export function gridSpot(world: World, home: THREE.Vector3, homeYaw: number, radius: number, slot: number) {
  const free: THREE.Vector3[] = [], f = new THREE.Vector3(-Math.sin(homeYaw), 0, -Math.cos(homeYaw)), s = new THREE.Vector3(-f.z, 0, f.x), h0 = world.groundAt(home.x, home.z);
  for (const back of [0, 1.5, 3, 4.5]) for (const x of [0, 1.5, -1.5, 3, -3]) {
    const p = home.clone().addScaledVector(s, x).addScaledVector(f, -back), g0 = world.groundAt(p.x, p.z), dir = p.clone().sub(home), l = dir.length();
    if (!(Math.abs(g0 - h0) < 0.35) || l > 0.1 && world.probe(home.clone().setY(h0 + 0.6), dir.divideScalar(l), l + 0.5) < l + 0.4) continue;
    free.push(p.setY(Math.max(home.y, g0 + radius + 0.02)));
  }
  return free[slot] ?? home.clone().add(new THREE.Vector3(0, slot * 0.7, 0));
}

/** Gate run against friends: one shared start, crashes cost time but do not end it. */
export class RaceRun extends GateRun {
  id = 'race'; name = 'Race'; objectives = ['Same 12 rings for everybody. First through the last one wins.', 'Crash and you are back at your last ring in a moment.', 'Every drone is equally fast. You can bump each other.'];
  /** Take-off has been pressed for you at GO. */ launched = false;
  protected ghosts = false;
  protected get scoreId() { return 'race'; }
  protected w!: World;
  constructor(readonly party: Party, readonly slot: number) { super(); }
  setup(env: MissionEnv) { this.w = env.world; super.setup(env); this.medals = null; }
  /** The host's course, in case this device worked out a different one. */
  course(rows: number[][]) { if (this.done || this.next) return; this.replace(this.w, rows); }
  get live() { const c = this.party.clock(); return c !== null && c >= 0; }
  update(dt: number, env: MissionEnv) {
    const c = this.party.clock(); if (c === null || c < 0) { this.prev.copy(env.fm.pos); return; }
    this.elapsed = c; env.fm.battery = 1; this.pass(dt, env.fm);
    const g = this.gates[this.next]; if (g) this.party.progress.set(this.party.me, g.pos.distanceTo(env.fm.pos));
    if (!g) { const t = +c.toFixed(2); this.party.finish(t); this.finish(true, t, [], '', true); this.refresh(); }
    else if (this.party.timeUp) { this.finish(false, 0, [], '', true); this.refresh(); }
  }
  onCrash() { /* you come back at your last ring */ }
  /** Where to start (or come back): own place on the grid, or just past the last ring. */
  spot(home: THREE.Vector3, homeYaw: number, radius: number) {
    const next = this.gates[this.next], g = this.gates[this.next - 1];
    if (g && next) {
      const side = new THREE.Vector3(-g.n.z, 0, g.n.x), p = g.pos.clone().addScaledVector(g.n, 0.9).addScaledVector(side, ((this.slot % 3) - 1) * Math.min(0.7, g.r * 0.4)), d = next.pos.clone().sub(p);
      return { p, yaw: Math.atan2(-d.x, -d.z), air: true };
    }
    return { p: gridSpot(this.w, home, homeYaw, radius, this.slot), yaw: homeYaw, air: false };
  }
  /** After coming back: do not count the jump as flying through a ring. */
  moved(p: THREE.Vector3) { this.prev.copy(p); }
  place() { return this.party.standings().findIndex(s => s.id === this.party.me) + 1; }
  objective(env: MissionEnv): Objective {
    const g = this.gates[this.next], n = this.party.standings().length, c = this.party.clock();
    if (c === null || c < 0) return { title: 'RACE', detail: c === null ? 'Waiting for everybody to be ready' : 'Get ready' };
    return { title: `${nth(Math.max(1, this.place())).toUpperCase()} OF ${n}`, detail: `Ring ${Math.min(this.next + 1, this.gates.length)}/${this.gates.length} · ${g ? `${Math.round(g.pos.distanceTo(env.fm.pos))} m · ` : ''}${fmt(this.elapsed)}` };
  }
  /** The results card keeps filling in while the others are still flying. */
  refresh() {
    const r = this.result; if (!r) return; const st = this.party.standings(), over = this.party.state.phase === 'lobby', me = this.place();
    r.head = 'RACE'; r.best = null; r.newBest = false; r.title = !r.success ? 'Time is up' : me === 1 && st.length > 1 ? 'You won!' : me > 0 ? `${nth(me)} place` : 'Finished';
    r.rows = st.map((s, i) => [`${i + 1}  ${s.name}${s.id === this.party.me ? ' (you)' : ''}`, s.time !== null ? fmt(s.time) : over || this.party.timeUp ? 'not finished' : `at ring ${Math.min(this.gates.length, s.next + 1)}`]);
  }
}

/** A name that floats over a drone. */
export function nameTag(name: string, color: string) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 96; const g = c.getContext('2d')!; g.font = '700 44px "Space Grotesk", system-ui, sans-serif'; g.textAlign = 'center'; const w = Math.min(372, g.measureText(name).width + 48);
  g.fillStyle = 'rgba(4,10,16,.8)'; g.beginPath(); g.roundRect(192 - w / 2, 4, w, 62, 16); g.fill(); g.strokeStyle = g.fillStyle = color; g.lineWidth = 4; g.stroke(); g.beginPath(); g.moveTo(176, 70); g.lineTo(208, 70); g.lineTo(192, 92); g.fill(); g.fillStyle = '#fff'; g.fillText(name, 192, 51, 350);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false })); tag.center.set(0.5, 0); tag.renderOrder = 11; tag.visible = false; return tag;
}
interface Rival { mesh: DroneModel; tag: THREE.Sprite; drone: number; name: string; color: string; pos: THREE.Vector3; err: THREE.Vector3; vel: THREE.Vector3; q: THREE.Quaternion; last: Pose | null; cool: number; ph: number; hum: Flyby | null }
export interface Hit { who: Player; dv: THREE.Vector3; hard: boolean }

/** The other drones: where they are right now, how they look, and what happens when you touch one. */
export class Rivals {
  private all = new Map<string, Rival>(); private sent = 0; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private q = new THREE.Quaternion(); private safeUntil = 0;
  constructor(private party: Party, private world: World, private sound: MotorSound) { }

  clear() { for (const r of this.all.values()) this.free(r); this.all.clear(); }
  private free(r: Rival) { r.hum?.stop(); freeModel(r.mesh); r.tag.removeFromParent(); r.tag.material.map?.dispose(); r.tag.material.dispose(); }
  /** Nobody can bump you for a moment after you come back. */
  protect(sec: number) { this.safeUntil = performance.now() + sec * 1000; }

  /** Move the others, send your own place. */
  update(dt: number, fm: FlightModel, next: number, paused: boolean, done: boolean, cam: THREE.Camera, ear: THREE.Vector3, /** flying around together, no race */ roam = false) {
    const now = performance.now(), P = this.party;
    if (now - this.sent > 48) { this.sent = now; P.sendPose({ p: fm.pos.toArray(), q: fm.quat.toArray(), v: fm.phase === 'crashed' || paused ? [0, 0, 0] : fm.vel.toArray(), next, ph: this.myPhase(fm, paused, done), thr: fm.throttleOut }); const m = P.players.get(P.me); if (m) m.pose = { at: now, p: [], q: [], v: [], next, ph: 0, thr: 0 }; }
    const here = (id: string) => roam ? !(P.state.phase === 'race' && P.state.grid.includes(id)) : P.state.grid.includes(id);
    for (const [id, r] of this.all) if (!P.players.has(id) || (roam ? !here(id) : !P.state.grid.includes(id) && !P.results.has(id))) { this.free(r); this.all.delete(id); }
    for (const pl of P.players.values()) {
      if (pl.id === P.me || !pl.pose || !here(pl.id)) continue;
      let r = this.all.get(pl.id); const color = P.color(pl.id);
      if (r && (r.drone !== pl.drone || r.name !== pl.name || r.color !== color)) { this.free(r); this.all.delete(pl.id); r = undefined; }
      if (!r) this.all.set(pl.id, r = this.make(pl, color));
      const s = pl.pose, age = Math.max(0, Math.min(0.35, (now - s.at) / 1000)), at = this.a.fromArray(s.p).addScaledVector(this.b.fromArray(s.v), age);
      if (r.last !== s) {      // new report: glide from where we drew it to where it really is
        if (!r.last || r.pos.distanceTo(at) > 6) r.err.set(0, 0, 0); else r.err.copy(r.pos).sub(at); r.last = s; r.vel.fromArray(s.v); r.ph = s.ph; r.q.fromArray(s.q);
      }
      r.err.multiplyScalar(Math.exp(-dt * 9)); r.pos.copy(at).add(r.err);
      const show = now - s.at < 3000 && s.ph !== PH.done, d = cam.position.distanceTo(r.pos), k = THREE.MathUtils.clamp(d * 0.045, 0.16, 6);
      r.mesh.visible = r.tag.visible = show; if (!show) { r.ph = PH.done; r.hum?.set(false, 0, 99, 0, 0, 0); continue; }
      r.mesh.position.copy(r.pos); r.mesh.quaternion.slerp(r.q, 1 - Math.exp(-dt * 16)); spinProps(r.mesh, s.thr, s.ph !== PH.wait && s.ph !== PH.crash, dt);
      {      // what you hear of it
        const on = s.ph !== PH.wait && s.ph !== PH.crash, to = this.a.copy(r.pos).sub(cam.position).divideScalar(Math.max(0.1, d)), away = this.b.copy(r.vel).sub(ear).dot(to); to.applyQuaternion(this.q.copy(cam.quaternion).invert());
        (r.hum ??= this.sound.flyby(DRONES[r.drone].id))?.set(on, s.thr, d, to.x, -to.z, away);
      }
      r.tag.position.copy(r.pos); r.tag.position.y += 0.22; r.tag.scale.set(k * 4, k, 1); r.tag.material.opacity = s.ph === PH.crash ? 0.45 : 1;
    }
  }
  /** Where the others are now (those you can see). */
  spots() { return [...this.all].filter(([, r]) => r.mesh.visible).map(([id, r]) => ({ id, pos: r.pos, vel: r.vel, ph: r.ph })); }
  /** You have just come back: nothing can hurt you. */
  get safe() { return performance.now() < this.safeUntil; }
  /** Distance of every rival to its next ring, for the order in the race. */
  measure(gates: { pos: THREE.Vector3 }[]) { for (const [id, r] of this.all) { const g = gates[r.last?.next ?? 0]; if (g) this.party.progress.set(id, g.pos.distanceTo(r.pos)); } }
  private myPhase(fm: FlightModel, paused: boolean, done: boolean) { return done ? PH.done : fm.phase === 'crashed' ? PH.crash : fm.phase === 'landed' ? PH.wait : paused || performance.now() < this.safeUntil ? PH.safe : PH.fly; }

  /** Two drones touch: momentum decides. Whoever's device sees it first works it out for both and tells the other. */
  touch(dt: number, fm: FlightModel): Hit | null {
    if (this.myPhase(fm, false, false) !== PH.fly) return null; const now = performance.now();
    for (const [id, r] of this.all) {
      if (r.ph !== PH.fly || now < r.cool) continue;
      const reach = (fm.drone.radius + DRONES[r.drone].radius) * 1.7, rel = this.a.copy(fm.pos).sub(r.pos), rv = this.b.copy(fm.vel).sub(r.vel); if (rel.lengthSq() > 25) continue;
      for (let i = 0; i <= 5; i++) {      // look along this frame's path, so fast drones cannot jump through each other
        const d = rel.clone().addScaledVector(rv, -dt * (1 - i / 5)), l = d.length(); if (l >= reach) continue;
        const n = l > 0.01 ? d.divideScalar(l) : UP.clone(), vn = rv.dot(n); if (vn >= 0) break;      // already moving apart
        const mine = fm.drone.mass, his = DRONES[r.drone].mass, j = 1.55 * -vn, a = j * his / (mine + his) + 0.8, b = j * mine / (mine + his) + 0.8;
        r.cool = now + 450; this.party.bump(id, n.clone().multiplyScalar(-b).toArray());
        const who = this.party.players.get(id); if (!who) return null; return { who, dv: n.multiplyScalar(a), hard: a > KNOCKOUT };
      }
    }
    return null;
  }
  /** The other device saw the touch first. */
  told(v: number[], from: Player, fm: FlightModel): Hit | null {
    const r = this.all.get(from.id), now = performance.now(); if (!r || now < r.cool || this.myPhase(fm, false, false) !== PH.fly || r.pos.distanceTo(fm.pos) > 8) return null;
    r.cool = now + 450; const dv = new THREE.Vector3().fromArray(v); return { who: from, dv, hard: dv.length() > KNOCKOUT };
  }
  private make(p: Player, color: string): Rival {
    const mesh = buildDrone(DRONES[p.drone].id); mesh.scale.setScalar(1.6); setReflections(mesh, this.world.envTex, this.world.envLevel); mesh.visible = false; this.world.scene.add(mesh);      // a bit larger than life: a real one is a dot at 30 m
    const tag = nameTag(p.name, color); this.world.scene.add(tag);
    return { mesh, tag, drone: p.drone, name: p.name, color, pos: new THREE.Vector3(), err: new THREE.Vector3(), vel: new THREE.Vector3(), q: new THREE.Quaternion(), last: null, cool: 0, ph: PH.wait, hum: null };
  }
}
/** A shove of more than this (m/s) and the drone is out of control. */
const KNOCKOUT = 9;
