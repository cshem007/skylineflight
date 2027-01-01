import * as THREE from 'three';
import type { Arena } from './arena';
import type { Fighter, Game, Pick } from './game';

// The computer pilots. They see only what is in sight, need a moment to react, aim with a shaky hand, run to repair when they are hurt,
// and never all go for you at once.

export type Level = 'easy' | 'normal' | 'hard';
/** err: how shaky, in degrees. react: seconds. turn: radians a second. gang: how many may go for you together. */
export const LEVELS: Record<Level, { err: number; react: number; turn: number; gang: number; dodge: number; slow: number }> = { easy: { err: 9.5, react: 0.7, turn: 2.2, gang: 1, dodge: 0.1, slow: 0.72 }, normal: { err: 6.4, react: 0.4, turn: 3.6, gang: 2, dodge: 0.3, slow: 0.9 }, hard: { err: 3.6, react: 0.25, turn: 6, gang: 3, dodge: 0.6, slow: 1 } };
/** How shaky they are when they shoot at each other: bad on purpose, so that what you do decides the match. */
const PEER = 8.5;
const V = THREE.Vector3, a = new V(), b = new V(), c = new V(), d = new V(), UP = new V(0, 1, 0), rnd = (x: number, y: number) => x + Math.random() * (y - x);

export class Bot {
  target: Fighter | null = null; private think = rnd(0, 0.4); private seen = 0; private lost = 9; private way: THREE.Vector3[] = []; private goal: Pick | null = null; private plan = 0; private strafe = 1; private flip = 1; private burst = 0; private aim = new V(0, 0, -1); private n1 = rnd(0, 99); private t = 0; private stuck = 0; private want = rnd(14, 26); private last = new V();
  constructor(public f: Fighter, private g: Game, private A: Arena, public level: Level) { }
  reset() { this.target = null; this.way = []; this.goal = null; this.plan = 0; this.seen = 0; this.lost = 9; this.f.dir(this.aim); }
  /** Something hit us, or a rocket is on its way. */
  alarm(strong: boolean) { const L = LEVELS[this.level]; if (Math.random() < L.dodge * (strong ? 1.3 : 0.3)) { this.f.wish.dash = true; this.strafe *= -1; } }
  update(dt: number, all: Bot[]) {
    const f = this.f, w = f.wish, L = LEVELS[this.level], A = this.A; w.dash = w.dash && f.dashWait <= 0; w.rocket = false; this.t += dt; if (!f.alive) { this.way = []; this.plan = 0; this.seen = 0; return; }
    if ((this.think -= dt) < 0) { this.think = rnd(0.25, 0.45); this.look(all, L.gang); }
    const T = this.target?.alive ? this.target : null, see = !!T && this.lost < 0.5; if (see) this.seen += dt; this.lost += dt;
    // where to go
    if ((this.plan -= dt) < 0) { this.plan = rnd(2.2, 3.6); this.choose(T, see); }
    this.stuck = f.pos.distanceTo(this.last) < 1.5 * dt ? this.stuck + dt : 0; this.last.copy(f.pos); if (this.stuck > 0.8) { this.stuck = 0; this.plan = 0; this.strafe *= -1; }
    if (this.goal && this.goal.wait > 0) { this.goal = null; this.way = []; this.plan = Math.min(this.plan, 0.2); }
    if (this.way.length && (this.goal || !see)) { while (this.way.length > 1 && f.pos.distanceTo(this.way[0]) < 3.2) this.way.shift(); a.copy(this.way[0]).sub(f.pos); const l = a.length(); if (this.way.length === 1 && l < 2) this.way = []; w.move.copy(a.divideScalar(l || 1)); if (see) w.move.addScaledVector(c.set(a.z, 0, -a.x), this.strafe * 0.25); }
    else if (T && see) {
      if ((this.flip -= dt) < 0) { this.flip = rnd(0.7, 2.1); this.strafe = Math.random() < 0.65 ? -this.strafe : this.strafe; this.want = rnd(13, 27); } a.copy(T.pos).sub(f.pos); const l = a.length(); a.divideScalar(l); b.crossVectors(a, UP).normalize();
      w.move.copy(b).multiplyScalar(this.strafe * 0.85).addScaledVector(a, THREE.MathUtils.clamp((l - this.want) / 9, -0.8, 0.8)); w.move.y += Math.sin(this.t * 1.1 + this.n1) * 0.45 + THREE.MathUtils.clamp((T.pos.y - f.pos.y) / 20, -0.4, 0.4);
    } else w.move.set(0, 0, 0);
    const m = w.move.length(); if (m > 0.1) { d.copy(w.move).divideScalar(m); const r = A.ray(f.pos, d, 4.5); if (r) { w.move.addScaledVector(r.n, 1.1 - r.t / 6); if (!this.goal && see) { this.strafe *= -1; this.flip = 1; } } } if (f.pos.y < 2.6) w.move.y = Math.max(w.move.y, 0.35);
    // where to point and when to shoot
    if (T && this.lost < 1.4) {
      a.copy(T.pos).addScaledVector(T.vel, see ? 0.02 : 0).sub(f.pos); const l = a.length(), k = (T.human ? L.err : PEER) * Math.PI / 180 * (1 + Math.max(0, 1.3 - this.seen) * 0.9) * (1 + Math.min(1, T.vel.length() / 24) * 0.35), t = this.t; a.divideScalar(l); b.crossVectors(a, UP).normalize(); c.crossVectors(b, a);
      a.addScaledVector(b, k * (Math.sin(t * 1.9 + this.n1) * 0.75 + Math.sin(t * 4.7 + this.n1 * 2) * 0.45)).addScaledVector(c, k * (Math.sin(t * 2.3 + this.n1 * 3) * 0.6 + Math.sin(t * 5.3) * 0.35)).normalize(); this.turn(a, L.turn * dt); w.at.copy(f.pos).addScaledVector(this.aim, Math.max(6, l));
      this.burst -= dt; if (this.burst < -rnd(0.3, 0.8)) this.burst = rnd(0.45, 1.1); w.fire = see && this.seen > L.react && this.burst > 0 && T.safe <= 0 && this.aim.dot(d.copy(T.pos).sub(f.pos).normalize()) > 0.975; w.rocket = see && f.rockets > 0 && l > 13 && l < 48 && this.seen > 1.2 && Math.random() < dt * 0.45 && T.safe <= 0;
    } else { w.fire = false; if (w.move.lengthSq() > 0.05) { a.copy(w.move).setY(w.move.y * 0.4).normalize(); this.turn(a, 3.2 * dt); } w.at.copy(f.pos).addScaledVector(this.aim, 30); }
  }
  private turn(to: THREE.Vector3, max: number) { const g = this.aim.angleTo(to); if (g < 1e-4) return; if (g > 3) this.aim.applyAxisAngle(UP, max); else this.aim.lerp(to, Math.min(1, max / g * (0.35 + Math.min(1, g * 2)))).normalize(); }
  private look(all: Bot[], gang: number) {
    const f = this.f; let best: Fighter | null = null, k = 1e9; for (const o of this.g.fighters) { if (o === f || !o.alive) continue; const l = o.pos.distanceTo(f.pos); if (l > 80 || !this.A.sees(f.pos, o.pos)) continue; let s = l + o.hp * 0.12 - (o === this.target ? 14 : 0); if (o.human && o !== this.target && all.filter(x => x !== this && x.target === o && x.lost < 2).length >= gang) s += 70; if (s < k) { k = s; best = o; } }
    if (best) { if (best !== this.target || this.lost > 1.5) this.seen = 0; this.target = best; this.lost = 0; } else if (this.lost > 5) this.target = null;
  }
  private choose(T: Fighter | null, see: boolean) {
    const f = this.f, P = this.g.picks.filter(p => p.wait <= 0), near = (k: string, max: number) => P.filter(p => p.kind === k && p.p.distanceTo(f.pos) < max).sort((x, y) => x.p.distanceTo(f.pos) - y.p.distanceTo(f.pos))[0]; this.goal = null;
    if (f.hp < 45) this.goal = near('fix', 200) ?? null; if (!this.goal && Math.random() < 0.5) this.goal = near('over', 45) ?? null; if (!this.goal && !f.rockets && Math.random() < 0.5) this.goal = near('rockets', 50) ?? null;
    if (this.goal) { this.way = this.A.path(f.pos, this.goal.p); return; } if (see) { this.way = []; return; }
    const foes = this.g.fighters.filter(o => o !== f && o.alive).sort((x, y) => x.pos.distanceTo(f.pos) - y.pos.distanceTo(f.pos)), o = T ?? foes[Math.random() < 0.6 ? 0 : Math.floor(Math.random() * foes.length)]; this.way = o ? this.A.path(f.pos, o.pos) : []; this.plan = Math.min(this.plan, 2.6);
  }
}
