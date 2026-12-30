import './phone.css';
import { TouchControls, goFullscreen, keepAwake, vibrate } from '../../touch';
import { KINDS, type Kind } from '../missions/room';
import { FULL_ONLY, PHONE_KINDS } from './missions';

// The Drone Academy on a phone: a left thumb to walk, a right thumb to look, two thumbs to fly, and lists made for fingers.
// It is not the whole simulator, and it says so on the start page and under the missions.
// The sticks and the sheets come from src/touch.ts, the same ones the city uses. The game itself stays in main.ts and tells this file what is going on once per frame.

export interface PhoneRoom { id: string; name: string; best: string | null; done: boolean }
export interface PhoneCard { kind: Kind; rooms: PhoneRoom[] }
export interface PhoneAct { label: string; run: () => void }
export interface PhoneState {
  state: 'boot' | 'walk' | 'ui' | 'takeoff' | 'fly';
  /** Walking: what you can use here, and what you can fly here. */
  use?: PhoneAct | null; fly?: PhoneAct | null;
  /** Flying. */
  phase?: string; ready?: boolean; pad?: boolean; mode1?: boolean; calm?: boolean;
  sheet?: { title: string; sub?: string; bad?: boolean; rows?: [string, string][]; items: { label: string; act: () => void }[]; picture?: string; stars?: number } | null;
}
const TOTAL = PHONE_KINDS.length + FULL_ONLY.length;
export const PART = `This is the phone version: ${PHONE_KINDS.length} of the ${TOTAL} missions.`;
export const WHOLE = 'The whole simulator runs on a computer or a Quest.';
const img = (k: Kind, room?: string) => `${import.meta.env.BASE_URL}academy/look/${k === 'rings' ? `rings-${room ?? 'room6'}` : k}.webp`;
const esc = (t: string) => t.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);

