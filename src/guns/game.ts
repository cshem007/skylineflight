import * as THREE from 'three';
import { type Arena, HALF, LOW, TOP } from './arena';
import { buildBody, type Body } from './drone';
import type { Fx } from './fx';

// The fight: who flies where, who hits whom, what lies around. It knows nothing about screens, buttons or headsets: a pilot is
// five wishes per frame (Wish), and it does not matter if they come from your hands or from a computer pilot (bots.ts).
//
// With friends (link.ts) the same fight runs on every device. Each flies its own drone. One of them, the boss, also flies the computer
// pilots and keeps the hull, the scores, the clock and the pickups; the others show what it says. Who decides if something hit:
// bullets, the one who shoots (you aimed right on your screen, so it counts); rockets, the one they fly at (you saw it coming and dodged).

const V = THREE.Vector3, { clamp, damp } = THREE.MathUtils;
export const SPEED = 20, DASH = 52, DASH_WAIT = 2.4, FULL = 100, GUN = { every: 0.1, damage: 7, reach: 130, size: 1.25 }, WIN = 12, TIME = 180, BACK = 2.4;
export interface Wish { /** Where to, in the world. Length 0 to 1. */ move: THREE.Vector3; /** The point you aim at. */ at: THREE.Vector3; fire: boolean; rocket: boolean; dash: boolean }
export const wish = (): Wish => ({ move: new V(), at: new V(0, 0, -50), fire: false, rocket: false, dash: false });
export type Kind = 'fix' | 'rockets' | 'over';
export interface Pick { kind: Kind; p: THREE.Vector3; /** Seconds until it is back, 0 = there. */ wait: number; mesh: THREE.Group }
interface Rocket { p: THREE.Vector3; v: THREE.Vector3; by: Fighter; to: Fighter | null; t: number; mesh: THREE.Group }
export interface Ears {
  shot(f: Fighter): void; hit(by: Fighter, to: Fighter, dmg: number, from: THREE.Vector3): void; down(by: Fighter | null, to: Fighter): void; pick(f: Fighter, k: Kind): void; boom(p: THREE.Vector3, big: boolean): void; rocket(f: Fighter): void; dash(f: Fighter): void; back(f: Fighter): void; over(): void; /** The boss started a new match. */ match(): void;
}
/** What devices tell each other about the fight: lists of numbers, the first says what it is. */
export const OP = { hurt: 0, down: 1, spawn: 2, pick: 3, match: 4, over: 5, rocket: 6, hit: 7, world: 8 } as const;
const ROCKET = 62, r2 = (v: number) => Math.round(v * 100) / 100, xyz = (v: THREE.Vector3) => [r2(v.x), r2(v.y), r2(v.z)];
const a = new V(), b = new V(), c = new V(), d = new V(), e = new V(), q = new THREE.Quaternion(), eu = new THREE.Euler(), UP = new V(0, 1, 0);

