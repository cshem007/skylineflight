import { Airplane, FT, G, KT, gauss, type Env } from './physics';

// The Skyblade 16: a single-engine fighter with an afterburner. Weight, wing, thrust and inertia are those of a real light fighter.
// Like the real one it cannot be flown without its computer: the stick asks for g and for a roll rate, the computer moves the tail.
// The limits are real too: 9 g, 25 degrees of wing angle, and about Mach 1.2 down low. Checked in tools/fighter-check.ts.
export const FIGHTER_REST = 2.05;
/** Speeds in knots. */
export const FV = { vr: 150, gear: 300, app: 150, touch: 135, vmo: 800, glide: 210 };
const M = 10800, S = 27.87, B = 9.6, IX = 12900, IY = 75700, IZ = 85500, MIL = 68000, WET = 50000, CLA = 3.7, CD0 = 0.0178, K = 0.125;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const WHEELS = [{ x: 3.3, y: 0, k: 1.5e5, c: 15000 }, { x: -0.9, y: -1.18, k: 2.8e5, c: 32000 }, { x: -0.9, y: 1.18, k: 2.8e5, c: 32000 }], LEG = FIGHTER_REST + 0.13;
const SKIN = [[6.5, 0, 0.35, 'nose'], [1, 0, 1.1, 'belly'], [-5.6, 0, 0.72, 'tail'], [-1.8, -4.75, 0, 'left wing'], [-1.8, 4.75, 0, 'right wing'], [1.6, 0, -1.3, 'canopy']] as const;

export class Fighter extends Airplane {
  n1 = 0.3; /** Afterburner, 0..1. */ burn = 0; dead = false; gear = 1; gearDown = true; spoil = 0; mach = 0; /** What the pilot can still see, 1 = all, 0 = nothing. */ sight = 1; hurt = 0; private blood = 0; private lastHit = 0; scrape = false; /** Wing vapour, 0..1. */ vapour = 0;
  /** What the computer asks for: g, roll rate (rad/s), slip angle (rad). */ ask = { g: 1, p: 0, b: 0, max: 0.436 };
  override get hornAt() { return 0.43; }
  override reset(x: number, y: number, z: number, hdg: number, speed = 0, pitch = 0) { super.reset(x, y, z, hdg, speed, pitch); this.ias = speed * Math.sqrt(Airplane.sigma(y)); this.dead = this.scrape = false; this.gearDown = !speed; this.gear = speed ? 0 : 1; this.spoil = this.burn = this.hurt = this.lastHit = this.blood = this.vapour = 0; this.sight = 1; this.n1 = speed ? 0.75 : 0.3; this.fuel = 3200; this.running = true; this.ask = { g: 1, p: 0, b: 0, max: 0.436 }; }
  /** Most g the wing can give at this speed. */
  get can() { return clamp(0.6125 * this.ias * this.ias * S * (CLA * this.ask.max + 0.25 * this.gear) / (M * G), 0, 9); }