export class Phone {
  touch = new TouchControls({ left: 'stick', leftHint: 'Walk', rightHint: 'Move', top: [{ id: 'list', label: 'Missions' }], mid: [{ id: 'use', label: '' }, { id: 'fly', label: '' }, { id: 'arm', label: 'Take off' }] });
  private list = document.createElement('div'); private look = { id: -1, x: 0, y: 0 }; private acts: { use?: PhoneAct | null; fly?: PhoneAct | null } = {}; private walking = false; private pic = ''; private openedAt = 0;
  onLook: (dx: number, dy: number) => void = () => {};
  /** A button of the flight: also when the finger was gone again before the next frame. */
  onButton: (id: string) => void = () => {};
  onMissions: () => PhoneCard[] = () => [];
  /** The coach's job, on top of the list. */
  onJob: () => { head: string; name: string; text: string; kind: Kind; room: string } | null = () => null;
  onPick: (kind: Kind, room: string) => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    const T = this.touch; canvas.style.touchAction = 'none'; T.el.classList.add('academy');
    this.list.id = 'missions'; this.list.hidden = true; document.body.append(this.list);
    // the list opens when your finger goes down: the same finger going up must not press what is under it now
    this.list.addEventListener('click', e => { if (performance.now() - this.openedAt < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
    T.onTap = id => { if (id === 'list') this.open(); else if (id === 'use') this.acts.use?.run(); else if (id === 'fly') this.acts.fly?.run(); else this.onButton(id); };
    // walking: a finger anywhere but on the left stick and the buttons turns your head
    T.through = e => this.walking && !(e.target as HTMLElement).closest('.zone.left');
    addEventListener('pointerdown', e => { const t = e.target as HTMLElement; if (this.walking && this.look.id < 0 && (t === canvas || t.closest?.('.zone.right'))) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', e => { const l = this.look; if (e.pointerId !== l.id) return; this.onLook(e.clientX - l.x, e.clientY - l.y); l.x = e.clientX; l.y = e.clientY; });
    for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, e => { if (e.pointerId === this.look.id) this.look.id = -1; });
    addEventListener('blur', () => { this.look.id = -1; });
  }

  /** The start page says what this is, and shows thumbs instead of keys. */
  startPage(root: HTMLElement) {
    const b = root.querySelector('#enter')!, note = document.createElement('p'); note.id = 'part'; note.innerHTML = `<b>${PART}</b> ${WHOLE}`; b.parentElement!.after(note);
    const d = root.querySelector('details'); if (d) d.innerHTML = `<summary>How to steer</summary><div class="controls thumbs">
<div class="ctitle">Walking</div><div class="row"><b>Left thumb</b><span>walk</span></div><div class="row"><b>Right thumb</b><span>drag to look around</span></div>
<div class="ctitle">Flying</div><div class="row"><b>Left thumb</b><span>up, down, turn</span></div><div class="row"><b>Right thumb</b><span>forward, back, sideways</span></div></div>`;
  }
  /** From the tap on Start: browsers allow full screen only then. */
  begin() { goFullscreen(); this.open(); }

  get listOpen() { return !this.list.hidden; }
  close() { this.list.hidden = true; }
  /** The missions of this version, with the ones it does not have under them. */
  open() {
    const cards = this.onMissions(), el = this.list, job = this.onJob(); this.touch.release();
    const next = job ? undefined : cards.find(c => !c.rooms.some(r => r.done))?.kind;
    el.innerHTML = `<div class="page"><header><h2>Missions</h2><button type="button" data-x>Walk around</button></header>
<p class="part"><b>${PART}</b> ${WHOLE}</p>${job ? `<div class="job"><img src="${img(job.kind, job.room)}" alt="" decoding="async"><div><em>${esc(job.head)}</em><b>${esc(job.name)}</b><i>${esc(job.text)}</i><p><button type="button" class="go" data-k="${job.kind}" data-r="${job.room}">Fly now</button><button type="button" data-walk>Walk to the coach</button></p></div></div>` : ''}<div class="cards">${cards.map(c => {
      const done = c.rooms.filter(r => r.done).length, many = c.rooms.length > 1, r = c.rooms.find(q => !q.done) ?? c.rooms[0];
      const state = many ? `${done} of ${c.rooms.length} rooms done` : r.best ? `Your best: ${esc(r.best)}` : done ? 'Done' : c.kind === next ? 'Start with this one' : 'Not flown yet';
      return `<div class="mc${c.kind === next ? ' next' : ''}"><button type="button" data-k="${c.kind}" data-r="${r.id}"><img src="${img(c.kind, r.id)}" alt="" decoding="async"><span><b>${esc(KINDS[c.kind].name)}</b><i>${esc(KINDS[c.kind].goal)}</i><em>${done && !many ? '✓ ' : ''}${state}</em></span></button>${many ? `<div class="rooms" role="group" aria-label="Rooms">${c.rooms.map(q => `<button type="button" data-k="${c.kind}" data-r="${q.id}">${q.done ? '✓ ' : ''}${esc(q.name)}</button>`).join('')}</div>` : ''}</div>`;
    }).join('')}</div>
<section class="full"><h3>Only in the whole version</h3><ul>${FULL_ONLY.map(k => `<li><img src="${img(k)}" alt="" loading="lazy" decoding="async"><span><b>${esc(KINDS[k].name)}</b><i>${esc(KINDS[k].goal)}</i></span></li>`).join('')}</ul>
<p>Open this page on a computer or in the browser of a Quest.</p><button type="button" data-send>Send the link</button></section></div>`;
    el.hidden = false; el.scrollTop = 0; this.openedAt = performance.now();
    el.querySelectorAll<HTMLElement>('[data-x], [data-walk]').forEach(b => { b.onclick = () => { vibrate(8); this.close(); }; });
    el.querySelector<HTMLElement>('[data-send]')!.onclick = e => void this.send(e.currentTarget as HTMLElement);
    el.querySelectorAll<HTMLElement>('[data-k]').forEach(b => { b.onclick = () => { vibrate(8); goFullscreen(); this.close(); this.onPick(b.dataset.k as Kind, b.dataset.r!); }; });
  }
  private async send(b: HTMLElement) {
    const url = new URL('academy.html', location.href).href;
    try { if (navigator.share) { await navigator.share({ title: 'Drone Academy', url }); return; } await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; }
    catch (e) { if ((e as Error).name !== 'AbortError') b.textContent = url; }
  }

  /** Once per frame: which buttons and sheets belong to what you are doing now. */
  step(s: PhoneState) {
    const T = this.touch, walk = s.state === 'walk', fly = s.state === 'fly', sheet = fly ? s.sheet ?? null : null, open = this.listOpen;
    if (this.walking !== (walk && !open)) { this.walking = walk && !open; this.look.id = -1; T.release(); T.el.classList.toggle('walk', walk); }
    T.show(this.walking || fly && !sheet && !!s.ready && !s.pad); keepAwake(s.state === 'takeoff' || fly && !sheet);
    if (walk) {
      this.acts = { use: s.use, fly: s.fly }; T.btn('use', s.use?.label ?? null); T.btn('fly', s.fly?.label ?? null); T.btn('arm', null); T.btn('list', 'Missions'); T.hint('left', 'Walk'); T.el.classList.remove('calm');
    } else if (fly) {
      T.btn('use', null); T.btn('fly', null); T.btn('list', null); T.btn('arm', s.phase === 'landed' ? 'Take off' : s.phase === 'crashed' ? null : s.phase === 'landing' ? 'Stop landing' : 'Land'); T.el.classList.toggle('air', s.phase !== 'landed');
      T.hint('left', s.mode1 ? 'Forward, turn' : 'Up, down, turn'); T.hint('right', s.mode1 ? 'Up, sideways' : 'Move'); T.el.classList.toggle('calm', !!s.calm);
    }
    T.sheet(sheet && { ...sheet, sub: sheet.stars ? `<span class="stars" role="img" aria-label="${sheet.stars} of 3 stars">${[1, 2, 3].map(i => `<svg viewBox="0 0 24 24" aria-hidden="true"${i <= sheet.stars! ? ' class="on"' : ''}><path d="M12 2.2l3 6.4 7 .9-5.1 4.9 1.3 7L12 18l-6.2 3.4 1.3-7L2 9.5l7-.9z"/></svg>`).join('')}</span>` : sheet.sub });
    // your picture of the impressive shot, on its result
    const pic = sheet?.picture ?? '', info = document.querySelector('#sheet .info'); if (pic && info && (pic !== this.pic || !info.querySelector('img'))) { const i = new Image(); i.src = pic; i.alt = 'Your best picture'; info.querySelector('img')?.remove(); info.prepend(i); } this.pic = pic;
  }
}
