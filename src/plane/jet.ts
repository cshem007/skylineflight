import { Airplane, D2R, FT, G, KT, gauss, type Env } from './physics';

// The Skyliner 70: a twin-engine passenger jet of 32 tonnes with 72 seats. Same axes and same interface as the light aircraft.
// Sizes and speeds are those of a real 70-seat regional jet; the coefficients are typical of the class and checked in tools/jet-check.ts.
export const SEATS = 72, JET_REST = 2.6, JET_FLAPS = [0, 10, 20, 35];
/** Speeds in knots. ref = over the threshold, slow = where the wing gives up, for each flap setting. */
export const JV = { vr: 128, v2: 140, vmo: 330, vfe: [330, 230, 200, 175], ref: [158, 146, 138, 131], slow: [136, 121, 113, 106], glide: [210, 175, 155, 138], gear: 250 };
const S = 72.7, B = 26, C = 3.2, M = 32000, IX = 5.1e5, IY = 1.4e6, IZ = 1.8e6, TMAX = 62000, ARM = 4.3, CD0 = 0.02, K = 0.045;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const byFlap = (t: number[], d: number) => { const i = d < 10 ? 0 : d < 20 ? 1 : 2, a = JET_FLAPS[i], f = clamp((d - a) / (JET_FLAPS[i + 1] - a), 0, 1); return t[i] + (t[i + 1] - t[i]) * f; };
const F_CL = [0.18, 0.55, 0.85, 1.15], F_CD = [0, 0.012, 0.03, 0.07];
const WHEELS = [{ x: 9.5, y: 0, k: 2.2e5, c: 26000 }, { x: -1.2, y: -2.3, k: 6.5e5, c: 95000 }, { x: -1.2, y: 2.3, k: 6.5e5, c: 95000 }], LEG = JET_REST + 0.2;
/** What touches the ground when the wheels do not. The aircraft slides on these. */
const SKIN = [[9, 0, 1.15, 'nose'], [-7, 0, 1.2, 'belly'], [1.6, -ARM, 2.05, 'left engine'], [1.6, ARM, 2.05, 'right engine'], [-3, -12.8, -0.35, 'left wing'], [-3, 12.8, -0.35, 'right wing'], [-10.5, 0, 0.35, 'tail']] as const;

export class Jet extends Airplane {
  n1 = [0.22, 0.22]; dead = [false, false]; cut = [false, false]; fire = [false, false]; push = [0, 0];
  /** 0 = up, 1 = down and locked: nose, left, right. */
  gear = [1, 1, 1]; gearDown = true; jam = [false, false, false]; hyd = true; flapJam = false; spoil = 0; rev = 0; wantRev = false;
  /** People hurt so far (rises with hard hits and rough flying). */
  hurt = 0; scrape = false; private lastHit = 0;
  override get hornAt() { return 0.205; }
  get power() { return [0, 1].filter(i => !this.dead[i] && !this.cut[i]).length; }
  get locked() { return this.gear.every(g => g > 0.97); }

  override reset(x: number, y: number, z: number, hdg: number, speed = 0, pitch = 0) {
    super.reset(x, y, z, hdg, speed, pitch); this.dead = [false, false]; this.cut = [false, false]; this.fire = [false, false]; this.jam = [false, false, false]; this.hyd = true; this.flapJam = false; this.spoil = this.rev = this.hurt = this.lastHit = 0; this.wantRev = this.scrape = false; this.gearDown = !speed; this.gear = this.gear.map(() => speed ? 0 : 1); this.fuel = 4200;
  }
  /** The wing angle that carries exactly the weight in this bank. Copying the angle of now would make every pull feed itself. */
  get level() { return this.alpha - (this.nz - 1 / Math.max(0.6, Math.cos(this.euler.roll))) * M * G / (Math.max(600, 0.6125 * this.ias * this.ias) * S * 5.2); }
  /** Metres forward for one metre down without engines, with the wheels, flaps and speed brakes as they are now. */
  get glide() { return this.glideWith(this.spoil); }
  glideWith(spoil: number) { const i = JET_FLAPS.findIndex(f => this.flap <= f + 0.5), CL = M * G / (0.6125 * (JV.glide[i] * KT) ** 2 * S); return CL / (CD0 + 0.011 + byFlap(F_CD, this.flap) + 0.018 * (this.gear[0] + this.gear[1] + this.gear[2]) / 3 + 0.055 * spoil + K * CL * CL); }
  /** Second way to get the wheels out: unlock them and let them fall. */
  dropGear() { this.gearDown = true; this.hyd = true; }

