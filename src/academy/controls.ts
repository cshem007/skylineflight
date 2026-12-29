import { shape, type InputOverride, type Sticks, type Buttons } from '../input';
import { settings } from '../settings';

// Controller calibration. Any controller the browser sees as a gamepad works: Xbox and PlayStation pads,
// and RC radios in USB joystick mode (they show up as a gamepad with odd axis numbers and switches).
// The wizard asks you to move each stick, records which axis moved and how far, and saves a profile
// per controller in this browser. The keyboard can be re-bound the same way.

export type Fn = 'throttle' | 'yaw' | 'pitch' | 'roll';
export type BtnFn = 'arm' | 'back' | 'menu';
export type Binding = { kind: 'button'; i: number } | { kind: 'axis'; i: number; dir: 1 | -1 };
/** pos = raw value with the stick at the + end (throttle up, yaw right, pitch forward, roll right) */
export interface AxisCal { i: number; center: number; pos: number; neg: number; }
export interface PadProfile { id: string; layout: 'standard' | 'custom'; axes: Record<Fn, AxisCal>; buttons: Partial<Record<BtnFn, Binding>>; throttleSprings: boolean; }
export type KeyFn = 'throttleUp' | 'throttleDown' | 'yawLeft' | 'yawRight' | 'pitchFwd' | 'pitchBack' | 'rollLeft' | 'rollRight';
export type KeyBinds = Record<KeyFn, string>;
interface Store { pads: Record<string, PadProfile>; keys: KeyBinds | null; }

export const DEFAULT_KEYS: KeyBinds = { throttleUp: 'KeyW', throttleDown: 'KeyS', yawLeft: 'KeyA', yawRight: 'KeyD', pitchFwd: 'ArrowUp', pitchBack: 'ArrowDown', rollLeft: 'ArrowLeft', rollRight: 'ArrowRight' };
const KEY = 'academy.controls';

function load(): Store { try { const r = localStorage.getItem(KEY); if (r) { const s = JSON.parse(r); return { pads: s.pads ?? {}, keys: s.keys ?? null }; } } catch { /* none */ } return { pads: {}, keys: null }; }
export const store: Store = load();
export function saveStore() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* blocked */ } }

/** The first connected gamepad (any number of axes). */
export function firstPad(): Gamepad | null { return [...(navigator.getGamepads?.() ?? [])].find(p => p && p.connected) ?? null; }
export const padName = (p: Gamepad) => p.id.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Gamepad';
/** Pads whose sticks spring back to the middle. RC radios have a throttle that stays where you leave it. */
export const looksLikeGamepad = (p: Gamepad) => p.mapping === 'standard' || /xbox|xinput|dualshock|dualsense|wireless controller|playstation|054c|045e|057e|gamepad|joy-?con|8bitdo/i.test(p.id);

export function standardProfile(p: Gamepad): PadProfile {
  const m1 = settings.v.stickMode === 1;
  const ax = (i: number, posIsNegative: boolean): AxisCal => ({ i, center: 0, pos: posIsNegative ? -1 : 1, neg: posIsNegative ? 1 : -1 });
  return {
    id: p.id, layout: 'standard', throttleSprings: true,
    axes: { yaw: ax(0, false), roll: ax(2, false), throttle: ax(m1 ? 3 : 1, true), pitch: ax(m1 ? 1 : 3, true) },
    buttons: { arm: { kind: 'button', i: 0 }, back: { kind: 'button', i: 1 }, menu: { kind: 'button', i: 9 } }
  };
}
export const profileFor = (p: Gamepad | null) => p ? store.pads[p.id] ?? null : null;

export function readAxis(p: Gamepad, a: AxisCal) {
  const raw = p.axes[a.i] ?? a.center, d = raw - a.center;
  const toPos = a.pos - a.center, toNeg = a.neg - a.center;
  let v = d * toPos > 0 ? d / toPos : d * toNeg > 0 ? -d / toNeg : 0;
  if (!Number.isFinite(v)) v = 0;
  return Math.max(-1, Math.min(1, v));
}
export function readBinding(p: Gamepad, b: Binding | undefined) {
  if (!b) return false;
  return b.kind === 'button' ? !!p.buttons[b.i]?.pressed : (p.axes[b.i] ?? 0) * b.dir > 0.5;
}
export function padSticks(p: Gamepad, prof: PadProfile): Sticks {
  return { throttle: shape(readAxis(p, prof.axes.throttle), 0.15), yaw: shape(readAxis(p, prof.axes.yaw)), pitch: shape(readAxis(p, prof.axes.pitch)), roll: shape(readAxis(p, prof.axes.roll)) };
}

/** Plugs the saved calibration into the shared Input class. */
export const controlsOverride: InputOverride = ({ key, pad, prev }) => {
  const p = pad ?? firstPad(), saved = profileFor(p);
  const prof = p && saved?.layout === 'standard' ? standardProfile(p) : saved;   // standard layout follows Settings › Stick mode
  if (p && prof) {
    const buttons: Buttons = { arm: readBinding(p, prof.buttons.arm), rth: readBinding(p, prof.buttons.back), mode: prof.layout === 'standard' && !!p.buttons[2]?.pressed, view: prof.layout === 'standard' && !!p.buttons[3]?.pressed, recenter: false, tiltUp: prof.layout === 'standard' && !!(p.buttons[5]?.pressed || p.buttons[12]?.pressed), tiltDown: prof.layout === 'standard' && !!(p.buttons[4]?.pressed || p.buttons[13]?.pressed), menu: readBinding(p, prof.buttons.menu) };
    return { source: 'gamepad', sticks: padSticks(p, prof), buttons };
  }
  if (p) return null;                                       // a pad without a profile: the built-in mapping
  const k = store.keys; if (!k) return null;                // default keys: the built-in mapping
  const ax = (neg: string, pos: string) => (key(pos) ? 1 : 0) - (key(neg) ? 1 : 0), sm = (o: number, n: number) => o + (n - o) * 0.18;
  return { source: 'keyboard', sticks: { throttle: sm(prev.throttle, ax(k.throttleDown, k.throttleUp)), yaw: sm(prev.yaw, ax(k.yawLeft, k.yawRight)), pitch: sm(prev.pitch, ax(k.pitchBack, k.pitchFwd)), roll: sm(prev.roll, ax(k.rollLeft, k.rollRight)) } };
};

/* ---------------- the wizard ---------------- */
export interface WizStep { title: string; detail: string; fn?: Fn; dir?: 1 | -1; btn?: BtnFn; key?: KeyFn; }
const STICK_STEPS: WizStep[] = [
  { title: 'Centre the sticks', detail: 'Let go of both sticks. RC radio: put the throttle stick in the middle. Then press Next.' },
  { title: 'Throttle UP', detail: 'Push the throttle stick all the way up and hold it.', fn: 'throttle', dir: 1 },
  { title: 'Throttle DOWN', detail: 'Now all the way down and hold.', fn: 'throttle', dir: -1 },
  { title: 'Yaw RIGHT', detail: 'Throttle back to the middle. Push the yaw stick (turn) to the right and hold.', fn: 'yaw', dir: 1 },
  { title: 'Yaw LEFT', detail: 'Now all the way left and hold.', fn: 'yaw', dir: -1 },
  { title: 'Pitch FORWARD', detail: 'Push the pitch stick (fly forward) up and hold.', fn: 'pitch', dir: 1 },
  { title: 'Pitch BACK', detail: 'Now all the way down and hold.', fn: 'pitch', dir: -1 },
  { title: 'Roll RIGHT', detail: 'Push the roll stick (slide sideways) to the right and hold.', fn: 'roll', dir: 1 },
  { title: 'Roll LEFT', detail: 'Now all the way left and hold.', fn: 'roll', dir: -1 },
  { title: 'Take off / select button', detail: 'Press the button or flip the switch you want for take-off, land and "select".', btn: 'arm' },
  { title: 'Back button', detail: 'Press the button or switch you want for "back" (close a screen, return to walking).', btn: 'back' },
  { title: 'Menu button', detail: 'Press the button or switch you want for the pause menu and the tablet.', btn: 'menu' }
];
const KEY_STEPS: WizStep[] = ([
  ['throttleUp', 'Throttle UP'], ['throttleDown', 'Throttle DOWN'], ['yawLeft', 'Yaw LEFT'], ['yawRight', 'Yaw RIGHT'],
  ['pitchFwd', 'Pitch FORWARD'], ['pitchBack', 'Pitch BACK'], ['rollLeft', 'Roll LEFT'], ['rollRight', 'Roll RIGHT']
] as [KeyFn, string][]).map(([key, t]) => ({ title: t, detail: `Press the key for ${t.toLowerCase()}.`, key }));

export class Wizard {
  device: 'keyboard' | 'pad' = 'pad';
  padId = '';
  step = -1;                 // -1 = overview page, steps.length = review page
  msg = ''; warn = '';
  hold = 0; captured = false; sinceCapture = 0;
  private center: number[] = [];
  private axes: Partial<Record<Fn, AxisCal>> = {};
  private btns: Partial<Record<BtnFn, Binding>> = {};
  private keys: Partial<KeyBinds> = {};
  private baseBtns: boolean[] = [];
  private baseAxes: number[] = [];
  private peak = 0; private peakAxis = -1;
  springs = true;
  draft: PadProfile | null = null;
  keyDraft: KeyBinds | null = null;

  get steps() { return this.device === 'pad' ? this.padId.startsWith('DJI') ? STICK_STEPS.filter(s => !s.btn) : STICK_STEPS : KEY_STEPS; }      // the buttons of a DJI remote have fixed jobs
  get current(): WizStep | null { return this.steps[this.step] ?? null; }
  get reviewing() { return this.step >= this.steps.length; }

  startPad(p: Gamepad) { this.device = 'pad'; this.padId = p.id; this.step = 0; this.axes = {}; this.btns = {}; this.draft = null; this.warn = ''; this.springs = looksLikeGamepad(p); this.resetStep(); }
  startKeys() { this.device = 'keyboard'; this.step = 0; this.keys = {}; this.keyDraft = null; this.warn = ''; this.resetStep(); }
  close() { this.step = -1; this.draft = null; this.keyDraft = null; }
  private resetStep() { this.hold = 0; this.captured = false; this.sinceCapture = 0; this.peak = 0; this.peakAxis = -1; this.msg = ''; const p = firstPad(); this.baseBtns = p ? p.buttons.map(b => b.pressed) : []; this.baseAxes = p ? [...p.axes] : []; }

  /** "Next" on the centre step, "Skip" on a button step. */
  next(p: Gamepad | null) {
    const s = this.current; if (!s) return;
    if (this.device === 'pad' && this.step === 0) { if (!p) return; this.center = [...p.axes]; }
    this.advance();
  }
  private advance() {
    this.step++; this.resetStep();
    if (this.reviewing) this.buildDraft();
  }
  back() { if (this.step > 0) { this.step--; this.resetStep(); } }

  /** Feed it every frame while the wizard is open. */
  update(dt: number, p: Gamepad | null) {
    const s = this.current; if (!s || this.device !== 'pad' || !p || p.id !== this.padId) return;
    if (s.fn) {
      if (this.captured) {   // wait for the stick to come back (or a moment, for a throttle that stays put)
        this.sinceCapture += dt; const a = this.axes[s.fn]!, dev = Math.abs((p.axes[a.i] ?? 0) - a.center);
        if (dev < 0.3 || this.sinceCapture > 1.6) this.advance();
        return;
      }
      const taken = new Set(Object.entries(this.axes).filter(([f]) => f !== s.fn).map(([, a]) => a!.i));
      let best = -1, dev = 0;
      const existing = this.axes[s.fn];
      // the second end of a stick must be on the other side of centre (a radio throttle left at the top is not "down")
      const otherSide = (i: number, v: number) => !existing || existing.i !== i || (v - existing.center) * ((s.dir === 1 ? existing.neg : existing.pos) - existing.center) < 0;
      p.axes.forEach((v, i) => { if (taken.has(i) || !otherSide(i, v)) return; const d = Math.abs(v - (this.center[i] ?? 0)); if (d > dev) { dev = d; best = i; } });
      if (existing && best !== existing.i && dev > 0.5) { this.warn = `That moved a different stick (axis ${best}). Use the same stick as before.`; this.hold = 0; return; }
      if (dev > 0.5) {
        this.warn = ''; if (best !== this.peakAxis) { this.peakAxis = best; this.peak = 0; this.hold = 0; }
        const v = p.axes[best]; if (Math.abs(v - this.center[best]) >= Math.abs(this.peak - this.center[best])) this.peak = v;
        this.hold += dt; this.msg = `Axis ${best} · hold…`;
        if (this.hold > 0.45) {
          const a: AxisCal = existing ?? { i: best, center: this.center[best] ?? 0, pos: 1, neg: -1 };
          if (s.dir === 1) a.pos = this.peak; else a.neg = this.peak;
          if (!existing) { // until we see the other end, assume it is symmetric
            if (s.dir === 1) a.neg = 2 * a.center - this.peak; else a.pos = 2 * a.center - this.peak;
          }
          this.axes[s.fn] = a; this.captured = true; this.msg = `Got it: axis ${best}. ${s.fn === 'throttle' && !this.springs ? 'Throttle back to the middle.' : 'Let go.'}`;
        }
      } else { this.hold = 0; this.msg = ''; }
    } else if (s.btn) {
      if (this.captured) { this.sinceCapture += dt; if (this.sinceCapture > 0.5) this.advance(); return; }
      const usedB = new Set(Object.values(this.btns).filter(b => b!.kind === 'button').map(b => b!.i));
      const bi = p.buttons.findIndex((b, i) => b.pressed && !this.baseBtns[i] && !usedB.has(i));
      if (bi >= 0) { this.btns[s.btn] = { kind: 'button', i: bi }; this.captured = true; this.msg = `Got it: button ${bi}`; return; }
      const used = new Set([...Object.values(this.axes).map(a => a!.i), ...Object.values(this.btns).filter(b => b!.kind === 'axis').map(b => b!.i)]);
      const ai = p.axes.findIndex((v, i) => !used.has(i) && Math.abs(v - (this.baseAxes[i] ?? 0)) > 0.8);
      if (ai >= 0) { const dir = (p.axes[ai] - (this.baseAxes[ai] ?? 0)) > 0 ? 1 : -1; this.btns[s.btn] = { kind: 'axis', i: ai, dir }; this.captured = true; this.msg = `Got it: switch on axis ${ai}`; }
      this.baseBtns = this.baseBtns.map((was, i) => was && !!p.buttons[i]?.pressed);   // a button held from before must be released first
    }
  }
  /** Keyboard step: the key just pressed. */
  key(code: string) {
    const s = this.current; if (!s?.key || this.device !== 'keyboard') return;
    if (code === 'Escape' || code === 'Enter' || code === 'Space' || code === 'KeyE' || code === 'Tab') { this.warn = 'That key is used by the game. Pick another.'; return; }
    if (Object.values(this.keys).includes(code)) { this.warn = `${code} is already used.`; return; }
    this.keys[s.key] = code; this.warn = ''; this.advance();
  }
  private buildDraft() {
    if (this.device === 'keyboard') { this.keyDraft = { ...DEFAULT_KEYS, ...this.keys }; return; }
    const fns: Fn[] = ['throttle', 'yaw', 'pitch', 'roll'];
    if (fns.some(f => !this.axes[f])) { this.warn = 'Some sticks were not recorded. Press Redo.'; this.draft = null; return; }
    this.draft = { id: this.padId, layout: 'custom', axes: this.axes as Record<Fn, AxisCal>, buttons: { ...this.btns }, throttleSprings: this.springs };
  }
  save() {
    if (this.device === 'keyboard' && this.keyDraft) { store.keys = this.keyDraft; saveStore(); this.close(); return true; }
    if (this.draft) { this.draft.throttleSprings = this.springs; store.pads[this.draft.id] = this.draft; saveStore(); this.close(); return true; }
    return false;
  }
}
export function useStandard(p: Gamepad) { store.pads[p.id] = standardProfile(p); saveStore(); }
export function forgetPad(p: Gamepad) { delete store.pads[p.id]; saveStore(); }
export function resetKeys() { store.keys = null; saveStore(); }
export const keyName = (code: string) => code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow(.*)$/, (_, d: string) => ({ Up: '↑', Down: '↓', Left: '←', Right: '→' } as Record<string, string>)[d] ?? d);
