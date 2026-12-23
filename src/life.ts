import * as THREE from 'three';
import type { World } from './world';
import { streetGrid } from './citygen';

// Everything that moves in a city: traffic that stops at red lights, people, birds, boats, an airship, a helicopter, steam, trees in the wind.
// Nothing here has physics: you can fly through it, and it costs a handful of draw calls. Cars and people live in a circle around
// the camera and are recycled when they fall behind, so about a hundred cars look like a full city.

type RGB = [number, number, number];
const rnd = Math.random, rr = (a: number, b: number) => a + rnd() * (b - a), clamp = THREE.MathUtils.clamp;

/* ---------- small geometry kit: flat-shaded, coloured per vertex, `tint` = takes the instance colour ---------- */
class Kit {
  p: number[] = []; c: number[] = []; t: number[] = []; s: number[] = [];
  tri(a: number[], b: number[], c: number[], col: RGB, tint = 0, swing: [number, number] = [0, 0]) { for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.c.push(...col); this.t.push(tint); this.s.push(...swing); } }
  quad(a: number[], b: number[], c: number[], d: number[], col: RGB, tint = 0, sw: [number, number] = [0, 0]) { this.tri(a, b, c, col, tint, sw); this.tri(a, c, d, col, tint, sw); }
  /** Box between two heights, narrower at the top if asked. Forward is +z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: RGB, tint = 0, o: { tw?: number; td?: number; sw?: [number, number]; top?: RGB } = {}) {
    const a = w / 2, e = d / 2, A = a * (o.tw ?? 1), E = e * (o.td ?? 1), Y = y + h, L = [[x - a, y, z + e], [x + a, y, z + e], [x + a, y, z - e], [x - a, y, z - e]], U = [[x - A, Y, z + E], [x + A, Y, z + E], [x + A, Y, z - E], [x - A, Y, z - E]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(L[i], L[j], U[j], U[i], col, tint, o.sw); } this.quad(U[0], U[1], U[2], U[3], o.top ?? col, tint, o.sw);
  }
  /** A side view (points z, y going round) given a width that shrinks towards the top. */
  side(pts: [number, number][], w0: number, w1: number, col: RGB, tint = 0, cols: RGB[] = [], tints: number[] = []) {
    let lo = 1e9, hi = -1e9; for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); } const W = (y: number) => (w0 + (w1 - w0) * (y - lo) / (hi - lo)) / 2, n = pts.length;
    for (let i = 0; i < n; i++) { const [z, y] = pts[i], [Z, Y] = pts[(i + 1) % n]; this.quad([-W(y), y, z], [W(y), y, z], [W(Y), Y, Z], [-W(Y), Y, Z], cols[i] ?? col, tints[i] ?? tint); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), [])) { const v = (i: number, s: number) => [s * W(pts[i][1]), pts[i][1], pts[i][0]]; this.tri(v(a, 1), v(c, 1), v(b, 1), col, tint); this.tri(v(a, -1), v(b, -1), v(c, -1), col, tint); }
  }
  wheel(x: number, z: number, r: number, w: number) { const D: RGB = [0.015, 0.015, 0.017], H: RGB = [0.3, 0.31, 0.33], N = 10, s = Math.sign(x), o = x + s * w / 2; for (let i = 0; i < N; i++) { const a = i / N * 6.28319, b = (i + 1) / N * 6.28319, p = (t: number, k: number, X: number) => [X, r + Math.sin(t) * r * k, z + Math.cos(t) * r * k]; this.quad(p(a, 1, x - w / 2), p(b, 1, x - w / 2), p(b, 1, x + w / 2), p(a, 1, x + w / 2), D); this.quad(p(a, 1, o), p(b, 1, o), p(b, 0.6, o), p(a, 0.6, o), D); this.tri(p(a, 0.6, o), p(b, 0.6, o), [o, r, z], H); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 1)); g.setAttribute('aSwing', new THREE.Float32BufferAttribute(this.s, 2)); g.computeVertexNormals(); return g; }
}
const GLASS: RGB = [0.018, 0.026, 0.034], DARK: RGB = [0.02, 0.022, 0.025], WHITE: RGB = [1, 1, 1], GREY: RGB = [0.22, 0.23, 0.24];

