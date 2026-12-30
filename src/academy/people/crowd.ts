import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Physics } from '../physics';
import type { Door, Doors } from '../building/doors';
import type { Guide } from '../building/guide';
import { floorAt, floorY, space, type Manifest } from '../building/manifest';
import { T, clamp01, smooth } from '../look/theme';
import { Panel } from '../ui/panel';
import { Person } from './person';
import { COACH, STUDENTS } from './looks';
import { LIVES, WORDS, type Life, type Spot } from './school';

// The people of the school: students in the halls and the coach. They walk, talk, look up when a drone comes, step out of its way,
// and put their hands up when it comes too close. All ways are worked out while the game loads; while you play nobody searches for one, but the coach.

/** What the people can notice in this frame. */
export interface World { /** The drone, while it flies. */ drone: { pos: THREE.Vector3; vel: THREE.Vector3 } | null; /** Your feet. */ you: THREE.Vector3; /** The eyes that see the school now: yours, or the drone's camera. */ eye: THREE.Vector3; yaw: number; walking: boolean; /** The room you are in. */ room: string | null }
interface One { p: Person; life: Life | null; col: RAPIER.Collider; out: boolean; path: THREE.Vector3[]; i: number; y0: number; home: Spot; ways: { far?: THREE.Vector3[]; away?: THREE.Vector3[] }; leave: boolean; rest: number; sees: boolean; check: number; calm: number; said: number; wave: number; pace: number; dodge: number }
/** Metres. Nearer than this the drone frightens people; the coach asks for one metre. */
export const TOO_CLOSE = 0.6;
const a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
const pickOne = (l: string[]) => l[Math.floor(Math.random() * l.length)];

export class Crowd {
  group = new THREE.Group(); list: One[] = []; coach: One;
  phase: 'lesson' | 'break' = 'lesson';
  /** People you frightened since the count was set to 0. */
  scared = 0; events: 'scared'[] = [];
  private shade: THREE.InstancedMesh; private bubble = new Panel(640, 150); private words: THREE.Sprite; private wordsOf: One | null = null; private wordsT = 0; private quiet = 4;
  private opened = new Map<Door, number>();

