import * as THREE from 'three';
import type { Objective } from '../../missions';
import { RoomMission, type RoomEnv as Env } from './room';

// Mission 8: fly through the rings in order. Built on Upsyfly's Mission base (results, best times)
// and the same gate-crossing test as the city Gate run, but the course comes from building.json.

export interface RingDef { pos: THREE.Vector3; r: number; }
interface Ring extends RingDef { n: THREE.Vector3; mesh: THREE.Group; torus: THREE.Mesh; disc: THREE.Mesh; split?: number; }

const CYAN = 0x3fd0ff, AMBER = 0xffb020, GREEN = 0x5be38c;
const glow = (c: number, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), toneMapped: false, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
const TUBE = 0.02;      // the ring's own thickness; r is the free opening
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export function number(n: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#FFB020'; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
  g.font = '700 66px "JetBrains Mono", monospace'; g.fillStyle = '#04121a'; g.textAlign = 'center'; g.fillText(String(n), 64, 86);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, toneMapped: false })); s.scale.setScalar(0.18); return s;
}

export class RingsMission extends RoomMission {
  readonly kind = 'rings' as const;
  id = 'academy-rings'; name = 'Fly through rings';
  objectives = ['Fly through the rings in order.', 'The timer starts at take-off.', 'A crash ends the run.'];
  rings: Ring[] = []; next = 0;
  /** Rings passed near the middle. */ exact = 0;
  /** Your best run's time at each ring, to compare with. */ rival: number[] | null = null;
  private flash: { ring: Ring; t: number } | null = null;
  private prev = new THREE.Vector3();

  /** ground: the floor height under a ring (for its pole). */
  constructor(defs: RingDef[], room: string, private start: THREE.Vector3, private ground: number | ((x: number, z: number) => number)) { super(); this.id = `academy-rings-${room}-${Math.round(defs[0].r * 200)}`; this.build(defs); }

  private build(defs: RingDef[]) {
    defs.forEach((d, i) => {
      // each ring faces along the course: from the previous point toward the next one
      const before = i === 0 ? this.start : defs[i - 1].pos, after = defs[i + 1]?.pos ?? d.pos.clone().add(d.pos.clone().sub(before));
      const n = after.clone().sub(before).setY(0).normalize();
      const mesh = new THREE.Group(); mesh.position.copy(d.pos); mesh.lookAt(d.pos.clone().add(n));
      const torus = new THREE.Mesh(new THREE.TorusGeometry(d.r + TUBE, TUBE, 10, 56), glow(CYAN)); mesh.add(torus);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(d.r, 40), glow(AMBER, 0.12)); mesh.add(disc);
      const lab = number(i + 1); lab.position.set(0, d.r + 0.17, 0); mesh.add(lab);
      const h = d.pos.y - d.r - (typeof this.ground === 'number' ? this.ground : this.ground(d.pos.x, d.pos.z));
      if (h > 0.05) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, h), new THREE.MeshStandardMaterial({ color: 0x2a333d, metalness: 0.7, roughness: 0.4 })); pole.position.set(0, -d.r - h / 2, 0); pole.quaternion.copy(mesh.quaternion).invert(); pole.position.applyQuaternion(pole.quaternion); mesh.add(pole); }
      this.group.add(mesh); this.rings.push({ ...d, n, mesh, torus, disc });
    });
    this.paint();
  }
  private paint() {
    this.rings.forEach((g, i) => {
      const c = i < this.next ? GREEN : i === this.next ? AMBER : CYAN;
      (g.torus.material as THREE.MeshBasicMaterial).color.set(new THREE.Color(c).multiplyScalar(i === this.next ? 2 : i < this.next ? 0.8 : 1.1));
      (g.disc.material as THREE.MeshBasicMaterial).opacity = i === this.next ? 0.16 : 0;
    });
  }
  setup(env: Env) { this.prev.copy(env.fm.pos); }
  /** Through a ring: it lights up, and you hear and read how it went. off = distance from the middle. */
  private pass(g: Ring, off: number) {
    g.split = this.elapsed; const was = this.rival?.[this.next], d = was === undefined ? null : this.elapsed - was, exact = off < g.r * 0.35; if (exact) this.exact++; this.next++; this.paint(); this.flash = { ring: g, t: 0 }; this.events.push('gate');
    this.pop = d !== null ? { text: `${Math.abs(d).toFixed(1)} s ${d <= 0 ? 'ahead' : 'behind'}`, good: d <= 0 } : exact ? { text: 'Dead centre', good: true } : null;
  }
  /** Seconds at every ring, once the run is over. */
  get splits() { return this.rings.map(r => +(r.split ?? 0).toFixed(2)); }
  update(dt: number, env: Env) {
    const f = env.fm; if (f.armed) this.elapsed += dt;
    const g = this.rings[this.next];
    if (g) {
      const a = this.prev.clone().sub(g.pos).dot(g.n), b = f.pos.clone().sub(g.pos).dot(g.n);
      if (a < 0 && b >= 0) { const t = a / (a - b), hit = this.prev.clone().lerp(f.pos, t); if (hit.distanceTo(g.pos) < g.r) this.pass(g, hit.distanceTo(g.pos)); }
    }
    this.prev.copy(f.pos);
    if (this.next >= this.rings.length && this.rings.length && !this.done) {
      const t = +this.elapsed.toFixed(2);
      this.finish(true, t, [['Time', fmt(t)], ['Rings', `${this.rings.length} / ${this.rings.length}`], ['Dead centre', `${this.exact} / ${this.rings.length}`], ['Drone', f.drone.name]], 'Course complete', true, f.drone.id);
      this.onDone?.(true, t, fmt(t), true);
    }
    this.rings.forEach((r, i) => { if (i === this.next) r.torus.rotation.z += dt; });
    if (this.flash) { const f = this.flash, k = (f.t += dt) / 0.45, m = f.ring.disc.material as THREE.MeshBasicMaterial; m.color.set(GREEN); m.opacity = Math.max(0, 0.5 * (1 - k)); f.ring.torus.scale.setScalar(1 + 0.18 * Math.sin(Math.min(1, k) * Math.PI)); if (k >= 1) this.flash = null; }
  }
  onCrash(env: Env) {
    this.finish(false, 0, [['Reason', `Crashed before ring ${this.next + 1}`], ['Rings', `${this.next} / ${this.rings.length}`], ['Time', fmt(this.elapsed)]], 'Run over', true, env.fm.drone.id);
    this.onDone?.(false, 0, '', true);
  }
  objective(env: Env): Objective {
    const g = this.rings[this.next];
    return { title: `RING ${Math.min(this.next + 1, this.rings.length)} / ${this.rings.length}`, detail: g ? `${g.pos.distanceTo(env.fm.pos).toFixed(1)} m · ${fmt(this.elapsed)}` : fmt(this.elapsed) };
  }
  target() { return this.rings[this.next]?.pos ?? null; }
}
