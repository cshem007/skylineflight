import type { Medal } from '../logbook';

/** One skill for every day of the week. The course changes every week, for eight weeks. */
export interface Skill { id: string; name: string; /** What to do. */ how: string; /** Why a real pilot needs it. */ why: string }
export type Kind = 'ring' | 'hold' | 'land';
/** x y z, direction x z, size, kind. */
export interface Course { rows: number[][]; kinds: Kind[]; /** The thing to film. */ beacon?: number[]; /** Gold, silver, bronze in seconds. */ medals: [number, number, number] }

export const SKILLS: Skill[] = [      // Sunday first, like Date.getUTCDay()
  { id: 'all', name: 'Everything', how: 'Turns, climbs, one stop, two small rings and a landing.', why: 'On a real job you need all of it in one battery.' },
  { id: 'turns', name: 'Smooth turns', how: 'Weave through the rings without stopping.', why: 'Smooth turns make smooth video, and they save battery.' },
  { id: 'hold', name: 'Stop and hold', how: 'Stop inside each ball and stay still for 2 seconds.', why: 'Stopping exactly where you want keeps you off the wall.' },
  { id: 'height', name: 'Height control', how: 'Low ring, high ring, low ring. Go forward and up at the same time.', why: 'Most beginners climb first and fly second. Doing both looks calm and keeps you clear of trees.' },
  { id: 'land', name: 'Exact landing', how: 'Fly the rings, then land on the green circle.', why: 'The place to land is often as small as a doormat.' },
  { id: 'film', name: 'Keep it in the picture', how: 'Fly around the yellow light and keep the camera on it. A ring only counts while you look at the light.', why: 'Circling a subject is the best known drone shot. You fly sideways and turn at the same time.' },
  { id: 'gaps', name: 'Small gaps', how: 'The rings are only a bit wider than a door. Slow is fine.', why: 'Line up first, then go. That is how you get through a window without a scratch.' }
];
const DAY = 86400000, DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DRILL_DRONE = 'drift', WEEKS = 8;
/** Days since 1970 in UTC: the same drill for the whole world at the same moment. */
export const today = (at = Date.now()) => Math.floor(at / DAY);
const weekday = (day: number) => (day + 4) % 7;      // 1 January 1970 was a Thursday
export const skillOf = (day: number) => SKILLS[weekday(day)];
export const courseKey = (day: number) => `${skillOf(day).id}${Math.floor((day + 4) / 7) % WEEKS}`;
export const dayLetter = (day: number) => DAYS[weekday(day)];
export function nextIn(at = Date.now()) { const m = Math.ceil((DAY - at % DAY) / 60000), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min`; }

/* ---------- what this device remembers ---------- */
/** A flight: seconds, seconds at every ring, and the path (packed). */
export interface Run { t: number; s: number[]; r: string }
interface Store { /** Secret half of the pilot name. */ key?: string; /** Said yes to the public board. */ ok?: boolean; days: Record<string, { t: number; m?: Medal | null }>; run?: Run & { day: number } }
const KEY = 'skyline.daily';
export const store: Store = (() => { try { return { days: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { days: {} }; } })();
export function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private window: this visit only */ } }
export const mine = (day: number) => store.days[day] ?? null;
export const myRun = (day: number): Run | null => store.run?.day === day ? store.run : null;
/** Keeps the best flight of the day. True when this one is it. */
export function keep(day: number, run: Run, m: Medal | null) {
  const was = mine(day); if (was && was.t <= run.t) return false;
  store.days[day] = { t: run.t, m }; store.run = { ...run, day }; for (const d of Object.keys(store.days)) if (+d < day - 60) delete store.days[d]; save(); return true;
}
/** Days in a row, today included once it is flown. */
export function streak(day: number) { let n = 0, d = mine(day) ? day : day - 1; while (mine(d)) { n++; d--; } return n; }
