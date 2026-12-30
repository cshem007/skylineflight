import type { Kind } from './room';

// One to three stars for a finished run. One star is for getting there; the other two are for doing it well.

/** What a run is judged by. */
export interface Run { /** What the mission counts: seconds, points or right answers. */ score: number; crashes?: number; /** Length of the ring course, metres, and the opening of its rings, cm. */ course?: number; ring?: number }
/** Seconds for three stars and for two. */
const TIMES: Partial<Record<Kind, [number, number]>> = { lasers: [30, 60], rescue: [60, 110], delivery: [90, 150], sort: [80, 150], build: [90, 160] };
/** Missions with a program or a workbench have their own steps instead. */
const NONE: Kind[] = ['code', 'bench'];
const times = (k: Kind, r: Run): [number, number] | null => k === 'rings' ? [Math.round(r.course! * 2.2 + 8), Math.round(r.course! * 4 + 15)] : TIMES[k] ?? null;
const s = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

export function starsFor(k: Kind, r: Run): number | null {
  if (NONE.includes(k)) return null;
  const t = times(k, r), wide = (r.ring ?? 50) > 60;      // very wide rings make it easy: two stars at most
  if (t) return Math.min(wide ? 2 : 3, r.score <= t[0] ? 3 : r.score <= t[1] ? 2 : 1);
  if (k === 'learn') return !r.crashes ? 3 : r.crashes <= 2 ? 2 : 1;
  if (k === 'trivia') return r.score >= 5 ? 3 : 2;
  return r.score >= 85 ? 3 : r.score >= 72 ? 2 : 1;      // the shot, in points
}
/** What the next star takes, for the result card. */
export function nextStar(k: Kind, r: Run): string | null {
  const got = starsFor(k, r); if (got === null || got >= 3) return null; const t = times(k, r);
  if (t) return got === 2 && r.score <= t[0] ? 'rings of 60 cm or less' : `under ${s(t[got === 2 ? 0 : 1])}`;
  return k === 'learn' ? got === 2 ? 'no crash' : 'two crashes or less' : k === 'trivia' ? '5 of 5 right' : `${got === 2 ? 85 : 72} points`;
}
export const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
