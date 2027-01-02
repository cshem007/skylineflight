// Goes into every room of the school the way a player does, and flies there. Needs playwright and a running dev server.
//   node tools/academy/test/rooms.mjs [walk|fly|enter|shut|lasers|trivia|rescue|shot|delivery|sort|build|learn|next|choose|start|code|codebad|bench ...] [url]        default: all, a few at a time
// walk   on foot from the home room, W held down, doors in their starting state, along the floor arrows, through the stairs
// fly    every room's ring course, by an autopilot on the sticks (Normal mode, the ring size of a new player)
// enter  the drone flies from the hall through each room's door
// lasers, trivia, rescue, shot, delivery, sort, build   the room's own mission: win it, then lose it
// learn  the flying lesson, with a crash in the middle
// next   what comes after a win, stars, and the card after a crash
// day    the school day: the coach, four jobs flown one after the other, walking behind the coach, ranks, starting again
// dayphone (needs --touch) the school day on a phone: the job on top of the list, Fly now, Next
// people students come out in the break and go in after it, look at the drone, step aside, and shut their doors
// choose Q goes through the missions of the room you stand in
// code   writes all four programs with a real mouse and keyboard and flies them; codebad: programs that must fail, and say why
// bench  builds the drone with the mouse: every rule, every wrong way round, and a drone that flies
// --touch  the same missions on an emulated phone, flown with two fingers on the glass by a pilot who sees late and is not exact:
//          node tools/academy/test/rooms.mjs --touch learn fly trivia lasers rescue shot delivery phone
// phone  (needs --touch) the start page, the list, every button and sheet of the phone version, and walking with the thumbs
// start  you begin in room 6, in front of its whiteboard, with no list or menu open (also with --touch, both ways up)
// shut   doors that were not scanned: they stay shut, carry a sign, and pressing E says why; the elevator goes both ways
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const touch = process.argv.includes('--touch'), args = process.argv.slice(2).filter(a => !a.startsWith('--')), url = args.find(a => a.startsWith('http')) ?? 'http://localhost:5199/academy.html', want = args.filter(a => !a.startsWith('http'));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${info}`); if (!ok) failed++; };
async function open(width = 160, height = 90, more = '') {
  if (touch) return openPhone();
  const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); p.on('pageerror', e => check('page error', false, e.message));
  await p.goto(url + more); await p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 90000 }); await p.focus('#enter'); await p.keyboard.press('Enter'); await p.waitForFunction(() => __academy.state === 'walk'); return p;
}
/** A small phone held sideways. The picture is drawn small, so the test keeps up with real time. */
async function openPhone(size = { width: 568, height: 320 }) {
  const c = await browser.newContext({ ...devices['Pixel 7'], viewport: size, screen: size, deviceScaleFactor: 1 }), p = await c.newPage(); p.on('pageerror', e => check('page error', false, e.message)); p.cdp = await c.newCDPSession(p);
  await p.goto(url); await p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 90000 }); await p.tap('#enter'); await p.waitForFunction(() => __academy.state === 'walk'); await p.waitForTimeout(500); return p;
}
/** Two thumbs that do what window.thumbs says, as real touches: they land, slide and lift. */
function fingers(p) {
  let down = false; const send = (type, touchPoints) => p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  void (async () => { while (!p.isClosed()) {
    const t = await p.evaluate(() => window.thumbs?.()).catch(() => null);
    if (t) { const at = (k, x, y) => ({ id: k, x: t.at[k][0] + x * 58, y: t.at[k][1] - y * 58 }); if (!down) await send('touchStart', [at(0, 0, 0), at(1, 0, 0)]).catch(() => {}); down = true; await send('touchMove', [at(0, t.l[0], t.l[1]), at(1, t.r[0], t.r[1])]).catch(() => {}); }
    else if (down) { down = false; await send('touchEnd', []).catch(() => {}); }
    await new Promise(r => setTimeout(r, 40));
  } })();
}
const install = async p => { await p.evaluate(pilot, touch); if (touch) fingers(p); };
const ROOMS = ['room1', 'room2', 'room3', 'room4', 'art', 'glass'];
async function course(rooms) {
    const p = await open(); await install(p);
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
  const p = await open(); await install(p);
  const go = f => p.evaluate(`(async () => { const a = __academy, V = a.THREE.Vector3; const s = a.manifest.spaces.find(q => q.id === '${room}'); if (a.state !== 'fly') { a.profile().pick['${room}'] = '${name}'; a.placeYou(new V(s.spawn.x, s.floor === 3 ? 3.57 : 0, s.spawn.z), 0); await sleep(100); window.label = a.flyHere(); await a.enterFly('${room}'); } a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); const extra = await (${f})(a, V); await until(() => a.mission.done, 6); return { label, extra, kind: a.mission.kind, phase: a.fm.phase, result: a.mission.result, saved: a.profile().courses['${room}:${name}'] }; })()`);
  const w = await go(win); check(`${name}: win`, w.result?.success === true && w.kind === name && w.saved?.completed === 1, JSON.stringify(w)); await p.screenshot({ path: `/tmp/${name}-win.png` });
  if (touch) await p.tap('#sheet button:last-child'); else { await p.keyboard.press('Enter'); await p.evaluate(() => __academy.exitFly()); } await p.waitForTimeout(700);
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
const RESCUE = `async (a, V) => { const m = a.mission, dark = a.dark.on, path = []; for (const p of [...m.people].sort((x, y) => x.pos.distanceTo(a.fm.pos) - y.pos.distanceTo(a.fm.pos))) { await goTo(a.fm.pos.clone().setY(1.75), 0.2); let ok = false; for (let r = 1.1; r < 1.8 && !ok; r += 0.3) for (let q = 0; q < 12 && !ok; q++) { const c = p.pos.clone().add(new V(Math.sin(q * Math.PI / 6) * r, 0, Math.cos(q * Math.PI / 6) * r)).setY(1.6); if (!a.phys.standFree(c.x, 1.05, c.z, 0.2, 0.75) || a.phys.ray(c, p.pos.clone().sub(c).normalize(), 3) < c.distanceTo(p.pos) - 0.3) continue; if (a.phys.ray(a.fm.pos, c.clone().sub(a.fm.pos).normalize(), 9) < c.distanceTo(a.fm.pos)) continue; ok = true; await goTo(c, 0.15); face(p.pos); await until(() => p.found || a.mission.done, 9); face(null); } path.push([ok, p.found]); if (window.shot) await window.shot(); } await goTo(m.start.clone().setY(1.2), 0.15); window.down = true; await until(() => m.done, 8); window.down = false; return { dark, path }; }`;
const DELIVERY = `async (a, V) => { const m = a.mission, legs = []; for (let i = 0; i < 3 && !m.done; i++) { const p = m.path.slice(); legs.push(p.length); for (let k = 0; k < p.length; k += 2) { await goTo(p[k], 0.35); if (a.fm.phase === 'crashed') return { legs, i, at: a.fm.pos.toArray() }; } const s = m.stops[i].at; await goTo(s.clone().setY(s.y + 1.1), 0.2); await goTo(s.clone().setY(s.y + 0.6), 0.1); if (m.next === i) return { legs, stuck: i, at: a.fm.pos.toArray() }; await goTo(s.clone().setY(s.y + 1.2), 0.2); } return { legs }; }`;
/** Every step of the lesson, flown. */
const LESSON = `async (a, V) => { const m = a.mission; for (let i = 0; i < m.steps.length; i++) { const q = m.steps[i]; if (q.land) { await goTo(q.ball, 0.15); a.fm.phase = 'landing'; await until(() => m.done, 8); } else { face(q.look ?? null); if (q.ring) await goTo(m.start.clone().setY(m.floor + q.ring), 0.05); else if (q.ball) await goTo(q.ball, 0.15); await until(() => m.step > i || m.done, 15); } if (m.step <= i) return { stuck: q.name }; } }`;
const RINGS = `async (a, V) => { for (const g of a.mission.rings) { await goTo(g.pos.clone().addScaledVector(g.n, -0.42), 0.09); await goTo(g.pos.clone().addScaledVector(g.n, 0.35), 0.16); if (a.fm.phase === 'crashed' || a.mission.done) break; } }`;
const tests = {
  lasers: () => mission('room2', 'lasers', `async (a, V) => {
    const m = a.mission; for (const g of m.gates) {
      const wait = g.pos.clone().addScaledVector(g.n, -0.55); let y = null;
      const free = (x, h) => { for (let t = 0.1; t < 1.5; t += 0.1) { const k = g.pos.clone().addScaledVector(g.across, x).setY(a.manifest.floors[0].y + h).addScaledVector(g.n, -0.55 + t * 0.8); if (m.gap(g, k, t) < 0.13) return false; } return true; };
      const spots = []; for (const h of [1.55, 1.3, 1.8, 1.05, 2.05]) for (const x of [0, 0.25, 0.45, -0.25, -0.45]) spots.push([x, h]);
      for (let i = 0; i < 40 && !a.mission.done; i++) { const s = spots.find(([x, h]) => free(x, h)); if (s) { const off = g.across.clone().multiplyScalar(s[0]).setY(s[1] - 1.55); await goTo(wait.clone().add(off), 0.08); if (free(...s)) { const n = m.next; await goTo(g.pos.clone().add(off).addScaledVector(g.n, 0.45), 0.15); if (m.next > n) break; } } else await sleep(60); }
    } return { shields: m.shields, next: m.next }; }`, `async (a, V) => { const m = a.mission, g = m.gates[0]; await goTo(g.pos.clone().addScaledVector(g.n, -0.5).setY(1.05), 0.1); await goTo(g.pos.clone().setY(1.05), 0.05); await until(() => m.done, 8); return { shields: m.shields }; }`),
  trivia: () => mission('room3', 'trivia', `async (a, V) => { const m = a.mission, side = [-1]; let k = -1; for (let q = 0; q < (window.thumbs ? 9 : 5) && !m.done; q++) { const g = m.gates[m.correct], off = new V(0.55, 0, 0); await goTo(g.pos.clone().addScaledVector(off, k), 0.1); const n = m.asked; await goTo(g.pos.clone().addScaledVector(off, -k), 0.12); if (m.asked === n) { if (window.thumbs) { window.misses = (window.misses ?? 0) + 1; continue; } return 'missed'; } k = -k; await until(() => !m.last || m.done, 6); } return m.right; }`,
    `async (a, V) => { const m = a.mission; let k = -1; for (let q = 0; q < 5 && !m.done; q++) { const g = m.gates[(m.correct + 1) % 3], off = new V(0.55, 0, 0); await goTo(g.pos.clone().addScaledVector(off, k), 0.1); await goTo(g.pos.clone().addScaledVector(off, -k), 0.12); k = -k; await until(() => !m.last || m.done, 6); } return m.right; }`),
  rescue: () => mission('room4', 'rescue', RESCUE, crash),
  shot: () => mission('art', 'shot', `async (a, V) => { const m = a.mission, c = m.at, on = q => new V(c.x + Math.sin(q) * 1.4, c.y + 0.12, c.z + Math.cos(q) * 1.4); let q = Math.atan2(a.fm.pos.x - c.x, a.fm.pos.z - c.z); face(c); await goTo(on(q), 0.15); await until(() => m.rec, 5); const t = performance.now(); while (!m.done && performance.now() - t < 40000) { q = Math.atan2(a.fm.pos.x - c.x, a.fm.pos.z - c.z) + 0.55; aim(on(q)); await sleep(8); } face(null); return { points: m.points(), takes: m.takes, photo: !!document.getElementById('photo') }; }`, crash),
  delivery: () => mission('glass', 'delivery', DELIVERY, crash),
  sort: () => mission('room6', 'sort', ARM_RUN, crash),
  build: () => mission('room4', 'build', ARM_RUN, crash),
  async learn() {
    await Promise.all(['room1', 'room6'].map(async room => { const p = await open(); await install(p);
    const r = await p.evaluate(async room => {
      const a = __academy, V = a.THREE.Vector3, s = a.manifest.spaces.find(q => q.id === room); a.placeYou(new V(s.spawn.x, s.floor === 3 ? 3.57 : 0, s.spawn.z), 0); await sleep(100); const label = a.flyHere(); await a.enterFly(room); const m = a.mission, up = async () => { a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); }, stuck = [], says = m.steps.map(q => q.say); await up();
      for (let i = 0; i < m.steps.length; i++) {
        const q = m.steps[i], home = m.start.clone(); if (i === 5) { a.fm.vel.set(0, -9, 0); await until(() => a.fm.phase === 'crashed', 4); await sleep(100); const kept = m.step === 5 && !m.done; a.fm.reset(home, a.fm.yaw); a.phys.placeDrone(home); await sleep(50); await up(); if (!kept) stuck.push('crash ended the lesson'); }
        if (q.land) { await goTo(q.ball, 0.15); a.fm.phase = 'landing'; await until(() => m.done, 8); }
        else { face(q.look ?? null); if (q.ring) await goTo(home.setY(m.floor + q.ring), 0.05); else if (q.ball) await goTo(q.ball, 0.15); await until(() => m.step > i || m.done, 15); }
        if (m.step <= i) { stuck.push(q.name); break; }
      }
      const out = { label, stuck, step: m.step, of: m.steps.length, says, result: m.result, saved: a.profile().courses['room1:learn'] }; await a.exitFly(); return out;
    }, room);
    check(`learn: the whole lesson in ${room}, one crash in it`, /Learn to fly/.test(r.label) && !r.stuck.length && r.result?.success && r.saved?.completed === 1 && r.saved.stars === 2 && r.result.rows[2][1] === '1', JSON.stringify(r)); }));
  },
  async day() {
    const p = await open(320, 180); await install(p); const now = () => p.evaluate(() => { const a = __academy, c = a.crowd; return { state: a.state, kind: a.mission?.kind, job: a.job?.kind, day: a.profile().day, line: a.line, near: a.state === 'walk' ? a.nearby() : null, phase: c.phase, to: a.guide.target?.id, coach: c.coach.p.at.toArray().map(v => +v.toFixed(1)), walks: c.coach.path.length > 0 }; }), has = (s, re) => re.test(s.line ?? '');
    let s = await now(); check('day: the coach waits in room 6 with the first job', s.job === 'learn' && has(s, /Coach Dash/) && /Take the job: learn/.test(s.near), JSON.stringify(s));
    const fly = async (f, i) => { await p.waitForFunction(() => __academy.state === 'takeoff' || __academy.state === 'fly', null, { timeout: 9000 }); await p.evaluate(() => { __academy.take?.skip(); }); await p.waitForFunction(() => __academy.state === 'fly', null, { timeout: 15000 }); await p.waitForTimeout(300); const at = await now(); check(`day: job ${i + 1} starts with the coach next to you${i > 1 ? ' and a line' : ''}`, (i < 2 || !!at.line) && await p.evaluate(() => { const a = __academy, c = a.crowd.coach; return c.out && c.p.at.distanceTo(a.you) < 1.6; }), JSON.stringify(at));
      const e = await p.evaluate(`(async () => { const a = __academy; a.fm.arm(); await until(() => a.fm.phase === 'flying', 14); const extra = await (${f})(a, a.THREE.Vector3); await until(() => a.mission.done, 6); face(null); return { extra, phase: a.fm.phase, result: a.mission.result, day: a.profile().day, scared: a.crowd.scared, dark: a.dark.on }; })()`); check(`day: job ${i + 1} is done`, e.result?.success && e.day === i + 1 && e.result.rows.some(r => r[0] === 'You are now'), JSON.stringify(e)); await p.waitForTimeout(1600); };
    const key = async k => { await p.keyboard.press(k); await p.waitForTimeout(900); };
    await key('KeyE'); await fly(LESSON, 0); await p.evaluate(() => __academy.exitFly()); await p.waitForTimeout(500); s = await now(); check('day: the bell rings, the coach goes ahead to the hall', s.job === 'rings' && s.phase === 'break' && s.to === 'rings' && s.walks && has(s, /bell/), JSON.stringify(s));
    // behind the coach, on foot, all the way: they stop and wait if you are slow, and arrive
    await p.keyboard.down('KeyW'); const w = await p.evaluate(() => new Promise(done => { const a = __academy, f = a.walker.feet, c = a.crowd.coach, t0 = performance.now(); let far = 0; const path = a.guide.route(f.clone(), 3, a.manifest.spaces.find(q => q.id === 'rings')); let i = 0; const t = setInterval(() => { while (i < path.length - 1 && Math.hypot(path[i].x - f.x, path[i].z - f.z) < 0.4) i++; a.walker.yaw = Math.atan2(f.x - path[i].x, f.z - path[i].z); far = Math.max(far, f.distanceTo(c.p.at)); if ((!c.path.length && /Take the job/.test(a.nearby() ?? '')) || performance.now() - t0 > 45000) { clearInterval(t); done({ s: +((performance.now() - t0) / 1000).toFixed(1), far: +far.toFixed(1), near: a.nearby() }); } }, 8); })); await p.keyboard.up('KeyW');
    await p.waitForTimeout(300); s = await now(); check('day: you walk there with the coach, who has the second job', /Take the job/.test(w.near ?? '') && has(s, /Fly the rings/), JSON.stringify([w, s]));
    await key('KeyE'); await fly(RINGS, 1); const jump = id => p.evaluate(id => { void __academy.enterFly(id, true); }, id); await key('KeyV'); await p.waitForTimeout(700); s = await now(); check('day: V sends you to the third job', s.state === 'walk' && s.job === 'delivery' && s.to === 'glass' && s.walks, JSON.stringify(s)); await jump('glass');
    await fly(DELIVERY, 2); await key('KeyV'); await p.waitForTimeout(700); await jump('room4'); await fly(RESCUE, 3); await p.evaluate(() => __academy.exitFly()); await p.waitForTimeout(600); s = await now(); check('day: the day ends, and can start again', !s.job && has(s, /whole school day/), JSON.stringify(s));
    await p.evaluate(() => { const a = __academy, c = a.crowd.coach.p; a.placeYou(new a.THREE.Vector3(c.at.x, c.at.y, c.at.z), 0); }); await p.waitForTimeout(300); s = await now(); check('day: the coach offers a new day', /again/.test(s.near ?? ''), JSON.stringify(s)); await key('KeyE'); s = await now(); check('day: it starts again', s.job === 'learn' && s.day === 0 && s.to === 'room6', JSON.stringify(s));
  },
  async dayphone() {
    if (!touch) return; const p = await openPhone(undefined, true), now = () => p.evaluate(() => ({ state: __academy.state, kind: __academy.mission?.kind, job: __academy.job?.kind, day: __academy.profile().day, at: __academy.currentSpace })), up = async () => { await p.waitForFunction(() => __academy.state === 'takeoff' || __academy.state === 'fly', null, { timeout: 9000 }); await p.evaluate(() => { __academy.take?.skip(); }); await p.waitForFunction(() => __academy.state === 'fly', null, { timeout: 15000 }); await p.waitForTimeout(300); };
    check('dayphone: the job is on top of the list', /job 1 of 4/.test(await p.textContent('#missions .job')) && (await p.$$('#missions .mc.next')).length === 0); await p.tap('.job .go'); await up(); let s = await now(); check('dayphone: Fly now starts the job', s.kind === 'learn', JSON.stringify(s));
    for (const [i, kind] of ['rings', 'delivery', 'rescue', null].entries()) { await p.evaluate(() => { const m = __academy.mission; __academy.record(__academy.manifest.spaces.find(q => q.id === __academy.job.room), m.kind, true, 12, '0:12.0', true); m.finish(true, 12, [], 'x', true, 'whoop'); }); await p.waitForSelector('#sheet:visible'); const t = await p.textContent('#sheet .first'); s = await now(); if (!kind) { check('dayphone: after the last job the day is over', s.day === 4 && !s.job, JSON.stringify(s)); break; } await p.tap('#sheet .first'); await up(); s = await now(); check(`dayphone: Next flies job ${i + 2}`, s.kind === kind && s.job === kind && s.day === i + 1, `${t} ${JSON.stringify(s)}`); }
  },
  async people() {
    const p = await open(320, 180); await install(p); const phase = q => p.evaluate(q => { __academy.crowd.setPhase(q); }, q), out = () => p.evaluate(() => __academy.crowd.list.filter(o => o.out).length);
    const few = await out(); await phase('break'); await p.evaluate(() => { const a = __academy; a.placeYou(new a.THREE.Vector3(-15.5, 3.57, 1.4), 0); return until(() => a.crowd.list.every(o => o.out && !o.path.length || o.ways.far), 40); }); const r = await p.evaluate(() => __academy.crowd.list.map(o => [o.out, +Math.hypot(o.p.at.x - o.home.x, o.p.at.z - o.home.z).toFixed(1)])), all = await out(); check('people: everybody comes out in the break and gets to their place', all === 8 && few === 4 && r.filter(q => q[1] < 0.4).length >= 6, JSON.stringify([few, r]));
    // a slow drone straight at somebody: they look, step aside, and are only counted as scared if it really comes close
    const near = await p.evaluate(async () => { const a = __academy, V = a.THREE.Vector3, o = a.crowd.list[2], at = o.p.at.clone(); a.placeYou(new V(-4.5, 3.57, -2.2), -1.57); await sleep(100); await a.enterFly(null); a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); a.crowd.scared = 0; await goTo(new V(-3, 4.97, -2.2), 0.2); await sleep(700); const sees = o.sees, calm = a.crowd.scared; let min = 9, moved = 0; const t = setInterval(() => { min = Math.min(min, Math.hypot(a.fm.pos.x - o.p.at.x, a.fm.pos.z - o.p.at.z)); moved = Math.max(moved, o.p.at.distanceTo(at)); }, 10); await goTo(new V(at.x, 4.97, at.z), 0.1); const aside = { moved, scared: a.crowd.scared }; for (let k = 0; k < 500 && !a.crowd.scared; k++) { const e = o.p.at.clone().sub(a.fm.pos).setY(0).normalize(); aim(a.fm.pos.clone().setY(4.97)); a.fm.vel.x = e.x * 2.5; a.fm.vel.z = e.z * 2.5; await sleep(10); } await sleep(150); clearInterval(t); const out = { sees, calm, min: +min.toFixed(2), aside, scared: a.crowd.scared, line: a.line, phase: a.fm.phase }; await goTo(new V(-4.5, 4.97, -2.2), 0.2); await sleep(5000); out.back = +o.p.at.distanceTo(at).toFixed(2); await a.exitFly(); return out; }); check('people: they see the drone, step aside and come back', near.sees && !near.calm && near.aside.moved > 0.2 && !near.aside.scared && near.back < 0.4, JSON.stringify(near)); check('people: too close is counted once, and the coach says so', near.scared >= 1 && near.scared <= 2 && /1 metre/.test(near.line ?? ''), JSON.stringify(near));
    // walls: nobody ever stands in one, whatever the drone does
    await phase('lesson'); await p.evaluate(() => until(() => __academy.crowd.list.filter(o => o.out).length === 4, 45)); const left = await out(); check('people: after the bell they go to class', left === 4, String(left)); await p.waitForTimeout(2500); const doors = await p.evaluate(() => __academy.doors.list.map(d => [d.def.room, d.want])); check('people: the doors they opened are shut again', doors.every(d => !d[1]), JSON.stringify(doors));
    const off = await open(160, 90, '?day=off'); check('people: ?day=off is the school without them', await off.evaluate(() => !__academy.crowd && !__academy.job));
  },
  async next() {
    const p = await open(260, 146, '?day=off'); await install(p); const now = () => p.evaluate(() => ({ state: __academy.state, kind: __academy.mission?.kind, done: !!__academy.mission?.done, to: __academy.guide.target?.id, offer: __academy.state === 'walk' ? __academy.flyHere() : null })), key = async k => { await p.keyboard.press(k); await p.waitForTimeout(700); };
    let s = await now(); check('next: home offers the lesson to somebody new, and the arrows go to another mission', /Learn to fly/.test(s.offer) && s.to !== 'room1', JSON.stringify(s));
    const win = () => p.evaluate(async () => { const m = __academy.mission; __academy.fm.arm(); await until(() => __academy.fm.phase === 'flying', 8); if (m.kind === 'learn') { m.step = m.steps.length - 1; m.steps[m.step] = { name: '', say: '', ball: __academy.fm.pos.clone(), hold: 0 }; } else { m.finish(true, 12, [], 'x', true, 'whoop'); m.onDone(true, 12, '0:12.0', true); } await until(() => m.done, 5); await sleep(200); });
    await p.evaluate(() => __academy.enterFly('room6')); await win(); await key('KeyV'); s = await now(); check('next: after the lesson come the rings of the same room', s.state === 'fly' && s.kind === 'rings' && !s.done, JSON.stringify(s));
    await win(); const c = await p.evaluate(() => __academy.profile().courses.room6); check('next: stars are kept', c.stars === 3, JSON.stringify(c));
    await p.evaluate(() => { const q = __academy.profile().courses; q['room6:sort'] = q['room6:code'] = { runs: 1, completed: 1, best: 1 }; }); await key('KeyV'); s = await now(); check('next: a finished room leads to another one', s.state === 'walk' && !!s.to && s.to !== 'room6', JSON.stringify(s));
    await p.evaluate(async () => { const a = __academy; a.profile().pick.room6 = 'rings'; await a.enterFly('room6'); a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); a.fm.vel.set(0, -9, 0); await until(() => a.fm.phase === 'crashed', 4); }); await p.keyboard.press('Enter'); await p.waitForTimeout(150); const early = await now(); await p.waitForTimeout(1600); await key('Enter'); s = await now(); check('next: Enter right after a crash does not skip the card, later it flies again', early.done && !s.done && s.state === 'fly', JSON.stringify([early, s]));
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
    const p = await open(); await install(p);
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
      await p.evaluate(f => { const a = __academy, l = a.manifest.lifts.find(q => q.floor === f); a.placeYou(new a.THREE.Vector3(l.x, f === 3 ? 3.57 : 0, l.z), l.yaw); }, from); await p.waitForTimeout(200); const label = await p.evaluate(() => __academy.nearby()); await p.keyboard.press('KeyE'); await p.waitForTimeout(5000);
      const y = await p.evaluate(() => __academy.walker.feet.y); check(`elevator ${from} to ${to}`, Math.abs(y - (to === 3 ? 3.57 : 0)) < 0.1, `${label}, feet at ${y.toFixed(2)}`);
    }
    check('screens by the doors and elevators', await p.evaluate(() => __academy.kiosks) === 8, String(await p.evaluate(() => __academy.kiosks)));
  },
  async choose() {
    const p = await open(), see = () => p.evaluate(() => __academy.flyHere());
    for (const id of ['room6', 'room2', 'room4']) { await p.evaluate(id => { const a = __academy, s = a.manifest.spaces.find(q => q.id === id); a.placeYou(new a.THREE.Vector3(s.spawn.x, s.floor === 3 ? 3.57 : 0, s.spawn.z), 0); }, id); await p.waitForTimeout(150); const l = [await see()], n = id === 'room6' ? 4 : 3; for (let i = 0; i < n; i++) { await p.keyboard.press('KeyQ'); await p.waitForTimeout(80); l.push(await see()); } check(`choose a mission in ${id}`, new Set(l.slice(0, -1)).size === l.length - 1 && l.at(-1) === l[0], l.join(' > ')); }
  },
  async code() {
    const p = await open(420, 236), { st, at, mid, hit, row, drag, flew, write, info } = desk(p);
    await p.evaluate(() => { const a = __academy, q = a.manifest.spaces.find(q => q.id === 'room6').code[1]; a.placeYou(new a.THREE.Vector3(q.x + 0.3, 3.57, q.z + 0.6), 0); }); await p.waitForTimeout(200); const label = await p.evaluate(() => __academy.nearby()); await p.keyboard.press('KeyE'); await p.waitForTimeout(400); check('code: E at the computer opens it', await p.evaluate(() => __academy.state) === 'ui' && /computer/.test(label ?? ''), String(label));
    // 1: with the mouse, change a number
    await p.mouse.click(...await at(...await row(1))); await p.waitForTimeout(90); for (const d of '450') await hit(`digit ${d}`); let s = await st(); check('code: change a number with the mouse', s.src[0] === 'takeoff()\nforward(450)\nland()', JSON.stringify(s.src[0])); await hit('run'); let r = await flew(); check('code: program 1 flies', r.ok, info(r)); s = await st(); check('code: program 2 opens by itself', s.level === 1 && s.done[0]);
    // 2: typed on the keyboard, one word with the keys on the screen
    await hit('mode text'); await p.mouse.click(...await at(1300, 480)); await p.waitForTimeout(60); for (let i = 0; i < 70; i++) await p.keyboard.press('Backspace'); for (const c of 'up') await hit(`kb ${c}`); const screen = await p.evaluate(() => __academy.code.text.text); check('code: the keyboard on the screen types', screen === 'up', JSON.stringify(screen)); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
    for (const [i, l] of ['takeoff()', 'for i in range(2):', 'forward(450)', 'turn_right(90)', 'forward(200)', 'turn_right(90)'].entries()) { if (i) await p.keyboard.press('Enter'); await p.keyboard.type(l); } await p.keyboard.press('Enter'); await p.keyboard.press('Backspace'); await p.keyboard.type('land()'); s = await st(); check('code: typing, indents by itself', s.src[1] === 'takeoff()\nfor i in range(2):\n    forward(450)\n    turn_right(90)\n    forward(200)\n    turn_right(90)\nland()', JSON.stringify(s.src[1]));
    await p.keyboard.press('Control+Enter'); r = await flew(); check('code: program 2 flies', r.ok, info(r)); await p.screenshot({ path: '/tmp/code.png' });
    // 3: blocks, dragged and clicked
    await hit('mode blocks'); await drag(await mid('add repeat'), await row(1)); await hit('add forward'); await hit('add up'); s = await st(); await p.evaluate(() => { const b = __academy.code.blocks, w = b.list.find(q => q.op === 'repeat'); b.sel = w; b.settle(); }); await p.waitForTimeout(60); await hit('digit 4'); await p.mouse.click(...await at(...await row(3))); await p.waitForTimeout(60); await hit('digit 2'); await hit('digit 0'); await drag(await mid('add forward'), await row(await p.evaluate(() => __academy.code.blocks.rows.findIndex(q => q.b.op === 'land')))); await p.waitForTimeout(60); await p.evaluate(() => { const b = __academy.code.blocks; b.sel = b.list.find(q => q.op === 'forward'); b.settle(); }); await hit('digit 5'); await hit('digit 0');
    s = await st(); check('code: blocks by dragging and clicking', s.src[2].replace(/range\(\d+\)/, 'range(4)') === 'takeoff()\nfor i in range(4):\n    forward(100)\n    up(20)\nforward(50)\nland()', JSON.stringify(s.src[2])); await hit('run'); r = await flew(); check('code: program 3 flies', r.ok, info(r));
    // 4: a sensor, from a start that moves
    for (let i = 0; i < 2; i++) { await p.evaluate(() => __academy.code.open(3)); await write('takeoff()\nwhile front() > 130:\n    forward(10)\nland()'); await hit('run'); r = await flew(); check('code: program 4 flies', r.ok, `${info(r)} start moved ${r.from.toFixed(0)}`); }
  },
  async codebad() {
    const p = await open(420, 236); await p.evaluate(() => { const c = __academy.code; c.s.done = [true, true, true, false]; __academy.sit('room6', 'code'); }); await p.waitForTimeout(300); const { st, hit, flew, write, info } = desk(p);
    await p.evaluate(() => __academy.code.open(3)); await write('takeoff()\nwhile front() > 130:\n    forward(10)\nland()'); await hit('run'); await flew();
    // what goes wrong must say why
    const bad = async (level, t, want, name) => { await p.evaluate(l => __academy.code.open(l), level); await write(t); await hit('run'); const r = await flew(); check(`code: ${name}`, !r.ok && want.test(`${r.title} ${r.text}`), info(r)); };
    await bad(0, 'takeoff()\nforward(100)\nland()', /Not on the H.*3[2-7]\d cm/, 'short of the H'); await bad(0, 'takeoff()\nforward(200)\nland()', /Something is under/, 'landing on a chair'); await bad(1, 'takeoff()\nland()', /Ball 1 was missed/, 'a missed ball'); await bad(0, 'takeoff()\nforward(50)', /Still in the air/, 'still in the air'); await bad(0, 'forward(50)', /on the ground/, 'no takeoff'); await bad(0, 'takeoff()\nleft(600)\nland()', /in the way|Crashed/, 'into a wall'); await bad(0, 'takeoff()\n' + 'forward(45)\n'.repeat(10) + 'land()', /but it is long/, 'too many lines');
    await write('takeoff()\nfroward(100)'); await hit('run'); await p.waitForTimeout(100); check('code: a typing mistake stays on the screen', await p.evaluate(() => __academy.state === 'ui' && /forward/.test(__academy.code.report?.text ?? '')), await p.evaluate(() => __academy.code.report?.text)); let s = await st(); check('code: all four stay solved, and it counts as done', s.done.every(Boolean) && await p.evaluate(() => __academy.profile().courses['room6:code']?.completed >= 1), JSON.stringify(await p.evaluate(() => __academy.profile().courses)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(100); check('code: Esc goes back to walking', await p.evaluate(() => __academy.state === 'walk' && !__academy.mission));
  },
  async bench() {
    const p = await open(900, 506); await p.evaluate(() => { const a = __academy, g = a.bench.group; a.placeYou(new a.THREE.Vector3(g.position.x + Math.sin(g.rotation.y) * 0.9, 0, g.position.z + Math.cos(g.rotation.y) * 0.9), g.rotation.y); }); await p.waitForTimeout(200); const label = await p.evaluate(() => __academy.nearby()); await p.keyboard.press('KeyE'); await p.waitForTimeout(1500); check('bench: E at the table', /workbench/.test(label ?? '') && await p.evaluate(() => __academy.bench.active), String(label));
    const spot = f => p.evaluate(f => { const a = __academy, o = Function('b', `return ${f}`)(a.bench), v = (o.hit ?? o).getWorldPosition(new a.THREE.Vector3()).project(a.cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, f), click = async f => { await p.mouse.move(...await spot(f)); await p.waitForTimeout(40); await p.mouse.click(...await spot(f)); await p.waitForTimeout(280); }, msg = () => p.evaluate(() => __academy.bench.msg?.text ?? ''), says = async (n, w) => { const m = await msg(); check(`bench: ${n}`, w.test(m), m); };
    const put = async (t, i, v) => { const n = await p.evaluate(([t, v]) => __academy.bench.parts.findIndex(q => q.t === t && q.at === null && (v === undefined || q.v === v)), [t, v]); if (await p.evaluate(n => __academy.bench.held !== __academy.bench.parts[n], n)) await click(`b.parts[${n}]`); await click(`b.spotsOf('${t}')[${i}]`); const ok = await p.evaluate(([t, i]) => { const b = __academy.bench, s = b.spots.indexOf(b.spotsOf(t)[i]); return b.parts.some(q => q.at === s); }, [t, i]); return ok; }, fits = async (...a) => check(`bench: ${a[0]} ${a[1] + 1} goes on`, await put(...a), await msg()), refused = async (n, w, ...a) => { const ok = await put(...a); check(`bench: ${n}`, !ok && w.test(await msg()), await msg()); await p.keyboard.press('Escape'); };
    const test = async (kind, w) => { await p.keyboard.press('Enter'); await p.waitForTimeout(150); const k = await p.evaluate(() => __academy.bench.show?.kind); await p.waitForFunction(() => !__academy.bench.show, null, { timeout: 30000 }); const m = await msg(); check(`bench: test flight, ${kind}`, k === kind && w.test(m), `${k}: ${m}`); }, off = async t => { await click(`b.parts.find(q=>q.t==='${t}'&&q.at!==null)`); await p.keyboard.press('Escape'); await p.waitForTimeout(250); };
    await p.keyboard.press('Enter'); await says('nothing on it yet', /not finished|no battery/); await refused('flight controller needs the ESC', /ESC goes under/, 'fc', 0); await refused('propeller needs a motor', /needs a motor/, 'prop', 0, 1);
    for (let i = 0; i < 4; i++) await fits('motor', i); await fits('esc', 0); await refused('no plate on an open drone', /Don't close it yet/, 'top', 0); await fits('fc', 0); await fits('rx', 0); await fits('cam', 0); await fits('top', 0); await refused('battery comes last', /comes last/, 'battery', 0, 4);
    for (const [i, v] of [-1, 1, 1, -1].entries()) await fits('prop', i, v); await fits('battery', 0, 6); await test('smoke', /six cells/i); await click("b.parts.find(q=>q.t==='prop'&&q.at!==null)"); await says('hands off while it has power', /Unplug the battery/); await off('battery');
    await fits('battery', 0, 4); await test('press', /presses itself/); await off('battery'); for (let i = 0; i < 4; i++) await off('prop'); for (const [i, v] of [1, -1, 1, -1].entries()) await fits('prop', i, v); await fits('battery', 0, 4); await test('tip', /tips over/); await off('battery');
    for (let i = 0; i < 4; i++) await off('prop'); for (const [i, v] of [1, -1, -1, 1].entries()) await fits('prop', i, v); await fits('battery', 0, 4); await test('flip', /flips over/); await p.screenshot({ path: '/tmp/bench.png' });
    await off('battery'); await off('top'); await click("b.parts.find(q=>q.t==='fc')"); for (let i = 0; i < 4 && await p.evaluate(() => __academy.bench.held?.turn); i++) { await p.keyboard.press('KeyR'); await p.waitForTimeout(80); } await click("b.spotsOf('fc')[0]"); await fits('top', 0); await fits('battery', 0, 4); await test('fly', /It flies, after 5/);
    const c = await p.evaluate(() => __academy.profile().courses['room2:bench']); check('bench: it is saved', c?.completed === 1 && /\d:\d\d/.test(c.text), JSON.stringify(c)); await p.keyboard.press('Escape'); await p.waitForTimeout(100); check('bench: Esc goes back to walking', await p.evaluate(() => __academy.state === 'walk' && !__academy.bench.active));
  }
  ,async start() {
    for (const [n, open1] of touch ? [['phone, sideways', () => openPhone()], ['phone, upright', () => openPhone({ width: 412, height: 839 })]] : [['computer', () => open(640, 360)]]) {
      const p = await open1(), r = await p.evaluate(() => {
        const a = __academy, V = a.THREE.Vector3, w = a.manifest.spaces.find(s => s.id === 'room6').whiteboard, c = a.cam, eye = c.getWorldPosition(new V()), mid = new V(w.x, 3.57 + w.y, w.z), to = mid.clone().sub(eye), far = to.length();
        const side = [-1, 1].map(k => new V(w.x, mid.y, w.z + k * w.width / 2).project(c)).map(q => q.z < 1 ? +Math.abs(q.x).toFixed(2) : 9), list = document.getElementById('missions');
        return { room: a.space(), state: a.state, off: +(c.getWorldDirection(new V()).angleTo(to) * 180 / Math.PI).toFixed(1), side, clear: a.phys.ray(eye, to.normalize(), far) > far - 0.15, list: !!list && !list.hidden };
      });
      check(`start: ${n}: room 6, facing the whiteboard, all of it in the picture`, r.room === 'room6' && r.off < 5 && r.side.every(q => q <= 1) && r.clear, JSON.stringify(r)); check(`start: ${n}: no list or menu is open`, r.state === 'walk' && !r.list); await p.close();
    }
  }
  ,async phone() {
    if (!touch) return; const p = await openPhone(), st = () => p.evaluate(() => __academy.state), hold = async (x, y, dx, dy, ms) => { const send = (type, touchPoints) => p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints }); await send('touchStart', [{ x, y, id: 0 }]); await send('touchMove', [{ x: x + dx / 2, y: y + dy / 2, id: 0 }]); await send('touchMove', [{ x: x + dx, y: y + dy, id: 0 }]); await p.waitForTimeout(ms); await send('touchEnd', []); };
    await p.tap('[data-b=list]'); await p.waitForSelector('#missions:visible'); await p.waitForTimeout(400);
    const note = await p.evaluate(() => [document.querySelector('#part').textContent, document.querySelector('#missions .part').textContent, document.querySelector('#missions .full').textContent]); check('phone: it says that this is a part, twice, and what is missing', note.slice(0, 2).every(t => /7 of the 11 missions/.test(t)) && ['Pick and place', 'Build with the drone', 'Code a drone', 'Build a drone'].every(t => note[2].includes(t)), JSON.stringify(note.slice(0, 1)));
    const cards = await p.$$eval('#missions .mc > button', l => l.map(b => b.dataset.k)); check('phone: seven missions to tap', cards.length === 7, cards.join(' ')); check('phone: every mission has its picture', await p.evaluate(async () => { const l = [...document.querySelectorAll('#missions img')]; for (const i of l) { i.loading = 'eager'; await i.decode().catch(() => {}); } return l.every(i => i.naturalWidth > 0); }));
    check('phone: nothing wider than the screen', await p.evaluate(() => document.getElementById('missions').scrollWidth <= innerWidth && document.documentElement.scrollWidth <= innerWidth));
    // walk and look with the thumbs
    await p.tap('[data-x]'); await p.waitForTimeout(300); const at = () => p.evaluate(() => ({ x: __academy.walker.feet.x, z: __academy.walker.feet.z, yaw: __academy.walker.yaw })), a = await at(); await hold(430, 120, -90, 0, 100); const b = await at(); check('phone: a finger on the picture turns your head', Math.abs(b.yaw - a.yaw) > 0.2 && Math.hypot(b.x - a.x, b.z - a.z) < 0.05, `${(b.yaw - a.yaw).toFixed(2)} rad`);
    await p.evaluate(() => { const y = __academy.walker.yaw; __academy.walker.yaw = y; }); await hold(90, 230, 0, 50, 900); let c = await at(); if (Math.hypot(c.x - b.x, c.z - b.z) < 0.3) { await hold(90, 230, 0, -50, 900); c = await at(); } check('phone: the left thumb walks', Math.hypot(c.x - b.x, c.z - b.z) > 0.3, `${Math.hypot(c.x - b.x, c.z - b.z).toFixed(2)} m`);
    const floor = () => p.evaluate(() => __academy.walker.feet.y); await p.evaluate(() => { const a = __academy, l = a.manifest.lifts.find(q => q.floor === 3); a.placeYou(new a.THREE.Vector3(l.x, 3.57, l.z), l.yaw); }); await p.waitForTimeout(400); const lift = await p.textContent('[data-b=use]'); await p.tap('[data-b=use]'); await p.waitForTimeout(5500); check('phone: the elevator button goes down', Math.abs(await floor()) < 0.1, `"${lift}", feet at ${(await floor()).toFixed(2)}`);
    // from the list into the air, by taps only
    await p.tap('[data-b=list]'); await p.waitForTimeout(400); await p.tap('[data-k=lasers]'); await p.waitForFunction(() => __academy.state === 'takeoff', null, { timeout: 8000 }); await p.waitForTimeout(1200); await p.touchscreen.tap(284, 120); await p.waitForFunction(() => __academy.state === 'fly', null, { timeout: 15000 }); await p.waitForSelector('[data-b=arm]:visible'); check('phone: a tap on a mission opens it', await p.evaluate(() => __academy.mission?.kind) === 'lasers');
    await p.tap('[data-b=arm]'); await p.waitForFunction(() => __academy.fm.phase === 'flying', null, { timeout: 8000 }).catch(() => {}); check('phone: Take off', await p.evaluate(() => __academy.fm.phase) === 'flying');
    await p.tap('.pause'); await p.waitForSelector('#sheet:visible'); const items = await p.$$eval('#sheet [data-i]', l => l.map(q => q.textContent)); const seen = []; for (const [i, t] of items.entries()) { const q = p.locator(`#sheet [data-i="${i}"]`); await q.scrollIntoViewIfNeeded(); const r = await q.boundingBox(); if (r && r.height >= 40 && r.y >= -1 && r.y + r.height <= 321) seen.push(t); } check('phone: every button of the pause menu can be reached', seen.length === items.length, items.join(' | '));
    await p.tap('#sheet .first'); await p.waitForTimeout(300); check('phone: Resume', await p.evaluate(() => !__academy.menu.open && document.getElementById('sheet').hidden)); await p.tap('[data-b=arm]'); await p.waitForFunction(() => __academy.fm.phase === 'landed', null, { timeout: 12000 }).catch(() => {}); check('phone: Land', await p.evaluate(() => __academy.fm.phase) === 'landed');
    // the page goes to the back (a call comes in): the game waits
    await p.tap('[data-b=arm]'); await p.waitForFunction(() => __academy.fm.phase === 'flying', null, { timeout: 8000 }); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await p.waitForTimeout(300); check('phone: it pauses when you leave the page', await p.evaluate(() => __academy.menu.open)); await p.tap('#sheet .first'); await p.waitForTimeout(300);
    await p.evaluate(() => { __academy.fm.vel.set(0, -9, 0); }); await p.waitForFunction(() => __academy.fm.phase === 'crashed', null, { timeout: 5000 }); await p.waitForSelector('#sheet:visible', { timeout: 8000 }); const card = await p.textContent('#sheet'); await p.screenshot({ path: '/tmp/phone-crash.png' }); check('phone: a crash says so', /Crashed|crashed/.test(card), card); await p.tap('#sheet .first'); await p.waitForTimeout(500); check('phone: Try again', await p.evaluate(() => __academy.mission && !__academy.mission.done && __academy.fm.phase === 'landed'));
    // win: Next goes straight into another mission
    await p.evaluate(() => { const m = __academy.mission; m.finish(true, 12, [], 'x', true, 'whoop'); m.onDone(true, 12, '0:12.0', true); }); await p.waitForSelector('#sheet:visible'); const nxt = await p.textContent('#sheet .first'); await p.tap('#sheet .first'); await p.waitForTimeout(1500); await p.waitForFunction(() => ['takeoff', 'fly'].includes(__academy.state), null, { timeout: 10000 }).catch(() => {}); check('phone: Next flies the next mission', /Next/.test(nxt) && ['takeoff', 'fly'].includes(await st()) && await p.evaluate(() => __academy.mission === null || !__academy.mission.done), nxt);
    await p.waitForTimeout(1200); if (await st() === 'takeoff') await p.touchscreen.tap(284, 120); await p.waitForFunction(() => __academy.state === 'fly', null, { timeout: 15000 }); await p.waitForSelector('.pause:visible'); await p.tap('.pause'); await p.waitForSelector('#sheet:visible'); await p.locator('#sheet button', { hasText: 'All missions' }).tap(); await p.waitForSelector('#missions:visible', { timeout: 8000 }); check('phone: All missions opens the list, and it remembers', /Your best: .*0:12.0/.test(await p.textContent('#missions'))); await p.waitForTimeout(500); await p.tap('[data-x]'); await p.waitForTimeout(400); check('phone: and back to walking', await st() === 'walk' && await p.evaluate(() => document.getElementById('missions').hidden));
  }
};
/** The code screen, used with a real mouse. */
function desk(p) {
  const st = () => p.evaluate(() => __academy.code.s), at = (x, y) => p.evaluate(([x, y]) => { const a = __academy, m = a.codeMesh, w = 1.2, v = m.localToWorld(new a.THREE.Vector3((x / 2048 - 0.5) * w, (0.5 - y / 1152) * w * 1152 / 2048, 0)).project(a.cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [x, y]);
  const mid = id => p.evaluate(id => { const h = __academy.code.panel.hits.find(q => q.id === id); return h && [h.x + h.w / 2, h.y + h.h / 2]; }, id), hit = async id => { const m = await mid(id); if (!m) throw Error(`no button ${id}`); await p.mouse.click(...await at(...m)); await p.waitForTimeout(90); };
  const row = i => p.evaluate(i => { const b = __academy.code.blocks, r = b.rows[i]; return [b.box.x + 16 + r.depth * 38 + 60, r.y + 30]; }, i), drag = async (from, to) => { await p.mouse.move(...await at(...from)); await p.mouse.down(); await p.waitForTimeout(40); for (const k of [0.3, 0.7, 1]) { await p.mouse.move(...await at(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k)); await p.waitForTimeout(40); } await p.mouse.up(); await p.waitForTimeout(90); };
  const flew = async () => { await p.waitForFunction(() => __academy.state === 'fly' && __academy.mission?.done, null, { timeout: 200000 }); const r = await p.evaluate(() => __academy.mission.report); await p.waitForTimeout(150); await p.keyboard.press('Enter'); await p.waitForFunction(() => __academy.state === 'ui', null, { timeout: 15000 }); await p.waitForTimeout(150); return r; };
  const write = async t => { await p.evaluate(t => { const c = __academy.code; c.act('mode text'); c.text.set(t); c.edited(); }, t); await p.waitForTimeout(60); }, info = r => JSON.stringify({ title: r.title, text: r.text, line: r.line });
  return { st, at, mid, hit, row, drag, flew, write, info };
}
/** A simple autopilot on the sticks, installed in the page. */
function pilot(touch) {
  const a = __academy, V = a.THREE.Vector3; let goal = null, eye = null; window.face = p => { eye = p; }; Object.assign(window, {  sleep: ms => new Promise(r => setTimeout(r, ms)), until: async (f, s) => { const t = performance.now(); while (!f() && performance.now() - t < s * 1000) await sleep(8); } });
  // the thumbs of a person: they see what happened a fifth of a second ago, push gently, and shake
  const seen = [], hand = { l: [0, 0], r: [0, 0] }, shake = [0, 0, 0, 0]; let handAt = performance.now();
  if (touch) window.thumbs = () => {
    const el = document.getElementById('touch'), f = a.fm, now = performance.now(), dt = Math.min(0.15, (now - handAt) / 1000); handAt = now; seen.push({ t: now, pos: f.pos.clone(), vel: f.vel.clone(), yaw: f.yaw }); while (seen.length > 2 && seen[1].t < now - 200) seen.shift();
    if (!el || el.hidden || a.state !== 'fly' || f.phase !== 'flying' && f.phase !== 'takeoff') return null;
    const o = seen[0], w = [0, 0, 0, 0], full = f.mode.vmax, undo = v => Math.sign(v) * (Math.abs(v) < 0.004 ? 0 : 0.05 + 0.95 * Math.abs(v) ** 0.62);
    if (goal && f.phase === 'flying') {
      const d = goal.clone().sub(o.pos).addScaledVector(o.vel, -0.4), flat = Math.hypot(d.x, d.z), v = (flat < 0.05 ? 0 : Math.min(1.5, flat * 1.3)) / Math.max(flat, 1e-3), wx = d.x * v - (o.vel.x - d.x * v) * 0.15, wz = d.z * v - (o.vel.z - d.z * v) * 0.15, c = Math.cos(o.yaw), n = Math.sin(o.yaw);
      w[2] = (wx * c - wz * n) / full; w[3] = (wx * -n + wz * -c) / full; w[1] = Math.abs(d.y) < 0.05 ? 0 : Math.max(-1, Math.min(1, d.y * 1.5)) / f.mode.vUp;
      const to = eye ?? (flat > 1.4 ? goal : null); if (to) { let e = Math.atan2(o.pos.x - to.x, o.pos.z - to.z) - o.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); w[0] = Math.max(-0.45, Math.min(0.45, -e * 0.9)); }
    }
    if (window.down) w[1] = -0.6;
    const aim = w.map((x, i) => { shake[i] += -shake[i] * dt * 3 + (Math.random() - 0.5) * 0.14 * Math.sqrt(dt); return Math.max(-1, Math.min(1, undo(x) + (goal ? shake[i] : 0))); }), k = 1 - Math.exp(-dt * 14), h = [hand.l, hand.r]; aim.forEach((x, i) => { const q = h[i >> 1]; q[i & 1] += (x - q[i & 1]) * k; });
    return { l: hand.l, r: hand.r, at: [[90, innerHeight - 90], [innerWidth - 90, innerHeight - 90]] };
  };
  else a.input.override = () => {
    const s = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }, f = a.fm;
    if (goal && f.phase === 'flying') { const d = goal.clone().sub(f.pos), v = f.vel, c = Math.cos(f.yaw), n = Math.sin(f.yaw), k = (x) => Math.max(-0.5, Math.min(0.5, x)), wx = d.x * 1.6 - v.x * 0.5, wz = d.z * 1.6 - v.z * 0.5; s.pitch = k((wx * -n + wz * -c) / 3); s.roll = k((wx * c - wz * n) / 3); s.throttle = Math.max(-1, Math.min(1, d.y * 2.5)); if (eye) { let e = Math.atan2(f.pos.x - eye.x, f.pos.z - eye.z) - f.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); s.yaw = Math.max(-1, Math.min(1, -e * 2)); } if (window.down) s.throttle = -0.8; }
    return { source: 'keyboard', sticks: s, buttons: { arm: false, rth: false, mode: false, view: false, recenter: false, tiltUp: false, tiltDown: false, menu: false } };
  };
  window.goTo = async (p, r) => { goal = p; await until(() => a.fm.pos.distanceTo(p) < r || a.fm.phase === 'crashed' || a.mission?.done, touch ? 14 : 9); };
  window.aim = p => { goal = p; };
  window.inPoly = (o, x, z) => { let i = false; for (let k = 0, j = o.length - 1; k < o.length; j = k++) { const [ax, az] = o[k], [bx, bz] = o[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) i = !i; } return i; }; void V;
}
const queue = want.length ? want : Object.keys(tests), lane = async () => { for (let k; (k = queue.shift());) await tests[k]().catch(e => check(k, false, e.message.split('\n')[0])); };
await Promise.all([lane(), lane(), lane()]);
await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
