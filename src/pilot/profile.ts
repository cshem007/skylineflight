import { LESSONS, keyOf, type Stars } from './course';

// Your progress, saved in this browser. A school computer is shared, so there can be several pilots on it, each with their own.
export interface Course { runs: number; completed: number; best: number | null; text?: string; /** 1 to 3, the most this pilot ever got. */ stars?: number; /** Failed runs since the last good one. */ fails?: number }
export interface Profile {
  drone: string;                 // id of the drone in your bag
  flights: number; crashes: number; secondsFlown: number;
  rings: { runs: number; completed: number; best: number | null; last: number | null };
  courses: Record<string, Course>;      // per room (rings) or room:mission
  pick: Record<string, string>;  // the mission you last chose in a room
  ringSize: number;              // free opening of the rings, cm
  ghost: boolean;                // fly against your best run
  lastCrash: string | null;      // ISO time of the last crash ("drone needs a check")
}
const DEFAULT: Profile = { drone: 'whoop', flights: 0, crashes: 0, secondsFlown: 0, rings: { runs: 0, completed: 0, best: null, last: null }, courses: {}, pick: {}, ringSize: 50, ghost: true, lastCrash: null };
/** Openings of rings you can buy for small indoor drones: 60 and 75 cm are common, 40 and 50 are for practice. */
export const RING_SIZES = [40, 50, 60, 75];

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };

/* ---------- who flies on this computer ---------- */
/** id '' = the first pilot: keeps everything that was saved before there were names. */
export interface Pilot { id: string; name: string }
const LIST = 'academy.pilots', NOW = 'academy.pilot';
export const cleanName = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
export function pilots(): Pilot[] { try { const l = JSON.parse(get(LIST) ?? '[]') as Pilot[]; return Array.isArray(l) ? l.filter(p => typeof p?.id === 'string' && cleanName(p.name)).map(p => ({ id: p.id, name: cleanName(p.name) })) : []; } catch { return []; } }
let current: Pilot = (() => { const id = get(NOW) ?? ''; return pilots().find(p => p.id === id) ?? pilots().find(p => p.id === '') ?? { id: '', name: '' }; })();
export const pilot = () => current;
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
/** Sign in by name: the same name is the same pilot. Returns true when somebody else sits down. */
export function signIn(name: string) {
  const n = cleanName(name); if (!n || same(n, current.name)) return false; const l = pilots(), was = current.id;
  let p = l.find(q => same(q.name, n)); if (!p) { p = { id: l.length ? Math.random().toString(36).slice(2, 10) : '', name: n }; l.push(p); put(LIST, JSON.stringify(l)); }
  current = p; put(NOW, p.id); return p.id !== was;
}
/** Take a pilot and everything they saved off this computer. */
export function removePilot(id: string) {
  put(LIST, JSON.stringify(pilots().filter(p => p.id !== id)));
  try { for (const k of Object.keys(localStorage).filter(k => k.startsWith('pilot:')).map(k => k.slice(6))) if (id ? k.endsWith(`.${id}`) || k.includes(`.${id}.`) : ['academy.profile', 'academy.code'].includes(k) || k.startsWith('academy.ghost.-.')) localStorage.removeItem(k); } catch { /* storage blocked */ }
  if (current.id === id) { current = pilots()[0] ?? { id: '', name: '' }; put(NOW, current.id); }
}
/** The name something is saved under, for the pilot who flies now. */
export const mine = (key: string, id = current.id) => id ? `${key}.${id}` : key;

export function loadProfile(id = current.id): Profile {
  try { const raw = get(mine('academy.profile', id)); if (raw) { const p = JSON.parse(raw); p.drone = ({ neo: 'pebble', avata2: 'drift' } as Record<string, string>)[p.drone] ?? p.drone; return { ...DEFAULT, ...p, rings: { ...DEFAULT.rings, ...(p.rings ?? {}) }, courses: { ...(p.courses ?? {}) }, pick: { ...(p.pick ?? {}) } }; } } catch { /* broken: start fresh */ }
  return structuredClone(DEFAULT);
}
export function saveProfile(p: Profile) { put(mine('academy.profile'), JSON.stringify(p)); }

/** Stars per lesson. Runs from before there were stars are rated by their best result. */
export function starsOf(p: Profile): Stars {
  return LESSONS.map(l => { const c = p.courses[keyOf(l)]; if (!c) return 0; if (c.stars) return c.stars; if (!c.completed || c.best === null) return 0; return l.kind === 'learn' || l.kind === 'bench' ? 1 : l.rate({ score: c.best, ring: 75 }); });
}
