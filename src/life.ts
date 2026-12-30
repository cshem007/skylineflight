import * as THREE from 'three';
import type { World } from './world';
import { streetGrid } from './citygen';
import { DARK, GLASS, Kit, person, WHITE, type RGB } from './kit';
import { traffic, type Traffic, type Vehicle } from './cars';

// Everything that moves in a city: traffic that stops at red lights, people, birds, boats, an airship, a helicopter, steam, trees in the wind.
// People have their own ways (pavements and footpaths, never the carriageway), wait at the kerb and cross when it is clear; cars brake
// for them and for each other. touch() makes all of it solid for the drone. Cars and people live in a circle around
// the camera and are recycled when they fall behind, so about a hundred cars look like a full city.

const rnd = Math.random, rr = (a: number, b: number) => a + rnd() * (b - a), clamp = THREE.MathUtils.clamp;

function bird() { const k = new Kit(), c: RGB = [0.05, 0.055, 0.06], w: RGB = [0.09, 0.095, 0.1]; k.tri([0, 0, 0.26], [0.05, 0, 0], [-0.05, 0, 0], c); k.tri([0.05, 0, 0], [0, 0, -0.24], [-0.05, 0, 0], c); for (const s of [-1, 1]) { k.tri([0, 0, 0.09], [s * 0.3, 0, 0.03], [0, 0, -0.08], w); k.tri([s * 0.3, 0, 0.03], [s * 0.56, 0, -0.1], [0, 0, -0.08], w); } return k.geometry(); }
function boat() { const k = new Kit(); k.side([[-9, 0.1], [-9.2, 1.5], [8.6, 1.9], [6.5, 0.1]], 3.4, 4.6, WHITE, 1, [WHITE, [0.32, 0.22, 0.13], WHITE, DARK], [1, 0, 1, 0]); k.box(0, 1.5, -1.5, 3.4, 1.15, 10.5, GLASS); k.box(0, 2.65, -1.5, 3.7, 0.16, 11, WHITE); k.box(0, 2.8, 2, 2.2, 1.1, 2.4, WHITE, 0, { tw: 0.85 }); return k.geometry(); }

/** Standard material that understands the kit's attributes. `mode` picks what the shader animates. */
function material(time: { value: number }, mode: '' | 'walk' | 'flap', o: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, ...o });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = time; let v = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTint; attribute vec2 aSwing; attribute float aPhase; attribute float aId; uniform float uTime;');
    if (mode !== 'walk') v = v.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.xyz = color.xyz * mix(vec3(1.), instanceColor.xyz, aTint);\n#endif');
    if (mode === 'walk') v = v.replace('#include <color_vertex>', `#include <color_vertex>
    { float id = fract(aId * 7.31), w2 = fract(aId * 3.17), w3 = fract(aId * 5.77); int part = int(aTint + .5);
      vec3 skin = id < .3 ? vec3(.62, .4, .29) : id < .55 ? vec3(.5, .3, .2) : id < .75 ? vec3(.33, .18, .11) : id < .9 ? vec3(.16, .085, .055) : vec3(.68, .47, .36);
      vec3 hair = id > .55 && id < .9 ? vec3(.012, .01, .009) : w2 < .35 ? vec3(.03, .018, .012) : w2 < .6 ? vec3(.09, .05, .028) : w2 < .75 ? vec3(.36, .22, .1) : w2 < .86 ? vec3(.32, .31, .3) : vec3(.02, .014, .012);
      vec3 legs = w3 < .35 ? vec3(.03, .05, .11) : w3 < .55 ? vec3(.022, .022, .026) : w3 < .7 ? vec3(.24, .19, .12) : w3 < .85 ? vec3(.1, .13, .19) : vec3(.08, .085, .07);
      vec3 coat = vec3(1.);
      #ifdef USE_INSTANCING_COLOR
        coat = instanceColor.xyz;
      #endif
      vColor.xyz = color.xyz * (part == 1 || part == 7 || part == 6 && w3 > .5 ? coat : part == 2 ? legs : part == 3 ? skin : part == 4 || part == 5 ? hair : part == 8 ? coat.zxy * .8 : vec3(1.)); }`).replace('#include <begin_vertex>', `#include <begin_vertex>
    { float id = fract(aId * 7.31), w2 = fract(aId * 3.17), w3 = fract(aId * 5.77); int part = int(aTint + .5);
      if (part == 5 && fract(aId * 11.3) < .5 || part == 6 && w3 < .68 || part == 7 && fract(aId * 13.7) < .72 || part == 8 && (w2 < .82 || fract(aId * 11.3) > .5)) transformed = vec3(0., 1.2, 0.);
      if (part == 7) transformed.z += sin(uTime * 6.4 + aPhase) * .03 * (1.4 - transformed.y); transformed *= .93 + id * .12; }`).replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float an = sin(uTime * 6.4 + aPhase) * aSwing.x, sy = transformed.y - aSwing.y; if (aSwing.y > 0.) { transformed.y = aSwing.y + sy * cos(an) - transformed.z * sin(an); transformed.z = sy * sin(an) + transformed.z * cos(an); } transformed.y += abs(cos(uTime * 6.4 + aPhase)) * .035; }');
    if (mode === 'flap') v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float g = smoothstep(-.35, .35, sin(uTime * .7 + aPhase)); transformed.y += abs(transformed.x) * sin(uTime * (11. + mod(aPhase, 2.)) + aPhase) * .8 * g + abs(transformed.x) * .25 * (1. - g); }');
    s.vertexShader = v;
  };
  m.customProgramCacheKey = () => 'life' + mode; return m;
}
const phases = (g: THREE.BufferGeometry, n: number) => { g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, () => rnd() * 40), 1)); g.setAttribute('aId', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, () => rnd() * 40), 1)); return g; };
const dotTex = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.8)'); q.addColorStop(0.45, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };

/* ---------- streets ---------- */
interface Seg { p: Float32Array; cum: Float32Array; len: number; off: number; walk: number; loop: boolean; at: ({ s: number; i: number }[] | undefined)[]; nogo: boolean; /** on foot: 1 = this point is on a carriageway, so the walker is crossing */ x?: Uint8Array; next?: ({ s: number; i: number }[] | undefined)[] }      // p = x, y, z …
interface Car { seg: number; s: number; d: 1 | -1; x: number; y: number; z: number; h: number; v: number; vmax: number; kind: number; bus: boolean; i: number; size: number; dead: boolean; turn: number; L: number; hold: number; want: number; jam: boolean }
export interface Hit { nx: number; ny: number; nz: number; pen: number; vx: number; vy: number; vz: number; what: string }
interface Walker { seg: number; s: number; d: 1 | -1; side: number; v: number; x: number; y: number; z: number; h: number; jit: number; crossing: boolean; wait: number }
const LEFT = ['london', 'tokyo', 'nairobi', 'thimphu'];      // these cities drive on the left
const PAINT = [0xc9ced2, 0xe8e8e6, 0x15181b, 0x3b4046, 0x7a1b18, 0x1d3f68, 0x2c4a38, 0x8a8f94, 0xb9770f].map(h => { const c = new THREE.Color(h); return c; }), CLOTH = [0x7a2b2b, 0x24507a, 0xd8d2c4, 0x2c2f33, 0x4d6b45, 0xb98a2e, 0x6b4a7a, 0x9aa3aa].map(h => new THREE.Color(h));

