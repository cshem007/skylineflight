// Makes the 56 courses of the daily drill (7 skills, 8 weeks) and checks in the real city that nothing is in the way.
// node tools/daily/courses.cjs http://localhost:5173/   (needs the dev server and Playwright) -> src/daily/courses.json
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 400, height: 240 } });
  await p.addInitScript(() => { localStorage['skyline.settings'] = '{"quality":"low"}'; localStorage['skyline.learned'] = '1'; });
  await p.goto(process.argv[2] ?? 'http://localhost:5173/'); await p.waitForFunction(() => window.__sim?.state === 'hub', null, { timeout: 90000 });
  const out = await p.evaluate(() => {
    const w = __sim.world, why = {}, no = (id, k) => { const t = why[id] ??= {}; t[k] = (t[k] ?? 0) + 1; return true; }, V = w.home.constructor, H = w.home, all = {}, bad = [];
    const rand = n => { let s = n | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    // every maker gives [right, height, forward, size, kind] from the start point; the drone starts looking forward
    const make = {
      turns(r) { const s = r() < .5 ? 1 : -1, w = 5 + r() * 2, x0 = -4 + r() * 8, st = 7.6 + r(); return Array.from({ length: 9 }, (_, i) => [x0 + s * (i % 2 ? -w : w), 3.5 + r() * .8, 12 + i * st, 2.4, 'ring']); },
      hold(r) { let x = 0, z = 12, a = 0; return Array.from({ length: 5 }, (_, i) => { if (i) { a += (r() < .5 ? -1 : 1) * (.7 + r() * .9); const d = 13 + r() * 5; x += Math.sin(a) * d; z += Math.cos(a) * d; } return [x, 4 + r() * 6, z, 0, 'hold']; }); },
      height(r) { const s = r() < .5 ? 1 : -1, R = 16 + r() * 11, a0 = -.2 + r() * .3; return Array.from({ length: 8 }, (_, i) => { const a = a0 + i * .66; return [s * (R - Math.cos(a) * R), i % 2 ? 12 + r() * 4 : 3.4 + r(), 14 + Math.sin(a) * R, 2.3, 'ring']; }); },
      land(r) { const s = r() < .5 ? 1 : -1, R = 13 + r() * 5, l = Array.from({ length: 4 }, (_, i) => { const a = i * .95; return [s * (R - Math.cos(a) * R), 4 + r() * 3, 12 + Math.sin(a) * R, 2.3, 'ring']; }); return [...l, [s * (3 + r() * 7), 0, 6 + r() * 5, 0, 'land']]; },
      film(r) { const s = r() < .5 ? 1 : -1, R = 11 + r() * 2.5, x0 = -6 + r() * 12, z0 = 26 + r() * 6, l = Array.from({ length: 7 }, (_, i) => { const a = -Math.PI / 2 + s * i * .72; return [x0 + Math.cos(a) * R, 5 + r() * .6, z0 + Math.sin(a) * R, 2.4, 'ring']; }); l.beacon = [x0, 5, z0]; return l; },
      gaps(r) { let x = 0, z = 11, a = (r() - .5) * .6; return Array.from({ length: 8 }, (_, i) => { if (i) { a += (r() - .5) * 1.1; a = Math.max(-1, Math.min(1, a)); const d = 8 + r() * 3; x += Math.sin(a) * d; z += Math.cos(a) * d; } return [x, 3 + r() * 1.8, z, 1.05, 'ring']; }); },
      all(r) { const s = r() < .5 ? 1 : -1, y = () => 3.6 + r(), k = .7 + r() * .6, m = .75 + r() * .4, j = () => (r() - .5) * 5; return [[5, y(), 12, 2.2], [-5, y(), 21, 2.2], [5, y(), 30, 2.2], [9, 11 + r() * 4, 42, 2.3], [21, 5 + r(), 48, 2.3], [30, 6, 38, 0, 'hold'], [29, 3.6, 26, 1.05], [25, 3.6, 16, 1.05], [12, 0, 9, 0, 'land']].map(q => [s * (q[0] * k + j()), q[1], q[2] * m + j(), q[3], q[4] ?? 'ring']); }
    };
    const clear = (a, c) => { const d = c.clone().sub(a), l = d.length(); d.normalize(); const side = new V(-d.z, 0, d.x).normalize(); return [0, .9, -.9].every(k => w.probe(a.clone().addScaledVector(side, k), d, l) > l - .3) && w.probe(a.clone().add(new V(0, .9, 0)), d, l) > l - .3; };
    for (const id of Object.keys(make)) for (let wk = 0; wk < 8; wk++) {
      let done = null; for (let n = 0; n < 3000 && !done; n++) {
        const l = make[id](rand(wk * 1009 + n * 77 + id.length * 13 + id.charCodeAt(0))), at = ([x, y, z]) => { const X = H.x + x, Z = H.z - z; return new V(X, w.groundAt(X, Z) + y, Z); }, pts = l.map(at);
        if (pts.some((q, i) => !(Math.abs(q.y - l[i][1] - H.y) < 1)) || l.some(([x, , z, , k]) => k === 'land' && !w.isOpenStreet(H.x + x, H.z - z, 1))) { no(id, 'open'); continue; };
        if (pts.some((q, i) => pts.some((o, j) => j > i && l[j][4] !== 'land' && o.distanceTo(q) < 6))) { no(id, 'near'); continue; };
        const line = [H.clone().add(new V(0, 3, 0)), ...pts.map((q, i) => l[i][4] === 'land' ? q.clone().add(new V(0, 1.5, 0)) : q)]; if (!line.every((q, i) => !i || clear(line[i - 1], q))) { no(id, 'way'); continue; };
        if (pts.some((q, i) => { const m = (l[i][3] || 1.8) + .5; return [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(k => w.probe(line[i + 1], new V(...k), m) < m - .01) || l[i][4] !== 'land' && q.y - w.groundAt(q.x, q.z) < m; })) { no(id, 'room'); continue; };
        let B = null; if (l.beacon) { B = at(l.beacon); if (w.probe(B, new V(0, -1, 0), 8) < 4 || pts.some(q => !clear(q, B))) { no(id, 'light'); continue; }; }
        const rows = pts.map((q, i) => { const a = line[i], c = line[i + 2] ?? line[i + 1], d = new V(c.x - a.x, 0, c.z - a.z); if (d.length() < .1) d.set(0, 0, -1); d.normalize(); return [q.x, q.y + (l[i][4] === 'land' ? .06 : 0), q.z, d.x, d.z, l[i][3]].map(v => +v.toFixed(2)); });
        if (rows.some((r, i) => l[i][4] === 'ring' && !l.beacon && (() => { const e = pts[i].clone().sub(line[i]); return (e.x * r[3] + e.z * r[4]) / Math.hypot(e.x, e.z) < .35; })())) { no(id, 'behind'); continue; };      // never a ring from behind
        let L = 0; line.forEach((q, i) => { if (i) L += q.distanceTo(line[i - 1]); });
        const extra = l.filter(k => k[4] === 'hold').length * 2.8 + l.filter(k => k[4] === 'land').length * 5, v = { turns: [5.8, 4.2, 2.6], hold: [5.5, 4, 2.5], height: [5.5, 4, 2.6], land: [6, 4.2, 2.6], film: [4, 2.6, 1.5], gaps: [4, 2.8, 1.7], all: [5.5, 3.8, 2.4] }[id];
        done = { rows, kinds: l.map(k => k[4]), ...(B ? { beacon: B.toArray().map(k => +k.toFixed(2)) } : {}), medals: v.map((k, i) => Math.round(L / k + extra * [1, 1.3, 1.8][i] + 3 + i * 2)) };
      }
      if (done) all[id + wk] = done; else bad.push(id + wk);
    }
    return { all, bad, why };
  });
  console.log(JSON.stringify(out.why)); console.log(Object.keys(out.all).length, 'courses, without a clear way:', out.bad.join(' ') || 'none');
  if (!out.bad.length) fs.writeFileSync(path.join(__dirname, '../../src/daily/courses.json'), '{\n' + Object.entries(out.all).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(',\n') + '\n}\n');
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });
