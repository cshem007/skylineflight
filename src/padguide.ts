import * as THREE from 'three';
import { activeProfile } from './controllerui';
import { firstPad, looksLikeGamepad, readAxis, readBinding } from './academy/controls';
import { dji, DJI_ID } from './dji';
import { settings } from './settings';
import './padguide.css';

// A picture of the controller in your hands with a name at every stick and button, and what you press lights up.
// One drawing for everything: drones, planes, Gunns and Roses, on a screen and in the headset.

export type PadKind = 'xbox' | 'ps' | 'radio' | 'dji' | 'quest';
/** Left and right stick (u = up and down, x = sideways), triggers, shoulder buttons, grips, face buttons, D-pad; the rest is for the DJI remotes and RC radios. */
export type Slot = 'lu' | 'lx' | 'ru' | 'rx' | 'lt' | 'rt' | 'lb' | 'rb' | 'lg' | 'rg' | 'a' | 'b' | 'x' | 'y' | 'dv' | 'dh' | 'menu' | 'view' | 'l3' | 'r3' | 'shutter' | 'photo' | 'fn' | 'pause' | 'dial' | 'sw1' | 'sw2';
export type Labels = Partial<Record<Slot, string>>;
export interface Live { lx: number; ly: number; rx: number; ry: number; on: Set<Slot> }

export const kindOf = (p: Gamepad): PadKind => p.id === DJI_ID ? 'dji' : !looksLikeGamepad(p) ? 'radio' : /054c|playstation|dualshock|dualsense|^wireless controller/i.test(p.id) ? 'ps' : 'xbox';
/** Mode 1 has power on the right stick. */
const mode1 = (k: PadKind) => { const p = firstPad(); return k === 'dji' && p?.id === DJI_ID ? activeProfile(p).axes.throttle.i === 1 : settings.v.stickMode === 1; };
/** The four stick directions, where this pilot has them. */
export const sticks = (k: PadKind, power: string, turn: string, pitch: string, roll: string): Labels => k !== 'quest' && mode1(k) || k === 'quest' && settings.v.stickMode === 1 ? { lu: pitch, lx: turn, ru: power, rx: roll } : { lu: power, lx: turn, ru: pitch, rx: roll };

/* ---------- where everything sits, in a picture of 1000 x 560 ---------- */
type At = [number, number, 'l' | 'r'];
const PAD: Partial<Record<Slot, At>> = { lt: [402, 122, 'l'], lb: [402, 152, 'l'], lu: [405, 232, 'l'], lx: [405, 232, 'l'], dv: [452, 300, 'l'], dh: [452, 300, 'l'], view: [472, 222, 'l'], l3: [405, 232, 'l'], rt: [598, 122, 'r'], rb: [598, 152, 'r'], y: [600, 204, 'r'], b: [628, 232, 'r'], x: [572, 232, 'r'], a: [600, 260, 'r'], ru: [548, 300, 'r'], rx: [548, 300, 'r'], r3: [548, 300, 'r'], menu: [528, 222, 'r'] };
const SPOT: Record<PadKind, Partial<Record<Slot, At>>> = {
  xbox: PAD, ps: { ...PAD, dv: [405, 228, 'l'], dh: [405, 228, 'l'], lu: [452, 300, 'l'], lx: [452, 300, 'l'], l3: [452, 300, 'l'], view: [448, 192, 'l'], menu: [552, 192, 'r'] },
  radio: { sw1: [380, 130, 'l'], lu: [420, 300, 'l'], lx: [420, 300, 'l'], sw2: [620, 130, 'r'], ru: [580, 300, 'r'], rx: [580, 300, 'r'] },
  dji: { dial: [372, 172, 'l'], fn: [412, 176, 'l'], lu: [420, 300, 'l'], lx: [420, 300, 'l'], shutter: [630, 172, 'r'], photo: [590, 176, 'r'], pause: [545, 232, 'r'], ru: [580, 300, 'r'], rx: [580, 300, 'r'] },
  quest: { lt: [398, 150, 'l'], lu: [398, 236, 'l'], lx: [398, 236, 'l'], l3: [398, 236, 'l'], y: [444, 216, 'l'], x: [438, 256, 'l'], lg: [452, 322, 'l'], rt: [602, 150, 'r'], ru: [602, 236, 'r'], rx: [602, 236, 'r'], r3: [602, 236, 'r'], b: [556, 216, 'r'], a: [562, 256, 'r'], rg: [548, 322, 'r'] }
};
const NAME: Partial<Record<Slot, string>> = { lu: 'L ↕', lx: 'L ↔', ru: 'R ↕', rx: 'R ↔', lt: 'LT', rt: 'RT', lb: 'LB', rb: 'RB', a: 'A', b: 'B', x: 'X', y: 'Y', dv: 'D-pad ↕', dh: 'D-pad ↔', menu: 'Start', view: 'Back', l3: 'L push', r3: 'R push', shutter: 'Shutter', photo: 'Photo/Video', fn: 'Fn', pause: 'Pause', dial: 'Dial', sw1: 'Switch', sw2: 'Switch' };
export const nameOf = (k: PadKind, s: Slot) => (k === 'ps' ? { lt: 'L2', rt: 'R2', lb: 'L1', rb: 'R1', a: '✕', b: '○', x: '□', y: '△', menu: 'Options', view: 'Create' } : k === 'quest' ? { lt: 'Trigger', rt: 'Trigger', lg: 'Grip', rg: 'Grip' } : {} as Labels)[s as 'a'] ?? NAME[s] ?? s;
const ORDER: Slot[] = ['lt', 'rt', 'dial', 'shutter', 'lb', 'rb', 'sw1', 'sw2', 'fn', 'photo', 'view', 'menu', 'y', 'b', 'x', 'a', 'pause', 'lu', 'lx', 'l3', 'ru', 'rx', 'r3', 'dv', 'dh', 'lg', 'rg'];
const INK = '#eef3f6', SOFT = '#9fb2c2', HOT = '#ffb020', LINE = 'rgba(159,178,194,.55)', BODY = '#1b2833', EDGE = '#4a6376', KEY = '#0a141c', F = '"Space Grotesk", system-ui, sans-serif';

