import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { World } from '../world';
import type { FlightModel } from '../flight';
import { packPath, unpackPath } from '../duel';
import { fmt, GateRun, glow, type Gate, type MissionEnv, type Objective } from '../missions';
import courses from './courses.json';
import { courseKey, DRILL_DRONE, keep, skillOf, type Course, type Kind, type Run, type Skill } from './skills';

export const courseOf = (day: number) => (courses as unknown as Record<string, Course>)[courseKey(day)];
export const whole = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** Somebody to chase. */
export interface Rival { name: string; run: Run }
const HOLD = 2, BALL = 1.8, CALM = 0.9, PAD = 2.5, LOOK = Math.cos(THREE.MathUtils.degToRad(38));
const GREEN = 0x5be38c, AMBER = 0xffb020, CYAN = 0x3fd0ff;

/** Today's drill: one skill, the same course and drone for everybody. */
export class DailyDrill extends GateRun {
  id: string; name: string; objectives: string[]; readonly skill: Skill; readonly course: Course;
  windScale = 0; protected ghosts = false;
  /** The flight that was just finished. */ run: Run | null = null;
  private kinds: Kind[]; private held = 0; private note = ''; private noteT = 0; private beacon: THREE.Vector3 | null = null;
  /** What the coach looks at. */
  private slow = 0; private stops = 0; private near = 0; private settle: number[] = []; private climbed = 0; private need = 0; private off: number[] = []; private inView = 0; private lastY = 0; private miss = 0; private flown = false;
  protected get scoreId() { return `daily.${this.day}`; }
  constructor(readonly day: number, private rival: Rival | null) {
    super(); this.skill = skillOf(day); this.course = courseOf(day); this.kinds = this.course.kinds; this.id = `daily.${this.skill.id}`; this.name = this.skill.name;
    this.objectives = [this.skill.how, this.skill.why]; if (rival) this.objectives.push(`You chase ${rival.name}: ${fmt(rival.run.t)}.`);
  }
  setup(env: MissionEnv) {
    const w = env.world; try { for (const k of Object.keys(localStorage)) if (k.startsWith('skyline.best.') && k.includes('.daily.') && !k.includes(`.daily.${this.day}.`)) localStorage.removeItem(k); } catch { /* private window */ }
    this.course.rows.forEach((r, i) => { const p = new THREE.Vector3(r[0], r[1], r[2]), n = new THREE.Vector3(r[3], 0, r[4]).normalize(); this.gates.push(this.kinds[i] === 'ring' ? this.build(w, p, n, r[5]) : this.spot(p, n, this.kinds[i])); });
    for (const g of this.gates) if (g.pos.y - env.fm.home.y > 8) { g.bare = true; const pole = g.mesh.children[3] as THREE.Mesh | undefined; if (pole) { g.mesh.remove(pole); pole.geometry.dispose(); } }      // you climb towards a high ring: no post in that line
    this.plant(w, this.gates); this.prev.copy(env.fm.pos); this.lastY = env.fm.pos.y; this.paint(); this.medals = this.course.medals;
    let y = env.fm.home.y; for (const g of this.gates) { this.need += Math.max(0, g.pos.y - y); y = g.pos.y; }
    if (this.course.beacon) this.light(w, this.beacon = new THREE.Vector3(...this.course.beacon as [number, number, number]));
    if (this.rival) { this.versus = { name: this.rival.name, time: this.rival.run.t }; try { this.addGhost(DRILL_DRONE, unpackPath(this.rival.run.r), this.rival.run.s); } catch { /* a broken path: no ghost */ } }
  }
  /** A ball to stop in, or a circle to land on. */
  private spot(p: THREE.Vector3, n: THREE.Vector3, kind: Kind): Gate {
    const land = kind === 'land', r = land ? PAD : BALL, mesh = new THREE.Group(); mesh.position.copy(p);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, land ? 0.09 : 0.05, 10, 64), glow(CYAN)), disc = new THREE.Mesh(land ? new THREE.CircleGeometry(r, 48) : new THREE.SphereGeometry(r, 32, 20), glow(land ? GREEN : AMBER, 0.12)); (disc.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    ring.rotation.x = disc.rotation.x = -Math.PI / 2; mesh.add(ring, disc);
    if (land) { const dot = new THREE.Mesh(new THREE.CircleGeometry(0.35, 32), glow(GREEN)); dot.rotation.x = -Math.PI / 2; dot.position.y = 0.01; mesh.add(dot); }
    return { pos: p, n, mesh, ring, disc, r, bare: true };
  }
  private light(w: World, p: THREE.Vector3) {
    const g = w.groundAt(p.x, p.z), h = p.y - g, post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, h), new THREE.MeshStandardMaterial({ color: 0x2a333d, metalness: 0.7, roughness: 0.4 })), lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 32, 20), glow(0xffd23c));
    post.position.set(p.x, g + h / 2, p.z); lamp.position.copy(p); this.group.add(post, lamp); this.posts.push(w.addFixed(RAPIER.ColliderDesc.cylinder(h / 2, 0.2).setTranslation(p.x, g + h / 2, p.z)));
  }
  /** The clock keeps running if you land in the wrong place. */
  protected running(f: FlightModel) { return f.armed || this.flown; }
  protected paint() { super.paint(); this.gates.forEach((g, i) => { if (g.bare) { (g.disc.material as THREE.MeshBasicMaterial).opacity = i < this.next ? 0.05 : i === this.next ? 0.3 : 0.12; } }); }
  /** Does the camera point at the light? */
  private looking(f: FlightModel) { const b = this.beacon; if (!b) return true; const x = b.x - f.pos.x, z = b.z - f.pos.z, l = Math.hypot(x, z) || 1; return (-Math.sin(f.yaw) * x - Math.cos(f.yaw) * z) / l > LOOK; }
  private tell(t: string) { this.note = t; this.noteT = 2.5; }
  update(dt: number, env: MissionEnv) {
    const f = env.fm, v = f.vel.length(); this.noteT = Math.max(0, this.noteT - dt);
    if (f.phase === 'flying') this.flown = true;
    if (this.flown) {
      if (this.looking(f)) this.inView += dt; const up = f.pos.y - this.lastY; if (up > 0) this.climbed += up;
      if (this.next > 0 && v < 1.5) { this.slow += dt; if (this.slow > 0.4 && this.slow - dt <= 0.4) this.stops++; } else this.slow = 0;
    }
    this.lastY = f.pos.y; super.update(dt, env);
  }
  protected pass(dt: number, f: FlightModel) {
    const g = this.gates[this.next], k = this.kinds[this.next]; if (!g) return;
    const d = g.pos.distanceTo(f.pos);
    if (k === 'hold') {
      if (d < 4) this.near += dt; const good = d < BALL && f.vel.length() < CALM; this.held = good ? this.held + dt : 0;
      (g.disc.material as THREE.MeshBasicMaterial).color.set(good ? GREEN : AMBER).multiplyScalar(1.5); (g.disc.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.35 * this.held / HOLD;
      if (this.held >= HOLD) { this.settle.push(this.near - HOLD); this.near = this.held = 0; this.got(g); } this.prev.copy(f.pos);
    } else if (k === 'land') {
      if (f.phase === 'landed' && this.flown) { const m = Math.hypot(f.pos.x - g.pos.x, f.pos.z - g.pos.z); if (m < PAD) { this.miss = m; this.got(g); } else this.tell(`${m.toFixed(0)} m away. Take off and try again`); } this.prev.copy(f.pos);
    } else if (this.beacon) {      // anywhere inside the ring, as long as the light is in the picture
      if (d < g.r) { if (this.looking(f)) this.got(g); else this.tell('Turn the camera to the yellow light'); } this.prev.copy(f.pos);
    } else { const n = this.next; super.pass(dt, f); if (this.next > n) { const a = f.pos.clone().sub(g.pos); this.off.push(a.addScaledVector(g.n, -a.dot(g.n)).length()); } }
  }
  /** One sentence about this flight, from what it measured. */
  private coach(): string {
    const id = this.skill.id, n = (v: number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1), left = this.gates[this.next];
    if (id === 'film' && left && this.inView < this.elapsed * 0.6) return 'Turn towards the light first, then slide sideways.';
    if (id === 'turns') return this.stops ? `You almost stopped ${this.stops === 1 ? 'once' : `${this.stops} times`}. Start the next turn before you reach the ring.` : 'You never stopped. Now carry more speed.';
    if (id === 'hold') { const s = n(this.settle); return s > 2.5 ? `You needed ${s.toFixed(1)} s to settle. Let go of the sticks a bit earlier, it brakes by itself.` : 'Quick, clean stops. Now fly faster in between.'; }
    if (id === 'height') { const x = this.climbed - this.need; return x > 8 ? `You climbed ${Math.round(x)} m more than needed. Ease off before you reach the height.` : 'Very little wasted height. Now add speed.'; }
    if (id === 'land') return this.miss > 0.8 ? `${this.miss.toFixed(1)} m from the middle. Stop above the circle first, then come down.` : `${this.miss.toFixed(1)} m from the middle. That fits on a doormat.`;
    if (id === 'film') return `The light was in the picture ${Math.round(100 * this.inView / Math.max(this.elapsed, 1))} % of the time. ${this.inView < this.elapsed * 0.85 ? 'Use a little turn all the time instead of a lot now and then.' : 'That would make a good shot.'}`;
    if (id === 'gaps') { const o = n(this.off); return o > 0.5 ? `On average ${o.toFixed(1)} m from the middle. Line up from further away.` : 'Close to the middle every time. Now go faster.'; }
    return this.weak() || 'A complete flight. Now make it smoother.';
  }
  /** Where the most time went, against the pilot you chased. */
  private weak(): string {
    const r = this.rival?.run.s; if (!r) return ''; let at = -1, most = 0.7; this.gates.forEach((g, i) => { const a = (g.split ?? 0) - (i ? this.gates[i - 1].split ?? 0 : 0) - (r[i] - (i ? r[i - 1] : 0)); if (a > most) { most = a; at = i; } });
    return at < 0 ? '' : `Most time lost on the way to ${this.kinds[at] === 'land' ? 'the landing' : `number ${at + 1}`}: ${most.toFixed(1)} s.`;
  }
  protected complete(f: FlightModel) {
    const t = +this.elapsed.toFixed(2); this.finish(true, t, [['Time', fmt(t)], ['Medal times', this.medals!.map(whole).join(' · ')]], 'Drill done', true, f.drone.id);
    this.run = { t, s: this.gates.map(g => +(g.split ?? 0).toFixed(2)), r: packPath(this.rec) }; const best = keep(this.day, this.run, this.result!.medal ?? null); this.result!.newBest = best;
    const v = this.versus; if (v) this.result!.rows.splice(1, 0, [v.name, `${fmt(v.time)} · you ${t < v.time ? '−' : '+'}${Math.abs(t - v.time).toFixed(2)} s`]);
    this.result!.tip = [this.coach(), this.skill.id === 'all' ? '' : this.weak()].filter(Boolean).join(' ');
  }
  onCrash(env: MissionEnv) { this.finish(false, 0, [['Reached', `${this.next} of ${this.gates.length}`], ['Time', fmt(this.elapsed)]], 'Crashed', true, env.fm.drone.id); this.result!.tip = this.next ? 'Slower wins here: a crash costs the whole run.' : this.skill.how; }
  objective(env: MissionEnv): Objective {
    const k = this.kinds[this.next], g = this.gates[this.next], n = `${Math.min(this.next + 1, this.gates.length)} / ${this.gates.length}`; if (!g) return { title: this.name.toUpperCase(), detail: fmt(this.elapsed) };
    const say = this.noteT > 0 ? this.note : k === 'hold' && this.held > 0 ? `Hold still ${(HOLD - this.held).toFixed(1)}` : k === 'land' ? 'Land on the green circle' : this.beacon && !this.looking(env.fm) ? 'Turn to the yellow light' : `${Math.round(g.pos.distanceTo(env.fm.pos))} m`;
    return { title: `${this.name.toUpperCase()} ${n}`, detail: `${say} · ${fmt(this.elapsed)}${this.deltaT > 0 ? ' · ' + this.delta : ''}` };
  }
}

