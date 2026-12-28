import * as THREE from 'three';
import type { Objective } from '../../missions';
import { RoomMission, glow, type RoomEnv } from './room';

// Mission 5: the impressive shot. Film the golden drone in one full circle around it, the classic orbit.
// The camera starts by itself when the statue is in the frame. Scored on framing, smooth sticks and an even distance.

const FULL = 360, NEAR = 0.8, FAR = 2.6, PASS = 60, CUT = 1, TOP = 1.5;
export class ShotMission extends RoomMission {
  readonly kind = 'shot' as const; id: string; name = 'The impressive shot';
  objectives = ['Fly one full circle around the golden drone.', 'Keep it in the middle of the picture.', 'Smooth and slow looks best. 60 points to pass.'];
  at: THREE.Vector3; swept = 0; rec = false; takes = 0;
  /** Set when this frame is the best picture so far; the game then saves it. */
  snap = false; private best = 0; private lost = 0; private t = 0; private n = 0; private frameSum = 0; private rough = 0; private dist = 0; private dist2 = 0; private wAvg = 0; private lastB = 0; private lastY = 0; private why = '';
  private dots: THREE.MeshBasicMaterial[] = []; private statue: THREE.Object3D;
  constructor(at: THREE.Vector3, room: string, drone: THREE.Object3D) {
    super(); this.id = `academy-shot-${room}`; this.at = at.clone().setY(at.y + TOP); this.statue = drone;
    const dark = new THREE.MeshBasicMaterial({ color: 0x1b242c }), side = new THREE.MeshBasicMaterial({ color: 0x26323c }), add = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], y: number) => { const o = new THREE.Mesh(g, m); o.position.set(at.x, at.y + y, at.z); this.group.add(o); return o; };
    add(new THREE.BoxGeometry(0.4, 0.06, 0.4), dark, 0.03); add(new THREE.BoxGeometry(0.2, 1.2, 0.2), [side, side, dark, dark, dark, dark], 0.66); add(new THREE.BoxGeometry(0.26, 0.05, 0.26), dark, 1.28); add(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), dark, 1.4);
    const gold = new THREE.MeshStandardMaterial({ color: 0xffb52e, metalness: 0.35, roughness: 0.35, emissive: 0x6a3d00 }), box = new THREE.Box3().setFromObject(drone), size = box.getSize(new THREE.Vector3()), k = 0.62 / Math.max(size.x, size.z); drone.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = gold; });
    drone.scale.multiplyScalar(k); drone.position.copy(this.at); this.group.add(drone);
    // a dial on the floor shows how much of the circle is filmed
    for (let i = 0; i < 36; i++) { const m = glow(0x3fd0ff, 0.35), d = new THREE.Mesh(new THREE.CircleGeometry(0.022, 10), m), a = i / 36 * Math.PI * 2; d.rotation.x = -Math.PI / 2; d.position.set(at.x + Math.sin(a) * 0.42, at.y + 0.03, at.z + Math.cos(a) * 0.42); this.dots.push(m); this.group.add(d); }
  }
  private restart(why: string) { if (this.rec && this.swept > 20) { this.why = why; this.events.push('hit'); } this.rec = false; this.swept = 0; this.n = this.frameSum = this.rough = this.dist = this.dist2 = this.best = 0; }
  update(dt: number, env: RoomEnv) {
    const f = env.fm, cam = env.cam!; this.t += dt; this.statue.rotation.y += dt * 0.5; if (f.armed) this.elapsed += dt;
    const dx = f.pos.x - this.at.x, dz = f.pos.z - this.at.z, d = Math.hypot(dx, dz); this.snap = false;
    if (d < 0.3 + f.drone.radius && f.pos.y < this.at.y + 0.15) { f.crash(); this.onCrash(env); this.events.push('hit'); return; }
    const v = this.at.clone().project(cam), off = v.z > 1 ? 9 : Math.hypot(v.x, v.y), quality = THREE.MathUtils.clamp(1.15 - off * 1.15, 0, 1), good = f.phase === 'flying' && off < 0.9 && d > NEAR && d < FAR;
    const b = Math.atan2(dx, dz), yaw = f.heading();
    if (!this.rec) { if (good && off < 0.45) { this.rec = true; this.takes++; this.lost = 0; this.why = ''; this.lastB = b; this.lastY = yaw; this.wAvg = 0; } }
    else {
      this.lost = good ? 0 : this.lost + dt; if (this.lost > CUT) { this.restart(d >= FAR ? 'Too far away' : d <= NEAR ? 'Too close' : 'It left the picture'); }
      else {
        const s = Math.atan2(Math.sin(b - this.lastB), Math.cos(b - this.lastB)) * 180 / Math.PI; this.swept += s; this.lastB = b;
        const w = (((yaw - this.lastY + 540) % 360) - 180) / Math.max(dt, 1e-3); this.lastY = yaw; this.rough += Math.abs(w - this.wAvg) * dt; this.wAvg += (w - this.wAvg) * (1 - Math.exp(-dt * 2));
        this.n += dt; this.frameSum += quality * dt; this.dist += d * dt; this.dist2 += d * d * dt;
        const q = quality * THREE.MathUtils.clamp(1.7 - d * 0.5, 0, 1); if (Math.abs(this.swept) > 40 && quality > 0.6 && q > this.best + 0.03) { this.best = q; this.snap = true; }
      }
    }
    const done = Math.abs(this.swept) / FULL; this.dots.forEach((m, i) => { m.opacity = i / 36 < done ? 1 : 0.3; m.color.set(i / 36 < done ? 0x5be38c : 0x3fd0ff); });
    if (done >= 1) {
      const p = this.points(), ok = p.all >= PASS;
      this.finish(ok, p.all, [['Points', `${p.all} / 100`], ['In the middle', `${p.framing}`], ['Smooth', `${p.smooth}`], ['Even distance', `${p.even}`], ['Length', `${this.n.toFixed(0)} s`]], ok ? 'What a shot' : 'Try another take', false, f.drone.id); this.onDone?.(ok, p.all, `${p.all} points`, false);
    }
  }
  /** Points so far, 0 to 100. */
  points() {
    if (!this.n) return { all: 0, framing: 0, smooth: 0, even: 0 };
    const mean = this.dist / this.n, sd = Math.sqrt(Math.max(0, this.dist2 / this.n - mean * mean)), pc = (v: number) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 100), framing = pc(this.frameSum / this.n), smooth = pc(1.1 - this.rough / this.n / 90), even = pc(1.1 - sd / 0.7);
    return { framing, smooth, even, all: Math.round(framing * 0.5 + smooth * 0.3 + even * 0.2) };
  }
  onCrash(env: RoomEnv) { this.finish(false, 0, [['Reason', 'Crashed'], ['Filmed', `${Math.min(FULL, Math.round(Math.abs(this.swept)))}° of 360°`]], 'Run over', false, env.fm.drone.id); this.onDone?.(false, 0, '', false); }
  hint() { return this.rec ? (Math.abs(this.swept) < 25 ? 'Recording. Slide sideways and turn the other way to circle around it' : null) : this.why ? `Cut! ${this.why}. Look at the golden drone to start again` : 'Look at the golden drone from 1 to 2 metres away'; }
  objective(): Objective { if (!this.rec) return { title: 'READY TO FILM', detail: `Take ${this.takes + 1}`, progress: 0 }; const p = this.points(); return { title: `● REC ${Math.min(FULL, Math.round(Math.abs(this.swept)))}° / 360°`, detail: `Middle ${p.framing} · Smooth ${p.smooth} · Distance ${p.even}`, progress: Math.min(1, Math.abs(this.swept) / FULL) }; }
  target() { return this.rec ? null : this.at; }
}