/** The picture. With `back` it gets its own dark card behind it. */
export function drawGuide(g: CanvasRenderingContext2D, w: number, h: number, kind: PadKind, labels: Labels, live: Live | null, back = false) {
  g.save(); g.clearRect(0, 0, w, h); if (back) { g.fillStyle = 'rgba(6,12,18,.94)'; g.beginPath(); g.roundRect(0, 0, w, h, w * 0.03); g.fill(); } const k = Math.min(w / 1000, h / 560); g.translate((w - 1000 * k) / 2, (h - 560 * k) / 2); g.scale(k, k); g.lineCap = g.lineJoin = 'round'; g.textBaseline = 'middle';
  const at = SPOT[kind], on = (s: Slot) => !!live?.on.has(s), here = ORDER.filter(s => labels[s] && at[s]);
  const shape = (fill: string, edge: string, lw: number, f: () => void) => { g.beginPath(); f(); g.fillStyle = fill; g.fill(); g.strokeStyle = edge; g.lineWidth = lw; g.stroke(); };
  const stick = (x: number, y: number, dx: number, dy: number, hot: boolean, r = 34) => { shape(KEY, EDGE, 3, () => g.arc(x, y, r, 0, 7)); shape(hot ? HOT : '#33485a', hot ? HOT : '#6b8699', 3, () => g.arc(x + dx * r * 0.55, y - dy * r * 0.55, r * 0.62, 0, 7)); };
  const key = (s: Slot, r: number, txt = '') => { const p = at[s]!; shape(on(s) ? HOT : KEY, labels[s] ? INK : EDGE, labels[s] ? 2.5 : 2, () => g.arc(p[0], p[1], r, 0, 7)); if (txt) { g.fillStyle = on(s) ? '#1a1000' : INK; g.font = `700 ${r * 1.15}px ${F}`; g.textAlign = 'center'; g.fillText(txt, p[0], p[1] + 1); } };
  const bar = (s: Slot, bw: number, bh: number) => { const p = at[s]!; shape(on(s) ? HOT : '#263846', labels[s] ? INK : EDGE, labels[s] ? 2.5 : 2, () => g.roundRect(p[0] - bw / 2, p[1] - bh / 2, bw, bh, bh * 0.42)); };
  const L = live ?? { lx: 0, ly: 0, rx: 0, ry: 0 }, hl = on('lu') || on('lx') || on('l3'), hr = on('ru') || on('rx') || on('r3');
  if (kind === 'xbox' || kind === 'ps') {
    for (const s of ['lt', 'rt'] as Slot[]) bar(s, 62, 30); shape(BODY, EDGE, 3, () => { g.moveTo(400, 166); g.bezierCurveTo(450, 158, 550, 158, 600, 166); g.bezierCurveTo(668, 172, 690, 300, 704, 388); g.bezierCurveTo(714, 462, 654, 470, 626, 414); g.bezierCurveTo(606, 372, 590, 360, 560, 360); g.lineTo(440, 360); g.bezierCurveTo(410, 360, 394, 372, 374, 414); g.bezierCurveTo(346, 470, 286, 462, 296, 388); g.bezierCurveTo(310, 300, 332, 172, 400, 166); }); for (const s of ['lb', 'rb'] as Slot[]) bar(s, 74, 18);
    const d = at.dv!; for (const [dx, dy, s] of [[0, -1, 'dv'], [0, 1, 'dv'], [-1, 0, 'dh'], [1, 0, 'dh']] as [number, number, Slot][]) shape(on(s) ? HOT : KEY, labels[s] ? INK : EDGE, 2, () => g.roundRect(d[0] + dx * 19 - 10, d[1] + dy * 19 - 10, 20, 20, 4));
    stick(at.lu![0], at.lu![1], L.lx, L.ly, hl); stick(at.ru![0], at.ru![1], L.rx, L.ry, hr); for (const s of ['y', 'b', 'x', 'a'] as Slot[]) key(s, 15, nameOf(kind, s)); key('view', 8); key('menu', 8);
  } else if (kind === 'quest') {
    for (const [s, m] of [['l', -1], ['r', 1]] as const) { const c = 500 + m * 80, X = (x: number) => 500 + m * (x - 500); bar(s === 'l' ? 'lt' : 'rt', 64, 36); shape(BODY, EDGE, 3, () => { g.moveTo(X(535), 210); g.bezierCurveTo(X(540), 160, X(650), 160, X(652), 232); g.bezierCurveTo(X(652), 300, X(640), 380, X(624), 440); g.bezierCurveTo(X(614), 470, X(572), 466, X(570), 436); g.bezierCurveTo(X(566), 380, X(530), 280, X(535), 210); }); void c; const q = at[s === 'l' ? 'lg' : 'rg']!, gs = s === 'l' ? 'lg' : 'rg'; shape(on(gs) ? HOT : '#263846', labels[gs] ? INK : EDGE, 2.5, () => g.roundRect(q[0] - 9, q[1] - 28, 18, 56, 8)); }
    stick(at.lu![0], at.lu![1], L.lx, L.ly, hl, 27); stick(at.ru![0], at.ru![1], L.rx, L.ry, hr, 27); for (const s of ['y', 'x', 'b', 'a'] as Slot[]) key(s, 14, s.toUpperCase());
  } else {
    const dj = kind === 'dji'; if (dj) { shape('#263846', EDGE, 3, () => g.roundRect(440, 84, 120, 96, 12)); for (const s of ['dial', 'shutter'] as Slot[]) bar(s, 34, 26); for (const s of ['fn', 'photo'] as Slot[]) bar(s, 26, 20); } else { for (const x of [420, 580]) shape('#263846', EDGE, 3, () => g.roundRect(x - 5, 60, 10, 110, 5)); for (const s of ['sw1', 'sw2'] as Slot[]) { const p = at[s]!; shape(on(s) ? HOT : '#263846', labels[s] ? INK : EDGE, 2.5, () => g.roundRect(p[0] - 7, p[1] - 8, 14, 50, 7)); } }
    shape(BODY, EDGE, 3, () => dj ? g.roundRect(346, 186, 308, 206, 34) : g.roundRect(346, 168, 308, 270, 40)); stick(420, 300, L.lx, L.ly, hl, 44); stick(580, 300, L.rx, L.ry, hr, 44); if (dj) { shape(KEY, EDGE, 2, () => g.roundRect(474, 224, 52, 16, 8)); key('pause', 11); } else shape(KEY, EDGE, 2, () => g.roundRect(455, 372, 90, 44, 6));
  }
  // names left and right, in the order of their height, so that the lines do not cross
  for (const side of ['l', 'r'] as const) {
    const m = side === 'l' ? -1 : 1, rows = here.filter(s => at[s]![2] === side).sort((p, q) => at[p]![1] - at[q]![1] || ORDER.indexOf(p) - ORDER.indexOf(q)), n = rows.length, step = Math.min(66, 520 / Math.max(1, n)), z = Math.min(27, step * 0.56); let twin = 0;
    rows.forEach((s, i) => {
      const p = at[s]!, y = 280 + (i - (n - 1) / 2) * step, hot = on(s), tag = nameOf(kind, s); g.font = `700 ${z * 0.82}px ${F}`; const cw = Math.max(z * 1.7, g.measureText(tag).width + z * 0.8), ch = z * 1.42, edge = 500 + m * 214, cx = edge + m * cw / 2; twin = i && at[rows[i - 1]]![1] === p[1] ? twin + 1 : 0;
      g.strokeStyle = hot ? HOT : LINE; g.lineWidth = hot ? 4 : 2; const px = p[0] + m * 6, py = p[1] + twin * 10; g.beginPath(); g.moveTo(edge, y); g.lineTo(edge - m * 16, y); g.lineTo(px + m * 8, py); g.stroke(); g.fillStyle = hot ? HOT : INK; g.beginPath(); g.arc(px + m * 8, py, 4, 0, 7); g.fill();
      shape(hot ? HOT : '#14506a', hot ? HOT : '#2f86a8', 2, () => g.roundRect(cx - cw / 2, y - ch / 2, cw, ch, ch * 0.3)); g.fillStyle = hot ? '#1a1000' : '#fff'; g.textAlign = 'center'; g.fillText(tag, cx, y + 1);
      const room = 270 - cw; g.fillStyle = hot ? HOT : INK; g.textAlign = m < 0 ? 'right' : 'left'; let t = z; g.font = `600 ${t}px ${F}`; while (g.measureText(labels[s]!).width > room && t > 10) g.font = `600 ${--t}px ${F}`; g.fillText(labels[s]!, edge + m * (cw + 12), y + 1);
    });
  } void SOFT; g.restore();
}

