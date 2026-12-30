import * as THREE from 'three';
import type { Objective } from '../../missions';
import { RoomMission, clock, glow, type How, type RoomEnv } from './room';

// Mission 6: the learning room. One stick at a time, then two together, then a landing.
// Nothing here can be failed: after a crash you go on with the step you were at.

interface Step { name: string; say: string; /** Said when you are past the ring already. */ over?: string; ball?: THREE.Vector3; ring?: number; look?: THREE.Vector3; hold: number; land?: boolean; }

export class LearnMission extends RoomMission {
  readonly kind = 'learn' as const; id: string; name = 'Learn to fly';
  objectives = ['One stick at a time.', 'Fly to the yellow marker of each step.', 'A crash does not end the lesson.'];
  steps: Step[]; step = 0; crashes = 0; private held = 0; private t = 0;
  private ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), glow(0xffb020)); private halo = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), glow(0xffb020, 0.14)); private ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.02, 10, 48), glow(0xffb020));
  /** own: the balls of the free part. start: over the pad. side: how far the sideways steps go, left and right. */
  constructor(own: THREE.Vector3[], room: string, private start: THREE.Vector3, yaw: number, private floor: number, how: How, side: [number, number] = [1.1, 1.1]) {
    super(); this.id = `academy-learn-${room}`; this.ring.rotation.x = Math.PI / 2; this.halo.add(this.ball); this.group.add(this.halo, this.ring);
    const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), o = start.clone().setY(floor + 1.3), a = o.clone().addScaledVector(f, 2.4), go = (v: THREE.Vector3, k: number) => v.clone().addScaledVector(r, k);
    this.steps = [
      { name: 'Up', say: `${how('throttleUp')} to climb to the ring`, over: `Too high. ${how('throttleDown')} a moment, down to the ring`, ring: 1.9, hold: 0.5 },
      { name: 'Down', say: `${how('throttleDown')} to come down to the ring. Let go to hover`, over: `Too low. ${how('throttleUp')} a moment, up to the ring`, ring: 1.25, hold: 1 },
      { name: 'Turn left', say: `${how('yawLeft')} until you look at the ball`, look: go(o, -0.9), hold: 0.7 },
      { name: 'Turn right', say: `${how('yawRight')} until you look at the ball`, look: a, hold: 0.7 },
      { name: 'Forward', say: `${how('pitchFwd')} to fly to the ball. Let go early: it needs room to stop`, ball: a, hold: 0.5 },
      { name: 'Sideways, left', say: `${how('rollLeft')} to slide left. Do not turn`, ball: go(a, -side[0]), hold: 0.5 },
      { name: 'Sideways, right', say: `${how('rollRight')} to slide right. Do not turn`, ball: go(a, side[1]), hold: 0.5 },
      { name: 'Backward', say: `${how('pitchBack')}, and slide left, to back up to the ball`, ball: o, hold: 0.5 },
      ...own.map((p, i) => ({ name: `On your own ${i + 1} / ${own.length}`, say: 'Now use both sticks together: touch the ball', ball: p, hold: 0 })),
      { name: 'Land', say: `Fly back over the pad, then ${how('arm').replace('Press', 'press')}: it lands by itself`, ball: o, hold: 0, land: true }
    ];
    this.show();
  }
  private show() {
    const s = this.steps[this.step], b = s?.ball ?? s?.look; this.halo.visible = !!b && !s.land; if (b) this.halo.position.copy(b);
    this.ring.visible = !!s && (s.ring !== undefined || !!s.land); this.ring.position.set(this.start.x, this.floor + (s?.ring ?? 0.12), this.start.z);
  }
  setup(env: RoomEnv) { const i = env.fm.drone.modes.findIndex(m => m.id === 'N'); if (i >= 0) env.fm.modeIdx = i; }
  update(dt: number, env: RoomEnv) {
    const f = env.fm, s = this.steps[this.step]; this.t += dt; if (f.armed) this.elapsed += dt; if (!s) return;
    this.halo.scale.setScalar(1 + 0.08 * Math.sin(this.t * 5));
    let ok = false;
    if (s.land) ok = f.phase === 'landed' && Math.hypot(f.pos.x - this.start.x, f.pos.z - this.start.z) < 0.6;
    else if (f.phase !== 'flying') ok = false;
    else if (s.ring !== undefined) ok = Math.abs(f.pos.y - this.floor - s.ring) < 0.14;
    else if (s.look) { const h = f.heading() * Math.PI / 180, d = s.look.clone().sub(f.pos).setY(0).normalize(); ok = d.x * Math.sin(h) - d.z * Math.cos(h) > 0.98; }
    else ok = f.pos.distanceTo(s.ball!) < 0.34 && (!s.hold || f.vel.length() < 0.8);
    this.held = ok ? this.held + dt : 0;
    if (ok && this.held >= s.hold) { this.step++; this.held = 0; this.events.push('gate'); this.show(); }
    if (this.step >= this.steps.length) {
      const t = +this.elapsed.toFixed(2);
      this.finish(true, t, [['Steps', `${this.steps.length} / ${this.steps.length}`], ['Flying time', clock(t)], ['Crashes', this.crashes ? String(this.crashes) : 'none']], 'You can fly', true, f.drone.id); this.onDone?.(true, t, clock(t), true);
    }
  }
  onCrash() { this.crashes++; this.held = 0; }
  hint(env?: RoomEnv) {
    const s = this.steps[this.step]; if (!s) return null; const off = s.ring !== undefined && env ? env.fm.pos.y - this.floor - s.ring : 0;
    return Math.abs(off) < 0.14 && s.ring !== undefined && env?.fm.phase === 'flying' ? 'Good. Stay there' : s.over && (this.step ? -off : off) > 0.2 ? s.over : s.say;
  }
  objective(): Objective { const s = this.steps[this.step]; return { title: `LESSON ${Math.min(this.step + 1, this.steps.length)} / ${this.steps.length}`, detail: s?.name ?? 'Done', progress: s?.hold ? Math.min(1, this.held / s.hold) : this.step / this.steps.length }; }
  target() { const s = this.steps[this.step]; return s ? s.ball ?? s.look ?? null : null; }
}
