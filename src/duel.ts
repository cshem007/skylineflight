// "Beat my 0:42": a whole gate run inside a link. No server and nobody has to be online: the link itself carries
// the city, the course, the time and the ghost.
import { DRONES } from './drones';

export interface Duel {
  world: string; drone: string; name: string; time: number;
  /** Rings: x y z, direction x y z, size. */ rows: number[][];
  splits: number[];
  /** Every 0.1 s: x y z qx qy qz qw. */ s: number[];
}
const cleanName = (s: string) => s.replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 16);

/** Numbers as few bytes: small ones take one byte, larger ones two or three. */
class Out { b: number[] = []; put(v: number) { let z = v < 0 ? -v * 2 - 1 : v * 2; while (z > 127) { this.b.push((z & 127) | 128); z = Math.floor(z / 128); } this.b.push(z); } }
class In { i = 0; constructor(private b: Uint8Array) { } get() { let z = 0, k = 1; for (;;) { if (this.i >= this.b.length || k > 2 ** 35) throw new Error('cut off'); const v = this.b[this.i++]; z += (v & 127) * k; if (v < 128) return z & 1 ? -(z + 1) / 2 : z / 2; k *= 128; } } }

const LIMIT = 1050;      // bytes for the ghost: the link stays under 1900 characters, which every chat app accepts
const Q = 60;            // turns are kept in steps of about 1 degree
function flight(s: number[], step: number) {
  const o = new Out(), n = Math.floor(s.length / 7), was = [0, 0, 0, 0, 0, 0, 0], at: number[] = []; for (let i = 0; i < n; i += step) at.push(i); if (at[at.length - 1] !== n - 1) at.push(n - 1);
  o.put(n); o.put(step);
  for (const i of at) { const a = i * 7, sign = s[a + 6] < 0 ? -1 : 1; [s[a] * 10, s[a + 1] * 10, s[a + 2] * 10, s[a + 3] * Q * sign, s[a + 4] * Q * sign, s[a + 5] * Q * sign, s[a + 6] * Q * sign].forEach((v, k) => { const r = Math.round(v); o.put(r - was[k]); was[k] = r; }); }
  return o.b;
}
/** A smooth line through four samples. */
const curve = (a: number, b: number, c: number, d: number, k: number) => b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
function unflight(o: In): number[] {
  const n = o.get(), step = o.get(); if (n < 2 || n > 6000 || step < 1 || step > 60) throw new Error('bad run');
  const at: number[] = []; for (let i = 0; i < n; i += step) at.push(i); if (at[at.length - 1] !== n - 1) at.push(n - 1);
  const was = [0, 0, 0, 0, 0, 0, 0], p = at.map(() => was.map((_, k) => was[k] += o.get())), s: number[] = [];
  const turn = p.map(v => v.slice(3));
  for (let i = 1; i < turn.length; i++) if (turn[i].reduce((d, v, k) => d + v * turn[i - 1][k], 0) < 0) turn[i] = turn[i].map(v => -v);      // the short way round
  for (let i = 0, j = 0; i < n; i++) {
    while (j < at.length - 2 && i >= at[j + 1]) j++;
    const k = (i - at[j]) / (at[j + 1] - at[j]), near = (l: number[][], d: number) => l[Math.max(0, Math.min(l.length - 1, j + d))], mix = (l: number[][], m: number) => j > 0 && at[j + 1] - at[j] === step ? curve(near(l, -1)[m], near(l, 0)[m], near(l, 1)[m], near(l, 2)[m], k) : near(l, 0)[m] + (near(l, 1)[m] - near(l, 0)[m]) * k;
    const q = [0, 1, 2, 3].map(m => mix(turn, m)), l = Math.hypot(...q) || 1;
    s.push(mix(p, 0) / 10, mix(p, 1) / 10, mix(p, 2) / 10, ...q.map(v => v / l));
  }
  return s;
}

const text64 = (b: number[]) => { let bin = ''; for (const v of b) bin += String.fromCharCode(v); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, bytes = (t: string) => new In(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
function small(s: number[]) { let step = 3, f = flight(s, step); while (f.length > LIMIT && step < 30) f = flight(s, ++step); return f; }
/** Only the path, for the board of the daily drill. */
export const packPath = (s: number[]) => text64(small(s)), unpackPath = (t: string) => unflight(bytes(t));
export function pack(d: Duel): string {
  const o = new Out(); o.put(1); o.put(Math.round(d.time * 100)); o.put(d.rows.length);
  for (const r of d.rows) { for (let k = 0; k < 3; k++) o.put(Math.round(r[k] * 20)); o.put(Math.round(Math.atan2(r[5], r[3]) * 500)); o.put(Math.round(r[6] * 50)); }
  let t = 0; for (const v of d.splits) { const c = Math.round(v * 100); o.put(c - t); t = c; }
  return [d.drone, encodeURIComponent(cleanName(d.name)), text64([...o.b, ...small(d.s)])].join('~');
}
export function unpack(world: string, text: string): Duel | null {
  try {
    const [drone, name, data] = text.split('~'); if (!DRONES.some(d => d.id === drone)) return null;
    const o = bytes(data); if (o.get() !== 1) return null;
    const time = o.get() / 100, n = o.get(); if (!(time > 0 && time < 3600) || n < 1 || n > 24) return null;
    const rows = Array.from({ length: n }, () => { const p = [o.get() / 20, o.get() / 20, o.get() / 20], a = o.get() / 500, r = o.get() / 50; if (!(r > 0.5 && r < 10)) throw new Error('bad ring'); return [...p, Math.cos(a), 0, Math.sin(a), r]; });
    let t = 0; const splits = rows.map(() => (t += o.get()) / 100);
    return { world, drone, name: cleanName(decodeURIComponent(name)) || 'Your friend', time, rows, splits, s: unflight(o) };
  } catch { return null; }
}
export const duelLink = (d: Duel) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}#city=${d.world}&duel=${pack(d)}`;
export function duelFromLink(): Duel | null { const c = /[#&]city=([a-z]+)/.exec(location.hash), m = /[#&]duel=([^&]+)/.exec(location.hash); return c && m ? unpack(c[1], m[1]) : null; }
/** The short kind of link: only a code (challenge.ts). */
export function codeInLink() { const c = /[#&]city=([a-z]+)/.exec(location.hash), m = /[#&]c=([2-9A-Z]{10})(?![0-9A-Za-z])/.exec(location.hash); return c && m ? { world: c[1], code: m[1] } : null; }
export const myName = () => { try { return localStorage.getItem('skyline.name') ?? ''; } catch { return ''; } };
export const keepName = (s: string) => { try { localStorage.setItem('skyline.name', cleanName(s)); } catch { /* private window */ } return cleanName(s); };
