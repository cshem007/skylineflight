// Goes into every room of the school the way a player does, and flies there. Needs playwright and a running dev server.
//   node tools/academy/test/rooms.mjs [walk|fly|enter|shut ...] [url]        default: all four, side by side
// walk   on foot from the home room, W held down, doors in their starting state, along the floor arrows, through the stairs
// fly    every room's ring course, by an autopilot on the sticks (Normal mode, the ring size of a new player)
// enter  the drone flies from the hall through each room's door
// shut   doors that were not scanned: they stay shut, carry a sign, and pressing E says why; the elevator goes both ways
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), url = args.find(a => a.startsWith('http')) ?? 'http://localhost:5199/academy.html', want = args.filter(a => !a.startsWith('http'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++; };
async function open() {
  const p = await (await browser.newContext({ viewport: { width: 160, height: 90 } })).newPage(); p.on('pageerror', e => check('page error', false, e.message));
  await p.goto(url); await p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 90000 }); await p.focus('#enter'); await p.keyboard.press('Enter'); await p.waitForFunction(() => __academy.state === 'walk'); return p;
}
const ROOMS = ['room1', 'room2', 'room3', 'room4', 'art', 'glass'];
async function course(rooms) {
    const p = await open(); await p.evaluate(pilot);
    for (const id of rooms) {
      const r = await p.evaluate(async id => {
        const a = __academy, V = a.THREE.Vector3, s = a.manifest.spaces.find(q => q.id === id); a.placeYou(new V(s.spawn.x, s.floor === 3 ? 3.57 : 0, s.spawn.z), 0); await sleep(100); const label = a.flyHere();
        await a.enterFly(id); a.fm.arm(); await until(() => a.fm.phase === 'flying', 8);
        for (const g of a.mission.rings) { await goTo(g.pos.clone().addScaledVector(g.n, -0.42), 0.09); await goTo(g.pos.clone().addScaledVector(g.n, 0.35), 0.16); if (a.fm.phase === 'crashed' || a.mission.done) break; }
        await sleep(100); const out = { ok: !!a.mission.result?.success, rings: a.mission.next + '/' + a.mission.rings.length, time: a.mission.result?.score, phase: a.fm.phase, at: a.fm.pos.toArray().map(v => +v.toFixed(2)), label, saved: a.profile().courses[id] }; await a.exitFly(); return out;
      }, id);
      check(`fly the course in ${id}`, r.ok && r.saved?.completed === 1, JSON.stringify(r));
    }
  }
