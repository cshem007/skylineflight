import * as THREE from 'three';
import { Freestyle, type MissionEnv, type Objective } from '../missions';
import { PARK_TIME } from './party';
import { ScoreRun } from './score';

/** The Freestyle Skypark with your room: one park, everybody in it, points on the clock. A crash costs you the combo, not the game. */
export class ParkRun extends ScoreRun {
  name = 'Skypark'; objectives = ['Everybody in the same park. Rings, tunnels, dives and close calls score.', 'Flips and rolls only work in Manual, and Manual scores half as much again.', 'Chain moves within 5 seconds for a combo. Most points wins.'];
  protected readonly head = 'SKYPARK'; protected readonly time = PARK_TIME; private park = new Freestyle(true); private down = false;
  protected unit(n: number) { return `${n} points`; }
  setup(env: MissionEnv) { this.w = env.world; this.group.add(this.park.group); this.park.setup(env); }
  rows() { const h = this.w.home; return [[h.x, h.y, h.z, 0, 0, -1, 1]]; }
  update(dt: number, env: MissionEnv) {
    const c = this.party.clock(), f = env.fm; if (c === null || c < 0 || this.done) { this.park.dropCombo(f.pos); return; }
    this.elapsed = c; f.battery = 1; if (f.phase === 'crashed') { if (!this.down) { this.down = true; this.park.dropCombo(f.pos); } } else { this.down = false; this.park.update(dt, env); this.events.push(...this.park.events.splice(0)); this.party.points(this.park.points); }
    this.over(c);
  }
  moved(p: THREE.Vector3) { this.park.dropCombo(p); }
  /** Everybody has their own place on the deck. */
  spot(home: THREE.Vector3, homeYaw: number) { const a = this.slot * Math.PI / 4; return { p: home.clone().add(new THREE.Vector3(Math.sin(a) * 5, 0, Math.cos(a) * 5)), yaw: homeYaw, air: false }; }
  target() { return this.done ? null : this.park.target(); }
  banner() { return this.countdown() ?? (this.park.news || null); }
  objective(env: MissionEnv): Objective { const s = this.standing(); return this.line(`${this.points} points${s ? `. ${s}` : ''}${env.fm.manual ? '' : '. Flips need Manual'}`); }
  dispose() { this.park.dispose(); super.dispose(); }
}
