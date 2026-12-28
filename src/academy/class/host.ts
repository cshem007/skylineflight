import type { JsonValue, MessageAction, Room, UserIdentity } from 'trystero';
import { clean, type Results } from './results';
import { codeOf, open } from './room';

// The teacher's side of a class. Everything is kept in this browser: the class, its key and the results.

/** One student. at: when the last results came in (ms). */
export interface Student extends Results { at: number }
export interface Klass { code: string; name: string; /** The key that makes the code yours. */ key: string; students: Student[] }
type Msg = { [x: string]: JsonValue };
const KEY = 'academy.teacher', MOST = 120;

export function classes(): Klass[] { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Klass[]; return Array.isArray(l) ? l.filter(k => k?.code && k.key).map(k => ({ code: String(k.code), key: String(k.key), name: String(k.name ?? 'My class').slice(0, 40), students: (Array.isArray(k.students) ? k.students : []).flatMap(s => { const r = clean(s); return r ? [{ ...r, now: '', help: false, at: Number(s.at) || 0 }] : []; }) })) : []; } catch { return []; } }
/** False: the browser does not let us save. */
export function keep(l: Klass[]) { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch { return false; } }
export async function newClass(name: string): Promise<Klass> { const { createUserIdentity, exportUserIdentity } = await import('trystero'), id = await createUserIdentity(); return { code: await codeOf(id.userId), name: name.trim().slice(0, 40) || 'My class', key: exportUserIdentity(id), students: [] }; }

export class ClassHost {
  status: 'opening' | 'open' | 'error' = 'opening'; /** peer → student id */ private here = new Map<string, string>(); private sent = new Map<string, number[]>(); private away = new Set<string>(); private room: Room | null = null; private msg: MessageAction<Msg> | null = null; private over = false;
  constructor(public klass: Klass, private changed: () => void, private saved: () => void) { void this.start(); }
  online(id: string) { return [...this.here.values()].includes(id); }
  private async start() {
    try {
      const { importUserIdentity } = await import('trystero'), id: UserIdentity = await importUserIdentity(this.klass.key), room = await open(this.klass.code, id); if (this.over) { void room.leave(); return; }
      this.room = room; this.msg = room.makeAction<Msg>('c'); room.onError(e => { console.warn('class:', e.code, e.message); });
      this.msg.onMessage((m, c) => { if (m?.k === 'r') this.take(m.r, c.peerId); });
      room.onPeerLeave(({ peerId }) => { const s = this.here.get(peerId); this.here.delete(peerId); this.sent.delete(peerId); if (s && !this.online(s)) this.put(s, q => ({ ...q, now: '', help: false })); this.changed(); });
      this.status = 'open'; this.changed();
    } catch (e) { console.warn('class: could not open', e); this.status = 'error'; this.changed(); }
  }
  private put(id: string, f: (s: Student) => Student) { this.klass.students = this.klass.students.map(s => s.id === id ? f(s) : s); }
  private take(v: unknown, peer: string) {
    const t = Date.now(), l = (this.sent.get(peer) ?? []).filter(q => t - q < 10000); if (l.length > 30) return; l.push(t); this.sent.set(peer, l);      // a computer that floods the page is ignored
    const r = clean(v); if (!r || this.away.has(r.id)) return; const was = this.here.get(peer); this.here.set(peer, r.id); if (was && was !== r.id && !this.online(was)) this.put(was, q => ({ ...q, now: '', help: false }));      // somebody else sat down at that computer
    this.add(r);
  }
  /** Results of one student, from the class or from a pasted code. False: the class is full. */
  add(r: Results) { const s: Student = { ...r, at: Date.now() }, k = this.klass; if (k.students.some(q => q.id === r.id)) this.put(r.id, () => s); else if (k.students.length >= MOST) return false; else k.students = [...k.students, s]; this.saved(); this.changed(); return true; }
  /** A pasted code may be older than what we have: never take stars away. */
  paste(r: Results) { const q = this.klass.students.find(s => s.id === r.id), sum = (l: number[]) => l.reduce((a, b) => a + b, 0); if (q && sum(q.stars) > sum(r.stars)) return true; return this.add({ ...r, now: q?.now ?? '', help: q?.help ?? false }); }
  remove(id: string) { this.away.add(id); this.klass.students = this.klass.students.filter(s => s.id !== id); this.saved(); this.changed(); }
  /** Tell a student that you are on your way. */
  coming(id: string) { const to = [...this.here].filter(([, s]) => s === id).map(([p]) => p); if (to.length) this.msg?.send({ k: 'coming' }, { target: to }).catch(() => null); this.put(id, s => ({ ...s, help: false })); this.changed(); }
  async close() { this.over = true; const r = this.room; this.room = null; if (r) await Promise.race([r.leave().catch(() => null), new Promise(f => setTimeout(f, 1500))]); }
}