/* ---------- what is pressed right now ---------- */
const far = (v: number) => Math.abs(v) > 0.3;
export function livePad(p: Gamepad): Live {
  const on = new Set<Slot>(), b = (i: number) => !!p.buttons[i]?.pressed, L: Live = { lx: 0, ly: 0, rx: 0, ry: 0, on }, kind = kindOf(p), put = (s: Slot, ...i: number[]) => { if (i.some(b)) on.add(s); };
  if (kind === 'dji') { [L.rx, L.ry, L.ly, L.lx] = [0, 1, 2, 3].map(i => p.axes[i] ?? 0); (['shutter', 'photo', 'fn', 'pause'] as Slot[]).forEach((s, i) => put(s, i)); if (Math.abs(p.axes[4] ?? 0) > 0.1) on.add('dial'); }
  else if (kind === 'radio') { const f = activeProfile(p), v = (k: 'throttle' | 'yaw' | 'pitch' | 'roll') => readAxis(p, f.axes[k]), m = settings.v.stickMode === 1; L.ly = v(m ? 'pitch' : 'throttle'); L.ry = v(m ? 'throttle' : 'pitch'); L.lx = v('yaw'); L.rx = v('roll'); if (readBinding(p, f.buttons.arm)) on.add('sw1'); if (readBinding(p, f.buttons.back)) on.add('sw2'); }
  else { [L.lx, L.ly, L.rx, L.ry] = [p.axes[0] ?? 0, -(p.axes[1] ?? 0), p.axes[2] ?? 0, -(p.axes[3] ?? 0)]; (['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'l3', 'r3'] as Slot[]).forEach((s, i) => put(s, i)); put('dv', 12, 13); put('dh', 14, 15); }
  sticksOn(L); return L;
}
function sticksOn(L: Live) { if (far(L.ly)) L.on.add('lu'); if (far(L.lx)) L.on.add('lx'); if (far(L.ry)) L.on.add('ru'); if (far(L.rx)) L.on.add('rx'); }
export function liveQuest(s: XRSession): Live {
  const L: Live = { lx: 0, ly: 0, rx: 0, ry: 0, on: new Set() }; for (const q of s.inputSources) { const p = q.gamepad, l = q.handedness === 'left'; if (!p || q.handedness === 'none') continue; const x = p.axes[2] ?? 0, y = -(p.axes[3] ?? 0); if (l) { L.lx = x; L.ly = y; } else { L.rx = x; L.ry = y; } ([[0, l ? 'lt' : 'rt'], [1, l ? 'lg' : 'rg'], [3, l ? 'l3' : 'r3'], [4, l ? 'x' : 'a'], [5, l ? 'y' : 'b']] as [number, Slot][]).forEach(([i, n]) => { if (p.buttons[i]?.pressed) L.on.add(n); }); } sticksOn(L); return L;
}

export type LabelsFor = (k: PadKind) => Labels;
/** Draws the connected controller into a canvas on the page. False when there is none. */
export function paintGuide(cv: HTMLCanvasElement, labels: LabelsFor): boolean {
  const p = firstPad(); if (!p) return false; const w = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio)), h = Math.round(w * 0.56); if (!w) return true; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const k = kindOf(p), l = { ...labels(k) }; if (k === 'dji' && !dji.keys) for (const s of ['shutter', 'photo', 'fn', 'pause'] as Slot[]) delete l[s]; drawGuide(cv.getContext('2d')!, w, h, k, l, livePad(p)); return true;
}

/** The card over the picture while you fly: for a while at the start, when a controller is plugged in, and whenever you ask. */
export class PadGuide {
  el = document.createElement('div'); private cv = document.createElement('canvas'); private t = 0; private f = 0; /** Stays until you switch it off. */ pinned = false;
  constructor(private labels: LabelsFor, private onPlug: () => void = () => {}) { this.el.id = 'padguide'; this.el.hidden = true; this.cv.setAttribute('role', 'img'); this.cv.setAttribute('aria-label', 'Your controller, with what every button does'); this.el.append(this.cv); document.body.append(this.el); addEventListener('gamepadconnected', this.plug); }
  private plug = () => { this.show(12); this.onPlug(); };
  /** Is there a controller to show? */ get here() { return !!firstPad(); }
  show(sec = 9) { this.t = Math.max(this.t, sec); }
  toggle() { if (this.pinned || this.t > 0) { this.pinned = false; this.t = 0; } else this.pinned = true; }
  hide() { this.t = 0; this.pinned = false; }
  /** Every frame. may: a flight is on the screen. always: a pause screen with room for it. */
  update(dt: number, may: boolean, always = false) { if (may && !always && this.t > 0) this.t -= dt; const on = (always || may && (this.pinned || this.t > 0)) && this.here; if (this.el.hidden === on) this.el.hidden = !on; this.el.classList.toggle('big', always); if (on && (this.f += dt) > 0.04) { this.f = 0; paintGuide(this.cv, this.labels); } }
  drop() { this.el.remove(); removeEventListener('gamepadconnected', this.plug); }
}

/** The same picture on a board in the headset. */
export class GuideBoard {
  mesh: THREE.Mesh; private cv = document.createElement('canvas'); private tex: THREE.CanvasTexture; private t = 0; private was = '';
  constructor(private labels: LabelsFor, width = 1.15) { this.cv.width = 1400; this.cv.height = 784; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 0.56), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); this.mesh.renderOrder = 998; this.mesh.visible = false; this.mesh.frustumCulled = false; }
  get on() { return this.t > 0; }
  private spot = new THREE.Vector3(NaN); private yaw = 0;
  /** Puts the board in front of wherever you look when it appears, and leaves it there. rig: your room; head: your head inside it. */
  stand(scene: THREE.Object3D, rig: THREE.Object3D, hp: THREE.Vector3, hq: THREE.Quaternion) { const m = this.mesh; if (!this.on) { if (m.parent) m.removeFromParent(); return; } if (Number.isNaN(this.spot.x)) { this.yaw = new THREE.Euler().setFromQuaternion(hq, 'YXZ').y; this.spot.set(0, -0.12, -1.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).add(hp); } if (m.parent !== scene) scene.add(m); m.position.copy(this.spot).applyMatrix4(rig.matrixWorld); m.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).premultiply(rig.getWorldQuaternion(new THREE.Quaternion())); }
  show(sec = 12) { this.t = sec; this.was = ''; this.spot.x = NaN; } hide() { this.t = 0; this.mesh.visible = false; }
  update(dt: number, s: XRSession | null, may = true) { if (this.t > 0 && may) this.t -= dt; const on = !!s && may && this.t > 0; this.mesh.visible = on; if (!on) return; const L = liveQuest(s!), key = [...L.on].join() + [L.lx, L.ly, L.rx, L.ry].map(v => v.toFixed(1)).join(); if (key === this.was) return; this.was = key; drawGuide(this.cv.getContext('2d')!, 1400, 784, 'quest', this.labels('quest'), L, true); this.tex.needsUpdate = true; }
}

