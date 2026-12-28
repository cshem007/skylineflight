// The course: the start page, stars, the end screen, your ghost, lessons that follow each other, the licence. Needs playwright and a running dev server.
//   node tools/pilot/course.mjs [start|stars|next|seated|licence|sizes ...] [url]        SHOTS=<folder> also saves pictures
import { createRequire } from 'node:module';
import { pilot } from './pilot.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), url = args.find(a => a.startsWith('http')) ?? 'http://localhost:5199/pilot/', want = args.filter(a => !a.startsWith('http')), S = process.env.SHOTS;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${typeof info === 'string' ? info : JSON.stringify(info)}`); if (!ok) failed++; };
const shot = (p, n) => S ? p.screenshot({ path: `${S}/${n}.png` }) : null;
const ready = p => p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 90000 });
async function open(width = 320, height = 180, before = null) { const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); p.on('pageerror', e => check('page error', false, e.message)); if (before) await p.addInitScript(before); await p.goto(url); await ready(p); return p; }
const state = (p, s, t = 60000) => p.waitForFunction(s => __academy.state === s, s, { timeout: t });
/** Straight to the flight: the take-off animation is not what is tested here. */
const air = async p => { await p.waitForFunction(() => __academy.state === 'takeoff' || __academy.state === 'fly', null, { timeout: 60000 }); await p.evaluate(() => __academy.take?.skip()); await state(p, 'fly'); await p.waitForTimeout(1200); };
/** All rings of the course you are on. slow: wait this long before every ring. */
const rings = (p, slow = 0) => p.evaluate(async slow => {
  const a = __academy; a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); let ghost = 0; const pops = [];
  for (const g of a.mission.rings) { if (slow) await sleep(slow); await goTo(g.pos.clone().addScaledVector(g.n, -0.42), 0.09); if (a.ghost?.group.visible) ghost++; await goTo(g.pos.clone().addScaledVector(g.n, 0.35), 0.16); if (a.mission.done) break; } await until(() => a.mission.done, 4); return { ghost, ok: a.mission.result?.success, time: a.mission.result?.score, rows: a.mission.result?.rows, end: a.ending };
}, slow);
const done = n => `localStorage.setItem('pilot:academy.profile', JSON.stringify({ courses: Object.fromEntries(${JSON.stringify(['room1:learn', 'room1', 'room3:trivia', 'room2:bench', 'room2:lasers', 'art:shot', 'room4:rescue', 'glass:delivery', 'room6:sort', 'room4:build', 'room6:code', 'rings'])}.slice(0, ${n}).map(k => [k, { runs: 1, completed: 1, best: 50, stars: 2, text: '0:50.0' }])) }));`;

