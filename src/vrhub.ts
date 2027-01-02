import * as THREE from 'three';
import { sharp } from './sharp';
import { DRONES } from './drones';
import { OPTIONS, settings, type SettingsValues } from './settings';
import { log, rank, MEDAL_COLOR } from './logbook';
import { bestOf } from './missions';
import { GAMES, PHRASES, type Game, type Party } from './race/party';
import { chooseMission, tripName, isNew, learned, nextDrone, flyLine, MISSIONS, MODE_HELP, setStartMode, startModeOf, startModes, type HubState } from './hub';
import { icon, mark } from './icons';
import { ACTIONS, ALT_MAX, type FlatPlanner } from './planner2d';
import { buildDrone } from './fleet';
import { freeModel, setReflections, spinProps, type DroneModel } from './models';
import type { PlanWp } from './plan';

// The VR home screen. You stand at the launch point in the real city, with one curved panel in front of you and the drone floating in front of it.
// Everything is within a comfortable glance: nothing is behind you or needs reaching for.
export interface VrHost {
  state: HubState; route(): PlanWp[]; setRoute(w: PlanWp[]): void; flat(): FlatPlanner;
  groundAt(x: number, z: number): number; controls(): [string, string][];
  onChange(): void; launch(): void; learn(): void; /** Today's drill, only where it can be flown. */ daily?(): { skill: string; text: string; fly(): void } | null; tag(): void; plane(): void; guns(): void; start(): void; back(): void; exitVR(): void; tick(strength: number): void; studio(): THREE.Texture;
  /** The race room, if you are in one: what the button says, and starting (null = you cannot start). */
  race?(): { name: string; text: string; play: ((g: Game) => void) | null; party: Party; take(i: number): void } | null;
  /** In a race room every drone flies only once: is this one free? */ free?(i: number): boolean;
}
export interface Brief { mission: string; objectives: string[]; ready: boolean }
type Page = 'home' | 'missions' | 'options' | 'menu' | 'map' | 'settings' | 'log' | 'brief' | 'room';
/** Where Back goes. */
const UP: Partial<Record<Page, Page>> = { settings: 'menu', log: 'menu', map: 'menu' };
const GAME_ICON: Record<string, string> = { race: 'race', tag: 'tag', guns: 'guns', park: 'freestyle' };
interface Hit { x: number; y: number; w: number; h: number; on: () => void; kind?: 'spin' | 'map' }

const W = 2048, H = 1120, R = 1.75, ARC = THREE.MathUtils.degToRad(66), PH = R * ARC * H / W;
const SANS = '"Space Grotesk", system-ui, sans-serif', MONO = '"JetBrains Mono", ui-monospace, monospace';
const HOME = 1168;   // the home panel is narrower than the other pages
const MIN = 35;   // 31 px on the panel = 1 degree of view, Meta's minimum for readable text in a headset. A bit more, to be easy
const INK = '#F2F7FB', SOFT = '#BCCBD8', CYAN = '#3FD0FF', AMBER = '#FFB020', LINEC = '#24404F';

