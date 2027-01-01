import * as THREE from 'three';
import { type Arena, HALF, LOW, TOP } from './arena';
import { buildBody, type Body } from './drone';
import type { Fx } from './fx';

// The fight: who flies where, who hits whom, what lies around. It knows nothing about screens, buttons or headsets: a pilot is
// five wishes per frame (Wish), and it does not matter if they come from your hands or from a computer pilot (bots.ts).

const V = THREE.Vector3, { clamp, damp } = THREE.MathUtils;
export const SPEED = 20, DASH = 52, DASH_WAIT = 2.4, FULL = 100, GUN = { every: 0.1, damage: 7, reach: 130, size: 1.25 }, WIN = 12, TIME = 180, BACK = 2.4;
export interface Wish { /** Where to, in the world. Length 0 to 1. */ move: THREE.Vector3; /** The point you aim at. */ at: THREE.Vector3; fire: boolean; rocket: boolean; dash: boolean }
export const wish = (): Wish => ({ move: new V(), at: new V(0, 0, -50), fire: false, rocket: false, dash: false });
export type Kind = 'fix' | 'rockets' | 'over';
export interface Pick { kind: Kind; p: THREE.Vector3; /** Seconds until it is back, 0 = there. */ wait: number; mesh: THREE.Group }
interface Rocket { p: THREE.Vector3; v: THREE.Vector3; by: Fighter; to: Fighter | null; t: number; mesh: THREE.Group }
export interface Ears {
  shot(f: Fighter): void; hit(by: Fighter, to: Fighter, dmg: number, from: THREE.Vector3): void; down(by: Fighter | null, to: Fighter): void; pick(f: Fighter, k: Kind): void; boom(p: THREE.Vector3, big: boolean): void; rocket(f: Fighter): void; dash(f: Fighter): void; back(f: Fighter): void; over(): void;
}
const a = new V(), b = new V(), c = new V(), d = new V(), e = new V(), q = new THREE.Quaternion(), eu = new THREE.Euler(), UP = new V(0, 1, 0);

