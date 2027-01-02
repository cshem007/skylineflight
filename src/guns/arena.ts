import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Sky } from '../sky';

// The place you fight in: a small container port. Everything solid is a box or an upright cylinder, so hits and bumps cost
// almost nothing and the same list tells the computer pilots where they can fly.

export const HALF = { x: 60, z: 46 }, TOP = 38, LOW = 1.3;
interface Solid { x: number; y: number; z: number; hx: number; hy: number; hz: number; /** Radius of a cylinder, 0 = box. */ r: number }
export interface Ray { t: number; n: THREE.Vector3 }
const L = 12, H = 2.7, W = 2.6;
const PAINT = [0x8e3b2c, 0x27405f, 0x2d6b6b, 0xb6812f, 0x8d9396, 0xcfc6b2, 0x49603f, 0xa8552f];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const V = THREE.Vector3;

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/** One container with real folds in its walls. Length along x, standing on y = 0. */
function containerGeo() {
  const p: number[] = [], n: number[] = [], u: number[] = [], a = new V(), b = new V(), c = new V();
  const quad = (q: number[][], uv: number[][]) => { a.fromArray(q[1]).sub(c.fromArray(q[0])); b.fromArray(q[3]).sub(c); a.cross(b).normalize(); for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...q[i]); n.push(a.x, a.y, a.z); u.push(...uv[i]); } };
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => { const f = [[0.01, 0.01], [0.02, 0.01], [0.02, 0.02], [0.01, 0.02]];
    quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], f); quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], f); quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], f); quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], f); quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], f); quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], f); };
  const X = L / 2, Z = W / 2, e = 0.16, N = 15, y0 = e, y1 = H - 0.04 - e;
  for (const s of [1, -1]) {                                                     // long sides: folds
    const w = (2 * X - 2 * e) / N; for (let i = 0; i < N; i++) { const x = -X + e + i * w, pts: [number, number][] = [[x, Z - 0.02], [x + w * 0.3, Z - 0.02], [x + w * 0.5, Z - 0.1], [x + w * 0.8, Z - 0.1], [x + w, Z - 0.02]];
      for (let k = 0; k < 4; k++) { const [xa, za] = pts[k], [xb, zb] = pts[k + 1], uv = (x: number, v: number) => [(s > 0 ? x + X : X - x) / L, v]; if (s > 0) quad([[xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za]], [uv(xa, 0), uv(xb, 0), uv(xb, 1), uv(xa, 1)]); else quad([[xb, y0, -zb], [xa, y0, -za], [xa, y1, -za], [xb, y1, -zb]], [uv(xb, 0), uv(xa, 0), uv(xa, 1), uv(xb, 1)]); } }
  }
  for (const s of [1, -1]) { const x = s * (X - 0.06), q = [[x, y0, s * Z], [x, y0, -s * Z], [x, y1, -s * Z], [x, y1, s * Z]]; quad(q, [[0, 0], [0.22, 0], [0.22, 1], [0, 1]]); for (const z of [-0.8, -0.35, 0.35, 0.8]) box(x - (s > 0 ? 0 : 0.05), 0.1, z - 0.03, x + (s > 0 ? 0.05 : 0), H - 0.15, z + 0.03); }
  quad([[-X, y1 + 0.06, Z], [X, y1 + 0.06, Z], [X, y1 + 0.06, -Z], [-X, y1 + 0.06, -Z]], [[0, 0], [1, 0], [1, 0.3], [0, 0.3]]);
  for (const z of [-Z, Z - e]) { box(-X, 0, z, X, e, z + e); box(-X, H - 0.04 - e, z, X, H - 0.04, z + e); } for (const x of [-X, X - e]) for (const z of [-Z, Z - e]) box(x, 0, z, x + e, H - 0.04, z + e);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g;
}

