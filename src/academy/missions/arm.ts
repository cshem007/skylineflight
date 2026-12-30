import * as THREE from 'three';
import type { Objective } from '../../missions';
import { RoomMission, clock, glow, type RoomEnv } from './room';

// Missions 2 and 3: a small arm under the drone. It closes by itself when its tip touches a block, and opens by itself
// when the block hangs still over its place. V (keyboard) or Y (controller) lets go anywhere: the block then goes back.
// A second camera looks straight down, because the front camera cannot see the arm.

const ARM = 0.2, GRAB = 0.11, STILL = 0.4, WAIT = 0.35;
interface Slot { at: THREE.Vector3; /** How far off you may be, and how high above it the arm may open. */ tol: number; high: number; }
interface Thing { name: string; mesh: THREE.Object3D; size: THREE.Vector3; at: THREE.Vector3; home: THREE.Vector3; yaw: number; state: 'rest' | 'held' | 'fall' | 'done'; vy: number; back: number; to: Slot | null; }
/** Height of the furniture or floor under a point. */
export type Below = (x: number, y: number, z: number) => number;

abstract class ArmMission extends RoomMission {
  readonly down = true; readonly tilt = -28;
  things: Thing[] = []; held: Thing | null = null; private still = 0; private open = 1; private free = true; private yaw0 = 0;
  private arm = new THREE.Group(); private claws: THREE.Mesh[] = []; private spot: THREE.Mesh; private spotM = glow(0xffffff, 0.85);
  constructor(private below: Below) {
    super(); const m = new THREE.MeshBasicMaterial({ color: 0x2b343d }), tipM = new THREE.MeshBasicMaterial({ color: 0xff8a2a });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, ARM - 0.05, 8), m); rod.position.y = -(ARM - 0.05) / 2 - 0.02; this.arm.add(rod);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.045, 0.02), tipM); c.position.set(s * 0.03, -ARM + 0.02, 0); this.claws.push(c); this.arm.add(c); }
    this.spot = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.042, 28), this.spotM); this.spot.rotation.x = -Math.PI / 2; this.group.add(this.arm, this.spot);
  }
  protected add(name: string, x: number, z: number, top: number, size: [number, number, number], color: number) {
    const s = new THREE.Vector3(...size), at = new THREE.Vector3(x, this.below(x, top, z) + 0.002, z), mesh = block(s, color); this.group.add(mesh);
    const t: Thing = { name, mesh, size: s, at, home: at.clone(), yaw: 0, state: 'rest', vy: 0, back: 0, to: null }; mesh.position.copy(at); this.things.push(t); return t;
  }
  /** Where this block may be let go now; null when it cannot be placed yet. */
  protected abstract slot(t: Thing): Slot | null;
  /** A block reached its place. */
  protected abstract placed(t: Thing): void;
  protected abstract say(t: Thing): string;
  protected abstract finishRun(env: RoomEnv): void;
  /** Top of whatever is under a point: furniture, or another block. */
  private top(x: number, y: number, z: number, not: Thing | null, r: number) {
    let h = this.below(x, y, z); for (const t of this.things) if (t !== not && t.state !== 'held' && Math.abs(x - t.at.x) < t.size.x / 2 + r && Math.abs(z - t.at.z) < t.size.z / 2 + r && t.at.y + t.size.y < y + 0.08) h = Math.max(h, t.at.y + t.size.y); return h;
  }
  private letGo(to: Slot | null) { const t = this.held!; this.held = null; this.still = 0; this.free = false; t.vy = 0; t.to = to; t.back = 1.2; t.state = to ? 'done' : 'fall'; }
  /** Close to where the tip has to go, the drone moves slowly: on a keyboard every key is a full stick, and nobody holds still that way. */
  private steady(f: RoomEnv['fm'], tip: THREE.Vector3) {
    const h = this.held, to = h ? [this.slot(h)?.at] : this.things.filter(t => t.state === 'rest').map(t => t.at); let d = 9;
    for (const p of to) if (p && tip.y - p.y - (h?.size.y ?? 0) < 0.6) d = Math.min(d, Math.hypot(p.x - tip.x, p.z - tip.z));
    const v = Math.hypot(f.vel.x, f.vel.z), top = 0.3 + Math.max(0, d - 0.08) * 1.8; if (v > top) { f.vel.x *= top / v; f.vel.z *= top / v; }
  }
  update(dt: number, env: RoomEnv) {
    const f = env.fm; if (f.armed) this.elapsed += dt;
    // a drone with a load flies slowly
    const v = Math.hypot(f.vel.x, f.vel.z); if (!f.manual && v > 1.3) { f.vel.x *= 1.3 / v; f.vel.z *= 1.3 / v; } if (!f.manual && f.vel.y < -0.7) f.vel.y = -0.7;
    const yaw = -f.heading() * Math.PI / 180, tip = f.pos.clone(); tip.y -= ARM; if (!f.manual && f.phase === 'flying') this.steady(f, tip); this.arm.position.copy(f.pos); this.arm.rotation.y = yaw;
    const low = this.held ? tip.y - this.held.size.y : tip.y, under = this.top(tip.x, low + 0.02, tip.z, this.held, this.held ? 0.02 : 0);
    if (low < under && f.phase === 'flying') f.vel.y = Math.max(f.vel.y, (under - low) * 9);                 // what hangs under the drone cannot go through a table
    if (this.held) {
      const t = this.held; t.at.set(tip.x, tip.y - t.size.y, tip.z); t.yaw = yaw - this.yaw0; const s = this.slot(t), off = s ? Math.hypot(s.at.x - t.at.x, s.at.z - t.at.z) : 9, h = s ? t.at.y - s.at.y : 9;
      const on = !!s && off < s.tol && h < s.high && h > -0.08; this.still = on && f.vel.length() < STILL ? this.still + dt : 0; this.spotM.color.set(on || (s && off < s.tol) ? 0x5be38c : 0xffb020);
      if (this.still > WAIT) { this.letGo(s); this.events.push('gate'); } else if (env.drop) this.letGo(null);
    } else {
      const near = this.things.filter(t => t.state === 'rest').map(t => ({ t, d: Math.hypot(t.at.x - tip.x, t.at.z - tip.z), h: tip.y - t.at.y - t.size.y })).sort((a, b) => a.d - b.d)[0];
      if (!this.free && this.things.every(t => t.state !== 'rest' || t.at.distanceTo(tip) > 0.3)) this.free = true;
      this.spotM.color.set(near && near.d < GRAB ? 0x5be38c : 0xffffff);
      if (near && this.free && f.phase === 'flying' && near.d < GRAB && Math.abs(near.h) < 0.06) { this.held = near.t; near.t.state = 'held'; this.yaw0 = yaw - near.t.yaw; this.events.push('gate'); }
    }
    this.open += ((this.held ? 0 : 1) - this.open) * (1 - Math.exp(-dt * 14)); this.claws.forEach((c, i) => { c.position.x = (i ? 1 : -1) * (0.012 + 0.03 * this.open); });
    this.spot.position.set(tip.x, this.top(tip.x, low, tip.z, this.held, 0) + 0.012, tip.z);
    for (const t of this.things) {
      if (t.state === 'done' && t.to) { const k = 1 - Math.exp(-dt * 12); t.at.lerp(t.to.at, k); t.yaw += (Math.round(t.yaw / Math.PI) * Math.PI - t.yaw) * k; if (t.at.distanceTo(t.to.at) < 0.004) { t.at.copy(t.to.at); t.yaw = 0; t.to = null; this.placed(t); } }
      else if (t.state === 'fall') { const g = this.top(t.at.x, t.at.y + 0.02, t.at.z, t, 0); t.vy -= 9.8 * dt; t.at.y = Math.max(g, t.at.y + t.vy * dt); if (t.at.y <= g + 0.001 && (t.back -= dt) < 0) { t.at.copy(t.home); t.yaw = 0; t.state = 'rest'; } }
      t.mesh.position.copy(t.at); t.mesh.rotation.y = t.yaw;
    }
    if (this.things.every(t => t.state === 'done' && !t.to)) this.finishRun(env);
  }
  get count() { return this.things.filter(t => t.state === 'done').length; }
  onCrash(env: RoomEnv) { this.finish(false, 0, [['Reason', 'Crashed'], ['Blocks', `${this.count} / ${this.things.length}`], ['Time', clock(this.elapsed)]], 'Run over', true, env.fm.drone.id); this.onDone?.(false, 0, '', true); }
  hint(env: RoomEnv) {
    if (this.held) return this.say(this.held); const w = this.count < 1 ? this.wanted() : null, p = env.fm.pos;
    return !w ? null : Math.hypot(w.at.x - p.x, w.at.z - p.z) > 0.5 ? 'Fly to the marked block and stop over it. The small picture looks down' : 'Sink until the tip of the arm touches the block';
  }
  objective(): Objective { return { title: `BLOCK ${Math.min(this.count + 1, this.things.length)} / ${this.things.length}`, detail: `${this.held ? `Carrying: ${this.held.name}` : 'Arm open'} · ${clock(this.elapsed)}`, progress: this.held ? Math.min(1, this.still / WAIT) : this.count / this.things.length }; }
  target() { if (this.held) { const s = this.slot(this.held); return s ? s.at.clone().setY(s.at.y + this.held.size.y) : null; } const t = this.wanted(); return t ? t.at.clone().setY(t.at.y + t.size.y) : null; }
  protected wanted(): Thing | null { return this.things.find(t => t.state === 'rest') ?? null; }
}