  protected override step(h: number, env: Env) {
    const c = this.ctl, sg = Airplane.sigma(this.pos.y), rho = 1.225 * sg, gh = env.ground(this.pos.x, this.pos.z), agl = this.pos.y - gh;
    // ---- air relative motion ----
    const L = Math.max(30, agl), w0 = env.wind.length(), shear = clamp(0.45 + 0.13 * Math.log(1 + Math.max(0, agl)), 0.45, 1.15), sig = env.turb * (0.6 + w0 * 0.14), g = this.gust, kg = h / clamp(L / 25, 1.2, 8), sq = Math.sqrt(2 * kg);
    g.x += -g.x * kg + sig * sq * gauss(); g.y += -g.y * kg * 1.6 + sig * 0.6 * sq * gauss() * clamp(agl / 20, 0, 1); g.z += -g.z * kg + sig * sq * gauss();
    const va = this.t1.copy(env.wind).multiplyScalar(-shear).add(this.vel).sub(g).applyQuaternion(this.inv.copy(this.quat).conjugate()), u = -va.z, v = va.x, w = -va.y, V = Math.hypot(u, v, w), Vn = Math.max(V, 20);
    const al = V > 2 ? Math.atan2(w, u) : 0, be = V > 2 ? Math.asin(clamp(v / V, -1, 1)) : 0, Q = 0.5 * rho * V * V;
    this.adot += ((al - this.aPrev) / h - this.adot) * Math.min(1, h * 12); this.aPrev = al; this.adot = V > 25 ? clamp(this.adot, -1, 1) : 0;
    // ---- engines: they need seconds to spool up, like the real thing ----
    this.rev += clamp((this.wantRev && this.onGround ? 1 : 0) - this.rev, -h, h); let T = 0, yawT = 0;
    for (const i of [0, 1]) {
      const ok = !this.dead[i] && !this.cut[i] && this.fuel > 0, n = this.n1[i], to = ok ? (this.rev > 0.5 ? 0.82 : 0.22 + 0.78 * c.throttle) : Math.min(0.16, V / 900);
      this.n1[i] += clamp(to - n, -h * 0.22, h * (0.05 + 0.27 * n)); const raw = ok ? 2200 + TMAX * clamp((this.n1[i] - 0.2) / 0.8, 0, 1) ** 1.5 * sg ** 0.75 * Math.max(0.35, 1 - 0.0018 * V) : -Q * 0.4;
      this.push[i] = ok ? raw * (1 - 1.5 * this.rev) : raw; T += this.push[i]; yawT += this.push[i] * (i ? -ARM : ARM); if (ok) this.fuel = Math.max(0, this.fuel - (0.08 + 0.55 * this.n1[i] ** 2) * h);
    }
    this.running = this.power > 0 && this.fuel > 0; this.rpm = (this.n1[0] + this.n1[1]) / 2 * 2700;
    // ---- moving parts ----
    if (!this.flapJam) this.flap += clamp(c.flaps - this.flap, -h * 2.4, h * 2.4); const fl = this.flap;
    for (const i of [0, 1, 2]) { const to = this.gearDown && this.hyd ? 1 : 0; if (this.jam[i]) { if (this.gear[i] > 0.3) this.gear[i] = Math.max(0.3, this.gear[i] - h * 0.2); else if (to) this.gear[i] = Math.min(0.3, this.gear[i] + h * 0.2); } else this.gear[i] += clamp(to - this.gear[i], -h / 6, h / 6); }
    const gd = (this.gear[0] + this.gear[1] + this.gear[2]) / 3, sp0 = this.onGround && c.throttle < 0.1 && V > 12 ? 1 : this.onGround ? 0 : c.brake; this.spoil += clamp(sp0 - this.spoil, -h * 1.5, h * 1.5);
    const de = -(clamp(c.el, -1, 1)) * 25 * D2R, da = clamp(c.ai, -1, 1) * 20 * D2R, dr = -clamp(c.ru, -1, 1) * 25 * D2R;
    // ---- wing, two halves ----
    const ph = this.p * B / (2 * Vn), qh = this.q * C / (2 * Vn), rh = this.r * B / (2 * Vn), dA = clamp(ph * 0.7, -0.16, 0.16), tau = Math.min(1, h / 0.18), sep = (a: number) => 1 / (1 + Math.exp(-(Math.abs(a) - (14.2 - fl * 0.02) * D2R) / (0.95 * D2R)));
    this.sepL += (sep(al - dA) - this.sepL) * tau; this.sepR += (sep(al + dA) - this.sepR) * tau;
    const cl0 = byFlap(F_CL, fl) - 0.3 * this.spoil * (this.onGround ? 2.6 : 1), lin = (a: number) => cl0 + 5.2 * a, half = (a: number, s: number) => (lin(a) - 0.9 * Math.sin(2 * a)) * s, lostL = half(al - dA, this.sepL), lostR = half(al + dA, this.sepR), st = (this.sepL + this.sepR) / 2;
    const hb = (agl + 0.2) / B, ge = (16 * hb) ** 2 / (1 + (16 * hb) ** 2), CLw = lin(al) - (lostL + lostR) / 2, CL = CLw + 5 * qh + 0.35 * de, sa = Math.sin(al), ca = Math.cos(al);
    const CD = CD0 + byFlap(F_CD, fl) + 0.018 * gd + 0.055 * this.spoil + K * ge * CLw * CLw + st * 1.4 * sa * sa + 0.4 * be * be + 0.03 * (Math.max(0, V * Math.sqrt(sg) - 165) / 40) ** 2, CY = -0.75 * be + 0.2 * dr;
    const cut = V < 10 ? V / 10 : 1, Cl = -0.10 * be - 0.45 * ph + (0.08 + CLw * 0.06) * rh + 0.125 * da * (1 - 0.5 * st) + 0.01 * dr + (lostR - lostL) * 0.09;
    const Cm = 0.06 + fl * 0.0004 - 1.4 * clamp(al, -0.5, 0.6) - 25 * qh - 7 * this.adot * C / (2 * Vn) - 1.6 * de - 0.12 * st * Math.sign(al), Cn = 0.15 * be - 0.25 * rh - 0.03 * ph - 0.012 * da - 0.13 * dr;
    const lift = Q * S * CL, drag = Q * S * CD; let X = -drag * ca + lift * sa + T, Y = Q * S * CY, Z = -drag * sa - lift * ca, Mx = Q * S * B * Cl * cut, My = Q * S * C * Cm * cut, Mz = Q * S * B * Cn * cut + yawT; const nzA = -Z / (M * G), nyA = Y / (M * G);
    // ---- wheels, and the skin when there are no wheels ----
    const up = this.t2.set(0, 1, 0).applyQuaternion(this.inv), ux = -up.z, uy = up.x, uz = -up.y, vb = this.f.copy(this.vel).applyQuaternion(this.inv), gu = -vb.z, gv = vb.x, gw = -vb.y, paved = env.paved(this.pos.x, this.pos.z); let touch = false, gZ = 0, gY = 0; this.squeal *= 0.99; this.scrape = false;
    const down = (vn: number) => { if (this.air > 1.5 && !touch) this.touchdown = { fpm: -this.vel.y / FT * 60, ias: this.ias, pos: this.pos.clone(), bank: Math.abs(this.euler.roll) }; const hit = -vn; if (hit > this.lastHit) { if (hit > 3.6) this.hurt += (Math.min(hit, 9) - Math.max(3.6, this.lastHit)) * 7; this.lastHit = hit; } };
    const push = (x: number, y: number, z: number, N: number, ff: number, fs: number, cs = 1, sn = 0) => { const fx = ux * N + ff * cs - fs * sn, fy = uy * N + ff * sn + fs * cs, fz = uz * N; X += fx; Y += fy; Z += fz; gZ += fz; gY += fy; Mx += y * fz - z * fy; My += z * fx - x * fz; Mz += x * fy - y * fx; };
    if (agl < 30) {
      WHEELS.forEach((o, i) => {
        if (this.gear[i] < 0.97) { this.load[i] = 0; return; } const d = gh - (this.pos.y + o.x * ux + o.y * uy + LEG * uz); if (d <= 0) { this.load[i] = 0; this.spin[i] *= 0.999; return; }
        const cx = gu + this.q * LEG - this.r * o.y, cy = gv + this.r * o.x - this.p * LEG, cz = gw + this.p * o.y - this.q * o.x, vn = cx * ux + cy * uy + cz * uz; if (i || this.jam[1] || this.jam[2]) down(vn);
        if (vn < -5.8 || d > 1.1) { this.jam[i] = true; this.gear[i] = 0; this.hurt += 4; return; }      // the leg breaks: from here on it slides
        const N = clamp(o.k * d - o.c * vn, 0, 9e5); this.load[i] = N; touch = true; if (V > 25 && this.spin[i] < cx * 0.6) this.squeal = 1; this.spin[i] += (cx - this.spin[i]) * Math.min(1, h * 10);
        const s = i ? 0 : clamp(c.ru, -1, 1) * (V < 8 ? 50 : 400 / V) * D2R * (V > 60 ? 0.5 : 1), cs = Math.cos(s), sn = Math.sin(s), fwd = cx * cs + cy * sn, sid = -cx * sn + cy * cs, mu = paved ? 0.7 : 0.4, roll = (paved ? 0.015 : 0.09) + (i ? Math.max(c.brake, c.park ? 1 : 0) * (paved ? 0.42 : 0.25) : 0);
        let ff = -clamp(fwd / 0.15, -1, 1) * roll * N, fs = -clamp(sid / (0.3 + Math.abs(fwd) * 0.07), -1, 1) * mu * N; const tot = Math.hypot(ff, fs); if (tot > mu * N) { ff *= mu * N / tot; fs *= mu * N / tot; } push(o.x, o.y, LEG, N, ff, fs, cs, sn);
      });
      for (const [x, y, z, name] of SKIN) {
        const px = this.t2.set(y, -z, -x).applyQuaternion(this.quat).add(this.pos), d = env.ground(px.x, px.z) - px.y; if (d <= 0) continue; const cx = gu + this.q * z - this.r * y, cy = gv + this.r * x - this.p * z, cz = gw + this.p * y - this.q * x, vn = cx * ux + cy * uy + cz * uz;
        if (d > 2 || (vn < -7 && !name.endsWith('wing'))) { this.crashed ??= d > 2 ? 'You flew into the ground or a building.' : `The ${name} hit the ground much too hard.`; continue; }
        down(vn); touch = true; this.scrape = V > 3; const N = clamp(9e5 * d - 8e4 * vn, 0, 1.2e6), mu = paved ? 0.34 : 0.5, sl = Math.hypot(cx, cy), k = -Math.min(1, sl / 0.4) * mu * N / Math.max(sl, 0.01); push(x, y, z, N, cx * k, cy * k);
      }
    } else this.load = [0, 0, 0];
    this.air = touch ? 0 : this.air + h; this.onGround = touch; if (this.air > 2) this.lastHit = 0;
    this.integrate(h, Mx, My, Mz, X, Y, Z, M, IX, IY, IZ);
    this.alpha = al; this.beta = be; this.tas = V; this.ias = Math.sqrt(Math.max(0, 2 * (0.5 * rho * Math.max(0, u) ** 2) / 1.225)); const ks = Math.min(1, h * 6);
    this.nz += (nzA - gZ / (M * G) - this.nz) * ks; this.ny += (nyA + gY / (M * G) - this.ny) * ks; if (!touch && Math.abs(this.nz - 1) > 1.2) this.hurt += h * 2.5;
    if (this.nz > 4.2 || this.nz < -1.8) this.crashed ??= `The wing broke at ${this.nz.toFixed(1)} g. A passenger jet is built for 2.5 g.`; else if (this.ias > JV.vmo * 1.22 * KT) this.crashed ??= 'The aircraft broke up: far beyond its top speed.';
  }
}
