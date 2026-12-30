import * as THREE from 'three';
import type { Objective } from '../../missions';
import { RoomMission, clock, facing, glow, type RoomEnv } from './room';

// Mission 1: avoid the lasers. Frames hang from the ceiling with beams between their posts, some of them moving.
// You pass the frames in order. A touch costs one of three shields; you get a second and a half to get clear.

const HALF = 0.72, LOW = 0.85, TOP = 2.3, SAFE = 1.5, SHIELDS = 3;
type Pt = [number, number];                                            // across the frame, height above the floor
type Beams = (t: number) => [Pt, Pt][];
const flat = (y: number): [Pt, Pt] => [[-HALF, y], [HALF, y]], up = (x: number): [Pt, Pt] => [[x, LOW], [x, TOP]], wave = (t: number, s: number) => Math.sin(t * 2 * Math.PI / s);
/** From easy to hard. The opening is never smaller than about 45 cm. */
const PATTERNS: Beams[] = [
  () => [flat(1.05), flat(2.05)],                                      // stay in the middle
  () => [up(-0.25), up(-0.5), flat(LOW + 0.05)],                       // keep right
  t => [flat(1.55 + 0.6 * wave(t, 5))],                                // one beam going up and down
  t => [up(0.6 * wave(t, 5.5))],                                       // one beam going left and right
  t => { const c = 1.55 + 0.32 * wave(t, 6); return [flat(c - 0.42), flat(c + 0.42)]; },      // a gap that moves
  t => { const c = 0.3 * wave(t, 6.5); return [up(c - 0.38), up(c + 0.38), flat(TOP - 0.05)]; }
];
interface Gate { pos: THREE.Vector3; n: THREE.Vector3; across: THREE.Vector3; beams: Beams; lines: THREE.Mesh[]; frame: THREE.MeshBasicMaterial; }

export class LasersMission extends RoomMission {
  readonly kind = 'lasers' as const; id: string; name = 'Avoid the lasers';
  objectives = ['Pass every laser gate in order.', 'A touch costs a shield. You have three.', 'A crash ends the run.'];
  gates: Gate[] = []; next = 0; shields = SHIELDS; private safe = 0; private t = 0; private prev = new THREE.Vector3();
  constructor(at: THREE.Vector3[], room: string, start: THREE.Vector3, private floor: number) {
    super(); this.id = `academy-lasers-${room}`;
    const ways = facing(at, start), post = new THREE.MeshStandardMaterial({ color: 0x20272f, metalness: 0.6, roughness: 0.4 });
    at.forEach((p, i) => {
      const n = ways[i], across = new THREE.Vector3(-n.z, 0, n.x), beams = PATTERNS[i % PATTERNS.length], g = new THREE.Group(), frame = glow(0x3fd0ff);
      g.position.set(p.x, floor, p.z); g.rotation.y = Math.atan2(-across.z, across.x);
      for (const x of [-HALF, HALF]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.6 - LOW, 0.05), post); m.position.set(x * 1.035, (2.6 + LOW) / 2, 0); g.add(m); const l = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.05, 0.054), frame); l.position.set(x * 1.035, LOW, 0); g.add(l); }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2.07, 0.03, 0.03), frame); bar.position.y = TOP + 0.04; g.add(bar);
      const lines = beams(0).map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 1, 6), glow(0xff2a2a)), halo = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 8), glow(0xff2a2a, 0.22)); m.add(halo); g.add(m); return m; });
      this.group.add(g); this.gates.push({ pos: new THREE.Vector3(p.x, floor + 1.55, p.z), n, across, beams, lines, frame });
    });
    this.pose(); this.paint();
  }
  private pose() {
    for (const g of this.gates) g.beams(this.t).forEach(([a, b], i) => { const m = g.lines[i], dx = b[0] - a[0], dy = b[1] - a[1]; m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); m.scale.set(1, Math.hypot(dx, dy), 1); m.rotation.z = Math.atan2(-dx, dy); });
  }
  private paint() { this.gates.forEach((g, i) => g.frame.color.set(i < this.next ? 0x5be38c : i === this.next ? 0xffb020 : 0x3fd0ff)); }
  /** Distance from a point to the nearest beam of gate g, `ahead` seconds from now. */
  gap(g: Gate, p: THREE.Vector3, ahead = 0) {
    const d = p.clone().sub(g.pos), x = d.dot(g.across), z = d.dot(g.n), y = p.y - this.floor; let best = Infinity;
    for (const [a, b] of g.beams(this.t + ahead)) { const ux = b[0] - a[0], uy = b[1] - a[1], k = THREE.MathUtils.clamp(((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy), 0, 1); best = Math.min(best, Math.hypot(x - a[0] - ux * k, y - a[1] - uy * k, z)); }
    return best;
  }
  setup(env: RoomEnv) { this.prev.copy(env.fm.pos); }
  update(dt: number, env: RoomEnv) {
    const f = env.fm; this.t += dt; this.pose(); if (f.armed) this.elapsed += dt; this.safe = Math.max(0, this.safe - dt);
    if (!this.safe && f.armed && this.gates.some(g => this.gap(g, f.pos) < f.drone.radius + 0.01)) {
      this.shields--; this.safe = SAFE; this.events.push('hit');
      if (this.shields <= 0) return this.lose('The alarm went off', f.drone.id);
    }
    const g = this.gates[this.next], a = this.prev.clone().sub(g.pos).dot(g.n), d = f.pos.clone().sub(g.pos), b = d.dot(g.n);
    if (a < 0 && b >= 0 && Math.abs(d.dot(g.across)) < HALF && Math.abs(f.pos.y - this.floor - (LOW + TOP) / 2) < (TOP - LOW) / 2) { this.next++; this.paint(); this.events.push('gate'); }
    this.prev.copy(f.pos);
    if (this.next >= this.gates.length) { const t = +(this.elapsed + (SHIELDS - this.shields) * 5).toFixed(2), hits = SHIELDS - this.shields; this.finish(true, t, [['Time', clock(this.elapsed)], ['Touches', hits ? `${hits}  (+${hits * 5} s)` : 'none'], ['Score', clock(t)], ['Drone', f.drone.name]], 'You got through', true, f.drone.id); this.onDone?.(true, t, clock(t), true); }
  }
  private lose(why: string, drone: string) { this.finish(false, 0, [['Reason', why], ['Gates', `${this.next} / ${this.gates.length}`], ['Time', clock(this.elapsed)]], 'Run over', true, drone); this.onDone?.(false, 0, '', true); }
  onCrash(env: RoomEnv) { this.lose('Crashed', env.fm.drone.id); }
  objective(): Objective { return { title: `LASER GATE ${Math.min(this.next + 1, this.gates.length)} / ${this.gates.length}`, detail: this.safe ? `Hit! Shields left: ${this.shields}` : `Shields: ${this.shields} · ${clock(this.elapsed)}`, progress: this.next / this.gates.length }; }
  hint() { return this.safe ? this.shields === 1 ? 'You touched a beam. One more touch sets off the alarm' : `You touched a beam. You can touch ${this.shields - 1} more` : !this.next ? 'Fly through the frame with the yellow lamps. Do not touch the red beams' : null; }
  target() { return this.gates[this.next]?.pos ?? null; }
}
