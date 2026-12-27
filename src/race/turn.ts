/** The Worker that hands out temporary passwords for the TURN relay (tools/turn). Empty = direct connections only. */
const TURN_URL = '';

interface Relay { urls: string[]; username: string; credential: string }
let got: { at: number; list: Relay[] } | null = null;
const url = () => { try { return localStorage.getItem('skyline.turn') || TURN_URL; } catch { return TURN_URL; } };      // (the automated checks bring their own)

/** The way round for two devices whose networks do not let them connect directly. No answer in time: play without it. */
export async function relays(): Promise<Relay[]> {
  const from = url(); if (!from) return []; if (got && Date.now() - got.at < 4 * 3600e3) return got.list;
  try {
    const r = await fetch(from, { signal: AbortSignal.timeout(4000), credentials: 'omit' }); if (!r.ok) throw new Error(String(r.status));
    const all = ((await r.json()) as { iceServers?: Partial<Relay>[] }).iceServers, list: Relay[] = [];
    for (const s of Array.isArray(all) ? all : []) {
      if (typeof s.username !== 'string' || typeof s.credential !== 'string') continue;
      const u = [s.urls ?? []].flat().filter(x => typeof x === 'string' && /^turns?:/.test(x));
      // three doors are enough (browsers get slow with more): fast UDP, plain TCP, and the one that looks like a normal secure website
      const pick = [u.find(x => /^turn:.*udp/.test(x)), u.find(x => /^turn:.*:80\?.*tcp/.test(x)) ?? u.find(x => /^turn:.*tcp/.test(x)), u.find(x => /^turns:.*:443/.test(x))].filter((x): x is string => !!x);
      if (pick.length) list.push({ urls: pick, username: s.username, credential: s.credential });
    }
    if (list.length) got = { at: Date.now(), list }; return list;
  } catch (e) { console.warn('no relay:', e); return []; }
}
