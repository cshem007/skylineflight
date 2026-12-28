import * as THREE from 'three';
import type { Objective } from '../../missions';
import type { Sticks } from '../../input';
import { run, size, infoOf, ScriptError, type Step, type Stmt } from '../code/script';
import { UNIT } from '../code/blocks';
import { number } from './rings';
import { RoomMission, glow, type RoomEnv } from './room';

// Mission: code a drone. The pilot is your program: it runs command by command and moves a point through the room; the drone follows it with its sticks.

/** Everything in centimetres, from the start: f = forward, r = to the right, h = height above the floor. take-off ends at 130. */
export interface Level { name: string; goal: string; tip: string; marks: { f: number; r: number; h: number }[]; land: { f: number; r: number } | { wall: [number, number] }; max: number; /** The start moves up to this much each run. */ shift?: number; start: string; }
export const HOVER = 130;
export const LEVELS: Level[] = [
  { name: 'The first flight', goal: 'Take off, fly to the yellow H, 450 cm straight ahead, and land on it.', tip: 'The map shows the room from above. One square is 50 cm.', marks: [], land: { f: 450, r: 0 }, max: 10, start: 'takeoff()\nforward(100)\nland()' },
  { name: 'Around the table', goal: 'Fly through balls 1, 2 and 3 and land where you started. Use 8 lines or fewer.', tip: 'Both halves of the way are the same. What repeats belongs in a loop.', marks: [{ f: 450, r: 0, h: 130 }, { f: 450, r: 200, h: 130 }, { f: 0, r: 200, h: 130 }], land: { f: 0, r: 0 }, max: 8, start: 'takeoff()\nforward(450)\nturn_right(90)\nland()' },
  { name: 'Climb the stairs', goal: 'Each ball is 100 cm further and 20 cm higher. Touch all four, then land on the H. 7 lines at most.', tip: 'Take-off ends 130 cm above the floor. Read the height next to each ball.', marks: [1, 2, 3, 4].map(i => ({ f: i * 100, r: 0, h: HOVER + i * 20 })), land: { f: 450, r: 0 }, max: 7, start: 'takeoff()\nland()' },
  { name: 'Stop before the wall', goal: 'Land in the yellow strip, 100 to 150 cm before the wall. The start moves every time, so a fixed distance won\'t work.', tip: 'front() measures how far the wall is, in cm. Fly small steps while it is far.', marks: [], land: { wall: [100, 150] }, max: 8, shift: 90, start: 'takeoff()\nland()' }
];
/** What the code screen shows about the last flight. */
export interface Report { ok: boolean; title: string; text: string; line: number | null; trace: [number, number][]; from: number; }
const CRUISE = 0.8, TURN = 1.6, HIT = 0.26, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class CodeMission extends RoomMission {
  readonly kind = 'code' as const; id: string; name = 'Code a drone'; objectives = ['Your program flies the drone.', 'Follow the goal on the code screen.'];
  next = 0; line = 0; report: Report | null = null; ended: (r: Report) => void = () => { /* set by the game */ };
  private steps: Iterator<Step, void, void>; private step: Step | null = null; private left = 0; private settle = 0; private over = false; private wait = 0; private off = 0; private t = 0; private began = false; private since = 0;
  private sp = new THREE.Vector3(); private spYaw = 0; private dir = new THREE.Vector3(); private trace: [number, number][] = []; private balls: THREE.Group[] = []; private wall = Infinity; private bad: { text: string; line: number | null } | null = null; readonly lines: number;
  private f: THREE.Vector3; private r: THREE.Vector3;
  /** start: on the floor under the drone. from: how far the start was moved, cm. ray: free distance from a point in a direction, metres. */
  constructor(public level: number, program: Stmt[], private text: string, room: string, private start: THREE.Vector3, yaw: number, private from: number, private ray: (p: THREE.Vector3, d: THREE.Vector3) => number) {
    super(); this.id = `academy-code-${room}-${level}`; this.lines = size(program); this.f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)); this.r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    this.steps = run(program, () => this.ray(this.sp, new THREE.Vector3(-Math.sin(this.spYaw), 0, -Math.cos(this.spYaw))) * 100);
    const L = LEVELS[level]; this.wall = this.ray(this.at(0, 0, HOVER), this.f) * 100;
    L.marks.forEach((m, i) => { const g = new THREE.Group(), n = number(i + 1); g.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), glow(0x3fd0ff)), new THREE.Mesh(new THREE.SphereGeometry(HIT, 20, 14), glow(0x3fd0ff, 0.12)), n); n.position.y = 0.4; g.position.copy(this.at(m.f, m.r, m.h)); this.group.add(g); this.balls.push(g); });
    const flat = (g: THREE.BufferGeometry, y: number, c: THREE.Material) => { const m = new THREE.Mesh(g, c); m.rotation.set(-Math.PI / 2, 0, 0); m.position.y = y; return m; }, pad = new THREE.Group();
    if ('wall' in L.land) { const [a, b] = L.land.wall; pad.add(flat(new THREE.PlaneGeometry(1.6, (b - a) / 100), 0.012, glow(0xffb020, 0.55))); pad.position.copy(this.at(this.wall - (a + b) / 2, 0, 0)); }
    else { pad.add(flat(new THREE.RingGeometry(0.3, 0.36, 40), 0.014, glow(0xffb020)), flat(new THREE.CircleGeometry(0.3, 40), 0.012, glow(0xffb020, 0.25)), ...[[-0.1, 0.05, 0.3], [0.1, 0.05, 0.3], [0, 0.16, 0.05]].map(([x, w, h]) => { const m = flat(new THREE.PlaneGeometry(w, h), 0.016, glow(0xffb020)); m.position.x = x; return m; })); pad.position.copy(this.at(L.land.f, L.land.r, 0)); }
    pad.rotation.y = yaw; this.group.add(pad); this.paint();
  }
  /** Centimetres from the unmoved start to a place in the world. */
  private at(f: number, r: number, h: number) { return this.start.clone().addScaledVector(this.f, (f - this.from) / 100).addScaledVector(this.r, r / 100).setY(this.start.y + h / 100); }
  private where(p: THREE.Vector3): [number, number] { const d = p.clone().sub(this.start); return [d.dot(this.f) * 100 + this.from, d.dot(this.r) * 100]; }
  private paint() { this.balls.forEach((b, i) => { const c = new THREE.Color(i < this.next ? 0x5be38c : i === this.next ? 0xffb020 : 0x3fd0ff).multiplyScalar(1.5); for (const k of [0, 1]) ((b.children[k] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(c); }); }
  setup(env: RoomEnv) { const i = env.fm.drone.modes.findIndex(m => m.id === 'N'); if (i >= 0) env.fm.modeIdx = i; this.sp.copy(env.fm.pos); this.spYaw = env.fm.yaw; }

  private fetch() {
    try { const n = this.steps.next(); this.step = n.done ? null : n.value; if (n.done) this.over = true; } catch (e) { if (!(e instanceof ScriptError)) throw e; this.bad = { text: e.message, line: e.line }; this.step = null; this.over = true; return; }
    const s = this.step; if (!s) return; this.line = s.line; this.began = false; this.wait = 0;
    const c = Math.cos(this.spYaw), n = Math.sin(this.spYaw); this.left = s.op.startsWith('turn') ? s.n * Math.PI / 180 : s.op === 'wait' ? s.n : s.n / 100;
    this.dir.set(0, 0, 0); if (s.op === 'forward') this.dir.set(-n, 0, -c); else if (s.op === 'back') this.dir.set(n, 0, c); else if (s.op === 'right') this.dir.set(c, 0, -n); else if (s.op === 'left') this.dir.set(-c, 0, n); else if (s.op === 'up') this.dir.set(0, 1, 0); else if (s.op === 'down') this.dir.set(0, -1, 0);
  }
  /** The next command; the drone comes to rest first, unless the same command just goes on. */
  private go() { const was = this.step?.op; this.fetch(); this.settle = this.step && this.step.op === was && was !== 'takeoff' ? 0 : 3; }
  /** The sticks, instead of your hands. */
  pilot(dt: number, env: RoomEnv): Sticks {
    const f = env.fm, out: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 }; if (this.done || f.phase === 'crashed') return out; this.t += dt;
    if (this.t < 0.7) return out; if (!this.step && !this.over) this.fetch();
    const ff = new THREE.Vector3(); let turn = 0; const s = this.step, flying = f.phase === 'flying';
    if (s && this.settle > 0) { this.settle -= dt; if (!flying || (this.sp.distanceTo(f.pos) < 0.05 && f.vel.length() < 0.12 && Math.abs(wrap(this.spYaw - f.yaw)) < 0.03)) this.settle = 0; }
    else if (s) {
      if (s.op === 'takeoff') {
        if (!this.began) { if (f.phase !== 'landed') this.stop('The drone is already flying, so it can\'t take off again.', s.line); this.began = true; f.arm(); }
        if (flying) { this.sp.copy(f.pos).setY(this.start.y + HOVER / 100); this.spYaw = f.yaw; this.go(); } else if ((this.wait += dt) > 8) this.stop('The drone can\'t take off here.', s.line);
      } else if (s.op === 'wait') { if ((this.left -= dt) <= 0) this.go(); }
      else if (f.phase === 'landed' && !(s.op === 'land' && this.began)) this.stop(`${s.op}: the drone is still on the ground. ${this.trace.length > 3 ? 'After land() it needs takeoff() again.' : 'Start with takeoff().'}`, s.line);
      else if (s.op === 'land') { if (!this.began) { this.began = true; f.phase = 'landing'; } if (f.phase === 'landed') { this.sp.copy(f.pos); this.go(); } else if ((this.wait += dt) > 12) this.stop('Something is under the drone, a chair or a table, so it can\'t land here.', s.line); }
      else if (s.op === 'turn_left' || s.op === 'turn_right') { const d = Math.min(this.left, TURN * dt), k = s.op === 'turn_left' ? 1 : -1; this.spYaw += k * d; this.left -= d; turn = k * TURN; if (this.left <= 1e-6) this.go(); }
      else {   // ease in and out at both ends, so that the drone does not swing past the point
        const v = Math.min(CRUISE, Math.sqrt(2 * 1.1 * Math.max(0.0004, this.left)) + 0.05), d = Math.min(this.left, v * dt); this.sp.addScaledVector(this.dir, d); this.left -= d; ff.copy(this.dir).multiplyScalar(v); if (this.left <= 1e-6) this.go();
      }
    }
    if (f.phase !== 'flying' || this.done) return out;
    const m = f.mode, e = this.sp.clone().sub(f.pos), vx = e.x * 2.4 + ff.x, vz = e.z * 2.4 + ff.z, c = Math.cos(f.yaw), n = Math.sin(f.yaw), k = (x: number, l = 1) => Math.max(-l, Math.min(l, x)), lim = 1.5 / m.vmax;
    const vy = e.y * 2.4 + ff.y; out.pitch = k((vx * -n + vz * -c) / m.vmax, lim); out.roll = k((vx * c + vz * -n) / m.vmax, lim); out.throttle = Math.max(-0.29, k(vy / (vy > 0 ? m.vUp : m.vDown), 0.8)); out.yaw = k(-(wrap(this.spYaw - f.yaw) * 4 + turn) / (m.yawRate * Math.PI / 180));
    this.off = Math.hypot(e.x, e.z) > 0.6 || Math.abs(e.y) > 0.5 ? this.off + dt : 0; if (this.off > 0.5) this.stop('Something is in the way, so the drone can\'t follow this command.', this.line);
    return out;
  }
  private stop(text: string, line: number | null) { this.bad ??= { text, line }; this.over = true; this.step = null; }
  update(dt: number, env: RoomEnv) {
    const f = env.fm; if (f.armed) this.elapsed += dt; if (this.done) return; const L = LEVELS[this.level]; this.balls.forEach((b, i) => b.scale.setScalar(i === this.next ? 1 + 0.08 * Math.sin(this.t * 5) : 1));
    if ((this.since += dt) > 0.08) { this.since = 0; const q = this.where(f.pos), l = this.trace[this.trace.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 4) this.trace.push(q); }
    const b = this.balls[this.next]; if (b && f.pos.distanceTo(b.position) < HIT) { this.next++; this.paint(); this.events.push('gate'); }
    if (this.elapsed > 150) this.stop('The program ran for more than two and a half minutes.', this.line);
    if (!this.over) return; if (this.bad) return this.end(false, this.bad.line ? `Stopped at line ${this.bad.line}` : 'Stopped', this.bad.text, this.bad.line);
    if (f.phase === 'takeoff' || f.phase === 'landing') return;
    const miss = this.balls.length - this.next, [x, y] = this.where(f.pos);
    if (f.phase !== 'landed') return this.end(false, 'Still in the air', 'The program is over, but the drone is still flying. End with land().', null);
    if (!this.trace.length || this.elapsed < 0.5) return this.end(false, 'Nothing happened', 'The program is empty. Start with takeoff().', null);
    if (miss) return this.end(false, `Ball ${this.next + 1} was missed`, `The drone passed ${this.next} of ${this.balls.length} balls. Look at its way on the map, and at the height of ball ${this.next + 1}.`, null);
    if ('wall' in L.land) { const d = this.wall - x, [a, c] = L.land.wall; if (d < a - 5 || d > c + 5) return this.end(false, 'Outside the strip', `It landed ${Math.round(d)} cm before the wall. It should be ${a} to ${c} cm.`, null); }
    else { const d = Math.hypot(x - L.land.f, y - L.land.r); if (d > 40) return this.end(false, 'Not on the H', `It landed ${Math.round(d)} cm away from the middle of the H.`, null); }
    if (this.lines > L.max) return this.end(false, 'It works, but it is long', `Your program has ${this.lines} lines, and ${L.max} are allowed. Put what repeats into a loop.`, null);
    this.end(true, 'Your program works', `${this.lines} lines, ${this.elapsed.toFixed(0)} seconds in the air.`, null);
  }
  onCrash() { this.end(false, 'Crashed', `The drone hit something at line ${this.line}.`, this.line || null); }
  private end(ok: boolean, title: string, text: string, line: number | null) {
    if (this.done) return; this.report = { ok, title, text, line, trace: this.trace, from: this.from };
    const rows: [string, string][] = [['Program', `${this.level + 1}: ${LEVELS[this.level].name}`]]; if (this.balls.length) rows.push(['Balls', `${this.next} / ${this.balls.length}`]); rows.push(['Lines', `${this.lines}, ${LEVELS[this.level].max} allowed`], ['In the air', `${this.elapsed.toFixed(1)} s`]);
    this.finish(ok, this.lines, rows, title, true, ''); if (this.result) { this.result.head = title; this.result.best = null; this.result.newBest = false; } this.ended(this.report);
  }
  /** The command being flown, the way you wrote it. */
  hint() { const s = this.step; if (this.done) return null; if (!s) return this.t < 0.8 ? 'Your program is starting' : null; const c = infoOf(s.op); return `Line ${s.line}:  ${(this.text.split('\n')[s.line - 1] ?? '').trim()}${c.unit && !new RegExp(`\\(\\s*${s.n}\\s*\\)`).test(this.text.split('\n')[s.line - 1] ?? '') ? `   (${+s.n.toFixed(1)}${UNIT[c.unit] === '°' ? '°' : ` ${UNIT[c.unit]}`})` : ''}`; }
  objective(): Objective { const L = LEVELS[this.level]; return { title: `PROGRAM ${this.level + 1} / ${LEVELS.length}`, detail: `${L.name}${this.balls.length ? ` · ball ${Math.min(this.next + 1, this.balls.length)} / ${this.balls.length}` : ''}` }; }
  target() { return this.balls[this.next]?.position ?? null; }
}