export class Fighter {
  pos = new V(); vel = new V(); yaw = 0; pitch = 0; hp = FULL; alive = false; /** Until you are back. */ out = 0; /** Nobody can hurt you yet. */ safe = 0; rockets = 1; /** Seconds of Overdrive left. */ over = 0; kills = 0; deaths = 0; streak = 0; best = 0; shots = 0; hits = 0; dashWait = 0; dashing = 0; bloom = 0;
  wish = wish(); /** In a headset the gun is in your hand. */ hand: THREE.Vector3 | null = null; body: Body; killer: Fighter | null = null; private cool = 0; private side = 0; private spin = 0; private dashDir = new V(); private tilt = new V(); private puff = 0; private rWait = 0; private kick = 0; private flash = 0;
  constructor(public id: number, public name: string, public color: string, look: number, public human: boolean, env: THREE.Texture) { this.body = buildBody(look, color, env); }
  /** Which way the drone points. */
  dir(out: THREE.Vector3) { return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  spawn(p: THREE.Vector3) { this.pos.copy(p); this.vel.set(0, 0, 0); this.hp = FULL; this.alive = true; this.safe = 1.6; this.rockets = Math.max(1, this.rockets); this.over = 0; this.dashing = this.dashWait = this.bloom = 0; this.streak = 0; this.killer = null; this.yaw = Math.atan2(p.x, p.z); this.pitch = 0; this.body.root.visible = true; this.place(0); }
  fly(dt: number, A: Arena, fx: Fx, ears: Ears, slow: number) {
    const w = this.wish; if (this.dashWait > 0) this.dashWait -= dt; if (this.safe > 0) this.safe -= dt; if (this.over > 0) this.over -= dt; if (this.rWait > 0) this.rWait -= dt; this.cool -= dt; this.bloom = Math.max(0, this.bloom - dt * (w.fire ? 0 : 2.6));
    a.copy(w.at).sub(this.pos); if (a.lengthSq() > 1) { this.yaw = Math.atan2(-a.x, -a.z); this.pitch = Math.asin(clamp(a.y / a.length(), -1, 1)); }
    const l = w.move.length(); if (l > 1) w.move.divideScalar(l);
    if (w.dash && this.dashWait <= 0) { this.dashWait = DASH_WAIT; this.dashing = 0.24; if (l > 0.2) this.dashDir.copy(w.move).normalize(); else this.dir(this.dashDir); const s = this.dashDir.x * Math.cos(this.yaw) - this.dashDir.z * Math.sin(this.yaw); this.spin = s > 0 ? -1 : 1; ears.dash(this); }
    b.copy(this.vel); if (this.dashing > 0) { this.dashing -= dt; this.vel.copy(this.dashDir).multiplyScalar(DASH); fx.streak(this.pos, this.body.color, 1.5); } else { const k = this.vel.length() > SPEED * 1.25 ? 5 : l > 0.05 ? 5.2 : 3.4; this.vel.lerp(c.copy(w.move).multiplyScalar(SPEED * slow), 1 - Math.exp(-k * dt)); }
    const n = Math.max(1, Math.ceil(this.vel.length() * dt / 0.7)); for (let i = 0; i < n; i++) { this.pos.addScaledVector(this.vel, dt / n); A.push(this.pos, this.vel, 1.05); }
    // tilt: lean into the turn, like a real one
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
  group = new THREE.Group(); fighters: Fighter[] = []; picks: Pick[] = []; rockets: Rocket[] = []; time = TIME; /** Before the start. */ wait = 3.2; done = false; winner: Fighter | null = null; private pool: THREE.Group[] = []; /** Computer pilots fly a bit slower on Easy. */ slow = 1;
  constructor(private A: Arena, private fx: Fx, private ears: Ears, env: THREE.Texture) {
    for (const [kind, x, y, z] of PICKS) { const mesh = icon3(kind); mesh.position.set(x, y, z); this.group.add(mesh); this.picks.push({ kind, p: new V(x, y, z), wait: kind === 'over' ? 20 : 0, mesh }); }
    const body = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.4, envMap: env }), tip = new THREE.MeshStandardMaterial({ color: 0xff5a2a, roughness: 0.4, envMap: env }); for (let i = 0; i < 10; i++) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.75, 10).rotateX(Math.PI / 2), body), t = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 10).rotateX(-Math.PI / 2).translate(0, 0, -0.52), tip), f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.18).translate(0, 0, 0.3), tip); g.add(m, t, f); g.visible = false; this.group.add(g); this.pool.push(g); }
  }
  add(f: Fighter) { this.fighters.push(f); this.group.add(f.body.root); f.body.root.visible = false; }
  reset() { this.time = TIME; this.wait = 3.2; this.done = false; this.winner = null; for (const r of this.rockets) { r.mesh.visible = false; this.pool.push(r.mesh); } this.rockets = []; for (const p of this.picks) p.wait = p.kind === 'over' ? 20 : 0; for (const f of this.fighters) { f.kills = f.deaths = f.best = f.shots = f.hits = 0; f.alive = false; f.rockets = 1; } for (const f of this.fighters) f.spawn(this.place(f)); }
  /** A free corner: far from everybody, best out of sight. */
  private place(me: Fighter) { let best = this.A.spawns[0], top = -1e9; for (const s of this.A.spawns) { let k = Math.random() * 9; for (const o of this.fighters) { if (o === me || !o.alive) continue; const l = o.pos.distanceTo(s); k += Math.min(0, l - 42) * 2 - (l < 60 && this.A.sees(o.pos, s) ? 14 : 0); } if (k > top) { top = k; best = s; } } return best; }
  rank() { return [...this.fighters].sort((x, y) => y.kills - x.kills || x.deaths - y.deaths || x.id - y.id); }

  update(dt: number) {
    if (this.wait > 0) { this.wait -= dt; for (const f of this.fighters) { f.wish.move.set(0, 0, 0); f.wish.fire = f.wish.rocket = f.wish.dash = false; f.safe = 1.6; } } else if (!this.done) { this.time -= dt; if (this.time <= 0) { this.time = 0; this.finish(); } }
    for (const f of this.fighters) {
      if (!f.alive) { if ((f.out -= dt) <= 0 && !this.done) { f.spawn(this.place(f)); this.ears.back(f); } continue; }
      f.fly(dt, this.A, this.fx, this.ears, f.human ? 1 : this.slow); if (this.done) { f.wish.fire = false; continue; }
      if (f.wish.fire) { f.safe = Math.min(f.safe, 0); if (f.ready()) this.shoot(f); } if (f.wish.rocket && f.rocketReady()) this.launch(f);
    }
    // drones push each other away
    for (let i = 0; i < this.fighters.length; i++) for (let k = i + 1; k < this.fighters.length; k++) { const x = this.fighters[i], y = this.fighters[k]; if (!x.alive || !y.alive) continue; a.copy(y.pos).sub(x.pos); const l = a.length(); if (l > 2.1 || l < 1e-4) continue; a.divideScalar(l); x.pos.addScaledVector(a, (l - 2.1) / 2); y.pos.addScaledVector(a, (2.1 - l) / 2); const v = b.copy(y.vel).sub(x.vel).dot(a); if (v < 0) { x.vel.addScaledVector(a, v * 0.8); y.vel.addScaledVector(a, -v * 0.8); } }
    this.fly(dt);
    for (const p of this.picks) { if (p.wait > 0) { p.wait -= dt; p.mesh.visible = false; continue; } p.mesh.visible = true; p.mesh.rotation.y += dt * 1.6; p.mesh.position.y = p.p.y + Math.sin(this.time * 2.2 + p.p.x) * 0.18; if (!this.done) for (const f of this.fighters) if (f.alive && f.pos.distanceToSquared(p.p) < 9 && (p.kind !== 'fix' || f.hp < FULL)) { if (p.kind === 'fix') f.hp = Math.min(FULL, f.hp + 60); else if (p.kind === 'rockets') f.rockets = Math.min(4, f.rockets + 3); else f.over = 9; p.wait = WAIT[p.kind]; this.ears.pick(f, p.kind); break; } }
  }
  private shoot(f: Fighter) {
    f.barrel(a); if (!this.A.sees(f.pos, a)) a.copy(f.pos); const close = f.pos.distanceTo(f.wish.at) < 2.5; b.copy(f.wish.at).sub(close ? f.pos : a).normalize(); const s = 0.0035 + f.bloom * f.bloom * 0.024; b.x += (Math.random() - 0.5) * 2 * s; b.y += (Math.random() - 0.5) * 2 * s; b.z += (Math.random() - 0.5) * 2 * s; b.normalize(); f.used(); this.ears.shot(f);
    const r = this.A.ray(a, b, GUN.reach), wall = r ? r.t : GUN.reach; if (r) d.copy(r.n); const o = this.first(f, a, b, wall, f.human ? GUN.size : GUN.size * 0.88);
    if (o) { c.copy(a).addScaledVector(b, o.t); f.hits++; this.fx.tracer(a, c, f.body.color, f.over > 0); this.fx.sparks(c, e.copy(b).negate(), true, o.f.body.color); this.hurt(f, o.f, GUN.damage * (f.over > 0 ? 1.5 : 1) * (o.t > 60 ? 0.6 : 1)); } else { c.copy(a).addScaledVector(b, wall); this.fx.tracer(a, c, f.body.color, f.over > 0); if (r) this.fx.sparks(c, d, false); }
  }
  /** The first drone on a line. */
  first(me: Fighter, o: THREE.Vector3, dir: THREE.Vector3, max: number, size: number) { let best: Fighter | null = null, t = max; for (const f of this.fighters) { if (f === me || !f.alive) continue; const x = f.pos.x - o.x, y = f.pos.y - o.y, z = f.pos.z - o.z, k = x * dir.x + y * dir.y + z * dir.z; if (k < 0 || k - size > t) continue; const m = x * x + y * y + z * z - k * k; if (m > size * size) continue; const h = Math.max(0, k - Math.sqrt(size * size - m)); if (h < t) { t = h; best = f; } } return best ? { f: best, t } : null; }
  hurt(by: Fighter, to: Fighter, n: number) {
    if (to.safe > 0 || !to.alive || this.done) return; to.hp -= n; to.struck(); this.ears.hit(by, to, n, by.pos); if (to.hp > 0) return;
    to.hp = 0; to.alive = false; to.out = BACK; to.deaths++; to.killer = by === to ? null : by; to.body.root.visible = false; to.rockets = 0; this.fx.boom(to.pos, 1.5, to.body.color); this.fx.wreck(to.pos, to.vel, to.body.color); this.ears.boom(to.pos, true);
    if (by !== to) { by.kills++; by.streak++; by.best = Math.max(by.best, by.streak); if (by.alive) by.hp = Math.min(FULL, by.hp + 30); } this.ears.down(by === to ? null : by, to); if (by.kills >= WIN) this.finish();
  }
  private finish() { this.done = true; this.winner = this.rank()[0]; this.ears.over(); }
  /** Who a rocket would follow. */
  lock(f: Fighter) { f.dir(a); let best: Fighter | null = null, k = 0.955; for (const o of this.fighters) { if (o === f || !o.alive) continue; b.copy(o.pos).sub(f.pos); const l = b.length(), g = b.dot(a) / l; if (l < 75 && g > k && this.A.sees(f.pos, o.pos)) { k = g; best = o; } } return best; }
  private launch(f: Fighter) { const mesh = this.pool.pop(); if (!mesh) return; const to = this.lock(f); f.rocketUsed(); f.safe = 0; f.dir(a); b.copy(f.wish.at).sub(f.pos).normalize(); const p = f.pos.clone().addScaledVector(a, 0.7); p.y -= 0.3; mesh.visible = true; this.rockets.push({ p, v: b.clone().multiplyScalar(30).addScaledVector(f.vel, 0.3), by: f, to, t: 0, mesh }); this.ears.rocket(f); }
  private fly(dt: number) {
    this.rockets = this.rockets.filter(r => {
      r.t += dt; const v = Math.min(44, 30 + r.t * 16); a.copy(r.v).normalize(); if (r.to && (!r.to.alive || r.to.dashing > 0)) r.to = null;      // a dash shakes it off
      if (r.to) { b.copy(r.to.pos).sub(r.p).normalize(); const ang = a.angleTo(b); if (ang > 1e-3) a.lerp(b, Math.min(1, 1.9 * dt / ang)).normalize(); } r.v.copy(a).multiplyScalar(v);
      const step = v * dt, w = this.A.ray(r.p, a, step), o = this.first(r.by, r.p, a, w ? w.t : step, 1.5); if (o || w || r.t > 3.2 || Math.abs(r.p.x) > HALF.x + 2 || Math.abs(r.p.z) > HALF.z + 2 || r.p.y > TOP + 2 || r.p.y < LOW * 0.1) { if (o || w) r.p.addScaledVector(a, o ? o.t : w!.t - 0.2); this.blast(r, o?.f ?? null); r.mesh.visible = false; this.pool.push(r.mesh); return false; }
      r.p.addScaledVector(a, step); r.mesh.position.copy(r.p); r.mesh.quaternion.copy(q.setFromEuler(eu.set(Math.asin(clamp(a.y, -1, 1)), Math.atan2(-a.x, -a.z), r.t * 9, 'YXZ'))); this.fx.flame(c.copy(r.p).addScaledVector(a, -0.5), r.v); return true;
    });
  }
  private blast(r: Rocket, direct: Fighter | null) { this.fx.boom(r.p, 1.1); this.ears.boom(r.p, false); for (const f of this.fighters) { if (!f.alive) continue; const l = f.pos.distanceTo(r.p); if (f !== direct && (l > 6.5 || !this.A.sees(r.p, f.pos))) continue; const n = f === direct ? 62 : 48 * (1 - l / 6.5); f.vel.addScaledVector(a.copy(f.pos).sub(r.p).addScaledVector(UP, 0.6).normalize(), 16 * (1 - Math.min(1, l / 7))); this.hurt(r.by, f, f === r.by ? n * 0.4 : n); } }
}

