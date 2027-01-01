import type { JsonValue, MessageAction, Room } from 'trystero';
import { DRONES } from '../drones';
import { CAPITALS } from '../capital';
import { relays as turn } from './turn';
import { keepRoom, recentOf } from './recent';

// A room of 2-8 friends. The devices talk to each other directly (WebRTC); public relays are only used to find each
// other, with everything they carry encrypted by the room code. If a network blocks that, a TURN relay passes the (still
// encrypted) data on, see turn.ts.
// Everything that arrives is checked and clamped here: the rest of the game can trust it.

export const MAX = 8;
/** A round of tag, seconds. */ export const TAG_TIME = 180;
/** The shooting game and the park, seconds. */ export const GUN_TIME = 180, PARK_TIME = 150;
export type Game = 'race' | 'tag' | 'guns' | 'park';
const LENGTH: Partial<Record<Game, number>> = { tag: TAG_TIME, guns: GUN_TIME, park: PARK_TIME };
/** What a room can play, in words. */
export const GAMES: { id: Game; name: string; text: string; /** Not offered anywhere, but still works when a friend with an older page starts it. */ hidden?: true }[] = [
  { id: 'race', name: 'Race', text: '12 rings. First one home wins.' },
  { id: 'tag', name: 'Tag', text: 'One is it. The circle closes.' },
  { id: 'guns', name: 'Guns & Rotors', text: 'Five hits and they are out.', hidden: true },
  { id: 'park', name: 'Skypark', text: 'Rings, dives and flips for points.' }
];
/** What you can pick. */
export const PICKS = GAMES.filter(g => !g.hidden);
export const COLORS = ['#FFB020', '#3FD0FF', '#5BE38C', '#FF6B8B', '#B48CFF', '#FFE45C', '#FF8A4C', '#9FE6FF'];
/** What a drone is doing: only `fly` can be bumped. `safe` = just back from a crash, or paused. */
export const PH = { wait: 0, fly: 1, crash: 2, safe: 3, done: 4 } as const;
export interface Pose { at: number; p: number[]; q: number[]; v: number[]; next: number; ph: number; thr: number }
export interface Player { id: string; name: string; drone: number; rank: number; here: boolean; off: number; rtt: number; pose: Pose | null; samples: { rtt: number; off: number }[]; ready: number; seen: number; /** same browser tab, also after a reload */ tab: string }
interface Shared { city: string; weather: string; order: string[]; phase: 'lobby' | 'race'; round: number; grid: string[]; /** who flies what, same places as `order` (-1 = nobody) */ drones: number[]; /** what a round is */ game: Game }
type Msg = { k: string; [x: string]: JsonValue };
/** Who hosts: the lowest rank. The creator has 0 and everybody else gets the next number once the host has told them how things
 *  stand, so somebody new can never take a running room over. BACK = the host after a page reload, NEW = just arrived. */
const BACK = 1e5, NEW = 1e6;
/** A lost connection usually comes back in seconds: that long (ms) your place in the race is kept. */
const AWAY = 15000;

/** Ready-made lines only: nothing to type with gloves on, and nothing rude can arrive. Add new ones at the end. */
export const PHRASES = ["What's up?", 'Ready!', 'Wait for me', 'Catch me!', 'Oops, sorry', 'Nice one!', 'Good race', 'One more?'];
/** One line of chat. An `ask` is a swap: the sender wants `want` and gives `give`. */
export interface Line { from: string; name: string; color: string; text: string; at: number; ask?: { to: string; want: number; give: number } }

