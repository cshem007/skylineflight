import { Quaternion, Vector3 } from 'three';

// Six-degree-of-freedom flight model of a 180 hp four-seat high-wing trainer.
// Stability derivatives are the published textbook values for this class of aircraft; lift limit, drag and propeller curves
// are fitted here so that speeds, climb and distances match the handbook figures (see tools/plane-check.ts).
// Body axes as in the textbooks: x forward, y right, z down. World is three.js: y up, north = -z.

export const KT = 0.514444, FT = 0.3048, G = 9.80665, D2R = Math.PI / 180;
export const S = 16.17, B = 11, C = 1.494, MASS = 1157, IX = 1285, IY = 1825, IZ = 2667, PROP_D = 1.93, PROP_I = 1.7;
const K = 0.0568, CD0 = 0.034, QMAX = 474;     // induced drag factor, parasite drag, engine torque at sea level (Nm)
export const FLAPS = [0, 10, 20, 30];
export const LIMITS = { vso: 40, vs: 48, vfe: 85, vfe10: 110, va: 105, vno: 129, vne: 163, vx: 62, vy: 74, vg: 68, vr: 55 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerpT = (t: number[], d: number) => { const i = clamp(Math.floor(d / 10), 0, 2), f = d / 10 - i; return t[i] + (t[i + 1] - t[i]) * f; };
const F_CL = [0, 0.24, 0.42, 0.52], F_CD = [0, 0.010, 0.030, 0.058], F_CM = [0, 0.018, 0.03, 0.036], F_A = [0, 0.9, 1.8, 2.6];

export interface Env { ground(x: number, z: number): number; paved(x: number, z: number): boolean; wind: Vector3; turb: number }
/** Contact points, body axes from the centre of gravity. Wheels first (nose, left, right). */
const WHEELS = [{ x: 1.15, y: 0, z: 1.2, k: 52000, c: 3600 }, { x: -0.48, y: -1.27, z: 1.24, k: 62000, c: 5200 }, { x: -0.48, y: 1.27, z: 1.24, k: 62000, c: 5200 }];
const HARD = [[2.05, 0, 0.75, 'propeller'], [-5.2, 0, 0.1, 'tail'], [0, -5.5, -0.9, 'left wing'], [0, 5.5, -0.9, 'right wing'], [0, 0, -1, 'cabin'], [0, 0, 0.6, 'belly']] as const;

export class Airplane {
  pos = new Vector3(); vel = new Vector3(); quat = new Quaternion();
  p = 0; q = 0; r = 0;                                     // body rates, rad/s
  /** Pilot inputs. el: + = pull. ai: + = right. ru: + = right pedal. */
  ctl = { el: 0, ai: 0, ru: 0, throttle: 0, mixture: 1, flaps: 0, trim: 0, brake: 0, park: true, master: true, mags: true, starter: false, pump: false };
  flap = 0; rpm = 0; fuel = 160; running = false;           // flap degrees (moving), fuel litres
  alpha = 0; beta = 0; tas = 0; ias = 0; nz = 1; ny = 0; sepL = 0; sepR = 0; onGround = false; load = [0, 0, 0];
  crashed: string | null = null; touchdown: { fpm: number; ias: number; pos: Vector3; bank: number } | null = null;
  oilT = 40; oilP = 0; protected aPrev = 0; protected adot = 0; protected gust = new Vector3(); protected air = 0; protected spin = [0, 0, 0]; squeal = 0;
  protected f = new Vector3(); protected t1 = new Vector3(); protected t2 = new Vector3(); protected inv = new Quaternion(); protected dq = new Quaternion();

  reset(x: number, y: number, z: number, hdg: number, speed = 0, pitch = 0) {
    this.pos.set(x, y, z); this.quat.setFromAxisAngle(this.t1.set(0, 1, 0), -hdg).multiply(this.dq.setFromAxisAngle(this.t2.set(1, 0, 0), pitch));
    this.vel.set(Math.sin(hdg) * speed, 0, -Math.cos(hdg) * speed); this.p = this.q = this.r = 0; this.crashed = null; this.touchdown = null; this.sepL = this.sepR = 0; this.gust.set(0, 0, 0); this.air = speed ? 5 : 0; this.aPrev = pitch; this.adot = 0; this.nz = 1; this.ny = 0; this.flap = this.ctl.flaps;
  }
  /** Air density ratio at height y (standard atmosphere). */
  static sigma(y: number) { return Math.pow(1 - 2.25577e-5 * Math.max(0, y), 4.2559); }
  get euler() { const f = this.t1.set(0, 0, -1).applyQuaternion(this.quat), r = this.t2.set(1, 0, 0).applyQuaternion(this.quat); const up = this.f.set(0, 1, 0).applyQuaternion(this.quat).y; return { pitch: Math.asin(clamp(f.y, -1, 1)), roll: Math.atan2(-r.y, up), hdg: (Math.atan2(f.x, -f.z) + Math.PI * 2) % (Math.PI * 2) }; }
  /** Angle of attack where the stall horn starts. */
  get hornAt() { return 0.235 - this.flap / 30 * 0.045; }
  get stalled() { return Math.max(this.sepL, this.sepR); }

  private sep(a: number) { const a0 = (18.2 - lerpT(F_A, this.flap)) * D2R; return 1 / (1 + Math.exp(-(Math.abs(a) - (a > 0 ? a0 : 15 * D2R)) / (0.9 * D2R))); }

  protected integrate(h: number, Mx: number, My: number, Mz: number, X: number, Y: number, Z: number, m: number, ix: number, iy: number, iz: number) {
    this.p += (Mx - (iz - iy) * this.q * this.r) / ix * h; this.q += (My - (ix - iz) * this.p * this.r) / iy * h; this.r += (Mz - (iy - ix) * this.p * this.q) / iz * h;
    const fw = this.f.set(Y, -Z, -X).applyQuaternion(this.quat); this.vel.addScaledVector(fw, h / m); this.vel.y -= G * h; this.pos.addScaledVector(this.vel, h);
    const om = this.dq.set(this.q * h / 2, -this.r * h / 2, -this.p * h / 2, 1); this.quat.multiply(om).normalize();
  }
  update(dt: number, env: Env) { const n = Math.max(1, Math.ceil(dt * 240)); for (let i = 0; i < n && !this.crashed; i++) this.step(dt / n, env); }

  protected step(h: number, env: Env) {
    const c = this.ctl, sg = Airplane.sigma(this.pos.y), rho = 1.225 * sg, gh = env.ground(this.pos.x, this.pos.z), agl = this.pos.y - gh;
    // ---- engine and propeller ----
    const n = this.rpm / 60, best = 0.55 + 0.45 * sg, rich = c.mixture / best, mixK = c.mixture < 0.12 ? 0 : clamp(1 - 2.2 * (rich - 1) ** 2 * (rich < 1 ? 1.6 : 0.4), 0, 1);
    if (c.starter && c.master && this.rpm < 500) this.rpm += 420 * h; if (this.running ? !(c.mags && mixK > 0 && this.fuel > 0 && this.rpm > 150) : c.mags && mixK > 0 && this.fuel > 0 && this.rpm > 180) this.running = !this.running;
    // QMAX is what reaches the propeller, so friction only shows when the throttle is closed
    const fric = this.rpm > 0 ? 28 + this.rpm * 0.006 : 0, idle = clamp((720 - this.rpm) / 200, 0, 1) * 90 + 34, torque = this.running ? c.throttle * (QMAX * mixK * (sg * 1.132 - 0.132) + fric) + (1 - c.throttle) * idle : 0;
    // ---- air relative motion ----
    const L = Math.max(30, agl), w0 = env.wind.length(), shear = clamp(0.45 + 0.13 * Math.log(1 + Math.max(0, agl)), 0.45, 1.15), sig = env.turb * (0.6 + w0 * 0.14), g = this.gust, kg = h / (clamp(L / 25, 1.2, 8));
    g.x += -g.x * kg + sig * Math.sqrt(2 * kg) * gauss(); g.y += -g.y * kg * 1.6 + sig * 0.6 * Math.sqrt(2 * kg) * gauss() * clamp(agl / 20, 0, 1); g.z += -g.z * kg + sig * Math.sqrt(2 * kg) * gauss();
    const va = this.t1.copy(env.wind).multiplyScalar(-shear).add(this.vel).sub(g).applyQuaternion(this.inv.copy(this.quat).conjugate()), u = -va.z, v = va.x, w = -va.y, V = Math.hypot(u, v, w), Vn = Math.max(V, 9);
    const al = V > 1 ? Math.atan2(w, u) : 0, be = V > 1 ? Math.asin(clamp(v / V, -1, 1)) : 0, Q = 0.5 * rho * V * V;
    this.adot += ((al - this.aPrev) / h - this.adot) * Math.min(1, h * 20); this.aPrev = al; this.adot = V > 12 ? clamp(this.adot, -2, 2) : 0;
    const J = n > 1 ? clamp(Math.max(0, u) / (n * PROP_D), 0, 2.2) : 2.2, CT = 0.106 - 0.004 * J - 0.1005 * J * J, CP = 0.0597 + 0.021 * J - 0.055 * J * J, nn = Math.max(n, 1);
    const T = n > 1 ? Math.max(CT * rho * n * n * PROP_D ** 4, -0.03 * Q * 2.93 * 4) : -0.05 * Q, Qp = CP * rho * nn * nn * PROP_D ** 5 / (2 * Math.PI);
    this.rpm = clamp(this.rpm + (torque - fric - (n > 1 ? Qp : Qp * n)) / PROP_I * h * 60 / (2 * Math.PI), 0, 3200);
    if (this.running) this.fuel = Math.max(0, this.fuel - (6 + 34 * c.throttle * this.rpm / 2700) / 3600 * h);
    // ---- surfaces ----
    this.flap += clamp(c.flaps - this.flap, -h * 5, h * 5) * (c.master ? 1 : 0); const fl = this.flap;
    const ce = clamp(c.el + c.trim * 0.45, -1.2, 1.2), de = -ce * (ce > 0 ? 24 : 18) * D2R, da = c.ai * 17 * D2R, dr = -c.ru * 16 * D2R;
    const slip = Q + 0.55 * Math.max(0, T) / 2.93, eta = Q > 5 ? slip / Q : 1;   // propeller wash over the tail
    // ---- wing, left and right halves, so one side can stall first ----
    const ph = this.p * B / (2 * Vn), qh = this.q * C / (2 * Vn), rh = this.r * B / (2 * Vn), dA = clamp(ph * 0.7, -0.16, 0.16), aL = al - dA, aR = al + dA, tau = Math.min(1, h / 0.12);
    this.sepL += (this.sep(aL + rh * 0.05) - this.sepL) * tau; this.sepR += (this.sep(aR - rh * 0.05) - this.sepR) * tau;
    const cl0 = 0.307 + lerpT(F_CL, fl), lin = (a: number) => cl0 + 4.6 * a, post = (a: number) => 0.95 * Math.sin(2 * a), half = (a: number, s: number) => (lin(a) - post(a)) * s;   // half() = lift lost to the stall
    const lostL = half(aL, this.sepL), lostR = half(aR, this.sepR), sp = (this.sepL + this.sepR) / 2, hb = (agl + 0.9) / B, ge = (16 * hb) ** 2 / (1 + (16 * hb) ** 2);   // ground effect on induced drag
    const CLw = lin(al) - (lostL + lostR) / 2, CL = CLw + 3.9 * qh + 1.7 * this.adot * C / (2 * Vn) + 0.43 * de * eta, sa = Math.sin(al);
    const CD = CD0 + lerpT(F_CD, fl) + K * ge * CLw * CLw + sp * 1.5 * sa * sa + 0.25 * be * be, CY = -0.31 * be - 0.037 * ph + 0.21 * rh + 0.187 * dr * eta;
    const cut = V < 6 ? V / 6 : 1, ca = Math.cos(al);
    const Cl = -0.089 * be * (1 - sp * 0.5) - 0.47 * ph * (1 + 2.5 * sp * Math.abs(ph)) + (0.096 + CLw * 0.05) * rh + 0.178 * da * (1 - 0.55 * sp) + 0.0147 * dr * eta + (lostR - lostL) * 0.11;
    const Cm = 0.022 + lerpT(F_CM, fl) - 0.89 * clamp(al, -0.5, 0.6) - 12.4 * qh * Math.sqrt(eta) - 5.2 * this.adot * C / (2 * Vn) - 1.28 * de * eta - 0.16 * sp * Math.sign(al);
    const Cn = 0.065 * be * (eta * 0.5 + 0.5) - 0.03 * ph - 0.099 * rh * Math.sqrt(eta) - 0.053 * da * clamp(0.1 + CLw * 0.5, 0, 1.1) - 0.0657 * dr * eta + (lostR - lostL) * 0.035 * -1;
    const lift = Q * S * CL, drag = Q * S * CD;
    let X = -drag * ca + lift * sa + T, Y = Q * S * CY - drag * Math.sin(be), Z = -drag * sa - lift * ca;
    // left-turning tendencies: engine torque, corkscrew slipstream, uneven blade pull at high angle of attack
    let Mx = Q * S * B * Cl * cut - Qp * (this.running ? 0.75 : 0), My = Q * S * C * Cm * cut, Mz = Q * S * B * Cn * cut - Math.max(0, T) * (0.055 * clamp(1 - V / 75, 0, 1) + 0.24 * clamp(sa, -0.1, 0.4) * clamp(V / 15, 0, 1));
    const gy = 0.8 * n * 2 * Math.PI; My -= gy * this.r; Mz += gy * this.q;           // propeller gyroscope
    const nzA = -Z / (MASS * G), nyA = Y / (MASS * G);
    // ---- wheels ----
    const up = this.t2.set(0, 1, 0).applyQuaternion(this.inv); const ux = -up.z, uy = up.x, uz = -up.y;      // world up in body axes
    let touch = false, gZ = 0, gY = 0; this.squeal *= 0.99;
    const vb = this.f.copy(this.vel).applyQuaternion(this.inv), gu = -vb.z, gv = vb.x, gw = -vb.y;
    const paved = env.paved(this.pos.x, this.pos.z);
    if (agl < 12) WHEELS.forEach((o, i) => {
      const hgt = this.pos.y + (o.x * ux + o.y * uy + o.z * uz), wx = this.pos.x, d = gh - hgt; void wx; if (d <= 0) { this.load[i] = 0; this.spin[i] *= 0.999; return; }
      const cx = gu + this.q * o.z - this.r * o.y, cy = gv + this.r * o.x - this.p * o.z, cz = gw + this.p * o.y - this.q * o.x, vn = cx * ux + cy * uy + cz * uz;
      if (i && this.air > 1.5 && !touch) { this.touchdown = { fpm: -this.vel.y / FT * 60, ias: this.ias, pos: this.pos.clone(), bank: Math.abs(this.euler.roll) }; }
      const N = clamp(o.k * d - o.c * vn, 0, 60000); this.load[i] = N; touch = true;
      if (N > 52000 || (vn < -5.2)) { this.crashed = i ? 'The landing gear collapsed: you hit the runway too hard.' : 'The nose gear collapsed: land on the main wheels first.'; }
      if (V > 15 && this.spin[i] < cx * 0.6) this.squeal = 1; this.spin[i] += (cx - this.spin[i]) * Math.min(1, h * 12);
      // tyre: rolls forward, resists sideways. Nose wheel turns with the pedals.
      const st = i ? 0 : c.ru * (V < 12 ? 24 : 24 * 12 / V) * D2R, cs = Math.cos(st), sn = Math.sin(st), fwd = cx * cs + cy * sn, sid = -cx * sn + cy * cs, mu = paved ? 0.75 : 0.45;
      const roll = (paved ? 0.018 : 0.07) + (i ? Math.max(c.brake, c.park ? 1 : 0) * (paved ? 0.45 : 0.28) : 0);
      let ff = -clamp(fwd / 0.12, -1, 1) * roll * N, fs = -clamp(sid / (0.25 + Math.abs(fwd) * 0.09), -1, 1) * mu * N; const tot = Math.hypot(ff, fs); if (tot > mu * N) { ff *= mu * N / tot; fs *= mu * N / tot; }
      const fx = ux * N + ff * cs - fs * sn, fy = uy * N + ff * sn + fs * cs, fz = uz * N; X += fx; Y += fy; Z += fz; gZ += fz; gY += fy;
      Mx += o.y * fz - o.z * fy; My += o.z * fx - o.x * fz; Mz += o.x * fy - o.y * fx;
    }); else this.load = [0, 0, 0];
    this.air = touch ? 0 : this.air + h; this.onGround = touch;
    for (const [x, y, z, name] of HARD) { const px = this.t2.set(y, -z, -x).applyQuaternion(this.quat).add(this.pos); const deep = env.ground(px.x, px.z) - px.y; if (deep > 0) { if (name === 'tail' && deep < 0.4) { const kx = gu + this.q * z - this.r * y, ky = gv + this.r * x - this.p * z, kz = gw + this.p * y - this.q * x, vn = kx * ux + ky * uy + kz * uz; if (vn > -3) { const N = clamp(70000 * deep - 5000 * vn, 0, 30000); X += ux * N; Z += uz * N; My += z * ux * N - x * uz * N; this.squeal = 1; continue; } }   // a light touch only scrapes
       this.crashed = this.crashed ?? (name === 'propeller' ? 'The propeller hit the ground.' : name === 'cabin' || name === 'belly' ? 'You flew into the ground or a building.' : `The ${name} hit something.`); } }
    // ---- integrate ----
    this.integrate(h, Mx, My, Mz, X, Y, Z, MASS, IX, IY, IZ);
    // ---- what the pilot feels and reads ----
    this.alpha = al; this.beta = be; this.tas = V; this.ias = Math.sqrt(Math.max(0, 2 * (0.5 * rho * Math.max(0, u) ** 2) / 1.225)); const ks = Math.min(1, h * 6);
    this.nz += (nzA - gZ / (MASS * G) - this.nz) * ks; this.ny += (nyA + gY / (MASS * G) - this.ny) * ks;
    this.oilT += ((this.running ? 88 : 20) - this.oilT) * h / 140; this.oilP += ((this.running ? 35 + 40 * clamp(this.rpm / 2200, 0, 1) : 0) - this.oilP) * Math.min(1, h);
    if (this.nz > 5.7 || this.nz < -2.3) this.crashed = `The wing broke at ${this.nz.toFixed(1)} g. This aircraft is certified for 3.8 g.`; else if (this.ias > LIMITS.vne * 1.12 * KT) this.crashed = 'The aircraft broke up: far beyond the never-exceed speed.';
  }
}
let spare = 0, has = false;
export function gauss() { if (has) { has = false; return spare; } const a = Math.sqrt(-2 * Math.log(1 - Math.random())), b = 6.283185 * Math.random(); spare = a * Math.sin(b); has = true; return a * Math.cos(b); }
