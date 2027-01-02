import { Airplane, FT, G, KT, gauss, type Env } from './physics';

// The Skylift 5: a five-seat turbine helicopter of 1.3 tonnes. Same axes and interface as the aeroplanes.
// The rotor is blade-element lift plus momentum-theory inflow, so hover power, ground effect, the extra lift when you start
// moving, and flying down with a dead engine are not written in anywhere: they come out. Checked in tools/heli-check.ts.
export const HELI_REST = 1.57;
/** Speeds in knots. */
export const HV = { vne: 130, cruise: 105, auto: 65 };
const M = 1300, R = 5.08, A = Math.PI * R * R, OM = 41.4, SIG = 0.0414, LIFT = 5.7, CD0 = 0.0105, PMAX = 236e3, IR = 820, IX = 900, IY = 2600, IZ = 2300, MAST = 1.75, LT = 6;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SKIDS = [[1.15, -0.95], [1.15, 0.95], [-1.25, -0.95], [-1.25, 0.95]], FOOT = 1.62;
const HARD = [[2.3, 0, 0.55, 'nose'], [0, 0, 1.15, 'belly'], [-6.6, 0, 0.5, 'tail rotor'], [-4, 0, -0.1, 'tail'], [R, 0, -1.9, 'rotor'], [-R * 0.9, 0, -1.9, 'rotor'], [0, R, -1.9, 'rotor'], [0, -R, -1.9, 'rotor']] as const;

export class Heli extends Airplane {
  /** Rotor speed, 1 = 100 %. */ rotor = 1; /** Engine power now, 0..1 of the maximum. */ torque = 0; thrust = M * G; vi = 8; /** Falling into its own downwash, 0..1. */ ring = 0;
  /** Broken things. */ dead = false; noTail = false; hurt = 0; private lastHit = 0;
  /** Disc tilt, forward and right, rad. */ tiltF = 0; tiltR = 0; private pe = 0; on = [0, 0, 0, 0];
  override get hornAt() { return 9; } override get stalled() { return 0; }
  override reset(x: number, y: number, z: number, hdg: number, speed = 0, pitch = 0) {
    super.reset(x, y, z, hdg, speed, pitch); this.rotor = 1; this.dead = this.noTail = false; this.hurt = this.lastHit = this.ring = 0; this.tiltF = this.tiltR = 0; this.fuel = 280; this.running = true; this.vi = speed > 15 ? 2.5 : speed || this.ctl.throttle > 0.3 ? 8 : 0.5; this.pe = speed ? 9e4 : 3e4; this.thrust = M * G;
  }
  /** Lever position that carries the weight right now. */
  get carry() { const s = Airplane.sigma(this.pos.y) * 1.225, tip = OM * R * this.rotor, mu2 = (this.tas / Math.max(60, tip)) ** 2, up = Math.max(0.6, Math.cos(this.euler.pitch) * Math.cos(this.euler.roll)), need = M * G / up / (0.5 * s * A * SIG * LIFT * tip * tip); return clamp((need + (this.vi + this.axial) / tip / 2) / (1 / 3 + mu2 / 2) / 0.24, 0, 1); }
  axial = 0;

