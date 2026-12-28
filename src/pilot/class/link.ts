import type { JsonValue, MessageAction, Room } from 'trystero';
import type { Results } from './results';
import { cleanCode, codeOf, open } from './room';

// The student's side of a class: finds the teacher, checks that it is the teacher, and keeps them up to date.

type Msg = { [x: string]: JsonValue };
const CODE = 'academy.class';
export const savedCode = () => { const m = /[#&]class=([A-Za-z0-9]+)/.exec(location.hash); try { return cleanCode(m?.[1] ?? '') || cleanCode(localStorage.getItem(CODE) ?? ''); } catch { return cleanCode(m?.[1] ?? ''); } };

export class ClassLink {
  code = ''; status: 'off' | 'looking' | 'linked' = 'off';
  /** The student asked for help. */ help = false;
  private room: Room | null = null; private msg: MessageAction<Msg> | null = null; private teachers = new Set<string>(); private run = 0; private timer = 0; private last = ''; private at = 0;
  constructor(private results: () => Results, private say: (text: string, seconds: number) => void) { }
  get linked() { return this.teachers.size > 0; }
  /** '' = leave the class. */
  async join(code: string) {
    code = cleanCode(code); try { if (code) localStorage.setItem(CODE, code); else localStorage.removeItem(CODE); } catch { /* storage blocked */ }
    if (code === this.code) return; const run = ++this.run; await this.close(); if (run !== this.run) return; this.code = code; if (!code) return; this.status = 'looking';
    try {
      const room = await open(code, null); if (run !== this.run) { void room.leave(); return; } this.room = room; this.msg = room.makeAction<Msg>('c');
      room.onError(e => console.warn('class:', e.code, e.message));
      // only somebody who holds the teacher's key fits the code
      const teacher = async (peer: string, user: string) => { if (await codeOf(user) !== code || run !== this.run || this.teachers.has(peer)) return; const first = !this.linked; this.teachers.add(peer); this.status = 'linked'; this.tick(true); if (first) this.say('Your teacher is connected and sees your progress', 4); };
      room.onPeerJoin(({ peerId, userId }) => void teacher(peerId, userId));
      room.onPeerLeave(({ peerId }) => { if (this.teachers.delete(peerId) && !this.linked && run === this.run) this.status = 'looking'; });
      this.msg.onMessage((m, c) => { if (run === this.run && this.teachers.has(c.peerId) && m?.k === 'coming') { this.help = false; this.say('Your teacher is on the way', 4); this.tick(true); } });
      this.timer = window.setInterval(() => this.tick(), 1500); window.setTimeout(() => { if (run === this.run && !this.linked) this.say('Your teacher\'s class is not open yet. Just fly: your stars are kept here', 6); }, 90000);
    } catch (e) { console.warn('class: could not open', e); if (run === this.run) { this.status = 'off'; this.code = ''; } }
  }
  /** Send what changed; now = also when nothing did. */
  tick(now = false) {
    if (!this.linked) return; const r = { ...this.results(), help: this.help }, s = JSON.stringify(r), t = performance.now(); if (!now && s === this.last && t - this.at < 20000) return;
    this.last = s; this.at = t; this.msg?.send({ k: 'r', r: r as unknown as JsonValue }, { target: [...this.teachers] }).catch(() => { this.last = ''; });
  }
  private async close() { clearInterval(this.timer); const r = this.room; this.room = null; this.msg = null; this.teachers.clear(); this.code = ''; this.status = 'off'; this.help = false; this.last = ''; if (r) await Promise.race([r.leave().catch(() => null), new Promise(f => setTimeout(f, 1500))]); }
}
