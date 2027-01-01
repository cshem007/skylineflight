import MERIDIAN from './gaterun.json';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { World } from './world';
import type { FlightModel } from './flight';
import { buildDrone } from './fleet';
import type { DroneModel } from './models';
import type { Medal } from './logbook';
import type { Duel } from './duel';

export interface MissionEnv {
  world: World; fm: FlightModel; los: { visible: boolean; lostFor: number; dist: number };
  pilotEye: THREE.Vector3; droneCam: THREE.PerspectiveCamera; view: 'fpv' | 'los' | 'imm';
}
export interface Objective { title: string; detail: string; progress?: number; }
export interface Result { title: string; success: boolean; score: number; rows: [string, string][]; best: number | null; newBest: boolean; /** One sentence from the coach. */ tip?: string; medal?: Medal | null; xp?: number; head?: string; }
export interface Waypoint { x: number; z: number; alt: number; spd: number; act: number; action: string; }

const CYAN = 0x3fd0ff, AMBER = 0xffb020, GREEN = 0x5be38c;
export const glow = (c: number, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), toneMapped: false, transparent: o < 1, opacity: o, depthWrite: o >= 1 });
export const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

function label(text: string, color = '#FFB020') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = color; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
  g.font = `700 ${text.length > 1 ? 56 : 66}px "JetBrains Mono", monospace`; g.fillStyle = '#04121a'; g.textAlign = 'center'; g.fillText(text, 64, 86);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false })); s.renderOrder = 10; return s;
}
/** Scores belong to one world: the same mission in another city is another course. */
let worldTag = 'meridian';
/** Somebody's run from a link: while it is set, the gate run is flown against it. */
let duel: Duel | null = null;
export const setDuel = (d: Duel | null) => { duel = d; }, getDuel = () => duel;
export const setMissionWorld = (id: string) => { worldTag = id; };
function bestKey(id: string, drone: string) { return `skyline.best.${worldTag}.${id}.${drone}`; }
/** Seeded random numbers: every pilot, every run, gets the same course, so times can be compared. */
function seeded(n: number) { let s = n | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Best score as text for the mission list ('' = none yet). */
export function bestOf(id: string, drone: string) { const v = localStorage.getItem(bestKey(id === 'gates' ? 'gates2' : id, drone)), n = v === null ? NaN : +v; return !Number.isFinite(n) || n <= 0 ? '' : id === 'gates' ? fmt(n) : id === 'free' ? `${Math.round(n)} m` : String(Math.round(n)); }
function shuffle<T>(a: T[], rnd: () => number) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function readBest(k: string): number | null { try { const v = localStorage.getItem(k); return v === null ? null : +v; } catch { return null; } }
function writeBest(k: string, v: number) { try { localStorage.setItem(k, String(v)); } catch { /* storage blocked: scores just aren't kept */ } }

export abstract class Mission {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly objectives: string[];
  readonly forceView: 'fpv' | 'los' | null = null;
  group = new THREE.Group();
  elapsed = 0;            // seconds since take-off
  done = false;
  result: Result | null = null;
  windScale = 1;
  /** Score needed for gold / silver / bronze (null = no medals). */
  medals: [number, number, number] | null = null;
  /** Name the best score is saved under. */
  protected get scoreId() { return this.id; }
  /** Things that just happened ('gate', 'photo', 'checkpoint', 'waypoint'): main turns them into sound + vibration. */
  events: string[] = [];
  /** Called once the world is ready. May move the drone, change battery, etc. */
  setup(_env: MissionEnv) { }
  /** Called every frame while flying. */
  abstract update(dt: number, env: MissionEnv): void;
  abstract objective(env: MissionEnv): Objective;
  target(): THREE.Vector3 | null { return null; }
  /** Crash ends most missions. */
  onCrash(_env: MissionEnv) { this.finish(false, 0, [['Reason', 'Crashed']], 'Mission failed'); }
  protected finish(success: boolean, score: number, rows: [string, string][], title?: string, lowerIsBetter = false, droneId = '') {
    if (this.done) return;
    this.done = true;
    const k = bestKey(this.scoreId, droneId), prev = readBest(k);
    const newBest = success && (prev === null || (lowerIsBetter ? score < prev : score > prev));
    if (newBest) writeBest(k, score);
    this.result = { title: title ?? (success ? 'Mission complete' : 'Mission failed'), success, score, rows, best: newBest ? score : prev, newBest, medal: success ? this.medalFor(score, lowerIsBetter) : null };
  }
  private medalFor(score: number, low: boolean): Medal | null { const m = this.medals; if (!m) return null; const i = m.findIndex(v => low ? score <= v : score >= v); return i < 0 ? null : (['gold', 'silver', 'bronze'] as const)[i]; }
  dispose() {      // geometry, materials and their pictures (gate numbers): three keeps them on the graphics card until told
    this.group.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material ?? []].flat() as THREE.MeshBasicMaterial[]) { x.map?.dispose(); x.dispose(); } });
    this.group.removeFromParent();
  }
}

/* ---------------- Free ride ---------------- */
export class FreeRide extends Mission {
  id = 'free'; name = 'Free ride'; objectives = ['No rules. Explore the streets.', 'Land and take off as often as you like.'];
  /** Landing or crashing does not end it: you leave through the menu. */
  constructor(easy = false, friends = false) { super(); if (friends) { this.name = 'Fly together'; this.objectives = ['Your friends are in this city too.', 'Open the menu to jump to one of them.']; } else if (easy) this.objectives = ['Go anywhere. You cannot break it.', 'Low is slow, high is fast.']; }
  private dist = 0; private vmax = 0; private amax = 0; private last = new THREE.Vector3(); private flew = false;
  setup(env: MissionEnv) { this.last.copy(env.fm.pos); }
  update(dt: number, env: MissionEnv) {
    const f = env.fm; if (!f.armed && !this.flew) { this.last.copy(f.pos); return; }
    this.elapsed += dt; this.flew = true;
    this.dist += f.pos.distanceTo(this.last); this.last.copy(f.pos);
    this.vmax = Math.max(this.vmax, f.vel.length()); this.amax = Math.max(this.amax, f.pos.y - f.home.y);
  }
  onCrash(_env: MissionEnv) { /* the menu opens */ }
  objective(_env: MissionEnv): Objective { return { title: this.name.toUpperCase(), detail: `${Math.round(this.dist)} m flown` }; }
}

