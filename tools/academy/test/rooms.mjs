// Goes into every room of the school the way a player does, and flies there. Needs playwright and a running dev server.
//   node tools/academy/test/rooms.mjs [walk|fly|enter|shut|lasers|trivia|rescue|shot|delivery|sort|build|learn ...] [url]        default: all, a few at a time
// walk   on foot from the home room, W held down, doors in their starting state, along the floor arrows, through the stairs
// fly    every room's ring course, by an autopilot on the sticks (Normal mode, the ring size of a new player)
// enter  the drone flies from the hall through each room's door
// lasers, trivia, rescue, shot, delivery, sort, build   the room's own mission: win it, then lose it
// learn  the flying lesson, with a crash in the middle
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
        a.profile().pick[id] = 'rings'; await a.enterFly(id); a.fm.arm(); await until(() => a.fm.phase === 'flying', 8);
        for (const g of a.mission.rings) { await goTo(g.pos.clone().addScaledVector(g.n, -0.42), 0.09); await goTo(g.pos.clone().addScaledVector(g.n, 0.35), 0.16); if (a.fm.phase === 'crashed' || a.mission.done) break; }
        await sleep(100); const out = { ok: !!a.mission.result?.success, rings: a.mission.next + '/' + a.mission.rings.length, time: a.mission.result?.score, phase: a.fm.phase, at: a.fm.pos.toArray().map(v => +v.toFixed(2)), label, saved: a.profile().courses[id] }; await a.exitFly(); return out;
      }, id);
      check(`fly the course in ${id}`, r.ok && r.saved?.completed === 1, JSON.stringify(r));
    }
  }
/** Win and lose a mission: play(p) runs in the page and returns what to print; ok says if it is right. */
async function mission(room, name, win, lose) {
  const p = await open(); await p.evaluate(pilot);
  const go = f => p.evaluate(`(async () => { const a = __academy, V = a.THREE.Vector3; const s = a.manifest.spaces.find(q => q.id === '${room}'); if (a.state !== 'fly') { a.profile().pick['${room}'] = '${name}'; a.placeYou(new V(s.spawn.x, s.floor === 3 ? 3.57 : 0, s.spawn.z), 0); await sleep(100); window.label = a.flyHere(); await a.enterFly('${room}'); } a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); const extra = await (${f})(a, V); await until(() => a.mission.done, 6); return { label, extra, kind: a.mission.kind, phase: a.fm.phase, result: a.mission.result, saved: a.profile().courses['${room}:${name}'] }; })()`);
  const w = await go(win); check(`${name}: win`, w.result?.success === true && w.kind === name && w.saved?.completed === 1, JSON.stringify(w)); await p.screenshot({ path: `/tmp/${name}-win.png` });
  await p.keyboard.press('Enter'); await p.evaluate(() => { __academy.exitFly(); return sleep(700); });
  const next = await p.evaluate(() => __academy.flyHere()); check(`${name}: the room offers the next mission`, next && next !== w.label, `${w.label} > ${next}`);
  const l = await go(lose); check(`${name}: lose`, l.result?.success === false && l.saved?.completed === 1 && l.saved?.runs === 2, JSON.stringify(l));
  await p.evaluate(() => { __academy.exitFly(); return sleep(700); }); check(`${name}: lights back on, no mission left`, await p.evaluate(() => !__academy.dark.on && !__academy.mission && __academy.state === 'walk'));
}
// a real crash: thrown at the floor, so the game's own hit check has to notice it
const crash = `async a => { await sleep(600); await until(() => { a.fm.vel.y = -9; return a.fm.phase === 'crashed'; }, 4); return a.fm.phase; }`;
// carry every block to its place; the first one is let go on the way, to see it come back
const ARM_RUN = `async (a, V) => { const m = a.mission, log = [], over = (p, y) => new V(p.x, y, p.z); let first = true;
  for (let i = 0; i < 9 && !m.done; i++) { const t = m.wanted(); if (!t) { await sleep(100); continue; } const top = t.at.y + t.size.y + 0.2, n = m.count; await goTo(a.fm.pos.clone().setY(Math.max(a.fm.pos.y, top + 0.35)), 0.15); await goTo(over(t.at, top + 0.35), 0.05); await goTo(over(t.at, top), 0.03); await until(() => m.held, 3); if (m.held !== t) return { log, missed: t.name }; await goTo(over(t.at, top + 0.5), 0.1);
    if (first) { first = false; m.letGo(null); await until(() => t.state === 'rest', 5); log.push('dropped ' + t.name + ', back home: ' + (t.at.distanceTo(t.home) < 0.01)); continue; }
    const s = m.slot(t), y = s.at.y + t.size.y + 0.2; await goTo(over(s.at, y + 0.4), 0.06); if (window.shot) await window.shot(); await goTo(over(s.at, y + Math.min(0.03, s.high)), 0.03); await until(() => m.count > n && !t.to, 4); log.push(t.name + (t.state === 'done' ? ' ok' : ' ' + t.state)); await goTo(over(s.at, y + 0.45), 0.1); }
  return { log }; }`;
