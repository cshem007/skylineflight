import * as THREE from 'three';
import { FIELD, RWY } from './field';
import { JET_FLAPS, JET_REST, JV, SEATS, type Jet } from './jet';
import { approach } from './jetfly';
import { FT, KT } from './physics';

// What can go wrong with 72 people on board, what the coach says about it, and how it is judged.
export type CaseId = 'birds' | 'glide' | 'gear' | 'belly' | 'flaps' | 'pressure';
export type JetStart = 'runway' | 'final' | 'air' | 'surprise' | CaseId;
export const JET_STARTS: { id: JetStart; name: string; text: string; em?: boolean }[] = [
  { id: 'runway', name: 'Take off', text: 'Full of people, lined up on runway 36. The coach talks you through it.' }, { id: 'final', name: 'Land it', text: 'Six miles out, wheels up, runway ahead.' }, { id: 'air', name: 'Fast over the city', text: 'Already flying at 280 knots. Top speed is 330.' },
  { id: 'surprise', name: 'Surprise me', text: 'Something will break. You find out in the air.', em: true }, { id: 'birds', name: 'Birds in the engine', text: 'Just after take-off one engine burns. Shut it down, go around, land.', em: true }, { id: 'glide', name: 'Both engines dead', text: 'You are a 32 tonne glider now. One try.', em: true },
  { id: 'gear', name: 'Nose wheel stuck', text: 'Land on two legs and keep the nose up.', em: true }, { id: 'belly', name: 'No wheels at all', text: 'Slide to a stop on the belly.', em: true }, { id: 'flaps', name: 'Flaps stuck', text: 'Same runway, much more speed.', em: true }, { id: 'pressure', name: 'Cabin air lost', text: 'At 20,000 ft the masks drop. Get down fast, then land.', em: true }];
const LESSON: Record<CaseId, string> = {
  birds: 'Kegworth, 1989: a crew shut down the good engine by mistake. That is why pilots check twice which handle they pull.', glide: 'New York, 2009: birds stopped both engines and the crew landed on the Hudson river. All 155 people lived.',
  gear: 'Los Angeles, 2005: a jet landed with its nose wheel turned sideways. Nobody was hurt.', belly: 'Warsaw, 2011: a Boeing 767 landed without wheels. All 231 people walked away.',
  flaps: 'Flaps let the wing carry the same weight at less speed. No flaps means about 25 knots more, and a much longer stop.', pressure: 'At 20,000 ft you can think clearly for a few minutes only. So: mask first, then down, then talk.' };
const clamp = THREE.MathUtils.clamp, R2D = 57.29578, em = (s: string) => `<em>${s}</em> `, wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
type Key = (pc: string, vr: string) => string;

export class Mission {
  id: JetStart = 'runway'; what: CaseId | null = null; side = 0; t = 0; since = -1; alerts: string[] = []; target: { x: number; z: number } | null = null; alarm: 'fire' | 'warn' | null = null; /** Degrees to turn, + = right. */ turn = 0; advice: 'gear' | 'flaps' | 'brake' | 'clean' | '' = ''; private tried = false; private noAir = 0; private base = false; private way = 0; private low = 1e9; private called = 1e9; private stepT = 0; private step = 0; private gearT = 0;
  constructor(private a: Jet, private say: (s: string) => void, private bang: () => void) {}
  get emergency() { return this.what !== null; }