/* ---------------- Gate run ---------------- */
const ghQ = new THREE.Quaternion();
export interface Gate { /** No post, no way through: a place to stop. */ bare?: boolean; pos: THREE.Vector3; n: THREE.Vector3; mesh: THREE.Group; ring: THREE.Mesh; disc: THREE.Mesh; r: number; split?: number }
export class GateRun extends Mission {
  id = 'gates'; name = 'Gate run'; objectives = ['12 rings in order, same course every time.', 'Timer runs from take-off. No crashing.', 'Race the ghost of your best run.'];
  protected posts: RAPIER.Collider[] = []; private solid?: World; protected ghosts = true;
  dispose() { this.posts.forEach(c => this.solid!.removeFixed(c)); this.posts = []; super.dispose(); }
  gates: Gate[] = []; next = 0; protected prev = new THREE.Vector3(); private R = 3.2;
  private ghost: { mesh: DroneModel; s: number[]; splits: number[] } | null = null; protected rec: number[] = []; private recT = 0; protected delta = ''; protected deltaT = 0;
  protected versus: Pick<Duel, 'name' | 'time'> | null = null;
  /** This run as something to send to a friend; null while there is nothing to send. */
  toSend(drone: string, name: string): Duel | null { return this.id === 'gates' && this.result?.success && this.rec.length > 14 ? { world: worldTag, drone, name, time: this.result.score, rows: this.rows(), splits: this.gates.map(q => q.split ?? 0), s: this.rec } : null; }
  protected get scoreId() { return 'gates2'; }      // fixed course: older random-course times do not count
  private ghostKey(d: string) { return `skyline.ghost.${worldTag}.${d}`; }
  setup(env: MissionEnv) {
    const w = env.world, walk = w.streetWalk(env.fm.home, 0), cands: THREE.Vector3[] = [];
    walk.dist.forEach((d, k) => { if (d > 15 && d < 380) { const p = walk.pos(k); if (w.isOpenStreet(p.x, p.z, 1)) cands.push(p); } });
    // Greedy flowing course: each gate 22-48 m on, clear line from the last one, keeps the direction smooth.
    // Randomised, so build a few and keep the longest.
    let bestCourse: Gate[] = []; const rnd = seeded(4107);
    // Meridian: written down, so that best runs and their ghosts stay right when a small thing on the street changes. Phones and Quest have their own, with fewer trees around
    if (w.original) { this.gates = []; for (const r of MERIDIAN[w.lite ? 'lite' : 'full']) this.gates.push(this.build(w, new THREE.Vector3(r[0], r[1], r[2]), new THREE.Vector3(r[3], r[4], r[5]).normalize(), r[6])); bestCourse = this.gates; }
    for (let attempt = 0; attempt < 6 && bestCourse.length < 12; attempt++) {
    this.gates = []; this.group.clear();
    let prev = env.fm.home.clone().setY(env.fm.home.y + 4), heading = new THREE.Vector3(0, 0, -1);
    for (let n = 0; n < 12; n++) {
      let best: { p: THREE.Vector3; dir: THREE.Vector3; r: number; score: number } | null = null;
      const tries = cands.filter(c => { const d = Math.hypot(c.x - prev.x, c.z - prev.z); return d > 22 && d < 48; });
      for (const c of tries) {
        if (this.gates.some(g => Math.hypot(g.pos.x - c.x, g.pos.z - c.z) < 20)) continue;
        const gnd = w.groundAt(c.x, c.z), p = new THREE.Vector3(c.x, gnd + 4 + (n % 3) * 2.5, c.z);
        const to = p.clone().sub(prev), L = to.length(), dir = to.clone().setY(0).normalize();
        const turn = dir.dot(heading); if (n > 0 && turn < -0.2) continue;              // no hairpins
        if (w.probe(prev, to.clone().normalize(), L) < L - 0.5) continue;              // blocked
        const side = new THREE.Vector3(-dir.z, 0, dir.x);
        const room = Math.min(w.probe(p, side, 6), w.probe(p, side.clone().negate(), 6), w.probe(p, new THREE.Vector3(0, -1, 0), 8) + 0.5, w.probe(p, new THREE.Vector3(0, 1, 0), 6));
        if (room < 2.4) continue;
        const score = turn * 2 + Math.min(room, 5) * 0.3 + rnd() * 0.6;
        if (!best || score > best.score) best = { p, dir, r: Math.min(this.R, room - 0.4), score };
      }
      if (!best) break;
      this.gates.push(this.build(w, best.p, best.dir, best.r));
      prev = best.p; heading = best.dir;
    }
    if (this.gates.length > bestCourse.length) bestCourse = this.gates;
    }
    this.plant(w, bestCourse);
    this.prev.copy(env.fm.pos); this.paint();
    let L = 0, p = env.fm.home; for (const g of this.gates) { L += g.pos.distanceTo(p); p = g.pos; }
    const slow = Math.min(1, env.fm.drone.modes.reduce((m, x) => Math.max(m, x.vmax), 0) / 21);
    this.medals = [L / (10.5 * slow) + 3, L / (7.5 * slow) + 4, L / (4.5 * slow) + 6].map(v => Math.round(v)) as [number, number, number];
    if (this.ghosts && duel && duel.world === worldTag) { this.replace(w, duel.rows); this.versus = duel; this.objectives = [`${duel.name} flew it in ${fmt(duel.time)}.`, 'Chase the ghost. Timer runs from take-off.', 'No crashing.']; this.addGhost(duel.drone, duel.s, duel.splits); }
    else if (this.ghosts) try { const g = JSON.parse(localStorage.getItem(this.ghostKey(env.fm.drone.id)) ?? 'null') as { s: number[]; splits: number[]; n: number } | null; if (g && g.n === this.gates.length) this.addGhost(env.fm.drone.id, g.s, g.splits); } catch { /* no ghost */ }
  }
  protected build(w: World, p: THREE.Vector3, nrm: THREE.Vector3, radius: number): Gate {
      const n = this.gates.length + 1, h = p.y - w.groundAt(p.x, p.z);
      const mesh = new THREE.Group(); mesh.position.copy(p); mesh.lookAt(p.clone().add(nrm));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.16, 12, 64), glow(CYAN)); mesh.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.2, 48), glow(AMBER, 0.12)); disc.material.side = THREE.DoubleSide; mesh.add(disc);
      const l = label(String(n)); l.position.set(0, radius + 0.9, 0); l.scale.setScalar(1.3); mesh.add(l);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, Math.max(0.1, h - radius)), new THREE.MeshStandardMaterial({ color: 0x2a333d, metalness: 0.8, roughness: 0.4 }));
      pole.position.set(0, -radius - (h - radius) / 2, 0); mesh.add(pole);
      return { pos: p, n: nrm, mesh, ring, disc, r: radius };
  }
  protected plant(w: World, course: Gate[]) {
    this.gates = course; this.group.clear(); course.forEach(g => this.group.add(g.mesh));
    this.solid = w; for (const g of course) { if (g.bare) continue; const h = g.pos.y - w.groundAt(g.pos.x, g.pos.z) - g.r; if (h > 0.4) this.posts.push(w.addFixed(RAPIER.ColliderDesc.cylinder(h / 2, 0.07).setTranslation(g.pos.x, g.pos.y - g.r - h / 2, g.pos.z))); }      // the steel posts are real, the rings are light
  }
  /** The course as plain numbers (place, direction, size), to fly the same one on another device. */
  rows() { return this.gates.map(g => [...g.pos.toArray(), ...g.n.toArray(), g.r].map(v => +v.toFixed(3))); }
  protected replace(w: World, rows: number[][]) {
    if (JSON.stringify(rows) === JSON.stringify(this.rows())) return;
    this.dispose(); this.gates = []; for (const r of rows) this.gates.push(this.build(w, new THREE.Vector3(r[0], r[1], r[2]), new THREE.Vector3(r[3], r[4], r[5]).normalize(), r[6]));
    this.plant(w, this.gates); w.scene.add(this.group); this.paint();
  }
  protected addGhost(id: string, s: number[], splits: number[]) {
    const mesh = buildDrone(id), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(CYAN).multiplyScalar(1.1), transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false });
    mesh.traverse(o => { const q = o as THREE.Mesh; if (q.isMesh && q.geometry.type !== 'CircleGeometry') { q.material = m; q.castShadow = false; } }); mesh.scale.setScalar(1.6); mesh.visible = false;   // a bit larger than life so you can see it at speed
    this.group.add(mesh); this.ghost = { mesh, s, splits };
  }
  /** Ghost position at time t (samples every 0.1 s: x y z qx qy qz qw). */
  private flyGhost(t: number) {
    const g = this.ghost; if (!g) return; const n = g.s.length / 7, f = t * 10, i = Math.floor(f); g.mesh.visible = t > 0 && i < n - 1; if (!g.mesh.visible) return;
    const a = i * 7, b = a + 7, k = f - i, s = g.s; g.mesh.position.set(s[a] + (s[b] - s[a]) * k, s[a + 1] + (s[b + 1] - s[a + 1]) * k, s[a + 2] + (s[b + 2] - s[a + 2]) * k);
    ghQ.set(s[b + 3], s[b + 4], s[b + 5], s[b + 6]); g.mesh.quaternion.set(s[a + 3], s[a + 4], s[a + 5], s[a + 6]).slerp(ghQ, k); g.mesh.userData.props.forEach(p => { p.rotation.y += 0.7; });
  }
  protected paint() {
    this.gates.forEach((g, i) => {
      const c = i < this.next ? GREEN : i === this.next ? AMBER : CYAN;
      (g.ring.material as THREE.MeshBasicMaterial).color.set(new THREE.Color(c).multiplyScalar(i === this.next ? 2 : i < this.next ? 0.8 : 1.1));
      (g.disc.material as THREE.MeshBasicMaterial).opacity = i === this.next ? 0.16 : 0;
    });
  }
  update(dt: number, env: MissionEnv) {
    const f = env.fm, run = this.running(f); if (run) this.elapsed += dt;
    if (run && this.elapsed >= this.recT && this.rec.length < 7 * 3000) { this.recT += 0.1; this.rec.push(+f.pos.x.toFixed(2), +f.pos.y.toFixed(2), +f.pos.z.toFixed(2), ...f.quat.toArray().map(v => +v.toFixed(3))); }
    this.flyGhost(this.elapsed); this.deltaT = Math.max(0, this.deltaT - dt);
    this.pass(dt, f);
    if (this.next >= this.gates.length && this.gates.length && !this.done) this.complete(f);
  }
  protected running(f: FlightModel) { return f.armed; }
  protected complete(f: FlightModel) {
      const t = +this.elapsed.toFixed(2);
      this.finish(true, t, [['Time', fmt(t)], ['Gates', `${this.gates.length} / ${this.gates.length}`], ['Average split', `${(t / this.gates.length).toFixed(2)} s`], ['Gold · silver · bronze', this.medals ? this.medals.map(v => fmt(v)).join(' · ') : '']], 'Course complete', true, f.drone.id);
      const v = this.versus; if (v && this.result) { const d = Math.abs(v.time - t).toFixed(2), won = t < v.time; this.result.title = won ? `You beat ${v.name}` : t === v.time ? 'A tie' : `${v.name} stays ahead`; this.result.rows.splice(1, 0, [v.name, `${fmt(v.time)}${t === v.time ? '' : won ? `, you were ${d} s faster` : `, you needed ${d} s more`}`]); }
      if (this.result?.newBest) try { localStorage.setItem(this.ghostKey(f.drone.id), JSON.stringify({ n: this.gates.length, s: this.rec, splits: this.gates.map(q => +(q.split ?? 0).toFixed(2)) })); } catch { /* storage full: no ghost */ }
  }
  protected got(g: Gate) { g.split = this.elapsed; const gs = this.ghost?.splits[this.next]; if (gs !== undefined) { const d = this.elapsed - gs; this.delta = `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)} s vs ${this.versus?.name ?? 'best'}`; this.deltaT = 3; } this.next++; this.paint(); this.events.push('gate'); }
  /** Did the drone fly through the next ring since the last frame? */
  protected pass(dt: number, f: FlightModel) {
    const g = this.gates[this.next];
    if (g) {
      const a = this.prev.clone().sub(g.pos).dot(g.n), b = f.pos.clone().sub(g.pos).dot(g.n);
      if (a < 0 && b >= 0) { // crossed the gate plane this frame: where?
        const t = a / (a - b), hit = this.prev.clone().lerp(f.pos, t);
        if (hit.distanceTo(g.pos) < g.r) { this.got(g); }
      }
    }
    this.prev.copy(f.pos);
    this.group.children.forEach((m, i) => { if (i === this.next) m.children[0].rotation.z += dt; });
  }
  onCrash(env: MissionEnv) { this.finish(false, 0, [['Reason', `Crashed before gate ${this.next + 1}`], ['Gates', `${this.next} / ${this.gates.length}`], ['Time', fmt(this.elapsed)]], 'Run over', true, env.fm.drone.id); }
  objective(env: MissionEnv): Objective { const g = this.gates[this.next]; return { title: `GATE ${Math.min(this.next + 1, this.gates.length)} / ${this.gates.length}`, detail: g ? `${Math.round(g.pos.distanceTo(env.fm.pos))} m · ${fmt(this.elapsed)}${this.deltaT > 0 ? ' · ' + this.delta : ''}` : fmt(this.elapsed) }; }
  target(): THREE.Vector3 | null { return this.gates[this.next]?.pos ?? null; }
}

