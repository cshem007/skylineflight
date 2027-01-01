import qrcode from 'qrcode-generator';
import { send } from '../app';
import { codeFromLink, newCode } from '../race/code';
import { device } from '../device';
import { SEATS, type Link } from './link';

// The window for rooms: your name, make a room or type a code; then who is here and how to get more people in.

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export class RoomPanel {
  private d = document.getElementById('room') as HTMLDialogElement; private view = ''; private key = ''; private $ = <T extends HTMLElement>(s: string) => this.d.querySelector(s) as T;
  constructor(private net: Link, private host: { play(): void; busy(): boolean }) {
    this.d.onclick = e => { if (e.target === this.d) { this.hide(); return; } const a = (e.target as HTMLElement).closest('button')?.dataset.r; if (!a) return; this.keep(); if (a === 'close') this.hide(); else if (a === 'new') void net.enter(newCode()); else if (a === 'leave') void net.leave(); else if (a === 'play') host.play(); else if (a === 'send') void this.invite(); };
    this.d.onsubmit = e => { e.preventDefault(); this.keep(); void net.enter(this.$<HTMLInputElement>('[name=code]').value); }; this.d.onchange = e => { if ((e.target as HTMLInputElement).name === 'who') this.keep(); }; this.d.onkeydown = e => e.stopPropagation();
  }
  show() { if (this.host.busy()) return; if (!this.d.open) this.d.showModal(); this.draw(); } hide() { if (this.d.open) this.d.close(); }
  private keep() { const n = this.$<HTMLInputElement>('[name=who]'); if (n?.value.trim() && n.value.trim() !== this.net.name) this.net.setName(n.value); }
  private async invite() { const n = this.net, b = this.$('[data-r=send]'), how = await send(`Gunns and Roses with me? Code ${n.code}\n${n.link}`); if (how === 'failed') prompt('Copy this link', n.link); else if (how === 'copied') { b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Invite friends'; }, 2200); } }
  draw() {
    if (!this.d.open) return; const n = this.net, head = (t: string) => `<div class="head"><h2>${t}</h2><button type="button" data-r="close" aria-label="Close">✕</button></div>`, own = /^Pilot \d\d$/.test(n.name) ? '' : n.name, name = `<label class="who"><span>Your name</span><input name="who" maxlength="14" autocomplete="nickname" value="${esc(own)}" placeholder="${esc(n.name)}"></label>`, v = n.status === 'in' ? 'in' + n.code : n.status;
    if (v !== this.view) {
      this.view = v; this.key = '';
      this.d.innerHTML = n.status === 'off' ? `${head('Play with friends')}${name}<p class="note" role="status"></p><div class="two"><div><button type="button" class="main" data-r="new">Create a room</button></div><form><input name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Code" aria-label="Your friend's code" value="${codeFromLink()}"><button type="submit">Join</button></form></div><p class="small">Up to ${SEATS} people. Computer pilots take the empty seats. Play with people you know: your devices connect directly, so people in the room can technically see your internet address. <a href="./privacy.html">Privacy</a></p>`
        : n.status === 'joining' ? `${head('Opening the room')}<p class="note" role="status"></p>` : `${head(`Room ${n.code}`)}<div class="in"><div>${name}<ul aria-live="polite"></ul><p class="note" role="status"></p></div><div class="inv"><div class="qr" aria-label="QR code of the room link"></div><button type="button" data-r="send">Invite friends</button></div></div><div class="row">${device === 'quest' ? '<button type="button" class="main" data-r="close">Done</button>' : '<button type="button" class="main" data-r="play">Play</button>'}<button type="button" data-r="leave" class="out">Leave room</button></div>`;
      if (n.status === 'in') this.qr(n.link);
    }
    const note = this.$('.note'); if (note.textContent !== n.note) note.textContent = n.note; if (n.status !== 'in') return;
    const k = JSON.stringify(n.others.map(f => [f.name, f.playing, f.rtt > 300])); if (k === this.key) return; this.key = k;
    this.$('ul').innerHTML = n.others.map(f => `<li><b>${esc(f.name)}</b><span>${f.rtt > 300 ? 'slow connection' : f.playing ? 'playing now' : 'here'}</span></li>`).join('') || '<li class="none">Nobody else yet. Send the link, or let them scan the code.</li>'; const p = this.$('[data-r=play]'); if (p) p.textContent = n.busy ? 'Jump in' : 'Play';
  }
  private qr(text: string) { try { const q = qrcode(0, 'L'); q.addData(text); q.make(); const n = q.getModuleCount(), m = 3, px = 5, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = (n + 2 * m) * px; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000'; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * px, (y + m) * px, px, px); this.$('.qr').append(c); } catch { /* the code and the link are enough */ } }
}