/** Is this really a flight through this course in this time? Every device checks every entry on the board by itself. */
export function genuine(day: number, run: Run, home: THREE.Vector3): boolean {
  try {
    const c = courseOf(day), { t, s: split } = run, s = unpackPath(run.r), n = s.length / 7, at = (sec: number) => { const i = Math.max(0, Math.min(n - 1, Math.round(sec * 10))) * 7; return new THREE.Vector3(s[i], s[i + 1], s[i + 2]); };
    if (!(t > 5 && t < 300) || Math.abs(n / 10 - t) > 1 || split.length !== c.rows.length || !split.every((v, i) => v > (i ? split[i - 1] : 0) && v <= t + 0.05) || at(0).distanceTo(home) > 3) return false;
    for (let i = 7; i < s.length; i += 7) if (!(Math.hypot(s[i] - s[i - 7], s[i + 1] - s[i - 6], s[i + 2] - s[i - 5]) < 3.6)) return false;      // 36 m/s: nothing here flies faster
    return c.rows.every((r, i) => { const p = new THREE.Vector3(r[0], r[1], r[2]), k = c.kinds[i], reach = (k === 'ring' ? r[5] : k === 'hold' ? BALL : PAD) + 1; return [0, -0.1, 0.1].some(o => at(split[i] + o).distanceTo(p) < reach) && (k !== 'hold' || at(split[i] - 1.5).distanceTo(p) < reach); });
  } catch { return false; }
}
