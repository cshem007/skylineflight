import * as THREE from 'three';
import type { Objective } from '../../missions';
import { dark } from '../building/dark';
import { RoomMission, clock, type RoomEnv } from './room';

// Mission 11: search and rescue in the dark. Three people sit somewhere in the room. A detector says how close you
// are; hold the lamp on someone for two seconds to report them. Then land where you started.

const PEOPLE = 3, HOLD = 2, REACH = 1.9;
interface Person { pos: THREE.Vector3; mesh: THREE.Group; skin: THREE.MeshBasicMaterial; held: number; found: boolean; }

export class RescueMission extends RoomMission {
  readonly kind = 'rescue' as const; readonly dark = true; id: string; name = 'Search and rescue';
  objectives = ['Find 3 people in the dark.', 'Hold the light on each one for 2 seconds.', 'Land where you started. A crash ends the run.'];
  people: Person[] = []; private signal = 0; private tip = ''; private ping = 0;
  /** spots: where people can sit (on the floor) and the way they look. */
  constructor(spots: { at: THREE.Vector3; yaw: number }[], room: string, private start: THREE.Vector3, private clearLine: (a: THREE.Vector3, b: THREE.Vector3) => boolean) {
    super(); this.id = `academy-rescue-${room}`;
    const l = [...spots]; while (l.length > PEOPLE) l.splice(Math.floor(Math.random() * l.length), 1);
    for (const s of l) { const skin = dark.patch(new THREE.MeshBasicMaterial({ color: 0xe8532f, vertexColors: true })) as THREE.MeshBasicMaterial, mesh = sitting(skin); mesh.position.copy(s.at); mesh.rotation.y = s.yaw; this.group.add(mesh); this.people.push({ pos: s.at.clone().add(new THREE.Vector3(0, 0.6, 0)), mesh, skin, held: 0, found: false }); }
  }
  get found() { return this.people.filter(p => p.found).length; }
  update(dt: number, env: RoomEnv) {
    const f = env.fm; if (f.armed) this.elapsed += dt;
    const left = this.people.filter(p => !p.found);
    if (!left.length) { if (f.phase === 'landed' && Math.hypot(f.pos.x - this.start.x, f.pos.z - this.start.z) < 1) { const t = +this.elapsed.toFixed(2); this.finish(true, t, [['Time', clock(t)], ['People found', `${PEOPLE} / ${PEOPLE}`], ['Drone', f.drone.name]], 'Everybody is safe', true, f.drone.id); this.onDone?.(true, t, clock(t), true); } return; }
    const near = Math.min(...left.map(p => p.pos.distanceTo(f.pos))); this.signal = THREE.MathUtils.clamp(1 - (near - 1) / 6, 0, 1);
    this.ping -= dt; if (f.armed && this.ping <= 0) { this.ping = 0.35 + (1 - this.signal) * 2.2; this.events.push('ping'); }
    const h = f.heading() * Math.PI / 180, look = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h));
    this.tip = ''; let tipD = REACH + 0.3;
    for (const p of left) {
      const d = p.pos.clone().sub(f.pos), flat = d.clone().setY(0).normalize(), on = d.length() < REACH && flat.dot(look) > 0.86 && this.clearLine(f.pos, p.pos);
      // within reach but not in the light: say what to do, the picture is dark and the person may be outside it
      if (d.length() < tipD) { tipD = d.length(); const side = look.x * flat.z - look.z * flat.x; this.tip = on ? '' : Math.hypot(d.x, d.z) < 0.6 ? 'Right under you. Fly back a little' : flat.dot(look) <= 0.86 ? `Right here. Turn ${side > 0 ? 'right' : 'left'}` : d.length() >= REACH ? 'Right here. Come a little closer' : 'Something is in the way. Go around it'; }
      p.held = on ? p.held + dt : Math.max(0, p.held - dt); p.skin.color.set(on ? 0xffc36b : 0xe8532f);
      if (p.held >= HOLD) { p.found = true; p.skin.color.set(0x5be38c); this.events.push('gate'); }
    }
  }
  onCrash(env: RoomEnv) { this.finish(false, 0, [['Reason', 'Crashed'], ['People found', `${this.found} / ${PEOPLE}`], ['Time', clock(this.elapsed)]], 'Run over', true, env.fm.drone.id); this.onDone?.(false, 0, '', true); }
  objective(): Objective {
    if (this.found >= PEOPLE) return { title: 'EVERYBODY FOUND', detail: `Land where you started · ${clock(this.elapsed)}`, progress: 1 };
    const h = Math.max(...this.people.map(p => p.found ? 0 : p.held)), w = this.signal > 0.8 ? 'very close' : this.signal > 0.55 ? 'close' : this.signal > 0.3 ? 'far' : 'very far';
    return { title: `PEOPLE FOUND ${this.found} / ${PEOPLE}`, detail: h > 0 ? 'Hold the light on them' : `Nearest person: ${w} · ${clock(this.elapsed)}`, progress: h > 0 ? h / HOLD : this.signal };
  }
  hint(env: RoomEnv) {
    if (this.found >= PEOPLE) return `You found everybody. Follow the marker to the start${env.how ? `, then ${env.how('arm').replace('Press', 'press')}: it lands by itself` : ' and land'}`;
    return this.people.some(p => !p.found && p.held > 0) ? 'That is one of them. Hold the light still' : this.tip || (this.elapsed < 14 && !this.found ? 'Three people sit on the floor in the dark. Turn slowly and look for them with your light' : null);
  }
  target() { return this.found >= PEOPLE ? this.start : null; }
}
/** A simple faceted figure sitting on the floor, arms around the knees. */
function sitting(m: THREE.Material) {
  const g = new THREE.Group(), limb = (a: number[], b: number[], r0: number, r1: number) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, p.distanceTo(q), 6), m); o.position.copy(p).lerp(q, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()); facets(o); g.add(o); };
  limb([0, 0.08, 0.1], [0, 0.55, 0.02], 0.13, 0.17); const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.115, 1), m); head.position.set(0, 0.75, -0.03); facets(head); g.add(head);
  for (const s of [-1, 1]) { limb([s * 0.09, 0.1, 0.05], [s * 0.11, 0.42, -0.3], 0.075, 0.06); limb([s * 0.11, 0.42, -0.3], [s * 0.1, 0.04, -0.46], 0.06, 0.045); limb([s * 0.18, 0.52, 0.02], [s * 0.2, 0.36, -0.2], 0.05, 0.042); limb([s * 0.2, 0.36, -0.2], [s * 0.04, 0.38, -0.38], 0.042, 0.035); }
  return g;
}
/** Flat light on each face, stored in the corners: nothing in the school is lit live. */
function facets(o: THREE.Mesh) {
  const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, n = new THREE.Vector3(), sun = new THREE.Vector3(0.35, 0.8, -0.5).normalize(); g.computeVertexNormals();
  const N = g.getAttribute('normal'), c = new Float32Array(N.count * 3);
  for (let i = 0; i < N.count; i++) c.fill(0.45 + 0.55 * Math.max(0, n.fromBufferAttribute(N, i).applyQuaternion(o.quaternion).dot(sun)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); o.geometry = g;
}
