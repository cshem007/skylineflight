import type * as THREE from 'three';
import { schnorr } from '@noble/secp256k1';
import { genuine } from './drill';
import { save, store, type Run } from './skills';

// The shared board of the daily drill, without a server of our own: every best flight is a small signed note on public
// Nostr relays (the same kind the race rooms meet on). Nobody types a name, so there is nothing to moderate and nothing
// personal in it. The whole flight is in the note: every device checks it, and anybody can race its ghost.
const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom'], KIND = 30078, KEEP = 14 * 86400;
export interface Entry { id: string; name: string; me: boolean; run: Run }

const hex = (b: Uint8Array) => Array.from(b, v => v.toString(16).padStart(2, '0')).join(''), unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], v => parseInt(v, 16));
const LOOKS = ['Amber', 'Bright', 'Calm', 'Coral', 'Cosmic', 'Crimson', 'Dawn', 'Electric', 'Frosty', 'Golden', 'Happy', 'Indigo', 'Jade', 'Lucky', 'Misty', 'Neon', 'Polar', 'Quiet', 'Rapid', 'Silver', 'Solar', 'Steady', 'Sunny', 'Velvet'];
const BIRDS = ['Albatross', 'Condor', 'Crane', 'Eagle', 'Falcon', 'Finch', 'Gull', 'Harrier', 'Hawk', 'Heron', 'Ibis', 'Jay', 'Kestrel', 'Kite', 'Lark', 'Martin', 'Osprey', 'Owl', 'Puffin', 'Raven', 'Robin', 'Sparrow', 'Swallow', 'Swift'];
/** The pilot name that belongs to a key: "Golden Kestrel 42". */
export const pilotName = (id: string) => { const n = (i: number) => parseInt(id.slice(i, i + 6), 16); return `${LOOKS[n(0) % LOOKS.length]} ${BIRDS[n(6) % BIRDS.length]} ${10 + n(12) % 90}`; };
function secret() { if (!/^[0-9a-f]{64}$/.test(store.key ?? '')) { store.key = hex(crypto.getRandomValues(new Uint8Array(32))); save(); } return unhex(store.key!); }
let me = ''; export const myId = () => me ||= hex(schnorr.getPublicKey(secret()));

export const relays = () => { let own = ''; try { own = localStorage.getItem('skyline.relays') ?? ''; } catch { /* private window */ } return own ? own.split(',') : RELAYS; };      // the automated checks use their own
const topic = (day: number) => `skylinefpv-drill-${day}`;
type Msg = [string, ...unknown[]];
/** Asks every relay the same thing and hands over the answers. A relay that refuses is tried again (they often do that for a
 *  moment); once one has finished, the others get a little longer and then we go on. Resolves with how many answered. */
export function ask(msg: Msg, on: (m: Msg) => boolean, ms = 9000): Promise<number> {
  return new Promise(res => {
    const urls = relays(), open = new Set<WebSocket>(); let left = urls.length, good = 0, over = false, soon = 0;
    const stop = () => { if (over) return; over = true; clearTimeout(limit); clearTimeout(soon); for (const w of open) try { w.close(); } catch { /* never opened */ } res(good); }, limit = window.setTimeout(stop, ms);
    const go = (url: string, turn: number) => {
      if (over) return; let ws: WebSocket, ended = false; const end = (ok: boolean) => { if (ended) return; ended = true; open.delete(ws); try { ws?.close(); } catch { /* never opened */ } if (!ok && turn < 4) { setTimeout(() => go(url, turn + 1), 400 * turn); return; } if (ok) { good++; soon ||= window.setTimeout(stop, 1500); } if (!--left) stop(); };
      try { ws = new WebSocket(url); } catch { end(false); return; } open.add(ws);
      ws.onopen = () => ws.send(JSON.stringify(msg)); ws.onerror = ws.onclose = () => end(false);
      ws.onmessage = e => { if (over) return; try { const m = JSON.parse(e.data as string) as Msg; if (on(m)) end(m[0] === 'EOSE' || m[0] === 'OK' && m[2] === true); } catch { /* not for us */ } };
    };
    for (const u of urls) go(u, 1);
  });
}

/** The board of one day, fastest first. null = no relay answered. */
export async function board(day: number, home: THREE.Vector3): Promise<Entry[] | null> {
  const best = new Map<string, Run>(), seen = new Set<string>(), tag = topic(day);
  const n = await ask(['REQ', 'drill', { kinds: [KIND], '#d': [tag], limit: 500 }], m => {
    if (m[0] === 'EVENT') {
      const e = m[2] as { id: string; kind: number; pubkey: string; content: string; tags: string[][] };
      if (seen.has(e.id) || seen.size > 2000 || e.kind !== KIND || !/^[0-9a-f]{64}$/.test(e.pubkey) || e.content.length > 4000 || !e.tags.some(t => t[0] === 'd' && t[1] === tag)) return false; seen.add(e.id);
      const run = JSON.parse(e.content) as Run, was = best.get(e.pubkey); if ((!was || run.t < was.t) && genuine(day, run, home)) best.set(e.pubkey, { t: +run.t, s: run.s.map(Number), r: run.r });
    }
    return m[0] === 'EOSE' || m[0] === 'CLOSED';
  });
  return n || best.size ? [...best].map(([id, run]) => ({ id, name: pilotName(id), me: id === myId(), run })).sort((a, b) => a.run.t - b.run.t) : null;
}
/** Puts a flight on the board (it replaces your earlier one of that day). False when no relay took it. */
export async function post(day: number, run: Run): Promise<boolean> {
  return await publish(secret(), KIND, [['d', topic(day)], ['expiration', String(Math.floor(Date.now() / 1000) + KEEP)]], JSON.stringify({ t: run.t, s: run.s, r: run.r })) > 0;
}
/** Signs a note and hands it to every relay. Resolves with how many took it. */
export async function publish(key: Uint8Array, kind: number, tags: string[][], content: string, ms?: number): Promise<number> {
  const at = Math.floor(Date.now() / 1000), pubkey = hex(schnorr.getPublicKey(key)), id = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([0, pubkey, at, kind, tags, content])))), sig = hex(await schnorr.signAsync(id, key));
  return ask(['EVENT', { id: hex(id), pubkey, created_at: at, kind, tags, content, sig }], m => m[0] === 'OK', ms);
}
/** Asks the relays to remove every flight this device put on the board (they drop out by themselves after two weeks). Resolves with how many said yes, null = there was nothing to remove. */
export async function takeBack(day: number): Promise<number | null> {
  if (!store.key) return null; const at = myId();
  return publish(secret(), 5, Array.from({ length: 16 }, (_, i) => ['a', `${KIND}:${at}:${topic(day - i)}`]), '', 6000);
}