export class Life {
  group = new THREE.Group();
  private time = { value: 0 }; private segs: Seg[] = []; private roads: number[] = []; private paths: number[] = []; private near: number[] = []; private nearFoot: number[] = []; private xing: Walker[] = []; private zebra: number[] = []; private nearAt = new THREE.Vector3(1e9, 0, 0);
  private cars: Car[] = []; private fleet: Traffic[] = []; private carM: THREE.InstancedMesh[] = []; private lampM: THREE.InstancedMesh[] = []; private beamM: THREE.InstancedMesh | null = null; private lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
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
      this.fleet = traffic(cap?.data.head.id ?? '', lite, this.side < 0);
      this.fleet.forEach((f, k) => { const n = Math.max(2, Math.round(nCar * f.share)), m = new THREE.InstancedMesh(phases(f.v.geo, n), std, n); this.prep(m, 'cars', true); this.carM.push(m); const b = new THREE.InstancedMesh(this.lampGeo(f.v), this.lampMat, n); b.instanceMatrix = m.instanceMatrix; this.prep(b, 'carlights'); this.lampM.push(b); const paint = f.paint?.map(h => new THREE.Color(h)) ?? PAINT;
        for (let i = 0; i < n; i++) { this.cars.push({ seg: 0, s: 0, d: 1, x: 0, y: -900, z: 0, h: 0, v: 5, vmax: f.kind === 'bus' ? rr(8, 10) : rr(9.5, 14), kind: k, bus: f.kind === 'bus', i, size: 0, dead: true, turn: 0, hold: 0, want: 9, jam: false, L: f.v.L }); m.setColorAt(i, f.paint ? paint[i % paint.length] : paint[Math.floor(rnd() * paint.length)]); } });
      const bg = new THREE.PlaneGeometry(5, 14).rotateX(-Math.PI / 2).translate(0, 0.07, 9.4), bm = new THREE.MeshBasicMaterial({ map: this.beamTex(), color: 0xffe9c4, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: false }); this.beamM = new THREE.InstancedMesh(bg, bm, nCar); this.prep(this.beamM, 'beams'); this.beamM.renderOrder = 2;
    }
    if (this.paths.length) { const m = this.folkM = new THREE.InstancedMesh(phases(person(lite ? 4 : 8), nFolk), material(this.time, 'walk', { roughness: 0.9 }), nFolk); this.prep(m, 'people', !lite); for (let i = 0; i < nFolk; i++) { this.folk.push({ seg: 0, s: 0, d: 1, side: 1, v: rr(1.05, 1.6), x: 1e9, y: 0, z: 0, h: 0, jit: rr(-0.5, 0.5), crossing: false, wait: 0 }); m.setColorAt(i, CLOTH[Math.floor(rnd() * CLOTH.length)]); } }
    // birds
    const nb = lite ? 28 : 64, bm = this.birdM = new THREE.InstancedMesh(phases(bird(), nb), material(this.time, 'flap', { roughness: 0.9 }), nb); this.prep(bm, 'birds'); const b0 = world.bounds.getCenter(new THREE.Vector3());
    for (let f = 0; f < (lite ? 2 : 4); f++) {      // of a few random circles, the one with the lowest roofs; then above those roofs
      let best = 1e9, F = { x: b0.x, z: b0.z, r: 60 }; for (let q = 0; q < 24; q++) { const x = b0.x + rr(-200, 200), z = b0.z + rr(-200, 200), r = rr(45, 110); let m = 0; for (let a = 0; a < 6.28; a += 0.12) for (const d of [-12, 0, 12]) { const g = world.groundAt(x + Math.cos(a) * (r + d), z + Math.sin(a) * (r + d)); m = Math.max(m, (Number.isNaN(g) ? 0 : g) - world.base(x, z)); } if (m < best) { best = m; F = { x, z, r }; } }
      this.flocks.push({ c: new THREE.Vector3(F.x, 0, F.z), a: rnd() * 6, r: F.r, n: 0, y: Math.max(rr(26, 45), best + 15), sp: rr(0.07, 0.12) * (f % 2 ? 1 : -1) });
    }
    for (let i = 0; i < nb; i++) { const f = i % this.flocks.length; this.birds.push({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(0, 0, 1), o: new THREE.Vector3(rr(-9, 9), rr(-3, 3), rr(-9, 9)), f }); }
    if (cap) this.harbour(lite ? 4 : 9);
    if (this.grid) { this.trafficLights(); }
    this.top = Math.max(100, Math.min(280, world.bounds.max.y + 25));
    this.blink = new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false }); this.ship = this.airship(); this.heli = this.helicopter(); this.jet = this.airliner(); this.group.add(this.ship, this.heli, this.jet);
    if (this.grid) this.smoke(lite); this.sway(); world.scene.add(this.group);
  }
  private prep(m: THREE.InstancedMesh, name: string, shadow = false) { m.name = name; m.frustumCulled = false; m.castShadow = shadow; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
  private beamTex() { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!; for (const x of [22, 42]) { const q = g.createRadialGradient(x, 126, 2, x, 90, 92); q.addColorStop(0, 'rgba(255,255,255,.55)'); q.addColorStop(0.5, 'rgba(255,255,255,.14)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 128); } g.globalCompositeOperation = 'destination-in'; const e = g.createLinearGradient(0, 0, 64, 0); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(0.3, '#000'); e.addColorStop(0.7, '#000'); e.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = e; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.flipY = false; return t; }
  private lampGeo(v: Vehicle) { const k = new Kit(), [x, y, z] = v.front, [X, Y, b] = v.back, w = 0.125, W = v.back[0] > 0.65 ? 0.05 : 0.13; for (const s of [-1, 1]) { k.quad([s * x - w, y - 0.045, z], [s * x + w, y - 0.045, z], [s * x + w, y + 0.03, z], [s * x - w, y + 0.03, z], [1, 0.93, 0.8]); k.quad([s * X - W, Y - 0.05, b], [s * X + W, Y - 0.05, b], [s * X + W, Y + 0.05, b], [s * X - W, Y + 0.05, b], [1, 0.03, 0.02]); } if (v.board) k.quad([-0.8, v.board - 0.13, 5.75], [0.8, v.board - 0.13, 5.75], [0.8, v.board + 0.13, 5.75], [-0.8, v.board + 0.13, 5.75], [1, 0.62, 0.12]); return k.geometry(); }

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
    for (let a = 0; a + 1 < lines.length; a++) for (let b = 0; b + 1 < lines.length; b++) { const x = lines[a] + P / 2, z = lines[b] + P / 2, h = 39.45; this.add([[x - h, curb, z - h], [x + h, curb, z - h], [x + h, curb, z + h], [x - h, curb, z + h], [x - h, curb, z - h]], 0, { loop: true }); }
  }
  private realStreets() {
    const cap = this.world.capital!, d = cap.data.s, half = cap.half - 30, br: { p: number[][]; w: number }[] = [], ways: { p: number[][]; o: number }[] = [], lanes: { p: number[][]; w: number }[] = [];
    for (const o = { i: 0 }; o.i < (d.bridges?.length ?? 0);) { const n = d.bridges[o.i++], w = d.bridges[o.i++] / 20, k = d.bridges[o.i++], p: number[][] = []; for (let i = 0; i < n; i++) p.push([d.bridges[o.i++] / 10, d.bridges[o.i++] / 10, d.bridges[o.i++] / 10]); if (!k) br.push({ p, w }); }
    const deck = (x: number, z: number) => { let y = NaN, best = 1e9; for (const b of br) for (let i = 0; i + 1 < b.p.length; i++) { const [ax, az, ay] = b.p[i], [bx, bz, by] = b.p[i + 1]; if (x < Math.min(ax, bx) - 9 || x > Math.max(ax, bx) + 9 || z < Math.min(az, bz) - 9 || z > Math.max(az, bz) + 9) continue; const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2, 0, 1), q = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z); if (q < b.w + 0.5 && q < best) { best = q; y = ay + (by - ay) * t + 0.1; } } return y; };
    for (const o = { i: 0 }; o.i < d.roads.length;) {
      const n = d.roads[o.i++], w = d.roads[o.i++] / 10, k = d.roads[o.i++], raw: number[][] = []; let x = 0, z = 0; for (let i = 0; i < n; i++) { x += d.roads[o.i++]; z += d.roads[o.i++]; raw.push([x / 10, z / 10]); } if (k === 0 && w >= 6) ways.push({ p: raw, o: w / 2 + 1.35 }); else if (k === 1) ways.push({ p: raw, o: 0 }); if (k === 0) lanes.push({ p: raw, w }); if (k !== 0 || w < 5) continue;
      let run: number[][] = []; const flush = () => { if (run.length > 1) this.add(run, w, { road: true }); run = []; };
      for (let i = 0; i < n; i++) { const [ax, az] = raw[i]; if (Math.abs(ax) > half || Math.abs(az) > half) { flush(); continue; } const at = (X: number, Z: number) => { const y = deck(X, Z); if (Number.isNaN(y) && cap.wet(X, Z)) { flush(); return; } const q = [X, Number.isNaN(y) ? cap.base(X, Z) + 0.03 : y, Z]; if (run.length) { const a = run[run.length - 1], l = Math.hypot(q[0] - a[0], q[2] - a[2]) || 1, o = w / 4 + 0.7, nx = -(q[2] - a[2]) / l * o, nz = (q[0] - a[0]) / l * o; if ([-1, 0, 1].some(e => this.walled([a[0] + nx * e, a[1], a[2] + nz * e], [q[0] + nx * e, q[1], q[2] + nz * e]))) { flush(); } } run.push(q); }; at(ax, az); if (i + 1 < n) { const [bx, bz] = raw[i + 1], m = Math.floor(Math.hypot(bx - ax, bz - az) / 9); if (Math.abs(bx) <= half && Math.abs(bz) <= half) for (let q = 1; q <= m; q++) at(ax + (bx - ax) * q / (m + 1), az + (bz - az) * q / (m + 1)); } } flush();
    }
    this.join((i, s) => `${Math.round(s.p[i * 3])},${Math.round(s.p[i * 3 + 2])}`);
    this.pavements(ways, lanes, deck, half);
  }
  /** Is there a wall between two points at chest height? The height map answers most of it, a ray the rest. */
  private a = new THREE.Vector3(); private b = new THREE.Vector3();
  private walled(p: number[], q: number[]) { const w = this.world, g = Math.max(w.groundAt(p[0], p[2]) - p[1], w.groundAt(q[0], q[2]) - q[1]); if (!(g > 1.2)) return false; this.a.set(p[0], p[1] + 1.1, p[2]); this.b.set(q[0], q[1] + 1.1, q[2]).sub(this.a); const l = this.b.length(); return l > 0.01 && w.probe(this.a, this.b.multiplyScalar(1 / l), l) < l; }
  /** Ways for people: both pavements of every street and every footpath, cut where they would run on a carriageway, through a wall or into water.
   *  A short piece of carriageway between two pavements becomes a crossing. */
  private pavements(ways: { p: number[][]; o: number }[], lanes: { p: number[][]; w: number }[], deck: (x: number, z: number) => number, half: number) {
    const cap = this.world.capital!, n = Math.ceil(half * 2) + 2, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!; g.setTransform(1, 0, 0, 1, n / 2, n / 2); g.lineJoin = 'round'; for (const r of lanes) { g.lineWidth = r.w + 0.9; g.beginPath(); r.p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](x, z)); g.stroke(); }
    const px = g.getImageData(0, 0, n, n).data, road = new Uint8Array(n * n); for (let i = 0; i < road.length; i++) road[i] = px[i * 4 + 3] > 90 ? 1 : 0; const onRoad = (x: number, z: number) => road[Math.floor(z + n / 2) * n + Math.floor(x + n / 2)] === 1;
    for (const w of ways) for (const sd of w.o ? [-1, 1] : [1]) {
      let run: number[][] = [], fl: number[] = [], gap: number[][] = [], bad = false; const flush = () => { if (run.length > 3) { const id = this.add(run, 0, {}); if (id >= 0) { const s = this.segs[id]; s.x = Uint8Array.from(fl); s.next = [undefined, undefined]; this.paths.push(id); } } run = []; fl = []; gap = []; bad = false; };
      const step = (x: number, z: number) => {
        if (Math.abs(x) > half || Math.abs(z) > half) { flush(); return; } const last = gap[gap.length - 1] ?? run[run.length - 1]; if (last && Math.hypot(last[0] - x, last[2] - z) < 0.7) return;
        const y = deck(x, z), p = [x, Number.isNaN(y) ? cap.base(x, z) + 0.03 : y, z]; if (Number.isNaN(y) && cap.wet(x, z) || last && this.walled(last, p)) { flush(); return; }
        if (onRoad(x, z)) { if (run.length) { gap.push(p); bad ||= gap.length > 15; } return; }
        if (gap.length) { if (bad) flush(); else { const a = run[run.length - 1]; if (Number.isNaN(y)) this.zebra.push(a[0], a[1], a[2], p[0], p[1], p[2]); for (const q of gap) { run.push(q); fl.push(1); } gap = []; } } run.push(p); fl.push(0);
      };
      for (let i = 0; i + 1 < w.p.length; i++) { const [ax, az] = w.p[i], [bx, bz] = w.p[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.3 || Math.min(Math.abs(ax), Math.abs(bx)) > half + 5 || Math.min(Math.abs(az), Math.abs(bz)) > half + 5) continue; const nx = -(bz - az) / l * w.o * sd, nz = (bx - ax) / l * w.o * sd, m = Math.max(1, Math.round(l / 2)); for (let q = i ? 0 : 0; q <= m; q++) step(ax + (bx - ax) * q / m + nx, az + (bz - az) * q / m + nz); } flush();
    }
    // where a way ends, people turn into another one that passes within a few steps
    const cell = new Map<number, { s: number; i: number }[]>(), key = (x: number, z: number) => Math.floor(x / 5 + 1000) * 4096 + Math.floor(z / 5 + 1000); for (const s of this.paths) { const g = this.segs[s]; for (let i = 0; i < g.cum.length; i++) if (!g.x![i]) { const k = key(g.p[i * 3], g.p[i * 3 + 2]), l = cell.get(k); if (l) l.push({ s, i }); else cell.set(k, [{ s, i }]); } }
    for (const s of this.paths) { const g = this.segs[s]; [0, g.cum.length - 1].forEach((v, e) => { const x = g.p[v * 3], y = g.p[v * 3 + 1], z = g.p[v * 3 + 2], best = new Map<number, { s: number; i: number; d: number }>(); for (let a = -5; a <= 5; a += 5) for (let b = -5; b <= 5; b += 5) for (const q of cell.get(key(x + a, z + b)) ?? []) { if (q.s === s) continue; const h = this.segs[q.s].p, X = h[q.i * 3], Z = h[q.i * 3 + 2], d = Math.hypot(X - x, Z - z); if (d > 5 || Math.abs(h[q.i * 3 + 1] - y) > 1.5 || onRoad((x + X) / 2, (z + Z) / 2) || (best.get(q.s)?.d ?? 9) <= d || this.walled([x, y, z], [X, h[q.i * 3 + 1], Z])) continue; best.set(q.s, { ...q, d }); } if (best.size) g.next![e] = [...best.values()]; }); }
    this.stripes();
  }
  /** White stripes where people cross. */
  private stripes() {
    const z = this.zebra, v: number[] = [], ix: number[] = []; for (let i = 0; i < z.length; i += 6) { const dx = z[i + 3] - z[i], dz = z[i + 5] - z[i + 2], l = Math.hypot(dx, dz); if (l < 4 || l > 24) continue; const ux = dx / l, uz = dz / l; for (let t = 1.1; t < l - 1; t += 1.1) { const o = v.length / 3, y = z[i + 1] + (z[i + 4] - z[i + 1]) * t / l + 0.045; for (const [a, b] of [[-0.26, -1.25], [0.26, -1.25], [0.26, 1.25], [-0.26, 1.25]]) v.push(z[i] + ux * (t + a) - uz * b, y, z[i + 2] + uz * (t + a) + ux * b); ix.push(o, o + 2, o + 1, o, o + 3, o + 2); } }
    if (!ix.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcfcdc4, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.name = 'crossings'; m.receiveShadow = this.big; this.group.add(m);
  }
  /** Point and direction on a street at distance s. */
  private o = { x: 0, y: 0, z: 0, dx: 0, dz: 1, i: 0 };
  private on(g: Seg, s: number) { s = clamp(s, 0, g.len); let lo = 0, hi = g.cum.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.cum[m] <= s) lo = m; else hi = m - 1; } const i = lo * 3, l = g.cum[lo + 1] - g.cum[lo] || 1, t = (s - g.cum[lo]) / l, o = this.o, p = g.p; o.dx = (p[i + 3] - p[i]) / l; o.dz = (p[i + 5] - p[i + 2]) / l; o.x = p[i] + (p[i + 3] - p[i]) * t; o.y = p[i + 1] + (p[i + 4] - p[i + 1]) * t; o.z = p[i + 2] + (p[i + 5] - p[i + 2]) * t; o.i = lo; return o; }
  /** Streets within reach of the camera; rebuilt only after it has moved a good way. */
  private scan(f: THREE.Vector3) { if (this.nearAt.distanceToSquared(f) < 60 * 60 && this.near.length + this.nearFoot.length) return; this.nearAt.copy(f); const by = (r: number) => (i: number) => { const p = this.segs[i].p, n = p.length, m = Math.floor(n / 6) * 3; return [0, m, n - 3].some(k => (p[k] - f.x) ** 2 + (p[k + 2] - f.z) ** 2 < r * r); }; this.near = this.roads.filter(by(470)); this.nearFoot = this.paths.filter(by(260)); }
  private pickSeg(road: boolean) { const l = road ? this.near : this.nearFoot; if (!l.length) return -1; let b = -1; for (let k = 0; k < 2; k++) { const i = l[Math.floor(rnd() * l.length)]; if (b < 0 || this.segs[i].len > this.segs[b].len) b = i; } return b; }      // two draws, the longer one: short ends get fewer

  /* ---------- traffic ---------- */
  private spawnCar(c: Car, f: THREE.Vector3, first: boolean) {
    const id = this.pickSeg(true); if (id < 0) return; const g = this.segs[id]; if (c.bus && g.off < 1.9) return; const s = rnd() * g.len, d = rnd() < 0.5 ? 1 : -1, o = this.on(g, s), q = Math.hypot(o.x - f.x, o.z - f.z); if (q > 440 || !first && q < 130) return;
    const x = o.x - o.dz * d * g.off * this.side, z = o.z + o.dx * d * g.off * this.side; for (const e of this.cars) if (!e.dead && Math.abs(e.x - x) + Math.abs(e.z - z) < 13) return;
    Object.assign(c, { seg: id, s, d, x, y: o.y, z, h: Math.atan2(o.dx * d, o.dz * d), v: c.vmax * 0.6, size: 0, dead: false, turn: 0, hold: 0, want: 9, jam: false });
  }
  /** Which way has green? 0 = north-south, 1 = clearing, 2 = east-west, 3 = clearing. */
  private phase() { const t = this.time.value % 26; return t < 10 ? 0 : t < 13 ? 1 : t < 23 ? 2 : 3; }
  private turnNo = 0;
  private traffic(dt: number, f: THREE.Vector3, night: number) {
    const ph = this.phase(), n = this.cars.length, cars = this.cars, lines = this.grid ? streetGrid.lines : null, P = lines ? lines[1] - lines[0] : 1; let bi = 0, at = -1; this.turnNo++;
    for (const c of cars) {
      if (c.dead) { if (rnd() < 0.3) this.spawnCar(c, f, this.time.value < 1.2); if (c.dead) { this.put(this.carM[c.kind], c.i, 0, -900, 0, 0, 0); continue; } }
      const g = this.segs[c.seg], fx = Math.sin(c.h), fz = Math.cos(c.h); let want = c.vmax * (g.off < 1.8 ? 0.6 : 1);
      // the point on the lane a little ahead: the car steers towards it, which rounds the corners by itself
      const look = 3.2 + c.v * 0.42 + c.L * 0.2, o = this.on(g, c.s + look * c.d), past = Math.max(0, c.d > 0 ? c.s + look - g.len : look - c.s), tx = o.x - o.dz * c.d * g.off * this.side + o.dx * c.d * past, tz = o.z + o.dx * c.d * g.off * this.side + o.dz * c.d * past;
      let dh = Math.atan2(tx - c.x, tz - c.z) - c.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); want = Math.min(want, Math.max(3.6, c.vmax * (1 - Math.abs(dh) * 1.5)));
      const me = ++at; let jam = c.jam, seen = c.want;
      // looking round costs the most: each driver does it every third picture, at least 20 times a second
      if (dt > 1 / 58 || (me + this.turnNo) % 3 === 0) { const own = want; want = 99; jam = false;
      for (let k = 0; k < n; k++) {
        const e = cars[k]; if (e === c || e.dead) continue; const dx = e.x - c.x, dz = e.z - c.z; if (dx > 32 || dx < -32 || dz > 32 || dz < -32 || Math.abs(e.y - c.y) > 4) continue;
        const ex = Math.sin(e.h), ez = Math.cos(e.h), same = ex * fx + ez * fz, along = dx * fx + dz * fz, over = (dx * fz - dz * fx), sum = (c.L + e.L) / 2; if (along < -sum) continue;
        if (along > 0 && Math.abs(over) < 1.9 && same > 0.2) { want = Math.min(want, Math.max(0, (along - sum - 2.2) * 0.9)); continue; }      // the one in front
        // its nose, middle and tail: is any of them in my lane right now?
        let near = 99; for (const q of [-1, 0, 1]) { const a = along + same * e.L / 2 * q, o = over + (ex * fz - ez * fx) * e.L / 2 * q; if (a > c.L / 2 - 1.2 && Math.abs(o) < (same < -0.85 ? 1.6 : 1.95)) near = Math.min(near, a); }
        if (near < 24) { want = Math.min(want, Math.max(0, (near - c.L / 2 - 2) * 0.9)); if (k < me && same < 0.7 && near < c.L / 2 + 4) jam = true; continue; }
        // will we meet? the first in the list has priority, anything that stands still has it too
        if (k > me && e.v > 0.8 || same < -0.95) continue; const va = same * e.v - c.v, vo = (ex * fz - ez * fx) * e.v; for (let t = 0.4; t < 2.6; t += 0.4) if (Math.abs(over + vo * t) < 2.1 && Math.abs(along + va * t) < sum + 0.8) { want = Math.min(want, along > 0 ? Math.max(0, (along - sum - 1) * 0.5) : c.v * 0.5); break; }
      }
      c.want = seen = want; c.jam = jam; want = own; }
      want = Math.min(want, seen);
      for (const w of this.xing) { const dx = w.x - c.x, dz = w.z - c.z, along = dx * fx + dz * fz; if (along > 0 && along < 34 && Math.abs(dx * fz - dz * fx) < 3 && Math.abs(w.y - c.y) < 2.5) want = Math.min(want, Math.max(0, (along - c.L / 2 - 2.4) * 0.8)); }
      if (lines && c.y < 3) { const ns = Math.abs(fz) > 0.9, ew = Math.abs(fx) > 0.9; if (ns || ew) { const v = ns ? c.z : c.x, dir = Math.sign(ns ? fz : fx), nx = lines[0] + (dir > 0 ? Math.ceil((v - lines[0] + 11) / P) : Math.floor((v - lines[0] - 11) / P)) * P, stop = (nx - v) * dir - 11.5 - c.L / 2; if (ph !== (ns ? 0 : 2) && stop > -1.5 && stop < 30) want = Math.min(want, Math.max(0, stop * 0.75)); } }
      c.v += clamp(want - c.v, -9 * dt, 2.8 * dt); if (c.v < 0.05) c.v = 0; c.hold = c.v < 0.4 && jam ? c.hold + dt : c.v > 3 ? 0 : c.hold; if (c.hold > 6 && c.L > 0) { c.L = -c.L; c.hold = 0; } const step = c.v * dt;
      c.h += clamp(dh * 4.2 * dt, -c.v * dt / 4.4, c.v * dt / 4.4); c.x += Math.sin(c.h) * step; c.z += Math.cos(c.h) * step; const i0 = this.on(g, c.s).i + (c.d > 0 ? 1 : 0); c.s += step * c.d; const i1 = this.on(g, c.s).i + (c.d > 0 ? 1 : 0); c.y += (this.o.y - c.y) * Math.min(1, dt * 8);
      const end = c.d > 0 ? c.s >= g.len : c.s <= 0, node = end ? (c.d > 0 ? g.cum.length - 1 : 0) : i1 !== i0 ? (c.d > 0 ? i0 : i0) : -1, ways = node >= 0 ? g.at[node] : undefined;
      if (ways && (end || rnd() < 0.3)) {
        let best = -1, bd: 1 | -1 = 1, bs = -1; for (const w of ways) { const q = this.segs[w.s]; for (const d of [1, -1] as const) { const j = w.i + d; if (j < 0 || j >= q.cum.length) continue; const ax = q.p[j * 3] - q.p[w.i * 3], az = q.p[j * 3 + 2] - q.p[w.i * 3 + 2], l = Math.hypot(ax, az) || 1, dot = (ax * fx + az * fz) / l, cr = (ax * fz - az * fx) / l * this.side; if (dot < -0.45 || c.bus && q.off < 1.9) continue; const score = rnd() + (dot > 0.8 ? 0.55 : 0) - (cr > 0.4 ? 0.3 : 0); if (score > bs) { bs = score; best = w.s; bd = d; c.turn = w.i; } } }
        if (best >= 0) { c.seg = best; c.d = bd; c.s = this.segs[best].cum[c.turn]; } else if (end) c.L = -Math.abs(c.L);
      } else if (end) c.L = -Math.abs(c.L);                  // nowhere to go: shrink away, come back elsewhere
      const far = (c.x - f.x) ** 2 + (c.z - f.z) ** 2 > 500 * 500; if (far || c.L < 0) { c.size -= dt * 2.5; if (c.size <= 0) { c.dead = true; c.size = 0; c.L = Math.abs(c.L); } } else c.size = Math.min(1, c.size + dt * 2);
      const sc = Math.max(0.001, c.size); this.put(this.carM[c.kind], c.i, c.x, c.y, c.z, c.h, sc); if (this.beamM && night > 0.25 && bi < this.beamM.count) this.put(this.beamM, bi++, c.x + Math.sin(c.h) * (c.bus ? 3.4 : 0), c.y, c.z + Math.cos(c.h) * (c.bus ? 3.4 : 0), c.h, sc);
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
  /** Nobody steps in front of a moving car: is the way clear for the next few seconds? */
  private clear(x: number, y: number, z: number) { for (const c of this.cars) { if (c.dead || c.v < 0.5 || Math.abs(c.y - y) > 2.5) continue; const dx = x - c.x, dz = z - c.z, along = dx * Math.sin(c.h) + dz * Math.cos(c.h); if (along > -c.L / 2 - 1 && along < 7 + c.v * 1.9 && Math.abs(dx * Math.cos(c.h) - dz * Math.sin(c.h)) < 7) return false; } return true; }
  private people(dt: number, f: THREE.Vector3, drone: THREE.Vector3 | null) {
    const m = this.folkM; if (!m) return; const ph = m.geometry.getAttribute('aPhase') as THREE.InstancedBufferAttribute; let still = false; this.xing.length = 0;
    this.folk.forEach((w, i) => {
      if (!((w.x - f.x) ** 2 + (w.z - f.z) ** 2 < 210 * 210)) { const id = this.pickSeg(false), g = this.segs[id], s = g ? rnd() * g.len : 0, o = g && this.on(g, s); if (!o || (o.x - f.x) ** 2 + (o.z - f.z) ** 2 > 200 * 200 || g.x && (g.x[o.i] || g.x[o.i + 1])) { w.x = 1e9; this.put(m, i, 0, -900, 0, 0, 0); return; } w.seg = id; w.s = s; w.d = rnd() < 0.5 ? 1 : -1; w.crossing = false; w.wait = 0; w.x = NaN; }
      const g = this.segs[w.seg], over = (s: number) => { if (!g.x) return false; const o = this.on(g, s); return g.x[o.i] + g.x[o.i + 1] > 0; }; let go = w.v;
      if (w.crossing) { go = w.v * 1.35; if (!over(w.s)) w.crossing = false; } else if (over(w.s + 0.5 * w.d)) { const o = this.on(g, w.s + 5 * w.d), X = o.x, Y = o.y, Z = o.z; if (w.wait > 0.4 + (i % 5) * 0.3 && this.clear(X, Y, Z)) { w.crossing = true; w.wait = 0; } else { go = 0; w.wait += dt; if (w.wait > 25) { w.d = w.d > 0 ? -1 : 1; w.wait = 0; } } }
      if (drone && !w.crossing && Math.abs(w.x - drone.x) + Math.abs(w.z - drone.z) < 3.5 && drone.y - w.y < 3.2) go = 0;      // a drone at head height: people stop
      if (!go) { ph.setX(i, -this.time.value * 6.4); still = true; }
      w.s += go * dt * w.d; if (g.loop) w.s = (w.s + g.len) % g.len; else if (w.s < 0 || w.s > g.len) { const l = g.next?.[w.d > 0 ? 1 : 0], q = l && rnd() < 0.85 ? l[Math.floor(rnd() * l.length)] : null; if (q) { w.seg = q.s; w.s = this.segs[q.s].cum[q.i]; const L = this.segs[q.s].len; w.d = w.s < 3 ? 1 : w.s > L - 3 ? -1 : rnd() < 0.5 ? 1 : -1; } else { w.d = w.d > 0 ? -1 : 1; w.s = clamp(w.s, 0, g.len); } }
      const o = this.on(this.segs[w.seg], w.s), off = w.jit * 0.6, x = o.x - o.dz * off, z = o.z + o.dx * off, h = Math.atan2(o.dx * w.d, o.dz * w.d); if (Number.isNaN(w.x)) { w.x = x; w.z = z; w.h = h; }
      const e = 1 - Math.exp(-dt * 4); w.x += (x - w.x) * e; w.z += (z - w.z) * e; w.y = o.y; w.h += Math.atan2(Math.sin(h - w.h), Math.cos(h - w.h)) * e; if (w.crossing) this.xing.push(w); this.put(m, i, w.x, o.y + (g.loop ? 0 : 0.02), w.z, w.h, 0.93 + (i * 7 % 13) / 90);
    }); m.instanceMatrix.needsUpdate = true; if (still) ph.needsUpdate = true;
  }

  /* ---------- solid for the drone ---------- */
  /** The deepest contact between a ball and anything that moves here, or null. */
  touch(p: THREE.Vector3, r: number): Hit | null {
    if (!this.group.visible) return null; let best: Hit | null = null; const put = (nx: number, ny: number, nz: number, pen: number, vx: number, vy: number, vz: number, what: string) => { if (pen > 0 && (!best || pen > best.pen)) best = { nx, ny, nz, pen, vx, vy, vz, what }; };
    // a box that stands at (x, y, z), turned by h, half width / half length / height
    const box = (x: number, y: number, z: number, h: number, w: number, l: number, t: number, v: number, what: string) => { const dx = p.x - x, dy = p.y - y, dz = p.z - z, R = l + r; if (dx > R || dx < -R || dz > R || dz < -R || dy < -r || dy > t + r) return; const s = Math.sin(h), c = Math.cos(h), a = dx * c - dz * s, b = dx * s + dz * c, qa = clamp(a, -w, w), qb = clamp(b, -l, l), qy = clamp(dy, 0, t); let ea = a - qa, eb = b - qb, ey = dy - qy, d = Math.hypot(ea, eb, ey), pen = r - d;
      if (d < 1e-4) { const fa = w - Math.abs(a), fb = l - Math.abs(b), fy = t - dy, m = Math.min(fa, fb, fy); ea = eb = ey = 0; if (m === fy) ey = 1; else if (m === fa) ea = Math.sign(a) || 1; else eb = Math.sign(b) || 1; d = 1; pen = m + r; } put((ea * c + eb * s) / d, ey / d, (-ea * s + eb * c) / d, pen, s * v, 0, c * v, what); };
    const ball = (x: number, y: number, z: number, R: number, vx: number, vy: number, vz: number, what: string) => { const dx = p.x - x, dy = p.y - y, dz = p.z - z, k = R + r; if (dx > k || dx < -k || dy > k || dy < -k || dz > k || dz < -k) return; const d = Math.hypot(dx, dy, dz) || 1e-4; put(dx / d, dy / d, dz / d, k - d, vx, vy, vz, what); };
    for (const c of this.cars) if (!c.dead && c.size > 0.5) box(c.x, c.y + 0.1, c.z, c.h, this.fleet[c.kind].v.hw, c.L / 2, this.fleet[c.kind].v.hh * 2, c.v, c.bus ? 'bus' : 'car');
    for (const w of this.folk) if (w.x < 1e8) { const t = clamp(p.y - w.y, 0.25, 1.55); ball(w.x, w.y + t, w.z, 0.25, 0, 0, 0, 'person'); }
    for (const b of this.boats) { box(b.x, b.y - 0.2, b.z, b.h, 2.2, 8.8, 1.8, b.v, 'boat'); box(b.x - Math.sin(b.h) * 1.5, b.y + 1.4, b.z - Math.cos(b.h) * 1.5, b.h, 1.7, 5.3, 1.4, b.v, 'boat'); }
    for (const b of this.birds) ball(b.p.x, b.p.y, b.p.z, 0.22, b.v.x, b.v.y, b.v.z, 'bird');
    const h = this.heli.position, S = this.ship.position; ball(h.x, h.y + 1.6, h.z, 2.2, 0, 0, 0, 'helicopter'); if (Math.abs(p.y - h.y - 3.3) < 0.25 + r && Math.hypot(p.x - h.x, p.z - h.z) < 5.9) put(0, p.y > h.y + 3.3 ? 1 : -1, 0, 0.25 + r - Math.abs(p.y - h.y - 3.3), 0, 0, 0, 'rotor');
    if (Math.abs(p.x - S.x) < 26 && Math.abs(p.z - S.z) < 26) { const s = Math.sin(this.ship.rotation.y), c = Math.cos(this.ship.rotation.y), b = clamp((p.x - S.x) * s + (p.z - S.z) * c, -22, 22), R = 6.4 * Math.sqrt(Math.max(0.02, 1 - (b / 23.4) ** 2)); ball(S.x + s * b, S.y, S.z + c * b, R, 0, 0, 0, 'airship'); box(S.x + s * 3, S.y - 9.2, S.z + c * 3, this.ship.rotation.y, 1.3, 4.3, 2.8, 0, 'airship'); }
    return best;
  }
  /** Free distance ahead, for drones that brake for obstacles. */
  private rp = new THREE.Vector3();
  ahead(p: THREE.Vector3, dir: THREE.Vector3, max: number) { for (let d = 0.8; d < max; d += 0.9) if (this.touch(this.rp.copy(p).addScaledVector(dir, d), 0.7)) return Math.max(0, d - 0.7); return Infinity; }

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
    const m = this.boatM; if (!m) return; const cap = this.world.capital!, free = (b: { x: number; z: number }, h: number, l: number) => cap.wet(b.x + Math.sin(h) * l, b.z + Math.cos(h) * l) && !this.boats.some(e => e !== b && Math.hypot(e.x - b.x - Math.sin(h) * l, e.z - b.z - Math.cos(h) * l) < 16) && Math.abs(b.x) < 760 && Math.abs(b.z) < 760;
    this.boats.forEach((b, i) => { let turn = 0; if (!free(b, b.h, 42)) { const l = [0.35, 0.8, 1.4, 2.2].find(a => free(b, b.h + a, 42)) ?? 9, r = [0.35, 0.8, 1.4, 2.2].find(a => free(b, b.h - a, 42)) ?? 9; turn = l < r ? 1 : -1; } else { const l = free(b, b.h + 0.6, 22), r = free(b, b.h - 0.6, 22); turn = l === r ? 0 : l ? 0.4 : -0.4; }
      b.h += turn * 0.22 * dt; const v = free(b, b.h, 12) ? b.v : free(b, b.h, 9.5) ? 0.4 : 0; b.x += Math.sin(b.h) * v * dt; b.z += Math.cos(b.h) * v * dt; this.put(m, i, b.x, b.y - 0.25 + Math.sin(this.time.value * 0.9 + i) * 0.06, b.z, b.h, 1); this.put(this.wake!, i, b.x, b.y, b.z, b.h, 1); });
    m.instanceMatrix.needsUpdate = this.wake!.instanceMatrix.needsUpdate = true; (this.wake!.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.32 * day;
  }

  /* ---------- in the sky ---------- */
  private airship() {
    const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d')!; x.fillStyle = '#e9ecee'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#c4ccd2'; for (let i = 0; i < 1024; i += 64) x.fillRect(i, 0, 2, 256); x.fillStyle = '#0f6f96'; x.fillRect(0, 168, 1024, 12); x.fillRect(0, 76, 1024, 12); x.font = '700 58px "Space Grotesk", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const u of [256, 768]) x.fillText('UPSYFLY', u, 130);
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
      if (m.name !== 'leaf' && m.name !== 'leaves' && o.name !== 'trees') return; const inst = o.name === 'trees', was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.uniforms.uTime = this.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', inst ? '#include <begin_vertex>\n{ vec3 q = instanceMatrix[3].xyz; float w = smoothstep(2., 8., position.y) * .16; transformed.x += sin(uTime * 1.5 + q.x * .31 + position.y * .5) * w; transformed.z += sin(uTime * 1.9 + q.z * .27 + position.x) * w * .7; }' : '#include <begin_vertex>\n{ transformed.x += sin(uTime * 1.5 + position.x * .21 + position.y * .6) * .07; transformed.z += sin(uTime * 1.9 + position.z * .23 + position.x * .5) * .05; transformed.y += sin(uTime * 2.6 + position.x * 1.7 + position.z) * .02; }'); }; m.customProgramCacheKey = () => 'sway' + inst + key; m.needsUpdate = true;
    });
  }

  /** `at` = the camera, `drone` = what birds are afraid of, `night` 0..1. */
  update(dt: number, at: THREE.Vector3, drone: THREE.Vector3 | null, night: number) {
    if (!this.group.visible) return; this.time.value += dt; const day = 1 - night;
    if (this.roads.length || this.paths.length) { this.scan(at); if (this.carM.length) this.traffic(dt, at, night); this.people(dt, at, drone); } this.showSignals(); this.flap(dt, drone); this.sail(dt, day); this.sky(day); this.puff(dt, day); for (const w of this.water) { w.offset.x = (this.time.value * 0.006) % 1; w.offset.y = (this.time.value * 0.0045) % 1; }
  }
  /** Numbers for tests. */
  get stats() { const live = this.cars.filter(c => !c.dead); return { cars: live.length, moving: live.filter(c => c.v > 1).length, stopped: live.filter(c => c.v < 0.3).length, people: this.folk.filter(w => w.x < 1e8).length, birds: this.birds.length, boats: this.boats.length, streets: this.roads.length, list: live.map(c => [c.x, c.y, c.z, c.v]) }; }
}
