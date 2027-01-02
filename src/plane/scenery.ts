import { slim } from '../slim';
import * as THREE from 'three';
import { leafMaterial, treeGeometry } from '../foliage';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildCity } from '../citygen';
import { Sky } from '../sky';
import { FIELD, RWY } from './field';
import { van } from '../cars';
import { freeSurfaces, loadSurfaces } from '../surface';
import { buildCapital, loadCapital, type BuiltCity, type CapitalInfo } from '../capital';

// 40 x 40 km of country: an airfield in the middle, Meridian to the north, the sea to the west, mountains to the east.
export { FIELD, RWY };
export const SIZE = 40000, CITY = new THREE.Vector3(1500, 14, -7000);
const N = 320, CELL = SIZE / N;
export type Time = 'day' | 'evening' | 'night';

const h2 = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const vn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
const fbm = (x: number, y: number, o = 4) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; } return s; };
const sm = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp;
function shape(x: number, z: number) {
  const roll = fbm(x / 3800 + 40, z / 3800 + 7) * 210 - 60, ridge = 1 - Math.abs(fbm(x / 5200 + 5, z / 5200 + 80, 5) * 2 - 1), mt = sm(x, 6500, 15000) * (ridge ** 2.4 * 1900 + 120);
  let h = Math.max(4, roll) + mt; h = mix(h, -30, sm(-x + (fbm(z / 3000, 3) - 0.5) * 3600, 6200, 7600));
  h = mix(FIELD, h, sm(Math.hypot(x * 1.2, z), 1500, 3600)); h = mix(CITY.y, h, sm(Math.hypot(x - CITY.x, z - CITY.z), 1900, 3300)); return Math.max(0, h);
}
const grid = (() => { const g = new Float32Array((N + 1) * (N + 1)); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) g[j * (N + 1) + i] = shape(i * CELL - SIZE / 2, j * CELL - SIZE / 2); return g; })();
const raw = landRaw;
let cap: BuiltCity | null = null;                         // a real city in place of Meridian, on its own hills
const EDGE = 4100, inCap = (x: number, z: number, e = EDGE) => !!cap && Math.max(Math.abs(x - CITY.x), Math.abs(z - CITY.z)) < e;
/** Ground height. Under a real city: its own hills, faded into the country around it. */
export function landAt(x: number, z: number) {
  const r = raw(x, z); if (!cap || !inCap(x, z)) return r; const X = x - CITY.x, Z = z - CITY.z; return mix(CITY.y + cap.base(X, Z), r, sm(Math.max(Math.abs(X), Math.abs(Z)), 2600, 4000));
}
/** Country height, on exactly the triangles that are drawn. */
function landRaw(x: number, z: number) {
  const u = THREE.MathUtils.clamp((x + SIZE / 2) / CELL, 0, N - 0.001), v = THREE.MathUtils.clamp((z + SIZE / 2) / CELL, 0, N - 0.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * (N + 1) + i, a = grid[k], b = grid[k + 1], c = grid[k + N + 1], d = grid[k + N + 2];
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
}
const cv = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };

export class Scenery {
  scene = new THREE.Scene(); sun = new THREE.DirectionalLight(0xffffff, 3); hemi = new THREE.HemisphereLight(0xcfe2ff, 0x4a4a38, 1); env: THREE.Texture | null = null; night = 0;
  private sky: Sky; private dir = new THREE.Vector3(0, 1, 0); private sock = new THREE.Group(); private papi: THREE.MeshBasicMaterial[] = []; private papiFar: THREE.PointsMaterial[] = []; private glow: THREE.PointsMaterial[] = []; private lit: THREE.MeshStandardMaterial[] = []; private tops = new Float32Array(0); private clouds: THREE.InstancedMesh | null = null; private cloudM!: THREE.MeshBasicMaterial;
  mapCv = document.createElement('canvas');