/* ---------------- Photo hunt ---------------- */
export class PhotoHunt extends Mission {
  medals: [number, number, number] | null = [430, 350, 250];
  id = 'photo'; name = 'Photo hunt'; objectives = ['Find the 5 rooftop beacons.', 'Frame each one in the centre of the shot,', 'then hold still until the shutter fires.'];
  spots: { pos: THREE.Vector3; mesh: THREE.Group; shot: number | null }[] = [];
  private steady = 0; private flash = 0; private aim = -1;
  setup(env: MissionEnv) {
    const roofs = env.world.rooftops(8).filter(r => r.distanceTo(env.fm.home) < 260);
    shuffle(roofs, seeded(77));
    for (const r of roofs) { // spread out: at least 45 m apart
      if (this.spots.length >= 5) break;
      if (this.spots.some(s => s.pos.distanceTo(r) < 45)) continue;
      const pos = r.clone().add(new THREE.Vector3(0, 2.5, 0)), mesh = new THREE.Group(); mesh.position.copy(pos);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), glow(AMBER)); mesh.add(gem);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 60, 12, 1, true), glow(AMBER, 0.18)); beam.position.y = 30; mesh.add(beam);
      const l = label(String(this.spots.length + 1)); l.position.y = 2.4; l.scale.setScalar(1.4); mesh.add(l);
      this.group.add(mesh); this.spots.push({ pos, mesh, shot: null });
    }
  }
  /** The player presses the shutter: no need to hold still if a beacon is in the frame. */
  shoot() { if (this.aim >= 0) this.steady = 9; }
  update(dt: number, env: MissionEnv) {
    const f = env.fm; if (f.armed) this.elapsed += dt;
    this.flash = Math.max(0, this.flash - dt * 2);
    this.spots.forEach(s => { s.mesh.children[0].rotation.y += dt * 1.5; });
    // the best-framed un-shot beacon in the drone camera
    let best = -1, off = 1;
    this.spots.forEach((s, i) => {
      if (s.shot !== null) return; const d = s.pos.distanceTo(f.pos); if (d < 8 || d > 90) return;
      const v = s.pos.clone().project(env.droneCam); if (v.z > 1) return;
      const o = Math.max(Math.abs(v.x), Math.abs(v.y)); if (o < 0.3 && o < off) { off = o; best = i; }
    });
    if (best !== this.aim) { this.steady = 0; this.aim = best; }
    if (best >= 0 && f.vel.length() < 1.2 && f.armed) this.steady += dt; else this.steady = Math.max(0, this.steady - dt * 2);
    if (best >= 0 && this.steady >= 1.5) {
      const score = Math.round(100 * (1 - off / 0.3) * 0.7 + 30 * Math.max(0, 1 - f.vel.length() / 1.2));
      this.spots[best].shot = score; this.flash = 1; this.steady = 0; this.events.push('photo');
      (this.spots[best].mesh.children[0] as THREE.Mesh).material = glow(GREEN);
      (this.spots[best].mesh.children[1] as THREE.Mesh).visible = false;
    }
    const shots = this.spots.filter(s => s.shot !== null);
    if (this.spots.length && shots.length === this.spots.length) {
      const total = shots.reduce((a, s) => a + (s.shot ?? 0), 0);
      this.finish(true, total, [...this.spots.map((s, i) => [`Photo ${i + 1}`, `${s.shot} / 100`] as [string, string]), ['Time', fmt(this.elapsed)]], 'Gallery complete', false, f.drone.id);
    }
  }
  get flashAmount() { return this.flash; }
  objective(): Objective {
    const n = this.spots.filter(s => s.shot !== null).length;
    return { title: `PHOTO ${Math.min(n + 1, this.spots.length)} / ${this.spots.length}`, detail: this.aim >= 0 ? 'Framed · hold still' : 'Find a beacon and centre it', progress: this.aim >= 0 ? this.steady / 1.5 : undefined };
  }
  target() { const s = this.spots.find(s => s.shot === null); return s?.pos ?? null; }
}