  begin(id: JetStart, city: THREE.Vector3, hi: number) {
    const a = this.a, c = a.ctl, L = RWY.half; this.id = id; const pool: CaseId[] = ['birds', 'glide', 'gear', 'belly', 'flaps']; this.what = id === 'surprise' ? pool[Math.floor(Math.random() * pool.length)] : id === 'runway' || id === 'final' || id === 'air' ? null : id; this.side = Math.random() < 0.5 ? 0 : 1;
    this.t = this.stepT = this.step = this.noAir = this.gearT = 0; this.since = -1; this.alerts = []; this.target = null; this.alarm = null; this.tried = this.base = false; this.way = 0; this.turn = 0; this.advice = ''; this.low = this.called = 1e9; const w = this.what, fly = (x: number, y: number, z: number, kt: number, thr: number, fl = 0, hdg = 0) => { a.ctl.flaps = fl; a.reset(x, y, z, hdg, kt * KT, 0.03); a.flap = fl; c.throttle = thr; a.n1 = [0.22 + thr * 0.78, 0.22 + thr * 0.78]; };
    if (id === 'runway' || w === 'birds') { c.flaps = 10; a.reset(0, FIELD + JET_REST, L - 40, 0); a.flap = 10; c.park = true; a.n1 = [0.22, 0.22]; }
    else if (id === 'air') fly(city.x - 1700, Math.max(760, hi + 420), city.z + 3600, 280, 0.62, 0, 0.3); else if (w === 'glide') { fly(-3000, FIELD + 1480, 12200, 230, 0.6); }
    else if (w === 'pressure') fly(-7500, 6150, 13500, 270, 0.7); else { fly(-260, FIELD + 640, L - 300 + 11200, 190, 0.38); if (w === 'flaps') a.flapJam = true; if (w === 'gear') { a.hyd = false; a.jam[0] = true; } if (w === 'belly') { a.hyd = false; a.jam = [true, true, true]; } }
  }
  /** The one right thing to do now, on one key. Pulling a handle by hand can also be wrong. */
  act(): string {
    const a = this.a; if (this.what === 'birds' && this.since >= 0 && !a.cut[this.side]) return this.handle(this.side);
    if ((this.what === 'gear' || this.what === 'belly') && a.gearDown && !this.tried) { this.tried = true; if (this.what === 'gear') { a.dropGear(); return 'Emergency release: the wheels fall out by their own weight.'; } return 'Emergency release pulled. Nothing moves.'; }
    return 'Nothing to do with that right now.';
  }
  handle(i: number): string {
    const a = this.a, n = i ? 'right' : 'left'; a.cut[i] = !a.cut[i]; if (!a.cut[i]) return a.dead[i] ? `The ${n} engine stays dead.` : `The ${n} engine starts again.`; if (a.fire[i]) return `Fuel to the ${n} engine is shut. The fire is going out.`; return a.dead[i] ? `The ${n} engine is shut down.` : `Careful: that was the good ${n} engine! Push the handle back in.`;
  }
  tick(dt: number, ground: number) {
    const a = this.a, h = a.pos.y - JET_REST - ground, w = this.what, ft = h / FT, name = this.side ? 'RIGHT' : 'LEFT'; this.t += dt; this.stepT += dt; if (this.since >= 0) this.since += dt; const al: string[] = [];
    if (this.since < 0) {
      if (w === 'birds' && !a.onGround && h > 130) { this.since = 0; a.dead[this.side] = a.fire[this.side] = true; this.bang(); this.say(`Engine fire. ${name.toLowerCase()} engine.`); } else if (w === 'glide' && this.t > 7) { this.since = 0; a.dead = [true, true]; this.bang(); this.say('Engine failure. Both engines.'); }
      else if (w === 'pressure' && this.t > 5) { this.since = 0; this.bang(); this.say('Cabin altitude. Masks on.'); } else if (w === 'flaps' && a.ctl.flaps > 0) { this.since = 0; this.say('Flaps failure'); } else if ((w === 'gear' || w === 'belly') && a.gearDown && (this.gearT += dt) > 6) { this.since = 0; this.say('Gear not down'); }
    }
    for (const i of [0, 1]) if (a.fire[i]) { al.push(`ENGINE ${i + 1} FIRE`); if (a.cut[i]) { if ((this.noAir += dt) > 5) { a.fire[i] = false; this.noAir = 0; this.say('Fire is out'); } } else if (this.since > 50) { a.hurt += dt * 0.35; al.push('SMOKE IN THE CABIN'); } }
    if (a.power === 0) al.push('NO ENGINE POWER'); else for (const i of [0, 1]) if (!a.fire[i] && (a.dead[i] || a.cut[i])) al.push(`ENGINE ${i + 1} OFF`); if (this.since >= 0) { if (w === 'flaps') al.push('FLAPS STUCK'); if (w === 'belly' || (w === 'gear' && (!this.tried || a.gear[1] < 0.97))) al.push('WHEELS NOT DOWN'); else if (w === 'gear') al.push('NOSE WHEEL NOT LOCKED'); }
    if (w === 'pressure' && this.since >= 0 && a.pos.y > 3050) { al.push('CABIN AIR LOST'); this.noAir += dt; if (this.noAir > 170) { a.hurt += dt * 0.4; al.push('PASSENGERS FAINTING'); } } if (a.ias / KT > JV.vmo + 4) al.push('TOO FAST'); if (a.hornAt < a.alpha && !a.onGround && a.ias > 25) al.push('STALL');
    if (!a.onGround && ft < 900 && a.vel.y < -1 && !a.gearDown && w !== 'belly' && this.t > 15) { al.push('WHEELS ARE UP'); if (this.low > 6) { this.low = 0; this.say('Too low. Gear.'); } } this.low += dt;
    const deep = a.power > 0 && !a.onGround && a.vel.y < -7 && h / -a.vel.y < 13 && Math.hypot(a.pos.x, a.pos.z) > RWY.half + 300; if (deep) { al.unshift('PULL UP'); if (this.low > 3) { this.low = 0; this.say('Pull up'); } } this.alerts = al; this.alarm = a.fire.some((f, i) => f && !a.cut[i]) ? 'fire' : deep || al.includes('TOO FAST') || al.includes('CABIN AIR LOST') || (this.since >= 0 && this.since < 4) ? 'warn' : null;
    for (const n of [500, 100, 50, 40, 30, 20, 10]) if (this.called > n && ft <= n && a.vel.y < -0.4 && !a.touchdown && this.called < 1e8) { this.say(String(n)); break; } if (!a.onGround) this.called = ft;
  }
  /** Which way to fly now, in words, and a point for the map. */
  private route(): string {
    const a = this.a, z = a.pos.z, x = a.pos.x, s = this.way ||= x > 300 ? 1 : -1; if (z > 9000) this.base = true; if (this.base && z < 4600) { this.base = false; this.way = x > 0 ? 1 : -1; } this.target = this.base ? { x: 0, z: Math.max(2500, z - Math.max(1200, Math.abs(x) * 1.1)) } : { x: s * 4300, z: 11500 };
    const to = Math.atan2(this.target.x - x, -(this.target.z - z)), d0 = wrap(to - a.euler.hdg) * R2D, d = this.base && Math.abs(d0) > 110 ? Math.abs(d0) * s : d0, hd = Math.round(((to * R2D + 360) % 360) / 10) * 10 || 360; this.turn = d; return Math.abs(d) < 9 ? `Good heading. ${this.base ? 'The runway is ahead.' : 'Fly past the airfield, then turn back to it.'}` : `Turn <b>${d > 0 ? 'right' : 'left'}</b> to heading ${String(hd).padStart(3, '0')}.`;
  }
  coach(K: Key, easy: boolean, land: boolean, ready: boolean, touch: boolean): string {
    const a = this.a, c = a.ctl, kt = a.ias / KT, A = approach(a, RWY.half), w = this.what, h = a.pos.y - JET_REST - FIELD, ft = h / FT, on = this.since >= 0, next = () => { this.step++; this.stepT = 0; }; this.target = null; this.advice = ''; this.turn = 0;
    if (a.touchdown && a.onGround) return a.vel.length() < 3 ? '' : a.scrape ? em('SLIDING') + 'Keep it straight with the pedals.' : w === 'gear' && kt > 70 ? `Hold the nose up: ${K('↓', 'pull the yoke')}` : `Down! Power off, then brake. ${K('Space', 'Left trigger')}`;
    if (a.alpha > a.hornAt && !a.onGround) return em('STALL') + 'Push the nose down.'; if (this.alerts[0] === 'PULL UP') return em('PULL UP') + K('↓', 'pull the yoke to you');
    if (a.onGround) { if (c.park && !easy) return `Release the parking brake. ${K('B', 'X button')}`; return kt < JV.vr - 8 ? `Full power: ${touch ? 'push the slider up' : K('W', 'push the THRUST lever forward')}. It lifts off at ${JV.vr} knots, now ${kt.toFixed(0)}.` : `Rotate! ${K('↓', 'pull the yoke towards you')}`; }
    if (a.cut.some((q, i) => q && !a.dead[i])) return em('WRONG ENGINE') + 'Push the other handle back in: click it again.';
    for (const i of [0, 1]) if (a.fire[i] && !a.cut[i]) return em(`${i ? 'RIGHT' : 'LEFT'} ENGINE FIRE`) + `Pull the ${i ? 'right' : 'left'} fire handle. ${K('E', 'grab the lit red handle')}`;
    if (w === 'pressure' && on && a.pos.y > 3050) return em('MASKS ON') + `Down below 10,000 ft, now ${(a.pos.y / FT / 1000).toFixed(1)} thousand. Power off, nose down, ${K('Space', 'left trigger')} for speed brakes.`;
    if (a.power === 0) {
      const need = A.dist / Math.max(1, h + (a.vel.lengthSq() - 72 * 72) / 19.6), have = a.glideWith(0), i = JET_FLAPS.findIndex(f => a.flap <= f + 0.5); this.target = A.d > 0 ? { x: 0, z: RWY.half + Math.max(0, A.d * 0.5 - 300) } : { x: 0, z: 4000 }; this.turn = wrap(Math.atan2(this.target.x - a.pos.x, -(this.target.z - a.pos.z)) - a.euler.hdg) * R2D; const over = h < 170 && Math.abs(a.pos.x) < 150 && Math.abs(a.pos.z) < RWY.half + 200; if (over) { this.target = null; this.turn = 0; if (a.gearDown) return em('NO POWER') + (h < 30 ? 'Raise the nose slowly and let it settle.' : 'Over the runway. Wings level, straight ahead.'); }
      this.advice = need > have ? 'clean' : ft < 900 && !a.gearDown ? 'gear' : need < have * 0.84 && A.d > 0 ? !a.gearDown ? 'gear' : c.flaps < 20 ? 'flaps' : 'brake' : ''; const nav = Math.abs(A.x) > 250 + A.d * 0.12 ? ` The runway is to your <b>${A.x > 0 ? 'left' : 'right'}</b>.` : '';
      if (on && this.since < 9) return em('BOTH ENGINES DEAD') + `Trade height for speed: ${JV.glide[i]} knots. Aim at the runway.${nav}`; if (ft < 900 && !a.gearDown) return em('NO POWER') + `Wheels down now! ${K('G', 'gear lever')}`;
      return em('NO POWER') + (this.advice === 'clean' ? `Low. Do not add flaps, fly straight there at ${JV.glide[i]} knots, now ${kt.toFixed(0)}.` : this.advice ? `High. Lose height: ${a.gearDown ? c.flaps < 20 ? `flaps ${K('F', 'A button')}` : `speed brakes ${K('Space', 'left trigger')}` : `wheels down ${K('G', 'gear lever')}`}.` : `You can make it. Hold ${JV.glide[i]} knots, now ${kt.toFixed(0)}.`) + nav;
    }
    if ((w === 'gear' || w === 'belly') && on) { if (!this.tried) return em('WHEELS DID NOT COME OUT') + `Emergency release: ${K('E', 'X button')}`; if (this.since < 26) return w === 'belly' ? em('NO WHEELS') + 'You land on the belly. Slow, flat, wings level.' : em('NOSE WHEEL STUCK') + 'Touch down on the main wheels, then hold the nose up.'; }
    if (w === 'flaps' && on && this.since < 10) return em('FLAPS STUCK') + `Land without them: ${JV.ref[0]} knots over the start of the runway.`;
    if ((this.id === 'runway' || this.id === 'air') && !on) {
      if (this.id === 'air') return this.stepT < 9 ? `${K('W', 'lever forward')} for more: it does 330 knots. ${K('Space', 'Left trigger')} is the speed brake.` : c.throttle < 0.3 && A.dist > 3000 ? `To land: ${this.route()}` : '';
      if (this.step === 0) { if (!a.gearDown) next(); return ft > 60 ? `Flying! Wheels up. ${K('G', 'gear lever')}` : 'Lift off. Keep the nose there.'; } if (this.step === 1) { if (c.flaps === 0) next(); return kt < 175 ? `Climb and speed up to 180 knots, now ${kt.toFixed(0)}.` : `Flaps up. ${K('V', 'B button')}`; } if (this.step === 2 && this.stepT < 10) return `She is clean. Lower the nose and go: up to 330 knots. ${SEATS} people enjoy the view.`; if (c.throttle > 0.3) return '';
    }
    if (w === 'birds' && !on) return ft > 60 && !a.gearDown ? '' : ft > 60 ? `Wheels up. ${K('G', 'gear lever')}` : ''; const lined = easy ? ready : Math.abs(wrap(a.euler.hdg - (A.dir > 0 ? 0 : Math.PI))) < 0.9 && A.d > (h < 200 && this.t > 60 ? -RWY.half * 1.6 : 900) && A.d < 14000 && Math.abs(A.x) < 300 + A.d * 0.25 && A.h < A.d * 0.0524 + 700;
    if (!lined && !land) { const goal = w === 'birds' && ft < 1500 ? ' Climb to 1,800 ft.' : kt > 240 && A.dist < 9000 ? ' Slow to 200 knots.' : ''; return (on && w === 'birds' ? em('ONE ENGINE') : '') + this.route() + goal; } this.target = { x: 0, z: A.dir * RWY.half }; this.turn = wrap((A.dir > 0 ? 0 : Math.PI) + clamp(-A.x * 0.0012, -0.5, 0.5) - a.euler.hdg) * R2D;
    if (!a.gearDown && A.d < 9800) return kt > JV.gear ? `Slow below ${JV.gear} knots for the wheels, now ${kt.toFixed(0)}.` : `Wheels down. ${K('G', 'gear lever')}`; const ref = JV.ref[JET_FLAPS.findIndex(f => a.flap <= f + 0.5)];
    if (w === 'flaps' && !on && A.d < 8800) return `Flaps down. ${K('F', 'A button')}`; if (easy && land) return h < 15 ? 'Settling onto the runway.' : `Landing help is on: hands off and it follows the lights. Take over any time. ${kt.toFixed(0)} knots.`; if (easy) return `Power back, and it lines up with the runway by itself. ${K('S', 'lever back')}`;
    if (c.flaps < 35 && A.d < 5500 && !a.flapJam) return `Flaps down to 35. ${K('F', 'A button')} Below ${JV.vfe[Math.min(3, JET_FLAPS.indexOf(c.flaps) + 1)]} knots.`; const g = Math.atan2(A.h, Math.max(1, A.d)) * R2D; if (h < 14) return 'Power off. Raise the nose a little and wait.'; if (kt < ref - 4) return em('SLOW') + `${kt.toFixed(0)} knots. Add power.`; if (kt > ref + 14 && A.d < 5000) return `Fast: ${kt.toFixed(0)}, want ${ref}. Less power.`; if (A.d > 0 && Math.abs(A.x) > 30 + A.d * 0.03) return `The runway is to your ${A.x > 0 ? 'left' : 'right'}. Small turns.`; if (A.d > 0 && g < 2.6) return 'Too low: more red than white lights. Add power.'; if (A.d > 0 && g > 3.5) return 'Too high: more white than red lights. Less power.'; return `On the glide path. Hold ${ref} knots, now ${kt.toFixed(0)}.`;
  }
  /** Called when the jet has stopped or is lost. */
  result(easy: boolean): { html: string; score: number; safe: boolean } {
    const a = this.a, T = a.touchdown, why = this.what ? `<br><span class="les">${LESSON[this.what]}</span>` : ''; if (a.crashed) return { html: `The aircraft is lost. ${a.crashed}${why}`, score: 0, safe: false };
    const hurt = clamp(Math.round(a.hurt), 0, SEATS), fpm = T?.fpm ?? 0, off = Math.abs(a.pos.x), on = off < 19 && Math.abs(a.pos.z) < RWY.half + 60, burn = a.fire.some(Boolean); const s = Math.round(clamp(100 - Math.max(0, fpm - 200) * 0.05 - Math.min(20, Math.max(0, Math.abs(T?.pos.x ?? 0) - 1.5) * 1.6) - hurt * 1.5 - (on ? 0 : 25) - (burn ? 20 : 0), 0, 100)), water = a.pos.y < 8 && !on;
    return { score: s, safe: true, html: `<b>${s} / 100</b>  ${hurt ? `${SEATS - hurt} of ${SEATS} people unhurt. ${hurt} need a doctor.` : `All ${SEATS} people are safe. ${this.what ? 'They will never forget you.' : s > 85 ? 'Some of them clapped.' : ''}`}<br>Touchdown <b>${fpm.toFixed(0)} ft/min</b> at ${((T?.ias ?? 0) / KT).toFixed(0)} knots${on ? '' : water ? ', on the water' : ', next to the runway'}.${easy ? ' Flown with help.' : ''}${why}` };
  }
}
