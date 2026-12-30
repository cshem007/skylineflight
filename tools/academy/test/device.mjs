// Which version does each device get? Needs playwright and a running dev server.   node tools/academy/test/device.mjs [base url]
// Every row is what a real browser says about itself; the Academy and the city sim must both understand it.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'), base = process.argv[2] ?? 'http://localhost:5199';
const K = 'AppleWebKit/537.36 (KHTML, like Gecko)', S = 'Safari/537.36';
const list = [      // name, expected, user agent, platform, touch points, hover, pointer, screen
  ['Android phone', 'phone', `Mozilla/5.0 (Linux; Android 10; K) ${K} Chrome/138.0.0.0 Mobile ${S}`, 'Linux armv81', 5, 'none', 'coarse', [412, 915]],
  ['Samsung phone that claims to have a mouse', 'phone', `Mozilla/5.0 (Linux; Android 14; SM-S918B) ${K} SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile ${S}`, 'Linux armv81', 5, 'hover', 'coarse', [384, 854]],
  ['phone with a pen', 'phone', `Mozilla/5.0 (Linux; Android 14; SM-S928B) ${K} Chrome/138.0.0.0 Mobile ${S}`, 'Linux armv81', 10, 'hover', 'fine', [384, 832]],
  ['Android phone, "desktop site"', 'phone', `Mozilla/5.0 (X11; Linux x86_64) ${K} Chrome/138.0.0.0 ${S}`, 'Linux armv81', 5, 'hover', 'coarse', [412, 915]],
  ['iPhone', 'phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', 'iPhone', 5, 'none', 'coarse', [390, 844]],
  ['iPad (calls itself a Mac)', 'phone', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', 'MacIntel', 5, 'none', 'coarse', [820, 1180]],
  ['Android tablet with a mouse', 'computer', `Mozilla/5.0 (Linux; Android 14; SM-X910) ${K} Chrome/138.0.0.0 ${S}`, 'Linux armv81', 10, 'hover', 'fine', [900, 1440]],
  ['Windows laptop', 'computer', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${K} Chrome/138.0.0.0 ${S}`, 'Win32', 0, 'hover', 'fine', [1536, 864]],
  ['Windows laptop with a touch screen', 'computer', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${K} Chrome/138.0.0.0 ${S}`, 'Win32', 10, 'hover', 'fine', [1536, 864]],
  ['MacBook', 'computer', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${K} Chrome/138.0.0.0 ${S}`, 'MacIntel', 0, 'hover', 'fine', [1440, 900]],
  ['Chromebook with a touch screen', 'computer', `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${K} Chrome/138.0.0.0 ${S}`, 'Linux x86_64', 10, 'hover', 'fine', [1366, 768]],
  ['Quest 3', 'quest', `Mozilla/5.0 (X11; Linux x86_64; Quest 3) ${K} OculusBrowser/40.2.0.10.61 Chrome/138.0.7204.235 VR ${S}`, 'Linux armv81', 5, 'none', 'coarse', [1024, 640]],
  ['Quest 3S, mobile site', 'quest', `Mozilla/5.0 (Linux; Android 14; Quest 3S) ${K} OculusBrowser/40.2.0.10.61 Chrome/138.0.7204.235 Mobile VR ${S}`, 'Linux armv81', 5, 'hover', 'fine', [1024, 640]]
];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let failed = 0;
const check = (n, ok, i = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n} ${i}`); if (!ok) failed++; };
async function page([, , userAgent, platform, points, hover, pointer, [width, height]]) {
  const c = await browser.newContext({ userAgent, viewport: { width, height }, screen: { width, height } });
  await c.addInitScript(([platform, points, hover, pointer]) => {
    Object.defineProperty(navigator, 'platform', { get: () => platform }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => points });
    const real = matchMedia.bind(window); window.matchMedia = q => { const m = real(q), h = /\(hover: (\w+)\)/.exec(q), p = /\(pointer: (\w+)\)/.exec(q); return h || p ? { matches: (!h || h[1] === hover) && (!p || p[1] === pointer), media: q, addEventListener() {}, removeEventListener() {} } : m; };
  }, [platform, points, hover, pointer]); const p = await c.newPage(); p.on('pageerror', e => check('page error', false, e.message)); return p;
}
const ready = p => p.waitForFunction(() => document.getElementById('device'), null, { timeout: 60000 }), sees = p => p.evaluate(() => ({ device: document.getElementById('device').dataset.device, text: document.getElementById('device').textContent, thumbs: !!__academy.input.touch, note: !!document.getElementById('part') }));
const queue = [...list], lane = async () => { for (let d; (d = queue.shift());) try {
  const p = await page(d); await p.goto(`${base}/academy.html`); await ready(p); const a = await sees(p); check(d[0], a.device === d[1] && a.thumbs === (d[1] === 'phone') && a.note === a.thumbs && /Use the/.test(a.text) === /iPad|tablet|touch screen/.test(d[0]), a.text);
  await p.goto(`${base}/`, { waitUntil: 'load' }); await p.waitForTimeout(1500); const city = await p.evaluate(() => document.documentElement.classList.contains('touch')); check(`${d[0]}: the city sim agrees`, city === (d[1] === 'phone')); await p.context().close();
} catch (e) { check(d[0], false, e.message.split('\n')[0]); } };
await Promise.all([lane(), lane(), lane()]);
{ const p = await page(list.find(d => /touch screen/.test(d[0]))); await p.goto(`${base}/academy.html`); await ready(p); await p.click('#device a'); await p.waitForFunction(() => document.getElementById('device')?.dataset.device === 'phone', null, { timeout: 60000 }); const a = await sees(p); check('switch to the phone version by hand', a.thumbs, a.text); await p.goto(`${base}/academy.html`); await ready(p); check('the choice stays while the tab is open', (await sees(p)).device === 'phone'); await p.click('#device a'); await p.waitForFunction(() => document.getElementById('device')?.dataset.device === 'computer', null, { timeout: 60000 }); check('and back', !(await sees(p)).thumbs); }
await browser.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