  protected override step(h: number, env: Env) {
    const c = this.ctl, sg = Airplane.sigma(this.pos.y), rho = 1.225 * sg, gh = env.ground(this.pos.x, this.pos.z), agl = this.pos.y - gh;
    const L = Math.max(30, agl), w0 = env.wind.length(), shear = clamp(0.45 + 0.13 * Math.log(1 + Math.max(0, agl)), 0.45, 1.15), sig = env.turb * (0.5 + w0 * 0.12), g = this.gust, kg = h / clamp(L / 40, 0.9, 6), sq = Math.sqrt(2 * kg);
    g.x += -g.x * kg + sig * sq * gauss(); g.y += -g.y * kg * 1.6 + sig * 0.5 * sq * gauss() * clamp(agl / 20, 0, 1); g.z += -g.z * kg + sig * sq * gauss();
    const va = this.t1.copy(env.wind).multiplyScalar(-shear).add(this.vel).sub(g).applyQuaternion(this.inv.copy(this.quat).conjugate()), u = -va.z, v = va.x, w = -va.y, V = Math.hypot(u, v, w), Q = 0.5 * rho * V * V;
    const al = V > 2 ? Math.atan2(w, u) : 0, be = V > 2 ? Math.asin(clamp(v / V, -1, 1)) : 0; this.mach = V / (340.3 * Math.sqrt(Math.max(0.7, 1 - 2.25577e-5 * Math.max(0, this.pos.y)))); const Ma = this.mach;
    // ---- engine: dry power up to 90 % of the lever, fire in the pipe above it ----
    const ok = !this.dead && this.fuel > 0, to = ok ? 0.3 + 0.7 * clamp(c.throttle / 0.9, 0, 1) : Math.min(0.14, V / 1400); this.n1 += clamp(to - this.n1, -h * 0.3, h * (0.08 + 0.3 * this.n1)); this.burn += clamp((ok && c.throttle > 0.9 && this.n1 > 0.9 ? 0.25 + 7.5 * (c.throttle - 0.9) : 0) - this.burn, -h * 3, h * 1.6);
    const ram = 1 + 0.28 * Math.min(Ma, 1.3), T = ok ? (1500 + MIL * clamp((this.n1 - 0.28) / 0.72, 0, 1) ** 1.6) * sg ** 0.7 * (1 - 0.12 * Ma) + WET * this.burn * sg ** 0.75 * ram : -Q * 0.7; this.running = ok; this.rpm = this.n1 * 2700; if (ok) this.fuel = Math.max(0, this.fuel - (0.08 + 0.85 * this.n1 ** 2 + 4.4 * this.burn) * h);
    // ---- moving parts ----
    this.gear += clamp((this.gearDown ? 1 : 0) - this.gear, -h / 4, h / 4); this.spoil += clamp((this.onGround && this.touchdown && c.throttle < 0.1 && V > 15 ? 1 : this.onGround ? 0 : c.brake) - this.spoil, -h * 1.8, h * 1.8); const flap = this.gear; this.flap = flap * 20;
    // ---- lift and drag ----
    const a0 = 0.45, sep = sm(Math.abs(al), a0, a0 + 0.14); this.sepL = this.sepR = sep; const hb = (agl + 0.4) / B, ge = (16 * hb) ** 2 / (1 + (16 * hb) ** 2), pg = Ma < 0.9 ? 1 + 0.25 * Ma ** 3 : 1.18 - 0.3 * (Ma - 0.9), CL = (CLA * pg * al + 0.25 * flap) * (1 - sep) + sep * 1.0 * Math.sin(2 * al);
    const CD = CD0 + 0.024 * sm(Ma, 0.88, 1.08) + 0.03 * this.gear + 0.075 * this.spoil + K * ge * CL * CL * (1 - sep) + sep * 1.7 * Math.sin(al) ** 2 + 0.7 * be * be, lift = Q * S * CL, drag = Q * S * CD, sa = Math.sin(al), ca = Math.cos(al);
    let X = -drag * ca + lift * sa + T, Y = -Q * S * 1.05 * be, Z = -drag * sa - lift * ca; const nzA = -Z / (M * G), nyA = Y / (M * G);
    // ---- the computer: it moves the tail until the jet does what was asked, as far as the air over the tail allows ----
    const k = this.ask, e = this.t2.set(0, 1, 0).applyQuaternion(this.inv), up1 = e.y, vz = Math.max(V, 30), qa = clamp(Q / 6500, 0.03, 1), wantA = V > 25 ? clamp((k.g * M * G / Math.max(200, Q * S) - 0.25 * flap) / (CLA * pg) * 1.02, -0.16, k.max) : al, turn = (nzA - up1) * G / vz;      // turn: how fast the path itself bends; the nose has to bend with it
    const qd = clamp(turn + (wantA - al) * 3.2, -1.1, 1.1), pd = clamp(k.p, -4.8, 4.8) * clamp(Q / 9000, 0.15, 1) * (1 - 0.6 * sm(Math.abs(al), 0.25, 0.43)), rd = (this.ny * G + e.x * G) / vz + (k.b - -be) * 0 + clamp((be + k.b) * 2.2, -0.5, 0.5) + pd * Math.tan(clamp(al, -0.4, 0.45));
    let Mx = IX * clamp((pd - this.p) * 9, -16 * qa - 0.05, 16 * qa + 0.05), My = IY * clamp((qd - this.q) * 7, -5 * qa - 0.04, 5 * qa + 0.04), Mz = IZ * clamp((rd - this.r) * 4, -2.2 * qa, 2.2 * qa);
    if (this.onGround && k.g < 0) My *= 0.12;      /* rolling: the wheels carry it, the tail only damps */ if (V < 8) { Mx *= V / 8; My *= V / 8; Mz *= V / 8; }
    // ---- wheels and skin ----
    const up = this.t2.set(0, 1, 0).applyQuaternion(this.inv), ux = -up.z, uy = up.x, uz = -up.y, vb = this.f.copy(this.vel).applyQuaternion(this.inv), gu = -vb.z, gv = vb.x, gw = -vb.y, paved = env.paved(this.pos.x, this.pos.z); let touch = false, gZ = 0, gY = 0; this.squeal *= 0.99; this.scrape = false;
    const push = (x: number, y: number, z: number, N: number, ff: number, fs: number, cs = 1, sn = 0) => { const fx = ux * N + ff * cs - fs * sn, fy = uy * N + ff * sn + fs * cs, fz = uz * N; X += fx; Y += fy; Z += fz; gZ += fz; gY += fy; Mx += y * fz - z * fy; My += z * fx - x * fz; Mz += x * fy - y * fx; }, down = (vn: number) => { if (this.air > 1.5 && !touch) this.touchdown = { fpm: -this.vel.y / FT * 60, ias: this.ias, pos: this.pos.clone(), bank: Math.abs(this.euler.roll) }; if (-vn > this.lastHit) this.lastHit = -vn; };
    if (agl < 20) {
      WHEELS.forEach((o, i) => {
        if (this.gear < 0.97) { this.load[i] = 0; return; } const d = gh - (this.pos.y + o.x * ux + o.y * uy + LEG * uz); if (d <= 0) { this.load[i] = 0; this.spin[i] *= 0.999; return; } const cx = gu + this.q * LEG - this.r * o.y, cy = gv + this.r * o.x - this.p * LEG, cz = gw + this.p * o.y - this.q * o.x, vn = cx * ux + cy * uy + cz * uz; if (i) down(vn);
        if (vn < -6.2 || d > 0.9) { this.crashed ??= d > 1.6 ? 'You flew into the ground or a building.' : 'The landing gear broke: you hit the runway too hard.'; return; } const N = clamp(o.k * d - o.c * vn, 0, 4e5); this.load[i] = N; touch = true; if (V > 25 && this.spin[i] < cx * 0.6) this.squeal = 1; this.spin[i] += (cx - this.spin[i]) * Math.min(1, h * 10);
        const s = i ? 0 : clamp(c.ru, -1, 1) * (V < 8 ? 32 : 256 / V) * 0.01745 * (V > 50 ? 0.5 : 1), cs = Math.cos(s), sn = Math.sin(s), fwd = cx * cs + cy * sn, sid = -cx * sn + cy * cs, mu = paved ? 0.72 : 0.42, roll = (paved ? 0.015 : 0.1) + (i ? Math.max(c.brake, c.park ? 1 : 0) * (paved ? 0.46 : 0.28) : 0);
        let ff = -clamp(fwd / 0.15, -1, 1) * roll * N, fs = -clamp(sid / (0.3 + Math.abs(fwd) * 0.07), -1, 1) * mu * N; const tot = Math.hypot(ff, fs); if (tot > mu * N) { ff *= mu * N / tot; fs *= mu * N / tot; } push(o.x, o.y, LEG, N, ff, fs, cs, sn);
      });
      for (const [x, y, z, name] of SKIN) { const px = this.t2.set(y, -z, -x).applyQuaternion(this.quat).add(this.pos), d = env.ground(px.x, px.z) - px.y; if (d <= 0) continue; const cx = gu + this.q * z - this.r * y, cy = gv + this.r * x - this.p * z, cz = gw + this.p * y - this.q * x, vn = cx * ux + cy * uy + cz * uz; if (d > 1.5 || vn < -4.5 || name === 'canopy') { this.crashed ??= d > 1.5 || V > 110 ? 'You flew into the ground or a building.' : `The ${name} hit the ground too hard.`; continue; } down(vn); touch = true; this.scrape = V > 3; const N = clamp(4e5 * d - 4e4 * vn, 0, 4e5), sl = Math.hypot(cx, cy), f = -Math.min(1, sl / 0.4) * (paved ? 0.34 : 0.5) * N / Math.max(sl, 0.01); push(x, y, z, N, cx * f, cy * f); }
    } else this.load = [0, 0, 0];
    this.air = touch ? 0 : this.air + h; this.onGround = touch; if (this.air > 2) this.lastHit = 0; this.integrate(h, Mx, My, Mz, X, Y, Z, M, IX, IY, IZ);
    this.alpha = al; this.beta = be; this.tas = V; this.ias = Math.sqrt(Math.max(0, 2 * (0.5 * rho * Math.max(0, u) ** 2) / 1.225)); const ks = Math.min(1, h * 9); this.nz += (nzA - gZ / (M * G) - this.nz) * ks; this.ny += (nyA + gY / (M * G) - this.ny) * ks;
    // ---- the pilot: above about 5 g the heart cannot push the blood up to the eyes for long ----
    this.blood = clamp(this.blood + (this.nz > 5.2 ? (this.nz - 5.2) * 0.075 : this.nz < -1.5 ? 0.12 : -0.28) * h, 0, 1.15); this.sight = 1 - sm(this.blood, 0.3, 1.1);
    this.vapour += (clamp(sm(this.nz, 4, 7.5) + sm(Ma, 0.93, 0.97) * (1 - sm(Ma, 1.0, 1.05)), 0, 1) * sm(sg, 0.72, 0.9) - this.vapour) * Math.min(1, h * 6);
    if (this.ias > 860 * KT) this.crashed ??= 'The aircraft broke up: far beyond its top speed.';
  }
}

