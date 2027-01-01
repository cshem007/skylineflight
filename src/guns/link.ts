import type { JsonValue, MessageAction, Room } from 'trystero';
import { cleanCode, cleanName } from '../race/code';
import { relays as turn } from '../race/turn';
import { OP, type Game } from './game';
import type { Level } from './bots';

// A room with friends. Devices talk straight to each other; there is no game server. Everybody in the room can press Play at any time
// and takes the seat of a computer pilot. The first one in becomes the boss (see game.ts). If the boss leaves or goes silent, somebody
// else takes over within seconds and the fight goes on. Everything that arrives is checked here.

export const SEATS = 6;
export interface Friend { id: string; name: string; playing: boolean; seen: number; rtt: number }
type Msg = { k: string; [x: string]: JsonValue };
const NAME = 'skyline.name', now = () => performance.now(), read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, SILENT = 2600;
const nums = (v: unknown, lim = 1e7): v is number[] => Array.isArray(v) && v.length < 80 && v.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= lim);

export class Link {
  status: 'off' | 'joining' | 'in' = 'off'; note = ''; code = ''; me = ''; name = cleanName(read(NAME)) || `Pilot ${10 + Math.floor(Math.random() * 90)}`; friends = new Map<string, Friend>(); level: Level = 'normal';
  /** You pressed Play. */ playing = false; /** Who sits where; '' = a computer pilot. */ seats: string[] = Array(SEATS).fill(''); /** The device that keeps the score, and how often that has changed. */ boss = ''; private term = 0; private born = 0; private age = 0;
  onChange = () => { }; /** The seats changed (or who is boss). */ onSeats = () => { }; /** You are the boss from now on. fresh = of a new fight, else you took over. */ onBoss = (_fresh: boolean) => { }; /** Boss: which computer pilot goes. */ free = () => 0; /** Boss: somebody took seat i. */ onSit = (_i: number) => { };
  private room: Room | null = null; private msg: MessageAction<Msg> | null = null; private news: MessageAction<number[]> | null = null; private pose: MessageAction<number[]> | null = null; private run = 0; private timer = 0; private asked = 0;
  constructor(private game: Game) { }
  get isBoss() { return !!this.me && this.boss === this.me; } get link() { return `${location.origin}${location.pathname}#room=${this.code}`; } get others() { return [...this.friends.values()]; } get busy() { return this.others.some(f => f.playing); }
  seatOf(id: string) { return this.seats.indexOf(id); }
  setName(n: string) { this.name = cleanName(n) || this.name; try { localStorage.setItem(NAME, this.name); } catch { /* private window */ } this.hello(); this.onChange(); }
  setLevel(l: Level) { this.level = l; this.say({ k: 'lv', l }); }

