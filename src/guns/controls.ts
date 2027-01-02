import * as THREE from 'three';
import { device } from '../device';
import type { Arena } from './arena';
import type { Fighter, Game } from './game';

// Mouse and keys, a game controller, or two thumbs on a screen. All of them move the same crosshair; the less exact the thing in
// your hands is, the more it helps (cone = how near is near enough, in degrees).

const V = THREE.Vector3, d = new V(), e = new V(), { clamp, degToRad } = THREE.MathUtils;
export type Hands = 'mouse' | 'pad' | 'touch' | 'vr';
export const CONE: Record<Hands, number> = { mouse: 0.7, pad: 2.6, touch: 4, vr: 1.6 };

/** What a line of sight meets: a drone near enough to it, or a wall, or nothing. */
export function aimAt(o: THREE.Vector3, dir: THREE.Vector3, skip: number, me: Fighter, g: Game, A: Arena, cone: number, out: THREE.Vector3): Fighter | null {
  let best: Fighter | null = null, k = 1e9; for (const f of g.fighters) { if (f === me || !f.alive) continue; d.copy(f.pos).sub(o); const l = d.length(); if (l < skip || l > 130) continue; const a = d.divideScalar(l).angleTo(dir), lim = degToRad(cone) + Math.atan(1.15 / l); if (a < lim && a / lim + l * 0.004 < k && A.sees(me.pos, f.pos)) { k = a / lim + l * 0.004; best = f; } }
  if (best) { out.copy(best.pos); return best; } e.copy(o).addScaledVector(dir, skip); const r = A.ray(e, dir, 130); out.copy(e).addScaledVector(dir, r ? r.t : 130); return null;
}