/* ---------- what everything does ---------- */
type Craft = 'sky' | 'jet' | 'viper' | 'heli';
export function planeLabels(k: PadKind, c: Craft): Labels {
  const h = c === 'heli', S = h ? sticks(k, 'Up, down', 'Turn', 'Forward, back', 'Sideways') : sticks(k, 'Power', 'Pedals', 'Nose up, down', 'Bank'), wheels = c === 'jet' || c === 'viper', E = { sky: '', jet: 'Emergency handle', viper: 'Level out', heli: 'Engine switch' }[c];
  if (k === 'quest') return { ...(h ? { lu: 'Up, down', lx: 'Turn', ru: 'Forward, back', rx: 'Sideways' } : { lu: 'Power', lx: 'Pedals', ru: 'Nose up, down', rx: 'Bank' }), ...(h ? {} : { lt: 'Brakes' }), x: h ? E : wheels ? 'Wheels' : 'Parking brake', y: 'Menu', ...(c === 'viper' ? { a: E, b: 'Drop a bomb' } : h ? {} : { a: 'Flaps down', b: 'Flaps up' }), r3: 'Look straight', rg: 'Hold a lever' };
  if (k === 'dji') return { ...S, ...(h ? { photo: 'Outside view' } : { shutter: 'Brakes', photo: c === 'viper' ? 'Outside view. On the range: drop' : 'Flaps' }), fn: E || 'Outside view', ...(c === 'sky' ? { dial: 'Trim' } : {}), pause: h ? 'Pause' : wheels ? 'Tap: pause. Hold: wheels' : 'Tap: pause. Hold: brake' };
  if (k === 'radio') return { ...S, ...(h ? {} : { sw1: 'Parking brake' }), sw2: 'Outside view' };
  return { ...S, ...(h ? { rt: 'Up', lt: 'Down' } : { rt: 'More power', lt: 'Less power', a: wheels ? 'Brakes, speed brake' : 'Brakes', b: wheels ? 'Wheels' : 'Parking brake' }), ...(c === 'sky' || c === 'jet' ? { rb: 'Flaps down', lb: 'Flaps up' } : {}), ...(c === 'viper' ? { rb: 'Drop a bomb' } : {}), ...(c === 'sky' ? { dv: 'Trim' } : {}), ...(E ? { x: E } : {}), y: 'Outside view', menu: 'Pause' };
}
export function droneLabels(k: PadKind, o: { easy: boolean; manual: boolean }): Labels {
  const S = o.easy && k !== 'dji' ? sticks(k, 'Up, down', 'Sideways', 'Forward, back', 'Turn') : o.manual ? sticks(k, 'Power', 'Turn', 'Tip forward, back', 'Roll') : sticks(k, 'Up, down', 'Turn', 'Forward, back', 'Sideways');
  if (k === 'quest') return { ...S, a: 'Take off, land', b: 'Fly home', ...(o.easy ? {} : { x: 'Flight mode', y: 'Outside view', lg: 'Camera down', rg: 'Camera up' }), l3: 'Menu' };
  if (k === 'dji') return { ...S, lu: 'Up = take off', dial: 'Camera up, down', shutter: 'Photo', photo: 'Change view', fn: 'Camera level, down', pause: 'Tap: pause. Hold: home' };
  if (k === 'radio') return { ...S, sw1: 'Take off, land', sw2: 'Fly home' };
  return { ...S, a: 'Take off, land', b: 'Fly home', ...(o.easy ? {} : { x: 'Flight mode', y: 'Change view', rb: 'Camera up', lb: 'Camera down' }), menu: 'Pause' };
}
export const gunLabels = (k: PadKind): Labels => k === 'quest' ? { lu: 'Fly', lx: 'Fly sideways', lt: 'Rocket', x: 'Dash', lg: 'Dash', rt: 'Shoot', ru: 'Up, down', rx: 'Turn', a: 'Dash', b: 'Hold: leave', l3: 'This picture' } : k === 'xbox' || k === 'ps' ? { lu: 'Fly forward, back', lx: 'Sideways', ru: 'Aim up, down', rx: 'Aim left, right', rt: 'Shoot', lt: 'Rocket', rb: 'Up', lb: 'Down', x: 'Dash', y: 'Dash', a: 'Up', b: 'Down', menu: 'Pause' } : {};
