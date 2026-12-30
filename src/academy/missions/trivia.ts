import * as THREE from 'three';
import type { Objective } from '../../missions';
import { Panel, C } from '../ui/panel';
import { RoomMission, clock, glow, type RoomEnv } from './room';
import { phone } from '../headset';

// Mission 7: trivia. A question hangs over three rings; fly through the ring under the right answer.
// The rings work from both sides, so the next question starts where you are.

/** The first answer is the right one; the game shuffles them. */
export const QUESTIONS: [string, [string, string, string]][] = [
  ['What does FPV mean?', ['First person view', 'Fast propeller video', 'Flight power voltage']],
  ['How many motors does a quadcopter have?', ['4', '3', '6']],
  ['In Mode 2, which stick makes the drone climb?', ['Left stick', 'Right stick', 'Both sticks']],
  ['What is yaw?', ['Turning left or right', 'Going up or down', 'Tilting forward']],
  ['What is roll?', ['Tilting left or right', 'Turning on the spot', 'Tilting forward']],
  ['What is pitch?', ['Tilting forward or back', 'Turning on the spot', 'Going up or down']],
  ['Which part sets the speed of a motor?', ['The ESC', 'The camera', 'The antenna']],
  ['Which sensor feels the drone turning?', ['The gyroscope', 'The barometer', 'The camera']],
  ['A full LiPo cell has...', ['4.2 volts', '1.5 volts', '12 volts']],
  ['Propellers next to each other spin...', ['In opposite directions', 'In the same direction', 'At random']],
  ['You crashed. What do you do first?', ['Switch the motors off', 'Give full throttle', 'Pull out the camera']],
  ['What are the ducts around the propellers for?', ['Protecting propellers and people', 'Better radio signal', 'Cooling the battery']]
];
const ASK = 5, PASS = 4, R = 0.32;
interface Gate { pos: THREE.Vector3; ring: THREE.MeshBasicMaterial; label: Panel; }

