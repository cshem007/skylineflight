// The Hebrew side of the pilot: walks through the screens and lists every line that is still English. Needs playwright and a running dev server.
//   node tools/pilot/hebrew.mjs [start|walk|board|fly|seated|teacher ...] [url]        SHOTS=<folder> also saves pictures
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), url = args.find(a => a.startsWith('http')) ?? 'http://localhost:5199/pilot/', want = args.filter(a => !a.startsWith('http')), S = process.env.SHOTS;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${typeof info === 'string' ? info : JSON.stringify(info)}`); if (!ok) failed++; };
const shot = (p, n) => S ? p.screenshot({ path: `${S}/${n}.png` }) : null, HEB = /[\u0590-\u05ff]/;
/** Names of things and keys are not translated. */
const NAMES = /^([a-z]+_(left|right)|[A-Z]+( [A-Z0-9]+)?|Academy Whoop|English|Enter|Esc|Shift|WASD|Ctrl|Tab|ESC|W A S D|Quest|PEBBLE|Pebble|DRONE1-…|[A-Z0-9]{6}|localhost\S*|(building-)?\w+\.json|Noa.*|\d.*fps|[\d.]+V)$/;
const all = async (p, name) => { const l = (await p.evaluate(() => [...__missing])).filter(t => !NAMES.test(t.trim()) && !HEB.test(t)); check(`${name}: nothing is left in English`, !l.length, l); };
async function open(width = 1280, height = 720, before = '', path = '?lang=he') { const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); p.on('pageerror', e => check('page error', false, e.message)); if (before) await p.addInitScript(before); await p.goto(url + path); if (!path.includes('teacher')) await p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 90000 }); return p; }
const KEYS = ['room1:learn', 'room1', 'room3:trivia', 'room2:bench', 'room2:lasers', 'art:shot', 'room4:rescue', 'glass:delivery', 'room6:sort', 'room4:build', 'room6:code', 'rings'];
const done = n => `localStorage.setItem('pilot:academy.profile', JSON.stringify({ courses: Object.fromEntries(${JSON.stringify(KEYS)}.slice(0, ${n}).map(k => [k, { runs: 1, completed: 1, best: 50, stars: 2, text: '0:50.0' }])) }));`;
const state = (p, s) => p.waitForFunction(s => __academy.state === s, s, { timeout: 60000 }), air = async p => { await p.waitForFunction(() => ['takeoff', 'fly'].includes(__academy.state), null, { timeout: 60000 }); await p.evaluate(() => __academy.take?.skip()); await state(p, 'fly'); await p.waitForTimeout(3500); };

const tests = {
  start: async () => {
    const p = await open(1366, 768, done(5)); check('start: the page reads from the right', await p.evaluate(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'he')); check('start: the button', /שיעור 6: הצילום/.test(await p.textContent('#fly')), await p.textContent('#fly')); await p.click('#classbox summary'); await p.waitForTimeout(300); await shot(p, 'start'); await all(p, 'start');
    for (const [w, h] of [[1920, 1080], [1280, 600], [768, 1024], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(200); const cut = await p.evaluate(() => { const m = document.getElementById('menu').getBoundingClientRect(); return [...document.querySelectorAll('#menu :is(button,input,h1,p)')].filter(e => e.offsetParent && (e.getBoundingClientRect().left < m.left - 1 || e.getBoundingClientRect().right > m.right + 1 || e.scrollWidth > e.clientWidth + 1)).map(e => e.id || e.textContent); }); check(`start: ${w} x ${h}: nothing is cut off`, !cut.length, cut); await shot(p, `start${w}`); }
    await p.click('#lang'); await p.waitForLoadState(); await p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 90000 }); check('start: and back to English', await p.evaluate(() => document.documentElement.dir !== 'rtl') && (await p.textContent('#fly')).startsWith('Lesson 6'));
    const q = await open(1366, 768, done(12)); await q.click('#licence'); await q.waitForTimeout(500); await shot(q, 'licence'); await all(q, 'licence');
  },
  walk: async () => {
    const p = await open(1280, 720, done(1)); await p.click('#enter'); await state(p, 'walk'); await p.waitForTimeout(2500); await shot(p, 'walk'); await p.keyboard.press('g'); await p.waitForTimeout(1500); await shot(p, 'arrows'); await all(p, 'walk');
  },
  board: async () => {
    const p = await open(1280, 720, done(3)); await p.click('#enter'); await state(p, 'walk'); await p.keyboard.press('m'); await state(p, 'ui'); await p.waitForTimeout(1500); await shot(p, 'lobby');
    for (const id of ['page:controllers', 'page:building', 'cal:keys']) { if (id === 'cal:keys') await p.evaluate(() => __academy.act('page:controllers')); await p.evaluate(id => __academy.act(id), id); await p.waitForTimeout(700); await shot(p, id.replace(':', '-')); } await all(p, 'board');
    // what you click is what you see, although the screen is turned around
    const hit = await p.evaluate(() => { const b = __academy.board, h = b.hits.find(q => q.id === 'close'), T = { x: 1 - (h.x + h.w / 2) / b.W, y: 1 - (h.y + h.h / 2) / b.H }; return b.pick(T); }); check('board: the buttons are where they are drawn', hit === 'close', hit);
  },
  fly: async () => {
    const p = await open(1280, 720, done(1)); await p.click('#fly'); await air(p); await shot(p, 'rings'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); await shot(p, 'pause'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    for (const n of (process.env.LESSONS ?? "1,3,5,6,7,8,9,10").split(",").map(Number)) { await p.evaluate(n => __academy.startLesson(n), n); await air(p); await shot(p, `lesson${n}`); await p.evaluate(async () => { const a = __academy; a.fm.arm(); await new Promise(r => setTimeout(r, 3500)); }); await shot(p, `lesson${n}b`); await p.evaluate(async () => { const a = __academy; for (let i = 0; i < 60 && a.fm.phase !== 'crashed'; i++) { a.fm.vel.y = -9; await new Promise(r => setTimeout(r, 50)); } await new Promise(r => setTimeout(r, 900)); }); if (n === 5) await shot(p, 'crashed'); }
    await p.evaluate(() => __academy.record(__academy.manifest.spaces.find(s => s.id === 'room1'), 'rings', true, 30, '0:30.0', true, { score: 30, crashes: 0 })); await all(p, 'fly');
  },
  seated: async () => {
    const p = await open(1280, 720, done(3)); await p.click('#fly'); await state(p, 'ui'); await p.waitForTimeout(2000); await shot(p, 'bench'); await p.evaluate(() => __academy.startLesson(11)); await state(p, 'ui'); await p.waitForTimeout(2500); await shot(p, 'code');
    const at = (id, up = true) => p.evaluate(([id, up]) => { const c = __academy.code, h = c.panel.hits.find(q => q.id === id); if (!h) return false; const x = h.x + h.w / 2, y = h.y + h.h / 2; c.press(x, y); if (up) c.release(x, y); return true; }, [id, up]);
    await at('add forward'); await at('add repeat'); await p.waitForTimeout(400); await shot(p, 'blocks'); await at('mode text'); await p.waitForTimeout(500); await p.keyboard.type('forwrd(100)'); await p.keyboard.press('Enter'); await p.waitForTimeout(500); await shot(p, 'text'); const src = await p.evaluate(() => __academy.code.text.text); check('seated: program text stays program text', /forwrd\(100\)/.test(src) && !HEB.test(src), src); await at('run'); await p.waitForTimeout(500); await shot(p, 'error'); await all(p, 'seated');
  },
  teacher: async () => {
    const p = await open(1366, 768, '', 'teacher.html?lang=he'); await p.waitForTimeout(500); await shot(p, 'teacher-new'); await p.click('text=לראות כיתה לדוגמה'); await p.waitForSelector('table'); await p.waitForTimeout(300); await shot(p, 'teacher'); await all(p, 'teacher'); const wide = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); check('teacher: fits', wide); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(200); await shot(p, 'teacher390'); check('teacher: fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
};
const queue = want.length ? want : Object.keys(tests), lane = async () => { for (let k; (k = queue.shift());) await tests[k]().catch(e => check(k, false, e.message.split('\n')[0])); };
await Promise.all([lane(), lane()]); await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