const tests = {
  async walk() {
    const p = await open(); await p.keyboard.down('KeyW'); await p.keyboard.down('ShiftLeft');
    for (const id of [...ROOMS, 'room6']) {
      const r = await p.evaluate(id => new Promise(done => {
        const a = __academy, m = a.manifest, sp = m.spaces.find(s => s.id === id), f = a.walker.feet, floor = f.y > 2 ? 3 : 2, path = a.guide.route(f.clone(), floor, sp), t0 = performance.now(); let i = 0, still = 0; const old = f.clone(), start = [f.x, f.y, f.z].map(v => +v.toFixed(1));
        if (!path.length) return done({ ok: false, why: 'no route', start });
        const tick = setInterval(() => {
          while (i < path.length - 1 && Math.hypot(path[i].x - f.x, path[i].z - f.z) < 0.4) i++;
          a.walker.yaw = Math.atan2(f.x - path[i].x, f.z - path[i].z); a.walker.pitch = 0;
          if (f.distanceTo(old) > 0.15) { old.copy(f); still = performance.now(); } else if (!still) still = performance.now();
          const inside = a.space() === id && i >= path.length - 1, stuck = performance.now() - still > 4000 || performance.now() - t0 > 60000;
          if (inside || stuck) { clearInterval(tick); done({ ok: inside, s: +((performance.now() - t0) / 1000).toFixed(1), start, at: [f.x, f.y, f.z].map(v => +v.toFixed(2)), next: path[i].toArray().map(v => +v.toFixed(2)) }); }
        }, 8);
      }), id);
      check(`walk to ${id}`, r.ok, JSON.stringify(r)); if (!r.ok) await p.evaluate(id => { const a = __academy, s = a.manifest.spaces.find(q => q.id === id); a.placeYou(new a.THREE.Vector3(s.spawn.x, s.floor === 3 ? 3.57 : 0, s.spawn.z), 0); }, id);
    }
  },
  fly: () => Promise.all([['room6', 'room1', 'room2'], ['room3', 'room4'], ['art', 'glass']].map(course)),
  async enter() {
    const p = await open(); await p.evaluate(pilot);
    for (const id of ROOMS) {
      const r = await p.evaluate(async id => {
        const a = __academy, V = a.THREE.Vector3; /* rooms 1 and 2 are neighbours: the drone that flew into 1 already opened 2 */ await a.teleport(id); await sleep(150); const doorShut = a.doors.list.find(d => d.def.room === id).t === 0, s = a.manifest.spaces.find(q => q.id === id), path = a.guide.route(a.walker.feet.clone(), 2, s);
        await a.enterFly(null); a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); for (const q of path) await goTo(new V(q.x, 1.3, q.z), 0.2);
        const inside = a.manifest.spaces.filter(q => q.floor === 2 && q.kind === 'room').find(q => inPoly(q.outline, a.fm.pos.x, a.fm.pos.z))?.id, out = { ok: inside === id && a.fm.phase !== 'crashed', doorShut, inside, phase: a.fm.phase, at: a.fm.pos.toArray().map(v => +v.toFixed(2)) }; await a.exitFly(); return out;
      }, id);
      check(`fly the drone into ${id}`, r.ok && (r.doorShut || id === 'room2'), JSON.stringify(r));
    }
  },
  async shut() {
    const p = await open();
    const list = await p.evaluate(() => __academy.manifest.shut);
    for (const s of list) {
      await p.evaluate(s => { const a = __academy; a.placeYou(new a.THREE.Vector3(s.x + Math.sin(s.yaw) * 0.8, s.y, s.z + Math.cos(s.yaw) * 0.8), s.yaw); }, s); await p.keyboard.down('KeyW'); await p.waitForTimeout(900); await p.keyboard.up('KeyW');
      const r = await p.evaluate(s => ({ label: __academy.nearby(), dist: Math.hypot(__academy.walker.feet.x - s.x, __academy.walker.feet.z - s.z) }), s); check(`closed door: ${s.name}`, /not scanned/.test(r.label ?? '') && r.dist > 0.2 && r.dist < 0.85, JSON.stringify(r));
    }
    for (const [from, to] of [[3, 2], [2, 3]]) {
      await p.evaluate(f => { const a = __academy, l = a.manifest.lifts.find(q => q.floor === f); a.placeYou(new a.THREE.Vector3(l.x, f === 3 ? 3.57 : 0, l.z), l.yaw); }, from); await p.waitForTimeout(200); const label = await p.evaluate(() => __academy.nearby()); await p.keyboard.press('KeyE'); await p.waitForTimeout(2600);
      const y = await p.evaluate(() => __academy.walker.feet.y); check(`elevator ${from} to ${to}`, Math.abs(y - (to === 3 ? 3.57 : 0)) < 0.1, `${label}, feet at ${y.toFixed(2)}`);
    }
    check('screens by the doors and elevators', await p.evaluate(() => __academy.kiosks) === 8, String(await p.evaluate(() => __academy.kiosks)));
  }
};
/** A simple autopilot on the sticks, installed in the page. */
function pilot() {
  const a = __academy, V = a.THREE.Vector3; let goal = null; Object.assign(window, { sleep: ms => new Promise(r => setTimeout(r, ms)), until: async (f, s) => { const t = performance.now(); while (!f() && performance.now() - t < s * 1000) await sleep(8); } });
  a.input.override = () => {
    const s = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, f = a.fm;
    if (goal && f.phase === 'flying') { const d = goal.clone().sub(f.pos), v = f.vel, c = Math.cos(f.yaw), n = Math.sin(f.yaw), k = (x) => Math.max(-0.5, Math.min(0.5, x)), wx = d.x * 1.6 - v.x * 0.5, wz = d.z * 1.6 - v.z * 0.5; s.pitch = k((wx * -n + wz * -c) / 3); s.roll = k((wx * c - wz * n) / 3); s.throttle = Math.max(-1, Math.min(1, d.y * 2.5)); }
    return { source: 'keyboard', sticks: s, buttons: { arm: false, rth: false, mode: false, view: false, recenter: false, tiltUp: false, tiltDown: false, menu: false } };
  };
  window.goTo = async (p, r) => { goal = p; await until(() => a.fm.pos.distanceTo(p) < r || a.fm.phase === 'crashed' || a.mission?.done, 9); };
  window.inPoly = (o, x, z) => { let i = false; for (let k = 0, j = o.length - 1; k < o.length; j = k++) { const [ax, az] = o[k], [bx, bz] = o[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) i = !i; } return i; }; void V;
}
await Promise.all((want.length ? want : Object.keys(tests)).map(k => tests[k]().catch(e => check(k, false, e.message.split('\n')[0]))));
await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