export class TriviaMission extends RoomMission {
  readonly kind = 'trivia' as const; id: string; name = 'Drone trivia';
  objectives = [`${ASK} questions. ${PASS} right answers to pass.`, 'Fly through the ring under the right answer.', 'A crash ends the run.'];
  gates: Gate[] = []; asked = 0; right = 0; correct = 0; private wait = 0; private last = ''; private list: typeof QUESTIONS; private n: THREE.Vector3; private prev = new THREE.Vector3(); private board = new Panel(1400, 300);
  /** at: middles of the three rings. */
  constructor(at: THREE.Vector3[], room: string, start: THREE.Vector3, floor: number) {
    super(); this.id = `academy-trivia-${room}`; this.list = shuffle(QUESTIONS).slice(0, ASK);
    const mid = at[1], line = at[2].clone().sub(at[0]).setY(0).normalize(); this.n = new THREE.Vector3(line.z, 0, -line.x); if (this.n.dot(mid.clone().sub(start)) < 0) this.n.negate();
    const yaw = Math.atan2(-this.n.x, -this.n.z), both = (p: Panel, w: number, x: number, y: number, z: number) => { for (const k of [0, Math.PI]) { const m = p.mesh(w); m.position.set(x, y, z); m.rotation.y = yaw + k; m.translateZ(0.012); this.group.add(m); } };
    both(this.board, 2.1, mid.x, floor + 2.33, mid.z);
    for (const p of at) {
      const ring = glow(0x3fd0ff), t = new THREE.Mesh(new THREE.TorusGeometry(R + 0.02, 0.02, 10, 48), ring); t.position.copy(p); t.rotation.y = yaw; this.group.add(t);
      const label = new Panel(640, 130); both(label, 1.12, p.x, p.y + R + 0.17, p.z); this.gates.push({ pos: p.clone(), ring, label });
    }
    this.ask();
  }
  private ask() {
    const [q, a] = this.list[this.asked], o = shuffle([0, 1, 2]); this.correct = o.indexOf(0); this.last = '';
    const p = this.board; p.begin(); p.g.fillStyle = C.bg; p.g.fillRect(0, 0, 1400, 300); p.text(`QUESTION ${this.asked + 1} / ${ASK}`, 700, 80, 44, C.cyan, 'center', 700); fit(p, q, 700, 200, 76, 1320); p.end();
    this.gates.forEach((g, i) => { g.ring.color.set(0x3fd0ff); draw(g.label, a[o[i]], C.bg, C.ink); });
    this.question = q; this.answers = o.map(i => a[i]);
  }
  question = ''; answers: string[] = [];
  setup(env: RoomEnv) { this.prev.copy(env.fm.pos); }
  update(dt: number, env: RoomEnv) {
    const f = env.fm; if (f.armed) this.elapsed += dt;
    if (this.wait > 0) { this.wait -= dt; this.prev.copy(f.pos); if (this.wait <= 0) { if (this.asked >= ASK) this.end(f.drone.id); else this.ask(); } return; }
    const m = this.gates[1].pos, a = this.prev.clone().sub(m).dot(this.n), b = f.pos.clone().sub(m).dot(this.n);
    if (a * b < 0) {
      const hit = this.prev.clone().lerp(f.pos, a / (a - b)), i = this.gates.findIndex(g => g.pos.distanceTo(hit) < R);
      if (i >= 0) {
        const ok = i === this.correct; this.asked++; if (ok) this.right++; this.last = ok ? 'Right!' : `No. It is: ${this.answers[this.correct]}`; this.events.push(ok ? 'gate' : 'hit'); this.wait = ok ? 1.5 : 3;
        this.gates.forEach((g, k) => { const good = k === this.correct, bad = k === i && !ok; g.ring.color.set(good ? 0x5be38c : bad ? 0xff4040 : 0x24404f); if (good || bad) draw(g.label, this.answers[k], good ? '#1f7a45' : '#8c2626', '#ffffff'); });
      }
    }
    this.prev.copy(f.pos);
  }
  private end(drone: string) { const ok = this.right >= PASS; this.finish(ok, this.right, [['Right answers', `${this.right} / ${ASK}`], ['Needed', `${PASS}`], ['Time', clock(this.elapsed)]], ok ? 'You passed' : 'Not yet', false, drone); this.onDone?.(ok, this.right, `${this.right} of ${ASK} right`, false); }
  onCrash(env: RoomEnv) { this.finish(false, this.right, [['Reason', 'Crashed'], ['Right answers', `${this.right} / ${ASK}`]], 'Run over', false, env.fm.drone.id); this.onDone?.(false, this.right, '', false); }
  /** The question stays in the picture: the board over the rings is hard to read from the start, and gone when you fly through. */
  hint() { return this.wait > 0 ? this.last : !phone && !this.asked && this.elapsed < 7 ? 'Read the question. Then fly through the ring under the right answer' : this.question; }
  /** The answers from left to right as this drone sees the rings, or null while it looks away or an answer is shown. */
  inView(pos: THREE.Vector3, yaw: number) {
    if (this.wait > 0 || this.done) return null; const fx = -Math.sin(yaw), fz = -Math.cos(yaw), m = this.gates[1].pos; if ((m.x - pos.x) * fx + (m.z - pos.z) * fz < 0.15) return null;
    return this.gates.map((g, i) => ({ t: this.answers[i], x: g.pos.x * -fz + g.pos.z * fx })).sort((a, b) => a.x - b.x).map(q => q.t);
  }
  objective(): Objective { return { title: `QUESTION ${Math.min(this.asked + (this.wait > 0 ? 0 : 1), ASK)} / ${ASK}`, detail: `${this.right} right · ${PASS} to pass`, progress: this.asked / ASK }; }
  dispose() { super.dispose(); this.board.tex.dispose(); for (const g of this.gates) g.label.tex.dispose(); }
}
function draw(p: Panel, t: string, bg: string, ink: string) { p.begin(); p.g.fillStyle = bg; p.g.fillRect(0, 0, p.W, p.H); p.g.strokeStyle = C.line; p.g.lineWidth = 6; p.g.strokeRect(3, 3, p.W - 6, p.H - 6); fit(p, t, p.W / 2, p.H / 2 + 18, 54, p.W - 40, ink); p.end(); }
/** One line of text, smaller when it is long. */
function fit(p: Panel, t: string, x: number, y: number, size: number, w: number, color: string = C.ink) { p.g.font = `700 ${size}px "Space Grotesk", system-ui, sans-serif`; p.text(t, x, y, Math.min(size, size * w / p.g.measureText(t).width), color, 'center', 700); }
function shuffle<T>(l: T[]) { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
