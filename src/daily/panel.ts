import type * as THREE from 'three';
import { send } from '../app';
import { icon } from '../icons';
import { MEDAL_COLOR } from '../logbook';
import { fmt } from '../missions';
import { board, myId, pilotName, post, type Entry } from './board';
import { courseOf, whole, type Rival } from './drill';
import { dayLetter, mine, myRun, nextIn, save, skillOf, store, streak, today } from './skills';
import './panel.css';

interface Host { home(): THREE.Vector3; /** In Meridian, where the drill is flown. */ here(): boolean; fly(day: number): void; changed(): void }
/** Today's drill: what to do, your week, everybody's times. */
export class DailyPanel {
  private el = document.createElement('dialog'); private day = today(); private list: Entry[] | null = null; private at = 0; private state: 'idle' | 'busy' | 'off' = 'idle'; private pick = ''; private word = ''; private sending = false; private sent = 0;
  constructor(private host: Host) {
    this.el.id = 'daily'; document.body.append(this.el); this.el.addEventListener('keydown', e => e.stopPropagation());
    this.el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === this.el) this.el.close(); return; } const a = b.dataset.a;
      if (a === 'close') this.el.close(); else if (a === 'fly') { this.el.close(); this.host.fly(this.day); } else if (a === 'send') void this.share(); else if (a === 'post') { store.ok = true; save(); void this.publish(); } else if (a === 'again') void this.load(true); else if (b.dataset.id) { this.pick = this.pick === b.dataset.id ? '' : b.dataset.id; this.render(); this.el.querySelector<HTMLElement>(`[data-id="${b.dataset.id}"]`)?.focus(); }
    });
  }
  open() { this.fresh(); this.word = ''; this.render(); if (!this.el.open) this.el.showModal(); this.el.querySelector('.scroll')!.scrollTop = 0; void this.load(); }
  private fresh() { if (this.day !== today()) { this.day = today(); this.list = null; this.at = 0; this.pick = ''; this.sent = 0; } }
  /** One line for the home screens. */
  line() { this.fresh(); const m = mine(this.day), n = streak(this.day); return { skill: skillOf(this.day).name, text: m ? `Your best ${fmt(m.t)}${this.place()}` : n > 1 ? `${n} days in a row. Keep it going` : 'One skill, a new course every day', done: !!m, medal: m?.m ?? null }; }
  private place() { const i = this.list?.findIndex(e => e.me) ?? -1; return i < 0 ? '' : `, place ${i + 1} of ${this.list!.length}`; }
  /** Who flies along: the pilot you picked, or the one just ahead of you, or yourself. */
  rival(): Rival | null {
    this.fresh(); const l = this.list ?? [], p = l.find(e => e.id === this.pick), t = mine(this.day)?.t, own = myRun(this.day); if (p) return { name: p.me ? 'your best' : p.name, run: p.run };
    const next = t ? l.filter(e => !e.me && e.run.t < t).pop() : undefined; return next ? { name: next.name, run: next.run } : own ? { name: 'your best', run: own } : null;
  }
  /** A drill was finished. */
  async landed(best: boolean) { if (best && store.ok) await this.publish(); else await this.load(); }
  async load(force = false) {
    if (this.state === 'busy' || !force && Date.now() - this.at < 30000) return; const day = this.day; this.state = 'busy'; this.render(); const l = await board(day, this.host.home()).catch(() => null);
    this.state = l ? 'idle' : 'off'; if (l && day === this.day) { this.list = l; this.at = Date.now(); this.add(); } this.render(); this.host.changed();
  }
  /** Your own flight counts at once, also before the relays show it. */
  private add() { const r = myRun(this.day); if (!r || !this.list || this.sent !== r.t) return; this.list = [...this.list.filter(e => !e.me), { id: myId(), name: pilotName(myId()), me: true, run: r }].sort((a, b) => a.run.t - b.run.t); }
  private async publish() {
    const r = myRun(this.day); if (!r || this.sending) return; this.sending = true; this.word = 'Putting your time on the board…'; this.render(); const ok = await post(this.day, r).catch(() => false);
    this.sending = false; if (ok) this.sent = r.t; this.word = ok ? '' : 'Your time did not get through. Check your internet and try again.'; this.at = 0; await this.load(); this.add(); this.render(); this.host.changed();
  }
  private async share() { const s = skillOf(this.day), m = mine(this.day), how = await send(`${m ? `I flew today's drone drill in ${fmt(m.t)}. Beat me!` : "Today's drone drill"} ${s.name}\n${location.origin}${location.pathname.replace(/[^/]*$/, '')}#daily`); this.word = how === 'copied' ? 'Link copied. Paste it in a chat.' : how === 'failed' ? 'This browser would not copy the link.' : ''; this.render(); }
  private render() {
    if (this.day !== today() && !this.el.open) return; const s = skillOf(this.day), c = courseOf(this.day), m = mine(this.day), l = this.list, n = streak(this.day), dot = (k?: string | null) => k ? `<i class="dot" style="background:${MEDAL_COLOR[k as 'gold']}" title="${k} medal"></i>` : '';
    const medal = (t: number) => c.medals.findIndex(v => t <= v), row = (e: Entry, i: number) => `<li${e.me ? ' class="me"' : ''}><button type="button" data-id="${e.id}" aria-pressed="${this.pick === e.id}"><span>${i + 1}</span><b>${e.name}${e.me ? ' (you)' : ''}</b>${dot(['gold', 'silver', 'bronze'][medal(e.run.t)])}<em>${fmt(e.run.t)}</em><small>${this.pick === e.id ? 'You chase this one' : 'Chase'}</small></button></li>`;
    const mi = l?.findIndex(e => e.me) ?? -1, top = l?.map((e, i) => [e, i] as const).filter(([, i]) => i < 8 || Math.abs(i - mi) < 2 && mi >= 0) ?? [], unsent = !!m && !!myRun(this.day) && l !== null && (mi < 0 || l[mi].run.t > m.t + 0.005), y = this.el.querySelector('.scroll')?.scrollTop ?? 0;
    this.el.innerHTML = `<header><div><p>Today's drill</p><h2>${s.name}</h2></div><button type="button" data-a="close" aria-label="Close">${icon('close', 20)}</button></header><div class="scroll">
<p class="todo">${s.how}</p><p class="why">${s.why}</p>
<ol class="week">${Array.from({ length: 7 }, (_, i) => { const d = this.day - 6 + i, w = mine(d); return `<li class="${i === 6 ? 'now' : ''}${w ? ' did' : ''}" title="${skillOf(d).name}${w ? `, ${fmt(w.t)}` : ''}"><span>${dayLetter(d)}</span>${w ? dot(w.m) || icon('check', 16) : '<i></i>'}</li>`; }).join('')}</ol>
<p class="facts">${n > 1 ? `<b>${n} days in a row.</b> ` : ''}Next drill in ${nextIn()}. Everybody flies the Drift${this.host.here() ? '' : ' in Meridian, so the city changes'}.</p>
<dl>${(['gold', 'silver', 'bronze'] as const).map((k, i) => `<div><dt>${dot(k)}${k[0].toUpperCase()}${k.slice(1)}</dt><dd>${whole(c.medals[i])}</dd></div>`).join('')}<div><dt>Your best</dt><dd>${m ? fmt(m.t) : 'None yet'}</dd></div></dl>
<h3>Today's board</h3>${unsent ? `<div class="join"><p>You are <b>${pilotName(myId())}</b> here. Your time and the path you flew become public, nothing else about you.</p><button type="button" data-a="post"${this.sending ? ' disabled' : ''}>Put my ${fmt(m!.t)} on the board</button></div>` : ''}
${l?.length ? `<ol class="board">${top.map(([e, i], k) => (k && i - top[k - 1][1] > 1 ? '<li class="gap">…</li>' : '') + row(e, i)).join('')}</ol>` : this.state === 'busy' ? '<p class="empty">Getting the times…</p>' : l ? '<p class="empty">Nobody yet today. You could be first.</p>' : '<p class="empty">The board does not answer right now. Your own times are kept on this device. <button type="button" data-a="again">Try again</button></p>'}
</div><footer><p role="status">${this.word}</p><button type="button" data-a="send">Send the link</button><button type="button" class="go2" data-a="fly">${m ? 'Fly it again' : 'Fly it'}</button></footer>`;
    this.el.querySelector('.scroll')!.scrollTop = y;
  }
}
