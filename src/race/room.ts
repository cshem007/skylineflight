import qrcode from 'qrcode-generator';
import { DRONES } from '../drones';
import { esc, phraseButtons } from './chat';
import { cleanCode, newCode, MAX, type Game, type Party, type Player } from './party';
import { ago, forgetGroup, groups } from './groups';
import { inApp, send } from '../app';
import './room.css';

export interface RoomHost { drone(): number; setDrone(i: number): void; cityName(): string; city(): void; own(): boolean; weather(): string; start(game: Game): void; /** Free flight, together with everybody who is flying. */ fly(): void; busy(): boolean }
const top = (d: (typeof DRONES)[number]) => Math.round(Math.max(...d.modes.map(m => m.vmax)) * 3.6), heavy = (d: (typeof DRONES)[number]) => d.mass >= 1 ? `${+d.mass.toFixed(1)} kg` : `${Math.round(d.mass * 1000)} g`;

/** In the air right now (their place is only sent while they fly). */
const flying = (p: Player) => !!p.pose && p.pose.p.length > 0 && performance.now() - p.pose.at < 4000;
/** "Fly with friends": your groups, make or join one, see who is in, fly together or race. */
export class RoomDialog {
  private dlg = document.createElement('dialog'); private view = ''; private listKey = '';
  private $ = <T extends HTMLElement>(s: string) => this.dlg.querySelector(s) as T;
  constructor(private party: Party, private host: RoomHost) {
    this.dlg.id = 'roomdlg'; this.dlg.innerHTML = '<div class="dh"><h2 tabindex="-1" autofocus>Fly with friends</h2><button type="button" data-r="close" aria-label="Close">✕</button></div><div class="rb"></div>'; document.body.append(this.dlg);
    this.dlg.addEventListener('click', e => { if (e.target === this.dlg) { this.dlg.close(); return; } const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.r) this.act(b.dataset.r); else if (b?.dataset.say) party.say(+b.dataset.say); else if (b?.dataset.swap) { const l = party.chat[+b.dataset.swap]; if (l) party.accept(l); } else if (b?.dataset.g) { if (host.own()) this.say('You are in your own imported world. Pick one of the built-in cities first.'); else void party.enter(b.dataset.g, false); } else if (b?.dataset.f) { if (b.dataset.sure) { forgetGroup(b.dataset.f); this.view = ''; this.render(); } else { b.dataset.sure = '1'; b.textContent = 'Remove?'; } } else if (b?.dataset.d) { const i = +b.dataset.d; if (party.holder(i)) party.ask(i); else { host.setDrone(i); party.hello(); } } });
    this.dlg.addEventListener('submit', e => { e.preventDefault(); this.act('join'); });
    this.dlg.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.name === 'name') party.setName(t.value); else if (t.name === 'bump') party.setBump(t.checked); else if (t.name === 'fair') party.setFair(t.checked); });
    this.dlg.addEventListener('keydown', e => e.stopPropagation());      // typing a code must not fly the drone
  }
  get open() { return this.dlg.open; }
  show() { this.view = ''; this.render(); if (!this.dlg.open) this.dlg.showModal(); }
  hide() { if (this.dlg.open) this.dlg.close(); }
  private act(a: string) {
    const p = this.party, n = this.$<HTMLInputElement>('[name=name]'); if (n) p.setName(n.value);
    if (a === 'close') this.dlg.close();
    else if (a === 'create') { if (this.host.own()) this.say('Your own imported world is only on this device. Pick one of the built-in cities first.'); else void p.enter(newCode(), true, false, this.$<HTMLInputElement>('[name=group]')?.value ?? ''); }
    else if (a === 'join') { const c = cleanCode(this.$<HTMLInputElement>('[name=code]')?.value ?? ''); if (this.host.own()) this.say('You are in your own imported world. Pick one of the built-in cities first.'); else if (!c) this.say('A group code is 6 letters and numbers.'); else void p.enter(c, false); }
    else if (a === 'leave') void p.leave();
    else if (a === 'city') { this.dlg.close(); this.host.city(); }
    else if (a === 'start' || a === 'tag') this.host.start(a === 'tag' ? 'tag' : 'race'); else if (a === 'fly') this.host.fly();
    else if (a === 'copy') { const b = this.$('[data-r=copy]'), url = p.link, done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 1800); }; navigator.clipboard?.writeText(url).then(done, () => { prompt('Copy this link', url); }); }
    else if (a === 'share') void send(`Fly with me in Upsyfly. ${p.state.name ? `${p.state.name}, code` : 'Code'} ${p.code}\n${p.link}`);
  }
  private head(t: string) { const h = this.$('h2'); if (h.textContent !== t) h.textContent = t; }
  private say(t: string) { const e = this.$('.note'); if (e) { e.textContent = t; e.hidden = !t; } }
  render() {
    const p = this.party, view = p.status === 'in' ? 'in' : p.status === 'joining' ? 'joining' : 'off'; if (!this.dlg.open && this.view) this.view = '';
    if (view !== this.view) { this.view = view; this.listKey = ''; this.$('.rb').innerHTML = view === 'in' ? this.inside() : view === 'joining' ? '<p class="wait">Opening the group…</p>' : this.outside(); }
    if (view !== 'in') { if (view === 'off') this.say(p.note); this.head('Fly with friends'); return; }
    this.head(p.title);
    this.say(p.note);
    const key = JSON.stringify([p.link, p.isHost, p.state.bump, p.state.fair, p.state.phase, p.canStart, p.chat.length, p.chat.map(l => p.open(l)), p.list.map(x => [x.id, x.name, x.drone, x.here, flying(x), Math.round(x.rtt / 20)]), this.host.cityName()]); if (key === this.listKey) return; const link = !this.listKey || !this.listKey.includes(p.link); this.listKey = key;
    if (link) this.qr(p.link);
    this.$('.who').innerHTML = p.list.map(x => `<li><i style="background:${p.color(x.id)}"></i><b>${esc(x.name)}</b><span>${x.id === p.me ? 'you' : ''}${x.id === p.hostId ? `${x.id === p.me ? ', ' : ''}host` : ''}</span><span>${DRONES[x.drone].name}</span><span class="ms">${!x.here ? 'on the title page' : flying(x) ? 'flying now' : x.id === p.me ? '' : x.rtt ? `${Math.max(1, Math.round(x.rtt / 2))} ms` : ''}</span></li>`).join('');
    this.$('.cnt').textContent = `${p.players.size} of ${MAX} here`; this.$('.where').textContent = this.host.cityName();
    this.drones(); const log = this.$('.log'); log.innerHTML = p.chat.slice(-6).map(l => `<li><b style="color:${l.color}">${esc(l.name)}</b> ${esc(l.text)}${p.open(l) ? `<button type="button" data-swap="${p.chat.indexOf(l)}">Swap</button>` : ''}</li>`).join('') || '<li class="none">Tap a line to say it to everybody.</li>';
    const f = this.$<HTMLInputElement>('[name=fair]'); f.checked = p.state.fair; f.disabled = !p.isHost || p.state.phase === 'race';
    const b = this.$<HTMLInputElement>('[name=bump]'); b.checked = p.state.bump; b.disabled = !p.isHost; this.$('[data-r=city]').hidden = !p.isHost;
    const s = this.$<HTMLButtonElement>('[data-r=start]'); s.hidden = !p.isHost; s.disabled = !p.canStart; const g = this.$<HTMLButtonElement>('[data-r=tag]'); g.hidden = !p.isHost; g.disabled = !p.canStart; this.$('[data-r=fly]').hidden = !p.players.get(p.me)?.here;
    this.$('.hint').textContent = !p.players.get(p.me)?.here ? 'Close this window and press Enter VR. Then press Fly.' : p.state.phase === 'race' ? p.state.game === 'tag' ? 'They are playing tag. Fly around until the next round.' : 'A race is running. Fly around until the next one.' : p.isHost ? p.players.size < 2 ? 'Send the link to a friend. Tag and race need two of you.' : '' : '';
  }
  /** Every drone once: yours is lit, the ones others fly carry their name. */
  private drones() {
    const p = this.party, me = p.players.get(p.me)?.drone ?? this.host.drone();
    DRONES.forEach((d, i) => { const b = this.$<HTMLButtonElement>(`[data-d="${i}"]`), h = p.holder(i); b.setAttribute('aria-pressed', String(i === me)); b.classList.toggle('taken', !!h); b.style.setProperty('--c', h ? p.color(h.id) : 'transparent'); b.querySelector('small')!.textContent = h ? `${h.name} has it. Ask to swap` : i === me ? 'You fly this one' : `${heavy(d)}, ${top(d)} km/h`; b.title = d.line ?? d.cls; });
  }
  private name() { return `<label>Your name<input name="name" maxlength="14" autocomplete="off" value="${esc(this.party.name)}"></label>`; }
  private outside() {
    const g = groups(), mine = g.length ? `<h3>Your groups</h3><ul class="mine">${g.map(x => `<li><button type="button" data-g="${x.code}"><b>${esc(x.name || `Group ${x.code}`)}</b><span>${x.who.length ? `with ${esc(x.who.slice(0, 3).join(', '))}${x.who.length > 3 ? ` and ${x.who.length - 3} more` : ''}, ` : ''}${ago(x.at)}</span></button><button type="button" data-f="${x.code}" aria-label="Remove ${esc(x.name || x.code)} from this device">✕</button></li>`).join('')}</ul>` : '';
    return `<p class="lead">Up to ${MAX} friends in the same city. Fly around together, play tag, or race.</p>${mine}${this.name()}
<div class="two"><div><h3>Make a group</h3><label>Group name<input name="group" maxlength="20" autocomplete="off" placeholder="Friday pilots"></label><button type="button" class="go" data-r="create">Make group</button></div>
<form><h3>Join a friend</h3><label>Group code<input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC234"></label><button type="submit" class="go">Join</button></form></div>
<p class="note" role="status" hidden></p><p class="small">Only people with the code can come in. Your devices connect directly to each other where the network allows it, so people in the group can technically see your internet address. Play with people you know.</p>`;
  }
  private inside() {
    return `<div class="top"><div class="code"><span>Group code</span><strong>${esc(this.party.code)}</strong><div class="row"><button type="button" data-r="copy">Copy link</button>${'share' in navigator || inApp ? '<button type="button" data-r="share">Share</button>' : ''}</div></div><div class="qr" aria-label="QR code of the group link"></div></div>
<h3 class="cnt"></h3><ul class="who" aria-live="polite"></ul><p class="note" role="status" hidden></p>
<h3>Quick chat</h3><ul class="log" aria-live="polite"></ul><div class="phr">${phraseButtons()}</div>
<h3>Your drone</h3><p>One of each. If somebody has the one you want, tap it to offer a swap.</p><div class="dgrid">${DRONES.map((d, i) => `<button type="button" data-d="${i}"><img src="./drones/${d.id}.webp" alt="" width="240" height="150" loading="lazy"><b>${d.name}</b><small></small></button>`).join('')}</div>
<label class="chk"><input type="checkbox" name="fair"> Even speeds: every drone is about as fast, so the pilot decides</label>
<div class="set">${this.name()}<span></span></div><div class="set"><div>City <b class="where"></b> <button type="button" data-r="city">Change city</button></div><label class="chk"><input type="checkbox" name="bump"> Drones can bump each other</label></div>
<div class="end"><button type="button" data-r="leave">Leave</button><p class="hint"></p><button type="button" data-r="start">Race</button><button type="button" data-r="tag">Play tag</button><button type="button" class="go" data-r="fly">Fly together</button></div>`;
  }
  private qr(text: string) {
    const box = this.$('.qr'); box.textContent = '';
    try {
      const q = qrcode(0, 'L'); q.addData(text); q.make(); const n = q.getModuleCount(), px = 5, m = 3, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = (n + 2 * m) * px; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * px, (y + m) * px, px, px); box.append(c);
    } catch { /* the code and the link are enough */ }
  }
}