export class Arena {
  group = new THREE.Group(); sun = new THREE.DirectionalLight(0xffe2b8, 3.4); env: THREE.Texture; solids: Solid[] = [];
  spawns: THREE.Vector3[] = [];
  private boxes: { p: number[]; s: number[]; yaw: number }[] = []; private tint: THREE.Color[] = []; private steel: THREE.BufferGeometry[] = []; private sheet: THREE.BufferGeometry[] = []; private wall: THREE.ShaderMaterial;
  private sky: Sky; /** Closing: what the scene itself does not hold. */ drop() { this.sky.free(); this.sun.shadow.map?.dispose(); }
  private nodes: THREE.Vector3[] = []; private links: number[][] = [];

  constructor(renderer: THREE.WebGLRenderer, lite: boolean) {
    seed = 7; const G = this.group, sunDir = new V(-0.62, 0.5, 0.6).normalize();
    const sky = this.sky = new Sky(renderer, lite); this.env = sky.bake({ sun: sunDir, top: new THREE.Color(0.13, 0.3, 0.62), hor: new THREE.Color(0.9, 0.7, 0.52), day: 1, dusk: 0.45, cloud: 0.42, seed: 4.2 }); sky.mesh.scale.setScalar(0.25); G.add(sky.mesh);
    this.sun.position.copy(sunDir).multiplyScalar(120); this.sun.castShadow = true; const s = this.sun.shadow; s.mapSize.setScalar(lite ? 2048 : 4096); Object.assign(s.camera, { left: -82, right: 82, top: 62, bottom: -62, near: 20, far: 240 }); s.bias = -0.0004; s.normalBias = 0.06; G.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xa9c6ea, 0x4a3b2c, 0.75));
    this.build(); this.dress(lite);
    // the edge: you only see it when you are close
    this.wall = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { me: { value: new V() }, t: { value: 0 } }, vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'varying vec3 w; uniform vec3 me; uniform float t; void main(){ float d = distance(w, me), a = smoothstep(17., 3., d); vec3 g = abs(fract(w / 3.) - .5); float l = smoothstep(.484, .496, max(max(g.x * step(.001, fwidth(w.x)), g.y * step(.001, fwidth(w.y))), g.z * step(.001, fwidth(w.z)))); a *= .05 + .5 * l; if (a < .01) discard; gl_FragColor = vec4(vec3(1., .36, .2) * 1.3, a); }' });
    const box = new THREE.Mesh(new THREE.BoxGeometry(HALF.x * 2 + 2.6, TOP + 2.6, HALF.z * 2 + 2.6), this.wall); box.position.y = TOP / 2 + 1; box.renderOrder = 4; G.add(box);
    this.net();
  }

  /* ---------- what stands where ---------- */
  private solid(x: number, y: number, z: number, sx: number, sy: number, sz: number, r = 0) { this.solids.push({ x, y, z, hx: sx / 2, hy: sy / 2, hz: sz / 2, r }); }
  /** n containers on top of each other; along = 'x' or 'z'. */
  private stack(x: number, z: number, along: 'x' | 'z', n: number, y0 = 0) {
    for (let i = 0; i < n; i++) { this.boxes.push({ p: [x + (rnd() - 0.5) * 0.16, y0 + i * H, z + (rnd() - 0.5) * 0.16], s: [1, 1, 1], yaw: (along === 'x' ? 0 : Math.PI / 2) + (rnd() < 0.5 ? Math.PI : 0) }); this.tint.push(new THREE.Color(PAINT[Math.floor(rnd() * PAINT.length)]).multiplyScalar(0.8 + rnd() * 0.35)); }
    this.solid(x, y0 + n * H / 2, z, along === 'x' ? L : W, n * H, along === 'x' ? W : L);
  }
  /** A coloured beam or block. */
  private beam(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, o: { free?: boolean; sheet?: boolean; rot?: [number, number, number] } = {}) {
    const g = new THREE.BoxGeometry(sx, sy, sz); if (o.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...o.rot))); g.translate(x, y, z); this.paint(g, color); if (o.sheet) { const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) u.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / 4, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / 4); } (o.sheet ? this.sheet : this.steel).push(g); if (!o.free) this.solid(x, y, z, sx, sy, sz);
  }
  private paint(g: THREE.BufferGeometry, color: number) { const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
  private tank(x: number, z: number, r: number, h: number, color: number) {
    const a = this.paint(new THREE.CylinderGeometry(r, r, h, 40).translate(x, h / 2, z), color), d = this.paint(new THREE.SphereGeometry(r, 40, 8, 0, 6.2832, 0, 1.2).scale(1, 0.3, 1).translate(x, h - r * 0.11, z), color); this.steel.push(a, d); for (const y of [0.25, h * 0.34, h * 0.67, h - 0.2]) this.steel.push(this.paint(new THREE.TorusGeometry(r + 0.03, 0.1, 6, 40).rotateX(Math.PI / 2).translate(x, y, z), 0x6d6a62)); this.solid(x, h / 2 + 0.4, z, r * 2, h + 0.8, r * 2, r);
  }
  private build() {
    const RED = 0xb5432a, DARK = 0x33383c, PALE = 0x9aa79f, YEL = 0xd9a021;
    // the crane in the middle, with its load hanging over the plaza
    for (const x of [-14, 14]) for (const z of [-9, 9]) { this.beam(x, 12, z, 1.5, 24, 1.5, RED); this.beam(x, 0.5, z, 4.5, 1, 2.4, DARK); }
    for (const z of [-9, 9]) { this.beam(0, 25, z, 46, 2, 1.6, RED); this.beam(0, 12, z * 0 + z, 0.01, 0.01, 0.01, RED, { free: true }); }
    for (const x of [-14, 14]) { this.beam(x, 23, 0, 1.3, 1.3, 16.5, RED); for (const s of [-1, 1]) this.beam(x, 19.6, s * 6, 0.45, 8.6, 0.45, RED, { free: true, rot: [s * 0.72, 0, 0] }); }
    this.beam(0, 26.6, 0, 7, 1.4, 20, DARK); this.beam(5.5, 23.4, 5.5, 3, 2.8, 3, 0xd8dad5); for (const x of [-4.4, 4.4]) for (const z of [-1, 1]) this.beam(x, 20.8, z, 0.09, 10.5, 0.09, 0x111315, { free: true }); this.beam(0, 15.4, 0, 11.6, 0.5, 2.3, YEL, { free: true }); this.stack(0, 0, 'x', 1, 12.4);
    for (const [x, z] of [[-8.5, -16], [8.5, 16]]) this.stack(x, z, 'x', 2); for (const [x, z] of [[-20, 3], [20, -3]]) this.stack(x, z, 'z', 2);
    // north-west: a warehouse you can fly through, with a hole in the roof
    const wx = -38, wz = -25, ww = 30, wd = 22, wh = 11;
    for (const s of [-1, 1]) this.beam(wx, wh / 2, wz + s * wd / 2, ww, wh, 0.5, PALE, { sheet: true });
    for (const s of [-1, 1]) this.beam(wx + s * 10, wh + 0.25, wz, 10, 0.5, wd + 1, PALE, { sheet: true }); for (const s of [-1, 1]) this.beam(wx, wh + 0.25, wz + s * 7.75, 10, 0.5, 7.5, PALE, { sheet: true });
    for (const s of [-1, 1]) { this.beam(wx + s * ww / 2, wh - 1, wz, 0.5, 2, wd, PALE, { sheet: true }); for (const k of [-1, 1]) this.beam(wx + s * ww / 2, 4.5, wz + k * 9, 0.5, 9, 4, PALE, { sheet: true }); }
    for (const x of [-10, 0, 10]) for (const s of [-1, 1]) this.beam(wx + x, wh / 2, wz + s * (wd / 2 - 0.6), 0.5, wh, 0.5, YEL, { free: true }); for (const x of [-10, 10]) this.beam(wx + x, wh - 0.4, wz, 0.4, 0.7, wd - 1, YEL, { free: true });
    this.stack(wx - 4, wz + 8.4, 'x', 1); this.stack(wx + 5, wz - 8.4, 'x', 2); this.beam(wx - 8, 1.2, wz - 5, 2.4, 2.4, 2.4, 0x9a7444); this.beam(wx - 5.2, 0.9, wz - 6, 1.8, 1.8, 1.8, 0x8a6538);
    // north-east: three tanks with a bridge between them
    this.tank(30, -32, 6, 19, 0xd6d2c6); this.tank(46, -30, 6, 23, 0xcfcabc); this.tank(38, -16.5, 5, 15, 0xc9b79a); this.beam(38, 14, -31.5, 5, 0.5, 2.6, YEL); this.beam(41.6, 12.2, -22.8, 1.8, 0.4, 7, YEL); for (const z of [-32.7, -30.3]) this.beam(38, 15, z, 5, 0.1, 0.1, YEL, { free: true });
    // south-east: the alleys between the stacks, with roofs over them
    const hs = [[4, 3], [3, 5], [6, 4], [3, 4]]; [21, 30, 39, 48].forEach((x, i) => { this.stack(x, 18, 'z', hs[i][0]); this.stack(x, 36, 'z', hs[i][1]); });
    this.stack(25.5, 16, 'x', 1, 3 * H); this.stack(34.5, 38, 'x', 1, 4 * H); this.stack(43.5, 20, 'x', 1, 3 * H); this.stack(25.5, 34, 'x', 1, 3 * H);
    // south-west: the control tower
    const tx = -38, tz = 27; this.beam(tx, 9, tz, 5, 18, 5, 0xb9b4a8); this.beam(tx, 18.3, tz, 12, 0.7, 12, 0x8f8b82); this.beam(tx, 20.4, tz, 9.4, 3.5, 9.4, 0x16242c); for (const a of [-1, 1]) for (const b of [-1, 1]) this.beam(tx + a * 4.7, 20.4, tz + b * 4.7, 0.3, 3.5, 0.3, 0xb9b4a8, { free: true }); this.beam(tx, 22.5, tz, 11, 0.7, 11, 0xb9b4a8); this.beam(tx + 2, 26, tz, 0.2, 7, 0.2, RED, { free: true }); this.beam(tx, 24.2, tz - 2, 2.6, 2.6, 2.6, 0xe5e3dd);
    this.stack(-50, 14, 'z', 3); this.stack(-22, 24, 'z', 3); this.stack(-29, 37, 'x', 2); this.stack(-51, 38, 'x', 4); this.stack(-28, 13, 'x', 1); this.stack(-6, 34, 'x', 4); this.stack(5.5, 30, 'z', 2); this.stack(12, -31, 'z', 3); this.stack(-9, -33, 'x', 1); this.stack(54, 2, 'z', 2); this.stack(38, 1, 'x', 3); this.stack(-53, -2, 'z', 1);
    for (const [x, y, z] of [[-54, 9, 30], [54, 9, -8], [0, 9, 42], [2, 9, -42], [-54, 9, -42], [54, 12, 42], [-30, 29, 2], [30, 24, 6], [-16, 7, 30], [20, 8, -24], [-55, 20, 4], [34, 27, 27]]) this.spawns.push(new V(x, y, z));
  }

  /* ---------- how it looks ---------- */
  private dress(lite: boolean) {
    const G = this.group, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new V(0, 1, 0), env = (o: THREE.MeshStandardMaterialParameters, k = 0.55) => new THREE.MeshStandardMaterial({ envMap: this.env, envMapIntensity: k, ...o });
    const wear = canvas(1024, 256, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 256); for (let i = 0; i < 260; i++) { const x = rnd() * 1024, h = 20 + rnd() * 120, y = rnd() < 0.6 ? 0 : 256 - h, l = g.createLinearGradient(0, y, 0, y + h); l.addColorStop(0, `rgba(70,42,26,${0.05 + rnd() * 0.25})`); l.addColorStop(1, 'rgba(70,42,26,0)'); g.fillStyle = l; g.fillRect(x, y, 1 + rnd() * 7, h); } for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(88,46,24,${rnd() * 0.5})`; g.beginPath(); g.ellipse(rnd() * 1024, rnd() * 256, 1 + rnd() * 6, 1 + rnd() * 4, 0, 0, 7); g.fill(); } g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 232, 1024, 24); });
    const C = new THREE.InstancedMesh(containerGeo(), env({ map: wear, roughness: 0.62, metalness: 0.15 }), this.boxes.length); this.boxes.forEach((b, i) => { C.setMatrixAt(i, m.compose(new V(...b.p), q.setFromAxisAngle(up, b.yaw), new V(...b.s))); C.setColorAt(i, this.tint[i]); }); C.castShadow = C.receiveShadow = true; C.frustumCulled = false; G.add(C);
    // writing on some of them
    const names = ['UPSYFLY', 'ROBO FREIGHT', 'CRASH & SONS'], sign = canvas(1024, 512, g => { g.clearRect(0, 0, 1024, 512); g.fillStyle = '#f3efe6'; g.textBaseline = 'middle'; names.forEach((n, i) => { g.font = '700 128px "Space Grotesk", sans-serif'; g.fillText(n, 12, 85 + i * 171, 1000); }); });
    names.forEach((_, k) => { const list = this.boxes.filter((_, i) => i % 4 === k), g = new THREE.PlaneGeometry(7.4, 1.25), u = g.getAttribute('uv'); for (let i = 0; i < 4; i++) u.setY(i, 1 - (k + 1 - u.getY(i)) / 3); const two = mergeGeometries([g.clone().translate(0, 1.45, W / 2 + 0.015), g.clone().rotateY(Math.PI).translate(0, 1.45, -W / 2 - 0.015)]), D = new THREE.InstancedMesh(two, env({ map: sign, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }, 0.4), list.length); list.forEach((b, i) => D.setMatrixAt(i, m.compose(new V(...b.p), q.setFromAxisAngle(up, b.yaw), new V(1, 1, 1)))); D.receiveShadow = true; D.frustumCulled = false; G.add(D); });
    const steel = new THREE.Mesh(mergeGeometries(this.steel.map(g => g.index ? g.toNonIndexed() : g)), env({ vertexColors: true, roughness: 0.55, metalness: 0.2 })); steel.castShadow = steel.receiveShadow = true; G.add(steel);
    const ribs = canvas(128, 128, g => { for (let i = 0; i < 128; i++) { const v = 205 + Math.sin(i / 128 * Math.PI * 16) * 42; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i, 0, 1, 128); } g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 126, 128, 2); }); ribs.wrapS = ribs.wrapT = THREE.RepeatWrapping;
    const sheet = new THREE.Mesh(mergeGeometries(this.sheet.map(g => g.toNonIndexed())), env({ vertexColors: true, map: ribs, roughness: 0.6, metalness: 0.25 })); sheet.castShadow = sheet.receiveShadow = true; G.add(sheet);
    // the ground: concrete slabs, tyre marks, yellow lines
    const S = 2048, px = S / 144, floor = canvas(S, S, g => {
      g.fillStyle = '#8b8880'; g.fillRect(0, 0, S, S); for (let i = 0; i < 9000; i++) { const v = 105 + rnd() * 70; g.fillStyle = `rgba(${v},${v - 3},${v - 10},.16)`; g.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 16, 2 + rnd() * 9); } for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(38,34,30,${0.04 + rnd() * 0.1})`; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 10 + rnd() * 60, 8 + rnd() * 34, rnd() * 3, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(40,38,34,.5)'; g.lineWidth = 2; for (let i = 0; i <= 24; i++) { const a = i * 6 * px; g.beginPath(); g.moveTo(a, 0); g.lineTo(a, S); g.moveTo(0, a); g.lineTo(S, a); g.stroke(); }
      g.strokeStyle = 'rgba(28,26,24,.16)'; g.lineWidth = 7; for (let i = 0; i < 26; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * 6; for (const o of [0, 26]) { g.beginPath(); g.arc(x, y, 110 + o + rnd() * 2, a, a + 0.6 + rnd()); g.stroke(); } }
      const P = (x: number, z: number) => [(x + 72) * px, (z + 72) * px] as const; g.strokeStyle = 'rgba(226,170,40,.8)'; g.lineWidth = 5; for (const [x, z, w, d] of [[-12, -7, 24, 14], [18, 10, 34, 33], [-56, 8, 40, 34], [-54, -37, 32, 24]]) { const [a, b] = P(x, z); g.strokeRect(a, b, w * px, d * px); }
      g.fillStyle = 'rgba(236,232,222,.55)'; g.font = `700 ${7 * px}px "Space Grotesk", sans-serif`; g.textAlign = 'center'; for (const [t, x, z] of [['C', 0, 3], ['A', -38, -3], ['B', 24, -6], ['D', 13, 42]] as const) { const [a, b] = P(x, z); g.fillText(t, a, b); }
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(144, 144).rotateX(-Math.PI / 2), env({ map: floor, roughness: 0.92 }, 0.3)); ground.receiveShadow = true; G.add(ground);
    // around it: the quay, the sea, a ship, bigger cranes, the other shore
    const far: THREE.BufferGeometry[] = [], b = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number, ry = 0) => far.push(this.paint(new THREE.BoxGeometry(sx, sy, sz).toNonIndexed().rotateY(ry).translate(x, y, z), c));
    b(0, -2.02, 0, 150, 4, 150, 0x77736a); const hull = new THREE.Shape([[-70, 9], [64, 9], [80, 12], [72, -4], [-66, -4]].map(p => new THREE.Vector2(...p as [number, number]))); far.push(this.paint(new THREE.ExtrudeGeometry(hull, { depth: 20, bevelEnabled: false }).translate(-4, 0, -104), 0x232a35)); far.push(this.paint(new THREE.ExtrudeGeometry(new THREE.Shape([[-69, 1.5], [71, 1.5], [72, -4], [-66, -4]].map(p => new THREE.Vector2(...p as [number, number]))), { depth: 20.2, bevelEnabled: false }).translate(-4, 0, -104.1), 0x8c2f22));
    b(-58, 19, -94, 12, 20, 16, 0xdcd8cd); b(-58, 27, -94, 14, 2.4, 21, 0x1a262e); b(-63, 33, -94, 4, 9, 5, 0xb5432a); for (let x = -44; x < 62; x += 12.6) for (let z = -102; z < -85; z += 2.75) { const n = 2 + Math.floor(rnd() * 4); for (let i = 0; i < n; i++) b(x, 10.4 + i * H, z, 12, H - 0.05, 2.55, PAINT[Math.floor(rnd() * 8)]); }
    for (const x of [-26, 34]) { for (const a of [-8, 8]) for (const z of [-54, -68]) b(x + a, 20, z, 1.6, 40, 1.6, 0x3d6b8c); for (const a of [-8, 8]) b(x + a, 41, -72, 1.4, 2.4, 66, 0x3d6b8c); b(x, 41, -61, 18, 2, 2, 0x3d6b8c); b(x, 52, -58, 1.4, 22, 1.4, 0x3d6b8c); b(x, 46, -54, 6, 5, 8, 0xd8dad5); }
    for (let i = 0; i < 64; i++) { const a = -2.6 + i * 0.062 + rnd() * 0.03, r = 430 + rnd() * 90; b(Math.sin(a) * r, 10, Math.cos(a) * -r, 16 + rnd() * 26, 24 + rnd() * rnd() * 110, 16 + rnd() * 20, 0x8b8f96, a); }
    G.add(new THREE.Mesh(mergeGeometries(far.map(g => g.index ? g.toNonIndexed() : g)), env({ vertexColors: true, roughness: 0.75 })));
    const sea = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), env({ color: 0x1d4450, roughness: 0.22, metalness: 0.1 }, 1)); sea.position.y = -3; G.add(sea); void lite;
  }

  update(t: number, me: THREE.Vector3) { this.wall.uniforms.t.value = t; (this.wall.uniforms.me.value as THREE.Vector3).copy(me); }

  /* ---------- solid things ---------- */
  private out: Ray = { t: 0, n: new V() };
  /** The first wall a ray meets, or null. The answer is reused by the next call. */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number): Ray | null {
    let best = max, ax = 0, sg = 1, cyl: Solid | null = null; const R = this.out; let hit = false;
    if (d.y < -1e-5) { const t = -o.y / d.y; if (t >= 0 && t < best) { best = t; ax = 1; sg = 1; hit = true; } }
    for (const s of this.solids) {
      let t0 = 0, t1 = best, a = -1, g = 1;
      if (s.r) {                                                                // upright cylinder
        const ox = o.x - s.x, oz = o.z - s.z, A = d.x * d.x + d.z * d.z, B = ox * d.x + oz * d.z, C = ox * ox + oz * oz - s.r * s.r, D = B * B - A * C;
        if (A < 1e-9) { if (C > 0) continue; } else { if (D < 0) continue; const k = Math.sqrt(D), n0 = (-B - k) / A, n1 = (-B + k) / A; if (n0 > t0) { t0 = n0; a = 3; } if (n1 < t1) t1 = n1; if (t0 > t1) continue; }
      } else {
        if (Math.abs(d.x) < 1e-9) { if (Math.abs(o.x - s.x) > s.hx) continue; } else { const i = 1 / d.x; let n = (s.x - s.hx - o.x) * i, f = (s.x + s.hx - o.x) * i, q = -1; if (n > f) { const w = n; n = f; f = w; q = 1; } if (n > t0) { t0 = n; a = 0; g = q; } if (f < t1) t1 = f; if (t0 > t1) continue; }
        if (Math.abs(d.z) < 1e-9) { if (Math.abs(o.z - s.z) > s.hz) continue; } else { const i = 1 / d.z; let n = (s.z - s.hz - o.z) * i, f = (s.z + s.hz - o.z) * i, q = -1; if (n > f) { const w = n; n = f; f = w; q = 1; } if (n > t0) { t0 = n; a = 2; g = q; } if (f < t1) t1 = f; if (t0 > t1) continue; }
      }
      if (Math.abs(d.y) < 1e-9) { if (Math.abs(o.y - s.y) > s.hy) continue; } else { const i = 1 / d.y; let n = (s.y - s.hy - o.y) * i, f = (s.y + s.hy - o.y) * i, q = -1; if (n > f) { const w = n; n = f; f = w; q = 1; } if (n > t0) { t0 = n; a = 1; g = q; } if (f < t1) t1 = f; if (t0 > t1) continue; }
      if (a < 0 || t0 >= best) continue; best = t0; ax = a; sg = g; cyl = a === 3 ? s : null; hit = true;
    }
    if (!hit) return null; R.t = best; if (cyl) R.n.set(o.x + d.x * best - cyl.x, 0, o.z + d.z * best - cyl.z).normalize(); else R.n.set(ax === 0 ? sg : 0, ax === 1 ? sg : 0, ax === 2 ? sg : 0); return R;
  }
  private s0 = new V();
  sees(a: THREE.Vector3, b: THREE.Vector3) { const d = this.s0.copy(b).sub(a), l = d.length(); return l < 0.1 || !this.ray(a, d.divideScalar(l), l - 0.2); }
  private nearOut(s: Solid, p: THREE.Vector3, r: number, n: THREE.Vector3) {
    let dx: number, dz: number; const dy = p.y - THREE.MathUtils.clamp(p.y, s.y - s.hy, s.y + s.hy);
    if (s.r) { dx = p.x - s.x; dz = p.z - s.z; const l = Math.hypot(dx, dz), k = Math.max(0, l - s.r); if (l > 1e-6) { dx *= k / l; dz *= k / l; } if (k === 0 && dy === 0) { const up = s.y + s.hy - p.y, side = s.r - l; if (up < side) { n.set(0, 1, 0); return up + r; } n.set((p.x - s.x) / (l || 1), 0, (p.z - s.z) / (l || 1)); return side + r; } }
    else { dx = p.x - THREE.MathUtils.clamp(p.x, s.x - s.hx, s.x + s.hx); dz = p.z - THREE.MathUtils.clamp(p.z, s.z - s.hz, s.z + s.hz);
      if (!dx && !dy && !dz) { const e = [s.hx - Math.abs(p.x - s.x), s.hy - Math.abs(p.y - s.y), s.hz - Math.abs(p.z - s.z)], i = e.indexOf(Math.min(...e)); n.set(0, 0, 0).setComponent(i, Math.sign([p.x - s.x, p.y - s.y, p.z - s.z][i]) || 1); return e[i] + r; } }
    const l2 = dx * dx + dy * dy + dz * dz; if (l2 >= r * r) return 0; const l = Math.sqrt(l2); n.set(dx / l, dy / l, dz / l); return r - l;
  }
  private n0 = new V();
  /** Pushes a ball out of walls and takes the speed into the wall away. Returns how hard it hit. */
  push(p: THREE.Vector3, v: THREE.Vector3, r: number) {
    let hard = 0; for (let k = 0; k < 2; k++) for (const s of this.solids) { if (Math.abs(p.x - s.x) > s.hx + r || Math.abs(p.z - s.z) > s.hz + r || Math.abs(p.y - s.y) > s.hy + r) continue; const d = this.nearOut(s, p, r, this.n0); if (d <= 0) continue; p.addScaledVector(this.n0, d); const into = v.dot(this.n0); if (into < 0) { hard = Math.max(hard, -into); v.addScaledVector(this.n0, -into * 1.15); } }
    const edge = (k: 'x' | 'z', h: number) => { if (Math.abs(p[k]) > h) { p[k] = Math.sign(p[k]) * h; if (v[k] * p[k] > 0) v[k] *= -0.2; } }; edge('x', HALF.x); edge('z', HALF.z); if (p.y < LOW) { p.y = LOW; if (v.y < 0) v.y = 0; } if (p.y > TOP) { p.y = TOP; if (v.y > 0) v.y = 0; } return hard;
  }
  free(p: THREE.Vector3, r: number) { if (Math.abs(p.x) > HALF.x || Math.abs(p.z) > HALF.z || p.y < LOW || p.y > TOP) return false; for (const s of this.solids) if (Math.abs(p.x - s.x) <= s.hx + r && Math.abs(p.z - s.z) <= s.hz + r && Math.abs(p.y - s.y) <= s.hy + r && this.nearOut(s, p, r, this.n0) > 0) return false; return true; }

  /* ---------- the way from A to B, for the computer pilots ---------- */
  private net() {
    const nx = 17, nz = 13, ys = [3.5, 8.5, 15, 21.5, 29], at = new Map<string, number>(), p = new V(), q = new V();
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) ys.forEach((y, j) => { p.set((i / (nx - 1) * 2 - 1) * (HALF.x - 4), y, (k / (nz - 1) * 2 - 1) * (HALF.z - 4)); if (this.free(p, 1.9)) { at.set(`${i},${j},${k}`, this.nodes.length); this.nodes.push(p.clone()); } });
    for (const [key, a] of at) { const [i, j, k] = key.split(',').map(Number), l: number[] = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) { const b = at.get(`${i + x},${j + y},${k + z}`); if (b === undefined || b === a) continue; let ok = true; for (let t = 1; t < 6 && ok; t++) ok = this.free(q.lerpVectors(this.nodes[a], this.nodes[b], t / 6), 1.6); if (ok) l.push(b); } this.links[a] = l; }
  }
  private near(p: THREE.Vector3) { let b = -1, d = 1e9; this.nodes.forEach((n, i) => { const e = n.distanceToSquared(p); if (e < d && (e < 9 || this.sees(p, n))) { d = e; b = i; } }); return b; }
  /** Points to fly through, ending at b. */
  path(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
    const s = this.near(a), e = this.near(b); if (s < 0 || e < 0) return [b.clone()]; const g = new Float32Array(this.nodes.length).fill(1e9), from = new Int32Array(this.nodes.length).fill(-1), open: [number, number][] = [[0, s]], done = new Uint8Array(this.nodes.length); g[s] = 0;
    while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const c = open[m][1]; open[m] = open[open.length - 1]; open.pop(); if (c === e) break; if (done[c]) continue; done[c] = 1; for (const n of this.links[c]) { const k = g[c] + this.nodes[c].distanceTo(this.nodes[n]); if (k < g[n]) { g[n] = k; from[n] = c; open.push([k + this.nodes[n].distanceTo(this.nodes[e]), n]); } } }
    const way = [b.clone()]; for (let c = e; c >= 0 && c !== s; c = from[c]) way.unshift(this.nodes[c]); return way;
  }
  get size() { return { solids: this.solids.length, nodes: this.nodes.length, links: this.links.reduce((a, l) => a + l.length, 0), containers: this.boxes.length }; }
}
