import { icon } from '../icons';
import { PHRASES, type Line, type Party } from './party';
import './chat.css';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const phraseButtons = (keys = false) => PHRASES.map((t, i) => `<button type="button" data-say="${i}">${keys ? `<kbd>${i + 1}</kbd>` : ''}${esc(t)}</button>`).join('');

/** Quick chat outside the room window: what the others say pops up for a few seconds, and one button opens the ready-made lines. Keys 1 to 8 do the same. */
export class QuickChat {
  private el = document.createElement('div'); private feed: HTMLElement; private box: HTMLElement; private btn: HTMLButtonElement; private on = false;
  constructor(private party: Party) {
    this.el.id = 'qchat'; this.el.hidden = true;
    this.el.innerHTML = `<button type="button" class="tog" aria-expanded="false" aria-label="Say something">${icon('chat', 26)}</button><div class="lines" hidden>${phraseButtons(true)}</div><div class="feed" role="log" aria-live="polite"></div>`; document.body.append(this.el);
    this.feed = this.el.querySelector('.feed')!; this.box = this.el.querySelector('.lines')!; this.btn = this.el.querySelector('.tog')!;
    this.el.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; b.blur(); if (b.dataset.say) { this.party.say(+b.dataset.say); this.toggle(false); } else if (b === this.btn) this.toggle(this.box.hidden); });
    addEventListener('keydown', e => { const n = /^(?:Digit|Numpad)([1-8])$/.exec(e.code); if (n && this.on && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) this.party.say(+n[1] - 1); });
  }
  private toggle(open: boolean) { this.box.hidden = !open; this.btn.setAttribute('aria-expanded', String(open)); }
  /** feed = show what the others say; talk = also the button and the keys. */
  show(feed: boolean, talk: boolean) { if (this.on !== talk) { this.on = talk; this.btn.hidden = !talk; this.toggle(false); } if (this.el.hidden === feed) { this.el.hidden = !feed; this.btn.hidden = !talk; } }
  add(l: Line) {
    const p = document.createElement('p'); p.innerHTML = `<b style="color:${l.color}">${esc(l.name)}</b> ${esc(l.text)}`; this.feed.append(p); while (this.feed.children.length > 3) this.feed.firstElementChild!.remove();
    setTimeout(() => p.classList.add('out'), 6000); setTimeout(() => p.remove(), 6500);
  }
}