function sedan() {
  const k = new Kit();
  k.side([[-2.12, 0.34], [-2.2, 0.72], [-2.05, 0.96], [-1.35, 1.0], [0.85, 0.97], [1.9, 0.8], [2.18, 0.6], [2.14, 0.3]], 1.74, 1.72, WHITE, 1, [DARK], [0]);
  k.side([[-1.72, 0.98], [-1.0, 1.41], [0.12, 1.43], [0.98, 0.95]], 1.62, 1.24, GLASS); k.quad([-0.6, 1.435, 0.12], [0.6, 1.435, 0.12], [0.6, 1.42, -1.0], [-0.6, 1.42, -1.0], WHITE, 1);
  for (const x of [-0.8, 0.8]) for (const z of [-1.32, 1.36]) k.wheel(x, z, 0.33, 0.22); for (const s of [-1, 1]) k.box(s * 0.93, 0.92, 0.62, 0.2, 0.13, 0.1, WHITE, 1); k.box(0, 0.3, 2.13, 1.4, 0.2, 0.1, DARK); k.quad([-0.95, 0.03, 2.3], [0.95, 0.03, 2.3], [0.95, 0.03, -2.3], [-0.95, 0.03, -2.3], [0.004, 0.004, 0.005]);
  return k.geometry();
}
function van() {
  const k = new Kit();
  k.side([[-2.6, 0.38], [-2.65, 1.2], [-2.6, 2.2], [1.2, 2.25], [2.0, 1.32], [2.65, 1.12], [2.7, 0.36]], 1.98, 1.84, WHITE, 1, [WHITE, WHITE, WHITE, GLASS, WHITE, DARK, DARK], [1, 1, 1, 0, 1, 0, 0]);
  for (const s of [-1, 1]) k.quad([s * 0.985, 1.25, 1.75], [s * 0.985, 1.25, 0.75], [s * 0.945, 1.95, 0.75], [s * 0.945, 1.95, 1.25], GLASS); for (const x of [-0.88, 0.88]) for (const z of [-1.7, 1.75]) k.wheel(x, z, 0.37, 0.24);
  k.quad([-1.05, 0.03, 2.8], [1.05, 0.03, 2.8], [1.05, 0.03, -2.8], [-1.05, 0.03, -2.8], [0.004, 0.004, 0.005]); return k.geometry();
}
function bus() {
  const k = new Kit(); k.box(0, 0.36, 0, 2.5, 1.05, 11.4, WHITE, 1); k.box(0, 1.41, 0, 2.5, 1.1, 11.4, GLASS); k.box(0, 2.51, 0, 2.5, 0.5, 11.4, WHITE, 1, { tw: 0.94, td: 0.985 }); k.box(0, 3.0, -2.6, 1.7, 0.24, 2.6, GREY); k.box(0, 3.0, 2.2, 1.5, 0.18, 1.8, GREY);
  for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) k.box(s * 1.252, 1.41, i * 1.25, 0.03, 1.1, 0.1, WHITE, 1); for (const x of [-1.12, 1.12]) for (const z of [-3.1, 3.4]) k.wheel(x, z, 0.48, 0.3); k.quad([-1.35, 0.03, 5.9], [1.35, 0.03, 5.9], [1.35, 0.03, -5.9], [-1.35, 0.03, -5.9], [0.004, 0.004, 0.005]);
  return k.geometry();
}
function person() {
  const k = new Kit(), skin: RGB = [0.52, 0.33, 0.23], leg: RGB = [0.035, 0.045, 0.075], shoe: RGB = [0.02, 0.02, 0.02];
  for (const s of [-1, 1]) { k.box(s * 0.09, 0.08, 0, 0.15, 0.78, 0.17, leg, 0, { sw: [s * 0.55, 0.86], tw: 1.1 }); k.box(s * 0.09, 0, 0.05, 0.12, 0.08, 0.27, shoe, 0, { sw: [s * 0.55, 0.86] }); k.box(s * 0.255, 0.8, 0, 0.09, 0.6, 0.11, WHITE, 1, { sw: [-s * 0.5, 1.4] }); k.box(s * 0.255, 0.7, 0, 0.08, 0.1, 0.09, skin, 0, { sw: [-s * 0.5, 1.4] }); }
  k.box(0, 0.84, 0, 0.36, 0.6, 0.21, WHITE, 1, { tw: 1.12 }); k.box(0, 1.44, 0, 0.11, 0.08, 0.11, skin); k.box(0, 1.5, 0, 0.17, 0.12, 0.2, skin, 0, { tw: 1.1 }); k.box(0, 1.62, -0.005, 0.19, 0.12, 0.22, [0.05, 0.035, 0.025], 0, { tw: 0.75, td: 0.75 });
  return k.geometry();
}
function bird() { const k = new Kit(), c: RGB = [0.05, 0.055, 0.06], w: RGB = [0.09, 0.095, 0.1]; k.tri([0, 0, 0.26], [0.05, 0, 0], [-0.05, 0, 0], c); k.tri([0.05, 0, 0], [0, 0, -0.24], [-0.05, 0, 0], c); for (const s of [-1, 1]) { k.tri([0, 0, 0.09], [s * 0.3, 0, 0.03], [0, 0, -0.08], w); k.tri([s * 0.3, 0, 0.03], [s * 0.56, 0, -0.1], [0, 0, -0.08], w); } return k.geometry(); }
function boat() { const k = new Kit(); k.side([[-9, 0.1], [-9.2, 1.5], [8.6, 1.9], [6.5, 0.1]], 3.4, 4.6, WHITE, 1, [WHITE, [0.32, 0.22, 0.13], WHITE, DARK], [1, 0, 1, 0]); k.box(0, 1.5, -1.5, 3.4, 1.15, 10.5, GLASS); k.box(0, 2.65, -1.5, 3.7, 0.16, 11, WHITE); k.box(0, 2.8, 2, 2.2, 1.1, 2.4, WHITE, 0, { tw: 0.85 }); return k.geometry(); }

/** Standard material that understands the kit's attributes. `mode` picks what the shader animates. */
function material(time: { value: number }, mode: '' | 'walk' | 'flap', o: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, ...o });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = time; let v = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTint; attribute vec2 aSwing; attribute float aPhase; uniform float uTime;');
    v = v.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.xyz = color.xyz * mix(vec3(1.), instanceColor.xyz, aTint);\n#endif');
    if (mode === 'walk') v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float an = sin(uTime * 6.4 + aPhase) * aSwing.x, sy = transformed.y - aSwing.y; if (aSwing.y > 0.) { transformed.y = aSwing.y + sy * cos(an) - transformed.z * sin(an); transformed.z = sy * sin(an) + transformed.z * cos(an); } transformed.y += abs(cos(uTime * 6.4 + aPhase)) * .035; }');
    if (mode === 'flap') v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float g = smoothstep(-.35, .35, sin(uTime * .7 + aPhase)); transformed.y += abs(transformed.x) * sin(uTime * (11. + mod(aPhase, 2.)) + aPhase) * .8 * g + abs(transformed.x) * .25 * (1. - g); }');
    s.vertexShader = v;
  };
  m.customProgramCacheKey = () => 'life' + mode; return m;
}
const phases = (g: THREE.BufferGeometry, n: number) => { g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, () => rnd() * 40), 1)); return g; };
const dotTex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.8)'); q.addColorStop(0.45, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

/* ---------- streets ---------- */
interface Seg { p: Float32Array; cum: Float32Array; len: number; off: number; walk: number; loop: boolean; at: ({ s: number; i: number }[] | undefined)[]; nogo: boolean }      // p = x, y, z …
interface Car { seg: number; s: number; d: 1 | -1; x: number; y: number; z: number; h: number; v: number; vmax: number; kind: number; i: number; size: number; dead: boolean; turn: number; L: number }
interface Walker { seg: number; s: number; d: 1 | -1; side: number; v: number; x: number; y: number; z: number; h: number; jit: number }
const LEFT = ['london', 'tokyo', 'nairobi', 'thimphu'];      // these cities drive on the left
const PAINT = [0xc9ced2, 0xe8e8e6, 0x15181b, 0x3b4046, 0x7a1b18, 0x1d3f68, 0x2c4a38, 0x8a8f94, 0xb9770f].map(h => { const c = new THREE.Color(h); return c; }), CLOTH = [0x7a2b2b, 0x24507a, 0xd8d2c4, 0x2c2f33, 0x4d6b45, 0xb98a2e, 0x6b4a7a, 0x9aa3aa].map(h => new THREE.Color(h)), BUS = [0xb3221c, 0x1b6a8c, 0xd9d9d4].map(h => new THREE.Color(h));

export class Life {
  group = new THREE.Group();
  private time = { value: 0 }; private segs: Seg[] = []; private roads: number[] = []; private paths: number[] = []; private near: number[] = []; private nearAt = new THREE.Vector3(1e9, 0, 0);
  private cars: Car[] = []; private carM: THREE.InstancedMesh[] = []; private lampM: THREE.InstancedMesh[] = []; private beamM: THREE.InstancedMesh | null = null; private lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  private folk: Walker[] = []; private folkM: THREE.InstancedMesh | null = null;
  private flocks: { c: THREE.Vector3; a: number; r: number; n: number; y: number; sp: number }[] = []; private birdM: THREE.InstancedMesh | null = null; private birds: { p: THREE.Vector3; v: THREE.Vector3; o: THREE.Vector3; f: number }[] = [];
  private boats: { x: number; z: number; y: number; h: number; v: number }[] = []; private boatM: THREE.InstancedMesh | null = null; private wake: THREE.InstancedMesh | null = null;
  private signals: { m: THREE.InstancedMesh; ax: number[] } | null = null; private sigState = -1;
  private ship: THREE.Group; private heli: THREE.Group; private jet: THREE.Group; private rotor: THREE.Object3D[] = []; private blink: THREE.MeshBasicMaterial;
  private steam: { pts: THREE.Points; src: number[][]; a: Float32Array; k: Float32Array } | null = null; private water: THREE.Texture[] = [];
  private side = 1; private top = 130; private grid = false; private big: boolean;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private P = new THREE.Vector3(); private S = new THREE.Vector3(); private E = new THREE.Euler();