/* ---------------- Line of sight course ---------------- */
export class LineOfSight extends Mission {
  medals: [number, number, number] | null = [750, 550, 300];
  id = 'los'; name = 'Line of sight'; readonly forceView = 'los' as const;
  objectives = ['Controller view: keep the drone where you can see it.', 'Touch the 5 checkpoints in order.', 'Every second out of sight costs points; 10 s total fails.'];
  points: { pos: THREE.Vector3; mesh: THREE.Mesh }[] = []; next = 0; lost = 0;
  setup(env: MissionEnv) {
    const eye = env.pilotEye, walk = env.world.streetWalk(env.fm.home, 0), cands: THREE.Vector3[] = [];
    walk.dist.forEach((d, k) => { if (d < 25 || d > 140) return; const p = walk.pos(k); if (!env.world.isOpenStreet(p.x, p.z, 1)) return; const gnd = env.world.groundAt(p.x, p.z); p.y = (Number.isNaN(gnd) ? 0 : gnd) + 8; const to = p.clone().sub(eye), L = to.length(); if (env.world.probe(eye, to.normalize(), L) >= L - 1 && L < 120) cands.push(p); });
    shuffle(cands, seeded(311));
    for (const c of cands) { if (this.points.length >= 5) break; if (this.points.some(p => p.pos.distanceTo(c) < 25)) continue; const m = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), glow(CYAN, 0.35)); m.position.copy(c); const l = label(String(this.points.length + 1)); l.position.y = 3.4; l.scale.setScalar(1.6); m.add(l); this.group.add(m); this.points.push({ pos: c, mesh: m }); }
    this.paint();
  }
  protected paint() { this.points.forEach((p, i) => { const m = p.mesh.material as THREE.MeshBasicMaterial; m.color.set(new THREE.Color(i < this.next ? GREEN : i === this.next ? AMBER : CYAN).multiplyScalar(1.4)); m.opacity = i === this.next ? 0.5 : 0.22; }); }
  update(dt: number, env: MissionEnv) {
    const f = env.fm; if (!f.armed) return; this.elapsed += dt;
    if (!env.los.visible) this.lost += dt;
    const p = this.points[this.next]; if (p && p.pos.distanceTo(f.pos) < 3) { this.next++; this.paint(); this.events.push('checkpoint'); }
    if (this.lost > 10) this.finish(false, 0, [['Out of sight', `${this.lost.toFixed(1)} s`], ['Checkpoints', `${this.next} / ${this.points.length}`]], 'Lost sight too long', false, f.drone.id);
    else if (this.next >= this.points.length && this.points.length) {
      const score = Math.max(0, Math.round(1000 - this.elapsed * 4 - this.lost * 60));
      this.finish(true, score, [['Time', fmt(this.elapsed)], ['Out of sight', `${this.lost.toFixed(1)} s`], ['Penalty', `−${Math.round(this.lost * 60)}`]], 'Course complete', false, f.drone.id);
    }
  }
  objective(env: MissionEnv): Objective { const p = this.points[this.next]; return { title: `CHECKPOINT ${Math.min(this.next + 1, this.points.length)} / ${this.points.length}`, detail: `${p ? Math.round(p.pos.distanceTo(env.fm.pos)) + ' m · ' : ''}out of sight ${this.lost.toFixed(1)} s / 10`, progress: this.lost / 10 }; }
  target() { return this.points[this.next]?.pos ?? null; }
}