export class Fighter {
  pos = new V(); vel = new V(); yaw = 0; pitch = 0; hp = FULL; alive = false; /** Until you are back. */ out = 0; /** Nobody can hurt you yet. */ safe = 0; rockets = 1; /** Seconds of Overdrive left. */ over = 0; kills = 0; deaths = 0; streak = 0; best = 0; shots = 0; hits = 0; dashWait = 0; dashing = 0; bloom = 0;
  wish = wish(); /** In a headset the gun is in your hand. */ hand: THREE.Vector3 | null = null; body: Body; killer: Fighter | null = null; private cool = 0; private side = 0; private spin = 0; private dashDir = new V(); private tilt = new V(); private puff = 0; private rWait = 0; private kick = 0; private flash = 0;
  /** An empty spare seat: not in the fight at all. */ off = false; /** Flown on another device. */ remote = false; /** Goes up with every new start, so that old news about the last life is ignored. */ life = 0; /** The latest news from that device. */ net = { p: new V(), v: new V(), at: new V(), age: 9, lat: 0, fire: false, dash: false }; /** How much damage the boss still believes: refills as fast as a gun can shoot. */ credit = 0;
  constructor(public id: number, public name: string, public color: string, look: number, public human: boolean, env: THREE.Texture) { this.body = buildBody(look, color, env); }
  /** Which way the drone points. */
  dir(out: THREE.Vector3) { return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  spawn(p: THREE.Vector3) { this.pos.copy(p); this.vel.set(0, 0, 0); this.hp = FULL; this.alive = true; this.safe = 1.6; this.rockets = Math.max(1, this.rockets); this.over = 0; this.dashing = this.dashWait = this.bloom = 0; this.streak = 0; this.killer = null; this.yaw = Math.atan2(p.x, p.z); this.pitch = 0; this.body.root.visible = true; const n = this.net; n.p.copy(p); n.v.set(0, 0, 0); n.age = 0; n.fire = n.dash = false; this.place(0); }
  private clocks(dt: number) { if (this.dashWait > 0) this.dashWait -= dt; if (this.safe > 0) this.safe -= dt; if (this.over > 0) this.over -= dt; if (this.rWait > 0) this.rWait -= dt; this.cool -= dt; this.bloom = Math.max(0, this.bloom - dt * (this.wish.fire ? 0 : 2.6)); a.copy(this.wish.at).sub(this.pos); if (a.lengthSq() > 1) { this.yaw = Math.atan2(-a.x, -a.z); this.pitch = Math.asin(clamp(a.y / a.length(), -1, 1)); } }
  /** Flown by somebody else: where they are by now, going by the last thing we heard. */
  follow(dt: number, A: Arena, fx: Fx, ears: Ears) {
    const n = this.net, w = this.wish; n.age += dt; w.fire = n.fire && n.age < 0.4; w.at.lerp(n.at, 1 - Math.exp(-22 * dt)); this.clocks(dt); if (w.fire) this.safe = Math.min(this.safe, 0);
    if (n.dash && this.dashing <= 0 && this.dashWait <= 0) { this.dashWait = 0.5; this.dashing = 0.24; this.spin = n.v.x * Math.cos(this.yaw) - n.v.z * Math.sin(this.yaw) > 0 ? -1 : 1; ears.dash(this); } if (this.dashing > 0) { this.dashing -= dt; fx.streak(this.pos, this.body.color, 1.5); }
    d.copy(this.vel); this.vel.lerp(n.v, 1 - Math.exp(-18 * dt)); this.pos.addScaledVector(this.vel, dt); c.copy(n.p).addScaledVector(n.v, Math.min(n.age + n.lat, n.dash ? 0.1 : 0.22)); if (this.pos.distanceToSquared(c) > 100) this.pos.copy(c); else this.pos.lerp(c, 1 - Math.exp(-9 * dt)); A.push(this.pos, e.copy(this.vel), 0.95); b.copy(d); this.lean(dt, fx);
  }
  fly(dt: number, A: Arena, fx: Fx, ears: Ears, slow: number) {
    const w = this.wish; this.clocks(dt);
    const l = w.move.length(); if (l > 1) w.move.divideScalar(l);
    if (w.dash && this.dashWait <= 0) { this.dashWait = DASH_WAIT; this.dashing = 0.24; if (l > 0.2) this.dashDir.copy(w.move).normalize(); else this.dir(this.dashDir); const s = this.dashDir.x * Math.cos(this.yaw) - this.dashDir.z * Math.sin(this.yaw); this.spin = s > 0 ? -1 : 1; ears.dash(this); }
    b.copy(this.vel); if (this.dashing > 0) { this.dashing -= dt; this.vel.copy(this.dashDir).multiplyScalar(DASH); fx.streak(this.pos, this.body.color, 1.5); } else { const k = this.vel.length() > SPEED * 1.25 ? 5 : l > 0.05 ? 5.2 : 3.4; this.vel.lerp(c.copy(w.move).multiplyScalar(SPEED * slow), 1 - Math.exp(-k * dt)); }
    const n = Math.max(1, Math.ceil(this.vel.length() * dt / 0.7)); for (let i = 0; i < n; i++) { this.pos.addScaledVector(this.vel, dt / n); A.push(this.pos, this.vel, 1.05); }
    this.lean(dt, fx);
  }
  /** Into the turn, like a real one. b = the speed before. */
  private lean(dt: number, fx: Fx) {
    c.copy(this.vel).sub(b).divideScalar(Math.max(dt, 1e-3)).multiplyScalar(0.012).addScaledVector(this.vel, 0.014); const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw); this.tilt.x = damp(this.tilt.x, clamp((c.x * sy + c.z * cy) * 1, -0.6, 0.6), 9, dt); this.tilt.z = damp(this.tilt.z, clamp(-(c.x * cy - c.z * sy) * 1.25, -0.75, 0.75), 9, dt); this.kick = damp(this.kick, 0, 18, dt); this.flash = Math.max(0, this.flash - dt * 6); this.place(dt);
    if (this.hp < 40 && (this.puff -= dt) < 0) { this.puff = 0.07 + this.hp * 0.002; fx.puff(this.pos, this.vel, this.hp < 20 ? 0.08 : 0.3, 0.45); }
  }
  private place(dt: number) { const B = this.body; B.root.position.copy(this.pos); B.root.rotation.y = this.yaw; if (this.dashing > 0) B.tilt.rotation.z = this.tilt.z + this.spin * (1 - this.dashing / 0.24) * Math.PI * 2; else B.tilt.rotation.z = this.tilt.z; B.tilt.rotation.x = this.tilt.x + this.pitch * 0.35; B.guns.rotation.x = this.pitch * 0.65 - this.tilt.x; B.guns.position.z = -0.08 + this.kick * 0.12; for (const o of B.discs) o.visible = true; void dt; B.glow.color.copy(this.body.color).multiplyScalar(this.safe > 0 && Math.floor(this.safe * 10) % 2 ? 0.4 : this.over > 0 ? 4.5 : 2.2); B.paint.emissive.setScalar(this.flash * 0.9); }
  struck() { this.flash = 1; }
  /** The barrel that fires next. */
  barrel(out: THREE.Vector3) { if (this.hand) return out.copy(this.hand); this.body.root.updateMatrixWorld(true); return this.body.muzzles[this.side].getWorldPosition(out); }
  ready() { return this.cool <= 0; } used() { this.cool = GUN.every * (this.over > 0 ? 0.62 : 1); this.side ^= 1; this.kick = 1; this.bloom = Math.min(1, this.bloom + 0.07); this.shots++; } rocketReady() { return this.rockets > 0 && this.rWait <= 0; } rocketUsed() { this.rockets--; this.rWait = 0.7; }
}