export interface FighterInput { el: number; ai: number; ru: number; brake: number; help: 'easy' | 'real' | 'pedals'; idle: number; landed: boolean }
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/** Stick to g and roll rate. Easy adds: wings level by themselves from a small bank, a turn that keeps its height, and help with the landing. Everything but "With pedals" has the automatic ground rescue that real ones have. */
export class FighterFly {
  /** A contest: you land it yourself. */ solo = false;
  save = false; /** Seconds the ground rescue has worked in this flight. */ saves = 0; level = false; land = false; ready = false; private path = 0; private hdg = 0; private air = false; private kt0 = 0; private acc = 0; private armed = false; private alt = NaN;
  reset(a: Fighter) { const v = a.vel.length(); this.path = v > 20 ? Math.asin(clamp(a.vel.y / v, -1, 1)) : 0; this.hdg = a.euler.hdg; this.air = v > 20; this.save = this.level = this.land = this.ready = false; this.saves = 0; this.armed = v > 20; this.kt0 = v / KT; this.acc = 0; this.alt = NaN; }
  /** Would a hard pull from here, started in half a second, still clear the ground? */
  private danger(a: Fighter, ground: (x: number, z: number) => number, margin: number) {
    let V = a.vel.length(); if (V < 50) return false; const V0 = V, vh = Math.hypot(a.vel.x, a.vel.z), dx = a.vel.x / Math.max(vh, 1), dz = a.vel.z / Math.max(vh, 1); let { x, y, z } = a.pos, gam = Math.asin(clamp(a.vel.y / V, -1, 1)), roll = Math.abs(a.euler.roll) + Math.max(0, Math.abs(a.p) - 1) * 0.15, n = 0; const s = 0.2;
    for (let t = 0; t < 12; t += s) {
      if (t > 0.25) roll = Math.max(0, roll - Math.min(2.6, 1 + roll * 2) * s); const can = Math.max(1, Math.min(5.6, a.can * 0.82 * (V / V0) ** 2)); n += ((roll > 1.1 ? 0.6 : can) - n) * Math.min(1, s * 2.2);      /* first it rolls upright, and while it does, the nose keeps falling */
      gam = clamp(gam + (n * Math.cos(roll) - Math.cos(gam)) * G / V * s, -1.5, 0.9); V = Math.max(60, V - (Math.sin(gam) * G + (n > 3 ? 4 : 0)) * s); y += Math.sin(gam) * V * s; x += Math.cos(gam) * V * dx * s; z += Math.cos(gam) * V * dz * s; if (y < ground(x, z) + margin) return true;
    } return false;
  }
  update(dt: number, a: Fighter, p: FighterInput, half: number, ground: (x: number, z: number) => number) {
    const c = a.ctl, e = a.euler, kt = a.ias / KT, V = Math.max(25, a.vel.length()), h = a.pos.y - FIGHTER_REST - ground(a.pos.x, a.pos.z), easy = p.help === 'easy', k = a.ask; this.acc += ((kt - this.kt0) / Math.max(dt, 1e-3) - this.acc) * Math.min(1, dt * 1.5); this.kt0 = kt; c.brake = p.brake; k.max = easy ? 0.36 : 0.436; k.b = 0;
    const gam = Math.asin(clamp(a.vel.y / V, -1, 1)), cr = Math.cos(e.roll), dir = Math.cos(e.hdg) > 0 ? 1 : -1;
    if (a.onGround) {
      this.save = this.level = false; if (c.park && c.throttle > 0.3 && easy && !p.landed) c.park = false; if (!p.landed) this.land = false; this.air = false; if (easy && p.landed && (c.throttle < 0.1 || a.dead)) c.brake = Math.max(c.brake, a.dead ? 1 : 0.8); if (Math.abs(p.ru) + Math.abs(p.ai) > 0.05 || V < 26) this.hdg = e.hdg;
      const base = dir > 0 ? 0 : Math.PI, near = Math.abs(a.pos.x) < 20 && Math.abs(wrap(this.hdg - base)) < 0.3 && !p.ru && !p.ai, line = near ? clamp(-a.pos.x * dir * 0.012, -0.1, 0.1) : 0; c.ru = clamp(p.ru + p.ai * 0.5 + (p.help === 'pedals' || p.ru || p.ai ? 0 : clamp(wrap((near ? base : this.hdg) + line - e.hdg) * 5 - a.r * 4, -1, 1)), -1, 1);
      k.p = clamp(-e.roll * 2, -1, 1); const rot = !p.landed && kt > FV.vr - 12 && (p.el > 0.05 || easy && kt > FV.vr + 8); k.g = rot ? clamp(0.6 + (0.2 - e.pitch) * 5, 0, 1.6) : p.landed && kt > 90 && e.pitch > 0.03 ? clamp(0.35 + (0.14 - e.pitch) * 2, 0, 0.9) : -0.2; this.path = 0.16; return;
    }
    if (!this.air) { this.air = true; this.path = Math.max(0.14, gam); }
    // ---- ground rescue ----
    const slow = a.gear > 0.5 || a.dead, margin = 16 + Math.min(45, V * 0.1); if (p.help !== 'pedals' && !slow) { if (!this.save && this.danger(a, ground, margin)) this.save = true; else if (this.save && (gam > 0.12 && !this.danger(a, ground, margin + 25))) { this.save = false; this.path = gam; this.hdg = e.hdg; } } else this.save = false;
    if (this.save || this.level) {
      if (this.save) this.saves += dt; const hard = this.save, rl = e.roll, over = Math.abs(rl); k.p = clamp(-rl * 4, -3.6, 3.6); k.g = over > 1.2 ? clamp(cr, 0, 1) : hard ? Math.min(6.5, a.can * 0.92) * clamp(1.3 - over, 0.3, 1) : clamp(cr + (0.04 - gam) * 6, 0, 4.5); if (hard && kt < 380 && !a.dead) c.throttle = Math.max(c.throttle, 0.9);
      if (this.level && (Math.abs(p.ai) > 0.4 || Math.abs(p.el) > 0.4 || over < 0.06 && Math.abs(gam - 0.04) < 0.05)) { this.level = false; this.path = gam; this.hdg = e.hdg; } return;
    }
    // ---- hands ----
    const roll = p.ai * (easy ? 2.5 : 4.4) * (h < 15 ? 0.4 : 1); k.b = p.ru * 0.13; const fl = Math.cos(gam) * cr;      /* g that only carries the weight */
    if (p.el > 0) k.g = fl + p.el * ((easy ? 7 : 9) - fl); else if (p.el < 0) k.g = fl + p.el * ((easy ? 1.2 : 3) + fl);
    if (Math.abs(p.ai) > 0.03) k.p = roll; else if (easy && Math.abs(e.roll) < 0.55 && Math.abs(gam) < 1.1) { const t = this.land ? this.steer(a, half, dir) : Math.abs(e.roll) > 0.05 ? 0 : clamp(wrap(this.hdg - e.hdg) * 1.2, -0.08, 0.08); k.p = clamp((t - e.roll) * 2.2, -1.4, 1.4); } else k.p = 0; if (Math.abs(e.roll) > 0.06 || Math.abs(p.ru) > 0.04) this.hdg = e.hdg;
    const calm = Math.abs(p.el) < 0.03; if (!calm || this.land || Math.abs(this.path) > 0.02 || a.dead) this.alt = NaN; else if (Number.isNaN(this.alt) && Math.abs(gam) < 0.02) this.alt = a.pos.y; if (!Number.isNaN(this.alt)) this.path = clamp((this.alt - a.pos.y) * 0.0009, -0.019, 0.019);
    if (!calm) this.path = gam; else if (Math.abs(e.roll) < 1.3 && Math.abs(gam) < 1.25) k.g = clamp((Math.cos(gam) + clamp((this.path - gam) * (easy ? 9 : 5) * Math.min(1.5, V / 150), -1.5, 2.5)) / Math.max(0.28, cr), -0.5, easy ? 4.5 : 3.5); else k.g = clamp(fl, -0.4, 1);
    if (easy && calm && kt < 190 && a.gear < 0.5 && this.path > 0) this.path = Math.max(-0.12, this.path - dt * 0.12);      /* running out of speed: let the nose come down */
    if (a.dead && calm && h > 25) { this.path = clamp(this.path + clamp((kt - FV.glide) * 0.0016 + this.acc * 0.02, -0.06, 0.05) * dt, -0.35, 0.02); }      /* no engine: trade height for 210 knots */
    // ---- landing ----
    const d = (a.pos.z - dir * (half - 300)) * dir, x = a.pos.x, trk = Math.atan2(a.vel.x * dir, -a.vel.z * dir), over = Math.abs(x) < 45 && Math.abs(a.pos.z) < half + 80; this.armed ||= d > 1200 || a.dead;
    this.ready = easy && !this.solo && this.armed && d > -900 && d < 13000 && h < Math.max(20, d * (a.dead ? 0.24 : 0.0524) + (this.land ? 450 : 320)) && Math.abs(x) < 140 + Math.max(0, d) * 0.25 && Math.abs(trk) < 0.95; this.land = this.ready && a.gearDown && (a.dead || c.throttle < 0.85 || this.land && p.idle > 0.6);
    if (this.land) {
      const vt = FV.app + (d > 6000 ? 30 : 0); if (!a.dead && p.idle > 1) { const want = h < 4 && over ? 0 : clamp(0.42 + (vt - kt) * 0.02 - this.acc * 0.11, 0.02, 0.9); c.throttle += clamp(want - c.throttle, -0.5 * dt, 0.5 * dt); if (kt > vt + 25) c.brake = Math.max(c.brake, 1); }
      if (calm) { if (h < Math.max(9, -a.vel.y * 2.6) && over) this.flare(a, V, h); else { const want = Math.max(0, d) * 0.0524 + 1, g = a.dead ? clamp(-(h - 12) / Math.max(250, d + 250), -0.28, kt < FV.glide - 25 ? -0.09 : -0.03) : -0.0524 + clamp((want - h) * 0.0012, -0.05, 0.05); if (a.dead && d > 2500 && h < d * 0.15) return; this.path += clamp(g - this.path, -dt * 0.05, dt * 0.05); } }
    }
    if (a.dead && calm && h < Math.max(14, -a.vel.y * 3.4)) this.flare(a, V, h); if (a.dead && easy && h > 45 && this.ready && h > (d + 250) * 0.15) c.brake = 1;      /* too high without an engine: the speed brakes eat it */
    c.el = p.el; c.ai = p.ai; c.ru = p.ru;
    if (easy && kt > FV.vmo - 25) { c.brake = Math.max(c.brake, clamp((kt - FV.vmo + 25) / 25, 0, 1)); if (kt > FV.vmo - 10) c.throttle = Math.max(0.2, c.throttle - dt * 0.5); }      /* too fast: speed brake and less power, by itself */
  }
  private flare(a: Fighter, V: number, h: number) { const sink = -(0.7 + Math.max(0, h) * 0.2); this.path = clamp(Math.asin(clamp(sink / V, -1, 1)), -0.1, 0); a.ask.g = clamp(1 + (sink - a.vel.y) * 0.5, 0.3, 1.9); }
  private steer(a: Fighter, half: number, dir: number) { void half; const trk = Math.atan2(a.vel.x * dir, -a.vel.z * dir); return clamp((clamp(-a.pos.x * dir * 0.0018, -0.4, 0.4) - trk) * 2, -0.5, 0.5) * (a.pos.y < 40 ? 0.5 : 1); }
}