/* ---------------- Last 10 % ---------------- */
export class LastTen extends Mission {
  medals: [number, number, number] | null = [700, 450, 150];
  id = 'last10'; name = 'Last 10 %'; windScale = 2.1;
  objectives = ['12 % battery, strong gusty wind, far from home.', 'Land on the home pad before the battery dies.', 'Automatic return is off: this one is yours.'];
  private pad = new THREE.Group();
  setup(env: MissionEnv) {
    const w = env.world, walk = w.streetWalk(env.fm.home, 0); let far = -1, fd = 0;
    walk.dist.forEach((d, k) => { if (d > fd && d < 300 && w.isOpenStreet(walk.pos(k).x, walk.pos(k).z, 1)) { fd = d; far = k; } });
    const p = walk.pos(far), gnd = w.groundAt(p.x, p.z); p.y = (Number.isNaN(gnd) ? 0 : gnd) + 22;
    const f = env.fm; w.body.setTranslation(p, true); f.pos.copy(p); f.phase = 'flying'; f.battery = 0.12; f.vel.set(0, 0, 0);
    const to = f.home.clone().sub(p); f.yaw = Math.atan2(-to.x, -to.z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 48), glow(GREEN, 0.9)); ring.rotation.x = -Math.PI / 2; this.pad.add(ring);
    const h = label('H', '#5BE38C'); h.position.y = 3; h.scale.setScalar(2); this.pad.add(h);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 50, 10, 1, true), glow(GREEN, 0.2)); beam.position.y = 25; this.pad.add(beam);
    this.pad.position.copy(f.home).add(new THREE.Vector3(0, 0.05, 0)); this.group.add(this.pad);
  }
  update(dt: number, env: MissionEnv) {
    const f = env.fm; this.elapsed += dt;
    if (f.phase === 'landed') {
      const d = Math.hypot(f.pos.x - f.home.x, f.pos.z - f.home.z), left = Math.round(f.battery * 100);
      if (d < 4) this.finish(true, left * 100 + Math.round((4 - d) * 25), [['Landed', `${d.toFixed(1)} m from the pad`], ['Battery left', `${left} %`], ['Time', fmt(this.elapsed)]], 'Home safe', false, f.drone.id);
      else this.finish(false, 0, [['Landed', `${Math.round(d)} m from home`], ['Battery left', `${left} %`]], f.battery <= 0 ? 'Battery died' : 'Landed off the pad', false, f.drone.id);
    }
  }
  objective(env: MissionEnv): Objective { const f = env.fm; return { title: 'GET HOME', detail: `${Math.round(Math.hypot(f.pos.x - f.home.x, f.pos.z - f.home.z))} m to the pad · ${Math.round(f.battery * 100)} %`, progress: 1 - f.battery / 0.12 }; }
  target() { return this.pad.position; }
}

