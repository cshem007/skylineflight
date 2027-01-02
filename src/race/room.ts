import qrcode from 'qrcode-generator';
import { DRONES } from '../drones';
import { esc, phraseButtons } from './chat';
import { icon } from '../icons';
import { cleanCode, newCode, GAMES, MAX, type Game, type Party, type Player } from './party';
import { ago, forgetRoom, recent } from './recent';
import { send } from '../app';
import './room.css';

export interface RoomHost { drone(): number; setDrone(i: number): void; cityName(): string; city(): void; own(): boolean; weather(): string; start(game: Game): void; /** Free flight, together with everybody who is flying. */ fly(): void; busy(): boolean; /** Gunns and Roses: into the fight that is on. */ join(): void }
const heavy = (d: (typeof DRONES)[number]) => d.mass >= 1 ? `${+d.mass.toFixed(1)} kg` : `${Math.round(d.mass * 1000)} g`;

/** In the air right now (their place is only sent while they fly). */
const flying = (p: Player) => !!p.pose && p.pose.p.length > 0 && performance.now() - p.pose.at < 4000;
/** "Fly with friends": your name, a room or a code; then who is in and what to play. */
export class RoomDialog {
  private dlg = document.createElement('dialog'); private view = ''; private listKey = '';
  private $ = <T extends HTMLElement>(s: string) => this.dlg.querySelector(s) as T;
  constructor(private party: Party, private host: RoomHost) {
    this.dlg.id = 'roomdlg'; this.dlg.innerHTML = '<div class="dh"><h2 tabindex="-1" autofocus>Fly with friends</h2><button type="button" data-r="close" aria-label="Close">✕</button></div><div class="rb"></div>'; document.body.append(this.dlg);
    this.dlg.addEventListener('click', e => { if (e.target === this.dlg) { this.dlg.close(); return; } const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.r) this.act(b.dataset.r); else if (b?.dataset.p) { this.keep(); host.start(b.dataset.p as Game); } else if (b?.dataset.say) { party.say(+b.dataset.say); this.fold('phr', false); } else if (b?.dataset.swap) { const l = party.chat[+b.dataset.swap]; if (l) party.accept(l); } else if (b?.dataset.g) { if (host.own()) this.say('You are in your own imported world. Pick one of the built-in cities first.'); else void party.enter(b.dataset.g, false); } else if (b?.dataset.f) { if (b.dataset.sure) { forgetRoom(b.dataset.f); this.view = ''; this.render(); } else { b.dataset.sure = '1'; b.textContent = 'Remove?'; } } else if (b?.dataset.d) { const i = +b.dataset.d; if (party.holder(i)) party.ask(i); else { host.setDrone(i); party.hello(); this.fold('dgrid', false); } } });
    this.dlg.addEventListener('submit', e => { e.preventDefault(); this.act('join'); });
    this.dlg.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.name === 'name') party.setName(t.value); });
    this.dlg.addEventListener('keydown', e => e.stopPropagation());      // typing a code must not fly the drone
  }
  get open() { return this.dlg.open; }
  show() { this.view = ''; this.render(); if (!this.dlg.open) this.dlg.showModal(); }
  hide() { if (this.dlg.open) this.dlg.close(); }
  /** What you typed as your name counts, also when you press a button right after it. */
  private keep() { const n = this.$<HTMLInputElement>('[name=name]'); if (n?.value.trim()) this.party.setName(n.value); }
  /** The drones and the ready-made lines only open when you ask for them. */
  private fold(what: 'dgrid' | 'phr', open?: boolean) { const e = this.$(`.${what}`), b = this.$(`[data-r=${what}]`); if (!e) return; e.hidden = !(open ?? e.hidden); b.setAttribute('aria-expanded', String(!e.hidden)); if (!e.hidden) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  private async invite() { const p = this.party, b = this.$('[data-r=invite] b'), how = await send(`Fly with me in Upsyfly. Code ${p.code}\n${p.link}`); if (how === 'failed') { prompt('Copy this link', p.link); return; } if (how === 'copied') { b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Invite friends'; }, 2200); } }
  private act(a: string) {
    const p = this.party; this.keep();
    if (a === 'close') this.dlg.close();
    else if (a === 'create') { if (this.host.own()) this.say('Your own imported world is only on this device. Pick one of the built-in cities first.'); else void p.enter(newCode(), true); }
    else if (a === 'join') { const c = cleanCode(this.$<HTMLInputElement>('[name=code]')?.value ?? ''); if (this.host.own()) this.say('You are in your own imported world. Pick one of the built-in cities first.'); else if (!c) this.say('A room code is 6 letters and numbers.'); else void p.enter(c, false); }
    else if (a === 'leave') void p.leave();
    else if (a === 'city') { this.dlg.close(); this.host.city(); }
    else if (a === 'fly') this.host.fly(); else if (a === 'fight') this.host.join(); else if (a === 'stop') p.endFight(); else if (a === 'dgrid' || a === 'phr') this.fold(a); else if (a === 'invite') void this.invite();
  }
  private head(t: string) { const h = this.$('h2'); if (h.textContent !== t) h.textContent = t; }
  private say(t: string) { const e = this.$('.note'); if (e) { e.textContent = t; e.hidden = !t; } }
  render() {
    const p = this.party, view = p.status === 'in' ? 'in' : p.status === 'joining' ? 'joining' : 'off'; if (!this.dlg.open && this.view) this.view = '';
    if (view !== this.view) { this.view = view; this.listKey = ''; this.$('.rb').innerHTML = view === 'in' ? this.inside() : view === 'joining' ? '<p class="wait">Opening the room…</p>' : this.outside(); }
    if (view !== 'in') { if (view === 'off') this.say(p.note); this.head('Fly with friends'); return; }
    this.head('Your room');
    this.say(p.note);
    const key = JSON.stringify([p.link, p.isHost, p.state.phase, p.state.game, p.state.grid, p.canStart, p.chat.length, p.chat.map(l => p.open(l)), p.list.map(x => [x.id, x.name, x.drone, x.here, flying(x)]), this.host.cityName()]); if (key === this.listKey) return; const link = !this.listKey || !this.listKey.includes(p.link); this.listKey = key;
    if (link) this.qr(p.link); const me = p.players.get(p.me), others = p.list.filter(x => x.id !== p.me), host = p.players.get(p.hostId);
    this.$('.me i').style.background = p.color(p.me); this.$('.me .dr').textContent = DRONES[me?.drone ?? this.host.drone()].name;
    this.$('.who').innerHTML = others.map(x => `<li><i style="background:${p.color(x.id)}"></i><b>${esc(x.name)}</b><span>${DRONES[x.drone].name}</span><span class="st">${!x.here ? 'not ready yet' : flying(x) ? 'flying now' : ''}</span></li>`).join('') || '<li class="none">Nobody else yet. Send the link, or let them scan the code.</li>';
    this.$('.cnt').textContent = `In the room: ${p.players.size} of ${MAX}`; this.$('.where').textContent = this.host.cityName(); this.$('[data-r=city]').hidden = !p.isHost;
    this.drones(); const log = this.$('.log'); log.hidden = !p.chat.length; log.innerHTML = p.chat.slice(-4).map(l => `<li><b style="color:${l.color}">${esc(l.name)}</b> ${esc(l.text)}${p.open(l) ? `<button type="button" data-swap="${p.chat.indexOf(l)}">Swap</button>` : ''}</li>`).join('');
    const fight = p.fight, inIt = p.list.filter(x => p.state.grid.includes(x.id)).map(x => x.id === p.me ? 'You' : x.name); this.$('[data-r=fly]').classList.toggle('go', !fight); this.$('[data-r=fight]').hidden = !fight || !me?.here; this.$('.fl').textContent = `Gunns and Roses with ${inIt.join(', ')}`; this.$('[data-r=stop]').hidden = !fight || !p.isHost;
    this.$('[data-r=fly]').hidden = !me?.here; this.dlg.querySelectorAll<HTMLButtonElement>('[data-p]').forEach(b => { b.hidden = !p.isHost || fight; b.disabled = !p.canStart; });
    this.$('.cols').classList.toggle('alone', p.players.size < 2);
    this.$('.hint').textContent = !me?.here ? 'Close this window and press Enter VR. Then pick a game.' : fight ? 'The fight is on. Come and go as you like.' : p.state.phase === 'race' ? `They are playing ${GAMES.find(g => g.id === p.state.game)!.name}. Fly around until the next game.` : !p.isHost ? `${host?.name ?? 'The host'} picks the game. You can fly around until then.` : p.players.size < 2 ? 'The games need at least two of you.' : '';
  }
  /** Every drone once: yours is lit, the ones others fly carry their name. */
  private drones() {
    const p = this.party, me = p.players.get(p.me)?.drone ?? this.host.drone();
    DRONES.forEach((d, i) => { const b = this.$<HTMLButtonElement>(`[data-d="${i}"]`), h = p.holder(i); b.setAttribute('aria-pressed', String(i === me)); b.classList.toggle('taken', !!h); b.style.setProperty('--c', h ? p.color(h.id) : 'transparent'); b.querySelector('small')!.textContent = h ? `${h.name} has it. Ask to swap` : i === me ? 'You fly this one' : heavy(d); b.title = d.line ?? d.cls; });
  }
  /** Nobody has typed a name yet: then the field is empty and asks for one. */
  private name(label: string) { const n = this.party.name, own = /^Pilot \d\d$/.test(n) ? '' : n; return `<label class="nm"><span>${label}</span><input name="name" maxlength="14" autocomplete="nickname" value="${esc(own)}" placeholder="${esc(n)}"></label>`; }
  /** Your name first: it is what the others see. Then make a room or type a code. Rooms you were in are a shortcut below. */
  private outside() {
    const same = (x: { code: string; who: string[] }) => x.who.length ? [...x.who].sort().join('\n') : x.code, l = recent().filter((x, i, all) => all.findIndex(y => same(y) === same(x)) === i).slice(0, 3), again = l.length ? `<h3 class="again">Play again with</h3><ul class="mine">${l.map(x => { const t = x.who.length ? `${x.who.slice(0, 3).join(', ')}${x.who.length > 3 ? ` and ${x.who.length - 3} more` : ''}` : `Room ${x.code}`; return `<li><button type="button" data-g="${x.code}"><b>${esc(t)}</b><span>${ago(x.at)}</span></button><button type="button" data-f="${x.code}" aria-label="Remove ${esc(t)} from this device">✕</button></li>`; }).join('')}</ul>` : '';
    return `<div class="first">${this.name('Your name. Your friends see this.')}</div>
<p class="note" role="status" hidden></p>
<div class="two"><section><h3>Start a room</h3><p>You get a link to send to your friends.</p><button type="button" class="go" data-r="create">Create a room</button></section><form><h3>Join a friend</h3><label><span>Their code</span><input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC234"></label><button type="submit">Join</button></form></div>
${again}<p class="small">Up to ${MAX} people. Play with people you know: your devices connect directly, so people in the room can technically see your internet address. <a href="./privacy.html">Privacy</a></p>`;
  }
  private inside() {
    return `<div class="you"><div class="me"><i></i>${this.name('Your name')}<div class="dn"><span>Your drone</span><button type="button" data-r="dgrid" aria-expanded="false"><b class="dr"></b><em>Change</em></button></div></div></div>
<div class="dgrid" hidden>${DRONES.map((d, i) => `<button type="button" data-d="${i}"><img src="./drones/${d.id}.webp" alt="" width="240" height="150" loading="lazy"><b>${d.name}</b><small></small></button>`).join('')}</div>
<p class="note" role="status" hidden></p>
<div class="cols"><section><h3 class="cnt"></h3><ul class="who" aria-live="polite"></ul>
<div class="inv"><div><button type="button" class="alt" data-r="invite"><b>Invite friends</b></button><p>or code <strong>${esc(this.party.code)}</strong></p></div><div class="qr" aria-label="QR code of the room link"></div></div>
<ul class="log" aria-live="polite" hidden></ul><button type="button" class="txt" data-r="phr" aria-expanded="false">${icon('chat', 20)}Say something</button><div class="phr" hidden>${phraseButtons()}</div></section>
<section><h3>Play</h3><p class="hint"></p><div class="plays"><button type="button" class="go" data-r="fight" hidden>${icon('guns', 28)}<b>Jump in</b><span class="fl"></span></button><button type="button" data-r="stop" hidden>${icon('back', 28)}<b>End the fight</b><span>For everybody. Then pick another game.</span></button><button type="button" class="go" data-r="fly">${icon('drone', 28)}<b>Fly around</b><span>Free flight together. Come and go.</span></button>${GAMES.map(g => `<button type="button" data-p="${g.id}">${icon({ race: 'race', tag: 'tag', guns: 'guns', park: 'freestyle' }[g.id], 28)}<b>${g.name}</b><span>${g.text}</span></button>`).join('')}</div></section></div>
<div class="foot"><span>City: <b class="where"></b></span><button type="button" class="txt" data-r="city">Change city</button><button type="button" class="txt out" data-r="leave">Leave room</button></div>`;
  }
  private qr(text: string) {
    const box = this.$('.qr'); box.textContent = '';
    try {
      const q = qrcode(0, 'L'); q.addData(text); q.make(); const n = q.getModuleCount(), px = 5, m = 3, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = (n + 2 * m) * px; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * px, (y + m) * px, px, px); box.append(c);
    } catch { /* the code and the link are enough */ }
  }
}