  async enter(text: string) {
    const code = cleanCode(text); if (!code) { this.note = 'A room code is 6 letters and numbers.'; this.onChange(); return; } const run = ++this.run; if (this.room) await this.close(); if (run !== this.run) return;
    this.code = code; this.status = 'joining'; this.note = ''; this.onChange();
    try {
      const { joinRoom } = await import('trystero'), turnConfig = turn(), urls = (read('skyline.relays') ?? '').split(',').filter(Boolean); if (run !== this.run) return;
      const room = this.room = joinRoom({ appId: 'upsyfly-guns-1', password: code, maxUsers: SEATS, ...(turnConfig.length ? { turnConfig } : {}), ...(urls.length ? { relayConfig: { urls } } : {}) }, code);
      room.onError(e => { if (run !== this.run) return; console.warn('room:', e.code, e.message); if (e.code === 'room-full') void this.leave(`This room is full (${SEATS} pilots).`); else if (e.code === 'peer-connect-failed' || e.code === 'handshake-failed') this.say_('A friend was found, but the two devices could not connect. Try a phone hotspot or another Wi-Fi.'); else if (e.code === 'relay-failed' && !this.friends.size) this.say_('Having trouble reaching the meeting point. Check your internet connection.'); });
      this.msg = room.makeAction<Msg>('m'); this.news = room.makeAction<number[]>('n'); this.pose = room.makeAction<number[]>('p');
      this.msg.onMessage((d, c) => { if (run === this.run) this.get(d, c.peerId); }); this.news.onMessage((d, c) => { if (run === this.run) this.hear(d, c.peerId); }); this.pose.onMessage((d, c) => { if (run === this.run) this.place(d, c.peerId); });
      const self = await room.getSelf(); if (run !== this.run) return; this.me = self.peerId;
      room.onPeerJoin(({ peerId }) => { if (run !== this.run) return; this.friend(peerId); this.hello(peerId); if (this.isBoss) this.share(peerId); this.say({ k: 'ping', t: now() }, peerId); }); room.onPeerLeave(({ peerId }) => { if (run !== this.run) return; this.friends.delete(peerId); this.tick(); this.onChange(); });
      this.status = 'in'; try { history.replaceState(null, '', `#room=${code}`); } catch { /* fine without */ } this.timer = window.setInterval(() => this.tick(), 500); this.onChange();
    } catch (e) { if (run === this.run) { console.warn('room failed', e); void this.leave('Could not open the room. Check your internet connection and try again.'); } }
  }
  private say_(t: string) { this.note = t; this.onChange(); }
  async leave(note = '') { this.run++; await this.close(); try { history.replaceState(null, '', location.pathname + location.search); } catch { /* fine without */ } this.say_(note); }
  private async close() { if (this.playing) this.stop(); clearInterval(this.timer); const r = this.room; this.room = null; this.msg = this.news = this.pose = null; this.friends.clear(); this.me = this.boss = ''; this.term = 0; this.seats.fill(''); this.status = 'off'; if (r) await Promise.race([r.leave().catch(() => null), new Promise(f => setTimeout(f, 1200))]); }

  /* ---------- in and out of the fight ---------- */
  play() { this.playing = true; this.asked = now(); this.hello(); if (this.bossThere()) this.say({ k: 'in' }, this.boss); else if (!this.busy) this.claim(true); this.onChange(); }
  stop() { if (!this.playing) return; this.playing = false; const i = this.seatOf(this.me); if (i >= 0) this.seats[i] = ''; if (this.isBoss) this.boss = ''; this.hello(); this.onChange(); }
  private bossThere() { const b = this.friends.get(this.boss); return !!b && b.playing && now() - b.seen < SILENT; }
  private claim(fresh: boolean) { this.term++; this.boss = this.me; if (fresh) { this.seats.fill(''); this.born = now(); } else { this.born = now() - this.age * 1000; this.clean(); } if (this.seatOf(this.me) < 0) this.seats[fresh ? 0 : Math.max(0, this.seats.indexOf(''))] = this.me; this.share(); this.onBoss(fresh); }
  /** Boss: empties the seats of people who are gone. */
  private clean() { let any = false; this.seats.forEach((id, i) => { if (!id || id === this.me) return; const f = this.friends.get(id); if (!f || !f.playing || now() - f.seen > 5000) { this.seats[i] = ''; any = true; } }); return any; }
  private tick() {
    this.hello(); for (const f of this.others) if (Math.random() < 0.25) this.say({ k: 'ping', t: now() }, f.id); if (!this.playing) return;
    if (this.isBoss) { const any = this.clean(); this.share(); if (any) this.onSeats(); return; }
    if (this.bossThere()) { if (this.seatOf(this.me) < 0) this.say({ k: 'in' }, this.boss); return; }
    if (now() - this.asked < 1200) return;      // just pressed Play: the news may still be on its way
    const next = [this.me, ...this.others.filter(f => f.playing && f.id !== this.boss && now() - f.seen < SILENT).map(f => f.id)].sort()[0]; if (next === this.me) this.claim(this.seatOf(this.me) < 0);
  }

