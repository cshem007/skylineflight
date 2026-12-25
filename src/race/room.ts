import qrcode from 'qrcode-generator';
import { DRONES } from '../drones';
import { cleanCode, newCode, MAX, type Party } from './party';
import './room.css';

export interface RoomHost { drone(): number; setDrone(i: number): void; cityName(): string; city(): void; own(): boolean; weather(): string; start(): void; busy(): boolean }
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** "Race friends": make a room, join one, see who is in, start. */
export class RoomDialog {
  private dlg = document.createElement('dialog'); private view = ''; private listKey = '';
  private $ = <T extends HTMLElement>(s: string) => this.dlg.querySelector(s) as T;
  constructor(private party: Party, private host: RoomHost) {
    this.dlg.id = 'roomdlg'; this.dlg.innerHTML = '<div class="dh"><h2 tabindex="-1" autofocus>Race friends</h2><button type="button" data-r="close" aria-label="Close">✕</button></div><div class="rb"></div>'; document.body.append(this.dlg);
    this.dlg.addEventListener('click', e => { if (e.target === this.dlg) { this.dlg.close(); return; } const b = (e.target as HTMLElement).closest('button'); if (b?.dataset.r) this.act(b.dataset.r); });
    this.dlg.addEventListener('submit', e => { e.preventDefault(); this.act('join'); });
    this.dlg.addEventListener('change', e => { const t = e.target as HTMLInputElement; if (t.name === 'name') party.setName(t.value); else if (t.name === 'drone') { host.setDrone(+t.value); party.hello(); } else if (t.name === 'bump') party.setBump(t.checked); });
    this.dlg.addEventListener('keydown', e => e.stopPropagation());      // typing a code must not fly the drone
  }
  get open() { return this.dlg.open; }
  show() { this.view = ''; this.render(); if (!this.dlg.open) this.dlg.showModal(); }
  hide() { if (this.dlg.open) this.dlg.close(); }
  private act(a: string) {
    const p = this.party, n = this.$<HTMLInputElement>('[name=name]'); if (n) p.setName(n.value);
    if (a === 'close') this.dlg.close();
    else if (a === 'create') { if (this.host.own()) this.say('Your own imported world is only on this device. Pick one of the built-in cities first.'); else void p.enter(newCode(), true); }
    else if (a === 'join') { const c = cleanCode(this.$<HTMLInputElement>('[name=code]')?.value ?? ''); if (this.host.own()) this.say('You are in your own imported world. Pick one of the built-in cities first.'); else if (!c) this.say('A room code is 6 letters and numbers.'); else void p.enter(c, false); }
    else if (a === 'leave') void p.leave();
    else if (a === 'city') { this.dlg.close(); this.host.city(); }
    else if (a === 'start') this.host.start();
    else if (a === 'copy') { const b = this.$('[data-r=copy]'), url = p.link, done = () => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 1800); }; navigator.clipboard?.writeText(url).then(done, () => { prompt('Copy this link', url); }); }
    else if (a === 'share') void navigator.share?.({ title: 'Skyline FPV race', text: `Race me in Skyline FPV. Room ${p.code}`, url: p.link }).catch(() => null);
  }
  private say(t: string) { const e = this.$('.note'); if (e) { e.textContent = t; e.hidden = !t; } }
  render() {
    const p = this.party, view = p.status === 'in' ? 'in' : p.status === 'joining' ? 'joining' : 'off'; if (!this.dlg.open && this.view) this.view = '';
    if (view !== this.view) { this.view = view; this.listKey = ''; this.$('.rb').innerHTML = view === 'in' ? this.inside() : view === 'joining' ? '<p class="wait">Opening the room…</p>' : this.outside(); }
    if (view !== 'in') { if (view === 'off') this.say(p.note); return; }
    this.say(p.note);
    const key = JSON.stringify([p.link, p.isHost, p.state.bump, p.state.phase, p.canStart, p.list.map(x => [x.id, x.name, x.drone, x.here, Math.round(x.rtt / 20)]), this.host.cityName()]); if (key === this.listKey) return; const link = !this.listKey || !this.listKey.includes(p.link); this.listKey = key;
    if (link) this.qr(p.link);
    this.$('.who').innerHTML = p.list.map(x => `<li><i style="background:${p.color(x.id)}"></i><b>${esc(x.name)}</b><span>${x.id === p.me ? 'you' : ''}${x.id === p.hostId ? `${x.id === p.me ? ', ' : ''}host` : ''}</span><span>${DRONES[x.drone].name}</span><span class="ms">${!x.here ? 'on the title page' : x.id === p.me ? '' : x.rtt ? `${Math.max(1, Math.round(x.rtt / 2))} ms` : ''}</span></li>`).join('');
    this.$('.cnt').textContent = `${p.players.size} of ${MAX} pilots`; this.$('.where').textContent = this.host.cityName();
    const b = this.$<HTMLInputElement>('[name=bump]'); b.checked = p.state.bump; b.disabled = !p.isHost; this.$('[data-r=city]').hidden = !p.isHost;
    const s = this.$<HTMLButtonElement>('[data-r=start]'); s.hidden = !p.isHost; s.disabled = !p.canStart;
    this.$('.hint').textContent = !p.players.get(p.me)?.here ? 'Close this window and press Enter VR (or Fly). You are ready once you are in.' : p.state.phase === 'race' ? 'A race is running. You fly in the next one.' : p.isHost ? p.players.size < 2 ? 'Send the link or the code to a friend. You can start when somebody is in.' : '' : 'The host starts the race.';
  }
  private name() { return `<label>Your name<input name="name" maxlength="14" autocomplete="off" value="${esc(this.party.name)}"></label>`; }
  private outside() {
    return `<p class="lead">Same city, same 12 rings, 2 to ${MAX} pilots. You can shove each other.</p>${this.name()}
<div class="two"><div><h3>Start a room</h3><p>You get a code and a link for your friends.</p><button type="button" class="go" data-r="create">Create room</button></div>
<form><h3>Join a friend</h3><label>Room code<input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC234"></label><button type="submit" class="go">Join</button></form></div>
<p class="note" role="status" hidden></p><p class="small">Only people with the code can come in. Your devices connect directly to each other, so people in the room can technically see your internet address. Play with people you know.</p>`;
  }
  private inside() {
    return `<div class="top"><div class="code"><span>Room code</span><strong>${esc(this.party.code)}</strong><div class="row"><button type="button" data-r="copy">Copy link</button>${'share' in navigator ? '<button type="button" data-r="share">Share</button>' : ''}</div></div><div class="qr" aria-label="QR code of the room link"></div></div>
<h3 class="cnt"></h3><ul class="who" aria-live="polite"></ul><p class="note" role="status" hidden></p>
<div class="set">${this.name()}<label>Your drone<select name="drone">${DRONES.map((d, i) => `<option value="${i}"${i === this.host.drone() ? ' selected' : ''}>${d.name} · ${Math.round(d.mass * 1000)} g · ${Math.round(Math.max(...d.modes.map(m => m.vmax)) * 3.6)} km/h</option>`).join('')}</select></label></div>
<div class="set"><div>City <b class="where"></b> <button type="button" data-r="city">Change city</button></div><label class="chk"><input type="checkbox" name="bump"> Drones can bump each other</label></div>
<div class="end"><button type="button" data-r="leave">Leave room</button><p class="hint"></p><button type="button" class="go" data-r="start">Start race</button></div>`;
  }
  private qr(text: string) {
    const box = this.$('.qr'); box.textContent = '';
    try {
      const q = qrcode(0, 'L'); q.addData(text); q.make(); const n = q.getModuleCount(), px = 5, m = 3, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = (n + 2 * m) * px; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * px, (y + m) * px, px, px); box.append(c);
    } catch { /* the code and the link are enough */ }
  }
}