export class Controls {
  yaw = 0; pitch = 0; hands: Hands = device === 'phone' ? 'touch' : 'mouse'; sens = 1; locked = false; onPause = () => { }; onLost = () => { }; private keys = new Set<string>(); private mouse = [false, false, false]; private tap = new Set<string>(); private pads: boolean[] = []; private stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 }; private look = { id: -1, x: 0, y: 0 }; private ui: HTMLElement | null = null; private knob!: HTMLElement; private base!: HTMLElement; private old = new V(); private held: Fighter | null = null; on = false;
  constructor(private cv: HTMLElement, private root: HTMLElement, signal: AbortSignal) {
    const on = { signal };
    try { this.sens = clamp(+(localStorage.getItem('guns.sens') ?? 1) || 1, 0.3, 3); } catch { /* private window */ }
    addEventListener('keydown', e => { if (!this.on) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.tap.add(e.code); } this.hands = 'mouse'; if (e.code === 'KeyP' || e.code === 'Escape') this.onPause(); }, on);
    addEventListener('keyup', e => this.keys.delete(e.code), on); addEventListener('blur', () => { this.keys.clear(); this.mouse.fill(false); }, on);
    addEventListener('mousemove', e => { if (!this.on || this.hands === 'touch' || !(this.locked || e.buttons)) return; this.hands = 'mouse'; this.turn(e.movementX * 0.0021 * this.sens, e.movementY * 0.0021 * this.sens); }, on);
    cv.addEventListener('mousedown', e => { if (!this.on || this.hands === 'touch') return; e.preventDefault(); this.mouse[e.button] = true; if (e.button === 2) this.tap.add('Mouse2'); if (!this.locked) this.grab(); }, on); addEventListener('mouseup', e => { this.mouse[e.button] = false; }, on); cv.addEventListener('contextmenu', e => e.preventDefault(), on);
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === cv; if (was && !this.locked && this.on) this.onLost(); }, on);
    if (device === 'phone') this.touch();
  }
  grab() { if (this.hands !== 'touch' && device === 'computer') try { const p = this.cv.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { }); } catch { /* not allowed: dragging works too */ } }
  drop() { if (this.locked) document.exitPointerLock(); }
  save(v: number) { this.sens = v; try { localStorage.setItem('guns.sens', String(v)); } catch { /* private window */ } }
  show(on: boolean) { this.on = on; if (this.ui) this.ui.hidden = !on; if (!on) { this.keys.clear(); this.mouse.fill(false); this.stick.id = this.look.id = -1; this.stick.x = this.stick.y = 0; } this.tap.clear(); }
  private turn(x: number, y: number) { this.yaw -= x; this.pitch = clamp(this.pitch - y, -1.35, 1.35); }
  face(yaw: number) { this.yaw = yaw; this.pitch = 0; }
  private touch() {
    const u = this.ui = document.createElement('div'); u.id = 'gtouch'; u.hidden = true; u.innerHTML = '<div class="zone l"><div class="base"><i></i></div></div><div class="zone r"></div><button type="button" class="t dash" aria-label="Dash"><span>Dash</span></button><button type="button" class="t rocket" aria-label="Rocket"><span>Rocket</span><b></b></button><button type="button" class="t pause" aria-label="Pause"><i></i><i></i></button>'; this.root.append(u);
    this.base = u.querySelector('.base')!; this.knob = this.base.querySelector('i')!; const L = u.querySelector<HTMLElement>('.l')!, R = u.querySelector<HTMLElement>('.r')!, S = this.stick, K = this.look, reach = 52;
    L.onpointerdown = e => { if (S.id >= 0) return; S.id = e.pointerId; S.x0 = e.clientX; S.y0 = e.clientY; L.setPointerCapture(e.pointerId); this.base.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;opacity:1`; };
    L.onpointermove = e => { if (e.pointerId !== S.id) return; let x = (e.clientX - S.x0) / reach, y = (e.clientY - S.y0) / reach; const l = Math.hypot(x, y); if (l > 1) { S.x0 += (x - x / l) * reach * 0.6; S.y0 += (y - y / l) * reach * 0.6; x /= l; y /= l; } S.x = x; S.y = y; this.knob.style.transform = `translate(${x * reach}px,${y * reach}px)`; };
    L.onpointerup = L.onpointercancel = e => { if (e.pointerId !== S.id) return; S.id = -1; S.x = S.y = 0; this.base.style.cssText = ''; this.knob.style.transform = ''; };
    R.onpointerdown = e => { if (K.id >= 0) return; K.id = e.pointerId; K.x = e.clientX; K.y = e.clientY; R.setPointerCapture(e.pointerId); }; R.onpointermove = e => { if (e.pointerId !== K.id) return; const k = 0.0058 * this.sens * (this.held ? 0.6 : 1); this.turn((e.clientX - K.x) * k, (e.clientY - K.y) * k * 0.85); K.x = e.clientX; K.y = e.clientY; }; R.onpointerup = R.onpointercancel = e => { if (e.pointerId === K.id) K.id = -1; };
    for (const [c, k] of [['dash', 'ShiftLeft'], ['rocket', 'KeyE']]) u.querySelector<HTMLElement>('.' + c)!.onpointerdown = e => { e.preventDefault(); this.tap.add(k); }; u.querySelector<HTMLElement>('.pause')!.onclick = () => this.onPause();
  }
  /** What the round buttons show. */
  state(f: Fighter) { if (!this.ui) return; const D = this.ui.querySelector<HTMLElement>('.dash')!, R = this.ui.querySelector<HTMLElement>('.rocket')!; D.classList.toggle('off', f.dashWait > 0); R.classList.toggle('off', !f.rockets); const b = R.querySelector('b')!; if (b.textContent !== String(f.rockets)) b.textContent = String(f.rockets); }
  /** Turns your hands into wishes. o and dir: the line through the middle of the picture. */
  read(dt: number, me: Fighter, g: Game, A: Arena, cam: THREE.PerspectiveCamera, skip: number): Fighter | null {
    const w = me.wish, k = (c: string) => this.keys.has(c), t = (c: string) => this.tap.has(c); let x = 0, y = 0, z = 0, fire = this.mouse[0] || k('KeyF'), rocket = t('KeyE') || t('KeyR') || t('Mouse2'), dash = t('ShiftLeft') || t('ShiftRight');
    if (k('KeyW')) z++; if (k('KeyS')) z--; if (k('KeyD')) x++; if (k('KeyA')) x--; if (k('Space')) y++; if (k('KeyC') || k('KeyQ')) y--; const ax = +k('ArrowRight') - +k('ArrowLeft'), ay = +k('ArrowDown') - +k('ArrowUp'); if (ax || ay) this.turn(ax * 2.2 * dt * this.sens, ay * 1.5 * dt * this.sens);
    const p = [...navigator.getGamepads?.() ?? []].find(q => q?.connected && q.mapping === 'standard'); if (p) {
      const dz = (v: number) => Math.abs(v) < 0.14 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.14) / 0.86), B = (i: number) => !!p.buttons[i]?.pressed, E = (i: number) => B(i) && !this.pads[i], X = dz(p.axes[2]), Y = dz(p.axes[3]), lx = dz(p.axes[0]), lz = -dz(p.axes[1]); if (X || Y || lx || lz || p.buttons.some(b => b.pressed)) this.hands = 'pad';
      if (this.hands === 'pad') { const s = (this.held ? 0.5 : 1) * this.sens; this.turn(Math.sign(X) * Math.abs(X) ** 1.7 * 3.9 * dt * s, Math.sign(Y) * Math.abs(Y) ** 1.7 * 2.5 * dt * s); x += lx; z += lz; y += +(B(5) || B(0)) - +(B(4) || B(1)); fire ||= (p.buttons[7]?.value ?? 0) > 0.3; rocket ||= (p.buttons[6]?.value ?? 0) > 0.4; dash ||= E(2) || E(10) || E(3); if (E(9)) this.onPause(); } this.pads = p.buttons.map(b => b.pressed);
    }
    if (this.hands === 'touch') { x += this.stick.x; z -= this.stick.y; }
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch); w.move.set(-sy * cp * z + cy * x, Math.sin(this.pitch) * z + y, -cy * cp * z - sy * x);
    cam.getWorldDirection(e); const dir = e.clone(), on = aimAt(cam.position, dir, skip, me, g, A, CONE[this.hands], w.at);
    if (on && this.hands !== 'mouse') { if (on === this.held) { const from = this.old, now = d.copy(on.pos).sub(me.pos), a0 = Math.atan2(-from.x, -from.z), a1 = Math.atan2(-now.x, -now.z); let q = a1 - a0; if (q > 3) q -= 6.2832; if (q < -3) q += 6.2832; if (Math.abs(q) < 0.1) this.yaw += q * 0.45; } this.old.copy(on.pos).sub(me.pos); } this.held = on;
    if (this.hands === 'touch') fire = !!on; w.fire = fire; w.rocket = rocket; w.dash = dash; this.tap.clear(); return on;
  }
}