  constructor(private world: World, lite: boolean) {
    const cap = world.capital; this.big = !lite; this.group.name = 'life'; this.grid = !cap && world.original;
    if (cap) { this.side = LEFT.includes(cap.data.head.id) ? -1 : 1; this.realStreets(); } else if (this.grid) this.gridStreets();
    const nCar = lite ? 54 : 130, nFolk = lite ? 60 : 170, std = material(this.time, '', { roughness: 0.32, metalness: 0.25 });
    if (this.roads.length) {
      const geos = [sedan(), van(), bus()], share = [0.76, 0.17, 0.07];
      geos.forEach((g, k) => { const n = Math.max(2, Math.round(nCar * share[k])), m = new THREE.InstancedMesh(phases(g, n), std, n); this.prep(m, 'cars', true); this.carM.push(m); const b = new THREE.InstancedMesh(this.lampGeo(k), this.lampMat, n); b.instanceMatrix = m.instanceMatrix; this.prep(b, 'carlights'); this.lampM.push(b);
        for (let i = 0; i < n; i++) { this.cars.push({ seg: 0, s: 0, d: 1, x: 0, y: -900, z: 0, h: 0, v: 5, vmax: k === 2 ? rr(8, 10) : rr(9.5, 14), kind: k, i, size: 0, dead: true, turn: 0, L: k === 2 ? 11.6 : k ? 5.4 : 4.4 }); m.setColorAt(i, k === 2 ? BUS[i % 3] : PAINT[Math.floor(rnd() * PAINT.length)]); } });
      const bg = new THREE.PlaneGeometry(5, 14).rotateX(-Math.PI / 2).translate(0, 0.07, 9.4), bm = new THREE.MeshBasicMaterial({ map: this.beamTex(), color: 0xffe9c4, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }); this.beamM = new THREE.InstancedMesh(bg, bm, nCar); this.prep(this.beamM, 'beams'); this.beamM.renderOrder = 2;
    }
    if (this.paths.length) { const m = this.folkM = new THREE.InstancedMesh(phases(person(), nFolk), material(this.time, 'walk', { roughness: 0.9 }), nFolk); this.prep(m, 'people', !lite); for (let i = 0; i < nFolk; i++) { this.folk.push({ seg: 0, s: 0, d: 1, side: 1, v: rr(1.05, 1.6), x: 1e9, y: 0, z: 0, h: 0, jit: rr(-0.55, 0.55) }); m.setColorAt(i, CLOTH[Math.floor(rnd() * CLOTH.length)]); } }
    // birds
    const nb = lite ? 28 : 64, bm = this.birdM = new THREE.InstancedMesh(phases(bird(), nb), material(this.time, 'flap', { roughness: 0.9 }), nb); this.prep(bm, 'birds'); const b0 = world.bounds.getCenter(new THREE.Vector3());
    for (let f = 0; f < (lite ? 2 : 4); f++) this.flocks.push({ c: new THREE.Vector3(b0.x + rr(-160, 160), 0, b0.z + rr(-160, 160)), a: rnd() * 6, r: rr(50, 110), n: 0, y: rr(26, 60), sp: rr(0.07, 0.12) * (f % 2 ? 1 : -1) });
    for (let i = 0; i < nb; i++) { const f = i % this.flocks.length; this.birds.push({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(0, 0, 1), o: new THREE.Vector3(rr(-9, 9), rr(-3, 3), rr(-9, 9)), f }); }
    if (cap) this.harbour(lite ? 4 : 9);
    if (this.grid) { this.trafficLights(); }
    this.top = Math.max(100, Math.min(280, world.bounds.max.y + 25));
    this.blink = new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false }); this.ship = this.airship(); this.heli = this.helicopter(); this.jet = this.airliner(); this.group.add(this.ship, this.heli, this.jet);
    if (this.grid) this.smoke(lite); this.sway(); world.scene.add(this.group);
  }
  private prep(m: THREE.InstancedMesh, name: string, shadow = false) { m.name = name; m.frustumCulled = false; m.castShadow = shadow; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
  private beamTex() { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!; for (const x of [22, 42]) { const q = g.createRadialGradient(x, 126, 2, x, 90, 92); q.addColorStop(0, 'rgba(255,255,255,.55)'); q.addColorStop(0.5, 'rgba(255,255,255,.14)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 128); } g.globalCompositeOperation = 'destination-in'; const e = g.createLinearGradient(0, 0, 64, 0); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(0.3, '#000'); e.addColorStop(0.7, '#000'); e.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = e; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.flipY = false; return t; }
  private lampGeo(kind: number) { const k = new Kit(), z = [2.2, 2.71, 5.72][kind], b = [-2.21, -2.67, -5.72][kind], x = [0.66, 0.8, 0.98][kind], y = [0.62, 0.72, 0.62][kind], Y = [0.74, 1.0, 0.8][kind], w = 0.17; for (const s of [-1, 1]) { k.quad([s * x - w, y - 0.06, z], [s * x + w, y - 0.06, z], [s * x + w, y + 0.09, z - 0.05], [s * x - w, y + 0.09, z - 0.05], [1, 0.93, 0.8]); k.quad([s * x - w, Y - 0.05, b], [s * x + w, Y - 0.05, b], [s * x + w, Y + 0.07, b + 0.02], [s * x - w, Y + 0.07, b + 0.02], [1, 0.03, 0.02]); } if (kind === 2) k.quad([-0.8, 2.56, 5.74], [0.8, 2.56, 5.74], [0.8, 2.86, 5.72], [-0.8, 2.86, 5.72], [1, 0.62, 0.12]); return k.geometry(); }

  /* ---------- streets: Meridian's grid, or the real road map ---------- */
  private add(pts: number[][], w: number, o: { walk?: number; loop?: boolean; road?: boolean; off?: number; nogo?: boolean }) {
    const p = new Float32Array(pts.length * 3), cum = new Float32Array(pts.length); pts.forEach((q, i) => { p.set(q, i * 3); if (i) cum[i] = cum[i - 1] + Math.hypot(q[0] - pts[i - 1][0], q[2] - pts[i - 1][2]); }); const len = cum[pts.length - 1]; if (len < 6) return -1;
    const id = this.segs.push({ p, cum, len, off: o.off ?? Math.min(2.4, w / 4), walk: o.walk ?? 0, loop: !!o.loop, at: new Array(pts.length), nogo: !!o.nogo }) - 1; if (o.road) this.roads.push(id); if (o.walk || o.loop) this.paths.push(id); return id;
  }
  private join(key: (i: number, s: Seg) => string) { const map = new Map<string, { s: number; i: number }[]>(); for (const id of this.roads) { const s = this.segs[id]; for (let i = 0; i < s.cum.length; i++) { const k = key(i, s), l = map.get(k); if (l) l.push({ s: id, i }); else map.set(k, [{ s: id, i }]); } } for (const l of map.values()) if (l.length > 1) for (const a of l) this.segs[a.s].at[a.i] = l.filter(b => b.s !== a.s); }
  private gridStreets() {
    const { lines, curb, viaduct } = streetGrid, P = lines[1] - lines[0];
    for (const c of lines) for (let b = 0; b + 1 < lines.length; b++) { this.add([[c, 0, lines[b]], [c, 0, lines[b] + P / 2], [c, 0, lines[b + 1]]], 18, { road: true, off: 2.3 }); this.add([[lines[b], 0, c], [lines[b] + P / 2, 0, c], [lines[b + 1], 0, c]], 18, { road: true, off: 2.3 }); }
    this.join((i, s) => `${Math.round(s.p[i * 3])},${Math.round(s.p[i * 3 + 2])}`);
    const v: number[][] = []; for (let z = -viaduct.half + 4; z <= viaduct.half - 4; z += 24) v.push([viaduct.x, viaduct.y, z]); this.add(v, 13, { road: true, off: 3 });
    for (let a = 0; a + 1 < lines.length; a++) for (let b = 0; b + 1 < lines.length; b++) { const x = lines[a] + P / 2, z = lines[b] + P / 2, h = 40.6; this.add([[x - h, curb, z - h], [x + h, curb, z - h], [x + h, curb, z + h], [x - h, curb, z + h], [x - h, curb, z - h]], 0, { loop: true }); }
  }
  private realStreets() {
    const cap = this.world.capital!, d = cap.data.s, half = cap.half - 30, br: { p: number[][]; w: number }[] = [];
    for (const o = { i: 0 }; o.i < (d.bridges?.length ?? 0);) { const n = d.bridges[o.i++], w = d.bridges[o.i++] / 20, k = d.bridges[o.i++], p: number[][] = []; for (let i = 0; i < n; i++) p.push([d.bridges[o.i++] / 10, d.bridges[o.i++] / 10, d.bridges[o.i++] / 10]); if (!k) br.push({ p, w }); }
    const deck = (x: number, z: number) => { let y = NaN, best = 1e9; for (const b of br) for (let i = 0; i + 1 < b.p.length; i++) { const [ax, az, ay] = b.p[i], [bx, bz, by] = b.p[i + 1]; if (x < Math.min(ax, bx) - 9 || x > Math.max(ax, bx) + 9 || z < Math.min(az, bz) - 9 || z > Math.max(az, bz) + 9) continue; const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2, 0, 1), q = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z); if (q < b.w + 0.5 && q < best) { best = q; y = ay + (by - ay) * t + 0.1; } } return y; };
    for (const o = { i: 0 }; o.i < d.roads.length;) {
      const n = d.roads[o.i++], w = d.roads[o.i++] / 10, k = d.roads[o.i++], raw: number[][] = []; let x = 0, z = 0; for (let i = 0; i < n; i++) { x += d.roads[o.i++]; z += d.roads[o.i++]; raw.push([x / 10, z / 10]); } if (k !== 0 || w < 5) continue;
      let run: number[][] = []; const flush = () => { if (run.length > 1) this.add(run, w, { road: true, walk: w >= 6 ? w / 2 + 1.3 : 0 }); run = []; };
      for (let i = 0; i < n; i++) { const [ax, az] = raw[i]; if (Math.abs(ax) > half || Math.abs(az) > half) { flush(); continue; } const at = (X: number, Z: number) => { const y = deck(X, Z); if (Number.isNaN(y) && cap.wet(X, Z)) { flush(); return; } run.push([X, Number.isNaN(y) ? cap.base(X, Z) + 0.03 : y, Z]); }; at(ax, az); if (i + 1 < n) { const [bx, bz] = raw[i + 1], m = Math.floor(Math.hypot(bx - ax, bz - az) / 9); if (Math.abs(bx) <= half && Math.abs(bz) <= half) for (let q = 1; q <= m; q++) at(ax + (bx - ax) * q / (m + 1), az + (bz - az) * q / (m + 1)); } } flush();
    }
    this.join((i, s) => `${Math.round(s.p[i * 3])},${Math.round(s.p[i * 3 + 2])}`);
  }
  /** Point and direction on a street at distance s. */
  private o = { x: 0, y: 0, z: 0, dx: 0, dz: 1, i: 0 };
  private on(g: Seg, s: number) { s = clamp(s, 0, g.len); let lo = 0, hi = g.cum.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.cum[m] <= s) lo = m; else hi = m - 1; } const i = lo * 3, l = g.cum[lo + 1] - g.cum[lo] || 1, t = (s - g.cum[lo]) / l, o = this.o, p = g.p; o.dx = (p[i + 3] - p[i]) / l; o.dz = (p[i + 5] - p[i + 2]) / l; o.x = p[i] + (p[i + 3] - p[i]) * t; o.y = p[i + 1] + (p[i + 4] - p[i + 1]) * t; o.z = p[i + 2] + (p[i + 5] - p[i + 2]) * t; o.i = lo; return o; }
  /** Streets within reach of the camera; rebuilt only after it has moved a good way. */
  private scan(f: THREE.Vector3) { if (this.nearAt.distanceToSquared(f) < 60 * 60 && this.near.length) return; this.nearAt.copy(f); this.near = this.roads.concat(this.paths.filter(i => !this.roads.includes(i))).filter(i => { const p = this.segs[i].p, n = p.length, m = Math.floor(n / 6) * 3; return [0, m, n - 3].some(k => (p[k] - f.x) ** 2 + (p[k + 2] - f.z) ** 2 < 470 * 470); }); }
  private pickSeg(road: boolean) { for (let k = 0; k < 12; k++) { const i = this.near[Math.floor(rnd() * this.near.length)], g = this.segs[i]; if (g && (road ? !g.loop : g.loop || g.walk > 0)) return i; } return -1; }

  /* ---------- traffic ---------- */
  private spawnCar(c: Car, f: THREE.Vector3, first: boolean) {
    const id = this.pickSeg(true); if (id < 0) return; const g = this.segs[id]; if (c.kind === 2 && g.off < 1.9) return; const s = rnd() * g.len, d = rnd() < 0.5 ? 1 : -1, o = this.on(g, s), q = Math.hypot(o.x - f.x, o.z - f.z); if (q > 440 || !first && q < 130) return;
    const x = o.x - o.dz * d * g.off * this.side, z = o.z + o.dx * d * g.off * this.side; for (const e of this.cars) if (!e.dead && Math.abs(e.x - x) + Math.abs(e.z - z) < 13) return;
    Object.assign(c, { seg: id, s, d, x, y: o.y, z, h: Math.atan2(o.dx * d, o.dz * d), v: c.vmax * 0.6, size: 0, dead: false, turn: 0 });
  }
  /** Which way has green? 0 = north-south, 1 = clearing, 2 = east-west, 3 = clearing. */
  private phase() { const t = this.time.value % 26; return t < 10 ? 0 : t < 13 ? 1 : t < 23 ? 2 : 3; }
  private traffic(dt: number, f: THREE.Vector3, night: number) {
    const ph = this.phase(), n = this.cars.length, cars = this.cars, lines = this.grid ? streetGrid.lines : null, P = lines ? lines[1] - lines[0] : 1; let bi = 0;
    for (const c of cars) {
      if (c.dead) { if (rnd() < 0.3) this.spawnCar(c, f, this.time.value < 1.2); if (c.dead) { this.put(this.carM[c.kind], c.i, 0, -900, 0, 0, 0); continue; } }
      const g = this.segs[c.seg], fx = Math.sin(c.h), fz = Math.cos(c.h); let want = c.vmax * (g.off < 1.8 ? 0.6 : 1);
      // the point on the lane a little ahead: the car steers towards it, which rounds the corners by itself
      const look = 3.2 + c.v * 0.42 + c.L * 0.2, o = this.on(g, c.s + look * c.d), past = Math.max(0, c.d > 0 ? c.s + look - g.len : look - c.s), tx = o.x - o.dz * c.d * g.off * this.side + o.dx * c.d * past, tz = o.z + o.dx * c.d * g.off * this.side + o.dz * c.d * past;
      let dh = Math.atan2(tx - c.x, tz - c.z) - c.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); want = Math.min(want, Math.max(3.6, c.vmax * (1 - Math.abs(dh) * 1.5)));
      for (let k = 0; k < n; k++) { const e = cars[k]; if (e === c || e.dead) continue; const dx = e.x - c.x, dz = e.z - c.z; if (dx > 32 || dx < -32 || dz > 32 || dz < -32 || Math.abs(e.y - c.y) > 4) continue; const along = dx * fx + dz * fz, across = Math.abs(dx * fz - dz * fx); if (along > 0 && across < 1.9 && Math.sin(e.h) * fx + Math.cos(e.h) * fz > 0.2) want = Math.min(want, Math.max(0, (along - (c.L + e.L) / 2 - 2.2) * 0.9)); }
      if (lines && c.y < 3) { const ns = Math.abs(fz) > 0.9, ew = Math.abs(fx) > 0.9; if (ns || ew) { const v = ns ? c.z : c.x, dir = Math.sign(ns ? fz : fx), nx = lines[0] + (dir > 0 ? Math.ceil((v - lines[0] + 11) / P) : Math.floor((v - lines[0] - 11) / P)) * P, stop = (nx - v) * dir - 11.5 - c.L / 2; if (ph !== (ns ? 0 : 2) && stop > -1.5 && stop < 30) want = Math.min(want, Math.max(0, stop * 0.75)); } }
      c.v += clamp(want - c.v, -9 * dt, 2.8 * dt); if (c.v < 0.05) c.v = 0; const step = c.v * dt;
      c.h += clamp(dh * 4.2 * dt, -c.v * dt / 4.4, c.v * dt / 4.4); c.x += Math.sin(c.h) * step; c.z += Math.cos(c.h) * step; const i0 = this.on(g, c.s).i + (c.d > 0 ? 1 : 0); c.s += step * c.d; const i1 = this.on(g, c.s).i + (c.d > 0 ? 1 : 0); c.y += (this.o.y - c.y) * Math.min(1, dt * 8);
      const end = c.d > 0 ? c.s >= g.len : c.s <= 0, node = end ? (c.d > 0 ? g.cum.length - 1 : 0) : i1 !== i0 ? (c.d > 0 ? i0 : i0) : -1, ways = node >= 0 ? g.at[node] : undefined;
      if (ways && (end || rnd() < 0.3)) {
        let best = -1, bd: 1 | -1 = 1, bs = -1; for (const w of ways) { const q = this.segs[w.s]; for (const d of [1, -1] as const) { const j = w.i + d; if (j < 0 || j >= q.cum.length) continue; const ax = q.p[j * 3] - q.p[w.i * 3], az = q.p[j * 3 + 2] - q.p[w.i * 3 + 2], l = Math.hypot(ax, az) || 1, dot = (ax * fx + az * fz) / l, cr = (ax * fz - az * fx) / l * this.side; if (dot < -0.45 || c.kind === 2 && q.off < 1.9) continue; const score = rnd() + (dot > 0.8 ? 0.55 : 0) - (cr > 0.4 ? 0.3 : 0); if (score > bs) { bs = score; best = w.s; bd = d; c.turn = w.i; } } }
        if (best >= 0) { c.seg = best; c.d = bd; c.s = this.segs[best].cum[c.turn]; } else if (end) c.L = -Math.abs(c.L);
      } else if (end) c.L = -Math.abs(c.L);                  // nowhere to go: shrink away, come back elsewhere
      const far = (c.x - f.x) ** 2 + (c.z - f.z) ** 2 > 500 * 500; if (far || c.L < 0) { c.size -= dt * 2.5; if (c.size <= 0) { c.dead = true; c.size = 0; c.L = Math.abs(c.L); } } else c.size = Math.min(1, c.size + dt * 2);
      const sc = Math.max(0.001, c.size); this.put(this.carM[c.kind], c.i, c.x, c.y, c.z, c.h, sc); if (this.beamM && night > 0.25 && bi < this.beamM.count) this.put(this.beamM, bi++, c.x + Math.sin(c.h) * (c.kind === 2 ? 3.4 : 0), c.y, c.z + Math.cos(c.h) * (c.kind === 2 ? 3.4 : 0), c.h, sc);
    }
    for (const m of this.carM) m.instanceMatrix.needsUpdate = true; if (this.beamM) { this.beamM.visible = night > 0.25; for (; bi < this.beamM.count; bi++) this.put(this.beamM, bi, 0, -900, 0, 0, 0); this.beamM.instanceMatrix.needsUpdate = true; (this.beamM.material as THREE.MeshBasicMaterial).opacity = night * 0.75; }
    this.lampMat.color.setScalar(0.35 + night * 1.9);
  }
  private put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, h: number, s: number) { const a = m.instanceMatrix.array as Float32Array, k = i * 16, c = Math.cos(h) * s, n = Math.sin(h) * s; a[k] = c; a[k + 1] = 0; a[k + 2] = -n; a[k + 3] = 0; a[k + 4] = 0; a[k + 5] = s; a[k + 6] = 0; a[k + 7] = 0; a[k + 8] = n; a[k + 9] = 0; a[k + 10] = c; a[k + 11] = 0; a[k + 12] = x; a[k + 13] = y; a[k + 14] = z; a[k + 15] = 1; }
  private trafficLights() {
    const L = streetGrid.lines, pole = new Kit(), at: number[][] = [], ax: number[] = []; pole.box(0, 0, 0, 0.16, 5.4, 0.16, [0.05, 0.055, 0.06]); pole.box(0, 5.2, 2.1, 0.1, 0.1, 4.2, [0.05, 0.055, 0.06]); pole.box(0, 4.75, 4.1, 0.42, 1.15, 0.3, [0.02, 0.022, 0.024]);
    for (let a = 1; a + 1 < L.length; a++) for (let b = 1; b + 1 < L.length; b++) for (let q = 0; q < 4; q++) { at.push([L[a], L[b], q * Math.PI / 2]); ax.push(q % 2); }
    const m = new THREE.InstancedMesh(phases(pole.geometry(), at.length), material(this.time, '', { roughness: 0.6 }), at.length), bulb = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 12), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }), at.length * 3);
    // the arm reaches over the lane of the traffic it stops, on the far side of the crossing
    at.forEach(([x, z, h], i) => { const f = [Math.sin(h), Math.cos(h)], r = [Math.cos(h) * -this.side, -Math.sin(h) * -this.side], px = x + f[0] * 9.7 + r[0] * -9.7, pz = z + f[1] * 9.7 + r[1] * -9.7, yaw = Math.atan2(r[0], r[1]); this.put(m, i, px, 0.15, pz, yaw, 1); const hx = px + r[0] * 4.1 - f[0] * 0.17, hz = pz + r[1] * 4.1 - f[1] * 0.17; for (let k = 0; k < 3; k++) this.put(bulb, i * 3 + k, hx, 5.86 - k * 0.36, hz, h + Math.PI, 1); });
    m.name = 'signals'; bulb.name = 'signal lamps'; m.castShadow = this.big; this.group.add(m, bulb); bulb.computeBoundingSphere(); m.computeBoundingSphere(); const c = new THREE.Color(0); for (let i = 0; i < bulb.count; i++) bulb.setColorAt(i, c); this.signals = { m: bulb, ax };
  }
  private showSignals() {
    const s = this.signals; if (!s) return; const t = this.time.value % 26, st = t < 10 ? 0 : t < 11.6 ? 1 : t < 13 ? 2 : t < 23 ? 3 : t < 24.6 ? 4 : 5; if (st === this.sigState) return; this.sigState = st;
    const c = new THREE.Color(); s.ax.forEach((a, i) => { const on = a === 0 ? (st === 0 ? 2 : st === 1 ? 1 : 0) : st === 3 ? 2 : st === 4 ? 1 : 0; for (let k = 0; k < 3; k++) s.m.setColorAt(i * 3 + k, c.setRGB(...(k === on ? [[2.4, 0.12, 0.06], [2.2, 1.1, 0.05], [0.1, 2, 0.5]] : [[0.06, 0.008, 0.006], [0.05, 0.03, 0.004], [0.005, 0.045, 0.015]])[k] as RGB)); }); s.m.instanceColor!.needsUpdate = true;
  }

  /* ---------- people ---------- */
  private people(dt: number, f: THREE.Vector3) {
    const m = this.folkM; if (!m) return; this.folk.forEach((w, i) => {
      if ((w.x - f.x) ** 2 + (w.z - f.z) ** 2 > 210 * 210) { const id = this.pickSeg(false); if (id < 0) { this.put(m, i, 0, -900, 0, 0, 0); return; } const g = this.segs[id], s = rnd() * g.len, o = this.on(g, s); if ((o.x - f.x) ** 2 + (o.z - f.z) ** 2 > 200 * 200) { this.put(m, i, 0, -900, 0, 0, 0); return; } w.seg = id; w.s = s; w.d = rnd() < 0.5 ? 1 : -1; w.side = rnd() < 0.5 ? 1 : -1; w.x = NaN; }
      const g = this.segs[w.seg]; w.s += w.v * dt * w.d; if (g.loop) w.s = (w.s + g.len) % g.len; else if (w.s < 0 || w.s > g.len) { w.d = w.d > 0 ? -1 : 1; w.s = clamp(w.s, 0, g.len); }
      const o = this.on(g, w.s), off = g.loop ? w.jit : (g.walk + w.jit * 0.6) * w.side, x = o.x - o.dz * off, z = o.z + o.dx * off, h = Math.atan2(o.dx * w.d, o.dz * w.d); if (Number.isNaN(w.x)) { w.x = x; w.z = z; w.h = h; }
      const e = 1 - Math.exp(-dt * 3); w.x += (x - w.x) * e; w.z += (z - w.z) * e; w.h += Math.atan2(Math.sin(h - w.h), Math.cos(h - w.h)) * e; this.put(m, i, w.x, o.y + (g.loop ? 0 : 0.02), w.z, w.h, 1);
    }); m.instanceMatrix.needsUpdate = true;
  }

  /* ---------- birds: loose flocks that scatter when you come close ---------- */
  private flap(dt: number, drone: THREE.Vector3 | null) {
    const m = this.birdM!; for (const f of this.flocks) f.a += f.sp * dt * 1.6;
    this.birds.forEach((b, i) => {
      const f = this.flocks[b.f], t = this.time.value, base = this.world.base(f.c.x, f.c.z), T = this.P.set(f.c.x + Math.cos(f.a) * f.r + b.o.x + Math.sin(t * 0.5 + i) * 3, base + f.y + Math.sin(f.a * 2.3) * 8 + b.o.y + Math.sin(t * 0.8 + i * 1.7) * 1.2, f.c.z + Math.sin(f.a) * f.r + b.o.z + Math.cos(t * 0.45 + i * 2) * 3);
      if (b.p.y < -50) b.p.copy(T); T.sub(b.p).multiplyScalar(0.8); T.clampLength(0, 13); if (drone) { const d = this.S.copy(b.p).sub(drone), l = d.length(); if (l < 18) T.addScaledVector(d, (18 - l) * 1.6 / Math.max(l, 0.5)); } b.v.lerp(T, 1 - Math.exp(-dt * 1.8)); b.p.addScaledVector(b.v, dt);
      const v = b.v, h = Math.atan2(v.x, v.z), l = Math.hypot(v.x, v.z); this.Q.setFromEuler(this.E.set(-Math.atan2(v.y, Math.max(l, 2)) * 0.7, h, 0, 'YXZ')); m.setMatrixAt(i, this.M.compose(b.p, this.Q, this.S.setScalar(1.25)));
    }); m.instanceMatrix.needsUpdate = true;
  }

  /* ---------- boats ---------- */
  private harbour(n: number) {
    const cap = this.world.capital!, h = Math.min(700, cap.half - 20), ok = (x: number, z: number) => [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].every(([a, b]) => cap.wet(x + a, z + b));
    for (let k = 0; k < 900 && this.boats.length < n; k++) { const x = rr(-h, h), z = rr(-h, h); if (!ok(x, z) || this.boats.some(b => Math.hypot(b.x - x, b.z - z) < 70)) continue; let best = 0, bl = 0; for (let a = 0; a < 12; a++) { const an = a / 12 * 6.283; let l = 0; while (l < 200 && ok(x + Math.sin(an) * l, z + Math.cos(an) * l)) l += 12; if (l > bl) { bl = l; best = an; } } if (bl < 60) continue; const y = cap.level(x, z); if (Number.isNaN(y)) continue; this.boats.push({ x, z, y: y + 0.12, h: best, v: rr(2.2, 4.4) }); }
    if (!this.boats.length) return; const c = this.boats.length, m = this.boatM = new THREE.InstancedMesh(phases(boat(), c), material(this.time, '', { roughness: 0.5 }), c); this.prep(m, 'boats', true); this.boats.forEach((_, i) => m.setColorAt(i, new THREE.Color([0xf0efe9, 0x1f3d57, 0x7a2320, 0xe6e2d4][i % 4])));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.06, 7, -7, 0.06, -34, 7, 0.06, -34], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 0.5, 1, 1, 1, 0, 1, 1, 1, 0], 4)); g.setIndex([0, 1, 2]); this.wake = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xbfd0d4, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.4 }), c); this.prep(this.wake, 'wakes');
  }
  private sail(dt: number, day: number) {
    const m = this.boatM; if (!m) return; const cap = this.world.capital!, free = (b: { x: number; z: number }, h: number, l: number) => cap.wet(b.x + Math.sin(h) * l, b.z + Math.cos(h) * l) && Math.abs(b.x) < 760 && Math.abs(b.z) < 760;
    this.boats.forEach((b, i) => { let turn = 0; if (!free(b, b.h, 42)) { const l = [0.35, 0.8, 1.4, 2.2].find(a => free(b, b.h + a, 42)) ?? 9, r = [0.35, 0.8, 1.4, 2.2].find(a => free(b, b.h - a, 42)) ?? 9; turn = l < r ? 1 : -1; } else { const l = free(b, b.h + 0.6, 22), r = free(b, b.h - 0.6, 22); turn = l === r ? 0 : l ? 0.4 : -0.4; }
      b.h += turn * 0.22 * dt; const v = free(b, b.h, 12) ? b.v : 0.4; b.x += Math.sin(b.h) * v * dt; b.z += Math.cos(b.h) * v * dt; this.put(m, i, b.x, b.y - 0.25 + Math.sin(this.time.value * 0.9 + i) * 0.06, b.z, b.h, 1); this.put(this.wake!, i, b.x, b.y, b.z, b.h, 1); });
    m.instanceMatrix.needsUpdate = this.wake!.instanceMatrix.needsUpdate = true; (this.wake!.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.32 * day;
  }

  /* ---------- in the sky ---------- */
  private airship() {
    const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d')!; x.fillStyle = '#e9ecee'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#c4ccd2'; for (let i = 0; i < 1024; i += 64) x.fillRect(i, 0, 2, 256); x.fillStyle = '#0f6f96'; x.fillRect(0, 168, 1024, 12); x.fillRect(0, 76, 1024, 12); x.font = '700 58px "Space Grotesk", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const u of [256, 768]) x.fillText('SKYLINE', u, 130);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const pts: THREE.Vector2[] = []; for (let i = 0; i <= 26; i++) { const u = i / 26, r = 6.4 * Math.sin(Math.PI * u ** 0.78) ** 0.62; pts.push(new THREE.Vector2(Math.max(0.001, r), (0.5 - u) * 46)); }
    // the skin: u runs round the hull, so turn the picture to read along the side
    const hull = new THREE.LatheGeometry(pts, 40), uv = hull.attributes.uv, p = hull.attributes.position; hull.rotateX(Math.PI / 2); for (let i = 0; i < p.count; i++) { const s = p.getX(i) >= 0 ? 1 : -1; uv.setXY(i, 0.5 + s * -p.getZ(i) / 46 * 1.0, 0.5 + p.getY(i) / 13.2); } const skin = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.06, side: THREE.DoubleSide }); g.add(new THREE.Mesh(hull, skin)); g.userData.skin = skin;
    const k = new Kit(); for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a), cy = Math.sin(a), v = (r: number, z: number, w: number) => [cx * r - cy * w, cy * r + cx * w, z]; for (const w of [-0.2, 0.2]) { k.tri(v(3, -14, w), v(9.6, -20.5, w), v(9.6, -24, w), [0.05, 0.3, 0.42]); k.tri(v(3, -14, w), v(9.6, -24, w), v(2.4, -22, w), [0.05, 0.3, 0.42]); } } k.box(0, -9.1, 3, 2.4, 2.4, 8.5, [0.55, 0.57, 0.6], 0, { tw: 1.15, td: 1.1 }); k.box(0, -8.2, 3.2, 2.62, 0.8, 8.2, GLASS); for (const s of [-1, 1]) k.box(s * 2.6, -8, 1, 0.9, 0.9, 2, [0.1, 0.1, 0.11]);
    const kg = k.geometry(); g.add(new THREE.Mesh(phases(kg, 1), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }))); for (const [a, b, z] of [[0, -9.4, 4], [0, 9.6, -21], [0, 0, 23.1]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), this.blink); l.position.set(a, b, z); g.add(l); } return g;
  }
  private helicopter() {
    const g = new THREE.Group(), k = new Kit(); k.side([[-1.5, 0.9], [-1.2, 1.9], [0.6, 2.3], [1.9, 1.7], [2.3, 1.0], [1.6, 0.45], [-0.8, 0.45]], 1.5, 1.35, [0.42, 0.05, 0.03], 0, [[0.42, 0.05, 0.03], [0.42, 0.05, 0.03], GLASS, GLASS, [0.42, 0.05, 0.03]]); k.box(0, 1.35, -3.6, 0.34, 0.4, 5, [0.42, 0.05, 0.03]); k.box(0, 1.4, -5.9, 0.12, 1.6, 0.8, WHITE); for (const s of [-1, 1]) { k.box(s * 0.95, 0, 0.2, 0.09, 0.09, 3.6, DARK); for (const z of [-0.7, 1]) k.box(s * 0.8, 0.05, z, 0.07, 0.6, 0.07, DARK); } k.box(0, 2.2, 0, 0.5, 0.35, 0.9, DARK);
    g.add(new THREE.Mesh(phases(k.geometry(), 1), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }))); const blade = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: 0.7 }), r = new THREE.Group(); r.position.y = 2.65; for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.04, 0.24), blade); b.rotation.y = i * Math.PI / 2; r.add(b); } const disc = new THREE.Mesh(new THREE.CircleGeometry(4.7, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x20262a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })); r.add(disc); g.add(r); this.rotor.push(r);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), this.blink); l.position.set(0, 0.35, 0); g.add(l); g.scale.setScalar(1.25); return g;
  }
  private airliner() {
    const g = new THREE.Group(), w: RGB = [0.8, 0.82, 0.85], b: RGB = [0.03, 0.12, 0.22], tube = new THREE.CapsuleGeometry(1.9, 33, 4, 12).rotateX(Math.PI / 2), k = new Kit(); for (const s of [-1, 1]) { k.quad([s * 1.4, -0.6, 4], [s * 17.5, 0.7, -5], [s * 17.5, 0.7, -7], [s * 1.4, -0.6, -3], w); k.quad([s * 0.6, 0.8, -15], [s * 6.2, 1.2, -18.4], [s * 6.2, 1.2, -19.8], [s * 0.6, 0.8, -18.6], w); k.box(s * 5.6, -2.3, 1.6, 1.9, 1.9, 4, w); } k.quad([0, 1.4, -13.6], [0, 7.6, -18.4], [0, 7.6, -20.4], [0, 1.4, -18.4], b);
    g.add(new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ color: 0xe6e9ec, roughness: 0.4, fog: false })), new THREE.Mesh(phases(k.geometry(), 1), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, fog: false }))); const tg = new THREE.BufferGeometry(), v: number[] = [], c: number[] = [], ix: number[] = []; for (const s of [-5.6, 5.6]) { const o = v.length / 3; v.push(s - 0.8, -1.6, -2, s + 0.8, -1.6, -2, s - 6, 0, -620, s + 6, 0, -620); c.push(1, 1, 1, 0.55, 1, 1, 1, 0.55, 1, 1, 1, 0, 1, 1, 1, 0); ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } tg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); tg.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); tg.setIndex(ix); const trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); g.add(trail); g.userData.trail = trail.material; const l = new THREE.Mesh(new THREE.SphereGeometry(1.1, 6, 5), this.blink); l.position.y = 2.4; g.add(l); return g;
  }
  private sky(day: number) {
    const t = this.time.value, c = this.world.bounds, x = (c.min.x + c.max.x) / 2, z = (c.min.z + c.max.z) / 2, base = this.world.base(x, z), R = Math.min(360, (c.max.x - c.min.x) * 0.42), a = t * 0.021 + 1; this.ship.position.set(x + Math.cos(a) * R, base + this.top + 22 + Math.sin(t * 0.13) * 4, z + Math.sin(a) * R); this.ship.rotation.set(Math.sin(t * 0.2) * 0.02, -a, Math.sin(t * 0.17) * 0.03); (this.ship.userData.skin as THREE.MeshStandardMaterial).emissiveIntensity = 0.05 + (1 - day) * 0.5;
    const b = -t * 0.075, r = R * 0.62 + Math.sin(t * 0.05) * 60; this.heli.position.set(x + Math.cos(b) * r, base + this.top + Math.sin(t * 0.11) * 8 - 6, z + Math.sin(b) * r); this.heli.rotation.set(0.12, Math.PI - b, 0.16, 'YXZ'); for (const q of this.rotor) q.rotation.y = t * 38;
    const k = (t + 20) % 95, s = -3400 + k * 150; this.jet.visible = s < 3400; this.jet.position.set(x + s * 0.8 - 500, base + 1150, z - s * 0.6 - 700); this.jet.rotation.y = Math.atan2(0.8, -0.6); (this.jet.userData.trail as THREE.MeshBasicMaterial).color.setScalar(0.12 + day * 0.88); this.blink.color.setRGB(t % 1.3 < 0.12 ? 6 : 0.35, 0.05, 0.03);
  }

  /* ---------- steam from chimneys and roof vents ---------- */
  private smoke(lite: boolean) {
    const src = streetGrid.steam.slice(0, lite ? 5 : 12), n = src.length * 16, g = new THREE.BufferGeometry(), k = new Float32Array(n), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) k[i] = rnd(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(a, 4));
    const m = new THREE.PointsMaterial({ map: dotTex(), size: 6, transparent: true, depthWrite: false, vertexColors: true, opacity: 0.6 }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * (.35 + (1. - color.a) * 1.5);'); }; const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.name = 'steam'; pts.renderOrder = 3; this.group.add(pts); this.steam = { pts, src, a, k };
  }
  private puff(dt: number, day: number) { const s = this.steam; if (!s) return; const p = s.pts.geometry.attributes.position.array as Float32Array, L = 0.14 + day * 0.72; for (let i = 0; i < s.k.length; i++) { s.k[i] += dt / 7; if (s.k[i] > 1) s.k[i] -= 1; const t = s.k[i], q = s.src[Math.floor(i / 16)], z = q[3] ?? 1; p[i * 3] = q[0] + t * 7 * z + Math.sin(i * 3 + t * 5) * t * 1.6; p[i * 3 + 1] = q[1] + t * 13 * z; p[i * 3 + 2] = q[2] - t * 6 * z + Math.cos(i * 5 + t * 4) * t * 1.6; s.a[i * 4] = s.a[i * 4 + 1] = s.a[i * 4 + 2] = L; s.a[i * 4 + 3] = Math.min(1, t * 6) * (1 - t); } s.pts.geometry.attributes.position.needsUpdate = s.pts.geometry.attributes.color.needsUpdate = true; }

  /** Leaves move in the wind, water ripples: a few shader lines on the city's own materials. */
  private sway() {
    const seen = new Set<THREE.Material>(); this.world.scene.traverse(o => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (!m || Array.isArray(m) || seen.has(m)) return; seen.add(m); if (m.name === 'water' && m.normalMap) this.water.push(m.normalMap);
      if (m.name !== 'leaf' && o.name !== 'trees') return; const inst = o.name === 'trees'; m.onBeforeCompile = s => { s.uniforms.uTime = this.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', inst ? '#include <begin_vertex>\n{ vec3 q = instanceMatrix[3].xyz; float w = smoothstep(2., 8., position.y) * .16; transformed.x += sin(uTime * 1.5 + q.x * .31 + position.y * .5) * w; transformed.z += sin(uTime * 1.9 + q.z * .27 + position.x) * w * .7; }' : '#include <begin_vertex>\n{ transformed.x += sin(uTime * 1.5 + position.x * .21 + position.y * .6) * .07; transformed.z += sin(uTime * 1.9 + position.z * .23 + position.x * .5) * .05; transformed.y += sin(uTime * 2.6 + position.x * 1.7 + position.z) * .02; }'); }; m.customProgramCacheKey = () => 'sway' + inst; m.needsUpdate = true;
    });
  }

  /** `at` = the camera, `drone` = what birds are afraid of, `night` 0..1. */
  update(dt: number, at: THREE.Vector3, drone: THREE.Vector3 | null, night: number) {
    if (!this.group.visible) return; this.time.value += dt; const day = 1 - night;
    if (this.roads.length || this.paths.length) { this.scan(at); if (this.carM.length) this.traffic(dt, at, night); this.people(dt, at); } this.showSignals(); this.flap(dt, drone); this.sail(dt, day); this.sky(day); this.puff(dt, day); for (const w of this.water) { w.offset.x = (this.time.value * 0.006) % 1; w.offset.y = (this.time.value * 0.0045) % 1; }
  }
  /** Numbers for tests. */
  get stats() { const live = this.cars.filter(c => !c.dead); return { cars: live.length, moving: live.filter(c => c.v > 1).length, stopped: live.filter(c => c.v < 0.3).length, people: this.folk.filter(w => w.x < 1e8).length, birds: this.birds.length, boats: this.boats.length, streets: this.roads.length, list: live.map(c => [c.x, c.y, c.z, c.v]) }; }
}