const tests = {
  lasers: () => mission('room2', 'lasers', `async (a, V) => {
    const m = a.mission; for (const g of m.gates) {
      const wait = g.pos.clone().addScaledVector(g.n, -0.55); let y = null;
      const free = (x, h) => { for (let t = 0.1; t < 1.5; t += 0.1) { const k = g.pos.clone().addScaledVector(g.across, x).setY(a.manifest.floors[0].y + h).addScaledVector(g.n, -0.55 + t * 0.8); if (m.gap(g, k, t) < 0.13) return false; } return true; };
      const spots = []; for (const h of [1.55, 1.3, 1.8, 1.05, 2.05]) for (const x of [0, 0.25, 0.45, -0.25, -0.45]) spots.push([x, h]);
      for (let i = 0; i < 40 && !a.mission.done; i++) { const s = spots.find(([x, h]) => free(x, h)); if (s) { const off = g.across.clone().multiplyScalar(s[0]).setY(s[1] - 1.55); await goTo(wait.clone().add(off), 0.08); if (free(...s)) { const n = m.next; await goTo(g.pos.clone().add(off).addScaledVector(g.n, 0.45), 0.15); if (m.next > n) break; } } else await sleep(60); }
    } return { shields: m.shields, next: m.next }; }`, `async (a, V) => { const m = a.mission, g = m.gates[0]; await goTo(g.pos.clone().addScaledVector(g.n, -0.5).setY(1.05), 0.1); await goTo(g.pos.clone().setY(1.05), 0.05); await until(() => m.done, 8); return { shields: m.shields }; }`),
  trivia: () => mission('room3', 'trivia', `async (a, V) => { const m = a.mission, side = [-1]; let k = -1; for (let q = 0; q < 5 && !m.done; q++) { const g = m.gates[m.correct], off = new V(0.55, 0, 0); await goTo(g.pos.clone().addScaledVector(off, k), 0.1); const n = m.asked; await goTo(g.pos.clone().addScaledVector(off, -k), 0.12); if (m.asked === n) return 'missed'; k = -k; await until(() => !m.last || m.done, 6); } return m.right; }`,
    `async (a, V) => { const m = a.mission; let k = -1; for (let q = 0; q < 5 && !m.done; q++) { const g = m.gates[(m.correct + 1) % 3], off = new V(0.55, 0, 0); await goTo(g.pos.clone().addScaledVector(off, k), 0.1); await goTo(g.pos.clone().addScaledVector(off, -k), 0.12); k = -k; await until(() => !m.last || m.done, 6); } return m.right; }`),
  rescue: () => mission('room4', 'rescue', `async (a, V) => { const m = a.mission, dark = a.dark.on, path = []; for (const p of [...m.people].sort((x, y) => x.pos.distanceTo(a.fm.pos) - y.pos.distanceTo(a.fm.pos))) { await goTo(a.fm.pos.clone().setY(1.75), 0.2); let ok = false; for (let r = 1.1; r < 1.8 && !ok; r += 0.3) for (let q = 0; q < 12 && !ok; q++) { const c = p.pos.clone().add(new V(Math.sin(q * Math.PI / 6) * r, 0, Math.cos(q * Math.PI / 6) * r)).setY(1.6); if (!a.phys.standFree(c.x, 1.05, c.z, 0.2, 0.75) || a.phys.ray(c, p.pos.clone().sub(c).normalize(), 3) < c.distanceTo(p.pos) - 0.3) continue; if (a.phys.ray(a.fm.pos, c.clone().sub(a.fm.pos).normalize(), 9) < c.distanceTo(a.fm.pos)) continue; ok = true; await goTo(c, 0.15); face(p.pos); await until(() => p.found || a.mission.done, 9); face(null); } path.push([ok, p.found]); if (window.shot) await window.shot(); } await goTo(m.start.clone().setY(1.2), 0.15); window.down = true; await until(() => m.done, 8); window.down = false; return { dark, path }; }`, crash),
  shot: () => mission('art', 'shot', `async (a, V) => { const m = a.mission, c = m.at, on = q => new V(c.x + Math.sin(q) * 1.4, c.y + 0.12, c.z + Math.cos(q) * 1.4); let q = Math.atan2(a.fm.pos.x - c.x, a.fm.pos.z - c.z); face(c); await goTo(on(q), 0.15); await until(() => m.rec, 5); const t = performance.now(); while (!m.done && performance.now() - t < 40000) { q = Math.atan2(a.fm.pos.x - c.x, a.fm.pos.z - c.z) + 0.55; aim(on(q)); await sleep(8); } face(null); return { points: m.points(), takes: m.takes, photo: !!document.getElementById('photo') }; }`, crash),
  delivery: () => mission('glass', 'delivery', `async (a, V) => { const m = a.mission, legs = []; for (let i = 0; i < 3 && !m.done; i++) { const p = m.path.slice(); legs.push(p.length); for (let k = 0; k < p.length; k += 2) { await goTo(p[k], 0.35); if (a.fm.phase === 'crashed') return { legs, i, at: a.fm.pos.toArray() }; } const s = m.stops[i].at; await goTo(s.clone().setY(s.y + 1.1), 0.2); await goTo(s.clone().setY(s.y + 0.6), 0.1); if (m.next === i) return { legs, stuck: i, at: a.fm.pos.toArray() }; await goTo(s.clone().setY(s.y + 1.2), 0.2); } return { legs }; }`, crash),
  sort: () => mission('room6', 'sort', ARM_RUN, crash),
  build: () => mission('room4', 'build', ARM_RUN, crash),
  async learn() {
    const p = await open(); await p.evaluate(pilot);
    const r = await p.evaluate(async () => {
      const a = __academy, V = a.THREE.Vector3, s = a.manifest.spaces.find(q => q.id === 'room1'); a.placeYou(new V(s.spawn.x, 0, s.spawn.z), 0); await sleep(100); const label = a.flyHere(); await a.enterFly('room1'); const m = a.mission, up = async () => { a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); }, stuck = [], says = m.steps.map(q => q.say); await up();
      for (let i = 0; i < m.steps.length; i++) {
        const q = m.steps[i], home = m.start.clone(); if (i === 5) { a.fm.vel.set(0, -9, 0); await until(() => a.fm.phase === 'crashed', 4); await sleep(100); const kept = m.step === 5 && !m.done; a.fm.reset(home, a.fm.yaw); a.phys.placeDrone(home); await sleep(50); await up(); if (!kept) stuck.push('crash ended the lesson'); }
        if (q.land) { await goTo(q.ball, 0.15); a.fm.phase = 'landing'; await until(() => m.done, 8); }
        else { face(q.look ?? null); if (q.ring) await goTo(home.setY(m.floor + q.ring), 0.05); else if (q.ball) await goTo(q.ball, 0.15); await until(() => m.step > i || m.done, 6); }
        if (m.step <= i) { stuck.push(q.name); break; }
      }
      const out = { label, stuck, step: m.step, of: m.steps.length, says, result: m.result, saved: a.profile().courses['room1:learn'] }; await a.exitFly(); return out;
    });
    check('learn: the whole lesson, one crash in it', !r.stuck.length && r.result?.success && r.saved?.completed === 1 && r.result.rows[2][1] === '1', JSON.stringify(r));
  },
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
  const a = __academy, V = a.THREE.Vector3; let goal = null, eye = null; window.face = p => { eye = p; }; Object.assign(window, { sleep: ms => new Promise(r => setTimeout(r, ms)), until: async (f, s) => { const t = performance.now(); while (!f() && performance.now() - t < s * 1000) await sleep(8); } });
  a.input.override = () => {
    const s = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, f = a.fm;
    if (goal && f.phase === 'flying') { const d = goal.clone().sub(f.pos), v = f.vel, c = Math.cos(f.yaw), n = Math.sin(f.yaw), k = (x) => Math.max(-0.5, Math.min(0.5, x)), wx = d.x * 1.6 - v.x * 0.5, wz = d.z * 1.6 - v.z * 0.5; s.pitch = k((wx * -n + wz * -c) / 3); s.roll = k((wx * c - wz * n) / 3); s.throttle = Math.max(-1, Math.min(1, d.y * 2.5)); if (eye) { let e = Math.atan2(f.pos.x - eye.x, f.pos.z - eye.z) - f.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); s.yaw = Math.max(-1, Math.min(1, -e * 2)); } if (window.down) s.throttle = -0.8; }
    return { source: 'keyboard', sticks: s, buttons: { arm: false, rth: false, mode: false, view: false, recenter: false, tiltUp: false, tiltDown: false, menu: false } };
  };
  window.goTo = async (p, r) => { goal = p; await until(() => a.fm.pos.distanceTo(p) < r || a.fm.phase === 'crashed' || a.mission?.done, 9); };
  window.aim = p => { goal = p; };
  window.inPoly = (o, x, z) => { let i = false; for (let k = 0, j = o.length - 1; k < o.length; j = k++) { const [ax, az] = o[k], [bx, bz] = o[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) i = !i; } return i; }; void V;
}
const queue = want.length ? want : Object.keys(tests), lane = async () => { for (let k; (k = queue.shift());) await tests[k]().catch(e => check(k, false, e.message.split('\n')[0])); };
await Promise.all([lane(), lane(), lane()]);
await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