function icon3(kind: Kind) {
  const g = new THREE.Group(), C = new THREE.Color(GLOW[kind]), m = new THREE.MeshStandardMaterial({ color: C, emissive: C, emissiveIntensity: 0.85, roughness: 0.35 }), add = (q: THREE.BufferGeometry, x = 0, y = 0, z = 0, rz = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); o.rotation.z = rz; g.add(o); };
  if (kind === 'fix') { add(new THREE.BoxGeometry(1.15, 0.4, 0.4)); add(new THREE.BoxGeometry(0.4, 1.15, 0.4)); } else if (kind === 'rockets') for (const x of [-0.38, 0, 0.38]) { add(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 12), x, -0.1); add(new THREE.ConeGeometry(0.13, 0.35, 12), x, 0.42); } else { const s = new THREE.Shape([[0.15, 0.95], [-0.5, -0.1], [-0.05, -0.1], [-0.2, -0.95], [0.5, 0.15], [0.05, 0.15]].map(p => new THREE.Vector2(...p as [number, number]))); add(new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.11)); }
  const glow = new THREE.MeshBasicMaterial({ color: C.clone().multiplyScalar(1.4), transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }), ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.035, 6, 48).rotateX(Math.PI / 2), glow), beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 5, 24, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: C } }, vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; uniform vec3 c; void main(){ gl_FragColor = vec4(c, .2 * (1. - h) * smoothstep(0., .1, h)); }' })); ring.position.y = -1; beam.position.y = 1.5; g.add(ring, beam); return g;
}