  constructor(private man: Manifest, private phys: Physics, private guide: Guide, private doors: Doors) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(10,12,18,.6)'); r.addColorStop(0.5, 'rgba(10,12,18,.24)'); r.addColorStop(1, 'rgba(10,12,18,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.95, 0.85).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }), LIVES.length + 1); this.shade.frustumCulled = false; this.shade.renderOrder = 1; this.shade.count = 0;
    this.words = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.bubble.tex, toneMapped: false, transparent: true, depthWrite: false })); this.words.visible = false; this.words.renderOrder = 12; this.words.center.set(0.5, 0);
    LIVES.forEach((l, i) => this.list.push(this.add(new Person(`student ${i + 1}`, STUDENTS[i % STUDENTS.length]), l, l.spot)));
    this.coach = this.add(new Person('coach', COACH), null, { x: 0, z: 0, yaw: 0 }); this.coach.pace = 1.7;
    this.group.add(this.shade, this.words);
    for (const o of this.list) {
      const l = o.life!, y = floorY(man, l.floor), at = new THREE.Vector3(l.spot.x, y, l.spot.z); o.y0 = y;
      if (l.to) o.ways.far = guide.between(at, l.floor, new THREE.Vector3(l.to.x, y, l.to.z), l.floor);
      if (l.from === 'stairs') { const st = man.stairs[0], p = st?.path; if (p) { const w = guide.between(at, l.floor, new THREE.Vector3(...p[0]), st.from), k = w.findIndex(q => q.y < y - 1.55); o.ways.away = w.slice(0, k < 0 ? undefined : k + 2 + this.list.indexOf(o) * 2).reverse(); } }
      else if (l.from) o.ways.away = guide.route(at, l.floor, space(man, l.from.room)!).reverse();
      if (o.ways.away && !o.ways.away.length) { console.warn(`${o.p.name} has no way to the hall`); o.ways.away = undefined; }
      o.p.place(l.spot.x, y, l.spot.z, l.spot.yaw); o.p.doing = l.does; this.show(o, !l.from); o.rest = 2 + Math.random() * 5;
    }
  }
  private add(p: Person, life: Life | null, home: Spot): One { this.group.add(p.root); p.root.visible = false; return { p, life, col: this.phys.addPerson(p.tall), out: false, path: [], i: 0, y0: 0, home, ways: {}, leave: false, rest: 0, sees: false, check: Math.random() * 0.2, calm: 0, said: 0, wave: 0, pace: 1.2 + Math.random() * 0.2, dodge: 0 }; }
  private show(o: One, on: boolean) { o.out = on; if (!on) { o.p.root.visible = false; o.path = []; o.col.setEnabled(false); if (this.wordsOf === o) this.wordsOf = null; } }

  /** The bell rang. */
  setPhase(p: 'lesson' | 'break') { if (p === this.phase) return; this.phase = p; for (const o of this.list) if (o.ways.away) { o.leave = p === 'lesson'; o.rest = Math.random() * 2.5; if (o.out && o.leave) this.follow(o, [...o.ways.away].reverse()); else if (o.out) this.follow(o, o.ways.away); } }
  /** Nobody is looking (the goggles go on): everybody is where they were going. The room you fly in is empty. */
  settle(room: string | null) {
    for (const o of this.list) { if (!o.ways.away) continue; if (this.phase === 'lesson') this.show(o, false); else if (!o.out || o.path.length) { o.path = []; o.p.place(o.home.x, o.y0, o.home.z, o.home.yaw); this.show(o, true); } }
    if (room) for (const o of this.list) if (o.out && this.inRoom(o) === room) this.show(o, false);
  }
  private inRoom(o: One) { const l = o.life; return l?.from && l.from !== 'stairs' && o.ways.away && o.p.at.distanceTo(o.ways.away[0]) < 2 ? l.from.room : null; }
  /** Take up a way at the point next to where the person stands. */
  private follow(o: One, w: THREE.Vector3[]) { let k = 0, d = Infinity; w.forEach((q, i) => { const e = q.distanceTo(o.p.at); if (e < d - 0.01) { d = e; k = i; } }); o.path = w; o.i = Math.min(w.length - 1, k + 1); }

  /* ---------- the coach ---------- */
  coachAt(s: Spot, y: number) { const c = this.coach; c.home = s; c.y0 = y; c.path = []; c.p.place(s.x, y, s.z, s.yaw); c.p.doing = 'stand'; this.show(c, true); }
  /** Walk there, and wait for you on the way. */
  coachTo(s: Spot, y: number) { const c = this.coach; if (!c.out) { this.coachAt(s, y); return; } const w = this.guide.between(c.p.at, floorAt(this.man, c.p.at.y).id, new THREE.Vector3(s.x, y, s.z), floorAt(this.man, y).id); if (!w.length) { this.coachAt(s, y); return; } c.home = s; c.y0 = y; c.path = w; c.i = 0; }
  coachHide() { this.show(this.coach, false); }
  coachNear(p: THREE.Vector3) { const c = this.coach; return c.out && !c.path.length && Math.abs(c.p.at.y - p.y) < 1 ? Math.hypot(c.p.at.x - p.x, c.p.at.z - p.z) : Infinity; }
  /** Metres left to walk for the coach. */
  private left(o: One) { let d = 0; for (let k = Math.max(1, o.i); k < o.path.length; k++) d += o.path[k].distanceTo(o.path[k - 1]); return d; }

  say(o: One, text: string, s = 2.6) {
    const p = this.bubble, g = p.g; p.begin(); let z = 58; do g.font = `600 ${z}px "Rubik", system-ui, sans-serif`; while (g.measureText(text).width > 560 && --z > 24); const w = g.measureText(text).width + 64;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(320 - w / 2, 8, w, 104, 30); g.moveTo(300, 110); g.lineTo(320, 142); g.lineTo(344, 110); g.fill(); p.text(text, 320, 80, z, T.ink, 'center', 600); p.end();
    this.wordsOf = o; this.wordsT = s; o.said = 25;
  }
  /** Would you see somebody appear or go away here? */
  private inView(q: THREE.Vector3, w: World) {
    a.copy(q).setY(q.y + 1.2).sub(w.eye); const d = a.length(); if (d < 1.2) return true; if (d > 40) return false; a.divideScalar(d);
    if (-(a.x * Math.sin(w.yaw) + a.z * Math.cos(w.yaw)) < 0.1 && d > 2) return false; return this.phys.ray(w.eye, a, d) >= d - 0.3;
  }

  update(dt: number, w: World) {
    this.quiet -= dt; const level = w.eye.y; let n = 0;
    for (const o of [...this.list, this.coach]) {
      if (!o.out) { if (o.life && this.phase === 'break' && o.ways.away && (o.rest -= dt) < 0) { const q = o.ways.away[0], room = o.life.from && o.life.from !== 'stairs' ? o.life.from.room : null; if ((!room || room !== w.room) && !this.inView(q, w)) { o.leave = false; o.p.place(q.x, q.y, q.z, 0); this.show(o, true); o.path = o.ways.away; o.i = 1; } else o.rest = 0.5; } continue; }
      this.move(o, dt, w); if (!o.out) continue;
      const p = o.p, near = Math.abs(p.at.y - level + 1) < 2.6, d = Math.hypot(p.at.x - w.eye.x, p.at.z - w.eye.z); p.root.visible = near;
      if (o.col.isEnabled() !== near) o.col.setEnabled(near); if (near) o.col.setTranslation({ x: p.at.x, y: p.at.y + p.tall / 2, z: p.at.z });
      if (near) { p.animate(dt); if (d < 22) this.shade.setMatrixAt(n++, M.compose(a.copy(p.at).setY(p.at.y + 0.012), Q, ONE.setScalar(p.style.size))); }
    }
    this.shade.count = n; this.shade.instanceMatrix.needsUpdate = true; this.shutDoors(dt, w);
    // the words over somebody's head keep a size you can read
    const o = this.wordsOf, s = this.words; this.wordsT -= dt; s.visible = !!o && this.wordsT > 0 && o.p.root.visible; if (s.visible) { const d = a.copy(o!.p.at).sub(w.eye).length(), k = THREE.MathUtils.clamp(d * 0.3, 0.62, 1.5) * smooth(Math.min(1, this.wordsT * 5)); s.scale.set(k, k * 150 / 640, 1); s.position.copy(o!.p.at); s.position.y += o!.p.tall + 0.14; } else this.wordsOf = null;
  }

  private move(o: One, dt: number, w: World) {
    const p = o.p, coach = o === this.coach, D = w.drone; p.looking = false; o.said -= dt; o.wave -= dt; o.calm -= dt;
    let want = 0, fast = 0; dir.set(0, 0, 0);
    /* ---- the drone ---- */
    let dh = Infinity, low = false, hot = 0;
    if (D && Math.abs(D.pos.y - p.at.y - 1.2) < 2.2) {
      const dx = p.at.x - D.pos.x, dz = p.at.z - D.pos.z; dh = Math.hypot(dx, dz); low = D.pos.y < p.at.y + p.tall + 0.25;
      if ((o.check -= dt) < 0) { o.check = 0.18; p.eye(a); b.copy(D.pos).sub(a); const l = b.length(); o.sees = l < 6 && (l < 0.3 || this.phys.ray(a, b.divideScalar(l), l) >= l - 0.1); }
      if (o.sees) {
        p.look.copy(D.pos); p.looking = true;
        if (!coach && o.said < 0 && this.quiet < 0 && dh < 4 && dh > 1.1) { this.say(o, pickOne(WORDS.see)); this.quiet = 7; }
        if (low) {
          const v = Math.hypot(D.vel.x, D.vel.z), along = v > 0.3 ? (dx * D.vel.x + dz * D.vel.z) / v : -1;
          if (along > 0 && along < 3) { const px = dx - D.vel.x / v * along, pz = dz - D.vel.z / v * along, off = Math.hypot(px, pz); if (off < 0.95) { off > 0.04 ? dir.set(px / off, 0, pz / off) : dir.set(-D.vel.z / v, 0, D.vel.x / v); fast = 1.35; } }      // it comes this way: out of its line
          else if (dh < 1.05) { dir.set(dx / (dh || 1), 0, dz / (dh || 1)); fast = 1.1; }
          hot = clamp01((1.05 - dh) / 0.4);
          if (dh < TOO_CLOSE && o.calm < 0) { o.calm = 4; if (!coach) this.scared++; this.events.push('scared'); this.say(o, pickOne(WORDS.scared), 1.8); this.quiet = 5; }
        }
      }
    } else o.sees = false;
    p.fright += (hot - p.fright) * Math.min(1, dt * (hot > p.fright ? 12 : 2));
    /* ---- you, on foot ---- */
    const ux = p.at.x - w.you.x, uz = p.at.z - w.you.z, du = w.walking && Math.abs(p.at.y - w.you.y) < 1 ? Math.hypot(ux, uz) : Infinity;
    if (du < 2.4 && !p.looking) { p.look.copy(w.you).setY(w.you.y + 1.6); p.looking = true; if (!coach && du < 1.9 && o.said < 0 && this.quiet < 0) { this.say(o, pickOne(WORDS.you)); this.quiet = 9; o.wave = 2; } }
    if (!fast && du < 0.72) { dir.set(ux / (du || 1), 0, uz / (du || 1)); fast = 0.9; }
    /* ---- where they were going ---- */
    const stairs = Math.abs(p.at.y - o.y0) > 0.12, held = (o.sees && dh < 3.4) || (coach && this.wait(o, w)) || (du < 1.1 && this.before(o, w.you)); let going = false;
    if (fast && !stairs) { want = fast; o.dodge = 1.2; }
    else if (o.path.length && !held) {
      const e = o.path[o.i]; going = true; dir.set(e.x - p.at.x, 0, e.z - p.at.z); let l = dir.length(); while (l < 0.3 && o.i < o.path.length - 1) { const q = o.path[++o.i]; dir.set(q.x - p.at.x, 0, q.z - p.at.z); l = dir.length(); }
      if (o.i >= o.path.length - 1 && l < 0.12) { o.path = []; going = false; this.arrived(o, w); if (!o.out) return; } else { dir.divideScalar(l || 1); want = Math.min(o.pace, 0.35 + l * 2.2); }
    } else if (!o.path.length && (!o.sees || (dh > 1.6 && Math.hypot(D!.pos.x - o.home.x, D!.pos.z - o.home.z) > 1.4))) {
      dir.set(o.home.x - p.at.x, 0, o.home.z - p.at.z); const l = dir.length(); if (l > 0.12 && du > 1.2 && (o.dodge -= dt) < 0) { going = true; dir.divideScalar(l); want = Math.min(0.9, 0.2 + l * 1.5); }
      else if (o.ways.far && (o.rest -= dt) < 0) { const there = o.home === o.life!.to; o.home = there ? o.life!.spot : o.life!.to!; this.follow(o, there ? [...o.ways.far].reverse() : o.ways.far); }
    }
    const k = Math.min(1, dt * 7); p.vel.x += (dir.x * want - p.vel.x) * k; p.vel.z += (dir.z * want - p.vel.z) * k; if (!want && Math.hypot(p.vel.x, p.vel.z) < 0.03) p.vel.set(0, 0, 0);
    if (p.vel.x || p.vel.z) {
      const ok = (x: number, z: number) => stairs || (going && !!o.path.length) || this.phys.standFree(x, p.at.y, z, 0.2); let vx = p.vel.x, vz = p.vel.z;
      // a wall behind you: slide along it
      if (!ok(p.at.x + vx * 0.12, p.at.z + vz * 0.12)) { let done = false; for (const t of [0.8, -0.8, 1.4, -1.4]) { const c = Math.cos(t), s = Math.sin(t), x = vx * c - vz * s, z = vx * s + vz * c; if (ok(p.at.x + x * 0.15, p.at.z + z * 0.15)) { vx = x; vz = z; done = true; break; } } if (!done) { vx = vz = 0; } p.vel.set(vx, 0, vz); }
      p.at.x += vx * dt; p.at.z += vz * dt; if (o.path.length) { const q = o.path[o.i], r = o.path[Math.max(0, o.i - 1)], l = Math.hypot(q.x - r.x, q.z - r.z), t = l > 0.01 ? clamp01(((p.at.x - r.x) * (q.x - r.x) + (p.at.z - r.z) * (q.z - r.z)) / (l * l)) : 1, y = r.y + (q.y - r.y) * t; p.at.y += (y - p.at.y) * Math.min(1, dt * 14); } else p.at.y = o.y0;
      this.openDoors(o);
    }
    const sp = Math.hypot(p.vel.x, p.vel.z);
    if (going && sp > 0.25) p.face(Math.atan2(-p.vel.x, -p.vel.z), dt, 5); else if (p.looking && (o.sees ? dh < 3.6 : du < 2.4)) p.face(Math.atan2(p.at.x - p.look.x, p.at.z - p.look.z), dt, 3); else if (!o.path.length && sp < 0.2) p.face(o.home.yaw, dt, 2.5);
    p.doing = coach ? o.wave > 0 ? 'wave' : this.talking > 0 ? 'talk' : 'stand' : o.wave > 0 ? 'wave' : o.sees || o.path.length ? (o.life!.does === 'phone' && !o.sees ? 'phone' : 'stand') : o.life!.does; if (coach) this.talking -= dt;
  }
  /** Seconds the coach still explains something with their hands. */
  talking = 0;
  /** Are you in front of somebody who walks? */
  private before(o: One, you: THREE.Vector3) { const q = o.path[o.i]; if (!q) return false; return (q.x - o.p.at.x) * (you.x - o.p.at.x) + (q.z - o.p.at.z) * (you.z - o.p.at.z) > 0; }
  /** The coach goes ahead, not away: too far behind and they stop. You were faster, or took the elevator: they are there already. */
  private wait(o: One, w: World) {
    if (!o.path.length) return false; const to = o.path[o.path.length - 1], d = o.p.at.distanceTo(w.you), mine = this.left(o), yours = Math.abs(to.y - w.you.y) < 1 ? Math.hypot(to.x - w.you.x, to.z - w.you.z) * 1.15 : Infinity;
    if ((yours + 2.5 < mine || d > 11) && !this.inView(o.p.at, w) && !this.inView(to, w)) { this.coachAt(o.home, o.y0); return true; }
    return d > 5.5 && yours > mine;
  }
  private arrived(o: One, w: World) {
    o.rest = 4 + Math.random() * 7; if (o === this.coach || !o.life) return; o.p.at.y = o.path.length ? o.p.at.y : o.y0;
    if (o.leave) { const end = o.ways.away![0]; o.p.at.y = end.y; if (!this.inView(end, w) || !w.walking) this.show(o, false); else o.path = [end, end]; }
  }
  private openDoors(o: One) { for (const d of this.doors.list) if (d.near(o.p.at, 1.15)) { if (!d.want) { d.want = 1; this.opened.set(d, 0); } else if (this.opened.has(d)) this.opened.set(d, 0); } }
  /** A door that somebody else opened shuts again behind them. */
  private shutDoors(dt: number, w: World) { for (const [d, t] of this.opened) { const busy = d.near(w.you, 1.9) || (w.drone && d.near(w.drone.pos, 2.4)) || [...this.list, this.coach].some(o => o.out && d.near(o.p.at, 1.4)); if (busy) { this.opened.set(d, 0); if (d.near(w.you, 1) || w.drone && d.near(w.drone.pos, 1.5)) this.opened.delete(d); } else if (t > 1.5) { d.want = 0; this.opened.delete(d); } else this.opened.set(d, t + dt); } }
}
