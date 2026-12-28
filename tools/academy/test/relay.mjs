// A meeting point for the tests: the few parts of a nostr relay that trystero uses, so that a test needs no public server. keep: hand the last minute to a newcomer, as most public ones do.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
export function relay(keep = true) {
  const all = new Set(), old = [], fits = (f, e) => f.some(q => (!q.kinds || q.kinds.includes(e.kind)) && (!q['#x'] || e.tags.some(t => t[0] === 'x' && q['#x'].includes(t[1])))), server = createServer((_, r) => r.end()), send = (c, m) => { const d = Buffer.from(JSON.stringify(m)), h = d.length < 126 ? Buffer.from([0x81, d.length]) : d.length < 65536 ? Buffer.from([0x81, 126, d.length >> 8, d.length & 255]) : null; if (!h || c.s.destroyed) return; c.s.write(Buffer.concat([h, d])); };
  const take = (c, m) => {
    if (m[0] === 'REQ') { c.subs.set(m[1], m.slice(2)); if (keep) for (const [t, e] of old) if (Date.now() - t < 60000 && fits(m.slice(2), e)) send(c, ['EVENT', m[1], e]); send(c, ['EOSE', m[1]]); } else if (m[0] === 'CLOSE') c.subs.delete(m[1]);
    else if (m[0] === 'EVENT') { const e = m[1]; old.push([Date.now(), e]); send(c, ['OK', e.id, true, '']); for (const o of all) for (const [id, f] of o.subs) if (fits(f, e)) send(o, ['EVENT', id, e]); }
  };
  server.on('upgrade', (q, s) => {
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const c = { s, subs: new Map() }; all.add(c); let buf = Buffer.alloc(0), text = []; s.on('error', () => { }); s.on('close', () => all.delete(c));
    s.on('data', d => { buf = Buffer.concat([buf, d]); for (;;) {
      if (buf.length < 6) return; let n = buf[1] & 127, o = 2; if (n === 126) { if (buf.length < 8) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { if (buf.length < 14) return; n = Number(buf.readBigUInt64BE(2)); o = 10; } if (buf.length < o + 4 + n) return;
      const k = buf.subarray(o, o + 4), p = Buffer.from(buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) p[i] ^= k[i & 3]; const op = buf[0] & 15, end = buf[0] & 128; buf = buf.subarray(o + 4 + n);
      if (op === 8) { s.end(); return; } if (op === 9 || op === 10) continue; text.push(p); if (end) { const t = Buffer.concat(text).toString(); text = []; try { take(c, JSON.parse(t)); } catch { /* not ours */ } } } });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ url: `ws://127.0.0.1:${server.address().port}`, count: () => all.size, close: () => { for (const c of all) c.s.destroy(); server.close(); } })));
}