/* ---------- mission 2: pick and place ---------- */
const PAINT = { red: 0xe8452f, blue: 0x2f7de8, yellow: 0xf2b51d }, NAMES = ['red', 'blue', 'yellow'] as const;
export class SortMission extends ArmMission {
  readonly kind = 'sort' as const; id: string; name = 'Pick and place';
  objectives = ['Grab a block with the arm under the drone.', 'Bring it to the box of the same colour.', 'A crash ends the run.'];
  private boxes = new Map<string, THREE.Vector3>();
  /** at: first the three boxes, then the blocks (they stand on the furniture that is there). */
  constructor(at: THREE.Vector3[], room: string, floor: number, below: Below) {
    super(below); this.id = `academy-sort-${room}`;
    NAMES.forEach((n, i) => { const p = at[i].clone().setY(below(at[i].x, floor + 1.4, at[i].z)); this.boxes.set(n, p); const b = box(PAINT[n]); b.position.copy(p); this.group.add(b); });
    at.slice(3).forEach((p, i) => { const n = NAMES[[0, 1, 2, 1, 0, 2][i % 6]]; this.add(n, p.x, p.z, floor + 1.4, [0.1, 0.1, 0.1], PAINT[n]); });
  }
  private over(t: Thing) { return [...this.boxes].find(([n, p]) => n !== t.name && Math.hypot(p.x - t.at.x, p.z - t.at.z) < 0.18); }
  protected slot(t: Thing): Slot { const b = this.boxes.get(t.name)!, n = this.things.filter(q => q.state === 'done' && q !== t && q.name === t.name).length; return { at: new THREE.Vector3(b.x + (n % 2 ? 0.07 : -0.07), b.y + 0.02, b.z + (n > 1 ? 0.07 : 0)), tol: 0.17, high: 0.5 }; }
  protected placed() { this.events.push('gate'); }
  protected say(t: Thing) { return this.over(t) ? `That is the ${this.over(t)![0]} box. This block is ${t.name}` : `Bring it to the ${t.name} box and hold still above it`; }
  protected finishRun(env: RoomEnv) { const t = +this.elapsed.toFixed(2); this.finish(true, t, [['Time', clock(t)], ['Blocks', `${this.things.length} / ${this.things.length}`], ['Drone', env.fm.drone.name]], 'Everything sorted', true, env.fm.drone.id); this.onDone?.(true, t, clock(t), true); }
}

