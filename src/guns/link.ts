import type { JsonValue } from 'trystero';
import { cleanName } from '../race/code';
import { OP, type Game } from './game';
import type { Level } from './bots';

// A fight with your room. The room itself (who is in it, names, the connection) belongs to race/party.ts; this only says who sits where
// in the fight. There is no game server. The first one in becomes the boss (see game.ts). If the boss leaves or goes silent, somebody
// else takes over within seconds and the fight goes on. Everything that arrives is checked here.

/** As many as a room holds. */ export const SEATS = 8;
/** What the room lends to the fight. ch: 0 = who sits where, 1 = what happened, 2 = where everybody is. */
export interface Wire { me(): string; has(id: string): boolean; name(id: string): string; send(ch: number, d: JsonValue, to?: string | string[]): void; listen(f: ((ch: number, d: JsonValue, from: string) => void) | null): void }
/** Somebody in the room who has the fight open. */
export interface Friend { id: string; name: string; playing: boolean; seen: number; rtt: number }
type Msg = { k: string; [x: string]: JsonValue };
const now = () => performance.now(), SILENT = 2600, LEVEL = (l: unknown): l is Level => l === 'easy' || l === 'normal' || l === 'hard';
const nums = (v: unknown, lim = 1e7): v is number[] => Array.isArray(v) && v.length < 110 && v.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= lim);

export class Link {
  friends = new Map<string, Friend>();
  /** You are in the fight. */ playing = false; /** Who sits where; '' = a computer pilot, or nobody. */ seats: string[] = Array(SEATS).fill(''); /** The device that keeps the score, and how often that has changed. */ boss = ''; private term = 0; private born = 0; private age = 0;
  /** The seats changed (or who is boss). */ onSeats = () => { }; /** You are the boss from now on. fresh = of a new fight, else you took over. */ onBoss = (_fresh: boolean) => { }; /** Boss: which computer pilot goes. */ free = () => 0; /** Boss: somebody took seat i. */ onSit = (_i: number) => { };
  private timer = 0; private asked = 0;
  constructor(private game: Game, private wire: Wire | null, private level: Level) { if (!wire) return; wire.listen((ch, d, from) => { if (!wire.has(from) || from === this.me) return; if (ch === 0) this.get(d as Msg, from); else if (ch === 1) this.hear(d as number[], from); else this.place(d as number[], from); }); this.timer = window.setInterval(() => this.tick(), 500); this.hello(); }
  get me() { return this.wire?.me() ?? ''; } get isBoss() { return !!this.me && this.boss === this.me; } get others() { return [...this.friends.values()]; }
  seatOf(id: string) { return this.seats.indexOf(id); }
  close() { if (!this.wire) return; this.stop(); this.wire.send(0, { k: 'bye' }); clearInterval(this.timer); this.wire.listen(null); this.friends.clear(); }

  /* ---------- in and out of the fight ---------- */
  /** first = you opened the fight for everybody, so you are the boss. The others give you a moment: a phone needs a few seconds to get here. */
  play(first: boolean) { this.playing = true; this.asked = now() + (first ? 0 : 5000); this.hello(); if (this.bossThere()) this.say({ k: 'in' }, this.boss); else if (first) this.claim(true); }
  stop() { if (!this.playing) return; this.playing = false; const i = this.seatOf(this.me); if (i >= 0) this.seats[i] = ''; if (this.isBoss) this.boss = ''; this.hello(); }
  private bossThere() { const b = this.friends.get(this.boss); return !!b && b.playing && now() - b.seen < SILENT; }
  private claim(fresh: boolean) { this.term++; this.boss = this.me; if (fresh) { this.seats.fill(''); this.born = now(); } else { this.born = now() - this.age * 1000; this.clean(); } if (this.seatOf(this.me) < 0) this.seats[fresh ? 0 : Math.max(0, this.seats.indexOf(''))] = this.me; this.share(); this.onBoss(fresh); }
  /** Boss: empties the seats of people who are gone. */
  private clean() { let any = false; this.seats.forEach((id, i) => { if (!id || id === this.me) return; const f = this.friends.get(id); if (!f || !f.playing || now() - f.seen > 5000) { this.seats[i] = ''; any = true; } }); return any; }
  private tick() {
    for (const f of this.others) if (!this.wire!.has(f.id) || now() - f.seen > 8000) this.friends.delete(f.id); this.hello(); for (const f of this.others) if (Math.random() < 0.25) this.say({ k: 'ping', t: now() }, f.id); if (!this.playing) return;
    if (this.isBoss) { const any = this.clean(); this.share(); if (any) this.onSeats(); return; }
    if (this.bossThere()) { this.asked = 0; if (this.seatOf(this.me) < 0) this.say({ k: 'in' }, this.boss); return; }
    if (now() - this.asked < 1200) return;      // just pressed Play: the news may still be on its way
    const next = [this.me, ...this.others.filter(f => f.playing && f.id !== this.boss && now() - f.seen < SILENT).map(f => f.id)].sort()[0]; if (next === this.me) this.claim(this.seatOf(this.me) < 0);
  }

