import * as THREE from 'three';
import { capitalInfo, visitCapital } from '../capital';
import { QuickChat, esc } from '../race/chat';
import { nameTag } from '../race/nametag';
import { codeFromLink, FORM_TIME, MAX, RANGE_TIME, Party, PH, type Game, type Kind, type Player, type Pose } from '../race/party';
import { RoomDialog } from '../race/room';
import { CRAFTS, type CraftId } from './craft';
import type { Airplane } from './physics';
import type { Places } from './places';
import type { Range } from './range';
import type { Scenery } from './scenery';
import type { Shell, Shells } from './shells';
import type { Passing, PlaneSound } from './sound';
import './friends.css';

// Planes with friends: the same rooms as the drones (race/party.ts), with what airplanes need: the others in the sky, a way to find them, and four
// games. In a game everybody sits in the aircraft of the host, so it is the same for all (on the bombing range always in the fighter). Nobody flies before GO: aircraft cannot wait in the air, so time stands still.

/** The place in CRAFTS is what goes over the wire: add new aircraft at the end, and raise the number in `app`. */
export const PLANE_ROOM: Kind = {
  app: 'upsyfly-pilot-2', key: 'skyline.room.plane', word: 'aircraft', craft: CRAFTS.map(([id, name]) => ({ name, line: { sky: 'Light aircraft', heli: 'Helicopter', viper: 'Fighter', jet: 'Passenger jet' }[id], img: `./planes/${id}.webp` })), unique: false,
  games: [{ id: 'rings', name: 'Ring race', text: 'First one around the city wins.' }, { id: 'land', name: 'Landing contest', text: 'One try each. Best score wins.' }, { id: 'form', name: 'Formation', text: 'One leads. Every second close to them is a point.' }, { id: 'range', name: 'Bombing range', text: 'All in the fighter. Six smoke bombs each, best aim wins.' }],
  sky: /^(day|evening|night)-(0|8|16)$/, far: 40000, fast: 900, ring: 200, ready: 'Wait until the aircraft have loaded.'
};
const KT = 0.514444, R2D = 57.29578, { clamp } = THREE.MathUtils, WHEELS = 1, UP = new THREE.Vector3(0, 1, 0);
/** From … to: how close is "in formation", metres. And how wide the aircraft is, for bumping into each other. Speeds in knots: a game, slowest and fastest to join a friend. */
const SIZE: Record<CraftId, { near: number; far: number; wide: number; kt: number; lo: number; hi: number; back: number }> = { sky: { near: 18, far: 110, wide: 11, kt: 105, lo: 75, hi: 115, back: 90 }, heli: { near: 18, far: 110, wide: 11, kt: 80, lo: 0, hi: 110, back: 90 }, viper: { near: 20, far: 220, wide: 10, kt: 380, lo: 250, hi: 520, back: 170 }, jet: { near: 45, far: 320, wide: 27, kt: 260, lo: 210, hi: 310, back: 240 } };
const nth = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`, ids = CRAFTS.map(c => c[0]), sec = (t: number) => t < 60 ? `${t.toFixed(1)} s` : `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** Read before anything else: choosing the city cleans the address. */ const LINK = codeFromLink();

/** What the page lends to the room. */
export interface Cockpit {
  S: Scenery; places: Places; range: Range; /** One step of the bombing range: your average, your best on each circle, and whether all six are down. */ bombs(dt: number): { score: number; best: number[]; done: boolean }; snd: PlaneSound; shells: Shells; cam: THREE.PerspectiveCamera; world: string; /** An aircraft to make the casts with. */ spare(c: CraftId): Airplane;
  a(): Airplane; craft(): CraftId; state(): 'load' | 'menu' | 'fly' | 'end'; xr(): boolean; rest(): number;
  /** Into this aircraft (only for now, or for good). */ sit(c: CraftId, keep: boolean): void; begin(id: string): void; /** In the air, trimmed, at this speed. */ place(p: THREE.Vector3, hdg: number, kt: number): void;
  /** The flight is over: show this. */ over(html: string): void; /** The same card with newer numbers. */ news(html: string): void; home(): void; redraw(): void; flash(s: string): void; city(): void; sky(): string; /** What the host has set; null = your own again. */ setSky(s: string | null): void; full(): void
}
interface Pal { shell: Shell; craft: number; name: string; color: string; tag: THREE.Sprite; dot: THREE.Sprite; pin: HTMLElement; pos: THREE.Vector3; vel: THREE.Vector3; err: THREE.Vector3; q: THREE.Quaternion; last: Pose | null; ph: number; seen: boolean; hum: Passing | null; cool: number }
interface Run { game: Game; slot: number; next: number; missed: number; d: number; score: number; over: boolean; down: number; safe: boolean; told: string; sent: number; close: number; began: boolean }

