import { FIELD } from './field';
import { Jet, JET_FLAPS, JET_REST, JV } from './jet';
import { KT } from './physics';

// Fly-by-wire. The stick moves the flight path, the computer moves the tail. Let go and the jet keeps going where you left it.
// Easy adds: it will not stall or overspeed, holds the speed on the approach, follows the runway and softens the touchdown.
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export interface JetInput { el: number; ai: number; ru: number; brake: number; help: 'easy' | 'real' | 'pedals'; /** seconds since the power lever was touched */ idle: number; landed: boolean }

export class JetFly {
  /** A contest: you land it yourself. */ solo = false;
  path = 0; hdg = 0; land = false; /** The runway is within reach of the landing help: only the power lever is in the way. */ ready = false; private armed = false; private i = 0; private al = 0; private air = false; private kt0 = 0; private acc = 0; private base = NaN; private lat = 0;
  reset(a: Jet) { const v = a.vel.length(), fly = v > 20;      /* not a.ias: that one is only right after the first step */ this.path = !fly ? 0 : a.vel.y / Math.max(1, a.vel.length()); this.i = 0; this.al = 0.05; this.hdg = a.euler.hdg; this.air = fly; this.land = this.ready = false; this.armed = fly; this.base = NaN; this.lat = 0; this.kt0 = v / KT; this.acc = 0; }
  update(dt: number, a: Jet, p: JetInput, half: number, ground: number) {
    const c = a.ctl, e = a.euler, kt = a.ias / KT, h = a.pos.y - JET_REST - ground, easy = p.help === 'easy', V = Math.max(20, a.vel.length()), fi = JET_FLAPS.findIndex(f => a.flap <= f + 0.5), q = clamp((130 / Math.max(kt, 60)) ** 2, 0.18, 1.6);
    this.acc += ((kt - this.kt0) / Math.max(dt, 1e-3) - this.acc) * Math.min(1, dt * 1.5); this.kt0 = kt; c.brake = p.brake;
    const amax = 0.195 - a.flap * 0.0004, steer = (t0: number) => { const t = p.help === 'pedals' ? t0 : Math.min(t0, e.pitch + ((easy ? amax : a.hornAt + 0.012) - a.alpha) * 1.5), d = t - e.pitch; /* Easy: never closer to the stall than about two degrees. Realistic: the horn, then the limiter that jets like this have. With pedals: nothing stops you */ this.i = clamp(this.i + d * dt * 1.5 * q, -0.8, 0.8); c.el = clamp((d * 6 - a.q * 4.2) * q + this.i, -1, 1); }, asym = clamp((a.push[1] - a.push[0]) / 62000, -1, 1) * 0.95 * q, dir = Math.cos(e.hdg) > 0 ? 1 : -1, foot = p.help === 'pedals' ? 0 : p.help === 'real' ? 0.75 : 1;
    if (a.onGround) {
      if (c.park && c.throttle > 0.3 && easy && !p.landed) c.park = false; if (!p.landed) this.land = false; this.air = false; a.wantRev = p.landed && c.throttle < 0.05 && kt > 50 && (easy || p.brake > 0.2);
      if (easy && p.landed && c.throttle < 0.05) c.brake = Math.max(c.brake, 0.6); if (Math.abs(p.ru) + Math.abs(p.ai) > 0.05 || a.vel.length() < 1) this.hdg = e.hdg;
      const base = dir > 0 ? 0 : Math.PI, near = Math.abs(a.pos.x) < 20 && Math.abs(wrap(this.hdg - base)) < 0.3 && !p.ru && !p.ai, line = near ? clamp(-a.pos.x * dir * 0.012, -0.1, 0.1) : 0;
      c.ru = clamp(p.ru + p.ai * 0.5 + (p.help === 'pedals' || p.ru || p.ai ? 0 : clamp(wrap((near ? base : this.hdg) + line - e.hdg) * 5 - a.r * 5, -1, 1)) + asym * foot, -1, 1); c.ai = clamp(-e.roll * 3 - a.p * 1.2, -1, 1);
      if (p.landed) { const up = a.gear[0] < 0.9 && kt > 75 ? 0.075 : 0; if (up) steer(up); else { this.i *= 1 - dt; c.el = clamp(-a.q * 3 + p.el * 0.6 + (e.pitch > 0.01 ? 0.12 : 0), -1, 1); } }
      else if (kt > JV.vr - 8 && (p.el > 0.05 || (easy && kt > JV.vr + 12))) steer(Math.max(p.el, 0.7) * 0.2); else { this.i = 0; c.el = 0; } this.path = 0.1; this.al = 0.09; this.hdg = p.landed ? this.hdg : e.hdg; return;
    }
    a.wantRev = false; if (!this.air) { this.air = true; this.path = 0.12; }
    this.al += (clamp(a.level, -0.02, 0.19) - this.al) * Math.min(1, dt * 1.3); const vg = JV.glide[fi], x = a.pos.x, d = (a.pos.z - dir * (half - 300)) * dir, trk = Math.atan2(a.vel.x * dir, -a.vel.z * dir), over = Math.abs(x) < 45 && Math.abs(a.pos.z) < half + 80;
    this.path = clamp(this.path + p.el * dt * (easy ? Math.min(0.06, 4.2 / V) : Math.min(0.09, 8 / V) * (h < 20 ? 0.5 : 1)), -0.3, 0.32); if (!easy) { const now = a.vel.y / V; this.path = clamp(this.path, now - 0.14, now + 0.14); }      /* never far from what the aircraft really does, or letting go of the stick would not end a stall; a path that bends slower at speed: half a g for the passengers, not three */
    let bank = p.ai * (h < 25 ? 0.2 : 0.62), help = 0, flare = NaN;
    if (easy) {
      const top = -0.09 + 0.4 * clamp((kt - JV.slow[fi] - 6) / 34, 0, 1); if (kt > JV.vmo - 25) { c.throttle = Math.min(c.throttle, clamp((JV.vmo - kt) / 25, 0, 1)); if (kt > JV.vmo) this.path += dt * 0.03; }
      const dead = a.power === 0; if (dead && !p.el && h > 30) { this.path = clamp(this.path + clamp((kt - vg) * 0.002 + this.acc * 0.025, -0.03, 0.03) * dt, -0.24, 0.02); }
      this.armed ||= dead || d > 900; if (dead) { if (h < 45) c.brake = 0; else if (this.land && a.gearDown && h > (d + 100) / a.glideWith(0) + 12) c.brake = 1; }      /* after take-off the runway behind you is not a place to land; and no speed brakes in the flare */
      this.ready = !this.solo && this.armed && d > -900 && d < 12500 && h < Math.max(20, d * (dead ? 0.16 : 0.0524) + (this.land ? 420 : 280)) && Math.abs(x) < 120 + Math.max(0, d) * 0.22 && Math.abs(trk) < 0.95;
      this.land = (dead || c.throttle < 0.8 || (this.land && p.idle > 0.6)) && this.ready;
      if (this.land) {
        this.lat = Math.abs(x) < 60 ? clamp(this.lat - x * dir * dt * 0.0002, -0.12, 0.12) : 0; help = clamp((clamp(-x * dir * 0.0016, -0.35, 0.35) - trk) * 1.9 + this.lat, -0.42, 0.42);      /* the slow part takes out the pull of a dead engine and the side wind */ if (h < 6) help *= 0.35;
        if (!dead && !a.flapJam) { const n = d < 4800 ? 3 : d < 7200 ? 2 : d < 10500 ? 1 : 0; if (JET_FLAPS[n] > c.flaps && kt < JV.vfe[n] - 4) c.flaps = JET_FLAPS[n]; }
        const vt = d > 7000 ? Math.max(JV.ref[fi], 165) : JV.ref[fi] + 3;
        if (!dead && p.idle > 1) { const want = h < 7 && over ? 0 : clamp(0.42 + (vt - kt) * 0.028 - this.acc * 0.16, 0.04, 0.95); c.throttle += clamp(want - c.throttle, -0.35 * dt, 0.3 * dt); if (kt > vt + 22 && d < 9000) c.brake = Math.max(c.brake, 0.6); }
        if (h < Math.max(13, -a.vel.y * 4.4) && over && !dead) flare = -(0.6 + Math.max(0, h) * 0.17); else if (!p.el && !dead) { const want = Math.max(0, d) * 0.0524 + 1, g = -0.0524 + clamp((want - h) * 0.0011, -0.045, 0.05); this.path += clamp(g - this.path, -dt * 0.035, dt * 0.035); }
      }
      if (dead && h < Math.max(13, -a.vel.y * 4.8)) flare = -(0.6 + Math.max(0, h) * 0.16);      /* no engines: soften it wherever it comes down */
      this.path = Math.min(this.path, top); if (h < 60 && !this.land) this.path = Math.max(this.path, -0.05 - h * 0.002);
    }
    if (help || Math.abs(p.ai) > 0.04 || Math.abs(e.roll) > 0.1) this.hdg = e.hdg; bank += help && !p.ai ? help : p.ai ? 0 : clamp(wrap(this.hdg - e.hdg) * 1.6, -0.12, 0.12);
    if (!Number.isNaN(flare)) { if (Number.isNaN(this.base)) this.base = e.pitch; const err = clamp(flare - a.vel.y, -3, 5); this.base = clamp(this.base + err * dt * 0.022, -0.03, 0.13); this.path = a.vel.y / V; steer(clamp(this.base + err * 0.028 + p.el * 0.03, -0.03, 0.14)); } else { this.base = NaN; steer(clamp(this.path + clamp(0.55 - a.nz, 0, 1) * 0.12 + this.al * Math.cos(e.roll) + (Math.abs(e.roll) > 0.05 ? this.al * 0.12 : 0), -0.35, 0.38)); }
    c.ai = clamp(((bank - e.roll) * 2.6 - a.p * 1.6) * Math.min(1, q * 1.2), -1, 1); c.ru = clamp(p.ru * 0.7 + (p.help === 'pedals' ? 0 : a.beta * 3) - (a.r - 9.8 / V * Math.sin(e.roll)) * 1.2 + asym * foot, -1, 1);
  }
}
/** Distance to the touchdown point, height above the field and the glide angle, for the runway end in front of you. */
export function approach(a: Jet, half: number) { const dir = Math.cos(a.euler.hdg) > 0 ? 1 : -1, d = (a.pos.z - dir * (half - 300)) * dir, h = a.pos.y - JET_REST - FIELD; return { dir, d, h, x: a.pos.x * dir, dist: Math.hypot(a.pos.x, a.pos.z - dir * (half - 300)) }; }