  protected override step(h: number, env: Env) {
    const c = this.ctl, sg = Airplane.sigma(this.pos.y), rho = 1.225 * sg, gh = env.ground(this.pos.x, this.pos.z), agl = this.pos.y - gh;
    // ---- air ----
    const w0 = env.wind.length(), shear = clamp(0.45 + 0.13 * Math.log(1 + Math.max(0, agl)), 0.45, 1.15), sig = env.turb * (0.5 + w0 * 0.1), g = this.gust, kg = h / 1.6, sq = Math.sqrt(2 * kg);
    g.x += -g.x * kg + sig * sq * gauss(); g.y += -g.y * kg + sig * 0.5 * sq * gauss() * clamp(agl / 15, 0, 1); g.z += -g.z * kg + sig * sq * gauss();
    const va = this.t1.copy(env.wind).multiplyScalar(-shear).add(this.vel).sub(g).applyQuaternion(this.inv.copy(this.quat).conjugate()), u = -va.z, v = va.x, w = -va.y, V = Math.hypot(u, v, w);
    // ---- engine and rotor speed ----
    const ok = !this.dead && this.fuel > 0, om = OM * this.rotor, tip = Math.max(20, om * R); this.running = ok;
    // ---- the disc leans where the stick points it, a moment later; speed leans it back, and it lags behind when the body turns ----
    const mu = Math.hypot(u, v) / tip, tf = clamp(-c.el, -1, 1) * 0.2 - 0.3 * u / tip + 0.1 * this.q, tr = clamp(c.ai, -1, 1) * 0.17 - 0.12 * v / tip - 0.1 * this.p, k = Math.min(1, h / 0.07);
    this.tiltF += (tf - this.tiltF) * k; this.tiltR += (tr - this.tiltR) * k;
    // ---- lift and inflow ----
    const sF = Math.sin(this.tiltF), sR = Math.sin(this.tiltR), Vn = u * sF + v * sR - w, Vt = Math.hypot(u, v); this.axial = Vn;      /* air going down through the disc because of the movement */
    const th = 0.24 * clamp(c.throttle, 0, 1), vh = Math.sqrt(M * G / (2 * rho * A)), hub = (agl + 1.9) / R, ge = 1 - clamp(1.9 * (1 / (4 * Math.max(0.55, hub))) ** 2, 0, 0.32) * (1 - sm(Vt, 6, 20));
    this.ring += (sm(-Vn, 0.62 * vh, 0.95 * vh) * (1 - sm(-Vn, 1.5 * vh, 1.9 * vh)) * (1 - sm(Vt, 7, 13)) * sm(c.throttle, 0.25, 0.45) - this.ring) * Math.min(1, h * 1.5);
    let T = 0.5 * rho * A * SIG * LIFT * tip * tip * (th * (1 / 3 + mu * mu / 2) - (this.vi * ge + Vn) / tip / 2); T = clamp(T, -0.3 * M * G, 0.5 * rho * A * SIG * tip * tip * 0.42) * (1 - 0.45 * this.ring); this.thrust = T;
    const U = Math.sqrt(Vt * Vt + (Vn + this.vi) ** 2 + (0.5 * vh) ** 2); this.vi += (Math.max(0, T) / (2 * rho * A * U) - this.vi) * Math.min(1, h / 0.12);
    const rel = this.rotor, prof = SIG * CD0 / 8 * rho * A * tip ** 3 * (1 + 4.65 * mu * mu + 90 * Math.max(0, mu - 0.3) ** 2 + 14 * Math.max(0, rel - 1.05)), need = T * (this.vi * ge * 1.14 + Vn) + prof, tailP = this.noTail ? 0 : 0.07 * Math.max(0, need);
    const max = PMAX * Math.min(1, sg * 1.12), want = ok ? clamp(need + tailP + (1 - rel) * 2.2e6, 8e3, max) : 0; this.pe += (want - this.pe) * Math.min(1, h / (ok ? 0.25 : 0.5)); this.torque = this.pe / PMAX;
    this.rotor = clamp(rel + (this.pe - need - tailP) / Math.max(om, 8) / IR * h / OM, 0.05, 1.25); this.rpm = this.rotor * 2400; if (ok) this.fuel = Math.max(0, this.fuel - (0.012 + 0.018 * this.torque) * h);
    // ---- torque, tail rotor, fin ----
    const Qr = this.pe / Math.max(om, 8), Tt = this.noTail ? 0 : (900 - clamp(c.ru, -1, 1) * 1500) * rel * rel * sg;
    let X = T * sF, Y = T * sR + Tt, Z = -T * Math.cos(this.tiltF) * Math.cos(this.tiltR), Mx = T * sR * MAST - Tt * 0.35, My = -T * sF * MAST, Mz = Qr - Tt * LT;
    const q5 = 0.5 * rho; X -= q5 * 0.95 * Math.abs(u) * u; Y -= q5 * (2.2 * Math.abs(v) + 0.9 * Math.abs(u)) * v; Z -= q5 * 3.4 * Math.abs(w) * w;
    Mz += q5 * (4.4 * Math.abs(u) * v * LT * (this.noTail ? 0.95 : 0.55) - 0.33 * u * Math.abs(u) * LT * 0.5) - this.r * (1100 * (this.noTail ? 0.4 : 1) + 42 * Math.abs(u)); My += -q5 * 0.9 * Math.abs(u) * (w - this.q * -3.6) * 3.6 - this.q * 900 + q5 * 0.06 * u * Math.abs(u) * 3.6; Mx -= this.p * 700 + q5 * 0.5 * Math.abs(u) * v * 0.4;
    const over = sm(Math.abs(u) / KT, HV.vne + 4, HV.vne + 26); if (over) { Mx -= over * 5200; My += over * 5200; }      // the blade that goes backwards stalls: nose up, roll left
    const shake = this.ring * 0.5 + over * 0.4; if (shake) { Mx += gauss() * 2600 * shake; My += gauss() * 4200 * shake; } const nzA = -Z / (M * G), nyA = (Y) / (M * G);
    // ---- skids ----
    const up = this.t2.set(0, 1, 0).applyQuaternion(this.inv), ux = -up.z, uy = up.x, uz = -up.y, vb = this.f.copy(this.vel).applyQuaternion(this.inv), gu = -vb.z, gv = vb.x, gw = -vb.y; let touch = false, gZ = 0, gY = 0; this.squeal *= 0.98; const paved = env.paved(this.pos.x, this.pos.z);
    SKIDS.forEach(([x, y], i) => {
      this.on[i] = 0; if (agl > 9) return; const px = this.pos.x, d = gh - (this.pos.y + x * ux + y * uy + FOOT * uz); void px; if (d <= 0) return; const cx = gu + this.q * FOOT - this.r * y, cy = gv + this.r * x - this.p * FOOT, cz = gw + this.p * y - this.q * x, vn = cx * ux + cy * uy + cz * uz;
      if (this.air > 1.2 && !touch) { this.touchdown = { fpm: -this.vel.y / FT * 60, ias: this.ias, pos: this.pos.clone(), bank: Math.abs(this.euler.roll) }; } if (-vn > this.lastHit) { if (-vn > 2.4) this.hurt += (Math.min(-vn, 8) - Math.max(2.4, this.lastHit)) * 0.45; this.lastHit = -vn; }
      if (d > 1.3) { this.crashed ??= 'You flew into a building or a slope.'; return; } if (vn < -6.2) { this.crashed ??= 'The skids broke: you came down too hard.'; return; }
      const N = clamp(62000 * d - 6500 * vn, 0, 60000); this.on[i] = N; touch = true; const sl = Math.hypot(cx, cy), m = (paved ? 0.45 : 0.6) * N * Math.min(1, sl / 0.12) / Math.max(sl, 1e-3); if (sl > 2) this.squeal = Math.min(1, sl / 9); const fx = ux * N - cx * m, fy = uy * N - cy * m, fz = uz * N; X += fx; Y += fy; Z += fz; gZ += fz; gY += fy; Mx += y * fz - FOOT * fy; My += FOOT * fx - x * fz; Mz += x * fy - y * fx;
    });
    this.air = touch ? 0 : this.air + h; this.onGround = touch; if (this.air > 2) this.lastHit = 0;
    for (const [x, y, z, name] of HARD) { const p = this.t2.set(y, -z + (name === 'rotor' ? (x ? -Math.sign(x) * this.tiltF : -Math.sign(y) * this.tiltR) * R : 0), -x).applyQuaternion(this.quat).add(this.pos), deep = env.ground(p.x, p.z) - p.y; if (deep > 0) this.crashed ??= name === 'rotor' ? 'The rotor hit something. Keep more room around you.' : name === 'tail rotor' ? 'The tail rotor hit the ground: the nose was too high.' : `The ${name} hit something.`; }
    this.integrate(h, Mx, My, Mz, X, Y, Z, M, IX, IY, IZ);
    this.alpha = V > 3 ? Math.atan2(w, u) : 0; this.beta = V > 3 ? Math.asin(clamp(v / V, -1, 1)) : 0; this.tas = V; this.ias = Math.max(0, u) * Math.sqrt(sg); const ks = Math.min(1, h * 6);
    this.nz += (nzA - gZ / (M * G) - this.nz) * ks; this.ny += (nyA + gY / (M * G) - this.ny) * ks; this.oilT = 82; this.oilP = ok ? 62 : 0;
    if (this.air > 3 && this.rotor < 0.62) this.crashed ??= 'The rotor turned too slowly to carry you. Lower the lever at once when the engine stops.'; if (this.rotor > 1.19) this.crashed ??= 'The rotor turned much too fast and came apart.';
  }
}

