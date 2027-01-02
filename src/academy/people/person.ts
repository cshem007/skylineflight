import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { dark } from '../building/dark';
import { bodyParts, crystal, moved, Rig, STAND, pose, type Bone, type Bones, type Pose, type V } from '../look/body';
import { clamp01, mix, smooth } from '../look/theme';

// One invented person of the school: the pilot's crystal body in clothes. A person is a single skinned mesh, so it costs one draw,
// however many parts it has. Nobody here is a real person, and nobody is made from the scan.

export interface Style { skin: number; hair: number; cut: 'short' | 'long' | 'bun' | 'curls' | 'cap'; top: number; long?: boolean; legs: number; shorts?: boolean; shoes: number; bag?: number; badge?: boolean; size: number }
const BONES: Bone[] = ['pelvis', 'chest', 'head', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR', 'armL', 'foreL', 'handL', 'thighL', 'shinL', 'footL'];
let parts: Record<Bone, THREE.BufferGeometry> | null = null, cloth: THREE.Material | null = null;

function build(s: Style) {
  parts ??= bodyParts(); const list: THREE.BufferGeometry[] = [], c = new THREE.Color();
  const put = (src: THREE.BufferGeometry, bone: Bone, color: number) => {
    const g = src.index ? src.toNonIndexed() : src.clone(), n = g.getAttribute('position').count, old = g.getAttribute('color'), col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), b = BONES.indexOf(bone); c.set(color);
    for (let i = 0; i < n; i++) { const k = old ? old.getX(i) : 1; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; si[i * 4] = b; sw[i * 4] = 1; }
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); list.push(g);
  };
  for (const b of BONES) put(parts[b], b, b === 'head' || b.startsWith('hand') ? s.skin : b === 'chest' || b.startsWith('arm') ? s.top : b.startsWith('fore') ? s.long ? s.top : s.skin : b.startsWith('foot') ? s.shoes : b.startsWith('shin') && s.shorts ? s.skin : s.legs);
  // the hem of the shirt hangs over the trousers
  put(crystal([[-0.075, 0.186, 0.118], [0.0, 0.176, 0.118], [0.07, 0.15, 0.106], [0.15, 0.115, 0.085]], 9, 61, 0.03), 'pelvis', s.top);
  // hair, eyes, nose
  const H = s.hair;
  if (s.cut === 'cap') { put(crystal([[0.175, 0.09, 0.112, 0, 0.006], [0.235, 0.083, 0.102, 0, 0.008], [0.272, 0.045, 0.055, 0, 0.012]], 8, 71, 0.03), 'head', s.top); put(moved(new THREE.BoxGeometry(0.125, 0.012, 0.085), 0, 0.185, -0.13, -0.16), 'head', s.top); put(crystal([[0.09, 0.062, 0.045, 0, 0.05], [0.18, 0.086, 0.085, 0, 0.026]], 8, 72, 0.05), 'head', H); }
  else {
    const puff = s.cut === 'curls' ? 1.2 : 1; put(crystal([[0.085, 0.064 * puff, 0.05, 0, 0.05], [0.145, 0.088 * puff, 0.082 * puff, 0, 0.036], [0.205, 0.09 * puff, 0.106 * puff, 0, 0.014], [0.25, 0.073 * puff, 0.09 * puff, 0, 0.012], [0.262 + 0.02 * puff, 0.032, 0.042, 0, 0.014]], 8, 73, s.cut === 'curls' ? 0.2 : 0.09), 'head', H);
    if (s.cut === 'long') put(crystal([[-0.1, 0.05, 0.022, 0, 0.088], [-0.02, 0.078, 0.036, 0, 0.078], [0.08, 0.086, 0.052, 0, 0.056], [0.17, 0.088, 0.07, 0, 0.034]], 8, 74, 0.1), 'head', H);
    if (s.cut === 'bun') put(crystal([[0.2, 0.024, 0.024, 0, 0.112], [0.232, 0.046, 0.044, 0, 0.12], [0.268, 0.042, 0.04, 0, 0.12], [0.292, 0.018, 0.018, 0, 0.115]], 7, 75, 0.12), 'head', H);
  }
  for (const k of [-1, 1]) put(moved(new THREE.OctahedronGeometry(0.012), k * 0.031, 0.152, -0.09), 'head', 0x15161a);
  put(moved(new THREE.OctahedronGeometry(0.014), 0, 0.12, -0.104, 0.3), 'head', s.skin);
  if (s.bag !== undefined) { put(moved(crystal([[0, 0.12, 0.05], [0.08, 0.145, 0.075], [0.26, 0.14, 0.07], [0.36, 0.09, 0.045]], 8, 81, 0.06), 0, 0.02, 0.165), 'chest', s.bag); for (const k of [-1, 1]) put(moved(new THREE.BoxGeometry(0.034, 0.3, 0.016), k * 0.09, 0.26, -0.112, -0.05), 'chest', s.bag); }
  if (s.badge) { put(moved(new THREE.BoxGeometry(0.052, 0.074, 0.008), 0, 0.1, -0.118), 'chest', 0xffffff); for (const k of [-1, 1]) put(moved(new THREE.BoxGeometry(0.008, 0.29, 0.006), k * 0.034, 0.28, -0.118, 0, 0, -k * 0.2), 'chest', 0xf1c232); }
  const g = mergeGeometries(list)!; list.forEach(q => q.dispose()); return g;
}