const PICKS: [Kind, number, number, number][] = [['over', 0, 7.2, 0], ['fix', -38, 4, -25], ['fix', 34.5, 3.2, 26.5], ['fix', -12, 12, 41], ['rockets', 38, 5, -24.5], ['rockets', -46, 7, 27], ['rockets', 2, 4, -37]];
const WAIT = { fix: 14, rockets: 16, over: 32 }, GLOW = { fix: 0x45e08a, rockets: 0xff7a3c, over: 0xd06bff };
export const WORD = { fix: 'Repaired', rockets: '3 rockets', over: 'Overdrive' };

export class Game {
  group = new THREE.Group(); fighters: Fighter[] = []; picks: Pick[] = []; rockets: Rocket[] = []; time = TIME; /** Before the start. */ wait = 3.2; done = false; winner: Fighter | null = null; private pool: THREE.Group[] = []; /** You play alone, or your device keeps the score for everybody. */ boss = true; /** To the other devices. Null = you play alone. */ tell: ((m: number[]) => void) | null = null; /** Computer pilots fly a bit slower on Easy. */ slow = 1;
  constructor(private A: Arena, private fx: Fx, private ears: Ears, env: THREE.Texture) {
    for (const [kind, x, y, z] of PICKS) { const mesh = icon3(kind); mesh.position.set(x, y, z); this.group.add(mesh); this.picks.push({ kind, p: new V(x, y, z), wait: kind === 'over' ? 20 : 0, mesh }); }
    const body = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.4, envMap: env }), tip = new THREE.MeshStandardMaterial({ color: 0xff5a2a, roughness: 0.4, envMap: env }); for (let i = 0; i < 10; i++) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.75, 10).rotateX(Math.PI / 2), body), t = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.52), tip), f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.18).translate(0, 0, 0.3), tip); g.add(m, t, f); g.visible = false; this.group.add(g); this.pool.push(g); }
  }
  add(f: Fighter) { this.fighters.push(f); this.group.add(f.body.root); f.body.root.visible = false; }
  private clear() { this.time = TIME; this.wait = 3.2; this.done = false; this.winner = null; for (const r of this.rockets) { r.mesh.visible = false; this.pool.push(r.mesh); } this.rockets = []; for (const p of this.picks) p.wait = p.kind === 'over' ? 20 : 0; for (const f of this.fighters) { f.kills = f.deaths = f.best = f.shots = f.hits = 0; f.alive = false; f.body.root.visible = false; f.rockets = 1; } }
  reset() { this.clear(); this.round++; for (const f of this.fighters) { f.life = this.round * 1000; if (!f.off) f.spawn(this.place(f)); } this.tell?.([OP.match, this.round, ...this.fighters.flatMap(f => xyz(f.pos))]); }
  /** Which match this is, counted by the boss. */ round = 0;
  /** You come into a fight that is already on: empty, until the boss says what is where. */
  enter() { this.clear(); this.wait = 0; this.round = -1; }
  /** Boss: somebody took this seat. Clean slate, and in from a corner. */
  seat(f: Fighter) { f.kills = f.deaths = f.best = f.shots = f.hits = 0; f.alive = false; f.out = 0.3; f.killer = null; f.body.root.visible = false; }
  /** Boss: how things stand, for everybody who missed something. */
  world() { return [OP.world, this.round, r2(this.time), r2(this.wait), +this.done, ...this.fighters.flatMap(f => [Math.ceil(f.hp), +f.alive, f.life, f.kills, f.deaths]), ...this.picks.map(p => r2(Math.max(0, p.wait)))]; }
  /** News from another device. link.ts has checked that the sender may say this, and that all of it is numbers. */
  hear(m: number[]) {
    const F = this.fighters, x = F[m[1]], y = F[m[2]];
    if (m[0] === OP.match && m.length === 2 + F.length * 3) { this.clear(); this.round = m[1]; F.forEach((f, i) => { f.life = this.round * 1000; if (!f.off) f.spawn(c.set(m[2 + i * 3], m[3 + i * 3], m[4 + i * 3])); }); this.ears.match(); }
    else if (m[0] === OP.world && m.length === 5 + F.length * 5 + this.picks.length) {
      if (this.round !== m[1]) { this.round = m[1]; for (const f of F) f.alive = false; } if (Math.abs(this.time - m[2]) > 0.4) this.time = clamp(m[2], 0, TIME); if (Math.abs(this.wait - m[3]) > 0.4) this.wait = Math.min(4, m[3]);
      F.forEach((f, i) => { const [hp, alive, life, kills, deaths] = m.slice(5 + i * 5, 10 + i * 5); f.hp = clamp(hp, 0, FULL); f.kills = kills; f.deaths = deaths; if (alive && !f.alive && f.remote && f.net.age < 1) { f.life = life; f.spawn(c.copy(f.net.p)); } else if (!alive && f.alive) { f.alive = false; f.body.root.visible = false; } }); this.picks.forEach((p, i) => { p.wait = m[5 + F.length * 5 + i]; }); if (m[4] && !this.done) this.finish();
    }
    else if (m[0] === OP.spawn && x && m.length === 6) { x.life = m[2]; x.spawn(c.set(m[3], m[4], m[5])); this.ears.back(x); }
    else if (m[0] === OP.over && x) { if (!this.done) this.finish(x); }
    else if (m[0] === OP.pick && x && this.picks[m[2]]) this.take(x, this.picks[m[2]]);
    else if (m[0] === OP.down && y) this.fall(x ?? y, y);
    else if (m[0] === OP.hurt && x && y && m.length === 6) { y.hp = clamp(m[4], 0, FULL); y.struck(); if (y.human && !y.remote || m[5]) this.ears.hit(x, y, m[3], x.pos); }
    else if (m[0] === OP.rocket && x && m.length === 9) { const mesh = this.pool.pop(); if (!mesh) return; mesh.visible = true; x.safe = 0; this.rockets.push({ p: new V(m[2], m[3], m[4]), v: new V(m[5], m[6], m[7]).clampLength(1, 60), by: x, to: F[m[8]] ?? null, t: 0, mesh }); this.ears.rocket(x); }
    else if (m[0] === OP.hit && this.boss && x && y && m.length === 5) { const n = clamp(m[3], 0, m[4] ? ROCKET : GUN.damage * 1.5); if (!m[4]) { if (x.credit < n) return; x.credit -= n; } this.hurt(x, y, n, !!m[4]); }
  }
  /** A free corner: far from everybody, best out of sight. */
  private place(me: Fighter) { let best = this.A.spawns[0], top = -1e9; for (const s of this.A.spawns) { let k = Math.random() * 9; for (const o of this.fighters) { if (o === me || !o.alive) continue; const l = o.pos.distanceTo(s); k += Math.min(0, l - 42) * 2 - (l < 60 && this.A.sees(o.pos, s) ? 14 : 0); } if (k > top) { top = k; best = s; } } return best; }
  rank() { return this.fighters.filter(f => !f.off).sort((x, y) => y.kills - x.kills || x.deaths - y.deaths || x.id - y.id); }

  update(dt: number) {
    if (this.wait > 0) { this.wait -= dt; for (const f of this.fighters) { f.wish.move.set(0, 0, 0); f.wish.fire = f.wish.rocket = f.wish.dash = false; f.safe = 1.6; } } else if (!this.done) { this.time -= dt; if (this.time <= 0) { this.time = 0; if (this.boss) this.finish(); } }
    for (const f of this.fighters) {
      if (f.off) continue; f.credit = Math.min(120, f.credit + 200 * dt); if (!f.alive) { f.net.age += dt; if ((f.out -= dt) <= 0 && !this.done && this.boss) { f.life++; f.spawn(this.place(f)); this.tell?.([OP.spawn, f.id, f.life, ...xyz(f.pos)]); this.ears.back(f); } continue; }
      if (f.remote) f.follow(dt, this.A, this.fx, this.ears); else f.fly(dt, this.A, this.fx, this.ears, f.human ? 1 : this.slow); if (this.done) { f.wish.fire = false; continue; }
      if (f.wish.fire) { f.safe = Math.min(f.safe, 0); if (f.ready()) this.shoot(f); } if (!f.remote && f.wish.rocket && f.rocketReady()) this.launch(f);
    }
    // drones push each other away
    for (let i = 0; i < this.fighters.length; i++) for (let k = i + 1; k < this.fighters.length; k++) { const x = this.fighters[i], y = this.fighters[k]; if (!x.alive || !y.alive) continue; a.copy(y.pos).sub(x.pos); const l = a.length(); if (l > 2.1 || l < 1e-4) continue; a.divideScalar(l); if (!x.remote) x.pos.addScaledVector(a, (l - 2.1) / 2); if (!y.remote) y.pos.addScaledVector(a, (2.1 - l) / 2); const v = b.copy(y.vel).sub(x.vel).dot(a); if (v < 0) { if (!x.remote) x.vel.addScaledVector(a, v * 0.8); if (!y.remote) y.vel.addScaledVector(a, -v * 0.8); } }
    this.fly(dt);
    for (const p of this.picks) { if (p.wait > 0) { p.wait -= dt; p.mesh.visible = false; continue; } p.mesh.visible = true; p.mesh.rotation.y += dt * 1.6; p.mesh.position.y = p.p.y + Math.sin(this.time * 2.2 + p.p.x) * 0.18; if (!this.done && this.boss) for (const f of this.fighters) if (f.alive && f.pos.distanceToSquared(p.p) < 9 && (p.kind !== 'fix' || f.hp < FULL)) { this.take(f, p); this.tell?.([OP.pick, f.id, this.picks.indexOf(p)]); break; } }
  }
  private take(f: Fighter, p: Pick) { if (p.kind === 'fix') f.hp = Math.min(FULL, f.hp + 60); else if (p.kind === 'rockets') f.rockets = Math.min(4, f.rockets + 3); else f.over = 9; p.wait = WAIT[p.kind]; this.ears.pick(f, p.kind); }
  private shoot(f: Fighter) {
    f.barrel(a); if (!this.A.sees(f.pos, a)) a.copy(f.pos); const close = f.pos.distanceTo(f.wish.at) < 2.5; b.copy(f.wish.at).sub(close ? f.pos : a).normalize(); const s = 0.0035 + f.bloom * f.bloom * 0.024; b.x += (Math.random() - 0.5) * 2 * s; b.y += (Math.random() - 0.5) * 2 * s; b.z += (Math.random() - 0.5) * 2 * s; b.normalize(); f.used(); this.ears.shot(f);
    const r = this.A.ray(a, b, GUN.reach), wall = r ? r.t : GUN.reach; if (r) d.copy(r.n); const o = this.first(f, a, b, wall, f.human ? GUN.size : GUN.size * 0.88);
    if (o) { c.copy(a).addScaledVector(b, o.t); f.hits++; this.fx.tracer(a, c, f.body.color, f.over > 0); this.fx.sparks(c, e.copy(b).negate(), true, o.f.body.color); if (!f.remote) this.hurt(f, o.f, GUN.damage * (f.over > 0 ? 1.5 : 1) * (o.t > 60 ? 0.6 : 1)); } else { c.copy(a).addScaledVector(b, wall); this.fx.tracer(a, c, f.body.color, f.over > 0); if (r) this.fx.sparks(c, d, false); }
  }
  /** The first drone on a line. */
  first(me: Fighter, o: THREE.Vector3, dir: THREE.Vector3, max: number, size: number) { let best: Fighter | null = null, t = max; for (const f of this.fighters) { if (f === me || !f.alive) continue; const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, k = x * dir.x + y * dir.y + z * dir.z; if (k < 0 || k - size > t) continue; const m = x * x + y * y + z * z - k * k; if (m > size * size) continue; const h = Math.max(0, k - Math.sqrt(size * size - m)); if (h < t) { t = h; best = f; } } return best ? { f: best, t } : null; }
  hurt(by: Fighter, to: Fighter, n: number, rocket = false) {
    if (to.safe > 0 || !to.alive || this.done) return; if (!this.boss) { this.tell?.([OP.hit, by.id, to.id, r2(n), +rocket]); if (!rocket) { to.struck(); this.ears.hit(by, to, n, by.pos); } return; }
    to.hp -= n; to.struck(); this.ears.hit(by, to, n, by.pos); this.tell?.([OP.hurt, by.id, to.id, r2(n), Math.max(0, Math.ceil(to.hp)), +rocket]); if (to.hp > 0) return;
    this.tell?.([OP.down, by.id, to.id]); this.fall(by, to); if (by.kills >= WIN) this.finish();
  }
  private fall(by: Fighter, to: Fighter) {
    to.hp = 0; to.alive = false; to.out = BACK; to.deaths++; to.killer = by === to ? null : by; to.body.root.visible = false; to.rockets = 0; this.fx.boom(to.pos, 1.5, to.body.color); this.fx.wreck(to.pos, to.vel, to.body.color); this.ears.boom(to.pos, true);
    if (by !== to) { by.kills++; by.streak++; by.best = Math.max(by.best, by.streak); if (by.alive) by.hp = Math.min(FULL, by.hp + 30); } this.ears.down(by === to ? null : by, to);
  }
  private finish(w = this.rank()[0]) { this.done = true; this.winner = w; if (this.boss) this.tell?.([OP.over, w.id]); this.ears.over(); }
  /** Who a rocket would follow. */
  lock(f: Fighter) { f.dir(a); let best: Fighter | null = null, k = 0.955; for (const o of this.fighters) { if (o === f || !o.alive) continue; b.copy(o.pos).sub(f.pos); const l = b.length(), g = b.dot(a) / l; if (l < 75 && g > k && this.A.sees(f.pos, o.pos)) { k = g; best = o; } } return best; }
  private launch(f: Fighter) { const mesh = this.pool.pop(); if (!mesh) return; const to = this.lock(f); f.rocketUsed(); f.safe = 0; f.dir(a); b.copy(f.wish.at).sub(f.pos).normalize(); const p = f.pos.clone().addScaledVector(a, 0.7); p.y -= 0.3; mesh.visible = true; this.rockets.push({ p, v: b.clone().multiplyScalar(30).addScaledVector(f.vel, 0.3), by: f, to, t: 0, mesh }); const r = this.rockets[this.rockets.length - 1]; this.tell?.([OP.rocket, f.id, ...xyz(r.p), ...xyz(r.v), to ? to.id : -1]); this.ears.rocket(f); }
  private fly(dt: number) {
    this.rockets = this.rockets.filter(r => {
      r.t += dt; const v = Math.min(44, 30 + r.t * 16); a.copy(r.v).normalize(); if (r.to && (!r.to.alive || r.to.dashing > 0)) r.to = null;      // a dash shakes it off
      if (r.to) { b.copy(r.to.pos).sub(r.p).normalize(); const ang = a.angleTo(b); if (ang > 1e-3) a.lerp(b, Math.min(1, 1.9 * dt / ang)).normalize(); } r.v.copy(a).multiplyScalar(v);
      const step = v * dt, w = this.A.ray(r.p, a, step), o = this.first(r.by, r.p, a, w ? w.t : step, 1.5); if (o || w || r.t > 3.2 || Math.abs(r.p.x) > HALF.x + 2 || Math.abs(r.p.z) > HALF.z + 2 || r.p.y > TOP + 2 || r.p.y < LOW * 0.1) { if (o || w) r.p.addScaledVector(a, o ? o.t : w!.t - 0.2); this.blast(r, o?.f ?? null); r.mesh.visible = false; this.pool.push(r.mesh); return false; }
      r.p.addScaledVector(a, step); r.mesh.position.copy(r.p); r.mesh.quaternion.copy(q.setFromEuler(eu.set(Math.asin(clamp(a.y, -1, 1)), Math.atan2(-a.x, -a.z), r.t * 9, 'YXZ'))); this.fx.flame(c.copy(r.p).addScaledVector(a, -0.5), r.v); return true;
    });
  }
  private blast(r: Rocket, direct: Fighter | null) { this.fx.boom(r.p, 1.1); this.ears.boom(r.p, false); for (const f of this.fighters) { if (!f.alive || f.remote) continue; const l = f.pos.distanceTo(r.p); if (f !== direct && (l > 6.5 || !this.A.sees(r.p, f.pos))) continue; const n = f === direct ? ROCKET : 48 * (1 - l / 6.5); f.vel.addScaledVector(a.copy(f.pos).sub(r.p).addScaledVector(UP, 0.6).normalize(), 16 * (1 - Math.min(1, l / 7))); this.hurt(r.by, f, f === r.by ? n * 0.4 : n, true); } }
}