  /* ---------- sending ---------- */
  private say(m: Msg, to?: string) { this.msg?.send(m, to ? { target: to } : undefined).catch(() => null); }
  private hello(to?: string) { if (this.me) this.say({ k: 'hi', n: this.name, p: this.playing }, to); }
  private share(to?: string) { this.age = (now() - this.born) / 1000; this.say({ k: 'seats', t: this.term, s: [...this.seats], a: this.age, l: this.level }, to); }
  tell(m: number[]) { const to = m[0] === OP.hit ? this.boss : undefined; if (this.friends.size) this.news?.send(m, to ? { target: to } : undefined).catch(() => null); }
  /** Where everything is that flies on this device, 20 times a second. */
  sendPoses() { if (!this.friends.size || !this.playing) return; const o: number[] = [], r = (v: number) => Math.round(v * 100) / 100; for (const f of this.game.fighters) if (f.alive && !f.remote) o.push(f.id, f.life, r(f.pos.x), r(f.pos.y), r(f.pos.z), r(f.vel.x), r(f.vel.y), r(f.vel.z), r(f.wish.at.x), r(f.wish.at.y), r(f.wish.at.z), +(f.wish.fire && !this.game.done && this.game.wait <= 0) + (f.dashing > 0 ? 2 : 0)); if (o.length) this.pose?.send(o).catch(() => null); }

  /* ---------- hearing ---------- */
  private friend(id: string) { let f = this.friends.get(id); if (!f) { f = { id, name: 'Pilot', playing: false, seen: now(), rtt: 0 }; this.friends.set(id, f); this.note = ''; this.onChange(); } f.seen = now(); return f; }
  /** Two people say they are boss: the later term, then the older fight, then the smaller id. Both sides come to the same answer. */
  private beats(t: number, age: number, id: string) { const mine = this.isBoss ? (now() - this.born) / 1000 : this.age; return t !== this.term ? t > this.term : Math.abs(age - mine) > 1 ? age > mine : id < this.boss; }
  private get(d: Msg, from: string) {
    if (!d || typeof d !== 'object') return; const f = this.friend(from);
    if (d.k === 'hi') { const n = cleanName(d.n) || 'Pilot', p = d.p === true; if (n !== f.name || p !== f.playing) { f.name = n; f.playing = p; if (this.playing && this.boss) { if (this.isBoss && this.clean()) this.share(); this.onSeats(); } this.onChange(); } }
    else if (d.k === 'ping' && typeof d.t === 'number') this.say({ k: 'pong', t: d.t }, from); else if (d.k === 'pong' && typeof d.t === 'number') { const r = now() - d.t; if (r >= 0 && r < 5000) f.rtt = f.rtt ? f.rtt * 0.7 + r * 0.3 : r; }
    else if (d.k === 'lv' && (d.l === 'easy' || d.l === 'normal' || d.l === 'hard')) { this.level = d.l; this.onChange(); }
    else if (d.k === 'in' && this.isBoss && this.playing) { f.playing = true; if (this.seatOf(from) >= 0) { this.share(from); return; } this.clean(); const i = this.free(); if (!(i >= 0) || this.seats[i]) return; this.seats[i] = from; this.share(); this.onSeats(); this.onSit(i); }
    else if (d.k === 'seats' && Array.isArray(d.s) && d.s.length === SEATS && d.s.every(x => typeof x === 'string' && x.length < 80) && typeof d.t === 'number' && Number.isInteger(d.t) && d.t > 0 && d.t < 1e6 && typeof d.a === 'number') {
      if (from !== this.boss && (this.isBoss || this.bossThere()) && !this.beats(d.t, d.a, from)) { if (this.isBoss) this.share(from); return; }
      if (from === this.boss && d.t < this.term) return; const was = JSON.stringify([this.boss, this.seats]); this.boss = from; this.term = d.t; this.age = d.a; this.seats = d.s as string[]; f.playing = true; if (d.l === 'easy' || d.l === 'normal' || d.l === 'hard') this.level = d.l;
      if (was !== JSON.stringify([this.boss, this.seats])) { if (this.playing) { if (this.seatOf(this.me) < 0) this.say({ k: 'in' }, from); this.onSeats(); } this.onChange(); }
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