/* ---------- mission 3: build ---------- */
interface Part { name: string; size: [number, number, number]; at: [number, number, number]; needs: number[]; color: number; }
/** A gate with a tower on top. at: the middle of its bottom, from the middle of the building site. */
const PLAN: Part[] = [
  { name: 'left pillar', size: [0.13, 0.3, 0.13], at: [-0.21, 0, 0], needs: [], color: 0x2f7de8 },
  { name: 'right pillar', size: [0.13, 0.3, 0.13], at: [0.21, 0, 0], needs: [], color: 0x2f7de8 },
  { name: 'beam', size: [0.6, 0.09, 0.13], at: [0, 0.3, 0], needs: [0, 1], color: 0xe8452f },
  { name: 'tower', size: [0.13, 0.2, 0.13], at: [0, 0.39, 0], needs: [2], color: 0xf4f1ea },
  { name: 'roof', size: [0.2, 0.07, 0.2], at: [0, 0.59, 0], needs: [3], color: 0xf2b51d }
];
export class BuildMission extends ArmMission {
  readonly kind = 'build' as const; id: string; name = 'Build with the drone';
  objectives = ['Build the gate from five blocks.', 'The shape in the air shows where the next block goes.', 'A crash ends the run.'];
  private site: THREE.Vector3; private ghosts: THREE.Mesh[] = [];
  /** at: first the building site, then where the five blocks lie. */
  constructor(at: THREE.Vector3[], room: string, floor: number, below: Below) {
    super(below); this.id = `academy-build-${room}`; this.site = at[0].clone().setY(below(at[0].x, floor + 1.4, at[0].z));
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.5), new THREE.MeshBasicMaterial({ color: 0x26323c })), line = new THREE.LineSegments(new THREE.EdgesGeometry(mat.geometry), new THREE.LineBasicMaterial({ color: 0x3fd0ff })); mat.rotation.x = -Math.PI / 2; mat.position.copy(this.site).y += 0.006; mat.add(line); this.group.add(mat);
    PLAN.forEach((p, i) => {
      this.add(p.name, at[i + 1].x, at[i + 1].z, floor + 1.4, p.size, p.color); const s = this.spotOf(i), m = glow(0x3fd0ff, 0.22), g = new THREE.Mesh(new THREE.BoxGeometry(...p.size), m); g.position.set(s.x, s.y + p.size[1] / 2, s.z); g.add(new THREE.LineSegments(new THREE.EdgesGeometry(g.geometry), new THREE.LineBasicMaterial({ color: 0x3fd0ff }))); this.ghosts.push(g); this.group.add(g);
    });
    this.show();
  }
  private spotOf(i: number) { const p = PLAN[i].at; return new THREE.Vector3(this.site.x + p[0], this.site.y + p[1], this.site.z + p[2]); }
  private ready(i: number) { return PLAN[i].needs.every(n => this.things[n].state === 'done'); }
  private show() { this.ghosts.forEach((g, i) => { g.visible = this.things[i].state !== 'done' && this.ready(i); }); }
  /** The two pillars are the same, so each fits in both places. */
  protected slot(t: Thing): Slot | null { const i = this.things.indexOf(t); return this.ready(i) ? { at: this.spotOf(i), tol: 0.1, high: 0.09 } : null; }
  protected placed() { this.show(); this.events.push('gate'); }
  protected say(t: Thing) { return this.slot(t) ? `Lower the ${t.name} into the blue shape and hold still` : `The ${t.name} comes later. Let go with V or Y, it goes back by itself`; }
  protected wanted() { return this.things.find((t, i) => t.state === 'rest' && this.ready(i)) ?? null; }
  protected finishRun(env: RoomEnv) { const t = +this.elapsed.toFixed(2); this.finish(true, t, [['Time', clock(t)], ['Blocks', `${PLAN.length} / ${PLAN.length}`], ['Drone', env.fm.drone.name]], 'It stands', true, env.fm.drone.id); this.onDone?.(true, t, clock(t), true); }
}

/** A foam block: light from above is painted on, because the school has no live light. */
function block(s: THREE.Vector3, color: number) {
  const m = (k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }), g = new THREE.BoxGeometry(s.x, s.y, s.z); g.translate(0, s.y / 2, 0); return new THREE.Mesh(g, [m(0.78), m(0.7), m(1), m(0.4), m(0.86), m(0.62)]);
}
/** An open box, 36 cm wide. */
function box(color: number) {
  const g = new THREE.Group(), W = 0.36, H = 0.16, T = 0.015, side = (k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }), add = (w: number, h: number, d: number, x: number, y: number, z: number, k: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), side(k)); o.position.set(x, y, z); g.add(o); };
  add(W, T, W, 0, T / 2, 0, 0.45); add(W, H, T, 0, H / 2, W / 2, 0.9); add(W, H, T, 0, H / 2, -W / 2, 0.7); add(T, H, W, W / 2, H / 2, 0, 0.8); add(T, H, W, -W / 2, H / 2, 0, 0.75); return g;
}
