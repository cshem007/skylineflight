import { firstPad, looksLikeGamepad, padName, padSticks, profileFor, readAxis, readBinding, saveStore, standardProfile, store, Wizard, type Fn, type PadProfile } from './academy/controls';
import { connect, disconnect, dji, DJI_ID, djiProfile, firstTime, Rest, take } from './dji';
import type { InputOverride } from './input';
import { settings } from './settings';
import './controllerui.css';

// One controller window for the drones and the airplane: pick a ready-made layout, watch the sticks live,
// reverse a stick, or calibrate anything the browser sees as a gamepad. Saved per controller in this browser,
// in the same place as the Drone Academy, so one calibration works everywhere.

type Preset = 'pad' | 'aetr' | 'taer';
const FNS: [Fn, string, string][] = [['throttle', 'Throttle', 'Throttle'], ['yaw', 'Turn (yaw)', 'Pedals'], ['pitch', 'Pitch', 'Nose down / up'], ['roll', 'Roll', 'Bank']];
/** RC radio in USB joystick mode: channels 1 to 4 arrive as axes 0 to 3, in the radio's channel order. */
function radioProfile(p: Gamepad, order: 'aetr' | 'taer'): PadProfile {
  const ax = (c: string) => ({ i: order.indexOf(c), center: 0, pos: 1, neg: -1 });
  return { id: p.id, layout: 'custom', throttleSprings: false, axes: { roll: ax('a'), pitch: ax('e'), throttle: ax('t'), yaw: ax('r') }, buttons: { arm: { kind: 'axis', i: 4, dir: 1 }, back: { kind: 'axis', i: 5, dir: 1 } } };
}
export function activeProfile(p: Gamepad): PadProfile {
  const s = profileFor(p); if (s) return s.layout === 'standard' ? standardProfile(p) : s;
  return looksLikeGamepad(p) ? standardProfile(p) : radioProfile(p, 'aetr');
}
/** A DJI remote does what it does with a real drone. In menus: shutter is OK, pause is back, the dial goes through the drones. */
function djiInput(p: Gamepad): ReturnType<InputOverride> {
  const fly = dji.flying, on = (i: number) => p.buttons[i].pressed, d = p.axes[4], dial = Math.abs(d) < 0.08 ? 0 : d, turn = !fly && dji.keys;
  return { source: 'gamepad', sticks: padSticks(p, activeProfile(p)), tilt: fly ? dial : 0, buttons: { arm: on(0) && (!fly || dji.keys), rth: fly ? take('hold') : on(3), menu: take('tap'), mode: false, view: fly && on(1), recenter: fly && on(2), tiltUp: turn && dial > 0.5, tiltDown: turn && dial < -0.5 } };
}
/** Is a DJI remote in use? */
export const onDji = () => firstPad()?.id === DJI_ID;
const BUTTONS = ['Shutter', 'Photo/Video', 'Fn', 'Pause'], SWITCH = { S: 'Sport', N: 'Normal', C: 'Cine' };
/** Drone sim: saved or guessed profile for the connected controller. */
export const padOverride: InputOverride = ({ pad }) => {
  const p = pad ?? firstPad(); if (!p) return null; if (p.id === DJI_ID) return djiInput(p); const f = activeProfile(p), std = looksLikeGamepad(p), b = (i: number) => std && !!p.buttons[i]?.pressed;
  return { source: 'gamepad', sticks: padSticks(p, f), buttons: { arm: readBinding(p, f.buttons.arm), rth: readBinding(p, f.buttons.back), menu: readBinding(p, f.buttons.menu), mode: b(2), view: b(3), recenter: b(8), tiltUp: b(12) || b(5), tiltDown: b(13) || b(4) } };
};
/** Calibration of a DJI remote. We know which stick is which, so: let go, then circle both sticks. No order, nothing to press. */
class Circles {
  step: 'off' | 'rest' | 'circle' = 'off'; done = false; part = [0, 0, 0, 0, 0, 0, 0, 0]; late = false; private r = new Rest(0.25, 900); private c: number[] = []; private lo: number[] = []; private hi: number[] = []; private t = 0;
  start() { this.step = 'rest'; this.done = false; this.late = false; this.part.fill(0); this.r = new Rest(0.25, 900); }
  /** True when it has seen the middle and all eight ends, and the sticks are back. */
  update(p: Gamepad, now: number): boolean {
    if (this.step === 'rest') { const c = this.r.add(p.axes, now); if (c) { this.step = 'circle'; this.c = c; this.lo = [...c]; this.hi = [...c]; this.t = now; } return false; }
    if (this.step !== 'circle') return false; let away = false;
    this.c.forEach((c, i) => { const v = p.axes[i]; this.lo[i] = Math.min(this.lo[i], v); this.hi[i] = Math.max(this.hi[i], v); this.part[i * 2] = Math.min(1, (c - this.lo[i]) / 0.9); this.part[i * 2 + 1] = Math.min(1, (this.hi[i] - c) / 0.9); away ||= Math.abs(v - c) > 0.15; });
    this.late = now - this.t > 12000 && this.part.every(x => x > 0.6);      // a worn stick may never reach the last bit: then the player says it is enough
    return !away && this.part.every(x => x >= 1);
  }
  /** Full power comes a hair before the end of the stick, so it can always be reached. */
  result() { this.step = 'off'; this.done = true; return this.c.map((c, i) => ({ center: c, pos: c + (this.hi[i] - c) * 0.98, neg: c + (this.lo[i] - c) * 0.98 })); }
}
export const anyDialog = () => !!document.querySelector('dialog[open]');