export type Doing = 'stand' | 'talk' | 'listen' | 'phone' | 'wave';
const WALK = pose({}), REST = pose({ handR: [0.25, 0.88, -0.06], handL: [-0.25, 0.88, -0.06] }), PHONE = pose({ chest: [-0.05, 0, 0], head: [-0.42, 0.06, 0], handR: [0.07, 1.13, -0.27], handL: [-0.09, 1.09, -0.25], elbowR: [1, -0.7, 0.3], elbowL: [-1, -0.7, 0.3] });
const EXPLAIN = pose({ handR: [0.25, 1.14, -0.32], elbowR: [1, -0.6, 0.4] }), WAVE = pose({ handR: [0.36, 1.62, -0.12], elbowR: [1, -0.6, 0.2] });
/** Too close: hands up in front, leaning back. */
const SCARED = pose({ hip: [0, 0.89, 0.05], chest: [0.24, 0, 0], handR: [0.17, 1.33, -0.29], handL: [-0.17, 1.3, -0.3], elbowR: [1, -0.6, 0], elbowL: [-1, -0.6, 0] });
const KEYS = Object.keys(STAND) as (keyof Pose)[];
/** Moves `p` a part of the way to `to`, in place. */
function ease(p: Pose, to: Pose, k: number) { for (const n of KEYS) { const x = p[n], y = to[n]; if (typeof x === 'number') (p[n] as number) = mix(x, y as number, k); else for (let i = 0; i < 3; i++) x[i] = mix(x[i], (y as V)[i], k); } }
const copy = (p: Pose): Pose => structuredClone(p);
const v = new THREE.Vector3(), turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Half a step, metres. Two halves with the push at the end make one cycle of 1.06 m. */
const HALF = 0.32, CYCLE = HALF * 2 / 0.6;

export class Person {
  root = new THREE.Group(); readonly mesh: THREE.SkinnedMesh;
  /** Where the feet are, the way the body faces, and how it moves now (metres a second). */
  readonly at = new THREE.Vector3(); yaw = 0; readonly vel = new THREE.Vector3();
  doing: Doing = 'stand';
  /** What the eyes follow, or null: they look around. */
  readonly look = new THREE.Vector3(); looking = false;
  /** 0 to 1: how frightened. */
  fright = 0;
  private rig: Rig; private now = copy(STAND); private goal = copy(STAND); private step = Math.random(); private t = Math.random() * 50; private headYaw = 0; private headPitch = 0; private go = 0;

  constructor(readonly name: string, readonly style: Style) {
    const bones = Object.fromEntries(BONES.map(b => [b, new THREE.Bone()])) as unknown as Record<Bone, THREE.Bone>;
    if (!cloth) cloth = dark.patch(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.mesh = new THREE.SkinnedMesh(build(style), cloth); for (const b of BONES) this.mesh.add(bones[b]);
    // each part is modelled around its own joint, so a bone's place is the part's place
    this.mesh.bind(new THREE.Skeleton(BONES.map(b => bones[b]), BONES.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.3); this.mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-0.7, 0, -0.7), new THREE.Vector3(0.7, 2.1, 0.7));
    this.root.add(this.mesh); this.root.scale.setScalar(style.size); this.rig = new Rig(bones as Bones); this.rig.apply(this.now);
  }
  get tall() { return 1.74 * this.style.size; }
  eye(out: THREE.Vector3) { return out.copy(this.at).setY(this.at.y + 1.6 * this.style.size); }
  place(x: number, y: number, z: number, yaw: number) { this.at.set(x, y, z); this.yaw = yaw; this.vel.set(0, 0, 0); this.show(); }
  private show() { this.root.position.copy(this.at); this.root.rotation.y = this.yaw; }
  /** Turn the body towards an angle, `rate` radians a second. */
  face(yaw: number, dt: number, rate = 4) { const d = turn(yaw - this.yaw), m = rate * dt; this.yaw += Math.abs(d) < m ? d : Math.sign(d) * m; }

