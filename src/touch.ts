import './touch.css';

// Phones and tablets: thumb sticks, big buttons and menus made for fingers. Used by the drones and the airplane.
// Everything here is ordinary HTML on top of the 3D view, so it stays sharp and screen readers can see it.

const quest = /OculusBrowser|Quest/i.test(navigator.userAgent);
/** The main pointer is a finger (phone, tablet). Laptops with a touch screen keep the laptop interface. */
export const isTouch = !quest && navigator.maxTouchPoints > 0 && matchMedia('(hover: none) and (pointer: coarse)').matches;
if (isTouch) document.documentElement.classList.add('touch');

export const vibrate = (ms: number) => { if (isTouch) try { navigator.vibrate?.(ms); } catch { /* not allowed */ } };

/** Android goes full screen and sideways. iPhones have no full screen for web pages: there the home-screen icon does it. Call from a tap. */
export function goFullscreen() {
  if (!isTouch || document.fullscreenElement) return;
  const lock = () => (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> } | undefined)?.lock?.('landscape').catch(() => null);
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(lock).catch(() => null);
}

/** Keep the screen on while flying: thumbs that rest on glass send no events. */
let wake: { release(): Promise<void> } | null = null, wantWake = false;
export function keepAwake(on: boolean) {
  if (!isTouch || on === wantWake) return; wantWake = on;
  if (on) askWake(); else { void wake?.release().catch(() => null); wake = null; }
}
const askWake = () => (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').then(w => { if (wantWake) wake = w; else void w.release(); }).catch(() => null);
document.addEventListener('visibilitychange', () => { if (wantWake && !document.hidden) askWake(); });

export interface Btn { id: string; label: string; aria?: string; hold?: boolean }
interface Pad { el: HTMLElement; ring: HTMLElement; knob: HTMLElement; id: number; ox: number; oy: number; x: number; y: number }

export class TouchControls {
  el = document.createElement('div');
  left = { x: 0, y: 0 }; right = { x: 0, y: 0 };       // -1..1, x right, y up
  slider = 0;                                          // 0..1, stays where you leave it
  held = new Set<string>();
  /** performance.now() of the last touch on these controls */
  last = 0;
  onTap: (id: string) => void = () => {};
  onSlide: (v: number) => void = () => {};
  /** Return true to let a finger in the stick area reach the 3D view instead (cockpit switches). */
  through: ((e: PointerEvent) => boolean) | null = null;
  private pads: Partial<Record<'left' | 'right', Pad>> = {};
  private track: HTMLElement | null = null; private sheetEl = document.createElement('div'); private sheetKey = '';

  constructor(o: { left: 'stick' | 'throttle'; leftHint: string; rightHint: string; top: Btn[]; mid: Btn[] }) {
    const b = (x: Btn) => `<button type="button" data-b="${x.id}"${x.aria ? ` aria-label="${x.aria}"` : ''}>${x.label}</button>`;
    this.el.id = 'touch'; this.el.hidden = true;
    this.el.innerHTML = `${o.left === 'stick' ? '<div class="zone left"></div>' : `<div class="thr" role="slider" tabindex="-1" aria-label="${o.leftHint}" aria-valuemin="0" aria-valuemax="100"><i></i><b></b><span></span></div>`}<div class="zone right"></div>
<button type="button" class="pause" data-b="menu" aria-label="Pause"><svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><rect x="3" y="2" width="4" height="14" rx="1"/><rect x="11" y="2" width="4" height="14" rx="1"/></svg></button><div class="tops">${o.top.map(b).join('')}</div><div class="mids">${o.mid.map(b).join('')}</div>`;
    this.sheetEl.id = 'sheet'; this.sheetEl.hidden = true; document.body.append(this.el, this.sheetEl);
    for (const [side, hint] of [['left', o.leftHint], ['right', o.rightHint]] as const) { const z = this.el.querySelector<HTMLElement>('.zone.' + side); if (z) this.pads[side] = this.stick(z, side, hint); }
    this.track = this.el.querySelector('.thr'); if (this.track) this.throttle(this.track);
    // pointerdown, not click: a second finger must work while the thumbs are on the sticks
    this.el.querySelectorAll<HTMLElement>('[data-b]').forEach(x => {
      const id = x.dataset.b!;
      x.addEventListener('pointerdown', e => { e.preventDefault(); x.setPointerCapture(e.pointerId); this.last = performance.now(); this.held.add(id); x.classList.add('down'); vibrate(8); this.onTap(id); });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) x.addEventListener(n, () => { this.held.delete(id); x.classList.remove('down'); });
      x.addEventListener('click', e => { if (e.detail === 0) this.onTap(id); });      // keyboard and screen readers
    });
    const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };             // no text selection, magnifier or page zoom while flying
    this.el.addEventListener('touchstart', stop, { passive: false }); this.el.addEventListener('touchmove', stop, { passive: false }); this.el.addEventListener('contextmenu', stop);
    addEventListener('blur', () => this.release());
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.last = performance.now(); }, true);      // any touch brings the thumb sticks back after a controller
  }

  private stick(zone: HTMLElement, side: 'left' | 'right', hint: string): Pad {
    zone.innerHTML = `<div class="ring"><div class="knob"></div><span>${hint}</span></div>`;
    const ring = zone.querySelector<HTMLElement>('.ring')!, p: Pad = { el: zone, ring, knob: zone.querySelector<HTMLElement>('.knob')!, id: -1, ox: 0, oy: 0, x: 0, y: 0 }, R = 58;
    const show = () => { p.knob.style.transform = `translate(${p.x * R}px, ${-p.y * R}px)`; this[side].x = p.x; this[side].y = p.y; };
    zone.addEventListener('pointerdown', e => {
      if (p.id >= 0) return; if (this.through?.(e)) return;
      e.preventDefault(); p.id = e.pointerId; zone.setPointerCapture(e.pointerId); this.last = performance.now();
      // the stick appears under your thumb, wherever it lands
      const z = zone.getBoundingClientRect(), x = e.clientX - z.left, y = e.clientY - z.top; p.ox = e.clientX; p.oy = e.clientY; p.x = p.y = 0;
      ring.style.left = x + 'px'; ring.style.top = y + 'px'; zone.classList.add('on'); show();
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== p.id) return; let x = (e.clientX - p.ox) / R, y = (p.oy - e.clientY) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      p.x = x; p.y = y; this.last = performance.now(); if (l > 0.4) this.el.classList.add('know-' + side); show();
    });
    const end = (e: PointerEvent) => { if (e.pointerId === p.id) this.free(p, side); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
    return p;
  }
  private free(p: Pad, side: 'left' | 'right') { p.id = -1; p.x = p.y = 0; this[side].x = this[side].y = 0; p.knob.style.transform = ''; p.ring.style.left = p.ring.style.top = ''; p.el.classList.remove('on'); }

  private throttle(t: HTMLElement) {
    let id = -1, y0 = 0, v0 = 0;
    t.addEventListener('pointerdown', e => { e.preventDefault(); if (id >= 0) return; id = e.pointerId; t.setPointerCapture(id); y0 = e.clientY; v0 = this.slider; this.last = performance.now(); t.classList.add('on'); });
    t.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const v = Math.min(1, Math.max(0, v0 + (y0 - e.clientY) / (t.clientHeight * 0.8))); if ((v === 0 || v === 1) && v !== this.slider) vibrate(10); this.last = performance.now(); this.setSlider(v); this.onSlide(v); if (v === 0 || v === 1) { y0 = e.clientY; v0 = v; } });
    const end = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; t.classList.remove('on'); } }; t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end); t.addEventListener('lostpointercapture', end);
  }
  setSlider(v: number) {
    this.slider = v; const t = this.track, s = Math.round(v * 100); if (!t || t.dataset.v === String(s)) return; t.dataset.v = String(s); t.style.setProperty('--v', String(v)); t.setAttribute('aria-valuenow', String(s)); t.querySelector('span')!.innerHTML = `${s}<small>%</small>`;
  }
  /** Let go of everything (menu opened, phone call, window lost). */
  release() { for (const s of ['left', 'right'] as const) { const p = this.pads[s]; if (p) this.free(p, s); } this.held.clear(); this.el.querySelectorAll('.down').forEach(x => x.classList.remove('down')); }
  show(on: boolean) { if (this.el.hidden === !on) return; this.el.hidden = !on; if (!on) this.release(); }
  /** Change a button's text, hide it, or light it. */
  btn(id: string, label: string | null, lit = false) {
    const b = this.el.querySelector<HTMLElement>(`[data-b="${id}"]`); if (!b) return; if (b.hidden !== (label === null)) b.hidden = label === null;
    if (label !== null && b.textContent !== label) b.textContent = label; b.classList.toggle('lit', lit);
  }
  hint(side: 'left' | 'right', text: string) { const s = this.pads[side]?.ring.querySelector('span'); if (s && s.textContent !== text) s.textContent = text; }
  private chosen = -1;
  /** With a controller: which row of the sheet it is on. */
  choose(i: number) { if (i === this.chosen) return; this.chosen = i; this.sheetEl.querySelectorAll<HTMLElement>('[data-i]').forEach((b, n) => { b.classList.toggle('sel', n === i); if (n === i) b.scrollIntoView({ block: 'nearest' }); }); }
  /** Pause, crash and result screens: real buttons, big enough for a thumb. Null hides it. */
  sheet(s: { title: string; sub?: string; bad?: boolean; rows?: [string, string][]; tip?: string; items: { label: string; act: () => void }[] } | null) {
    const key = s ? JSON.stringify([s.title, s.sub, s.rows, s.tip, s.items.map(i => i.label)]) : ''; if (key === this.sheetKey) return; this.sheetKey = key; const el = this.sheetEl; el.hidden = !s; if (!s) return;
    el.innerHTML = `<div class="card" role="dialog" aria-modal="true"><div class="info"><h2 class="${s.bad ? 'bad' : ''}">${s.title}</h2>${s.sub ? `<p>${s.sub}</p>` : ''}${s.rows?.length ? `<dl>${s.rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}${s.tip ? `<p class="tip">${s.tip}</p>` : ''}</div><div class="acts">${s.items.map((i, n) => `<button type="button" data-i="${n}"${n ? '' : ' class="first"'}>${i.label}</button>`).join('')}</div></div>`;
    this.chosen = -1; el.querySelectorAll<HTMLElement>('[data-i]').forEach(b => { b.onclick = () => { vibrate(8); s.items[+b.dataset.i!].act(); }; });
  }
}
