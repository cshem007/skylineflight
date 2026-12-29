import * as THREE from 'three';
import { ARM, CORNER, M, NAMES, SPIN, frame, part, type PartType } from './parts';
import { Panel, C, MONO } from '../ui/panel';

// Build a drone: parts on a mat, a frame in the middle, a screen behind it. Pick a part up, click where it goes, and try it.
// Wrong ways round are allowed: the test flight shows what they do.

interface Part { t: PartType; v: number; g: THREE.Group; hit: THREE.Mesh; home: THREE.Vector3; homeTurn: number; turn: number; at: number | null; }
interface Spot { t: PartType; pos: THREE.Vector3; ring: THREE.Mesh; hit: THREE.Mesh; }
const TEXT: Record<PartType, { name: string; does: string; goes: string }> = {
  motor: { name: 'Motor', does: 'Turns a propeller up to 30,000 times a minute. All four are the same.', goes: 'On the end of an arm. The white arrow on the arm shows which way it will turn.' },
  esc: { name: 'Speed controller (ESC)', does: 'Takes power from the battery and drives the four motors, each at its own speed.', goes: 'In the middle of the frame, at the bottom. Battery wires to the back.' },
  fc: { name: 'Flight controller', does: 'The brain. It feels every tilt and tells the ESC which motor has to push harder.', goes: 'On top of the ESC. Its white arrow must point to the front.' },
  rx: { name: 'Receiver', does: 'Hears the radio in your hands and passes your sticks on to the flight controller.', goes: 'At the back of the frame, with both antennas free.' },
  cam: { name: 'Camera', does: 'Sends the picture to your goggles.', goes: 'At the front of the frame, looking forward.' },
  top: { name: 'Top plate', does: 'Closes the frame. In a crash it takes the hit, not the electronics.', goes: 'On top, when everything inside is in place.' },
  prop: { name: 'Propeller', does: 'There are two kinds. Turned the wrong way, a propeller pushes the drone down.', goes: 'On a motor whose arrow turns the same way as the arrow on the propeller.' },
  battery: { name: 'Battery', does: '', goes: 'On the top plate, and always last: from then on the drone has power.' }
};
const ORDER: [PartType, string, number][] = [['motor', 'Motors', 4], ['esc', 'Speed controller', 1], ['fc', 'Flight controller', 1], ['rx', 'Receiver', 1], ['cam', 'Camera', 1], ['top', 'Top plate', 1], ['prop', 'Propellers', 4], ['battery', 'Battery', 1]];
const Y0 = 0.026;                       // the frame's middle above the mat
const BOARD = { W: 1800, H: 640, w: 1.3 };
export interface BenchGo { close: () => void; other: { label: string; run: () => void } | null; click: () => void; good: () => void; bad: () => void; motor: (k: number) => void; won: (seconds: number, tries: number) => void; }
type Show = { kind: 'fly' | 'flip' | 'tip' | 'smoke' | 'press'; t: number; axis: THREE.Vector3; done: () => void };
const DARK = C.bg;

