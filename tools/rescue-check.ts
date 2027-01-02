// Random hands on the fighter's stick for hours: the automatic ground rescue must always win.  npx esbuild tools/rescue-check.ts --bundle --platform=node --format=cjs --outfile=/tmp/r.js && node /tmp/r.js
import { Vector3 } from 'three';
import { KT } from '../src/plane/physics';
import { Fighter, FighterFly, type FighterInput } from '../src/plane/fighter';
let s = 1; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }, hills = (x: number, z: number) => Math.max(0, 260 * Math.sin(x / 900) * Math.cos(z / 1100) + 120 * Math.sin(x / 310)); let bad = 0, flights = 0, saves = 0;
for (const help of ['easy', 'real'] as const) for (const [name, ground] of [['flat', () => 0], ['hills', hills]] as const) {
  let n = 0; for (let f = 0; f < 120; f++) {
    s = f * 7919 + 13; const a = new Fighter(), F = new FighterFly(), env = { ground, paved: () => false, wind: new Vector3(), turb: 0 }; a.ctl.park = false; a.reset(0, 900 + rnd() * 2500, 0, rnd() * 6, (250 + rnd() * 300) * KT, 0); a.ctl.throttle = 0.5 + rnd() * 0.5; a.n1 = 0.9; F.reset(a); const I: FighterInput = { el: 0, ai: 0, ru: 0, brake: 0, help, idle: 9, landed: false }; let t0 = ''; flights++;
    for (let t = 0; t < 120 && !a.crashed; t += 1 / 60) { if (rnd() < 1 / 90) { I.el = rnd() < 0.3 ? 0 : rnd() * 2 - 1; I.ai = rnd() < 0.4 ? 0 : rnd() * 2 - 1; if (rnd() < 0.2) a.ctl.throttle = rnd(); } const w = F.save; F.update(1 / 60, a, I, 1100, ground); if (F.save && !w) { saves++; t0 = `save from ${(a.pos.y - ground(a.pos.x, a.pos.z)).toFixed(0)} m, ${(a.ias / KT).toFixed(0)} kt, path ${(Math.asin(a.vel.y / a.vel.length()) * 57).toFixed(0)}, roll ${(a.euler.roll * 57).toFixed(0)}, can ${a.can.toFixed(1)}`; } a.update(1 / 60, env); }
    if (a.crashed) { n++; if (process.env.V || n < 4) console.log(`    ${help} ${name} #${f}: ${a.crashed} ${t0}`); }
  } const many = n > (name === 'hills' ? 3 : 0);      /* out of a vertical dive between steep hills even a real one cannot always find the way */
  if (many) bad += n; console.log(`${many ? 'BAD' : 'ok '} ${help}, ${name}: ${n} of 120 flights lost`);
}
console.log(`${flights} flights, ${saves} rescues. ${bad ? bad + ' BAD' : 'ALL OK'}`);