  constructor(renderer: THREE.WebGLRenderer, private lite: boolean) {
    this.sky = new Sky(renderer, lite); this.sky.mesh.frustumCulled = false; this.sky.mesh.scale.setScalar(5); this.scene.add(this.sky.mesh, this.sun, this.sun.target, this.hemi);
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(lite ? 1024 : 2048); const c = this.sun.shadow.camera; c.left = c.bottom = -7; c.right = c.top = 7; c.near = 1; c.far = 80; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.025;
  }
  async build(p: (k: number, s: string) => void, info: CapitalInfo | null = null) {
    if (info?.id === 'thimphu') CITY.x = 4500;                                                       // its mountains would stand right in the take-off path
    if (info) { p(0.03, `Downloading ${info.name}`); const [d] = await Promise.all([loadCapital(info), loadSurfaces(this.lite)]); cap = await buildCapital(d, this.lite, async k => { p(0.05 + k * 0.1, `Building ${info.name}`); await new Promise(r => setTimeout(r, 0)); }); }
    const wait = () => new Promise(r => setTimeout(r, 20)); p(0.15, 'Shaping the land'); await wait(); this.land(); p(0.35, 'Laying the runway'); await wait(); this.airfield(); p(0.5, info ? `Placing ${info.name}` : 'Building Meridian'); await wait(); const had = new Set(this.scene.children); if (cap) this.capital(cap); else this.city(); if (this.lite) { for (const o of this.scene.children) if (!had.has(o)) slim(o, this.scene); freeSurfaces(); } p(0.75, 'Planting trees'); await wait(); this.plants(); this.cumulus();
  }
  private land() {
    const col = (x: number, z: number, h: number, slope: number, out: THREE.Color) => { const n = fbm(x / 900 + 3, z / 900 + 8, 3), w = this.wood(x, z); if (h <= 0.01) return out.setRGB(0.012, 0.05, 0.085); out.setRGB(0.115 + n * 0.10, 0.17 + n * 0.09, 0.045 + n * 0.03); if (w > 0) out.lerp(new THREE.Color(0.03, 0.065, 0.02), Math.min(1, w)); if (h < 5) out.lerp(new THREE.Color(0.45, 0.38, 0.25), 1 - h / 5); const tw = 1 - sm(Math.hypot(x - CITY.x, z - CITY.z) + (n - 0.5) * 500, 1250, 1750); out.lerp(new THREE.Color(0.10, 0.105, 0.085), tw * 0.85); const rk = Math.max(sm(slope, 0.32, 0.6), sm(h, 700, 1000)); out.lerp(new THREE.Color(0.17, 0.155, 0.14), rk); if (h > 900) out.lerp(new THREE.Color(0.75, 0.79, 0.85), sm(h + n * 200, 1080, 1250)); return out; };
    const fields = cv(2048, 2048, g => {                                                             // 4 km of patchwork farmland, tiles
      g.fillStyle = '#808080'; g.fillRect(0, 0, 2048, 2048); const cols = ['#9a9468', '#6f8f52', '#b3a878', '#7f9a58', '#8c7a58', '#a3ad6b', '#638048', '#c0b07a'];
      const cut = (x: number, y: number, w: number, h: number, s: number) => { if ((w > 330 || h > 330) || (h2(s, 5) > 0.42 && w > 130 && h > 130)) { const k = 0.35 + h2(s, 9) * 0.3; if (w > h) { cut(x, y, w * k, h, s * 2 + 1); cut(x + w * k, y, w * (1 - k), h, s * 2 + 2); } else { cut(x, y, w, h * k, s * 2 + 1); cut(x, y + h * k, w, h * (1 - k), s * 2 + 2); } return; } g.fillStyle = cols[Math.floor(h2(s, 1) * cols.length)]; g.fillRect(x, y, w, h); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.strokeStyle = 'rgba(0,0,0,.10)'; g.lineWidth = 2; const v = h2(s, 3) > 0.5; for (let i = 0; i < Math.max(w, h); i += 7) { g.beginPath(); v ? (g.moveTo(x + i, y), g.lineTo(x + i, y + h)) : (g.moveTo(x, y + i), g.lineTo(x + w, y + i)); g.stroke(); } g.restore(); g.strokeStyle = h2(s, 4) > 0.3 ? '#3f5230' : '#8d8468'; g.lineWidth = 4; g.strokeRect(x, y, w, h); }; cut(0, 0, 2048, 2048, 1);
    });
    const detail = cv(256, 256, g => { const im = g.createImageData(256, 256); for (let i = 0; i < 65536; i++) { const v = 128 + (Math.random() - 0.5) * 70 + (vn((i % 256) / 16, Math.floor(i / 256) / 16) - 0.5) * 50; im.data.set([v, v, v, 255], i * 4); } g.putImageData(im, 0, 0); }, false);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat.onBeforeCompile = s => {
      s.uniforms.fields = { value: fields }; s.uniforms.det = { value: detail }; s.vertexShader = 'attribute float farm; varying float vFarm; varying vec2 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFarm = farm; vW = position.xz;');
      s.fragmentShader = 'uniform sampler2D fields, det; varying float vFarm; varying vec2 vW;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 fc = texture2D(fields, vW / 4096.).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, fc * .62 * (.7 + diffuseColor.g * 1.4), vFarm);
        float d1 = texture2D(det, vW / 37.).r, d2 = texture2D(det, vW / 610.).r; diffuseColor.rgb *= mix(1., (.45 + d1 * 1.1) * (.55 + d2 * .9), step(.001, diffuseColor.r - .0125));`); };
    const K = 10, M = N / K, c = new THREE.Color(); for (let cj = 0; cj < K; cj++) for (let ci = 0; ci < K; ci++) {
      const pos: number[] = [], nor: number[] = [], cl: number[] = [], fm: number[] = [], ix: number[] = []; for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) {
        const a = ci * M + i, b = cj * M + j, x = a * CELL - SIZE / 2, z = b * CELL - SIZE / 2, H = (u: number, v: number) => { const y = grid[THREE.MathUtils.clamp(v, 0, N) * (N + 1) + THREE.MathUtils.clamp(u, 0, N)], X = u * CELL - SIZE / 2, Z = v * CELL - SIZE / 2; return inCap(X, Z, 2700) ? landAt(X, Z) - 40 : inCap(X, Z) ? landAt(X, Z) - 2.5 : y; }, h = H(a, b), dx = (H(a - 1, b) - H(a + 1, b)) / (2 * CELL), dz = (H(a, b - 1) - H(a, b + 1)) / (2 * CELL), l = Math.hypot(dx, 1, dz), sl = Math.hypot(dx, dz);
        pos.push(x, h, z); nor.push(dx / l, 1 / l, dz / l); col(x, z, h, sl, c); cl.push(c.r, c.g, c.b); const r = Math.hypot(x, z), town = Math.hypot(x - CITY.x, z - CITY.z); fm.push(h > 6 && h < 420 ? (1 - sm(sl, 0.08, 0.22)) * (1 - THREE.MathUtils.clamp(this.wood(x, z) * 2, 0, 1)) * sm(Math.abs(x) * 1.6 + Math.max(0, Math.abs(z) - 700), 500, 900) * sm(town, 1500, 2100) * (r < 1e9 ? 1 : 0) : 0); }
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const a = j * (M + 1) + i, b = a + M + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setAttribute('farm', new THREE.Float32BufferAttribute(fm, 1)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.receiveShadow = Math.abs(ci - 4.5) < 1 && Math.abs(cj - 4.5) < 1; this.scene.add(m);
    }
    { const g = new THREE.RingGeometry(SIZE / 2 - 1000, 58000, 48).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x23404f })); m.position.y = -4; this.scene.add(m); }      // haze beyond the edge of the map
    // picture of the land for the map screen
    const mc = this.mapCv; mc.width = mc.height = 640; const q = mc.getContext('2d')!, im = q.createImageData(640, 640); for (let j = 0; j < 640; j++) for (let i = 0; i < 640; i++) { const x = (i / 640 - 0.5) * SIZE, z = (j / 640 - 0.5) * SIZE, h = landAt(x, z), l = THREE.MathUtils.clamp((landAt(x - 90, z - 90) - landAt(x + 90, z + 90)) / 90, -1, 1) * 55, r = h <= 0.01 ? [22, 62, 98] : h < 250 ? [52, 82, 48] : h < 700 ? [104, 92, 58] : [140, 118, 96], town = Math.hypot(x - CITY.x, z - CITY.z) < (cap ? 2600 : 1500); im.data.set([(town ? 128 : r[0]) + (h > 0 ? l : 0), (town ? 118 : r[1]) + (h > 0 ? l : 0), (town ? 82 : r[2]) + (h > 0 ? l : 0), 255], (j * 640 + i) * 4); } q.putImageData(im, 0, 0);
  }
  wood(x: number, z: number) { return (fbm(x / 1500 + 90, z / 1500 + 20, 3) - 0.52) * 9 * sm(Math.abs(x) + Math.max(0, Math.abs(z) - 1100) * 1.5, 330, 620) * sm(Math.hypot(x - CITY.x, z - CITY.z), 1700, 2200); }

  private airfield() {
    const Y = FIELD, tar = cv(512, 512, g => { g.fillStyle = '#4a4c4e'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 30000; i++) { const v = 60 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); } g.strokeStyle = 'rgba(25,25,25,.5)'; g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.beginPath(); let x = Math.random() * 512, y = Math.random() * 512; g.moveTo(x, y); for (let k = 0; k < 8; k++) g.lineTo(x += (Math.random() - 0.5) * 80, y += Math.random() * 50); g.stroke(); } });
    const off = (l: number) => ({ polygonOffset: true, polygonOffsetFactor: -l, polygonOffsetUnits: -l * 6 }), tm = new THREE.MeshLambertMaterial({ map: tar, ...off(1) }), wm = new THREE.MeshLambertMaterial({ color: 0xe8e8e2, ...off(2) }), ym = new THREE.MeshLambertMaterial({ color: 0xd8a520, ...off(2) }), sk = new THREE.MeshLambertMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.35, ...off(2) });
    const flat = (w: number, d: number, x: number, z: number, uv = 0, ry = 0) => { const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / 25), Math.ceil(d / 25)).rotateX(-Math.PI / 2).rotateY(ry).translate(x, Y, z); if (uv) { const p = g.getAttribute('position'), u = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / uv, p.getZ(i) / uv); } return g; }, put = (m: THREE.Material, g: THREE.BufferGeometry[], o = 1) => { const k = new THREE.Mesh(mergeGeometries(g), m); k.receiveShadow = true; k.renderOrder = o; k.position.y = o * 0.015;      /* a hair above the grass: exactly level, the grass flashed through in front of the aircraft */
      this.scene.add(k); return k; };
    const L = RWY.half; put(tm, [flat(34, L * 2 + 120, 0, 0, 14), flat(12, L * 2, 90, 0, 14), ...[-L + 8, -200, 200, L - 8].map(z => flat(90, 12, 50, z, 14)), flat(100, 260, 146, 0, 14)]);
    const w: THREE.BufferGeometry[] = []; for (let z = -L + 110; z < L - 100; z += 50) w.push(flat(0.9, 30, 0, z + 15)); for (const s of [-1, 1]) { w.push(flat(0.9, L * 2, s * 14.6, 0)); for (let i = 0; i < 6; i++) for (const q of [-1, 1]) w.push(flat(1.7, 30, q * (2.6 + i * 2.1), s * (L - 22))); for (const q of [-1, 1]) w.push(flat(6, 45, q * 6.5, s * (L - 300))); } put(wm, w, 2);
    put(sk, [flat(7, 170, 0, L - 300), flat(5, 170, 0, -L + 300)], 2); put(ym, [flat(0.3, L * 2 - 20, 90, 0), ...[-L + 8, -200, 200, L - 8].map(z => flat(72, 0.3, 54, z)), ...[-90, -45, 0, 45, 90].map(z => flat(26, 0.3, 160, z))], 2);
    for (const [s, z, r] of [['36', L - 58, 0], ['18', -L + 58, Math.PI]] as const) { const t = cv(256, 256, g => { g.fillStyle = '#e8e8e2'; g.font = '700 230px "Space Grotesk", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 128, 140); }); put(new THREE.MeshLambertMaterial({ map: t, transparent: true, ...off(2) }), [flat(13, 20, 0, z, 0, r)], 2); }
    // buildings
    const wall = new THREE.MeshLambertMaterial({ color: 0xb9c0c4 }), roof = new THREE.MeshLambertMaterial({ color: 0x5b6f7f }), door = new THREE.MeshLambertMaterial({ color: 0x7d8890 }), brick = new THREE.MeshLambertMaterial({ color: 0x9a6a50 }), win = new THREE.MeshStandardMaterial({ color: 0x1c2c38, roughness: 0.1, metalness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0 }); this.lit.push(win);
    const b = (x0: number, y0: number, z0: number, x: number, y: number, z: number) => new THREE.BoxGeometry(x0, y0, z0).translate(x, Y + y, z), hw: THREE.BufferGeometry[] = [], hr: THREE.BufferGeometry[] = [], hd: THREE.BufferGeometry[] = []; for (const z of [-110, -62, -14]) { hw.push(b(26, 8, 36, 232, 4, z)); hr.push(new THREE.CylinderGeometry(19.5, 19.5, 26.6, 24, 1, false, -0.98 + Math.PI / 2, 1.96).rotateZ(Math.PI / 2).rotateX(Math.PI).scale(1, 0.55, 1).translate(232, Y + 2, z)); hd.push(b(0.3, 6.6, 28, 218.9, 3.3, z)); }
    put(wall, [...hw, b(6, 15, 6, 226, 7.5, 62)], 0); put(roof, [...hr, b(9.5, 0.6, 9.5, 226, 19.4, 62), b(22, 0.6, 34, 232, 6.3, 108)], 0); put(door, hd, 0); put(brick, [b(20, 6, 32, 232, 3, 108)], 0); put(win, [new THREE.CylinderGeometry(5.6, 4.6, 3.8, 8).translate(226, Y + 17, 62), b(0.3, 2.4, 26, 221.9, 3, 108)], 0);
    // parked neighbours, fence posts, windsock
    const pw = new THREE.MeshLambertMaterial({ color: 0xe9ebea }), pk: THREE.BufferGeometry[] = []; for (const [z, s] of [[-90, 1], [-45, 1], [45, 1], [90, 1]]) { pk.push(b(7, 1.1, 1, 166, 1.4, z), b(1.5, 0.16, 10.6, 164.6, 2.25, z), b(0.9, 0.1, 3.3, 169.2, 1.7, z), b(1, 1.5, 0.12, 169.3, 2.4, z)); void s; } put(pw, pk, 0);
    this.sock.position.set(-48, Y + 6, 240); const sg = new THREE.CylinderGeometry(0.28, 0.6, 4, 14, 4, true).rotateX(Math.PI / 2).translate(0, 0, 2), sc = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ map: cv(8, 64, g => { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#fff' : '#f2561d'; g.fillRect(0, i * 13, 8, 13); } }), side: THREE.DoubleSide })); sc.rotation.order = 'YXZ'; this.sock.add(sc); put(pw, [new THREE.CylinderGeometry(0.06, 0.09, 6, 8).translate(-48, Y + 3, 240)], 0); this.scene.add(this.sock);
    // lights: runway edges, thresholds, PAPI
    // from far away a lamp is smaller than a pixel, so it is also drawn as a point that never gets smaller than about two
    const far = (list: number[][], c: number, size: number) => { const g = new THREE.BufferGeometry(), m = new THREE.PointsMaterial({ color: c, size, toneMapped: false, transparent: true, fog: false, depthWrite: false }); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, z]) => [x, Y + 0.6, z]), 3)); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <logdepthbuf_vertex>', 'gl_PointSize = max(gl_PointSize, 3.2);\n#include <logdepthbuf_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <map_particle_fragment>', 'diffuseColor.a *= smoothstep(.5, .3, length(gl_PointCoord - .5));'); }; const p = new THREE.Points(g, m); p.renderOrder = 2; this.scene.add(p); this.glow.push(m); return m; };
    const dot = (list: number[][], c: number, size: number) => { const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), i = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 6, 5), m, list.length), k = new THREE.Matrix4(); list.forEach(([x, z], n) => i.setMatrixAt(n, k.makeTranslation(x, Y + 0.35, z))); i.computeBoundingSphere(); this.scene.add(i); far(list, c, size * 2); };
    const e: number[][] = [], gr: number[][] = [], bl: number[][] = []; for (let z = -L; z <= L; z += 60) { e.push([-17, z], [17, z]); bl.push([83, z], [97, z]); } for (let x = -15; x <= 15; x += 3) { gr.push([x, L + 4], [x, -L - 4]); } dot(e, 0xfff2d0, 0.17); dot(gr, 0x35ff7a, 0.18); dot(bl, 0x4a7bff, 0.18);
    for (let i = 0; i < 4; i++) { const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), k = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), m); k.position.set(-24 - i * 7, Y + 0.7, L - 300); this.scene.add(k); this.papi.push(m); this.papiFar.push(far([[-24 - i * 7, L - 300]], 0xffffff, 3)); }
  }
  private city() {
    const c = buildCity(this.lite, true); c.position.copy(CITY); c.updateMatrixWorld(true); this.scene.add(c); const T = 32, walls: THREE.MeshStandardMaterial[] = [], S4 = 4, W = 200, tops = new Float32Array(W * W), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    c.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mt = m.material as THREE.MeshStandardMaterial; if (mt.name.startsWith('bld_') && !walls.includes(mt)) walls.push(mt); if (mt.emissiveMap && !this.lit.includes(mt)) this.lit.push(mt); if (mt.name === 'road_strip' || mt.name === 'asphalt') { mt.polygonOffset = true; mt.polygonOffsetFactor = -2; mt.polygonOffsetUnits = -2; } if (mt.name === 'pool') { m.visible = false; return; }
      const p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex(), n = ix ? ix.count : p.count; for (let i = 0; i < n; i += 3) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k); const x0 = Math.min(v[0].x, v[1].x, v[2].x), x1 = Math.max(v[0].x, v[1].x, v[2].x), z0 = Math.min(v[0].z, v[1].z, v[2].z), z1 = Math.max(v[0].z, v[1].z, v[2].z), y = Math.max(v[0].y, v[1].y, v[2].y); if (y < 1 || x1 - x0 > 90 || z1 - z0 > 90) continue; for (let a = Math.max(0, Math.floor(x0 / S4 + W / 2)); a <= Math.min(W - 1, Math.floor(x1 / S4 + W / 2)); a++) for (let b = Math.max(0, Math.floor(z0 / S4 + W / 2)); b <= Math.min(W - 1, Math.floor(z1 / S4 + W / 2)); b++) tops[b * W + a] = Math.max(tops[b * W + a], y); } });
    this.tops = tops; if (!walls.length) return;                                                      // suburbs: plain towers with the same facades
    let sd = 7; const R = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296, per = walls.map(() => [] as THREE.BufferGeometry[]); for (let i = 0; i < (this.lite ? 170 : 260); i++) { const a = R() * 6.283, r = 540 + R() ** 1.5 * 620, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 18 + R() * 30, d = 18 + R() * 30, h = Math.max(9, 95 * Math.exp(-(r - 500) / 420) * (0.35 + R()) + 8), g = new THREE.BoxGeometry(w, h, d), u = g.getAttribute('uv'); for (let k = 0; k < 24; k++) { const f = Math.floor(k / 4), uw = f < 2 ? d : w; if (f === 2 || f === 3) u.setXY(k, 0.002, 0.002); else u.setXY(k, u.getX(k) * uw / T + (i % 7) / 7, u.getY(k) * h / T); } const tint = 0.72 + R() * 0.28, roof: number[] = []; for (let k = 0; k < 24; k++) { const v = k >> 2 === 2 ? 0.42 : tint; roof.push(v, v * 0.98, v * 0.94); } g.setAttribute('color', new THREE.Float32BufferAttribute(roof, 3)); per[i % walls.length].push(g.translate(CITY.x + x, CITY.y + h / 2, CITY.z + z)); this.blocks.push([CITY.x + x, CITY.z + z, w / 2, d / 2, CITY.y + h]); }
    per.forEach((g, i) => { if (g.length) this.scene.add(new THREE.Mesh(mergeGeometries(g), walls[i])); });
  }
  /** The map data stops 2.5 km from the centre. Simple blocks, copied mirror-wise from the real edge, thin the city out from there. */
  private outskirts(c: BuiltCity) {
    let sd = 31; const R = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296, B = 2500, n = c.topN, l: THREE.Matrix4[] = [], cl: THREE.Color[] = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), S = this.lite ? 54 : 35, look = c.data.info.look, mir = (v: number) => Math.abs(v) > B ? Math.sign(v) * (2 * B - Math.abs(v)) : v;
    for (let z = -3900; z < 3900; z += S) for (let x = -3900; x < 3900; x += S) {
      const X = x + R() * 14, Z = z + R() * 14, d = Math.max(Math.abs(X), Math.abs(Z)), k = Math.floor(X / 700), j = Math.floor(Z / 700); if (d < B + 12 || R() < sm(d + (fbm(X / 500 + 9, Z / 500) - 0.5) * 900, B + 100, 3700)) continue;
      const mx = mir(X), mz = mir(Z), t = c.tops[Math.floor(mz / 10 + n / 2) * n + Math.floor(mx / 10 + n / 2)], h = t - c.base(mx, mz); if (!(h > 2.5) || c.water(X, Z)) continue;
      const y = landAt(CITY.x + X, CITY.z + Z) - CITY.y, H = Math.min(h, 38), w = S * (0.42 + R() * 0.4), e = S * (0.42 + R() * 0.4); l.push(new THREE.Matrix4().compose(new THREE.Vector3(CITY.x + X, CITY.y + y - 2, CITY.z + Z), q.setFromAxisAngle(up, h2(k, j) * 1.5).clone(), new THREE.Vector3(w, H + 2, e))); cl.push(new THREE.Color(look.walls[Math.floor(R() * look.walls.length)]).multiplyScalar(0.8 + R() * 0.2)); cl.push(new THREE.Color(look.roofs[Math.floor(R() * look.roofs.length)])); }
    if (!l.length) return; const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), roof = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 1.002, 0), mw = new THREE.MeshLambertMaterial(), a = new THREE.InstancedMesh(g, mw, l.length), b = new THREE.InstancedMesh(roof, mw, l.length);
    l.forEach((m, i) => { a.setMatrixAt(i, m); b.setMatrixAt(i, m); a.setColorAt(i, cl[i * 2]); b.setColorAt(i, cl[i * 2 + 1]); }); a.computeBoundingSphere(); b.computeBoundingSphere(); this.scene.add(a, b);
  }
  /** A real city, 8 km square, where Meridian stands otherwise. */
  private capital(c: BuiltCity) {
    const fit = (x: number, y: number, z: number) => { const k = sm(Math.max(Math.abs(x), Math.abs(z)), 2600, 4000); return k ? y + k * (raw(x + CITY.x, z + CITY.z) - CITY.y - c.base(x, z)) : y; }, M = new THREE.Matrix4(), done = new Set<THREE.BufferGeometry>();
    c.group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = false; const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) { for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, M); M.elements[13] = fit(M.elements[12], M.elements[13], M.elements[14]); im.setMatrixAt(i, M); } im.computeBoundingSphere(); return; }
      if (!done.has(m.geometry)) { done.add(m.geometry); const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, fit(p.getX(i), p.getY(i), p.getZ(i))); m.geometry.computeBoundingSphere(); }
      if (m.name === 'water' || m.name === 'bridges') { const t = m.material as THREE.Material; t.polygonOffset = true; t.polygonOffsetFactor = -1; t.polygonOffsetUnits = -4; } });
    c.group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || m.name !== 'ground') return; const t = m.material as THREE.MeshStandardMaterial; t.transparent = true; t.polygonOffset = true; t.polygonOffsetFactor = -1; t.polygonOffsetUnits = -2; t.onBeforeCompile = s => {      // the picture of the city fades into the fields
      s.vertexShader = 'varying vec2 vG;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vG = position.xz;'); s.fragmentShader = 'varying vec2 vG;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec2 ga = abs(vG); float gd = mix(max(ga.x, ga.y), length(vG), .35) + sin(vG.x / 170.) * 90. + sin(vG.y / 230. + vG.x / 410.) * 130.; diffuseColor.a *= 1. - smoothstep(2850., 3700., gd);`); }; m.renderOrder = -1; });
    c.group.position.copy(CITY); this.scene.add(c.group); this.outskirts(c); this.lit.push(...c.lit as THREE.MeshStandardMaterial[]);
  }
  private blocks: number[][] = [];
  private plants() {
    let sd = 99; const R = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296, tree = treeGeometry({ det: this.lite ? 0 : 1, cards: this.lite ? 0 : 12, rx: 2.8, ry: 3.3, y: 5, trunk: 0.32, leaf: [0.085, 0.15, 0.04], bark: [0.12, 0.08, 0.05] });
    const tm = leafMaterial(true), bins = new Map<string, THREE.Matrix4[]>(), hb: THREE.Matrix4[] = [], max = this.lite ? 2600 : 6500; let n = 0; const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 90000 && n < max; i++) { const a = R() * 6.283, r = 250 + R() ** 1.7 * 4600, x = Math.cos(a) * r, z = Math.sin(a) * r, w = this.wood(x, z), h = landAt(x, z); if (h < 5 || inCap(x, z) || (w < 0.4 ? R() > 0.012 || (Math.abs(x) < 330 && Math.abs(z) < 1500) : false) || (Math.abs(x) < 70 && Math.abs(z) < 2300)) continue; const s = 0.75 + R() * 0.9, k = `${Math.floor(x / 1500)},${Math.floor(z / 1500)}`; bins.set(k, [...(bins.get(k) ?? []), new THREE.Matrix4().compose(new THREE.Vector3(x, h - 0.3, z), q.setFromAxisAngle(up, R() * 6.3).clone(), new THREE.Vector3(s, s * (0.85 + R() * 0.4), s))]); this.stand(x, z, 2.2 * s, h + 7.4 * s, 1); n++; }
    for (const l of bins.values()) { const m = new THREE.InstancedMesh(tree, tm, l.length); l.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); this.scene.add(m); }
    const house = (() => { const w = new THREE.BoxGeometry(9, 5, 12).translate(0, 2.5, 0).toNonIndexed(), s = new THREE.Shape([new THREE.Vector2(-5.2, 5), new THREE.Vector2(5.2, 5), new THREE.Vector2(0, 8.6)]), r = new THREE.ExtrudeGeometry(s, { depth: 13, bevelEnabled: false }).translate(0, 0, -6.5), g = mergeGeometries([w, r]); const c: number[] = []; for (let i = 0; i < g.getAttribute('position').count; i++) c.push(...(i < 36 ? [0.62, 0.58, 0.5] : [0.3, 0.12, 0.07])); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; })();
    for (const [vx, vz] of [[-2100, 900], [2300, 2600], [-1500, -3300], [3600, -1700], [700, 4600], [-3600, 3500], [-3300, -6200], [5200, 900], [CITY.x, CITY.z]]) for (let i = 0; i < (vz === CITY.z ? 900 : 46); i++) { const a = R() * 6.283, r = vz === CITY.z ? 620 + R() * 960 : 30 + R() ** 0.7 * 330, x = vx + Math.cos(a) * r, z = vz + Math.sin(a) * r, h = landAt(x, z); if (h > 5 && !inCap(x, z)) { const s = 0.8 + R() * 0.7; hb.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h - 0.4, z), q.setFromAxisAngle(up, Math.floor(R() * 4) * 1.57 + vx).clone(), new THREE.Vector3(s, s, s))); this.stand(x, z, 4.5 * s, h + 5.5 * s, 2); } }
    const hm = new THREE.InstancedMesh(house, new THREE.MeshLambertMaterial({ vertexColors: true }), hb.length); hb.forEach((x, i) => hm.setMatrixAt(i, x)); hm.computeBoundingSphere(); this.scene.add(hm);
  }
  private puff: { p: THREE.Vector3; s: number }[] = [];
  private cumulus() {
    let sd = 5; const R = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296, t = cv(256, 256, g => { for (let i = 0; i < 90; i++) { const a = R() * 6.28, r = R() ** 0.8 * 78, x = 128 + Math.cos(a) * r, y = 138 + Math.sin(a) * r * 0.55, q = 18 + R() * 26, k = g.createRadialGradient(x, y - 5, 0, x, y, q); k.addColorStop(0, 'rgba(255,255,255,.32)'); k.addColorStop(1, 'rgba(236,240,246,0)'); g.fillStyle = k; g.fillRect(0, 0, 256, 256); } });
    for (let i = 0; i < 26; i++) { const x = (R() - 0.5) * 26000, z = (R() - 0.5) * 26000, y = 1350 + R() * 260; for (let k = 0; k < 4; k++) this.puff.push({ p: new THREE.Vector3(x + (R() - 0.5) * 700, y + (R() - 0.3) * 120, z + (R() - 0.5) * 700), s: 420 + R() * 420 }); }
    this.cloudM = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85 }); this.clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.62), this.cloudM, this.puff.length); this.clouds.frustumCulled = false; this.clouds.renderOrder = 3; this.scene.add(this.clouds);
  }

  setTime(t: Time) {
    const [az, el, top, hor, si, hi, day, dusk, sc] = t === 'day' ? [2.3, 0.85, 0x2a63a8, 0xb9cfe0, 3.1, 1.25, 1, 0, 0xfff4e2] : t === 'evening' ? [4.35, 0.17, 0x36507e, 0xe0a678, 2.6, 0.85, 0.75, 0.85, 0xffb06a] : [2.3, 0.6, 0x0a1428, 0x222d42, 0.55, 0.5, 0.02, 0, 0x9db8ff];
    this.dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); this.night = t === 'night' ? 1 : t === 'evening' ? 0.35 : 0; const H = new THREE.Color(hor); this.env = this.sky.bake({ sun: this.dir, top: new THREE.Color(top), hor: H, day, dusk, cloud: 0.32, seed: 3 }); this.scene.environment = this.env; this.scene.environmentIntensity = 0.45;
    this.sun.color.setHex(sc); this.sun.intensity = si; this.hemi.intensity = hi; this.scene.fog = new THREE.Fog(H.clone(), 2500, 26000); for (const m of this.glow) m.opacity = this.papiFar.includes(m) ? 1 : t === 'day' ? 0.35 : 1; for (const m of this.lit) m.emissiveIntensity = 1.15 * this.night + 0.03; this.cloudM.color.set(t === 'day' ? 0xffffff : t === 'evening' ? 0xf0b898 : 0x141a26);
  }
  /** Trees, houses and fire engines: x, z, radius, top, kind, in 20 m squares. */
  private things = new Map<number, number[]>();
  private stand(x: number, z: number, r: number, top: number, kind: number) { for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++) for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) { const k = (i + 4096) * 8192 + j + 4096, l = this.things.get(k); if (l) l.push(x, z, r, top, kind); else this.things.set(k, [x, z, r, top, kind]); } }
  /** What stands here? 0 nothing, 1 tree, 2 house, 3 fire engine. */
  thingAt(x: number, z: number) { const l = this.things.get((Math.floor(x / 20) + 4096) * 8192 + Math.floor(z / 20) + 4096); if (l) for (let i = 0; i < l.length; i += 5) if ((x - l[i]) ** 2 + (z - l[i + 1]) ** 2 < l[i + 2] ** 2 && (l[i + 4] !== 3 || this.crew?.visible)) { this.thingTop = l[i + 3]; return l[i + 4]; } return 0; }
  thingTop = 0;
  /** Height of whatever is solid under (x, z): land, city roofs, suburbs, houses, trees, hangars. */
  /** Landing decks and levelled ground (places.ts): x, z, radius, height. */
  pads: [number, number, number, number][] = [];
  solidAt = (x: number, z: number) => { for (const p of this.pads) if ((x - p[0]) ** 2 + (z - p[1]) ** 2 < p[2] * p[2]) return p[3]; return this.solid(x, z); };
  private solid(x: number, z: number) {
    const h = landAt(x, z), cx = x - CITY.x, cz = z - CITY.z; if (cap) { const n = cap.topN, i = Math.floor(cx / 10 + n / 2), j = Math.floor(cz / 10 + n / 2); if (i >= 0 && j >= 0 && i < n && j < n) return Math.max(h, CITY.y + cap.tops[j * n + i]); } else if (Math.abs(cx) < 396 && Math.abs(cz) < 396) return Math.max(h, CITY.y + this.tops[Math.floor(cz / 4 + 100) * 200 + Math.floor(cx / 4 + 100)]);
    if (cx * cx + cz * cz < 3.3e6) for (const b of this.blocks) if (Math.abs(x - b[0]) < b[2] && Math.abs(z - b[1]) < b[3]) return b[4]; if (x > 219 && x < 245 && z > -128 && z < 124) return FIELD + (z < 4 ? 11 : z > 58 && z < 66 && x < 230 ? 20 : z > 92 ? 6 : 0); return this.thingAt(x, z) ? Math.max(h, this.thingTop) : h;
  }
  paved = (x: number, z: number) => this.pads.some(p => (x - p[0]) ** 2 + (z - p[1]) ** 2 < p[2] * p[2]) || (Math.abs(x) < 17 && Math.abs(z) < RWY.half + 60) || (x > 0 && x < 196 && Math.abs(z) < RWY.half + 8 && (x > 84 && x < 96 || x > 96 && Math.abs(z) < 130 || [RWY.half - 8, 200, -200, 8 - RWY.half].some(q => Math.abs(z - q) < 6)));
  /** Shadows for a 26 m wide aircraft, or sharper ones for a small one. */
  big(on: boolean) { const c = this.sun.shadow.camera, r = on ? 20 : 7; c.left = c.bottom = -r; c.right = c.top = r; c.far = on ? 120 : 80; c.updateProjectionMatrix(); this.sun.shadow.normalBias = on ? 0.06 : 0.025; this.sun.shadow.bias = on ? -0.0015 : -0.0006; }
  private crew: THREE.Group | null = null; private blue!: THREE.MeshBasicMaterial;
  /** Fire engines beside the runway, waiting for you. */
  rescue(on: boolean) {
    if (on && !this.crew) { this.crew = new THREE.Group(); const l: [number, number][] = []; for (const z of [RWY.half - 420, RWY.half - 700, RWY.half - 1000, 0]) l.push([36, z], [-36, z + 40]); const m = new THREE.InstancedMesh(van(10).geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), l.length), k = new THREE.Matrix4(), b = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 8), this.blue = new THREE.MeshBasicMaterial({ color: 0x3a7bff, toneMapped: false }), l.length); l.forEach(([x, z], i) => { k.makeRotationY(x > 0 ? 0 : Math.PI).scale(new THREE.Vector3(1.35, 1.35, 1.35)).setPosition(x, FIELD + 0.03, z); m.setMatrixAt(i, k); m.setColorAt(i, new THREE.Color(0xc21d14)); this.stand(x, z, 5, FIELD + 3.3, 3); b.setMatrixAt(i, k.makeTranslation(x, FIELD + 3.3, z)); }); m.computeBoundingSphere(); b.computeBoundingSphere(); this.crew.add(m, b); this.scene.add(this.crew); }
    if (this.crew) this.crew.visible = on;
  }
  private m4 = new THREE.Matrix4(); private e3 = new THREE.Vector3(); private qq = new THREE.Quaternion(); private cloudT = 0;
  update(plane: THREE.Vector3, cam: THREE.Vector3, wind: THREE.Vector3, t: number) {
    this.sky.mesh.position.copy(cam); this.sun.target.position.copy(plane); this.sun.position.copy(plane).addScaledVector(this.dir, 40); this.sun.target.updateMatrixWorld(); if (this.crew?.visible) this.blue.color.setHex(t % 0.6 < 0.3 ? 0x3a7bff : 0x0a1a40);
    const w = wind.length(), s = this.sock.children[0]; s.rotation.y = Math.atan2(wind.x, wind.z) + Math.sin(t * 1.7) * 0.08 * w / 5; s.rotation.x = Math.max(0.05, 1.25 - w / 7.7 * 1.2) + Math.sin(t * 3.1) * 0.05;
    const L = RWY.half - 300, d = Math.hypot(plane.x + 34, plane.z - L), ang = Math.atan2(plane.y - FIELD - 1, d) * 57.3; this.papi.forEach((m, i) => { const white = ang > [2.5, 2.83, 3.17, 3.5][3 - i]; m.color.setHex(plane.z < L ? 0x222222 : white ? 0xffffff : 0xff2010); this.papiFar[i].color.copy(m.color); this.papiFar[i].visible = plane.z >= L; });
    if (this.clouds && t - this.cloudT > 0.1) { this.cloudT = t; this.puff.forEach((c, i) => { this.e3.subVectors(cam, c.p); this.qq.setFromEuler(new THREE.Euler(0, Math.atan2(this.e3.x, this.e3.z), 0)); this.clouds!.setMatrixAt(i, this.m4.compose(c.p, this.qq, this.e3.set(c.s, c.s, 1))); }); this.clouds.instanceMatrix.needsUpdate = true; }
  }
}