export class Bench {
  group = new THREE.Group(); panel = new Panel(BOARD.W, BOARD.H); screen: THREE.Mesh; go!: BenchGo; active = false; seconds = 0; tries = 0; won = false;
  parts: Part[] = []; spots: Spot[] = []; held: Part | null = null; private drone = new THREE.Group(); private over: Part | Spot | null = null; private msg: { text: string; bad: boolean } | null = null; private last: Part | null = null; private show: Show | null = null; private smoke: THREE.Sprite[] = []; private rpm = 0; private spin = 0; private sure = 0;
  /** at: the middle of the table top; yaw: the way you face when you stand at it. */
  constructor(at: THREE.Vector3, yaw: number, private best: () => string | null) {
    this.group.position.copy(at); this.group.rotation.y = yaw; this.group.userData.bench = true;
    const mat = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.006, 0.44), new THREE.MeshStandardMaterial({ color: 0x23424f, roughness: 0.95 })); mat.position.y = 0.003; this.group.add(mat);
    const lines = new THREE.GridHelper(0.4, 8, 0x3f6878, 0x31596a); lines.position.y = 0.0068; this.group.add(lines);
    this.screen = this.panel.mesh(BOARD.w); this.screen.position.set(0, 0.37, -0.27); this.screen.rotation.x = -0.12; this.screen.visible = false; this.screen.userData.big = true; this.group.add(this.screen);
    this.drone.add(frame()); this.drone.position.y = Y0; this.group.add(this.drone);
    const spot = (t: PartType, x: number, y: number, z: number, r = 0.024) => { const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.005, 36), new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.004, z); ring.renderOrder = 6; const hit = new THREE.Mesh(new THREE.SphereGeometry(r + 0.012, 10, 8)); hit.position.set(x, y, z); hit.visible = ring.visible = false; this.drone.add(ring, hit); this.spots.push({ t, pos: new THREE.Vector3(x, y, z), ring, hit }); };
    for (const [x, z] of CORNER) spot('motor', x, 0.004, z); spot('esc', 0, 0.003, 0, 0.04); spot('fc', 0, 0.0125, 0, 0.034); spot('rx', 0, 0.003, 0.058, 0.016); spot('cam', 0, 0.003, -0.066, 0.018); spot('top', 0, 0.003, 0, 0.055); for (const [x, z] of CORNER) spot('prop', x, 0.036, z, 0.03); spot('battery', 0, 0.044, 0.004, 0.05);
    const add = (t: PartType, v: number, x: number, z: number, turn = 0) => { const g = part(t, v), size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()), hit = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.075, Math.max(0.04, size.x)), Math.max(0.03, size.y), Math.min(0.12, Math.max(0.04, size.z)))); hit.position.y = size.y / 2; hit.visible = false; g.add(hit); this.group.add(g); this.parts.push({ t, v, g, hit, home: new THREE.Vector3(x, 0.008, z), homeTurn: turn, turn: 0, at: null }); };
    for (let i = 0; i < 4; i++) add('motor', 0, 0, 0); add('esc', 0, 0, 0, 1); add('fc', 0, 0, 0); add('rx', 0, 0, 0); add('cam', 0, 0, 0, -1); add('top', 0, 0, 0); for (const v of [1, 1, -1, -1]) add('prop', v, 0, 0); add('battery', 4, 0, 0); add('battery', 6, 0, 0);
    this.reset(); for (const p of this.parts) { p.g.position.copy(p.home); p.g.rotation.y = p.homeTurn; }
  }
  /** Everything back on the mat, each kind in its own corner, the propellers mixed. */
  reset() {
    this.held = null; this.last = null; this.msg = null; this.seconds = 0; this.tries = 0; this.won = false; this.show = null; this.settle(); const by = (t: PartType) => this.parts.filter(p => p.t === t), put = (p: Part, x: number, z: number, turn = 0) => { p.home.set(x, 0.008, z); p.homeTurn = turn; };
    by('motor').forEach((p, i) => put(p, -0.47 + (i % 2) * 0.062, -0.13 + Math.floor(i / 2) * 0.062)); put(by('esc')[0], -0.31, -0.115); put(by('fc')[0], -0.31, 0.0); put(by('rx')[0], -0.45, 0.06); put(by('cam')[0], -0.45, 0.15, 0.3); put(by('top')[0], -0.31, 0.12, Math.PI / 2);
    const mix = by('prop').sort(() => Math.random() - 0.5); mix.forEach((p, i) => put(p, 0.265 + (i % 2) * 0.135, -0.145 + Math.floor(i / 2) * 0.13, Math.random() * 2)); const packs = by('battery').sort(() => Math.random() - 0.5); packs.forEach((p, i) => put(p, 0.3 + i * 0.1, 0.145, Math.PI / 2 * 0)); 
    for (const p of this.parts) { p.at = null; p.turn = p.t === 'fc' ? 1 + Math.floor(Math.random() * 3) : 0; this.group.attach(p.g); }
  }
  private on(t: PartType, i?: number) { return this.parts.find(p => p.t === t && p.at !== null && (i === undefined || this.spots[p.at] === this.spots.filter(s => s.t === t)[i])); }
  private count(t: PartType) { return this.parts.filter(p => p.t === t && p.at !== null).length; }
  private corner(p: Part) { return this.spots.filter(s => s.t === p.t).indexOf(this.spots[p.at!]); }
  private tell(text: string, bad = false) { this.msg = { text, bad }; if (bad) this.go.bad(); }
  /** Why a part can't go on a spot now, or null. */
  private stops(t: PartType, corner: number): string | null {
    if (t !== 'battery' && this.on('battery')) return 'Unplug the battery first. Never work on a drone that has power: a motor can start at any moment.';
    if (['esc', 'fc', 'rx', 'cam'].includes(t) && this.on('top')) return 'The top plate is in the way. Take it off first.';
    if (t === 'fc' && !this.on('esc')) return 'The ESC goes under the flight controller, so put the ESC in first.';
    if (t === 'top') { const m = (['esc', 'fc', 'rx', 'cam'] as const).find(q => !this.on(q)); if (m) return `Don't close it yet: the ${TEXT[m].name.toLowerCase().replace(' (esc)', '')} is not in.`; }
    if (t === 'prop' && !this.on('motor', corner)) return 'A propeller needs a motor under it.';
    if (t === 'battery') { if (!this.on('top')) return 'The battery sits on the top plate. Put the plate on first.'; if (this.on('battery')) return 'There is a battery on it already.'; if (this.count('prop') < 4) return 'The battery comes last. Put on all four propellers first, while the drone has no power.'; }
    return null;
  }
  private holds(p: Part): string | null {
    if (p.t !== 'battery' && this.on('battery')) return 'Unplug the battery first. Never work on a drone that has power.';
    if (['esc', 'fc', 'rx', 'cam'].includes(p.t) && this.on('top')) return 'It is under the top plate. Take the plate off first.';
    if (p.t === 'esc' && this.on('fc')) return 'It is under the flight controller. Take that off first.';
    if (p.t === 'motor' && this.on('prop', this.corner(p))) return 'Take the propeller off first.'; return null;
  }

  /* ---------- pointing and clicking ---------- */
  private free() { const h = this.held; return h ? this.spots.filter(s => s.t === h.t && !this.parts.some(p => p.at !== null && this.spots[p.at] === s)) : []; }
  /** What the ray points at: a place for the part in your hand, a part, or the screen. */
  private aim(r: THREE.Raycaster): { screen?: THREE.Vector2; spot?: Spot; part?: Part; dist: number } | null {
    const sc = this.screen.visible ? r.intersectObject(this.screen, false)[0] : undefined, near = <T extends { hit: THREE.Mesh }>(l: T[]) => { let b: T | null = null, d = Infinity; for (const x of l) { const h = r.intersectObject(x.hit, false)[0]; if (h && h.distance < d) { d = h.distance; b = x; } } return { b, d }; };
    const s = near(this.free()), p = near(this.parts.filter(q => q !== this.held)); if (s.b) return { spot: s.b, dist: s.d }; if (p.b && !(sc && sc.distance < p.d)) return { part: p.b, dist: p.d }; return sc?.uv ? { screen: sc.uv, dist: sc.distance } : null;
  }
  point(r: THREE.Raycaster) { const a = this.show ? null : this.aim(r); this.over = a?.spot ?? a?.part ?? null; this.panel.hover = a?.screen ? this.panel.pick(a.screen) : null; return a?.dist ?? null; }
  press(r: THREE.Raycaster) {
    const a = this.aim(r); if (a?.screen) { const id = this.panel.pick(a.screen); if (id) { this.go.click(); this.act(id); } return; } if (this.show || this.won) return;
    if (a?.spot) this.place(a.spot); else if (a?.part) this.take(a.part); else if (this.held) this.putBack();
  }
  take(p: Part) {
    if (p.at !== null) { const w = this.holds(p); if (w) return this.tell(w, true); } this.putBack(); this.go.click(); this.msg = null; if (p.at !== null) { p.at = null; this.group.attach(p.g); } this.held = this.last = p;
  }
  private putBack() { this.held = null; }
  place(s: Spot) {
    const p = this.held; if (!p) return; const i = this.spots.filter(q => q.t === s.t).indexOf(s), w = this.stops(p.t, i); if (w) return this.tell(w, true);
    p.at = this.spots.indexOf(s); this.held = null; this.drone.attach(p.g); this.go.click(); this.msg = null; if (p.t === 'battery') this.tell('It has power now. Hands off, and try it.');
    // the next one of the same kind comes to your hand by itself
    if (p.t === 'motor') { const n = this.parts.find(q => q.t === 'motor' && q.at === null); if (n) this.held = this.last = n; }
  }
  turn() { const p = this.held ?? (this.last?.t === 'fc' && this.last.at !== null ? this.last : null); if (!p || this.show) return; if (p.t !== 'fc') return this.tell('This part fits only one way round.'); const w = p.at !== null ? this.holds(p) : null; if (w) return this.tell(w, true); p.turn = (p.turn + 1) % 4; this.go.click(); }
  act(id: string) {
    if (id === 'close') this.go.close(); else if (id === 'other') this.go.other?.run(); else if (this.show) return; else if (id === 'turn') this.turn(); else if (id === 'test') this.test();
    else if (id === 'reset') { if (!this.won && performance.now() - this.sure > 3000) { this.sure = performance.now(); return; } this.sure = 0; this.reset(); }
  }
  key(e: KeyboardEvent) { if (e.code === 'Escape') { if (this.held) this.putBack(); else this.go.close(); } else if (e.repeat) return true; else if (e.code === 'KeyR') this.turn(); else if (e.code === 'Enter' || e.code === 'KeyT') this.act('test'); else if (e.code === 'KeyM' || e.code === 'Tab') this.go.close(); else return false; return true; }

  /* ---------- the test flight ---------- */
  test() {
    if (this.show || this.won) return; this.putBack(); const miss = ORDER.find(([t, , n]) => this.count(t) < n);
    if (miss) return this.tell(miss[0] === 'battery' ? 'Nothing happens: there is no battery on it.' : `It is not finished: ${miss[2] > 1 ? `${miss[2] - this.count(miss[0])} ${miss[1].toLowerCase()} are` : `the ${miss[1].toLowerCase()} is`} missing.`, true);
    this.tries++; const run = (kind: Show['kind'], text: string, axis = new THREE.Vector3()) => { this.msg = null; this.show = { kind, t: 0, axis, done: () => { if (kind === 'fly') { this.won = true; this.go.good(); this.tell(text); this.go.won(this.seconds, this.tries); } else this.tell(text, true); } }; };
    if (this.on('battery')!.v === 6) return run('smoke', 'Smoke! Six cells give 22.2 V, and these motors are made for four: 14.8 V. Read the label before you plug it in.');
    const wrong = this.parts.filter(p => p.t === 'prop' && p.v !== SPIN[this.corner(p)]).map(p => this.corner(p));
    if (wrong.length === 4) return run('press', 'It presses itself onto the table. All four propellers are on motors that turn the other way, so they blow air up.');
    if (wrong.length) { const v = wrong.reduce((a, i) => a.add(new THREE.Vector3(CORNER[i][0], 0, CORNER[i][1])), new THREE.Vector3()); return run(v.length() < 0.01 ? 'press' : 'tip', `It tips over: the propeller ${wrong.map(i => NAMES[i]).join(' and ')} pushes down instead of up. Compare its arrow with the arrow on the arm.`, v.length() < 0.01 ? v : new THREE.Vector3(v.z, 0, -v.x).normalize()); }
    const fc = this.on('fc')!.turn; if (fc) return run('flip', `It flips over at once. The flight controller points ${fc === 2 ? 'backward' : 'sideways'}, so it feels every tilt in the wrong direction and makes it worse.`, fc === 2 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, fc === 1 ? 1 : -1));
    run('fly', this.tries === 1 ? 'It flies, on the first try. That is a real drone: these are the same parts, in the same order.' : `It flies, after ${this.tries} test flights. That is a real drone: these are the same parts, in the same order.`);
  }
  private settle() { this.drone.position.set(0, Y0, 0); this.drone.quaternion.identity(); this.rpm = 0; for (const s of this.smoke) { s.removeFromParent(); s.material.dispose(); } this.smoke = []; }
  private puff() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 2, 32, 32, 30); q.addColorStop(0, 'rgba(70,72,76,.75)'); q.addColorStop(1, 'rgba(90,92,96,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); const k = CORNER[this.smoke.length % 4]; s.position.set(k[0], Y0 + 0.03, k[1]); s.scale.setScalar(0.05); this.group.add(s); this.smoke.push(s); }
  private play(dt: number) {
    const s = this.show; if (!s) { this.rpm = 0; return; } s.t += dt; const t = s.t, d = this.drone, ease = (a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b), end = { fly: 6.6, flip: 2.9, tip: 2.9, smoke: 3.2, press: 2.4 }[s.kind];
    this.rpm = ease(0, 0.8) * (s.kind === 'fly' ? 1 - ease(6, 6.5) : 1 - ease(1.5, 1.9)); this.go.motor(this.rpm * (s.kind === 'fly' ? 0.45 + 0.15 * ease(0.8, 1.4) : 0.6));
    if (s.kind === 'fly') { const up = ease(0.9, 2.2) * (1 - ease(4.6, 6)); d.position.set(Math.sin(t * 1.3) * 0.02 * up, Y0 + up * 0.24 + Math.sin(t * 3) * 0.005 * up, up * 0.05); d.rotation.set(Math.sin(t * 1.9) * 0.03 * up, ease(2.4, 4.4) * Math.PI * 2, Math.sin(t * 1.5) * 0.04 * up); }
    else if (s.kind === 'flip' || s.kind === 'tip') { const flip = s.kind === 'flip', a = ease(0.9, flip ? 1.55 : 1.8) * (flip ? Math.PI : Math.PI * 0.8), up = Math.sin(Math.PI * THREE.MathUtils.clamp((t - 0.8) / (flip ? 0.9 : 1.1), 0, 1)) * (flip ? 0.13 : 0.08); d.quaternion.setFromAxisAngle(s.axis, a); d.position.set(0, Y0 + up + Math.sin(Math.min(a, Math.PI)) * ARM * 0.6 + ease(1.2, 1.7) * 0.05, 0); if (t > 1.6 && t - dt <= 1.6) this.go.bad(); }
    else { d.position.set(Math.sin(t * 90) * 0.0012 * this.rpm, Y0, Math.cos(t * 77) * 0.0012 * this.rpm); if (s.kind === 'smoke') { if (t > 0.9 && t < 2.6 && this.smoke.length < (t - 0.9) * 14) this.puff(); this.smoke.forEach((q, i) => { const a = t - 0.9 - i / 14; q.position.y = Y0 + 0.03 + a * 0.13; q.position.x += Math.sin(i * 3 + t * 2) * 0.0004; q.scale.setScalar(0.05 + a * 0.09); q.material.opacity = Math.max(0, 1 - a / 1.7); }); } }
    if (t >= end) { this.show = null; this.settle(); s.done(); }
  }

  /* ---------- every frame ---------- */
  update(dt: number) {
    if (this.active && !this.won && (this.held || this.parts.some(p => p.at !== null)) && !this.show) this.seconds += dt; this.play(dt); this.spin += this.rpm * dt * 55; const k = 1 - Math.exp(-dt * 14), now = performance.now(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), free = this.free();
    for (const p of this.parts) {
      const held = p === this.held, on = p.at !== null; let ry = p.t === 'fc' ? -p.turn * Math.PI / 2 : on || held ? 0 : p.homeTurn;
      if (on) { v.copy(this.spots[p.at!].pos); if (p.t === 'prop' && this.rpm) ry = -this.spin * SPIN[this.corner(p)]; } else if (held) v.set(0, 0.2 + Math.sin(now / 400) * 0.004, 0.07); else { v.copy(p.home); if (this.over === p && this.active) v.y += 0.012; }
      p.g.position.lerp(v, k); p.g.quaternion.slerp(q.setFromEuler(e.set(held ? 0.35 : 0, ry, 0)), p.t === 'prop' && this.rpm ? 1 : k); p.g.scale.setScalar(THREE.MathUtils.lerp(p.g.scale.x, held && ['rx', 'cam', 'motor'].includes(p.t) ? 1.25 : 1, k));
    }
    for (const s of this.spots) { s.ring.visible = this.active && free.includes(s); if (s.ring.visible) { s.ring.scale.setScalar(this.over === s ? 1.25 : 1 + 0.06 * Math.sin(now / 180)); (s.ring.material as THREE.MeshBasicMaterial).color.set(this.over === s ? 0x5be38c : 0xffb020); } }
    if (this.active) this.draw();
  }
  private draw() {
    const p = this.panel, g = p.g, W = BOARD.W, H = BOARD.H, now = performance.now(); p.begin(); g.fillStyle = DARK; g.fillRect(0, 0, W, H); g.strokeStyle = C.line; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
    p.text('Build a drone', 40, 70, 46, C.ink, 'left', 700); const t = `${Math.floor(this.seconds / 60)}:${String(Math.floor(this.seconds % 60)).padStart(2, '0')}`; p.text(t, 560, 70, 42, C.ink, 'right', 700, MONO); const b = this.best(); if (b) p.text(`best ${b}`, 590, 68, 28, C.muted, 'left', 500);
    if (this.go.other) p.button('other', this.go.other.label, W - 660, 24, 500, 66, 'ghost', 28); p.button('close', '✕', W - 140, 24, 110, 66, 'normal', 36);
    ORDER.forEach(([k, n, need], i) => { const c = this.count(k), ok = c === need, y = 146 + i * 58, next = !ok && ORDER.slice(0, i).every(([q, , m]) => this.count(q) === m); g.fillStyle = ok ? C.green : next ? C.amber : '#474f5d'; g.beginPath(); g.arc(62, y - 11, 15, 0, 7); g.fill(); if (ok) p.text('✓', 62, y - 1, 25, '#14161b', 'center', 800); p.text(n, 94, y, 33, ok ? C.muted : next ? C.ink : '#aeb6c1', 'left', next ? 700 : 500); if (need > 1) p.text(`${c} / ${need}`, 500, y, 29, C.muted, 'right', 600, MONO); });
    p.card(550, 112, W - 590, 372); const o = this.over, sub = this.msg ? null : this.held ?? (o && 'g' in o ? o : null) ?? this.last, x = 590, w = W - 670;
    if (this.show) { p.text('Test flight', x, 180, 42, C.ink, 'left', 700); p.para('Stand back.', x, 240, w, 34, '#dfe3e8'); }
    else if (this.msg) { p.text(this.won ? 'Your drone flies' : this.msg.bad ? 'Not like this' : 'Ready', x, 180, 42, this.won ? C.green : this.msg.bad ? '#ff8a8a' : C.ink, 'left', 700); let y = p.para(this.msg.text, x, 240, w, 35, '#dfe3e8', 1.35); if (this.won) y = p.para(`Building time ${t}.`, x, y + 14, w, 35, C.amber); void y; }
    else if (sub) { const T = TEXT[sub.t]; p.text(sub.t === 'battery' ? `Battery, ${sub.v} cells` : T.name, x, 180, 42, C.ink, 'left', 700); const does = sub.t === 'battery' ? (sub.v === 4 ? 'Four cells, 14.8 V. The motors say: made for 4 cells.' : 'Six cells, 22.2 V. The motors say: made for 4 cells.') : T.does, y = p.para(does, x, 240, w, 34, '#dfe3e8', 1.35); p.para(T.goes, x, y + 18, w, 34, C.amber, 1.35); }
    else { p.text('Parts on the mat, frame in the middle', x, 180, 40, C.ink, 'left', 700); p.para('Click a part to pick it up, then click the glowing place where it goes. Point at a part to read what it does. When it is finished, try it.', x, 240, w, 34, '#dfe3e8', 1.35); }
    const fc = (this.held ?? this.last)?.t === 'fc' && !this.won; p.button('turn', 'Turn the part (R)', 550, 512, 360, 96, fc ? 'on' : 'normal', 34); p.button('reset', this.won ? 'Build it again' : this.sure && now - this.sure < 3000 ? 'Sure? Click again' : 'Start over', 930, 512, 330, 96, 'normal', 32); if (!this.won) p.button('test', 'Test flight', W - 500, 512, 460, 96, 'primary', 42); else p.button('close', 'Done', W - 500, 512, 460, 96, 'primary', 42); p.end();
  }
  /** For automatic checks. */
  spotsOf(t: PartType) { return this.spots.filter(s => s.t === t); }
}
void M;