const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', KEY = 'skyline.room', NAME = 'skyline.name';
export const newCode = () => [...crypto.getRandomValues(new Uint32Array(6))].map(n => ABC[n % ABC.length]).join('');
export const cleanCode = (s: string) => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 6 && [...c].every(x => ABC.includes(x)) ? c : ''; };
export const cleanName = (s: unknown, max = 14) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, max);
export const codeFromLink = () => { const m = /[#&]room=([A-Za-z0-9]+)/.exec(location.hash); return m ? cleanCode(m[1]) : ''; };
const num = (v: unknown, lim: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim;
const nums = (v: unknown, n: number, lim: number): v is number[] => Array.isArray(v) && v.length === n && v.every(x => num(x, lim));
const read = (s: Storage | undefined, k: string) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const now = () => performance.now();
const okCourse = (c: unknown): c is number[][] => Array.isArray(c) && c.length <= 40 && c.every(g => nums(g, 7, 5000) && g[6] > 0.5 && g[6] < 20 && Math.hypot(g[3], g[4], g[5]) > 0.5);
const tabId = () => { let t = read(sessionStorage, 'skyline.tab'); if (!t) { t = newCode() + newCode(); try { sessionStorage.setItem('skyline.tab', t); } catch { /* private window */ } } return t; };

export class Party {
  status: 'off' | 'joining' | 'in' | 'error' = 'off'; note = '';
  code = ''; me = ''; name = cleanName(read(localStorage, NAME)) || `Pilot ${10 + Math.floor(Math.random() * 90)}`;
  players = new Map<string, Player>();
  state: Shared;
  /** This race: start time on this device's clock (0 = not known yet), course, finish times. */
  goAt = 0; course: number[][] | null = null; results = new Map<string, number>(); progress = new Map<string, number>();
  onChange = () => { }; onGrid = (_slot: number) => { }; onCourse = (_c: number[][]) => { };
  onBump = (_v: number[], _from: Player) => { }; onKnockout = (_who: Player) => { };
  onCity = (_id: string) => { }; onAbort = () => { };
  /** You fly another drone from now on; `holder` has the one you wanted. */ onDrone = (_i: number, _holder: Player | null, _swapped: boolean) => { }; onChat = (_l: Line) => { };
  /** Somebody in the room reached a place (explore.ts); old = before you came. */ onSpot = (_id: string, _name: string, _old: boolean) => { };
  private spots = new Set<string>();
  /** Tag: who is "it" since when (seconds of the round), how often it changed, and how long everybody had it before that. */
  tag = { it: '', since: 0, n: 0, had: new Map<string, number>() }; onTag = (_from: string, _to: string) => { };
  /** Points in the shooting game and in the park. */ scores = new Map<string, number>(); private fell = new Map<string, number>(); private struck = new Map<string, number>();
  onShot = (_from: Player, _p: number[], _d: number[], _to: string) => { }; onHit = (_by: Player) => { }; onDown = (_who: Player, _by: Player) => { };
  chat: Line[] = []; private spoke = new Map<string, number[]>(); private want = { d: -1, at: -1e9 };
  private room: Room | null = null; private msg: MessageAction<Msg> | null = null; private pose: MessageAction<number[]> | null = null;
  private rank = 1; private timer = 0; private here = false; private run = 0; private waitGo = 0; private met = false; private lonely = 0; private beat = 0; private tab = tabId();
  /** Lost in the middle of a race, and until when their place is kept. */ private away = new Map<string, number>();
  private courses = new Map<string, number[][]>();
  /** You were the host before you reloaded the page: you get the room back when nobody is racing. */ private owed = false; private since = 0;

  constructor(private world: () => string, private drone: () => number, weather: string) {
    this.state = { city: '', weather, order: [], phase: 'lobby', round: 0, grid: [], drones: [], game: 'race' };
  }
  get inRoom() { return this.status === 'in'; }
  get list(): Player[] { return [...this.players.values()].sort((a, b) => this.slot(a.id) - this.slot(b.id)); }
  get hostId() { let h: Player | null = null; for (const p of this.players.values()) if (!h || p.rank < h.rank || p.rank === h.rank && p.id < h.id) h = p; return h?.id ?? ''; }
  get isHost() { return !!this.me && this.hostId === this.me; }
  slot(id: string) { const i = this.state.order.indexOf(id); return i < 0 ? MAX : i; }
  color(id: string) { return COLORS[this.slot(id) % COLORS.length]; }
  get link() { return `${location.origin}${location.pathname}#room=${this.code}&city=${this.state.city || this.world()}`; }
  get title() { return `Room ${this.code}`; }
  get racing() { return this.state.phase === 'race' && this.state.grid.includes(this.me); }
  /** Seconds since GO (negative during the countdown, null before the start time is known). */
  clock() { return this.goAt ? (now() - this.goAt) / 1000 : null; }

  setName(n: string) { this.name = cleanName(n) || this.name; try { localStorage.setItem(NAME, this.name); } catch { /* private window */ } this.hello(); }
  /** The player is at the hangar or flying, not on the title page. */
  setHere(h: boolean) { if (h !== this.here) { this.here = h; this.hello(); } }
  static remembered(): { code: string; host: boolean } | null { try { const o = JSON.parse(read(sessionStorage, KEY) ?? 'null'); const c = cleanCode(String(o?.code ?? '')); return c ? { code: c, host: !!o.host } : null; } catch { return null; } }

  /** `back` = you were in this room before the page reloaded. */
  async enter(code: string, create: boolean, back = false) {
    const run = ++this.run; if (this.room) { await this.close(); if (run !== this.run) return; }
    this.code = code; this.owed = create && back; this.rank = this.owed ? BACK : create ? 0 : NEW; this.status = 'joining'; this.note = ''; this.met = false;
    this.state = { ...this.state, city: this.world(), order: [], phase: 'lobby', round: 0, grid: [], drones: [] }; this.spots.clear(); this.chat = []; this.away.clear(); this.courses.clear(); this.onChange();
    try {
      const { joinRoom } = await import('trystero'), turnConfig = turn(); if (run !== this.run) return;
      const relays = (read(localStorage, 'skyline.relays') ?? '').split(',').filter(Boolean);      // empty = the library's public list (used by the automated checks)
      const room = joinRoom({ appId: 'skyline-fpv-race-5', password: code, maxUsers: MAX, ...(turnConfig.length ? { turnConfig } : {}), ...(relays.length ? { relayConfig: { urls: relays } } : {}) }, code);
      this.room = room;
      room.onError(e => {
        if (run !== this.run) return; console.warn('room:', e.code, e.message);
        if (e.code === 'room-full') { void this.leave(); this.fail(`This room is full (${MAX} pilots).`); }
        else if (e.code === 'peer-connect-failed' || e.code === 'handshake-failed') { this.note = 'A friend was found, but the two devices could not connect. One of the networks blocks it: try a phone hotspot or another Wi-Fi.'; this.onChange(); }
        else if (e.code === 'relay-failed' && this.players.size < 2) { this.note = 'Having trouble reaching the meeting point. Check your internet connection.'; this.onChange(); }
      });
      this.msg = room.makeAction<Msg>('m'); this.pose = room.makeAction<number[]>('p');
      this.msg.onMessage((d, c) => { if (run === this.run) this.get(d, c.peerId); });
      this.pose.onMessage((d, c) => { if (run === this.run) this.getPose(d, c.peerId); });
      const self = await room.getSelf(); if (run !== this.run) return;
      this.me = self.peerId; this.players.clear();
      this.players.set(this.me, { ...this.blank(this.me), rank: this.rank, name: this.name, drone: this.drone(), here: this.here });
      room.onPeerJoin(({ peerId }) => { if (run !== this.run) return; this.hello(peerId); this.ping(peerId); });
      room.onPeerLeave(({ peerId }) => { if (run === this.run) this.gone(peerId); });
      this.status = 'in'; this.want = { d: -1, at: -1e9 }; this.lonely = this.since = now(); this.remember(create); if (create || recentOf(code)) this.save();
      this.timer = window.setInterval(() => this.tick(), 1000); this.tidy(); this.onChange();
    } catch (e) { if (run === this.run) { console.warn('room failed', e); await this.leave(); this.fail('Could not open the room. Check your internet connection and try again.'); } }
  }
  /** Into the list of rooms you were in, with everybody who is here now. */
  private save() { keepRoom(this.code, this.list.filter(p => p.id !== this.me).map(p => p.name)); }
  private fail(t: string) { this.status = 'error'; this.note = t; this.onChange(); }
  private remember(host: boolean) { try { sessionStorage.setItem(KEY, JSON.stringify({ code: this.code, host })); } catch { /* private window: a reload leaves the room */ } }
  async leave() { this.run++; await this.close(); }
  private async close() {
    this.quit(); clearInterval(this.timer); const r = this.room; this.room = null; this.msg = this.pose = null; this.players.clear(); this.me = ''; this.status = 'off'; this.note = ''; this.goAt = 0; this.results.clear(); this.progress.clear(); this.state.phase = 'lobby';
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    this.onChange(); if (r) await Promise.race([r.leave().catch(() => null), new Promise(f => setTimeout(f, 1500))]);
  }
  private blank(id: string): Player { return { id, name: 'Pilot', drone: 0, rank: 1, here: false, off: 0, rtt: 0, pose: null, samples: [], ready: 0, seen: now(), tab: '' }; }

  /* ---------- sending ---------- */
  private send(m: Msg, to?: string) { this.msg?.send(m, to ? { target: to } : undefined).catch(() => null); }
  hello(to?: string) { const m = this.players.get(this.me); if (!m) return; m.name = this.name; m.here = this.here; const d = this.drone(); if (d !== m.drone) { this.want = { d, at: now() }; m.drone = d; }
    if (this.isHost) { this.tidy(); this.deal(this.me, d); this.sync(); } this.send({ k: 'hi', n: m.name, d: this.drone(), h: this.rank, a: this.here, u: this.tab }, to); if (!to) { this.share(); this.onChange(); } }
  private ping(to: string) { this.send({ k: 'ping', t: now() }, to); }
  private share(to?: string) { if (this.isHost && this.rank < BACK) this.send({ k: 'st', s: { ...this.state } }, to); }
  sendPose(p: { p: number[]; q: number[]; v: number[]; next: number; ph: number; thr: number }) { if (this.players.size > 1) this.pose?.send([Math.round(now()), ...p.p.map(v => +v.toFixed(2)), ...p.q.map(v => +v.toFixed(3)), ...p.v.map(v => +v.toFixed(2)), p.next, p.ph, +p.thr.toFixed(2)]).catch(() => null); }
  bump(to: string, v: number[]) { this.send({ k: 'bump', v: v.map(x => +x.toFixed(2)) }, to); }
  knockedOut(by: string) { this.send({ k: 'ko' }, by); }
  finish(t: number) { this.results.set(this.me, t); this.send({ k: 'fin', r: this.state.round, t }); this.settle(); }
  /** Left the race (back to the hangar) but stays in the room. */
  quit() { if (this.racing) { this.send({ k: 'out', r: this.state.round }); this.drop(this.me); } }

  /* ---------- drones: one of each ---------- */
  /** Who else flies this drone? */
  holder(i: number): Player | null { if (!this.inRoom) return null; for (const p of this.players.values()) if (p.id !== this.me && p.drone === i) return p; return null; }
  /** Host: first come, first served. If the wish is taken you keep yours, or get the next free one. */
  private deal(id: string, wish: number) {
    const i = this.state.order.indexOf(id), d = this.state.drones; if (i < 0) return; const free = (x: number) => !d.some((y, k) => k !== i && y === x);
    if (DRONES[wish] && free(wish)) d[i] = wish; else if (!(d[i] >= 0)) for (let k = 1; k < DRONES.length; k++) { const x = (Math.max(0, wish) + k) % DRONES.length; if (free(x)) { d[i] = x; break; } }
  }
  /** Everybody flies what the host's list says. */
  private sync() {
    const was = new Map([...this.players].map(([id, p]) => [id, p.drone]));
    this.state.order.forEach((id, i) => { const p = this.players.get(id), d = this.state.drones[i]; if (!p || !DRONES[d]) return; if (id !== this.me) { p.drone = d; return; }
      const mine = this.drone(); if (d === mine) { p.drone = d; return; } const w = this.want, other = [...this.players.values()].find(q => q.id !== id && this.state.drones[this.state.order.indexOf(q.id)] === mine) ?? null;
      if (!this.isHost && !other && w.d === mine && now() - w.at < 2500) return;      // the host has not answered yet
      p.drone = d; this.want = { d: -1, at: -1e9 }; this.onDrone(d, other, !!other && was.get(other.id) === d); });
  }
  /** Both agreed: change drones. */
  private trade(yes: string, asker: string) {
    const l = [...this.chat].reverse().find(c => c.from === asker && c.ask), o = this.state.order, a = o.indexOf(yes), b = o.indexOf(asker), d = this.state.drones;
    if (!this.isHost || this.state.phase === 'race' || !l?.ask || l.ask.to !== yes || a < 0 || b < 0 || d[a] !== l.ask.want || d[b] !== l.ask.give) return;
    d[a] = l.ask.give; d[b] = l.ask.want; this.sync(); this.share(); this.onChange();
  }

  /* ---------- quick chat ---------- */
  private line_(from: string, i: number, want: number, give: number) {
    const p = this.players.get(from); if (!p) return; const t = now(), s = (this.spoke.get(from) ?? []).filter(x => t - x < 5000); if (s.length >= 5) return; s.push(t); this.spoke.set(from, s);      // nobody can flood the room
    const l: Line = { from, name: p.name, color: this.color(from), text: PHRASES[i] ?? '', at: t };
    if (i < 0) { const to = [...this.players.values()].find(q => q.id !== from && q.drone === want); if (!to || p.drone !== give) return; l.text = `I want the ${DRONES[want].name}. You take the ${DRONES[give].name}?`; l.ask = { to: to.id, want, give }; }
    this.chat.push(l); if (this.chat.length > 30) this.chat.shift(); this.onChat(l); this.onChange();
  }
  say(i: number) { if (this.inRoom && PHRASES[i]) { this.send({ k: 'say', i }); this.line_(this.me, i, -1, -1); } }
  spot(id: string) { if (this.inRoom && !this.spots.has(id)) { this.spots.add(id); this.send({ k: 'spot', i: id, c: this.world() }); } }
  /** "I want the X, you take the Y" to whoever flies X. */
  ask(want: number) { const m = this.players.get(this.me); if (m && this.holder(want)) { this.send({ k: 'say', i: -1, w: want, g: m.drone }); this.line_(this.me, -1, want, m.drone); } }
  /** Can this offer still be accepted by you? */
  open(l: Line) { return !!l.ask && l.ask.to === this.me && this.state.phase !== 'race' && now() - l.at < 300000 && this.players.get(this.me)?.drone === l.ask.want && this.players.get(l.from)?.drone === l.ask.give && [...this.chat].reverse().find(c => c.from === l.from && c.ask) === l; }
  accept(l: Line) { if (!this.open(l)) return; if (this.isHost) this.trade(this.me, l.from); else this.send({ k: 'swap', w: l.from }, this.hostId); }

  /* ---------- host ---------- */
  setWeather(w: string) { if (this.isHost && w !== this.state.weather) { this.state.weather = w; this.share(); this.onChange(); } }
  get canStart() { return this.isHost && this.rank < BACK && this.state.phase === 'lobby' && this.list.filter(p => p.here).length > 1; }
  start(game: Game = this.state.game) {
    if (!this.canStart) return false; this.state.game = game;
    this.state.phase = 'race'; this.state.round++; this.state.grid = this.list.filter(p => p.here).map(p => p.id); 
    this.share(); this.line(); return true;
  }
  /** The course is built on this device: say so. The host's course is the one everybody flies. */
  gridReady(course: number[][]) { const m = this.players.get(this.me); if (m) m.ready = this.state.round; if (this.isHost) this.course = course; else this.courses.set(this.me, course); this.send({ k: 'rdy', r: this.state.round, c: course }); this.tryGo(); }
  private tryGo() {
    if (!this.isHost || this.goAt || this.state.phase !== 'race') return; const late = now() > this.waitGo;
    if (!this.course && (!this.racing || late || this.courses.has(this.me))) this.course = this.courses.get(this.me) ?? this.state.grid.map(id => this.courses.get(id)).find(Boolean) ?? null;      // a host who does not fly has no course: take a racer's
    if (!this.course) return;
    if (!this.course.length) { this.state.phase = 'lobby'; this.state.grid = []; this.note = 'No race course fits in this city. Pick another one.'; this.share(); this.onChange(); this.onAbort(); return; }
    if (!this.state.grid.every(id => (this.players.get(id)?.ready ?? 1e9) >= this.state.round) && !late) return;
    this.goAt = now() + 4200; const g = this.state.grid.filter(id => this.players.has(id)); this.tag.it = g[Math.floor(Math.random() * g.length)] ?? this.me; this.sendGo(); if (this.racing) this.onCourse(this.course);
  }
  private sendGo(to?: string) { this.send({ k: 'go', r: this.state.round, t: this.goAt, c: this.course!, f: [...this.results], i: this.tag.it, s: [...this.scores] }, to); }

  /* ---------- receiving ---------- */
  private get(d: Msg, id: string) {
    if (!d || typeof d !== 'object' || typeof d.k !== 'string') return;
    if (d.k === 'hi') {
      const u = String(d.u ?? '').slice(0, 12); if (u) for (const o of [...this.players.values()]) if (o.id !== id && o.id !== this.me && o.tab === u && now() - o.seen > 1500) { this.gone(o.id); this.away.delete(o.id); if (!this.results.has(o.id)) this.drop(o.id); }      // the same person after a reload
      if (!this.players.has(id) && this.players.size >= MAX) return;
      if (!this.players.has(id)) for (const i of this.spots) this.send({ k: 'spot', i, c: this.world(), o: true }, id);
      const p = this.players.get(id) ?? this.blank(id), was = this.hostId; this.players.set(id, p);
      p.name = cleanName(d.n) || 'Pilot'; p.drone = Number.isInteger(d.d) && DRONES[d.d as number] ? d.d as number : 0; p.rank = num(d.h, 1e7) ? d.h : NEW; p.tab = u; p.seen = now(); this.away.delete(id); p.here = d.a === true; this.note = ''; this.met = true; this.save();
      const wish = p.drone; this.tidy(); if (this.isHost) this.deal(id, wish); this.sync(); this.share(this.isHost || this.hostId !== was ? undefined : id);
      if (this.racing) { const t = this.results.get(this.me), c = this.course ?? this.courses.get(this.me); if (t) this.send({ k: 'fin', r: this.state.round, t }, id); else if (!this.goAt && c && this.players.get(this.me)?.ready === this.state.round) this.send({ k: 'rdy', r: this.state.round, c }, id); }      // what they missed while they were away
      this.onChange(); return;
    }
    const p = this.players.get(id); if (!p) return; p.seen = now();
    if (d.k === 'ping' && num(d.t, 1e13)) this.send({ k: 'pong', t: d.t, r: now() }, id);
    else if (d.k === 'pong' && num(d.t, 1e13) && num(d.r, 1e13)) {      // their clock against ours: trust the quickest recent answer
      const rtt = now() - d.t; if (rtt < 0 || rtt > 10000) return; const off = d.r - (d.t + now()) / 2; if (p.samples.length && Math.abs(off - p.off) > rtt + p.rtt + 200) p.samples = [];      // a device that slept: its clock jumped
      p.samples.push({ rtt, off }); if (p.samples.length > 8) p.samples.shift();
      const b = p.samples.reduce((a, c) => c.rtt < a.rtt ? c : a); p.off = b.off; p.rtt = b.rtt;
    }
    else if (d.k === 'st') { if (id === this.hostId) this.getState(d.s); }
    else if (d.k === 'rdy' && num(d.r, 1e6)) { p.ready = d.r; if (d.r === this.state.round && okCourse(d.c)) this.courses.set(id, d.c); this.tryGo(); }
    else if (d.k === 'when') { if (this.isHost && this.goAt && this.course && d.r === this.state.round) this.sendGo(id); }
    else if (d.k === 'go') {
      if (id !== this.hostId || d.r !== this.state.round || !num(d.t, 1e13) || this.goAt || !p.samples.length) return;      // no clock for them yet: tick() asks again
      const c = d.c; if (!okCourse(c) || !c.length) return;
      const at = d.t - p.off; if (at - now() > 30000) return;
      this.course = c; this.goAt = at; if (typeof d.i === 'string' && !this.tag.n) this.tag.it = d.i; if (Array.isArray(d.f)) for (const r of d.f.slice(0, MAX)) if (Array.isArray(r) && typeof r[0] === 'string' && r[0] !== this.me && num(r[1], 7200) && r[1] > 0) this.results.set(r[0], r[1]); if (Array.isArray(d.s)) for (const r of d.s.slice(0, MAX)) if (Array.isArray(r) && typeof r[0] === 'string' && num(r[1], 1e6)) this.scores.set(r[0], Math.max(r[1], this.scores.get(r[0]) ?? 0)); if (this.racing) this.onCourse(this.course);
    }
    else if (d.k === 'fin' && d.r === this.state.round && num(d.t, 7200) && d.t > 0 && this.state.grid.includes(id)) { if (!this.results.has(id)) this.results.set(id, d.t); this.settle(); }
    else if (d.k === 'out' && d.r === this.state.round) this.drop(id);
    else if (d.k === 'bump' && nums(d.v, 3, 40)) this.onBump(d.v, p);
    else if (d.k === 'spot' && typeof d.i === 'string' && /^[a-z0-9]{1,16}$/.test(d.i) && d.c === this.world() && !this.spots.has(d.i) && this.spots.size < 40) { this.spots.add(d.i); this.onSpot(d.i, p.name, d.o === true); }
    else if (d.k === 'tag' && d.r === this.state.round && this.goAt && num(d.n, 1e4) && d.n > this.tag.n && (id === this.tag.it || id === this.hostId) && typeof d.w === 'string' && this.players.has(d.w) && num(d.t, TAG_TIME + 5) && d.t >= this.tag.since - 1) this.tagged(d.w, d.t, d.n);
    else if (d.k === 'shot' && this.playing('guns', id) && nums(d.p, 3, 5000) && nums(d.d, 3, 1.1) && typeof d.w === 'string') this.onShot(p, d.p, d.d, d.w);
    else if (d.k === 'hit' && this.playing('guns', id) && this.racing) { const t = now(); if (t - (this.struck.get(id) ?? -1e9) < 120) return; this.struck.set(id, t); this.onHit(p); }      // nobody can shoot faster than the gun does
    else if (d.k === 'down' && this.playing('guns', id) && typeof d.b === 'string') this.downed(id, d.b);
    else if (d.k === 'pts' && this.playing('park', id) && num(d.v, 1e6) && d.v > (this.scores.get(id) ?? 0)) this.scores.set(id, d.v);
    else if (d.k === 'ko') this.onKnockout(p);
    else if (d.k === 'say' && Number.isInteger(d.i)) { if (PHRASES[d.i as number]) this.line_(id, d.i as number, -1, -1); else if (d.i === -1 && DRONES[d.w as number] && DRONES[d.g as number]) this.line_(id, -1, d.w as number, d.g as number); }
    else if (d.k === 'swap' && typeof d.w === 'string') this.trade(id, d.w);
  }
  private getState(s: unknown) {
    const o = s as Shared; if (!o || typeof o !== 'object' || !Array.isArray(o.order) || !Array.isArray(o.grid) || !num(o.round, 1e6)) return;
    const city = o.city === 'meridian' || CAPITALS.some(c => c.id === o.city) ? o.city : ''; if (!city) { this.note = 'The host is in a city this version does not have. Reload the page.'; this.onChange(); return; }
    const m = this.players.get(this.me), host = this.players.get(this.hostId); if (!m || !host) return;
    const fresh = o.phase === 'race' && (this.state.phase !== 'race' || o.round !== this.state.round), ids = (a: unknown[]) => a.slice(0, MAX).map(String);
    const mine = this.state.weather; this.state = { city, weather: ['clear', 'overcast', 'fog', 'rain'].includes(o.weather) ? o.weather : 'clear', order: ids(o.order), phase: o.phase === 'race' ? 'race' : 'lobby', round: o.round, grid: ids(o.grid), game: o.game in LENGTH ? o.game : 'race', drones: (Array.isArray(o.drones) ? o.drones : []).slice(0, MAX).map(x => Number.isInteger(x) && DRONES[x] ? x : -1) };
    this.save(); this.sync();
    if (this.owed && this.state.phase === 'lobby') {      // your room again, in the city you are in now
      this.owed = false; this.state.city = this.world(); this.state.weather = mine; this.rank = m.rank = host.rank - 1; this.hello(); return;
    }
    if (city !== this.world() && !this.owed) { this.remember(false); this.onCity(city); return; }      // you follow: not the host any more, even if you stood in for a moment
    if (this.rank >= BACK) { this.rank = m.rank = Math.max(...[...this.players.values()].map(p => p.rank).filter(r => r < BACK)) + 1; this.hello(); }
    if (fresh) this.line(); else if (this.state.phase === 'lobby' && !this.goAt && !this.results.size) this.onAbort(); this.onChange();
  }
  private getPose(d: unknown, id: string) {
    const p = this.players.get(id); if (!p || !nums(d, 14, 1e13)) return; p.seen = now(); const q = d.slice(4, 8), l = Math.hypot(...q);
    if (!d.slice(1, 4).every(v => Math.abs(v) < 5000) || !d.slice(8, 11).every(v => Math.abs(v) < 120) || l < 0.5 || l > 2) return;
    p.pose = { at: d[0] - p.off, p: d.slice(1, 4), q: q.map(v => v / l), v: d.slice(8, 11), next: Math.max(0, Math.min(99, d[11] | 0)), ph: d[12] | 0, thr: Math.max(0, Math.min(1, d[13])) };
  }

  /* ---------- the race ---------- */
  private line() {
    this.tag = { it: '', since: 0, n: 0, had: new Map() }; this.scores.clear(); this.fell.clear(); this.struck.clear(); this.goAt = 0; this.waitGo = now() + 20000; this.course = null; this.courses.clear(); this.away.clear(); this.results.clear(); this.progress.clear(); for (const p of this.players.values()) { p.pose = null; }
    this.onChange(); if (this.racing) this.onGrid(Math.max(0, this.state.grid.indexOf(this.me)));
  }
  /* ---------- tag ---------- */
  private tagged(to: string, t: number, n: number) { const T = this.tag, from = T.it; T.had.set(from, (T.had.get(from) ?? 0) + Math.max(0, t - T.since)); T.it = to; T.since = t; T.n = n; this.onTag(from, to); }
  /** You are "it" and touched somebody. Only "it" can say so, so two devices never disagree about it (the host steps in when "it" has left). */
  passTag(to: string, t: number) { const n = this.tag.n + 1; this.send({ k: 'tag', r: this.state.round, n, w: to, t: +t.toFixed(2) }); this.tagged(to, t, n); }
  /** Seconds this pilot has been "it". */
  tagTime(id: string, at: number) { const T = this.tag; return (T.had.get(id) ?? 0) + (T.it === id ? Math.max(0, at - T.since) : 0); }
  /* ---------- shooting, and the park ---------- */
  private playing(g: Game, id: string) { return this.state.game === g && this.state.phase === 'race' && !!this.goAt && this.state.grid.includes(id); }
  shot(p: number[], d: number[], to: string) { this.send({ k: 'shot', p: p.map(v => +v.toFixed(2)), d: d.map(v => +v.toFixed(3)), w: to }); }
  /** Your bolt reached them. Their own device decides what it does to them. */ strike(to: string) { this.send({ k: 'hit' }, to); }
  /** You are out, and who did it: only you say so, so the points are the same everywhere. */
  down(by: string) { this.send({ k: 'down', b: by }); this.downed(this.me, by); }
  private downed(who: string, by: string) {
    const a = this.players.get(who), b = this.players.get(by), t = now(); if (!a || !b || who === by || !this.state.grid.includes(by) || t - (this.fell.get(who) ?? -1e9) < 900) return;
    this.fell.set(who, t); this.scores.set(by, (this.scores.get(by) ?? 0) + 1); this.onDown(a, b);
  }
  points(v: number) { if (v <= (this.scores.get(this.me) ?? 0)) return; this.scores.set(this.me, v); this.send({ k: 'pts', v }); }
  /** Best first. */
  ranking() { return [...this.players.values()].filter(p => this.results.has(p.id) || this.state.grid.includes(p.id)).map(p => ({ id: p.id, name: p.name, n: this.scores.get(p.id) ?? 0 })).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)); }
  private drop(id: string) { this.away.delete(id); this.state.grid = this.state.grid.filter(x => x !== id); this.settle(); this.onChange(); }
  private gone(id: string) { if (!this.players.delete(id)) return; const wasRace = this.state.phase === 'race'; this.tidy(); if (wasRace && !this.results.has(id) && this.state.grid.includes(id)) this.away.set(id, now() + AWAY); this.lonely = now(); this.share(); this.tryGo(); this.onChange(); }
  /** One minute after the winner everybody is called in; after 15 minutes in any case. */
  get timeUp() { const c = this.clock(); const len = LENGTH[this.state.game]; if (len) return c !== null && c > len + 8; return c !== null && c > (this.results.size ? Math.min(...this.results.values()) + 60 : 900); }
  private settle() {
    if (!this.isHost || this.state.phase !== 'race') return;
    if (this.state.grid.every(id => this.results.has(id)) || this.timeUp) { this.state.phase = 'lobby'; this.share(); this.onChange(); }
  }
  /** Finished pilots by time, then the others by how far they are. */
  standings(): { id: string; name: string; time: number | null; next: number }[] {
    const ids = new Set([...this.state.grid, ...this.results.keys()]);
    return [...ids].filter(id => this.players.has(id)).map(id => ({ id, name: this.players.get(id)!.name, time: this.results.get(id) ?? null, next: this.players.get(id)!.pose?.next ?? 0, far: this.progress.get(id) ?? 1e9 }))
      .sort((a, b) => a.time !== null || b.time !== null ? (a.time ?? 1e9) - (b.time ?? 1e9) : b.next - a.next || a.far - b.far || (a.id < b.id ? -1 : 1));
  }
  private tidy() {
    if (!this.isHost) return; const o = this.state.order; o.forEach((id, i) => { if (!this.players.has(id)) { o[i] = ''; this.state.drones[i] = -1; } });
    for (const id of [...this.players.keys()].sort()) if (!o.includes(id)) { const i = o.indexOf(''); let k = i; if (i >= 0) o[i] = id; else k = o.push(id) - 1; this.state.drones[k] = -1; this.deal(id, this.players.get(id)!.drone); }
    this.sync();
  }
  private tick() {
    for (const id of this.players.keys()) if (id !== this.me) this.ping(id);
    for (const [id, t] of [...this.away]) if (now() > t) this.drop(id);
    if (this.isHost) {
      if (this.rank >= BACK && this.players.size > 1 && now() - this.since > (this.owed ? 3000 : 7000)) { this.rank = this.players.get(this.me)!.rank = this.owed ? 0 : 1; this.hello(); }      // nobody hosts this room: you do
      if (this.rank < BACK) this.owed = false; if (++this.beat % 3 === 0) this.share();      // again now and then: somebody may have missed a change of host
      else if (this.rank >= NEW && this.players.size < 2 && !this.met && recentOf(this.code) && now() - this.since > 12000) { this.rank = this.players.get(this.me)!.rank = 10 + (Date.now() - Date.UTC(2026, 0, 1)) / 6e6; this.hello(); }      // first one back in an old room: the later ones come to your city. Earlier = lower, and the one who made it (0) stays first
    } else if (this.state.phase === 'race' && !this.goAt) this.send({ k: 'when', r: this.state.round }, this.hostId);
    this.remember(this.owed || this.isHost && this.rank < BACK);
    if (this.isHost && this.state.game === 'tag' && this.state.phase === 'race' && (this.clock() ?? -1) > 0 && !(this.players.has(this.tag.it) && this.state.grid.includes(this.tag.it))) { const g = this.state.grid.filter(id => this.players.has(id)); if (g.length) this.passTag(g[Math.floor(Math.random() * g.length)], this.clock()!); }      // "it" has left
    this.tryGo(); this.settle(); if (!this.isHost) this.sync();
    if (this.players.size < 2 && (this.rank > 0 || recentOf(this.code)?.who.length) && !this.note && now() - this.lonely > 25000) { this.note = this.met ? 'The others have left. You see them here as soon as they come back.' : recentOf(this.code) ? 'Nobody here yet. You can fly already: friends who open the room come to your city.' : 'Nobody here yet. Check the code, and that your friend still has the room open.'; }
    this.onChange();
  }
}