/** Piece of the curved screen covering canvas pixels x..x+w, y..y+h, at radius r, seen from the inside. */
function patch(x: number, y: number, w: number, h: number, r: number) {
  const n = Math.max(2, Math.ceil(w / 48)), p: number[] = [], uv: number[] = [], ix: number[] = [];
  for (let i = 0; i <= n; i++) { const a = ((x + w * i / n) / W - 0.5) * ARC; for (const v of [y, y + h]) { p.push(Math.sin(a) * r, (0.5 - v / H) * PH, -Math.cos(a) * r); uv.push(i / n, v === y ? 1 : 0); } if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}

export class VrHub {
  group = new THREE.Group(); active = false; page: Page = 'home';
  private cv = document.createElement('canvas'); private g: CanvasRenderingContext2D; private tex: THREE.CanvasTexture;
  private body = new THREE.Group(); private hl: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private hits: Hit[] = []; private info: Brief | null = null; private sel = -1; private placed = 0; private minute = -1;
  private drone: DroneModel | null = null; private spin = 0; private t = 0;
  private hands: { ray: THREE.Object3D; line: THREE.Mesh; dot: THREE.Mesh; stick: THREE.Mesh; hover: Hit | null; held: Hit | null; px: number; py: number; moved: boolean; pin: number; on: boolean }[] = [];
  /** What the right half of the room page shows. */ private side: 'play' | 'drones' | 'say' = 'play';
  private flick = false; private cur = 1; private pics = new Map<string, HTMLImageElement>();

  constructor(renderer: THREE.WebGLRenderer, rig: THREE.Object3D, private host: VrHost) {
    this.cv.width = W; this.cv.height = H; this.g = this.cv.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const flat = { transparent: true, toneMapped: false, fog: false, depthWrite: false } as const;
    const panel = new THREE.Mesh(patch(0, 0, W, H, R), sharp(new THREE.MeshBasicMaterial({ map: this.tex, ...flat }))); panel.renderOrder = 5; panel.frustumCulled = false;
    this.hl = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, opacity: 0.16, ...flat })); this.hl.renderOrder = 6; this.hl.frustumCulled = false; this.hl.visible = false;
    this.body.add(panel, this.hl); this.group.add(this.body); this.group.visible = false; rig.add(this.group);
    const beam = new THREE.CylinderGeometry(0.0018, 0.0008, 1, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.5), grip = new THREE.CylinderGeometry(0.017, 0.014, 0.12, 16).rotateX(-Math.PI / 2).translate(0, 0, 0.05);
    for (let i = 0; i < 2; i++) {
      const ray = renderer.xr.getController(i), line = new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ color: 0x9fe6ff, opacity: 0.6, ...flat })), stick = new THREE.Mesh(grip, new THREE.MeshStandardMaterial({ color: 0x20262c, roughness: 0.45 }));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, ...flat })); dot.renderOrder = line.renderOrder = 8; dot.visible = line.visible = stick.visible = false;
      ray.add(line, stick); rig.add(ray); this.group.add(dot);
      const hand = { ray, line, dot, stick, hover: null, held: null, px: -1, py: -1, moved: false, pin: -1, on: false } as (typeof this.hands)[number]; this.hands.push(hand);
      ray.addEventListener('connected' as never, () => { hand.on = true; }); ray.addEventListener('disconnected' as never, () => { hand.on = false; });
      ray.addEventListener('selectstart' as never, () => this.down(i)); ray.addEventListener('selectend' as never, () => this.up(i));
    }
  }

  enter() { this.active = true; this.group.visible = true; this.info = null; this.page = 'home'; this.placed = 0; this.swap(); this.draw(); }
  leave() { this.active = false; this.group.visible = false; if (this.drone) { freeModel(this.drone); this.drone = null; } for (const h of this.hands) { h.line.visible = h.dot.visible = h.stick.visible = false; h.held = h.hover = null; } }
  showBrief(b: Brief) { this.info = b; this.page = 'brief'; this.draw(); }
  recenter() { this.placed = 0; }
  redraw() { if (this.active) this.draw(); }
  /** The drone was changed from outside. */
  reload() { if (this.active) { this.swap(); this.draw(); } }

  private swap() {
    if (this.drone) freeModel(this.drone);
    const m = this.drone = buildDrone(DRONES[this.host.state.droneIdx].id), z = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
    m.scale.setScalar(0.42 / Math.hypot(z.x, z.z)); setReflections(m, this.host.studio(), 1.1); this.body.add(m);
  }

  update(dt: number, head: { p: THREE.Vector3; q: THREE.Quaternion; has: boolean }) {
    if (!this.active) return; this.t += dt;
    if (this.placed < 12 && (head.has || this.placed === 0)) {                    // settle on the head position during the first frames, then stay put
      this.placed++; const e = new THREE.Euler().setFromQuaternion(head.q, 'YXZ'), y = head.has && head.p.y > 0.4 ? head.p.y : 1.6;
      this.body.position.set(head.has ? head.p.x : 0, y - 0.14, head.has ? head.p.z : 0); this.body.rotation.y = head.has ? e.y : 0;
    }
    const m = this.drone; if (m) { m.visible = this.page === 'home' || this.page === 'brief'; if (!this.hands.some(h => h.held?.kind === 'spin')) this.spin += dt * 0.3; m.position.set(0, 0.16 + Math.sin(this.t * 1.2) * 0.006, -1.12); m.rotation.set(0.42, 0, 0); m.rotateY(2.6 + this.spin); spinProps(m, 0.3, true, dt); }
    const min = new Date().getMinutes(); if (min !== this.minute) { this.minute = min; this.draw(); }
    let hot: Hit | null = null;
    for (const h of this.hands) {
      h.stick.visible = h.on; const at = h.on ? this.cast(h) : null, x0 = h.px; h.line.visible = h.on; h.dot.visible = !!at; h.line.scale.z = at ? at.d : 0.6;
      if (!at) { h.hover = null; h.px = -1; continue; }
      h.px = at.x; h.py = at.y; h.dot.position.copy(at.p);
      const over = [...this.hits].reverse().find(b => at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h) ?? null;
      if (over && over !== h.hover && !over.kind) this.host.tick(0.15); h.hover = over;
      if (h.held?.kind === 'spin' && x0 >= 0) this.spin += (at.x - x0) * 0.008;
      if (h.held?.kind === 'map' && h.pin >= 0) this.dragPin(h);
      if (over && !over.kind) hot = over;
    }
    this.hl.visible = !!hot; if (hot && this.hl.userData.hit !== hot) { this.hl.userData.hit = hot; this.hl.geometry.dispose(); this.hl.geometry = patch(hot.x, hot.y, hot.w, hot.h, R - 0.004); }
  }
  /** Thumbsticks and face buttons do the same as the laptop keys. */
  keys(k: { nav: number; side: number; a: boolean; b: boolean }) {
    const flick = Math.abs(k.side) > 0.6;
    const side = flick && !this.flick ? Math.sign(k.side) : 0;
    if (this.page === 'home') {
      if (k.nav) this.missions(); else if (side) this.turn(side); else if (k.a) this.fly();
    } else if (this.page === 'missions') {
      const n = MISSIONS.length - 1, d = side || k.nav * 3; if (k.a) this.play(this.cur); else if (k.b) this.up_(); else if (d) { this.cur = (this.cur - 1 + d + n) % n + 1; this.draw(); }
    } else if (this.page === 'brief') { if (k.b) this.host.back(); else if (k.a) this.host.start(); }
    else if (k.b) this.up_();
    this.flick = flick;
  }

  private o = new THREE.Vector3(); private d = new THREE.Vector3(); private q = new THREE.Quaternion();
  private cast(h: { ray: THREE.Object3D }) {
    const o = this.body.worldToLocal(h.ray.getWorldPosition(this.o)), d = this.d.set(0, 0, -1).applyQuaternion(h.ray.getWorldQuaternion(this.q)).applyQuaternion(this.body.getWorldQuaternion(this.q).invert());
    const a = d.x * d.x + d.z * d.z, b = o.x * d.x + o.z * d.z, c = o.x * o.x + o.z * o.z - R * R, k = b * b - a * c; if (a < 1e-6 || k < 0) return null;
    const t = (-b + Math.sqrt(k)) / a; if (t < 0) return null; const p = o.clone().addScaledVector(d, t), x = (Math.atan2(p.x, -p.z) / ARC + 0.5) * W, y = (0.5 - p.y / PH) * H;
    if (this.page === 'home' && Math.abs(x - W / 2) > HOME / 2) return null;
    return x < 0 || x > W || y < 0 || y > H ? null : { x, y, d: t, p: p.applyEuler(this.body.rotation).add(this.body.position) };
  }
  private down(i: number) {
    const h = this.hands[i]; if (!this.active) return; h.held = h.hover; h.moved = false; h.pin = -1; if (!h.held) return; this.host.tick(0.5);
    if (h.held.kind === 'map') { const r = this.host.route(); h.pin = r.findIndex(w => Math.hypot(this.mx(w.x) - h.px, this.mz(w.z) - h.py) < 34); if (h.pin >= 0) { this.sel = h.pin; h.held = { ...h.held }; this.sx = h.px; this.sy = h.py; this.draw(); } }
  }
  private up(i: number) {
    const h = this.hands[i], b = h.held; h.held = null; if (!this.active || !b) return;
    if (b.kind === 'map') { if (h.pin >= 0) { if (h.moved) this.host.setRoute(this.host.route()); } else if (h.px >= 0) this.addPin(h.px, h.py); this.draw(); return; }
    if (b.kind || !h.hover || h.hover.x !== b.x || h.hover.y !== b.y) return;   // let go somewhere else = cancel
    b.on();
  }

  /* ---------- drawing ---------- */
  private go(p: Page) { this.page = p; this.side = 'play'; this.draw(); }
  private up_() { this.go(UP[this.page] ?? 'home'); }
  private missions() { this.cur = this.host.state.missionIdx || 1; this.go('missions'); }
  private turn(d: number) { this.pick('droneIdx', nextDrone(this.host.state.droneIdx, d, this.host.free)); }
  /** The big button: the lesson for somebody who never flew, a free flight for everybody else. */
  private fly() { if (isNew()) this.learn(); else this.play(0); }
  private learn() { learned(); this.host.learn(); }
  private play(i: number) { const was = this.host.state.droneIdx; chooseMission(this.host.state, i, this.host.free); this.host.onChange(); if (was !== this.host.state.droneIdx) this.swap(); this.host.launch(); }
  /** An icon from the shared set, drawn once it has been decoded. */
  private pic(svg: string, x: number, y: number, size: number, color = CYAN) {
    const src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('currentColor', color)); let im = this.pics.get(src);
    if (!im) { im = new Image(); im.onload = () => this.redraw(); im.src = src; this.pics.set(src, im); } if (im.complete && im.naturalWidth) this.g.drawImage(im, x, y, size, size);
  }
  /** A big choice: icon, name, one line. */
  private card(ic: string, name: string, text: string, x: number, y: number, w: number, h: number, on: (() => void) | null, lit = false) {
    this.box(x, y, w, h, 20, lit ? '#14506A' : 'rgba(20,34,46,.9)', lit ? CYAN : LINEC); this.pic(icon(ic, 96), x + 26, y + 30, 60, lit ? '#fff' : CYAN); this.T(name, x + 110, y + 64, 38, INK, 'left', 700, SANS, w - 126); this.wrap(text, x + 110, y + 108, w - 130, 31, SOFT); if (on) this.hits.push({ x, y, w, h, on });
  }
  private pick(k: keyof HubState, v: number) { if (this.host.state[k] === v) return; this.host.state[k] = v; this.host.onChange(); if (k === 'droneIdx') this.swap(); this.draw(); }
  private T(s: string, x: number, y: number, size: number, color = INK, align: CanvasTextAlign = 'left', weight = 600, font = SANS, max = 2000) { const g = this.g; g.font = `${weight} ${Math.max(MIN, size)}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y, max); return g.measureText(s).width; }
  private box(x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string) { const g = this.g; g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); } }
  private btn(s: string, x: number, y: number, w: number, h: number, on: () => void, o: { on?: boolean; off?: boolean; go?: boolean; size?: number; color?: string } = {}) {
    this.g.globalAlpha = o.off ? 0.35 : 1; this.box(x, y, w, h, 14, o.go ? AMBER : o.on ? '#14506A' : 'rgba(20,34,46,.9)', o.go ? undefined : o.on ? CYAN : LINEC);
    this.T(s, x + w / 2, y + h / 2 + (o.size ?? 30) * 0.35, o.size ?? 30, o.go ? '#1A1000' : o.color ?? INK, 'center', o.go ? 700 : 600, SANS, w - 16); this.g.globalAlpha = 1; if (!o.off) this.hits.push({ x, y, w, h, on });
  }
  private wrap(s: string, x: number, y: number, w: number, size: number, color: string) { size = Math.max(MIN, size); const g = this.g; g.font = `400 ${size}px ${SANS}`; let l = ''; for (const t of s.split(' ')) { if (g.measureText(l + t).width > w && l) { this.T(l.trim(), x, y, size, color, 'left', 400); y += size * 1.35; l = ''; } l += t + ' '; } this.T(l.trim(), x, y, size, color, 'left', 400); return y + size * 1.35; }
  private draw() {
    if (!this.active) return; const g = this.g, n = new Date(); g.clearRect(0, 0, W, H); this.hits = []; this.hl.userData.hit = null; this.hl.visible = false;
    const home = this.page === 'home', pw = home ? HOME : W; this.box((W - pw) / 2 + 2, 2, pw - 4, H - 4, 44, 'rgba(6,12,18,.9)', 'rgba(159,230,255,.28)');
    if (!home) {
      this.btn('Back', 48, 34, 170, 72, () => this.page === 'brief' ? this.host.back() : this.up_());
      this.T({ home: '', missions: 'Missions', options: 'Flight options', menu: 'Menu', map: 'Route map', settings: 'Settings', log: 'Pilot logbook', room: this.host.race?.()?.party.title ?? '', brief: this.info?.mission ?? '' }[this.page], 250, 85, 42, INK, 'left', 700);
    }
    if (this.page === 'menu') this.T(n.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), W - 56, 85, 42, INK, 'right', 700, MONO);
    ({ home: () => this.home_(), missions: () => this.missions_(), options: () => this.options_(), menu: () => this.menu_(), map: () => this.map_(), settings: () => this.settings_(), log: () => this.log_(), room: () => this.room_(), brief: () => this.brief_() })[this.page](); this.tex.needsUpdate = true;
  }
  /** One question a newcomer has: what do I press to fly? Everything else is one step away. */
  private home_() {
    const s = this.host.state, d = DRONES[s.droneIdx], C = W / 2, X = C - 544, RW = 1088, rc = this.host.race?.() ?? null;
    this.pic(mark(96), X, 32, 72); this.T('Upsyfly', X + 90, 84, 42, INK, 'left', 700); this.btn('Exit VR', X + RW - 390, 34, 185, 76, () => this.host.exitVR()); this.btn('Menu', X + RW - 185, 34, 185, 76, () => this.go('menu'));
    this.hits.push({ x: X, y: 130, w: RW, h: 390, on: () => {}, kind: 'spin' });                    // the real drone floats in front of this space
    this.T(d.name, C, 616, 78, INK, 'center', 700, SANS, 780); this.T(d.line ?? d.cls, C, 668, 32, SOFT, 'center', 400, SANS, 780);
    for (const [k, x, n] of [[-1, X, 'left'], [1, X + RW - 120, 'right']] as const) { this.btn('', x, 546, 120, 120, () => this.turn(k)); this.pic(icon(n, 96), x + 26, 572, 68, INK); }
    if (isNew()) { const w = (RW - 20) / 2, two = (x: number, a: string, b: string, go: boolean, on: () => void) => { this.btn('', x, 704, w, 176, on, { go }); this.T(a, x + w / 2, 792, 56, go ? '#1A1000' : INK, 'center', 700, SANS, w - 30); this.T(b, x + w / 2, 846, 32, go ? '#1A1000' : SOFT, 'center', 500, SANS, w - 30); }; two(X, 'First flight', 'Learn it in one minute', true, () => this.fly()); two(X + w + 20, 'Just explore', 'Easy, no lesson', false, () => { settings.set('easy', true); learned(); this.play(0); }); }
    else { const fw = RW - 240, fc = X + fw / 2; this.btn('', X, 704, fw, 176, () => this.fly(), { go: true }); this.T('Fly', fc, 792, 72, '#1A1000', 'center', 700); this.T(flyLine(s.droneIdx), fc, 846, 32, '#1A1000', 'center', 500, SANS, fw - 50); this.btn('', X + RW - 220, 704, 220, 176, () => this.go('options')); this.pic(icon('options', 96), X + RW - 142, 728, 64, INK); this.T('Options', X + RW - 110, 846, 34, INK, 'center'); }
    const w = (RW - 40) / 3, tile = (i: number, ic: string, name: string, on: () => void, lit = false) => { const x = X + i * (w + 20); this.btn('', x, 904, w, 130, on, { on: lit }); this.g.font = `700 40px ${SANS}`; const tw = Math.min(w - 120, this.g.measureText(name).width), a = x + (w - tw - 80) / 2; this.pic(icon(ic, 96), a, 939, 60); this.T(name, a + 80, 983, 40, INK, 'left', 700, SANS, w - 120); };
    tile(0, 'drone', 'Learn', () => this.learn()); if (rc) tile(1, 'race', rc.name, () => this.go('room'), !!rc.play); else tile(1, 'tag', 'Tag', () => this.host.tag()); tile(2, 'missions', 'Missions', () => this.missions());
  }
  private map() { this.sel = this.host.route().length ? 0 : -1; this.go('map'); }
  private missions_() {
    const d = DRONES[this.host.state.droneIdx], w = 628, h = 300, g = this.g;
    MISSIONS.forEach((m, k) => {
      if (!k) return; const i = k - 1, x = 48 + (i % 3) * (w + 34), y = 190 + Math.floor(i / 3) * (h + 34), md = log.medals[m.id], best = bestOf(m.id, d.id), sw = m.manual && !d.modes.some(q => q.id === 'M');
      this.card(m.id, m.name, m.text, x, y, w, h, () => this.play(k), k === this.cur); if (md) { g.fillStyle = MEDAL_COLOR[md]; g.beginPath(); g.arc(x + w - 44, y + 50, 14, 0, 7); g.fill(); }
      if (sw) this.T('Switches you to an FPV drone', x + 110, y + h - 40, 31, AMBER, 'left', 500, SANS, w - 130); else if (best) this.T(`Your best: ${best}`, x + 110, y + h - 40, 31, INK, 'left', 600, SANS, w - 130);
    });
    const t = this.host.daily?.() ?? null; this.btn('Tag', 48, 868, 628, 110, () => this.host.tag(), { size: 38 }); this.btn('Gunns and Roses', 710, 868, 628, 110, () => this.host.guns(), { size: 38 });
    if (t) { this.btn('', 1372, 868, 628, 110, () => t.fly()); this.pic(icon('day', 96), 1396, 892, 62, AMBER); this.T(`Today's drill: ${t.skill}`, 1480, 916, 34, INK, 'left', 700, SANS, 500); this.T(t.text, 1480, 958, 31, SOFT, 'left', 500, SANS, 500); }
    this.T('Point and pull the trigger, or use the stick and press A.', W / 2, 1034, 32, SOFT, 'center', 500);
  }
  private options_() {
    const d = DRONES[this.host.state.droneIdx], v = settings.v.view === 'imm' && !d.immersive ? 'fpv' : settings.v.view, st = startModeOf(this.host.state.droneIdx).id, wx = OPTIONS.find(o => o.key === 'weather')!;
    const set = <K extends keyof SettingsValues>(k: K, val: SettingsValues[K]) => () => { settings.set(k, val); this.draw(); };
    const VIEW: Record<string, string> = { desk: 'At a desk with a lever, a stick and a screen.', fpv: 'You see what the drone camera sees.', los: 'You stand on the ground and watch the drone.', imm: 'You are inside the camera. Turn your head to look.' };
    const row = (y: number, label: string, help: string, items: [string, boolean, boolean, () => void][]) => { this.T(label, 80, y + 50, 42, INK, 'left', 700); this.wrap(help, 80, y + 102, 720, 32, SOFT); const k = 1130 / items.length; items.forEach(([s, on, off, f], i) => this.btn(s, 850 + i * k, y + 10, k - 14, 110, f, { on, off, size: 34 })); };
    row(180, 'View', VIEW[v] ?? '', [['Desk', v === 'desk', false, set('view', 'desk')], ['Goggles', v === 'fpv', false, set('view', 'fpv')], ['On ground', v === 'los', false, set('view', 'los')], ['360°', v === 'imm', !d.immersive, set('view', 'imm')]]);
    row(400, 'Flight mode', MODE_HELP[st] ?? '', startModes(this.host.state.droneIdx).map(x => [x.name, st === x.id, false, () => { setStartMode(x.id); this.draw(); }]));
    row(620, 'Weather', 'Rain brings more wind.', wx.names.map((nm, i) => [nm, settings.v.weather === wx.choices[i], false, set('weather', wx.choices[i] as string)]));
    this.btn('Fly', 850, 880, 1116, 140, () => this.play(0), { go: true, size: 54 });
  }
  /** The room: who is here, and one thing on the right: the games, or the drones, or the quick lines. */
  private room_() {
    const rc = this.host.race?.() ?? null; if (!rc) { this.page = 'home'; this.home_(); return; }
    const P = rc.party, me = P.players.get(P.me), X = 760, RW = W - 56 - X, g = this.g, side = (s: typeof this.side) => () => { this.side = this.side === s ? 'play' : s; this.draw(); };
    // left: you, your friends, what they said
    P.list.forEach((p, i) => { const y = 168 + i * 66, mine = p.id === P.me; g.fillStyle = P.color(p.id); g.beginPath(); g.arc(74, y + 26, 12, 0, 7); g.fill(); this.T(mine ? `${p.name} (you)` : p.name, 104, y + 39, 37, INK, 'left', 700, SANS, 330); this.T(p.here ? DRONES[p.drone].name : 'not ready', 690, y + 39, 35, SOFT, 'right', 500, SANS, 230); });
    if (P.list.length < 2) { this.wrap(`Nobody else yet. They join with the code ${P.code}.`, 56, 300, 600, 37, SOFT); }
    const last = P.chat.slice(-2); let y = 732; for (const l of last.every(l => l.ask) ? last.slice(-1) : last) { const can = P.open(l), top = y; this.T(l.name, 56, y, 35, l.color, 'left', 700, SANS, 420); y = this.wrap(l.text, 56, y + 44, can ? 440 : 630, 35, INK) + 14; if (can) this.btn('Swap', 520, top - 32, 170, 96, () => P.accept(l), { go: true, size: 37 }); }
    this.btn('Say something', 56, 952, 634, 104, side('say'), { on: this.side === 'say', size: 38 });
    // right
    this.T('Your drone', X, 212, 37, SOFT, 'left', 500); this.T(DRONES[me?.drone ?? 0].name, X + 230, 214, 46, INK, 'left', 700, SANS, 560); this.btn(this.side === 'drones' ? 'Done' : 'Change', W - 56 - 250, 152, 250, 96, side('drones'), { on: this.side === 'drones', size: 38 });
    if (this.side === 'drones') {
      const w = (RW - 40) / 3, h = 172;
      DRONES.forEach((d, i) => { const x = X + (i % 3) * (w + 20), a = 284 + Math.floor(i / 3) * (h + 20), o = P.holder(i), mine = me?.drone === i; this.box(x, a, w, h, 18, mine ? '#14506A' : 'rgba(20,34,46,.9)', mine ? CYAN : LINEC); this.T(d.name, x + 26, a + 74, 40, INK, 'left', 700, SANS, w - 50); this.T(mine ? 'Yours' : o ? `Ask ${o.name} to swap` : 'Free', x + 26, a + 126, 35, o && !mine ? P.color(o.id) : SOFT, 'left', 500, SANS, w - 50); if (!mine) this.hits.push({ x, y: a, w, h, on: () => { if (o) P.ask(i); else rc.take(i); this.side = 'play'; this.draw(); } }); });
      return;
    }
    if (this.side === 'say') { const w = (RW - 24) / 2, h = 172; PHRASES.forEach((t, i) => this.btn(t, X + (i % 2) * (w + 24), 284 + Math.floor(i / 2) * (h + 20), w, h, () => { P.say(i); this.side = 'play'; this.draw(); }, { size: 42 })); return; }
    const w = (RW - 24) / 2, h = 250, off = !rc.play;
    if (P.fight) { this.btn('Jump in: Gunns and Roses', X, 284, RW, 190, () => this.host.guns(), { go: true, size: 52 }); this.btn('Fly around', X, 510, RW, 130, () => this.play(0), { size: 40 }); if (P.isHost) this.btn('End the fight for everybody', X, 676, RW, 130, () => P.endFight(), { size: 40 }); return; }
    this.btn('Fly around', X, 284, RW, 150, () => this.play(0), { go: true, size: 52 });
    GAMES.forEach((m, i) => { const last = i === GAMES.length - 1 && i % 2 === 0, x = X + (i % 2) * (w + 24), a = 470 + Math.floor(i / 2) * (h + 24); g.globalAlpha = off ? 0.4 : 1; this.card(GAME_ICON[m.id], m.name, m.text, x, a, last ? RW : w, h, off ? null : () => rc.play?.(m.id)); g.globalAlpha = 1; });
    if (off) this.T(P.state.phase === 'race' ? 'They are playing. You can join the next one.' : P.isHost ? 'The games need at least two of you.' : 'The host starts the games.', X + RW / 2, 1054, 36, SOFT, 'center', 500);
  }
  private menu_() {
    const w = 942, h = 214, r = rank();
    const at = (i: number, ic: string, a: string, b: string, on: () => void) => this.card(ic, a, b, i % 2 ? 1050 : 56, 180 + Math.floor(i / 2) * 240, w, h, on);
    at(0, 'plane', 'Fly a plane', 'Plane, jet, fighter, helicopter', () => this.host.plane());
    at(1, 'gear', 'Settings', 'Graphics, sound, sticks, screen size', () => this.go('settings')); at(2, 'route', 'Plan a route', 'Points on the map', () => this.map());
    at(3, 'log', 'Pilot logbook', `${r.name}, ${log.xp} XP`, () => this.go('log')); at(4, 'pin', 'Move this panel', 'Puts it in front of you again', () => { this.recenter(); this.go('home'); });
    this.T('Cities, controller and rooms with friends are on the page outside VR.', W / 2, 980, 32, SOFT, 'center', 500);
  }
  private settings_() {
    OPTIONS.filter(o => !['view', 'startMode', 'weather'].includes(o.key)).forEach((o, i) => {
      const x = i % 2 ? 1050 : 56, y = 160 + Math.floor(i / 2) * 182, w = 942; this.box(x, y, w, 164, 16, 'rgba(20,34,46,.6)');
      this.T(o.label, x + 28, y + 62, 36); this.wrap(o.help, x + 28, y + 104, 450, 27, SOFT);
      this.btn('‹', x + 500, y + 38, 88, 88, () => { settings.step(o, -1); this.draw(); }, { size: 44 }); this.T(settings.name(o), x + 706, y + 93, 31, AMBER, 'center'); this.btn('›', x + 824, y + 38, 88, 88, () => { settings.step(o, 1); this.draw(); }, { size: 44 });
    });
  }
  private log_() {
    const r = rank(), n = Object.values(log.medals), x = 80, m = Math.floor(log.seconds / 60);
    this.T(r.name, x, 240, 76, INK, 'left', 700); this.T(`${log.xp} XP${r.next ? `, ${r.left} more to ${r.next}` : ''}`, x, 300, 32, SOFT, 'left', 500); this.box(x, 334, 800, 14, 7, '#14242F'); if (r.progress > 0) this.box(x, 334, Math.max(14, 800 * r.progress), 14, 7, CYAN);
    [['Air time', m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`], ['Distance', `${(log.metres / 1000).toFixed(1)} km`], ['Flights', `${log.flights}`], ['Top speed', `${Math.round(log.topSpeed * 3.6)} km/h`]].forEach(([k, v], i) => { const a = x + (i % 2) * 420, b = 450 + Math.floor(i / 2) * 150; this.T(k, a, b, 30, SOFT, 'left', 500); this.T(v, a, b + 58, 48, INK, 'left', 700, MONO); });
    (['gold', 'silver', 'bronze'] as const).forEach((k, i) => { const a = x + 50 + i * 230; this.g.fillStyle = MEDAL_COLOR[k]; this.g.beginPath(); this.g.arc(a, 850, 48, 0, 7); this.g.fill(); this.T(String(n.filter(q => q === k).length), a, 866, 44, '#14100A', 'center', 700, MONO); this.T(k, a, 940, 30, SOFT, 'center', 500); });
    this.T('Last flights', 1040, 210, 36); if (!log.recent.length) this.T('Nothing yet. Your first flight starts the log.', 1040, 280, 30, SOFT, 'left', 400);
    log.recent.slice(0, 9).forEach((f, i) => { const y = 280 + i * 82; this.T(tripName(f.m), 1040, y, 32); this.T(f.d, 1430, y, 30, SOFT, 'left', 500); this.T(`${Math.floor(f.s / 60)}:${String(f.s % 60).padStart(2, '0')}`, 1960, y, 30, INK, 'right', 600, MONO); if (f.medal) { this.g.fillStyle = MEDAL_COLOR[f.medal]; this.g.beginPath(); this.g.arc(1810, y - 11, 13, 0, 7); this.g.fill(); } });
  }
  private brief_() {
    const b = this.info; if (!b) return; const d = DRONES[this.host.state.droneIdx];
    this.T('Your mission', 80, 210, 32, CYAN); this.wrap(b.objectives.join(' '), 80, 270, 560, 36, INK);
    this.T(d.name, 1012, 800, 64, INK, 'center', 700); this.hits.push({ x: 680, y: 130, w: 660, h: 560, on: () => {}, kind: 'spin' });
    this.T('Controls', 1400, 210, 32, CYAN); this.host.controls().forEach(([k, v], i) => { const q = 250 + i * 88; this.box(1400, q, 200, 62, 12, 'rgba(20,34,46,.9)', LINEC); this.T(k, 1500, q + 41, 27, INK, 'center'); v.split(' (')[0].length > 24 ? this.wrap(v, 1624, q + 26, 390, 27, SOFT) : this.T(v.split(' (')[0], 1624, q + 42, 29, SOFT, 'left', 500); });
    this.btn(b.ready ? 'Start flight' : 'Getting ready…', 740, 900, 544, 120, () => this.host.start(), { go: true, off: !b.ready, size: 46 }); this.T('or press A', 1012, 1062, 28, SOFT, 'center', 500);
  }

  /* route map: the whole city in a square, waypoint editor beside it */
  private sx = 0; private sy = 0; private readonly MX = 56; private readonly MY = 140; private readonly MS = 930;
  private get mk() { const m = this.host.flat().extent(); return { k: this.MS / Math.max(m.w, m.h), cx: m.x + m.w / 2, cz: m.z + m.h / 2 }; }
  private mx(x: number) { const m = this.mk; return this.MX + this.MS / 2 + (x - m.cx) * m.k; }
  private mz(z: number) { const m = this.mk; return this.MY + this.MS / 2 + (z - m.cz) * m.k; }
  private inv(px: number, py: number): [number, number] { const m = this.mk; return [Math.round((px - this.MX - this.MS / 2) / m.k + m.cx), Math.round((py - this.MY - this.MS / 2) / m.k + m.cz)]; }
  private safe(x: number, z: number) { return Math.min(ALT_MAX, Math.max(15, Math.ceil((Math.max(0, this.host.groundAt(x, z) || 0) + 10) / 5) * 5)); }
  private addPin(px: number, py: number) { const [x, z] = this.inv(px, py); if (Number.isNaN(this.host.groundAt(x, z))) return; const r = [...this.host.route()], at = this.sel >= 0 ? this.sel + 1 : r.length; r.splice(at, 0, { x, z, alt: this.safe(x, z), spd: r[this.sel]?.spd ?? 8, act: 0 }); this.sel = at; this.host.setRoute(r); }
  private dragPin(h: { px: number; py: number; moved: boolean; pin: number }) { if (!h.moved && Math.hypot(h.px - this.sx, h.py - this.sy) < 14) return; const w = this.host.route()[h.pin], [x, z] = this.inv(h.px, h.py); if (!w || (w.x === x && w.z === z) || Number.isNaN(this.host.groundAt(x, z))) return; h.moved = true; w.x = x; w.z = z; this.draw(); }
  private map_() {
    const g = this.g, r = this.host.route(), { MX, MY, MS } = this; this.sel = Math.min(this.sel, r.length - 1); g.save(); g.beginPath(); g.roundRect(MX, MY, MS, MS, 14); g.clip(); g.fillStyle = '#05090D'; g.fillRect(MX, MY, MS, MS); this.host.flat().paint(g, x => this.mx(x), z => this.mz(z));
    const h = this.host.flat().homePoint, pts = [h, ...r, h].map(p => [this.mx(p.x), this.mz(p.z)]); if (r.length) { g.strokeStyle = AMBER; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
    const pin = (x: number, y: number, s: string, c: string, q: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.strokeStyle = '#04121A'; g.lineWidth = 4; g.stroke(); this.T(s, x, y + 10, 28, '#04121A', 'center', 700, MONO); };
    pin(pts[0][0], pts[0][1], 'H', '#5BE38C', 22); r.forEach((_, i) => { if (i !== this.sel) pin(pts[i + 1][0], pts[i + 1][1], String(i + 1), AMBER, 24); }); if (this.sel >= 0) pin(pts[this.sel + 1][0], pts[this.sel + 1][1], String(this.sel + 1), CYAN, 31); g.restore();
    this.hits.push({ x: MX, y: MY, w: MS, h: MS, on: () => {}, kind: 'map' });
    const X = 1060, w = r[this.sel], put = (f: (w: PlanWp) => void) => () => { f(w); this.host.setRoute(r); this.draw(); };
    if (w) {
      const low = w.alt - Math.max(0, this.host.groundAt(w.x, w.z) || 0) < 8;
      this.T(`Waypoint ${this.sel + 1} of ${r.length}`, X, 200, 44, INK, 'left', 700); if (low) this.T('Too low here: it would hit the building.', X, 246, 30, AMBER, 'left', 500);
      const row = (k: string, v: string, y: number, a: () => void, b: () => void) => { const [l, m] = k === 'Action' ? '‹›' : '−+'; this.T(k, X, y + 60, 34, SOFT, 'left', 500); this.btn(l, X + 340, y, 100, 92, a, { size: 48 }); this.T(v, X + 600, y + 62, 40, INK, 'center', 700, k === 'Action' ? SANS : MONO); this.btn(m, X + 760, y, 100, 92, b, { size: 48 }); };
      row('Height', `${Math.round(w.alt)} m`, 290, put(q => { q.alt = Math.max(5, q.alt - 5); }), put(q => { q.alt = Math.min(ALT_MAX, q.alt + 5); })); row('Speed', `${w.spd} m/s`, 410, put(q => { q.spd = Math.max(1, q.spd - 1); }), put(q => { q.spd = Math.min(30, q.spd + 1); }));
      row('Action', ACTIONS[w.act], 530, put(q => { q.act = (q.act + ACTIONS.length - 1) % ACTIONS.length; }), put(q => { q.act = (q.act + 1) % ACTIONS.length; }));
      this.btn('Delete waypoint', X, 670, 420, 88, () => { this.host.setRoute(r.filter((_, i) => i !== this.sel)); this.draw(); }, { color: '#FF9A92' }); this.btn('Clear route', X + 440, 670, 420, 88, () => { this.host.setRoute([]); this.sel = -1; this.draw(); }, { color: '#FF9A92' });
    } else this.T('No waypoints yet', X, 200, 44, INK, 'left', 700);
    this.wrap('Point at the map and pull the trigger to add a waypoint. Hold the trigger on a pin to move it.', X, 850, 860, 32, SOFT);
    this.btn('Done', X, 960, 860, 110, () => this.go('home'), { go: true, size: 44 });
  }
}