export class Friends {
  readonly party: Party; readonly room: RoomDialog; run: Run | null = null; private chat: QuickChat; private pals = new Map<string, Pal>(); private sent = 0; private beeped = 0; private mine = false; private safeUntil = 0; private newsT = 0; private label = '';
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private m = new THREE.Quaternion(); private pins = document.createElement('div'); private glow: THREE.Texture;
  constructor(private C: Cockpit) {
    const P = this.party = new Party(() => C.world, () => ids.indexOf(C.craft()), C.sky(), PLANE_ROOM);
    this.room = new RoomDialog(P, { drone: () => ids.indexOf(C.craft()), setDrone: i => { if (C.state() === 'menu' && !this.run) { C.sit(ids[i], true); C.home(); } else C.flash('Land this one first. You change aircraft on the main screen.'); }, cityName: () => capitalInfo(C.world)?.name ?? 'Meridian', city: () => C.city(), own: () => false, weather: () => C.sky(), start: g => { C.full(); P.start(g); }, fly: () => { C.full(); this.roam(); }, busy: () => C.state() === 'fly', join: () => { } });
    this.chat = new QuickChat(P); P.onChat = l => { if (!this.room.open) this.chat.add(l); if (C.xr()) C.flash(`${l.name}: ${l.text}`); };
    P.onChange = () => { if (this.room.open) this.room.render(); const s = P.inRoom && !P.isHost && P.state.order.length ? P.state.weather : null; C.setSky(s); const l = `${P.status}${P.players.size}${P.canStart}${P.state.phase}${P.isHost}${[...P.players.values()].map(p => p.name)}`; if (l !== this.label) { this.label = l; if (!P.inRoom) { this.clear(); if (this.run && !this.run.over) { this.run = null; C.home(); } } C.redraw(); } };
    P.onGrid = slot => this.grid(slot); P.onCourse = rows => { if (this.run?.game === 'rings') { C.places.setRings(rows); this.line_(); } if (this.run?.game === 'range') { C.range.use(rows); this.line_(); } this.beeped = 4; };
    P.onBomb = (p, v, who) => { if (this.run?.game === 'range') C.range.ghost(p, v, who.id, P.color(who.id)); };
    P.onAbort = () => { if (this.run && !this.run.over) { this.run = null; C.home(); this.room.show(); } };
    P.onBump = (_v, who) => { const r = this.pals.get(who.id); if (this.phase() === PH.fly && r && r.pos.distanceTo(C.a().pos) < 400) this.crash(who.name); };
    P.onCity = id => {      // the host is in another city: go there and come back into the same room
      const K = 'skyline.room.city'; let again = false; try { again = sessionStorage.getItem(K) === `${P.code}:${id}`; sessionStorage.setItem(K, `${P.code}:${id}`); } catch { again = true; }
      if (again) { P.note = `The host flies in ${capitalInfo(id)?.name ?? 'Meridian'}. Pick that city, then join again.`; this.room.render(); return; } visitCapital(id); location.reload();
    };
    this.pins.id = 'fpins'; document.body.append(this.pins); const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d')!, q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(0.3, 'rgba(255,255,255,.7)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); this.glow = new THREE.CanvasTexture(cv);
  }
  /** The page is ready: into the room of the link, or back into the one you were in. */
  ready() {
    const P = this.party, back = Party.remembered(PLANE_ROOM.key); P.setHere(true); if (location.hash.includes('room=')) history.replaceState(null, '', location.pathname + location.search); if (LINK && LINK !== back?.code) { void P.enter(LINK, false); this.room.show(); } else if (back) void P.enter(back.code, back.host, true);
    addEventListener('hashchange', () => { const c = codeFromLink(); if (c && c !== P.code) location.reload(); });
  }
  /** What the host set changes the sky of everybody. */
  sky() { this.party.setWeather(this.C.sky()); }

  /* ---------- who is flying ---------- */
  get inRoom() { return this.party.inRoom; }
  /** Friends in the air or on the runway right now. */
  around(): Player[] { const now = performance.now(), P = this.party; return P.inRoom ? P.list.filter(p => p.id !== P.me && p.pose && p.pose.p.length && now - p.pose.at < 3000 && p.pose.ph !== PH.done) : []; }
  /** For the map in the cockpit. */
  dots() { return [...this.pals.values()].filter(r => r.seen).map(r => ({ x: r.pos.x, z: r.pos.z, name: r.name, color: r.color })); }
  private phase(): number { const s = this.C.state(), a = this.C.a(); return s === 'end' ? a.crashed ? PH.crash : PH.safe : s !== 'fly' ? PH.safe : this.run ? PH.safe : a.crashed ? PH.crash : a.onGround ? PH.wait : performance.now() < this.safeUntil ? PH.safe : PH.fly; }

  /* ---------- flying around together ---------- */
  /** Just fly, from the runway or the pad. */
  roam() { this.start(() => this.C.begin(this.C.craft() === 'heli' ? 'hover' : 'runway')); }
  /** Two friends who pick the same flight must not start inside each other. */
  private spread(id: string) { const C = this.C, a = C.a(), s = this.party.slot(this.party.me) % MAX, w = SIZE[C.craft()].wide * 2.4, h = a.euler.hdg; if (!s) return; if (id === 'hover') a.pos.z += s * 24; else if (a.onGround || id === 'runway' || id === 'cold') a.pos.z -= s * w * 1.6; else { a.pos.x += Math.cos(h) * s * w; a.pos.z += Math.sin(h) * s * w; } }
  /** Behind a friend, going the same way. */
  goTo(f: Player) {
    const C = this.C, s = f.pose; if (!s?.p.length) { C.flash(`${f.name} is not flying right now.`); return; } const k = SIZE[C.craft()], p = new THREE.Vector3().fromArray(s.p), v = new THREE.Vector3().fromArray(s.v), sp = v.length(), low = s.ph === PH.wait || sp < 12, e = new THREE.Vector3(0, 0, -1).applyQuaternion(this.m.fromArray(s.q)), h = low ? Math.atan2(e.x, -e.z) : Math.atan2(v.x, -v.z), D = low ? Math.max(900, k.back * 6) : k.back + sp * 0.4;
    p.x += Math.cos(h) * D * 0.16 - Math.sin(h) * D; p.z += Math.sin(h) * D * 0.16 + Math.cos(h) * D; /* not straight behind: your own aircraft would hide them in the outside view */ p.y += low ? D * 0.16 : -D * (C.craft() === 'viper' ? 0.09 : 0.03); /* a little lower: above your own dashboard */ for (let i = 0; i <= 8; i++) p.y = Math.max(p.y, C.S.solidAt(p.x + Math.sin(h) * D * i / 8, p.z - Math.cos(h) * D * i / 8) + 45); this.start(() => { C.begin(C.craft() === 'viper' ? 'runway' : 'air'); C.place(p, h, clamp(low ? k.kt : sp / KT, k.lo, k.hi)); }); this.safeUntil = performance.now() + 7000; C.flash(`You are behind ${f.name}.`);
  }
  private start(f: () => void) { this.mine = true; try { this.leave(); this.room.hide(); f(); } finally { this.mine = false; } }
  /** You start another flight, or go back to the main screen: out of the game, not out of the room. */
  starting() { if (!this.mine) this.leave(); }
  begun(id: string) { this.up = true; this.safeUntil = performance.now() + 5000; if (this.party.inRoom && !this.party.racing) this.spread(id); }
  private leave() { const r = this.run; this.run = null; this.C.places.setRings(null); if (r && !r.over) this.party.quit(); }

  /* ---------- a game ---------- */
  private grid(slot: number) {
    const C = this.C, P = this.party, g = P.state.game, c = g === 'range' ? 'viper' : ids[P.state.v ?? 0]; this.mine = true; this.run = null; this.room.hide();
    try { if (C.craft() !== c) C.sit(c, false); C.begin(g === 'range' ? 'range' : g === 'land' ? c === 'heli' ? 'roof' : 'final' : c === 'viper' ? 'runway' : 'air'); } finally { this.mine = false; } P.hello();
    this.run = { game: g, slot, next: 0, missed: 0, d: 0, score: 0, over: false, down: 0, safe: false, told: '', sent: 0, close: 0, began: false }; const rows = g === 'rings' ? C.places.circuit(c) : g === 'range' ? C.range.rows() : [[0, 500, 0, 0, 0, -1, 10]]; if (g === 'rings') C.places.setRings(rows); if (g !== 'land') this.line_(); P.gridReady(rows); C.redraw();
  }
  /** Side by side in the air, before the first ring; or the leader in front and the others behind. */
  private line_() {
    const C = this.C, r = this.run!, k = SIZE[C.craft()], v = k.kt * KT, gap = k.wide * 2.6; let p: THREE.Vector3, h: number;
    if (r.game === 'rings') { const g = C.places.rings[0]; h = Math.atan2(g.n.x, -g.n.z); p = g.p.clone(); p.x -= Math.sin(h) * v * 12; p.z += Math.cos(h) * v * 12; const s = (r.slot % 4 - 1.5) * gap; p.x += Math.cos(h) * s; p.z += Math.sin(h) * s; if (r.slot > 3) p.y += gap; }
    else if (r.game === 'range') { const g = C.range.targets[0]; h = 0; p = new THREE.Vector3(g.x + (r.slot % 4 - 1.5) * gap, g.y + 240 + (r.slot > 3 ? gap : 0), g.z + 6000); }
    else { h = 0.2; const lead = this.party.tag.it === this.party.me; p = new THREE.Vector3(0, 0, 3200); if (!lead) { const s = (r.slot % 2 ? 1 : -1) * (1 + (r.slot >> 1)) * gap, b = k.back + (r.slot >> 1) * gap; p.x += Math.cos(h) * s - Math.sin(h) * b; p.z += Math.sin(h) * s + Math.cos(h) * b; } }
    let hi = 0; for (let i = 0; i < 20; i++) hi = Math.max(hi, C.S.solidAt(p.x + Math.sin(h) * v * i, p.z - Math.cos(h) * v * i)); p.y = Math.max(r.game === 'form' ? hi + (C.craft() === 'heli' ? 130 : C.craft() === 'sky' ? 260 : 600) : p.y, hi + 50); C.place(p, h, k.kt);
  }
  /** Nobody moves before GO. */
  get hold() { const r = this.run; if (!r || r.over) return false; const c = this.party.clock(); return c === null || c < 0; }
  /** A contest: the landing help is off for everybody. */
  get solo() { return !!this.run && this.run.game === 'land'; }
  /** Here the game has the say, not the lesson of the aircraft. */
  get rules() { return !!this.run && !this.run.over && this.run.game !== 'land'; }
  /** Here the lesson still speaks and shows the way: the bombing range. */
  get taught() { return this.rules && this.run!.game === 'range'; }
  /** You let one go: the others see it fall. */
  dropped(p: THREE.Vector3, v: THREE.Vector3) { if (this.playing && this.run!.game === 'range') this.party.bomb(p.toArray(), v.toArray()); }
  get playing() { return !!this.run && !this.run.over; }
  private lead() { return this.pals.get(this.party.tag.it); }

  /** One step of a flight in a game. */
  tick(dt: number) {
    const r = this.run, C = this.C, P = this.party; if (!r || r.over) return; const t = P.clock() ?? 0, a = C.a(); if (!r.began) { r.began = true; if (r.game === 'form') { const i = P.tag.it; if (i === P.me) C.flash('You lead. Slow, wide turns: they have to follow.'); } }
    if (r.game === 'range') { const b = C.bombs(dt); if (b.score > r.score) { r.score = b.score; P.points(+r.score.toFixed(1)); } if (b.done || t >= RANGE_TIME && (!C.range.falling || t > RANGE_TIME + 7)) { r.told = b.best.map((n, i) => `Circle ${i + 1}: <b>${n.toFixed(1)}</b>`).join(' · '); P.finish(+t.toFixed(2)); this.end(); return; } }
    if (a.crashed) { if (r.game === 'land') { this.landed(0, `The aircraft is lost. ${esc(a.crashed)}`); return; } if ((r.down += dt) > 1.8) this.back(); return; }
    if (r.game === 'rings') {
      const R = C.places.rings, g = R[r.next]; if (!g) return; const d = this.a.copy(a.pos).sub(g.p).dot(g.n), off = Math.sqrt(Math.max(0, a.pos.distanceToSquared(g.p) - d * d)); P.progress.set(P.me, a.pos.distanceTo(g.p));
      if (d >= 0 && r.d < 0 && off < Math.max(1200, g.r * 40)) { if (off < g.r) C.snd.ding(); else { r.missed++; C.flash('Missed: 6 seconds more.'); C.snd.click(); } r.next++; r.d = -1; if (r.next === R.length) { const T = +(t + r.missed * 6).toFixed(2); P.finish(T); this.end(); } else r.d = this.a.copy(a.pos).sub(R[r.next].p).dot(R[r.next].n); } else r.d = d;
    } else if (r.game === 'form') {
      const l = this.lead(), k = SIZE[C.craft()], D = l ? l.pos.distanceTo(a.pos) : 1e9; r.close = D; if (P.tag.it !== P.me && l?.seen && D > k.near && D < k.far) r.score += dt; if ((r.sent += dt) > 1) { r.sent = 0; P.points(+r.score.toFixed(1)); }
      if (t >= FORM_TIME || t > 1 && P.state.grid.length < 2) {      // the time is up, or everybody else has left
        P.points(+r.score.toFixed(1)); P.finish(FORM_TIME); this.end(); return; }
    }
    if (P.timeUp && !r.over) this.end();
  }
  /** After a crash: back at your last ring, or behind the leader. */
  private back() {
    const C = this.C, r = this.run!, k = SIZE[C.craft()]; r.down = 0; if (r.game === 'rings') { const R = C.places.rings, g = R[r.next - 1], n = R[r.next]; if (!g) { this.line_(); return; } const p = g.p.clone().addScaledVector(g.n, 25), h = Math.atan2(n.p.x - p.x, -(n.p.z - p.z)); C.place(p, h, k.kt); r.d = -1; return; }
    if (r.game === 'range') { this.line_(); return; } const l = this.lead(); if (!l) { this.line_(); return; } const v = l.vel, h = Math.atan2(v.x, -v.z), p = l.pos.clone(); p.x -= Math.sin(h) * k.far * 2; p.z += Math.cos(h) * k.far * 2; p.y = Math.max(p.y + 20, C.S.solidAt(p.x, p.z) + 80); C.place(p, h, k.kt);
  }
  /** The landing contest: your one landing. */
  landed(score: number, text: string) { const r = this.run; if (!r || r.over) return; r.score = score; r.told = text; this.party.points(score); this.party.finish(+(this.party.clock() ?? 1).toFixed(2)); this.end(); }
  private end() { const r = this.run!; r.over = true; this.C.snd.ding(); this.C.places.setRings(null); this.C.over(this.card()); this.newsT = 0; }
  /** Who is where, as long as the others are still flying. */
  card() {
    const r = this.run!, P = this.party, on = P.state.phase === 'race', row = (i: number, n: string, me: boolean, v: string) => `<li${me ? ' class="me"' : ''}><i>${i + 1}</i><b>${esc(n)}${me ? ' (you)' : ''}</b><span>${v}</span></li>`; let rows: string[], head = '';
    if (r.game === 'rings') { const S = P.standings(), me = S.findIndex(s => s.id === P.me); head = S[me]?.time != null ? me === 0 && S.length > 1 ? 'You won!' : `${nth(me + 1)} place` : 'Time is up'; rows = S.map((s, i) => row(i, s.name, s.id === P.me, s.time !== null ? sec(s.time) : on ? `at ring ${s.next + 1}` : 'not finished')); if (r.missed) head += `, ${r.missed} missed`; }
    else { const L = P.ranking(), it = r.game === 'form' ? P.tag.it : ''; const S = L.filter(s => s.id !== it), me = S.findIndex(s => s.id === P.me), done = (id: string) => P.results.has(id) || !on; rows = S.map((s, i) => row(i, s.name, s.id === P.me, r.game === 'form' ? `${Math.round(s.n)} points` : done(s.id) ? r.game === 'range' ? s.n.toFixed(1) : `${Math.round(s.n)} / 100` : 'still flying')); for (const l of L) if (l.id === it) rows.push(`<li><i></i><b>${esc(l.name)}${l.id === P.me ? ' (you)' : ''}</b><span>the leader</span></li>`); const all = S.every(s => done(s.id)); head = it === P.me ? 'You led them' : !all ? r.game === 'form' ? 'Time' : 'Wait for the others' : me === 0 && S.length > 1 ? 'You won!' : S.length > 1 ? `${nth(me + 1)} place` : 'Done'; }
    return `<strong class="fh">${head}</strong>${r.told ? `<br>${r.told}` : ''}<ol class="ftab">${rows.join('')}</ol>`;
  }
  get title() { const r = this.run; return r ? PLANE_ROOM.games.find(g => g.id === r.game)!.name : ''; }

  /** What to read while you fly, or null: then the coach speaks. */
  line(): string | null {
    const r = this.run, P = this.party, C = this.C; if (!r || r.over) return null; const c = P.clock(); if (c === null) return 'Waiting for everybody to be ready'; if (c < 0) { const n = Math.ceil(-c); return n > 3 ? { rings: 'Get ready. Miss a ring: 6 seconds more.', land: 'Get ready. No landing help, for nobody.', range: 'Get ready. Six bombs, three circles. Your best bomb on each one counts.', form: this.party.tag.it === P.me ? 'Get ready. You lead.' : `Get ready. ${esc(P.players.get(P.tag.it)?.name ?? 'Somebody')} leads.` }[r.game as 'rings'] : `<b class="cnt">${n}</b>`; } if (C.a().crashed && r.game !== 'land') return 'Back in a moment.';
    if (r.game === 'rings') { const S = P.standings(), i = S.findIndex(s => s.id === P.me), g = C.places.rings[r.next]; return g ? `${c < 1.5 ? '<b>GO!</b> ' : ''}Ring <b>${r.next + 1} / ${C.places.rings.length}</b>, ${nth(i + 1)} of ${S.length}. ${c.toFixed(0)} seconds${r.missed ? `, ${r.missed} missed` : ''}.${this.where(g.p, 22)}` : ''; }
    if (r.game === 'form') { const left = Math.max(0, FORM_TIME - c).toFixed(0), l = this.lead(), k = SIZE[C.craft()]; if (P.tag.it === P.me) { const n = [...this.pals.values()].filter(q => q.seen && q.pos.distanceTo(C.a().pos) < k.far && q.pos.distanceTo(C.a().pos) > k.near).length; return `You lead. <b>${n}</b> in formation. Turn slowly. ${left} seconds left.`; } if (!l) return 'The leader is not here right now.'; const D = r.close, s = `<b>${Math.round(r.score)}</b> points, ${left} seconds left.`; return D < k.near ? `<em>TOO CLOSE</em> Drop back a little. ${s}` : D < k.far ? `<em class="ok">IN FORMATION</em> ${s}` : `${esc(l.name)} is <b>${D > 950 ? `${(D / 1000).toFixed(1)} km` : `${Math.round(D / 10) * 10} m`}</b> away. Get within ${k.far} m.${this.where(l.pos, 12)} ${s}`; }
    return null;
  }
  /** Behind what the coach says on the range: your place and the time. */
  standing() { if (!this.taught) return ''; const P = this.party, L = P.ranking(), i = L.findIndex(s => s.id === P.me), left = Math.max(0, RANGE_TIME - (P.clock() ?? 0)); return ` <small>${L[0]?.n ? `${nth(i + 1)} of ${L.length}, ` : ''}${left.toFixed(0)} s left</small>`; }
  private where(p: THREE.Vector3, min: number) { const a = this.C.a(), d = wrap(Math.atan2(p.x - a.pos.x, -(p.z - a.pos.z)) - a.euler.hdg) * R2D, up = p.y - a.pos.y, far = Math.hypot(p.x - a.pos.x, p.z - a.pos.z); return Math.abs(d) > min ? ` It is to your <b>${d > 0 ? 'right' : 'left'}</b>.` : Math.abs(up) > 30 + far * 0.08 ? ` It is <b>${up > 0 ? 'above' : 'below'}</b> you.` : ''; }
  /** Where the game wants you, for the map and the light beam. */
  goal(): { x: number; y: number; z: number; beam: boolean } | null { const r = this.run; if (!r || r.over) return null; if (r.game === 'rings') { const g = this.C.places.rings[r.next]; return g ? { x: g.p.x, y: g.p.y, z: g.p.z, beam: false } : null; } if (r.game === 'form' && this.party.tag.it !== this.party.me) { const l = this.lead(); return l ? { x: l.pos.x, y: l.pos.y, z: l.pos.z, beam: false } : null; } return null; }

  /* ---------- the others in your sky ---------- */
  clear() { for (const r of this.pals.values()) this.free(r); this.pals.clear(); }
  private free(r: Pal) { r.shell.root.removeFromParent(); r.tag.removeFromParent(); r.tag.material.map?.dispose(); r.tag.material.dispose(); r.dot.removeFromParent(); r.dot.material.dispose(); r.pin.remove(); r.hum?.stop(); }
  private make(p: Player, color: string): Pal {
    const id = ids[p.drone] ?? 'sky', shell = this.C.shells.make1(id, this.C.spare(id)), tag = nameTag(p.name, color), dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })), pin = document.createElement('div'); pin.hidden = true; pin.style.setProperty('--c', color); pin.innerHTML = `<i></i><b>${esc(p.name)}</b><span></span>`; this.pins.append(pin); shell.root.visible = dot.visible = false; (tag.material as THREE.SpriteMaterial).fog = false; this.C.S.scene.add(shell.root, tag, dot);
    return { shell, craft: p.drone, name: p.name, color, tag, dot, pin, pos: new THREE.Vector3(), vel: new THREE.Vector3(), err: new THREE.Vector3(), q: new THREE.Quaternion(), last: null, ph: 0, seen: false, hum: null, cool: 0 };
  }
  /** Once per picture: tell them where you are, and draw them. */
  update(dt: number, camPos: THREE.Vector3, camQ: THREE.Quaternion, t: number) {
    const P = this.party, C = this.C, now = performance.now(), a = C.a(), st = C.state(), air = st === 'fly' || st === 'end' || st === 'menu' && !!C.a() && this.up; this.chat.show(P.inRoom && !C.xr() && !this.room.open, st === 'fly' && P.players.size > 1); if (!P.inRoom) return;
    if (air && now - this.sent > 62) {
      this.sent = now; const still = st !== 'fly' || this.hold || a.crashed, j = a as unknown as { gearDown?: boolean; burn?: number; n1?: number }; P.sendPose({ p: a.pos.toArray(), q: a.quat.toArray(), v: still ? [0, 0, 0] : a.vel.toArray(), next: this.run?.next ?? 0, ph: this.phase(), thr: C.craft() === 'viper' ? j.burn ?? 0 : a.running ? 0.3 + 0.7 * a.ctl.throttle : 0, x: j.gearDown === false ? 0 : WHEELS }); const m = P.players.get(P.me); if (m) m.pose = { at: now, p: [], q: [], v: [], next: this.run?.next ?? 0, ph: 0, thr: 0, x: 0 };
    }
    if (this.run && !this.run.over) { const c = P.clock(); if (c !== null && c < 1) { const n = Math.max(0, Math.ceil(-c)); if (n < this.beeped && n <= 3) { this.beeped = n; C.snd.count(n === 0); } } if (this.run.game === 'rings') C.places.ringAt(this.run.next, t); } else if (this.run && st === 'end') { if (this.run.game === 'range') C.range.tick(dt); if ((this.newsT -= dt) < 0) { this.newsT = 0.5; C.news(this.card()); } }
    for (const [id, r] of this.pals) if (!P.players.has(id)) { this.free(r); this.pals.delete(id); }
    const list: [number, Pal][] = []; this.c.copy(camPos);
    for (const pl of P.players.values()) {
      if (pl.id === P.me || !pl.pose || !pl.pose.p.length) continue; let r = this.pals.get(pl.id); const s = pl.pose, color = P.color(pl.id); if (r && (r.craft !== pl.drone || r.name !== pl.name || r.color !== color)) { this.free(r); this.pals.delete(pl.id); r = undefined; } if (now - s.at > 3000 && !r) continue; if (!r) this.pals.set(pl.id, r = this.make(pl, color));
      const age = clamp((now - s.at) / 1000, 0, 0.8), at = this.a.fromArray(s.p).addScaledVector(this.b.fromArray(s.v), age); if (r.last !== s) { if (!r.last || r.pos.distanceTo(at) > 90) { r.err.set(0, 0, 0); r.shell.root.quaternion.fromArray(s.q); } else r.err.copy(r.pos).sub(at); r.last = s; r.vel.fromArray(s.v); r.ph = s.ph; r.q.fromArray(s.q); } r.err.multiplyScalar(Math.exp(-dt * 7)); r.pos.copy(at).add(r.err);
      const d = camPos.distanceTo(r.pos), id = ids[r.craft], near = r.pos.distanceTo(a.pos), mix = this.run && !this.run.over && near < SIZE[id].wide * 1.3; r.seen = now - s.at < 3000 && s.ph !== PH.done; const O = r.shell.root; O.visible = r.seen && !mix; r.tag.visible = r.seen && d < 9000; if (!r.seen) { r.dot.visible = false; r.pin.hidden = true; r.hum?.set(false, 1e4, 0, 0, 0); continue; }
      O.position.copy(r.pos); O.quaternion.slerp(r.q, 1 - Math.exp(-dt * 12)); r.shell.pose(!!(s.x & WHEELS), s.thr, s.thr > 0 ? 1 : 0, dt); const k = clamp(d * 0.03, 1.1, 260); r.tag.position.copy(r.pos); r.tag.position.y += SIZE[id].wide * 0.28 + k * 0.1; r.tag.scale.set(k * 4, k, 1); r.tag.material.opacity = s.ph === PH.crash ? 0.45 : 1;
      r.dot.visible = d > 250 && (t + r.craft * 0.3) % 1.1 < 0.14; r.dot.position.copy(r.pos); r.dot.scale.setScalar(d * 0.014); { const to = this.b.copy(r.pos).sub(camPos).divideScalar(Math.max(1, d)), away = C.state() === 'fly' ? this.a.copy(r.vel).sub(a.vel).dot(to) : r.vel.dot(to); to.applyQuaternion(this.m.copy(camQ).invert()); (r.hum ??= C.snd.flyby(id))?.set(st === 'fly' && s.ph !== PH.crash, d, to.x, away, s.thr); }
      list.push([near, r]);
    }
    this.pin(list.sort((p, q) => p[0] - q[0]).map(l => l[1])); if (this.run) for (const [id, r] of this.pals) { const g = C.places.rings[r.last?.next ?? 0]; if (g && this.run.game === 'rings') P.progress.set(id, g.p.distanceTo(r.pos)); }
  }
  /** You left the main screen at least once in this flight: the others may see you, also while you pause. */
  up = false;
  /** Who is not in the picture: a small sign at the edge that points to them. */
  private pin(l: Pal[]) {
    const show = this.C.state() === 'fly' && !this.C.xr() && !this.room.open, W = innerWidth, H = innerHeight, only = this.run && !this.run.over ? this.run.game === 'form' && this.party.tag.it !== this.party.me ? this.lead() : null : undefined; let n = 0;
    for (const r of l) {
      const v = this.a.copy(r.pos).project(this.C.cam), behind = v.z > 1, out = behind || Math.abs(v.x) > 0.94 || Math.abs(v.y) > 0.9, on = show && out && (only === undefined ? n < 3 : only === r); if (r.pin.hidden === on) r.pin.hidden = !on; if (!on) continue; n++; let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y; if (behind && Math.abs(x) < 0.3 && Math.abs(y) < 0.3) x = x < 0 ? -1 : 1; const q = 1 / Math.max(Math.abs(x), Math.abs(y), 1e-3); x *= q; y *= q;
      const side = document.documentElement.classList.contains('touch') ? 185 : 96, px = clamp((x * 0.5 + 0.5) * W, side, W - side), py = clamp((0.5 - y * 0.5) * H, H * 0.28, H * (document.documentElement.classList.contains('touch') ? 0.45 : 0.66)); r.pin.style.transform = `translate(${px.toFixed(0)}px, ${py.toFixed(0)}px) translate(-50%, -50%)`; const d = r.pos.distanceTo(this.C.a().pos); r.pin.lastElementChild!.textContent = d > 950 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`; (r.pin.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(-y, x).toFixed(2)}rad)`;
    }
  }

  /** Two aircraft touch: that is the end for both. Only in free flight, and never on the ground or just after you came. */
  touch(dt: number) {
    if (!this.party.inRoom || this.phase() !== PH.fly) return; const C = this.C, a = C.a(), now = performance.now(); for (const [id, r] of this.pals) {
      if (!r.seen || r.ph !== PH.fly || now < r.cool) continue; const reach = (SIZE[C.craft()].wide + SIZE[ids[r.craft]].wide) * 0.3, rel = this.a.copy(a.pos).sub(r.pos); if (rel.lengthSq() > 3e4) continue; const rv = this.b.copy(a.vel).sub(r.vel), T = clamp(rel.dot(rv) / Math.max(1, rv.lengthSq()), 0, dt); rel.addScaledVector(rv, -T); if (rel.length() > reach || Math.abs(rel.dot(UP)) > reach * 0.55) continue;
      r.cool = now + 4000; this.party.bump(id, [0, 0, 0]); this.crash(r.name); return;
    }
  }
  private crash(name: string) { const a = this.C.a(); if (!a.crashed) a.crashed = `You and ${esc(name)} touched in the air.`; }
}