function icon3(kind: Kind) {
  const g = new THREE.Group(), C = new THREE.Color(GLOW[kind]), m = new THREE.MeshStandardMaterial({ color: C, emissive: C, emissiveIntensity: 0.85, roughness: 0.35 }), add = (q: THREE.BufferGeometry, x = 0, y = 0, z = 0, rz = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.rotation.z = rz; g.add(o); };
  if (kind === 'fix') { add(new THREE.BoxGeometry(1.15, 0.4, 0.4)); add(new THREE.BoxGeometry(0.4, 1.15, 0.4)); } else if (kind === 'rockets') for (const x of [-0.38, 0, 0.38]) { add(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 12), x, -0.1); add(new THREE.ConeGeometry(0.13, 0.35, 12), x, 0.42); } else { const s = new THREE.Shape([[0.15, 0.95], [-0.5, -0.1], [-0.05, -0.1], [-0.2, -0.95], [0.5, 0.15], [0.05, 0.15]].map(p => new THREE.Vector2(...p as [number, number]))); add(new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.11)); }
  const glow = new THREE.MeshBasicMaterial({ color: C.clone().multiplyScalar(1.4), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }), ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.035, 6, 48).rotateX(Math.PI / 2), glow), beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 5, 24, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: C } }, vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; uniform vec3 c; void main(){ gl_FragColor = vec4(c, .2 * (1. - h) * smoothstep(0., .1, h)); }' })); ring.position.y = -1; beam.position.y = 1.5; g.add(ring, beam); return g;
}