/* ---------------- My route (planned in the lobby) ---------------- */
export class MyRoute extends Mission {
  id = 'route'; name = 'My route';
  objectives: string[];
  wps: (Waypoint & { pos: THREE.Vector3; mesh: THREE.Group; best: number; hold: number; done: boolean })[] = [];
  next = 0; private R = 5;
  constructor(route: Waypoint[]) {
    super();
    this.objectives = route.length ? [`Fly your ${route.length} planned waypoints in order.`, 'Hover / Photo points: stay inside the ring until it fills.', 'Scored on accuracy and time.'] : ['No route yet: place waypoints on the map first.'];
    route.forEach((w, i) => {
      const pos = new THREE.Vector3(w.x, w.alt, w.z), mesh = new THREE.Group(); mesh.position.copy(pos);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(this.R, 0.15, 8, 64), glow(AMBER)); ring.rotation.x = Math.PI / 2; mesh.add(ring);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), glow(AMBER)); mesh.add(core);
      const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, w.alt, 6), glow(AMBER, 0.35)); drop.position.y = -w.alt / 2; mesh.add(drop);
      const l = label(String(i + 1)); l.position.y = 2; l.scale.setScalar(1.5); mesh.add(l);
      this.group.add(mesh); this.wps.push({ ...w, pos, mesh, best: Infinity, hold: 0, done: false });
    });
  }
  setup(env: MissionEnv) { // the lobby stores altitude above take-off: lift onto the real home height
    this.wps.forEach(w => { w.pos.y = env.fm.home.y + w.alt; w.mesh.position.copy(w.pos); }); this.paint();
  }
  private holdNeeded(w: Waypoint) { return w.act === 1 ? 3 : w.act === 2 ? 1.2 : 0; }
  protected paint() { this.wps.forEach((w, i) => w.mesh.children.forEach(c => { const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m && 'color' in m && !(c as THREE.Sprite).isSprite) m.color.set(new THREE.Color(w.done ? GREEN : i === this.next ? AMBER : CYAN).multiplyScalar(1.4)); })); }
  update(dt: number, env: MissionEnv) {
    const f = env.fm; if (f.armed) this.elapsed += dt;
    const w = this.wps[this.next];
    if (w) {
      const d = w.pos.distanceTo(f.pos); w.best = Math.min(w.best, d);
      if (d < this.R) {
        const need = this.holdNeeded(w);
        if (need === 0) { w.done = true; this.next++; this.paint(); this.events.push('waypoint'); }
        else if (f.vel.length() < (w.act === 2 ? 1 : 2)) { w.hold += dt; if (w.hold >= need) { w.done = true; this.next++; this.paint(); this.events.push(w.act === 2 ? 'photo' : 'waypoint'); } }
      } else w.hold = 0;
    }
    if (this.wps.length && this.next >= this.wps.length) {
      const acc = this.wps.reduce((a, w) => a + w.best, 0) / this.wps.length;
      const score = Math.max(0, Math.round(1000 - acc * 60 - this.elapsed * 2));
      this.finish(true, score, [['Waypoints', `${this.wps.length} / ${this.wps.length}`], ['Average miss', `${acc.toFixed(1)} m`], ['Time', fmt(this.elapsed)]], 'Route flown', false, f.drone.id);
    }
  }
  objective(env: MissionEnv): Objective {
    const w = this.wps[this.next]; if (!this.wps.length) return { title: 'NO ROUTE', detail: 'Open the route map in the hangar first' };
    if (!w) return { title: 'ROUTE DONE', detail: '' };
    const need = this.holdNeeded(w);
    return { title: `WP ${this.next + 1} / ${this.wps.length} · ${w.action.toUpperCase()}`, detail: `${Math.round(w.pos.distanceTo(env.fm.pos))} m · alt ${w.alt} m`, progress: need ? w.hold / need : undefined };
  }
  target() { return this.wps[this.next]?.pos ?? null; }
}