  /** The body for this frame. Only for people you can see. */
  animate(dt: number) {
    this.t += dt; const t = this.t, sp = Math.hypot(this.vel.x, this.vel.z), g = this.goal, ahead = -(this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw)), back = ahead < -0.1 ? -1 : 1;
    this.go += (clamp01(sp / 0.7) - this.go) * Math.min(1, dt * 9); const w = this.go;
    const still = this.doing === 'phone' ? PHONE : this.doing === 'talk' ? EXPLAIN : this.doing === 'wave' ? WAVE : REST;
    ease(g, still, 1);
    // breathing, and the weight goes from one leg to the other
    const sway = Math.sin(t * 0.55), breath = Math.sin(t * 1.7); g.hip[0] += sway * 0.022; g.hip[1] -= 0.012 + Math.abs(sway) * 0.006; g.chest[0] += breath * 0.01; g.chest[2] = -sway * 0.025; g.handR[1] += breath * 0.004; g.handL[1] += breath * 0.004;
    if (this.doing === 'talk') { g.handR[0] += Math.sin(t * 2.3) * 0.06; g.handR[1] += Math.sin(t * 3.1) * 0.07; g.handL[1] += Math.max(0, Math.sin(t * 0.9)) * 0.2; g.handL[2] -= Math.max(0, Math.sin(t * 0.9)) * 0.2; g.head[0] += Math.sin(t * 2.7) * 0.035; }
    else if (this.doing === 'listen') g.head[0] += Math.max(0, Math.sin(t * 1.3)) * Math.sin(t * 6) * 0.05;
    else if (this.doing === 'wave') { g.handR[0] += Math.sin(t * 9) * 0.09; g.chest[2] += 0.03; }
    if (w > 0.01) {
      this.step = (this.step + dt * sp * back / (CYCLE * this.style.size) + 1) % 1; const s = this.step, W = WALK, amp = HALF * Math.min(1, 0.45 + sp / 1.6);
      const foot = (p: number, out: V) => { if (p < 0.6) { const u = p / 0.6; out[1] = 0.082 + smooth((u - 0.62) / 0.38) * 0.07; out[2] = mix(-amp, amp, u); return mix(0.16, -0.05, clamp01(u * 5)) - smooth((u - 0.6) / 0.4) * 0.55; } const u = (p - 0.6) / 0.4; out[1] = mix(0.152, 0.09, u) + Math.sin(u * Math.PI) * 0.055; out[2] = mix(amp, -amp, smooth(u)); return mix(-0.6, 0.16, smooth(u)); };
      ease(W, STAND, 1); W.toeR = foot(s, W.footR); W.toeL = foot((s + 0.5) % 1, W.footL); W.footR[0] = 0.095; W.footL[0] = -0.095; const a = Math.sin(s * Math.PI * 2 + 0.95);      // +1: the right foot is behind
      W.hip = [a * 0.012, 0.9 + Math.cos(s * Math.PI * 4 + 1.9) * 0.012, 0]; W.hipRot = [0, a * 0.09, 0]; W.chest = [-0.035 - sp * 0.02, -a * 0.09, 0];
      W.handR = [0.25, 0.905 + Math.abs(a) * 0.025, -0.07 - a * 0.2 * amp / HALF]; W.handL = [-0.25, 0.905 + Math.abs(a) * 0.025, -0.07 + a * 0.2 * amp / HALF];
      W.elbowR = [...(this.doing === 'phone' ? PHONE : STAND).elbowR]; if (this.doing === 'phone') W.handR = [...PHONE.handR]; ease(g, W, w);
    }
    if (this.fright > 0.01) { const legs = [...g.footR, ...g.footL]; ease(g, SCARED, this.fright); if (w > 0.2) { for (let i = 0; i < 3; i++) { g.footR[i] = legs[i]; g.footL[i] = legs[i + 3]; } } }
    // the head: after what it looks at, as far as a neck goes; the shoulders follow a little
    let hy = Math.sin(t * 0.23) * Math.sin(t * 0.11 + 1) * 0.55, hp = Math.sin(t * 0.31) * 0.05;
    if (this.looking) { this.eye(v); const dx = this.look.x - v.x, dy = this.look.y - v.y, dz = this.look.z - v.z; hy = THREE.MathUtils.clamp(turn(Math.atan2(-dx, -dz) - this.yaw), -1.25, 1.25); hp = THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.7, 0.8); }
    else if (this.doing === 'phone') { hy *= 0.15; hp = PHONE.head[0]; } else if (w > 0.4) { hy *= 0.4; }
    const k = 1 - Math.exp(-dt * (this.looking ? 7 : 3)); this.headYaw += (hy - this.headYaw) * k; this.headPitch += (hp - this.headPitch) * k;
    g.head[0] = this.headPitch + (this.doing === 'phone' ? 0 : g.head[0]); g.head[1] = this.headYaw; g.chest[1] += this.headYaw * 0.22;
    ease(this.now, g, 1 - Math.exp(-dt * (this.fright > 0.3 ? 14 : 11))); if (w > 0.5) for (const n of ['footR', 'footL'] as const) for (let i = 0; i < 3; i++) this.now[n][i] = mix(this.now[n][i], g[n][i], w);
    this.rig.apply(this.now); this.show();
  }
}