export class ControllerUI {
  private d = document.createElement('dialog'); private w = new Wizard(); private a = new Circles(); private raf = 0; private last = 0; private key = ''; private okBtn = '';
  constructor(private kind: 'drone' | 'plane') {
    this.d.id = 'ctl'; document.body.append(this.d);
    this.d.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (e.target === this.d) this.d.close(); else if (b?.dataset.c === 'dji') { void (dji.state === 'on' ? disconnect() : connect()); } else if (b) this.act(b.dataset.c!, b.dataset.v ?? ''); });
    this.d.addEventListener('close', () => { cancelAnimationFrame(this.raf); this.w.close(); this.a.step = 'off'; this.a.done = false; }); this.d.addEventListener('keydown', e => e.stopPropagation());
    addEventListener('gamepadconnected', e => { const p = (e as GamepadEvent).gamepad; if (this.d.open) return; const radio = !looksLikeGamepad(p) && !profileFor(p); this.toast(`${padName(p)} connected. ${radio ? 'Looks like a radio: check the sticks once.' : 'Ready to fly.'}`, true); });
    addEventListener('gamepaddisconnected', () => this.toast('Controller disconnected. Keyboard is active.', false));
  }
  private toast(s: string, open: boolean) { document.getElementById('ctltoast')?.remove(); const t = document.createElement('div'); t.id = 'ctltoast'; t.setAttribute('role', 'status'); const x = document.createElement('span'); x.textContent = s; t.append(x); if (open) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Set up'; b.onclick = () => { t.remove(); this.open(); }; t.append(b); } document.body.append(t); setTimeout(() => t.remove(), 7000); }
  open() { this.key = ''; this.d.showModal(); this.last = performance.now(); const f = () => { if (!this.d.open) return; this.raf = requestAnimationFrame(f); this.frame(); }; f(); }

  private act(c: string, v: string) {
    const p = firstPad(); if (c === 'close') this.d.close(); if (!p) return;
    if (c === 'preset') { store.pads[p.id] = v === 'pad' ? standardProfile(p) : radioProfile(p, v as 'aetr'); saveStore(); }
    else if (c === 'mode') { if (p.id === DJI_ID && this.mode1(p) !== (v === '1')) { const f: PadProfile = JSON.parse(JSON.stringify(activeProfile(p))), a = f.axes; [a.throttle, a.pitch] = [a.pitch, a.throttle]; store.pads[p.id] = f; saveStore(); } settings.set('stickMode', +v as 1); }
    else if (c === 'auto') this.a.start(); else if (c === 'enough') this.autoDone(p);
    else if (c === 'rev') { const f: PadProfile = JSON.parse(JSON.stringify(activeProfile(p))), a = f.axes[v as Fn]; [a.pos, a.neg] = [a.neg, a.pos]; f.layout = 'custom'; store.pads[p.id] = f; saveStore(); }
    else if (c === 'springs') { const f: PadProfile = JSON.parse(JSON.stringify(activeProfile(p))); f.throttleSprings = !f.throttleSprings; f.layout = 'custom'; store.pads[p.id] = f; saveStore(); }
    else if (c === 'cal' || c === 'redo') this.w.startPad(p); else if (c === 'next') this.w.next(p); else if (c === 'back') this.w.back(); else if (c === 'cancel') { this.w.close(); this.a.step = 'off'; } else if (c === 'save') { this.w.save(); if (p.id === DJI_ID) firstTime(); }
    this.key = '';
  }
  /** Mode 1: throttle on the right stick. On a DJI remote the saved layout knows it. */
  private mode1(p: Gamepad) { return p.id === DJI_ID ? activeProfile(p).axes.throttle.i === 1 : settings.v.stickMode === 1; }
  private autoDone(p: Gamepad) { store.pads[p.id] = djiProfile(this.mode1(p), this.a.result()); saveStore(); }
  private preset(p: Gamepad): Preset | 'own' { const f = activeProfile(p), j = JSON.stringify(f.axes); return f.layout === 'standard' ? 'pad' : j === JSON.stringify(radioProfile(p, 'aetr').axes) ? 'aetr' : j === JSON.stringify(radioProfile(p, 'taer').axes) ? 'taer' : 'own'; }

  private frame() {
    const now = performance.now(), dt = Math.min(0.3, (now - this.last) / 1000), p = firstPad(), w = this.w; this.last = now; w.update(dt, p); if (this.a.step !== 'off') { if (p?.id !== DJI_ID) this.a.step = 'off'; else if (this.a.update(p, now)) this.autoDone(p); }
    const key = [dji.state, dji.note, p?.id, w.step, w.reviewing, w.warn, w.captured, this.a.step, this.a.done, this.a.late, p && JSON.stringify(store.pads[p.id]), settings.v.stickMode].join('|'); if (key !== this.key) { this.key = key; this.html(p); }
    const m = this.d.querySelector('.msg'); if (m) m.textContent = w.warn || w.msg || (w.step === 0 ? '' : w.current?.fn ? 'Waiting for the stick' : w.current?.btn ? 'Waiting for a button' : ''); const bar = this.d.querySelector<HTMLElement>('.ring i'); if (bar) bar.style.transform = `scaleX(${w.captured ? 1 : Math.min(1, w.hold / 0.45)})`;
    if (p) { this.sticks(p, now / 1000); const dj = p.id === DJI_ID, s = p.buttons.flatMap((b, i) => b.pressed ? [dj ? BUTTONS[i] : i] : []).join(', ') + (dj && dji.sw ? `|${SWITCH[dji.sw]}` : ''); if (s !== this.okBtn) { this.okBtn = s; const e = this.d.querySelector('.btns'); if (e) e.textContent = dj ? s.split('|').filter(Boolean).join(' · ') || 'Press a button' : s ? `Button ${s}` : 'Press any button to test it'; } }
  }
  private html(p: Gamepad | null) {
    const w = this.w, focus = (document.activeElement as HTMLElement | null)?.dataset?.c, seg = (c: string, on: string, o: [string, string][]) => `<div class="sg">${o.map(([v, n]) => `<button type="button" data-c="${c}" data-v="${v}" aria-pressed="${v === on}">${n}</button>`).join('')}</div>`, pl = this.kind === 'plane';
    const CV = '<canvas width="640" height="280"></canvas>', busy = w.step >= 0 || this.a.step !== 'off', onDji = p?.id === DJI_ID; this.d.classList.toggle('busy', busy); this.d.classList.toggle('fit', busy || onDji); let b = ''; if (!p) b = `<div class="none"><svg width="96" height="64" viewBox="0 0 96 64" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M26 10h44c14 0 20 40 12 44-7 3-12-12-20-12H34c-8 0-13 15-20 12C6 50 12 10 26 10z"/><circle cx="32" cy="24" r="6"/><circle cx="58" cy="33" r="5"/><circle cx="70" cy="20" r="2.5"/><circle cx="76" cy="26" r="2.5"/></svg><h3>Connect a controller</h3><p><b>Xbox or PlayStation:</b> plug in USB or pair Bluetooth, then press any button.</p><p><b>RC radio</b> (RadioMaster, FrSky, Jumper, DJI FPV): connect USB, choose <b>USB Joystick</b> on the radio, then move a stick.</p><p class="msg2">Waiting. The browser shows a controller only after you touch it.</p></div>`;
    else if (w.step >= 0 && !w.reviewing) { const s = w.current!, n = w.steps.length; b = `<div class="steps">${w.steps.map((_, i) => `<i class="${i < w.step ? 'done' : i === w.step ? 'on' : ''}"></i>`).join('')}</div><div class="two">${CV}<div class="side"><h3 class="in">${s.title}</h3><p class="in">${s.detail}</p><div class="ring"><i></i></div><p class="msg" role="status"></p><div class="row2"><button type="button" data-c="cancel">Cancel</button>${w.step ? '<button type="button" data-c="back">Back</button>' : ''}<span>${w.step + 1} / ${n}</span>${w.step === 0 ? '<button type="button" class="go2" data-c="next">Sticks are centred</button>' : s.btn ? '<button type="button" data-c="next">Skip</button>' : ''}</div></div></div>`; }
    else if (p.id === DJI_ID && this.a.step !== 'off') b = `<div class="two">${CV}<div class="side"><h3 class="in">${this.a.step === 'rest' ? 'Let go of both sticks' : 'Circle both sticks'}</h3><p class="in">${this.a.step === 'rest' ? 'Hands off for a second.' : 'Push them to the edge and go all the way round. Then let go. It saves by itself.'}</p><div class="row2"><button type="button" data-c="cancel">Cancel</button><span></span>${this.a.late ? '<button type="button" data-c="enough">Good enough, save</button>' : ''}</div></div></div>`;
    else if (w.reviewing) b = `<div class="two">${CV}<div class="side"><h3 class="in">${w.draft ? 'Calibration done' : 'Not complete'}</h3><p>${w.draft ? 'Save it, then move the sticks to check each direction.' : 'Some sticks were not recorded. Please try again.'}</p><div class="row2"><button type="button" data-c="cancel">Cancel</button><button type="button" data-c="redo">Redo</button><span></span>${w.draft ? '<button type="button" class="go2" data-c="save">Save</button>' : ''}</div></div></div>`;
    else if (p.id === DJI_ID) b = `<div class="two"><div class="side">${CV}<p class="hint">${!dji.keys ? 'Left stick up: take off. Hold it down: land. Dial: camera up, down. In menus, dial right: OK, left: back.' : pl ? 'Shutter: brakes. Photo/Video: flaps. Fn: view. Dial: trim. Pause: tap for the menu, hold for ' + 'gear or parking brake.' : 'Left stick up: take off. Hold it down: land. Shutter: photo. Dial: camera up, down. Fn: camera level or down. Photo/Video: view. Pause: tap to pause, hold to come home.'}</p></div><div class="side"><p class="name" role="status">${this.a.done ? '<span class="good">Calibrated and saved. Try the sticks.</span>' : '<b></b>'}<span class="btns"></span></p><button type="button" class="go2" data-c="auto">Auto calibrate</button><div class="lines"><span>Sticks</span>${seg('mode', this.mode1(p) ? '1' : '2', [['2', 'Mode 2 (usual)'], ['1', 'Mode 1']])}<span>Reverse</span><div class="sg">${FNS.map(([k, d, a]) => `<button type="button" data-c="rev" data-v="${k}">${pl ? a : k === 'yaw' ? 'Turn' : d}</button>`).join('')}</div></div><div class="row2"><button type="button" data-c="cal">Step by step</button><button type="button" data-c="dji">Disconnect</button></div></div></div>`;
    else { const pr = this.preset(p), f = activeProfile(p); b = `<p class="name"><b></b><span class="btns">Press any button to test it</span></p>${CV}
<div class="lines"><span>Layout</span>${seg('preset', pr, [['pad', 'Xbox / PlayStation'], ['aetr', 'Radio AETR'], ['taer', 'Radio TAER'], ...(pr === 'own' ? [['x', 'Calibrated'] as [string, string]] : [])])}${pr === 'pad' ? `<span>Stick mode</span>${seg('mode', String(settings.v.stickMode), [['2', 'Mode 2 (usual)'], ['1', 'Mode 1']])}` : ''}<span>Reverse</span><div class="sg">${FNS.map(([k, d, a]) => `<button type="button" data-c="rev" data-v="${k}">${pl ? a : d}</button>`).join('')}</div>${pr !== 'pad' ? `<span>Throttle stick</span>${seg('springs', f.throttleSprings ? '1' : '0', [['1', 'Springs back'], ['0', 'Stays in place']])}` : ''}</div>
<p class="hint">${pl ? (f.throttleSprings ? 'Right trigger or left stick up: more power. RB / LB: flaps. A: brakes. B: parking brake. Y: view. D-pad: trim.' : 'The throttle stick sets the power directly.') : 'Move the sticks: the dots must follow your hands.'} Wrong direction? Press Reverse. Wrong stick? Calibrate.</p><div class="row2"><span></span><button type="button" class="go2" data-c="cal">Calibrate step by step</button></div>`; }
    this.d.innerHTML = `<header><h2>Controller</h2><button type="button" data-c="close" aria-label="Close">✕</button></header><div class="bd">${busy || onDji ? '' : this.djiRow()}${b}</div>`; const nm = this.d.querySelector('.name b'); if (nm && p) nm.textContent = padName(p); this.okBtn = '-'; if (focus) this.d.querySelector<HTMLElement>(`[data-c="${focus}"]`)?.focus();
  }
  /** The DJI remotes without a screen are not seen by the browser until you connect them here. */
  private djiRow() {
    if (!dji.supported) return '<div class="dji"><p><b>DJI RC-N1, N2 or N3:</b> this browser cannot read it. Use our Android app, or Chrome or Edge on a computer. iPhone, iPad and the headset cannot.</p></div>';
    const on = dji.state === 'on';
    return `<div class="dji"><p>${dji.app ? '<b>DJI RC-N1, N2 or N3:</b> close DJI Fly, switch the remote on and plug the phone in like you always do. Leave the real drone switched off.' : '<b>DJI RC-N1, N2 or N3:</b> turn it on, plug its bottom USB-C socket into this device, then connect. Leave the real drone switched off.'}</p>${dji.android && !dji.app ? '<p><b>Easier:</b> <a href="./app/skyline.apk" download="upsyfly.apk">get our Android app</a>. It works with the normal short cable in the top socket.</p>' : ''}${dji.windows && !on ? '<p>First time on Windows? Install <a href="https://www.dji.com/downloads/softwares/dji-assistant-2-consumer-drones-series" target="_blank" rel="noopener">DJI Assistant 2</a> for its driver, then close it.</p>' : ''}${dji.note ? `<p role="status" class="bad">${dji.note}</p>` : ''}<button type="button" data-c="dji" ${dji.state === 'connecting' ? 'disabled' : ''}>${on ? 'Disconnect DJI remote' : dji.state === 'connecting' ? 'Connecting…' : 'Connect DJI remote'}</button></div>`;
  }
  /** Two sticks as the player holds them. In the wizard a ghost dot shows the movement to make. */
  private sticks(p: Gamepad, t: number) {
    const cv = this.d.querySelector('canvas'); if (!cv) return; const g = cv.getContext('2d')!, m1 = this.mode1(p), au = this.a.step !== 'off' ? this.a : null, w = this.w, s = w.step >= 0 && !w.reviewing ? w.current : null, f = w.draft ?? activeProfile(p), pl = this.kind === 'plane', v = Object.fromEntries(FNS.map(([k]) => [k, readAxis(p, f.axes[k])])) as Record<Fn, number>;
    g.clearRect(0, 0, 640, 280); const names = Object.fromEntries(FNS.map(([k, d, a]) => [k, pl ? a : d])), L: [Fn, Fn] = m1 ? ['yaw', 'pitch'] : ['yaw', 'throttle'], R: [Fn, Fn] = m1 ? ['roll', 'throttle'] : ['roll', 'pitch'];
    ([[170, L], [470, R]] as [number, [Fn, Fn]][]).forEach(([cx, [h, u]]) => {
      const cy = 122, r = 92, on = s?.fn === h || s?.fn === u; g.lineWidth = 2; g.strokeStyle = on ? '#ffb020' : '#2a4a5f'; g.fillStyle = '#0a151e'; g.beginPath(); g.roundRect(cx - r, cy - r, r * 2, r * 2, 20); g.fill(); g.stroke(); g.strokeStyle = '#1c3344'; g.beginPath(); g.moveTo(cx - r + 8, cy); g.lineTo(cx + r - 8, cy); g.moveTo(cx, cy - r + 8); g.lineTo(cx, cy + r - 8); g.stroke();
      if (au) { const [x, y] = cx < 320 ? [3, 2] : [0, 1], e = r - 9; ([[y * 2 + 1, 0, -e, 1, 0], [y * 2, 0, e, 1, 0], [x * 2, -e, 0, 0, 1], [x * 2 + 1, e, 0, 0, 1]] as const).forEach(([k, dx, dy, w, h]) => { const q = au.part[k], bar = (n: number, c: string) => { g.strokeStyle = c; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + dx - w * n, cy + dy - h * n); g.lineTo(cx + dx + w * n, cy + dy + h * n); g.stroke(); g.lineCap = 'butt'; }; bar(58, '#1c3344'); if (q > 0.05) bar(58 * q, q >= 1 ? '#4be08a' : '#ffb020'); });
        const px = p.axes[x], py = p.axes[y]; g.fillStyle = '#3fd0ff'; g.beginPath(); g.arc(cx + px * (r - 34), cy - py * (r - 34), 16, 0, 7); g.fill(); }
      else
      if (!s) { const x = cx + v[h] * (r - 18), y = cy - v[u] * (r - 18); g.strokeStyle = 'rgba(63,208,255,.4)'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.fillStyle = '#3fd0ff'; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill(); }
      else if (on) { const k = w.captured ? 1 : Math.min(1, (t * 0.8 % 1) * 1.6), e = 1 - (1 - k) ** 3, d = s.dir! * e * (r - 18), x = cx + (s.fn === h ? d : 0), y = cy - (s.fn === u ? d : 0); g.strokeStyle = 'rgba(255,176,32,.45)'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); g.fillStyle = w.captured ? '#4be08a' : '#ffb020'; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill(); }
      else { g.fillStyle = '#3b5568'; g.beginPath(); g.arc(cx, cy, 16, 0, 7); g.fill(); }
      g.fillStyle = '#c8d6e2'; g.font = '500 25px "Space Grotesk", system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(`↕ ${names[u]}`, cx, 243); g.fillText(`↔ ${names[h]}`, cx, 272);
    });
  }
}