const tests = {
  start: async () => {
    const p = await open(1280, 720); check('start: the cursor is in the name field', await p.evaluate(() => document.activeElement.id === 'name')); await p.keyboard.type('Noa Levi'); check('start: a space can be typed', await p.inputValue('#name') === 'Noa Levi');
    await p.click('#classbox summary'); await p.fill('#class', 'AB1'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); check('start: a wrong class code stops you, and says so', await p.evaluate(() => __academy.state === 'boot' && document.getElementById('class').validationMessage.length > 10));
    await p.fill('#class', ''); await p.focus('#name'); await p.keyboard.press('Enter'); await state(p, 'takeoff'); check('start: Enter goes straight to lesson 1', await p.evaluate(() => __academy.space() === 'room1' && __academy.mission.kind === 'learn')); await air(p); await p.waitForTimeout(2500); await shot(p, 'lesson1');
    await p.evaluate(() => { __academy.record(__academy.manifest.spaces.find(s => s.id === 'room1'), 'learn', true, 100, '1:40.0', true, { score: 100, crashes: 1 }); }); check('start: one crash is two stars', await p.evaluate(() => __academy.stars()[0] === 2));
    await p.reload(); await ready(p); check('start: it knows you, and lesson 2 is next', await p.evaluate(() => [document.getElementById('name').value, document.getElementById('fly').textContent, document.activeElement.id].join('|') === 'Noa Levi|Lesson 2: Rings|fly'), await p.textContent('#fly'));
    await p.fill('#name', 'Dan'); check('start: somebody new starts at lesson 1', await p.textContent('#fly') === 'Lesson 1: First flight'); check('start: the other pilot can be picked', await p.textContent('#pilots') === 'Noa Levi'); await shot(p, 'start');
    await p.click('#enter'); await state(p, 'walk'); check('start: progress is your own', await p.evaluate(() => __academy.stars().every(s => !s) && localStorage['pilot:academy.profile'].includes('1:40.0')));
    await p.reload(); await ready(p); await p.click('#pilots button'); check('start: back to the first pilot', await p.textContent('#fly') === 'Lesson 2: Rings');
  },
  stars: async () => {
    const p = await open(1280, 720, done(1)); await p.click('#lessons li:nth-child(2) button'); await p.click('#fly'); await air(p); await p.evaluate(pilot); let r = await rings(p, 250);
    check('stars: rings give stars', r.ok && r.end?.stars >= 1 && r.end.items[0].startsWith('Next lesson: Drone trivia') && r.end.items[1] === 'Fly again', r); check('stars: no ghost the first time', r.ghost === 0); await p.waitForFunction(() => __academy.ending.age > 1.5, null, { timeout: 30000 }); await shot(p, 'result');
    await p.keyboard.press('ArrowDown', { delay: 80 }); await p.waitForTimeout(500); check('stars: arrows choose, the drone stays', await p.evaluate(() => __academy.ending.sel === 1 && __academy.fm.vel.length() < 0.6)); await p.keyboard.press('Enter', { delay: 80 }); await p.waitForTimeout(800); check('stars: Enter flies again', await p.evaluate(() => !__academy.mission.done && !!__academy.ghost));
    const again = rings(p); if (S) { await p.waitForTimeout(4500); await shot(p, 'ghost'); } r = await again; check('stars: your ghost flies with you, and you beat it', r.ok && r.ghost > 0 && /faster/.test(r.end.best ?? ''), r);
    await p.waitForTimeout(900); await p.keyboard.press('Escape'); await state(p, 'walk'); check('stars: Escape goes back to walking', await p.evaluate(() => __academy.space() === 'room1'));
    // into the wall, softly
    await p.evaluate(async () => { const a = __academy; a.profile().pick.room1 = 'rings'; await a.enterFly('room1'); a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); }); const b = await p.evaluate(async () => { const a = __academy, y = a.fm.pos.y; for (let i = 0; i < 60 && !a.bumps && a.fm.phase === 'flying'; i++) { a.fm.vel.set(2.2, 0, 0); a.fm.pos.y = y; await sleep(30); } return [a.bumps, a.fm.phase]; }); check('stars: a wall is felt, not a crash', b[0] >= 1 && b[1] === 'flying', b);
    for (let i = 0; i < 3; i++) { await p.evaluate(async () => { const a = __academy; if (a.fm.phase !== 'flying') { a.fm.arm(); await until(() => a.fm.phase === 'flying', 8); } await until(() => { a.fm.vel.y = -9; return a.fm.phase === 'crashed'; }, 5); }); await p.waitForTimeout(900); const e = await p.evaluate(() => __academy.ending?.items); if (i < 2) { check(`stars: crash ${i + 1}: try again`, e?.[0] === 'Try again' && e.length === 2, e); await p.keyboard.press('Enter'); await p.waitForTimeout(300); } else { check('stars: after three crashes you may skip', e?.[1]?.startsWith('Skip to lesson 3'), e); await shot(p, 'crashed'); } }
  },
  next: async () => {
    const p = await open(320, 180, done(1)); await p.click('#fly'); await air(p); await p.evaluate(pilot); await rings(p); await p.waitForTimeout(900); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    await p.waitForFunction(() => __academy.mission?.kind === 'trivia', null, { timeout: 30000 }); await air(p); check('next: the end screen takes you to the next room, in the air', await p.evaluate(() => __academy.mission.kind === 'trivia' && !__academy.ending));
    await p.evaluate(() => __academy.startLesson(12)); await air(p); check('next: the licence flight in the hall', await p.evaluate(() => __academy.mission.kind === 'rings' && __academy.mission.rings.length > 4)); const r = await rings(p); check('next: it can be flown', r.ok && r.end.stars > 0, r);
  },
  seated: async () => {
    const p = await open(1280, 720, done(3)); await p.click('#fly'); await state(p, 'ui'); await p.waitForTimeout(1500); const where = await p.evaluate(() => [__academy.bench.active, __academy.space(), __academy.you.toArray().map(v => +v.toFixed(2))]); check('seated: lesson 4 opens the workbench', where[0] && where[1] === 'room2', where); await shot(p, 'bench');
    await p.evaluate(() => __academy.bench.go.won(100, 2)); check('seated: two test flights are two stars, and lesson 5 is offered', await p.evaluate(() => __academy.stars()[3] === 2 && __academy.bench.go.other.label === 'Next lesson: Laser gates')); await p.evaluate(() => __academy.bench.go.other.run()); await air(p); check('seated: from the bench into the air', await p.evaluate(() => __academy.mission.kind === 'lasers' && !__academy.bench.active));
    await p.evaluate(() => __academy.startLesson(11)); await state(p, 'ui'); await p.waitForTimeout(2500); check('seated: lesson 11 opens the computer', await p.evaluate(() => __academy.codeMesh.visible && __academy.space() === 'room6')); await shot(p, 'code'); await p.evaluate(() => __academy.closeUi()); await p.waitForTimeout(300); check('seated: you stand free next to it', await p.evaluate(() => { const y = __academy.you; return __academy.phys.standFree(y.x, 3.57, y.z, 0.18); }));
  },
  licence: async () => {
    const p = await open(1366, 768, done(12)); check('licence: the button is there', await p.isVisible('#licence')); await p.click('#licence'); await p.waitForTimeout(500); check('licence: it opens', await p.evaluate(() => document.getElementById('paper').open)); await shot(p, 'licence'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); check('licence: Escape closes it', await p.evaluate(() => !document.getElementById('paper')));
    const q = await open(1366, 768, done(11)); check('licence: not before all lessons are passed', !await q.isVisible('#licence') && await q.textContent('#fly') === 'Lesson 12: Licence flight');
  },
  sizes: async () => {
    for (const [w, h] of [[1920, 1080], [1366, 650], [1280, 600], [1024, 768], [768, 1024], [390, 844]]) {
      const p = await open(w, h, done(5)); await p.waitForTimeout(300); const r = await p.evaluate(() => { const b = document.getElementById('fly').getBoundingClientRect(), m = document.getElementById('menu'), cut = [...m.querySelectorAll('button,input,h1,p')].filter(e => e.offsetParent && (e.getBoundingClientRect().right > m.getBoundingClientRect().right + 1 || e.scrollWidth > e.clientWidth + 1)).map(e => e.id || e.textContent); return { low: b.bottom <= innerHeight, wide: document.documentElement.scrollWidth <= innerWidth, cut }; });
      check(`sizes: ${w} x ${h}: the main button is in view, nothing is cut off`, r.low && r.wide && !r.cut.length, r); await shot(p, `size${w}`); await p.close();
    }
  }
};
const queue = want.length ? want : Object.keys(tests), lane = async () => { for (let k; (k = queue.shift());) await tests[k]().catch(e => check(k, false, e.message.split('\n')[0])); };
await Promise.all([lane(), lane()]); await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
