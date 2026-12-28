import { LESSONS, keyOf } from '../course';
import { cleanName, loadProfile, starsOf, type Pilot, type Profile } from '../profile';

// What a student's computer tells the teacher: a name, stars and best results. Nothing else leaves the computer.
// Everything that comes in is checked here, so that the teacher's page can trust it.

export interface Results {
  /** Made up by the student's browser, so that two students with one name stay two students. */ id: string;
  name: string; stars: number[]; best: string[]; /** Failed runs in a row, per lesson. */ fails: number[];
  flights: number; crashes: number; /** In the air. */ seconds: number; /** What the student does now ('' = not flying now). */ now: string; help: boolean;
}
const N = LESSONS.length;
/** This browser's own number: with the pilot's id it tells the students of a class apart. */
export function browserId() { try { let v = localStorage.getItem('academy.browser'); if (!v) { v = [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 10); localStorage.setItem('academy.browser', v); } return v; } catch { return 'private'; } }
export function snapshot(p: Pilot, f: Profile = loadProfile(p.id), now = '', help = false): Results {
  const c = LESSONS.map(l => f.courses[keyOf(l)]);
  return { id: `${browserId()}-${p.id || '0'}`, name: p.name || 'No name', stars: starsOf(f), best: c.map(q => q && q.best !== null ? (q.text ?? q.best.toFixed(1)).slice(0, 24) : ''), fails: c.map(q => Math.min(99, q?.fails ?? 0)), flights: f.flights, crashes: f.crashes, seconds: Math.round(f.secondsFlown), now, help };
}
const int = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0;
const text = (v: unknown, max: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, max) : '';
/** Results from outside, made safe; null when it is not a result at all. */
export function clean(v: unknown): Results | null {
  if (!v || typeof v !== 'object') return null; const o = v as Record<string, unknown>, id = text(o.id, 40), name = cleanName(o.name), list = (a: unknown) => Array.isArray(a) ? a : [];
  if (!/^[\w-]{3,40}$/.test(id) || !name || !Array.isArray(o.stars)) return null; const at = <T>(a: unknown, f: (x: unknown) => T) => { const l = list(a); return Array.from({ length: N }, (_, i) => f(l[i])); };
  return { id, name, stars: at(o.stars, x => int(x, 3)), best: at(o.best, x => text(x, 24)), fails: at(o.fails, x => int(x, 99)), flights: int(o.flights, 1e6), crashes: int(o.crashes, 1e6), seconds: int(o.seconds, 1e8), now: text(o.now, 40), help: o.help === true };
}

/* ---------- results as text: for a school whose network keeps the computers apart ---------- */
const HEAD = 'DRONE1-';
export function pack(r: Results) { const { now: _n, help: _h, ...rest } = r, b = new TextEncoder().encode(JSON.stringify(rest)); let s = ''; for (const c of b) s += String.fromCharCode(c); return HEAD + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
/** Every result in a piece of text (a whole mail, or one code after the other). */
export function unpack(t: string): Results[] {
  const out: Results[] = []; for (const m of t.slice(0, 2e6).matchAll(/DRONE1-([\w-]{20,6000})/g)) { try { const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), r = clean(JSON.parse(new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0))))); if (r) out.push({ ...r, now: '', help: false }); } catch { /* cut off or changed on the way: not a result */ } } return out;
}
