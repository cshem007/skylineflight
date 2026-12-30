import { settings } from './settings';
import { GateRun, fmt, type MissionEnv, type Objective } from './missions';

/** What your hands do, in the words of the thing you hold. */
export interface Words { up: string; turn: string; go: string; arm: string; land: string }
export const LESSON = 7;      // its number in createMission(); not in the mission list, it has its own button

/** One minute, one thing at a time. The next step comes only when this one is done, and a crash costs nothing. */
export class FirstFlight extends GateRun {
  id = 'first'; name = 'First flight'; objectives = ['About one minute. One thing at a time.', 'You cannot fail this.'];
  windScale = 0.2; protected ghosts = false;
  /** Crashed: the drone simply comes back. */ readonly gentle = true;
  step = 0; private hold = 0; private turned = 0; private yaw = 0; private falls = 0; private praise = 0; private flown = 0;
  protected get scoreId() { return 'first'; }
  constructor(private words: () => Words) { super(); }
  setup(env: MissionEnv) { super.setup(env); this.replace(env.world, this.rows().slice(0, 3)); this.medals = null; this.show(false); this.yaw = env.fm.yaw; }
  private show(on: boolean) { this.gates.forEach(g => { g.mesh.visible = on; }); }
  get rings() { return this.step === 4; }
  coach(): { n: number; of: number; text: string; why: string; good: boolean } {
    const w = this.words(), left = this.gates.length - this.next, T: [string, string][] = [
      [w.arm, 'It lifts off by itself and waits for you.'],
      [`${w.up} to climb`, 'Go as high as a house.'],
      ['Now let go of everything', 'It stops and hangs still. If you ever panic, do this.'],
      [`${w.turn} to turn around`, 'Look at the city. Only the nose turns, the drone stays put.'],
      [`${w.go} to fly through the ${left === 1 ? 'last ring' : left === 3 ? 'yellow ring' : 'next ring'}`, 'The arrow shows the way. Turn towards it, then go. Slow is fine.'],
      [w.land, 'It comes down by itself. You only watch.']];
    const [text, why] = T[Math.min(this.step, 5)]; return { n: this.step + 1, of: 6, text, why, good: this.praise > 0 };
  }
  private next_() { this.step++; this.hold = 0; this.turned = 0; this.praise = 1; this.events.push('gate'); if (this.step === 4) this.show(true); }
  update(dt: number, env: MissionEnv) {
    const f = env.fm, high = f.pos.y - f.home.y, still = f.vel.length() < 0.7; this.praise = Math.max(0, this.praise - dt); if (f.armed) { this.elapsed += dt; this.flown += f.vel.length() * dt; }
    const d = Math.atan2(Math.sin(f.yaw - this.yaw), Math.cos(f.yaw - this.yaw)); this.yaw = f.yaw;
    if (this.step === 0) { if (f.armed && f.phase === 'flying' && high > 0.8) this.next_(); }
    else if (this.step === 1) { if (high > 6) this.next_(); }
    else if (this.step === 2) { this.hold = still && f.armed ? this.hold + dt : 0; if (this.hold > 1.6) this.next_(); }
    else if (this.step === 3) { this.turned += Math.abs(d); if (this.turned > 1.6) this.next_(); }
    if (this.step === 4) { this.pass(dt, f); if (this.next >= this.gates.length) this.next_(); } else this.prev.copy(f.pos);
    if (this.step === 5 && f.phase === 'landed' && this.praise <= 0) { settings.set('easy', false); /* they know the real sticks now */ this.finish(true, 1, [['Time', fmt(this.elapsed)], ['Flown', `${Math.round(this.flown)} m`], ['Crashes', this.falls ? `${this.falls}. Everybody does` : 'None']], 'You can fly'); }
  }
  onCrash() { this.falls++; }
  objective(): Objective { return { title: `STEP ${Math.min(this.step + 1, 6)} OF 6`, detail: this.rings ? `${this.next} of ${this.gates.length} rings` : 'First flight' }; }
  target() { return this.rings ? super.target() : null; }
}
