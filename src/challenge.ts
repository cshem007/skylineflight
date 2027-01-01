// A short link for a challenge. The flight itself is too big for a link (1900 characters), so it waits, locked, on the public
// boards the daily drill uses. The link only holds the code: it says where to look and it is the key. Nobody else can read it.
import { ask, publish, relays } from './daily/board';
import { pack, unpack, type Duel } from './duel';

const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', LEN = 10, KIND = 30078, KEEP = 90 * 86400;
const hex = (b: Uint8Array) => Array.from(b, v => v.toString(16).padStart(2, '0')).join(''), to64 = (b: Uint8Array) => { let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); }, from64 = (t: string) => Uint8Array.from(atob(t), c => c.charCodeAt(0));
/** What the code opens: the place on the board and the key. Slow on purpose, so that guessing codes does not pay. */
async function open(code: string) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('upsyfly-challenge'), iterations: 200000 }, base, 384));
  return { place: `upsyfly-c-${hex(b.slice(32, 48))}`, key: await crypto.subtle.importKey('raw', b.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
/** Puts the challenge on the boards. The short link, or null when fewer than two of them took it: then the long link is the safe one. */
export async function shortLink(d: Duel): Promise<string | null> {
  try {
    const code = Array.from({ length: LEN }, () => { for (;;) { const v = crypto.getRandomValues(new Uint8Array(1))[0]; if (v < 248) return ABC[v % 31]; } }).join('');
    const { place, key } = await open(code), iv = crypto.getRandomValues(new Uint8Array(12)), box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(pack(d))));
    // signed with a key that is thrown away: nothing ties it to your daily drills
    const n = await publish(crypto.getRandomValues(new Uint8Array(32)), KIND, [['d', place], ['expiration', String(Math.floor(Date.now() / 1000) + KEEP)]], `${to64(iv)}.${to64(box)}`, 5000);
    return n >= Math.min(2, relays().length) ? `${location.origin}${location.pathname.replace(/[^/]*$/, '')}#city=${d.world}&c=${code}` : null;
  } catch { return null; }
}
/** The challenge behind a code. 'gone' = the boards answered but do not have it, null = no board answered. */
export async function fetchDuel(world: string, code: string): Promise<Duel | 'gone' | null> {
  const { place, key } = await open(code), seen = new Set<string>(), tries: Promise<void>[] = [];
  return new Promise(res => {
    void ask(['REQ', 'c', { kinds: [KIND], '#d': [place], limit: 20 }], m => {
      if (m[0] === 'EVENT') {
        const e = m[2] as { id: string; content: string }; if (typeof e?.content !== 'string' || e.content.length > 6000 || seen.has(e.id) || seen.size > 60) return false; seen.add(e.id);
        tries.push((async () => { try { const [iv, box] = e.content.split('.').map(from64), d = unpack(world, new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, box))); if (d) res(d); } catch { /* somebody else's note */ } })());
      }
      return m[0] === 'EOSE' || m[0] === 'CLOSED';
    }).then(async n => { await Promise.all(tries); res(n ? 'gone' : null); });
  });
}