/* ---------------- Freestyle Skypark ---------------- */
interface Ring { pos: THREE.Vector3; n: THREE.Vector3; r: number; ring: THREE.Mesh; cool: number; tag: string }
export class Freestyle extends Mission {
  medals: [number, number, number] | null = [8000, 4000, 1500];
  id = 'freestyle'; name = 'Freestyle Skypark';
  objectives = ['A floating arena: take off from the deck, fly rings, tunnels, dives and slalom poles.', 'Flips and rolls score only in Manual mode, and Manual earns ×1.5 on everything.', 'Chain moves within 5 s to build the combo. 150 s of flight. A crash banks your score.'];
  private rings: Ring[] = []; private poles: { x: number; z: number; y0: number; y1: number; cool: number }[] = [];
  private colliders: RAPIER.Collider[] = []; private world?: World; private oldHome = new THREE.Vector3(); private oldYaw = 0;
  private score = 0; private chain = 0; private chainT = 0; private prev = new THREE.Vector3(); private flew = false;
  private flipAcc = 0; private rollAcc = 0; private trickT = 0; private diveT = -99; private msg = ''; private msgT = 0;
  private stats = { rings: 0, flips: 0, rolls: 0, close: 0, dives: 0, best: 0 };
  private readonly TIME = 150;
  /** friends = flown in a room (race/park.ts): the room keeps the time, and a crash only costs the combo. */
  constructor(private friends = false) { super(); }
  get points() { return this.score; }
  /** The last thing that scored, while it is fresh. */ get news() { return this.msgT > 0 ? this.msg : ''; }
  dropCombo(at: THREE.Vector3) { this.chain = this.chainT = 0; this.flipAcc = this.rollAcc = 0; this.prev.copy(at); }
  setup(env: MissionEnv) {
    const w = env.world, f = env.fm; this.world = w; this.oldHome.copy(w.home); this.oldYaw = w.homeYaw;
    // find the lowest patch of city (by rooftop height) near home, big enough for the arena
    let best: { x: number; z: number; roof: number; s: number } | null = null;
    for (const s of [1, 0.7, 0.5, 0.35]) {
      for (let d = 0; d <= 220; d += 20) for (let a = 0; a < (d ? 12 : 1); a++) {
        const x = w.home.x + Math.cos(a / 12 * 6.283) * d, z = w.home.z + Math.sin(a / 12 * 6.283) * d, roof = w.roofAround(x, z, 52 * s);
        if (Number.isNaN(roof)) continue;
        const sc = roof + d * 0.12; if (!best || best.s !== s || sc < best.roof) best = { x, z, roof: sc, s };
      }
      if (best) break;
    }
    const c = best ?? { x: w.home.x, z: w.home.z, roof: 0, s: 0.35 }, S = c.s;
    const base = w.roofAround(c.x, c.z, 52 * S); const B = (Number.isNaN(base) ? 0 : base) + 10;
    const O = new THREE.Vector3(c.x, B, c.z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x1b2430, metalness: 0.7, roughness: 0.45 });
    // deck
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 1, 48), mat); deck.position.copy(O).add(new THREE.Vector3(0, -0.5, 0)); this.group.add(deck);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(10, 0.12, 8, 64), glow(AMBER)); edge.rotation.x = Math.PI / 2; edge.position.copy(O); this.group.add(edge);
    const hh = label('H', '#5BE38C'); hh.position.copy(O).add(new THREE.Vector3(0, 2.2, 0)); hh.scale.setScalar(1.6); this.group.add(hh);
    this.colliders.push(w.addFixed(RAPIER.ColliderDesc.cylinder(0.5, 10).setTranslation(O.x, O.y - 0.5, O.z)));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, B + 1, 10, 1, true), glow(CYAN, 0.18)); beam.position.set(O.x, B / 2 - 0.5, O.z); this.group.add(beam);
    const addRing = (lx: number, ly: number, lz: number, n: THREE.Vector3, r: number, tag: string) => {
      const pos = new THREE.Vector3(lx * S, ly, lz * S).add(O), m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.18, 12, 48), glow(CYAN));
      m.position.copy(pos); m.lookAt(pos.clone().add(n)); this.group.add(m); this.rings.push({ pos, n: n.clone().normalize(), r, ring: m, cool: 0, tag });
    };
    // tornado: a rising helix of rings
    for (let i = 0; i < 12; i++) { const th = i * 0.55 + 0.3; addRing(Math.cos(th) * 26, 8 + i * 4.2, Math.sin(th) * 26, new THREE.Vector3(-Math.sin(th), 0.15, Math.cos(th)), 3.6, 'helix'); }
    // power loop pair
    addRing(0, 26, -36, new THREE.Vector3(0, 0, 1), 6.5, 'loop'); addRing(0, 26, -52 + 0 * S, new THREE.Vector3(0, 0, 1), 6.5, 'loop');
    // gap tunnel
    for (let i = 0; i < 6; i++) addRing(-20 + i * 7, 12, 36, new THREE.Vector3(1, 0, 0), 2.3, 'gap');
    // dive tower: ring at the top, ring at the bottom, and a pylon between
    addRing(38, 70, 0, new THREE.Vector3(0, 1, 0), 5, 'dive-top'); addRing(38, 6, 0, new THREE.Vector3(0, 1, 0), 3.6, 'dive-bot');
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 70, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(AMBER).multiplyScalar(0.8), transparent: true, opacity: 0.35, depthWrite: false })); tower.position.set(O.x + 38 * S + 7, O.y + 35, O.z); this.group.add(tower);
    // slalom: neon pylons you can hit
    for (let i = 0; i < 7; i++) {
      const x = O.x - 36 * S + (i % 2 ? 3 : -3), z = O.z - 22 * S + i * 7 * S, y0 = O.y - 2, y1 = O.y + 22;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, y1 - y0, 12), new THREE.MeshStandardMaterial({ color: 0x1b2430, emissive: new THREE.Color(AMBER), emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.5 })); p.position.set(x, (y0 + y1) / 2, z); this.group.add(p);
      this.colliders.push(w.addFixed(RAPIER.ColliderDesc.cylinder((y1 - y0) / 2, 0.6).setTranslation(x, (y0 + y1) / 2, z))); this.poles.push({ x, z, y0, y1, cool: 0 });
    }
    // move the drone onto the deck
    w.home.copy(O).add(new THREE.Vector3(0, 0.2, 0)); w.homeYaw = 0;
    w.body.setTranslation(w.home, true); w.body.setLinvel({ x: 0, y: 0, z: 0 }, true); f.reset(w.home, 0); f.home.copy(w.home);
    this.prev.copy(f.pos);
  }
  dispose() {
    if (this.world) { this.colliders.forEach(c => this.world!.removeFixed(c)); this.colliders = []; this.world.home.copy(this.oldHome); this.world.homeYaw = this.oldYaw; this.world = undefined; }
    super.dispose();
  }
  private mult(f: FlightModel) { return Math.min(5, 1 + 0.5 * Math.max(0, this.chain - 1)) * (f.manual ? 1.5 : 1); }
  private award(f: FlightModel, base: number, name: string) {
    this.chain = this.chainT > 0 ? this.chain + 1 : 1; this.chainT = 5;
    const pts = Math.round(base * this.mult(f)); this.score += pts; this.msg = `+${pts} ${name}${this.chain > 1 ? ' ×' + this.mult(f).toFixed(1) : ''}`; this.msgT = 2.2; this.events.push('gate');
  }
  update(dt: number, env: MissionEnv) {
    const f = env.fm;
    if (!f.armed && !this.flew) { this.prev.copy(f.pos); return; }
    this.flew = true; this.elapsed += dt; this.chainT = Math.max(0, this.chainT - dt); if (this.chainT <= 0) this.chain = 0; this.msgT = Math.max(0, this.msgT - dt);
    for (const r of this.rings) r.cool = Math.max(0, r.cool - dt);
    for (const p of this.poles) p.cool = Math.max(0, p.cool - dt);
    // rings: crossed the ring plane this step, inside the ring
    for (const r of this.rings) {
      if (r.cool > 0) continue;
      const a = this.prev.clone().sub(r.pos).dot(r.n), b = f.pos.clone().sub(r.pos).dot(r.n);
      if (a * b < 0) {
        const hit = this.prev.clone().lerp(f.pos, a / (a - b));
        if (hit.distanceTo(r.pos) < r.r) {
          r.cool = 20; this.stats.rings++;
          let base = 100 + Math.floor(f.speedH()) * 3, name = 'RING';
          if (r.tag === 'gap') { base += 40; name = 'GAP'; } if (r.tag === 'loop') { base += 60; name = 'LOOP'; }
          if (r.tag === 'dive-top') this.diveT = this.elapsed;
          if (r.tag === 'dive-bot' && this.elapsed - this.diveT < 6) { base += 250; name = 'DIVE'; this.stats.dives++; }
          this.award(f, base, name);
        }
      }
    }
    // slalom: close call on a pole
    for (const p of this.poles) {
      if (p.cool > 0 || f.pos.y < p.y0 || f.pos.y > p.y1 || f.speedH() < 6) continue;
      const d = Math.hypot(f.pos.x - p.x, f.pos.z - p.z);
      if (d > 0.9 && d < 2.4) { p.cool = 3; this.stats.close++; this.award(f, 60, 'CLOSE CALL'); }
    }
    // tricks (manual): accumulate rotation about the body pitch / roll axes
    if (f.manual && f.armed) {
      const rx = f.rates.x, rz = f.rates.z, big = Math.max(Math.abs(rx), Math.abs(rz)) > 1.2;
      this.trickT = big ? 0 : this.trickT + dt;
      if (this.trickT > 0.6) { this.flipAcc = 0; this.rollAcc = 0; }
      if (Math.abs(rx) > 1.2) this.flipAcc = Math.sign(rx) === Math.sign(this.flipAcc) || !this.flipAcc ? this.flipAcc + rx * dt : rx * dt;
      if (Math.abs(rz) > 1.2) this.rollAcc = Math.sign(rz) === Math.sign(this.rollAcc) || !this.rollAcc ? this.rollAcc + rz * dt : rz * dt;
      if (f.pos.y - env.world.groundBelow(f.pos) > 4) {
        if (Math.abs(this.flipAcc) > 5.6) { this.flipAcc = 0; this.stats.flips++; this.award(f, 150, 'FLIP'); }
        if (Math.abs(this.rollAcc) > 5.6) { this.rollAcc = 0; this.stats.rolls++; this.award(f, 120, 'ROLL'); }
      }
    }
    this.stats.best = Math.max(this.stats.best, this.score);
    this.prev.copy(f.pos);
    if (this.elapsed >= this.TIME && !this.friends) this.end(f, 'Time up');
  }
  private end(f: FlightModel, title: string) {
    this.finish(true, this.score, [['Score', String(this.score)], ['Rings', String(this.stats.rings)], ['Flips · rolls', `${this.stats.flips} · ${this.stats.rolls}`], ['Close calls · dives', `${this.stats.close} · ${this.stats.dives}`], ['Mode', f.manual ? 'Manual ×1.5' : 'Assisted (no tricks)']], title, false, f.drone.id);
  }
  onCrash(env: MissionEnv) { this.end(env.fm, 'Crashed · score banked'); }
  objective(env: MissionEnv): Objective {
    const left = Math.max(0, this.TIME - this.elapsed);
    const detail = this.msgT > 0 ? this.msg : `${this.chain > 1 ? '×' + this.mult(env.fm).toFixed(1) + ' combo · ' : ''}${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left${env.fm.manual ? ' · MANUAL ×1.5' : ' · tricks need Manual'}`;
    return { title: `SKYPARK ${this.score}`, detail, progress: this.flew ? this.elapsed / this.TIME : undefined };
  }
  target() { let b: Ring | null = null, d = 1e9; const at = this.prev; for (const r of this.rings) { if (r.cool > 0) continue; const k = r.pos.distanceTo(at); if (k < d) { d = k; b = r; } } return b?.pos ?? null; }
}

export function createMission(idx: number, route: Waypoint[]): Mission {
  switch (idx) {
    case 1: return new GateRun();
    case 2: return new PhotoHunt();
    case 3: return new LineOfSight();
    case 4: return new LastTen();
    case 5: return new MyRoute(route);
    case 6: return new Freestyle();
    default: return new FreeRide();
  }
}