/** Drive a flat menu with a controller: stick or D-pad moves the focus, A presses, B goes back. */
export class PadNav {
  private prev: string[] = []; private t = 0;
  update(root: HTMLElement | null, back?: () => void) {
    const p = firstPad(); if (!p || !root) return; const f = activeProfile(p), s = padSticks(p, f), std = looksLikeGamepad(p), b = (i: number) => std && p.buttons[i]?.pressed, now: string[] = [], v = Math.abs(s.pitch) > Math.abs(s.throttle) || !f.throttleSprings ? s.pitch : s.throttle;
    if (b(12) || v > 0.6) now.push('u'); if (b(13) || v < -0.6) now.push('d'); if (b(14) || s.roll < -0.6) now.push('l'); if (b(15) || s.roll > 0.6) now.push('r'); if (readBinding(p, f.buttons.arm)) now.push('a'); if (readBinding(p, f.buttons.back)) now.push('b');
    const hit = (k: string) => now.includes(k) && (!this.prev.includes(k) || (k !== 'a' && k !== 'b' && performance.now() - this.t > 260)), list = [...root.querySelectorAll<HTMLElement>('button:not(:disabled), a')].filter(e => e.offsetParent), cur = document.activeElement as HTMLElement, i = list.indexOf(cur);
    let to: HTMLElement | undefined; if (hit('u') || hit('d')) { const d = hit('d') ? 1 : -1, r0 = cur?.getBoundingClientRect(); to = i < 0 ? list.find(e => e.classList.contains('launch')) ?? list[0] : (d > 0 ? list.slice(i + 1) : list.slice(0, i).reverse()).find(e => Math.abs(e.getBoundingClientRect().top - r0.top) > 8); } else if (hit('l') || hit('r')) to = list[i + (hit('r') ? 1 : -1)];
    if ((hit('u') || hit('d')) && to) { const y = to.getBoundingClientRect().top; to = list.find(e => e.classList.contains('launch') && Math.abs(e.getBoundingClientRect().top - y) < 8) ?? to; }      // the big button wins its row
    if (to) { to.focus(); this.t = performance.now(); } if (hit('a')) (i >= 0 ? cur : list.find(e => e.classList.contains('launch')))?.click(); if (hit('b')) back?.(); this.prev = now;
  }
}
