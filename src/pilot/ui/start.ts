import { LESSONS, TOTAL, nextLesson, passed, sum, type Lesson } from '../course';
import { cleanName, loadProfile, pilot, pilots, starsOf, type Profile } from '../profile';
import { savedCode } from '../class/link';
import { cleanCode } from '../class/room';
import { pack, type Results } from '../class/results';
import { tr } from '../lang/lang';

// The first screen: who you are, which lesson, go.

interface Go {
  profile: () => Profile; signIn: (name: string) => void; joinClass: (code: string) => void;
  walk: () => void; lesson: (l: Lesson) => void; vr: (l: Lesson | null) => void; licence: () => void; snapshot: () => Results;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class StartPage {
  private course = false; private chosen: Lesson | null = null; private name = $<HTMLInputElement>('name'); private code = $<HTMLInputElement>('class');
  constructor(private go: Go) {
    this.name.value = pilot().name; this.code.value = savedCode(); if (this.code.value) $<HTMLDetailsElement>('classbox').open = true;
    // typing here is not flying: without this the game takes the space bar
    $('menu').addEventListener('keydown', e => e.stopPropagation());
    this.name.oninput = () => { this.chosen = null; this.paint(); };
    this.code.oninput = () => { this.code.setCustomValidity(''); };
    $<HTMLFormElement>('start').onsubmit = e => e.preventDefault();      // Enter in a field presses the first button by itself
    const press = (id: string, run: () => void) => { $(id).onclick = e => { if (!this.settle()) return; (e.currentTarget as HTMLElement).blur(); run(); }; };
    press('fly', () => this.course ? this.go.lesson(this.lesson) : this.go.walk()); press('enter', () => this.go.walk()); press('vr', () => this.go.vr(this.course ? this.lesson : null)); press('licence', () => this.go.licence());
    $('copy').onclick = async () => { if (!this.settle()) return; const t = pack(this.go.snapshot()), b = $('copy'), was = tr('Copy my results'); try { await navigator.clipboard.writeText(t); b.textContent = tr('Copied. Paste it to your teacher'); } catch { prompt(tr('Copy this for your teacher:'), t); } setTimeout(() => { b.textContent = was; }, 4000); };
  }
  /** Building and progress are loaded: show the buttons. */
  show(course: boolean, vr: boolean, quest: boolean) {
    this.course = course; $('start').hidden = false; $('vr').hidden = !vr; for (const id of ['fly', 'lessons', 'about']) $(id).hidden = !course; if (!course) $('enter').classList.add('primary');
    if (quest && vr) { $('vr').classList.add('primary'); $('fly').classList.remove('primary'); $('start').prepend($('who')); $('go').prepend($('vr')); }
    this.paint(); (this.name.value || !course ? $(course ? 'fly' : 'enter') : this.name).focus({ preventScroll: true });
  }
  /** Whose progress to show: the pilot with the name in the field, or an empty one for a new name. */
  private stars() { const n = cleanName(this.name.value).toLocaleLowerCase(), l = pilots(), p = l.find(q => q.name.toLocaleLowerCase() === n); return p ? starsOf(loadProfile(p.id)) : !n || !l.length ? starsOf(this.go.profile()) : LESSONS.map(() => 0); }
  private get lesson() { return this.chosen ?? nextLesson(this.stars()) ?? LESSONS[LESSONS.length - 1]; }
  /** Name and class are what the fields say. False: the class code can't be right. */
  private settle() {
    const c = cleanCode(this.code.value); if (this.code.value.trim() && !c) { $<HTMLDetailsElement>('classbox').open = true; this.code.setCustomValidity(tr('A class code has 6 letters and numbers. Leave it empty if you have none.')); this.code.reportValidity(); return false; }
    if (this.name.value.trim()) this.go.signIn(this.name.value); this.go.joinClass(c); return true;
  }
  private paint() {
    const st = this.stars(), cur = this.lesson, others = pilots().filter(p => p.name.toLocaleLowerCase() !== cleanName(this.name.value).toLocaleLowerCase()).slice(0, 6), n = passed(st);
    $('pilots').hidden = !others.length; $('pilots').replaceChildren(...others.map(p => { const b = document.createElement('button'); b.type = 'button'; b.textContent = p.name; b.onclick = () => { this.name.value = p.name; this.chosen = null; this.paint(); $('fly').focus({ preventScroll: true }); }; return b; }));
    $('lessons').replaceChildren(...LESSONS.map(l => {
      const b = document.createElement('button'), s = st[l.n - 1]; b.type = 'button'; b.className = s ? 'done' : ''; b.setAttribute('aria-pressed', String(l === cur)); b.setAttribute('aria-label', tr(`Lesson ${l.n}: ${l.title}, ${s} of 3 stars`)); b.title = `${tr(l.title)}: ${tr(l.skill)}`;
      b.innerHTML = `<b>${l.n}</b><i aria-hidden="true">${[1, 2, 3].map(k => `<svg viewBox="0 0 20 20" class="${k <= s ? 'on' : ''}"><path d="M10 1l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L10 15.200l-5.600 3.100 1.200-6.300L1 7.600l6.300-.800z"/></svg>`).join('')}</i>`;
      b.onclick = () => { this.chosen = l; this.paint(); ($('lessons').children[l.n - 1] as HTMLElement).focus({ preventScroll: true }); }; const li = document.createElement('li'); li.append(b); return li;
    }));
    $('about').textContent = `${tr(cur.skill)}. ${n ? tr(`You have ${sum(st)} of ${TOTAL} stars.`) : ''}`; $('fly').textContent = tr(`Lesson ${cur.n}: ${cur.title}`);
    $('licence').hidden = !this.course || n < LESSONS.length; $('copy').hidden = !this.course || !n;
  }
}