  /* ---------- sending ---------- */
  private say(m: Msg, to?: string) { this.wire?.send(0, m, to ?? this.others.map(f => f.id)); }
  /** To the whole room: this is how the others know that you are here. */
  private hello() { this.wire?.send(0, { k: 'hi', p: this.playing }); }
  private share(to?: string) { this.age = (now() - this.born) / 1000; this.say({ k: 'seats', t: this.term, s: [...this.seats], a: this.age, l: this.level }, to); }
  tell(m: number[]) { const to = m[0] === OP.hit ? this.boss : undefined; if (this.friends.size) this.wire?.send(1, m, to ?? this.others.map(f => f.id)); }
  /** Where everything is that flies on this device, 20 times a second. */
  sendPoses() { if (!this.friends.size || !this.playing) return; const o: number[] = [], r = (v: number) => Math.round(v * 100) / 100; for (const f of this.game.fighters) if (f.alive && !f.remote) o.push(f.id, f.life, r(f.pos.x), r(f.pos.y), r(f.pos.z), r(f.vel.x), r(f.vel.y), r(f.vel.z), r(f.wish.at.x), r(f.wish.at.y), r(f.wish.at.z), +(f.wish.fire && !this.game.done && this.game.wait <= 0) + (f.dashing > 0 ? 2 : 0)); if (o.length) this.wire?.send(2, o, this.others.map(f => f.id)); }

  /* ---------- hearing ---------- */
  private friend(id: string) { let f = this.friends.get(id); if (!f) { f = { id, name: cleanName(this.wire!.name(id)) || 'Pilot', playing: false, seen: now(), rtt: 0 }; this.friends.set(id, f); if (this.isBoss) this.share(id); this.say({ k: 'ping', t: now() }, id); } f.seen = now(); return f; }
  /** Two people say they are boss: the later term, then the older fight, then the smaller id. Both sides come to the same answer. */
  private beats(t: number, age: number, id: string) { const mine = this.isBoss ? (now() - this.born) / 1000 : this.age; return t !== this.term ? t > this.term : Math.abs(age - mine) > 1 ? age > mine : id < this.boss; }
  private get(d: Msg, from: string) {
    if (!d || typeof d !== 'object') return; if (d.k === 'bye') { this.friends.delete(from); if (this.isBoss && this.clean()) { this.share(); this.onSeats(); } return; } const f = this.friend(from);
    if (d.k === 'hi') { const n = cleanName(this.wire!.name(from)) || 'Pilot', p = d.p === true; if (n !== f.name || p !== f.playing) { f.name = n; f.playing = p; if (this.playing && this.boss) { if (this.isBoss && this.clean()) this.share(); this.onSeats(); } } }
    else if (d.k === 'ping' && typeof d.t === 'number') this.say({ k: 'pong', t: d.t }, from); else if (d.k === 'pong' && typeof d.t === 'number') { const r = now() - d.t; if (r >= 0 && r < 5000) f.rtt = f.rtt ? f.rtt * 0.7 + r * 0.3 : r; }
    else if (d.k === 'in' && this.isBoss && this.playing) { f.playing = true; if (this.seatOf(from) >= 0) { this.share(from); return; } this.clean(); const i = this.free(); if (!(i >= 0) || this.seats[i]) return; this.seats[i] = from; this.share(); this.onSeats(); this.onSit(i); }
    else if (d.k === 'seats' && Array.isArray(d.s) && d.s.length === SEATS && d.s.every(x => typeof x === 'string' && x.length < 80) && typeof d.t === 'number' && Number.isInteger(d.t) && d.t > 0 && d.t < 1e6 && typeof d.a === 'number') {
      if (from !== this.boss && (this.isBoss || this.bossThere()) && !this.beats(d.t, d.a, from)) { if (this.isBoss) this.share(from); return; }
      if (from === this.boss && d.t < this.term) return; const was = JSON.stringify([this.boss, this.seats]); this.boss = from; this.term = d.t; this.age = d.a; this.seats = d.s as string[]; f.playing = true; if (LEVEL(d.l)) this.level = d.l;
      if (was !== JSON.stringify([this.boss, this.seats])) { if (this.playing) { if (this.seatOf(this.me) < 0) this.say({ k: 'in' }, from); this.onSeats(); } }
    }
  }
  private hear(m: number[], from: string) {
    this.friend(from); if (!this.playing || !nums(m) || this.seatOf(this.me) < 0) return; const boss = from === this.boss, seat = this.seatOf(from), op = m[0];
    if (op === OP.hit ? this.isBoss && seat >= 0 && m[m[4] ? 2 : 1] === seat : op === OP.rocket ? boss && !this.seats[m[1]] || seat >= 0 && m[1] === seat : boss) this.game.hear(m);
  }
  private place(m: number[], from: string) {
    const p = this.friend(from); if (!this.playing || !nums(m) || m.length % 12) return; const boss = from === this.boss, seat = this.seatOf(from);
    for (let i = 0; i < m.length; i += 12) { const f = this.game.fighters[m[i]]; if (!f || !f.remote || !(m[i] === seat || boss && !this.seats[m[i]])) continue; const n = f.net; if (f.alive && m[i + 1] !== f.life) continue; n.p.set(m[i + 2], m[i + 3], m[i + 4]).clampScalar(-70, 70); n.v.set(m[i + 5], m[i + 6], m[i + 7]).clampLength(0, 60); n.at.set(m[i + 8], m[i + 9], m[i + 10]).clampScalar(-250, 250); n.fire = !!(m[i + 11] & 1); n.dash = !!(m[i + 11] & 2); n.age = 0; n.lat = Math.min(0.12, p.rtt / 2000); }
  }
}
