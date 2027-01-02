// Your progress, saved in this browser.
export interface Profile {
  drone: string;                 // id of the drone in your bag
  flights: number; crashes: number; secondsFlown: number;
  rings: { runs: number; completed: number; best: number | null; last: number | null };
  courses: Record<string, { runs: number; completed: number; best: number | null; text?: string; stars?: number }>;      // per room (rings) or room:mission
  pick: Record<string, string>;  // the mission you last chose in a room
  knows: string[];               // controllers you have used every stick (or key) of
  ringSize: number;              // free opening of the rings, cm
  day: number;                   // jobs of the school day you have done
  lastCrash: string | null;      // ISO time of the last crash ("drone needs a check")
}
const KEY = 'academy.profile';
const DEFAULT: Profile = { drone: 'whoop', flights: 0, crashes: 0, secondsFlown: 0, rings: { runs: 0, completed: 0, best: null, last: null }, courses: {}, pick: {}, knows: [], ringSize: 50, day: 0, lastCrash: null };
/** Openings of rings you can buy for small indoor drones: 60 and 75 cm are common, 40 and 50 are for practice. */
export const RING_SIZES = [40, 50, 60, 75];

export function loadProfile(): Profile {
  try { const raw = localStorage.getItem(KEY); if (raw) { const p = JSON.parse(raw); p.drone = ({ neo: 'pebble', avata2: 'drift' } as Record<string, string>)[p.drone] ?? p.drone; return { ...DEFAULT, ...p, rings: { ...DEFAULT.rings, ...(p.rings ?? {}) }, courses: { ...(p.courses ?? {}) }, pick: { ...(p.pick ?? {}) } }; } } catch { /* no storage */ }
  return structuredClone(DEFAULT);
}
export function saveProfile(p: Profile) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ } }
