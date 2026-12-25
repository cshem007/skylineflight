// Your progress, saved in this browser.
export interface Profile {
  drone: string;                 // id of the drone in your bag
  flights: number; crashes: number; secondsFlown: number;
  rings: { runs: number; completed: number; best: number | null; last: number | null };
  lastCrash: string | null;      // ISO time of the last crash ("drone needs a check")
}
const KEY = 'academy.profile';
const DEFAULT: Profile = { drone: 'whoop', flights: 0, crashes: 0, secondsFlown: 0, rings: { runs: 0, completed: 0, best: null, last: null }, lastCrash: null };

export function loadProfile(): Profile {
  try { const raw = localStorage.getItem(KEY); if (raw) { const p = JSON.parse(raw); p.drone = ({ neo: 'pebble', avata2: 'drift' } as Record<string, string>)[p.drone] ?? p.drone; return { ...DEFAULT, ...p, rings: { ...DEFAULT.rings, ...(p.rings ?? {}) } }; } } catch { /* no storage */ }
  return structuredClone(DEFAULT);
}
export function saveProfile(p: Profile) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ } }
