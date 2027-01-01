import { settings } from './settings';
import { vibrate, type TouchControls } from './touch';

// Unified sticks (Mode 2 by default, Mode 1 from settings) from keyboard, PC gamepad, or Quest controllers.
// Sticks are -1..1. throttle: up = +1. pitch: forward = +1. roll: right = +1. yaw: right = +1.

export interface Sticks { throttle: number; yaw: number; pitch: number; roll: number; }
export interface Buttons { arm: boolean; rth: boolean; mode: boolean; view: boolean; recenter: boolean; tiltUp: boolean; tiltDown: boolean; menu: boolean; }
export type InputSource = 'keyboard' | 'gamepad' | 'quest' | 'touch';
/** Pose of a Quest controller in the room frame (gravity aligned), plus its trigger. Filled in by the frame loop. */

const DEAD = 0.06;
export const shape = (v: number, expo = settings.v.expo) => {
  const a = Math.abs(v) < DEAD ? 0 : (Math.abs(v) - DEAD) / (1 - DEAD);
  return Math.sign(v) * (a * (1 - expo) + a * a * a * expo);
};

/** Optional input override (used by the Academy's controller calibration). It gets the raw keys and the gamepad;
 *  return sticks (already shaped) and buttons to use them, or null to fall back to the built-in mapping.
 *  Upsyfly never sets it, so the city sim keeps its own mapping. */
export type InputOverride = (raw: { key: (code: string) => boolean; pad: Gamepad | null; prev: Sticks }) =>
  { source: InputSource; sticks: Sticks; buttons?: Buttons; tilt?: number } | null;

export class Input {
  override: InputOverride | null = null;
  /** Thumb sticks on a phone. A controller takes over as soon as you use it, and gives back when you touch the glass. */
  touch: TouchControls | null = null; private touchTaps = new Set<string>(); private padUsed = -1;
  tap(id: string) { this.touchTaps.add(id); }
  sticks: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  /** The flight desk: a lever or stick in your hand replaces the thumb stick; a grip that holds something does nothing else. */
  desk: { sticks: Partial<Sticks>; press: Set<string>; mute: { left: boolean; right: boolean } } | null = null; raw: Sticks = this.sticks; private at = 0;
  source: InputSource = 'keyboard';
  /** A camera dial, -1 (down) to 1 (up). */ tilt = 0;
  private keys = new Set<string>();
  private taps = new Set<string>(); // keys pressed since last update (so quick taps are never lost)
  private prev: Partial<Buttons> = {};
  private pressed: Partial<Buttons> = {};
  private held: Partial<Buttons> = {};
  xrGamepads: { left?: Gamepad; right?: Gamepad } = {};
  nav = 0;                                // menu navigation this frame: -1 up, +1 down
  private navHeld = false;
  /** The trigger: right trigger of a controller, Space or the mouse button. Only the shooting game reads it. */ fire = false; private click = false;
  manualMode = false;                     // set by the game: the drone is in manual (acro) mode
  private pad: Gamepad | null = null;

  /** Controller vibration: Quest controllers or a PC gamepad. strength 0..1 */
  buzz(strength: number, ms: number) {
    if (this.source === 'touch') vibrate(ms * Math.max(0.3, strength));
    for (const g of [this.xrGamepads.left, this.xrGamepads.right]) {
      const h = (g as unknown as { hapticActuators?: { pulse(v: number, d: number): void }[] } | undefined)?.hapticActuators?.[0];
      try { h?.pulse(strength, ms); } catch { /* not supported */ }
    }
    const v = (this.pad as unknown as { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } } | null)?.vibrationActuator;
    if (v && this.source === 'gamepad') v.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => null);
  }

  constructor() {
    addEventListener('keydown', e => { this.keys.add(e.code); if (!e.repeat) this.taps.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.click = false; });
    addEventListener('mousedown', e => { if (!e.button && (e.target as HTMLElement).tagName === 'CANVAS') this.click = true; }); addEventListener('mouseup', () => { this.click = false; });
  }

  /** true only on the frame the button went down */
  justPressed(b: keyof Buttons) { return !!this.pressed[b]; }
  isHeld(b: keyof Buttons) { return !!this.held[b]; }

  update() {
    const k = (c: string) => this.keys.has(c) || this.taps.has(c);
    let s: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
    let b: Buttons = { arm: false, rth: false, mode: false, view: false, recenter: false, tiltUp: false, tiltDown: false, menu: false };

    const L = this.xrGamepads.left, R = this.xrGamepads.right;
    const pad = [...(navigator.getGamepads?.() ?? [])].find(p => p && p.connected && p.axes.length >= 4) || null;
    let ov: ReturnType<InputOverride> = null; this.tilt = 0;

    if (L || R) {
      this.source = 'quest';
      const la = L?.axes ?? [], ra = R?.axes ?? [];
      s = settings.v.stickMode === 1
        ? { yaw: shape(la[2] ?? 0), pitch: shape(-(la[3] ?? 0)), roll: shape(ra[2] ?? 0), throttle: shape(-(ra[3] ?? 0), 0.15) }
        : { yaw: shape(la[2] ?? 0), throttle: shape(-(la[3] ?? 0), 0.15), roll: shape(ra[2] ?? 0), pitch: shape(-(ra[3] ?? 0)) };
      b.arm = !!R?.buttons[4]?.pressed;          // A
      b.rth = !!R?.buttons[5]?.pressed;          // B
      b.mode = !!L?.buttons[4]?.pressed;         // X
      b.view = !!L?.buttons[5]?.pressed;         // Y
      b.recenter = !!L?.buttons[1]?.pressed && !!R?.buttons[1]?.pressed; // both grips
      b.menu = !!L?.buttons[3]?.pressed || !!R?.buttons[3]?.pressed;   // thumbstick click
      b.tiltUp = !!R?.buttons[1]?.pressed && !L?.buttons[1]?.pressed;
      b.tiltDown = !!L?.buttons[1]?.pressed && !R?.buttons[1]?.pressed;
      if (this.desk) { const m = this.desk.mute; if (m.left || m.right) b.recenter = false; if (m.right) b.tiltUp = false; if (m.left) b.tiltDown = false; }
    } else if (this.touch && !this.padWins(pad)) {
      const T = this.touch, l = T.left, r = T.right, h = (id: string) => T.held.has(id) || this.touchTaps.has(id); this.source = 'touch';
      s = settings.v.stickMode === 1
        ? { yaw: shape(l.x), pitch: shape(l.y), roll: shape(r.x), throttle: shape(r.y, 0.15) }
        : { yaw: shape(l.x), throttle: shape(l.y, 0.15), roll: shape(r.x), pitch: shape(r.y) };
      b = { arm: h('arm'), rth: h('rth'), mode: h('mode'), view: h('view'), recenter: false, tiltUp: h('tiltUp'), tiltDown: h('tiltDown'), menu: h('menu') };
    } else if (this.override && (ov = this.override({ key: k, pad, prev: this.sticks }))) {
      this.source = ov.source; s = ov.sticks; this.tilt = ov.tilt ?? 0; if (pad) this.pad = pad;
      if (ov.buttons) b = ov.buttons;
      else if (ov.source === 'keyboard') b = { arm: k('Enter') || k('Space'), rth: k('KeyH'), mode: k('KeyM'), view: k('KeyV'), recenter: k('KeyC'), tiltUp: k('KeyR'), tiltDown: k('KeyF'), menu: k('Escape') || k('KeyP') };
    } else if (pad) {
      this.source = 'gamepad';
      const a = pad.axes;
      s = settings.v.stickMode === 1
        ? { yaw: shape(a[0]), pitch: shape(-a[1]), roll: shape(a[2]), throttle: shape(-a[3], 0.15) }
        : { yaw: shape(a[0]), throttle: shape(-a[1], 0.15), roll: shape(a[2]), pitch: shape(-a[3]) };
      this.pad = pad;
      const btn = (i: number) => !!pad.buttons[i]?.pressed;
      b = { arm: btn(0), rth: btn(1), mode: btn(2), view: btn(3), recenter: btn(8), tiltUp: btn(12) || btn(5), tiltDown: btn(13) || btn(4), menu: btn(9) };
    } else {
      this.source = 'keyboard';
      const ax = (neg: string, pos: string) => (k(pos) ? 1 : 0) - (k(neg) ? 1 : 0);
      s = { throttle: ax('KeyS', 'KeyW'), yaw: ax('KeyA', 'KeyD'), pitch: ax('ArrowDown', 'ArrowUp'), roll: ax('ArrowLeft', 'ArrowRight') };
      b = { arm: k('Enter') || k('Space'), rth: k('KeyH'), mode: k('KeyM'), view: k('KeyV'), recenter: k('KeyC'), tiltUp: k('KeyR'), tiltDown: k('KeyF'), menu: k('Escape') || k('KeyP') };
      // smooth keyboard so it feels less binary
      const now = performance.now(), q = 1 - Math.exp(-Math.min(0.1, (now - this.at) / 1000) * 12); this.at = now; const sm = (o: number, n: number) => Math.abs(n - o) < 0.004 ? n : o + (n - o) * q;      // the same feel at 60 and at 144 frames
      s = { throttle: sm(this.raw.throttle, s.throttle), yaw: sm(this.raw.yaw, s.yaw), pitch: sm(this.raw.pitch, s.pitch), roll: sm(this.raw.roll, s.roll) };
    }
    this.fire = this.source === 'quest' ? !!R?.buttons[0]?.pressed && !this.desk?.mute.right : this.source === 'gamepad' ? b.arm || pad?.mapping === 'standard' && !!pad.buttons[7]?.pressed : this.source === 'keyboard' && (b.arm || this.click);
    this.raw = s; if (this.desk) { s = { ...s, ...this.desk.sticks }; for (const p of this.desk.press) b[p as keyof Buttons] = true; } this.sticks = s;
    // a fresh key-down always counts as a press, even if no frame saw the previous release
    const t = (c: string) => this.taps.has(c);
    const tapped: Partial<Buttons> = this.source === 'keyboard' ? { arm: t('Enter') || t('Space'), rth: t('KeyH'), mode: t('KeyM'), view: t('KeyV'), recenter: t('KeyC'), menu: t('Escape') || t('KeyP') } : {};
    for (const key of Object.keys(b) as (keyof Buttons)[]) { this.pressed[key] = (b[key] && !this.prev[key]) || !!tapped[key]; this.held[key] = b[key]; }
    if (this.source === 'keyboard') this.nav = (t('ArrowDown') || t('KeyS') ? 1 : 0) - (t('ArrowUp') || t('KeyW') ? 1 : 0);
    else { const v = Math.abs(s.pitch) > Math.abs(s.throttle) ? s.pitch : s.throttle, d = v > 0.6 ? -1 : v < -0.6 ? 1 : 0; this.nav = d && !this.navHeld ? d : 0; this.navHeld = !!d; }
    this.prev = b;
    this.taps.clear(); this.touchTaps.clear();
  }
  /** Some phones report a phantom gamepad (a fingerprint reader, for one), so a pad only counts once it has been used. */
  private padWins(p: Gamepad | null) {
    if (p && (p.buttons.some(b => b.pressed) || p.id.startsWith('DJI') && Math.abs(p.axes[4]) > 0.35 || p.axes.slice(0, 4).filter(a => Math.abs(a) > 0.35 && Math.abs(a) < 1.01).length > 0 && (p.mapping === 'standard' || p.id.startsWith('DJI')))) this.padUsed = performance.now();
    return !!p && this.padUsed > this.touch!.last && this.padUsed >= 0;
  }
}
