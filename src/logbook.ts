// Pilot logbook: hours, distance, medals and rank, kept in this browser.
export type Medal = 'gold' | 'silver' | 'bronze';
export interface Log { flights: number; seconds: number; metres: number; crashes: number; topSpeed: number; xp: number; medals: Record<string, Medal>; recent: { m: string; d: string; s: number; at: number; medal?: Medal }[] }
const KEY = 'skyline.logbook', RANKS: [number, string][] = [[0, 'Cadet'], [300, 'Student pilot'], [900, 'Pilot'], [2200, 'Senior pilot'], [4500, 'Instructor'], [8000, 'Ace'], [14000, 'Chief pilot']];
const WORTH: Record<Medal, number> = { bronze: 100, silver: 220, gold: 400 };
export const MEDAL_COLOR: Record<Medal, string> = { gold: '#FFC94A', silver: '#D5DEE6', bronze: '#D98E52' };

const load = (): Log => { const z: Log = { flights: 0, seconds: 0, metres: 0, crashes: 0, topSpeed: 0, xp: 0, medals: {}, recent: [] }; try { const l: Log = { ...z, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }, was: Record<string, string> = { 'Avata 2': 'Drift', 'Mini 4 Pro': 'Wren', 'Mavic 3 Pro': 'Magpie Pro', 'Neo': 'Pebble' }; l.recent = l.recent.map(r => ({ ...r, d: was[r.d] ?? r.d })); return l; } catch { return z; } };
export const log = load();
export function rank(xp = log.xp) { let i = 0; while (i < RANKS.length - 1 && xp >= RANKS[i + 1][0]) i++; const [a, name] = RANKS[i], next = RANKS[i + 1]; return { name, next: next?.[1] ?? null, progress: next ? (xp - a) / (next[0] - a) : 1, left: next ? next[0] - xp : 0 }; }

/** Book a flight. XP: 1 per 6 s in the air, 20 for a finished mission, plus the medal the first time you earn it (or an upgrade). Returns XP gained. */
export function book(f: { mission: string; drone: string; seconds: number; metres: number; top: number; crashed: boolean; success: boolean; medal?: Medal | null }) {
  if (f.seconds < 3) return 0;
  const had = log.medals[f.mission], gain = f.medal ? Math.max(0, WORTH[f.medal] - (had ? WORTH[had] : 0)) : 0, xp = Math.round(f.seconds / 6) + (f.success ? 20 : 0) + gain;
  log.flights++; log.seconds += f.seconds; log.metres += f.metres; if (f.crashed) log.crashes++; log.topSpeed = Math.max(log.topSpeed, f.top); log.xp += xp; if (gain && f.medal) log.medals[f.mission] = f.medal;
  log.recent = [{ m: f.mission, d: f.drone, s: Math.round(f.seconds), at: Date.now(), ...(f.medal ? { medal: f.medal } : {}) }, ...log.recent].slice(0, 12);
  try { localStorage.setItem(KEY, JSON.stringify(log)); } catch { /* storage blocked: this session only */ }
  return xp;
}