export interface HeliInput { /** + = pull back */ el: number; ai: number; ru: number; /** Stick or keys for up and down, -1..1. */ lift: number; /** A real lever: its position, 0..1. */ lever: number | null; help: 'easy' | 'real' | 'pedals'; }
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
/**
 * The computer between your hands and the rotor.
 * Easy: the stick asks for a speed, the lever for a climb, hands off = it stands still in the air, like a camera drone.
 * Realistic: the stick asks for an attitude and the lever is the lever; standing still is your job. With pedals: nearly raw, and the torque is yours too.
 */
export class HeliFly {
  hx = NaN; hz = NaN; hdg = 0; alt = NaN; private iv = 0; private sp = 0; private sl = 0; private ip = 0; private ir = 0; /** The engine is off and the computer is holding the rotor speed. */ gliding = false;
  reset(a: Heli) { this.hx = this.hz = this.alt = NaN; this.hdg = a.euler.hdg; this.iv = this.ip = this.ir = 0; this.sp = a.vel.x * Math.sin(this.hdg) - a.vel.z * Math.cos(this.hdg); this.sl = 0; this.gliding = false; }
  update(dt: number, a: Heli, p: HeliInput, ground: number) {
    const c = a.ctl, e = a.euler, sh = Math.sin(e.hdg), ch = Math.cos(e.hdg), vf = a.vel.x * sh - a.vel.z * ch, vr = a.vel.x * ch + a.vel.z * sh, h = a.pos.y - HELI_REST - ground, V = Math.hypot(vf, vr); this.gliding = !a.running;
    let pitch: number, roll: number, rate: number; const easy = p.help === 'easy', T = Math.max(4000, a.thrust);
    if (p.help === 'pedals') {      // nearly raw: a little damping, as a mechanical stabiliser bar gives
      c.el = clamp(p.el * 0.9 + 0.3 * a.ias / 210 / 0.2 * -0.85 - a.q * 0.9, -1, 1); c.ai = clamp(p.ai * 0.9 - a.p * 0.7 + 0.03, -1, 1); c.ru = clamp(p.ru, -1, 1); this.lever(dt, a, p); return;
    }
    if (easy && !a.onGround) {
      const s = -p.el, want = s > 0 ? (0.22 * s + 0.78 * s ** 3) * 57 : s * 9, fast = sm(V, 8, 18); this.sp += clamp(want - this.sp, -(5 + 3 * fast) * dt, 6 * dt); this.sl += clamp(p.ai * 8 * (1 - fast) - this.sl, -6 * dt, 6 * dt);
      let tf = this.sp, tr = this.sl; if (!p.el && !p.ai && V < 1.4 && a.running) { if (Number.isNaN(this.hx)) { this.hx = a.pos.x; this.hz = a.pos.z; } const ex = this.hx - a.pos.x, ez = this.hz - a.pos.z; tf += clamp((ex * sh - ez * ch) * 0.5, -1, 1); tr += clamp((ex * ch + ez * sh) * 0.5, -1, 1); } else this.hx = this.hz = NaN;
      if (this.gliding) { const g = 33; tf = h > 32 && !p.el ? g : h > 32 ? clamp(this.sp, 24, 42) : Math.max(0, vf - 7); this.sp = tf; }      /* engine off: it keeps 65 knots by itself, and flares at the end */
      const ef = tf - vf, er = tr - vr; this.ip = clamp(this.ip + ef * dt * 0.02, -0.12, 0.12); this.ir = clamp(this.ir + er * dt * 0.02, -0.1, 0.1);
      pitch = clamp(-(ef * 0.075 + this.ip), -0.34, this.gliding && h < 32 ? 0.3 : clamp(0.26 - (a.rotor - 1.03) * 3, 0.06, 0.26));      /* stopping hard drives the rotor like a windmill: ease off before it runs too fast */ if (this.gliding && h < 4) pitch = clamp(pitch, 0, 0.06); roll = clamp((er * 0.09 + this.ir) * (1 - fast) + p.ai * 0.72 * fast, -0.72, 0.72);
      if (h < 2.2) { pitch = clamp(pitch, -0.14, 0.12); roll = clamp(roll, -0.12, 0.12); }
      const turn = fast * 9.81 * Math.tan(e.roll) / Math.max(V, 8); rate = p.ru * 1.0 * (1 - 0.6 * fast) + turn; if (Math.abs(p.ru) > 0.04 || fast * Math.abs(e.roll) > 0.06) this.hdg = e.hdg; else rate += clamp(wrap(this.hdg - e.hdg) * 1.6, -0.6, 0.6);
    } else {
      const k = a.onGround ? 0.25 : 1; pitch = p.el * 0.5 * k; roll = p.ai * 0.62 * k; this.hx = this.hz = NaN; this.sp = vf; this.sl = vr; const fast = sm(V, 8, 20), turn = a.onGround ? 0 : fast * 9.81 * Math.tan(e.roll) / Math.max(V, 8); rate = p.ru * 1.0 * (1 - 0.6 * fast) + turn; if (Math.abs(p.ru) > 0.04 || Math.abs(turn) > 0.03 || a.onGround && Math.max(...a.on) > 1200) this.hdg = e.hdg; else rate += clamp(wrap(this.hdg - e.hdg) * 1.4, -0.5, 0.5);
      if (a.onGround && easy) { pitch = roll = 0; }
    }
    // attitude -> body rates -> how far the disc must lean
    const qd = clamp((pitch - e.pitch) * 2.6, -0.9, 0.9), pd = clamp((roll - e.roll) * 3.2, -1.4, 1.4), r0 = rate * Math.cos(e.roll), mq = IY * clamp((qd + r0 * Math.sin(e.roll) - a.q) * 4.5, -3, 3), mp = IX * clamp((pd - a.p) * 6, -7, 7);
    const ground2 = a.onGround && !(c.throttle > a.carry * 0.9) ? 0.3 : 1, tf = -mq / (T * MAST) * ground2, tr = mp / (T * MAST) * ground2, tip = OM * R * Math.max(0.5, a.rotor), ua = a.tas * Math.cos(a.beta) * Math.cos(a.alpha), va = a.tas * Math.sin(a.beta);
    c.el = clamp(-(tf + 0.3 * ua / tip - 0.1 * a.q) / 0.2, -1, 1); c.ai = clamp((tr + 0.12 * va / tip + 0.1 * a.p) / 0.17, -1, 1);
    // pedals: cancel the torque, then turn at the wanted rate
    const Qr = a.torque * PMAX / Math.max(OM * a.rotor, 8), mz = IZ * clamp((r0 + 3 * a.beta * sm(V, 12, 25) - a.r) * 4, -3, 3), fin = 0.6125 * (4.4 * Math.abs(ua) * va * LT * 0.55 - 0.33 * ua * Math.abs(ua) * LT * 0.5) - a.r * (1100 + 42 * Math.abs(ua)); c.ru = clamp((900 - (Qr + fin - mz) / LT / Math.max(0.3, a.rotor ** 2)) / 1500, -1, 1); if (a.onGround && c.throttle < a.carry * 0.7) c.ru = clamp(c.ru, -0.3, 0.6);
    if (!easy) { this.lever(dt, a, p); return; }
    // ---- the lever, Easy ----
    if (this.gliding) {      // engine off: lever down, keep the rotor turning; at the end use up what is stored in it
      const vy = a.vel.y, soft = h < 7 ? clamp(a.carry + ((-0.5 - h * 0.28) - vy) * 0.22, 0, 1) : clamp(0.12 + (a.rotor - 1) * 3.2 + (h < 32 ? 0.04 : 0), 0, 0.5); c.throttle += clamp(soft - c.throttle, -1.6 * dt, 1.6 * dt); this.alt = NaN; return;
    }
    const lift = p.lever !== null ? clamp((p.lever - 0.5) * 2.4, -1, 1) : p.lift;
    if (a.onGround) { this.alt = NaN; this.iv = 0; const to = lift > 0.05 ? a.carry + 0.05 + lift * 0.08 : 0; c.throttle += clamp(to - c.throttle, -0.9 * dt, 0.35 * dt); return; }
    const slow = 1 - sm(V, 8, 16); let vy = lift > 0 ? lift * 6.5 : lift * (7 - 3.4 * slow); vy = Math.max(vy, -(0.55 + Math.max(0, h) * 0.42)); if (Math.abs(lift) < 0.04) { if (Number.isNaN(this.alt)) { if (Math.abs(a.vel.y) < 0.6) this.alt = a.pos.y; vy = 0; } else vy = clamp((this.alt - a.pos.y) * 0.8, -3, 3); } else this.alt = NaN;
    if (h < 25 && V > 12 && !lift && h < 12 + V * 0.1) { vy = Math.max(vy, 2); this.alt = NaN; }      /* the ground comes up: climb with it */
    const ev = vy - a.vel.y; this.iv = clamp(this.iv + ev * dt * 0.05, -0.12, 0.12); const top = a.torque > 0.99 && a.rotor < 0.97 ? c.throttle - 0.02 : 1; c.throttle = clamp(c.throttle + clamp(Math.min(top, a.carry + ev * 0.075 + this.iv) - c.throttle, -0.9 * dt, 0.9 * dt), 0, 1);
  }
  private lever(dt: number, a: Heli, p: HeliInput) { const c = a.ctl; c.throttle = p.lever !== null ? p.lever : clamp(c.throttle + p.lift * dt * 0.34, 0, 1); }
}
