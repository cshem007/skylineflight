import * as THREE from 'three';
import { Kit } from './landmarks';

// Paris, close up: what the map data gets wrong around the Eiffel Tower, and the places people fly to (explore.ts).
// Simple shapes from public dimensions, metres.

/** Buildings that are not there when you look: the aquarium lies under the garden, and nothing stands in the middle of the Champ de Mars.
 *  The museum on the quai Branly is a box in the map; branly() builds it. */
export const PARIS_DROP: [number, number][] = [[-460, -480], [138, 103], [160, -450], [194, -457]];
/** Bridges, straight in the data (x, z, height in decimetres), so cars and people follow. */
export function mendBridges(b: Int16Array) {
  for (let i = 0; i < b.length;) {
    const n = b[i], k = b[i + 2], p = i + 3; if (k !== 2 && Math.hypot(b[p] - 1009, b[p + 1] + 5562) < 30) b[i + 1] = 72;      // Debilly is 8 m wide, not 2
    for (let q = 0; q < n; q++) { const o = p + q * 3; if (Math.max(Math.abs(b[o]), Math.abs(b[o + 1])) > 7600) continue; if (k === 2) b[o + 2] = 26; else if (q > 1 && q < n - 2) b[o + 2] = Math.max(b[o + 2], -50); }      // metro line 6 runs above the road
    i = p + n * 3;
  }
}
const inside = (r: number[], x: number, z: number) => { let c = false; for (let a = 0, b = r.length - 2; a < r.length; b = a, a += 2) if (r[a + 1] > z !== r[b + 1] > z && x < (r[b] - r[a]) * (z - r[a + 1]) / (r[b + 1] - r[a + 1]) + r[a]) c = !c; return c; };
export const dropped = (ring: number[]) => PARIS_DROP.some(([x, z]) => inside(ring, x, z));

const at = (x: number, y: number, z: number, dx = 1, dz = 0) => new Kit(new THREE.Vector3(x, y, z), -Math.atan2(dz, dx));      // local x points along (dx, dz)
const M = [...Array(13).keys()];

/** Passerelle Debilly: a footbridge hanging between two steel arches. */
function debilly() {
  const k = at(68.2, -4.5, -618.4, 65.4, 124.6), c = '#4d6152', S = 38, y = (u: number) => 7 - 11.5 * u * u;
  for (const z of [-3.7, 3.7]) for (let i = 0; i < 20; i++) {
    const a = -1 + i / 10, b = a + 0.1, A = y(a), B = y(b); k.beam([a * S, A, z], [b * S, B, z], 0.55, c).beam([a * S, A - 1.5, z], [b * S, B - 1.5, z], 0.4, c).beam([a * S, A - 1.5, z], [b * S, B, z], 0.22, c);
    if (A > 1) k.beam([a * S, 0, z], [a * S, A - 1.5, z], 0.18, c); if (A > 4.6 && z < 0) k.beam([a * S, A, z], [a * S, A, -z], 0.25, c);
  }
  for (const s of [-1, 1]) k.box(3.4, 6, 9.5, s * (S + 1), -8, 0, '#b9ae98'); return k.mesh({ metalness: 0.2 });
}
/** Pont de Bir-Hakeim: the metro on steel columns above the road, and a train that waits for you. */
function birHakeim() {
  const dx = 154.5, dz = 235.6, L = Math.hypot(dx, dz), k = at(-618, 0, 147, dx, dz), c = '#7f8d86', h = L / 2 - 14;
  for (let x = -h; x <= h; x += 6.2) { if (Math.abs(x) < 13) continue; for (const z of [-3.1, 3.1]) k.lathe([[0.42, -5.6], [0.24, -4.4], [0.2, 0.6], [0.55, 1.5]], c, x, z, 8); k.beam([x, 1.4, -3.4], [x, 1.4, 3.4], 0.35, c); if (x + 6.2 <= h) for (const z of [-3.1, 3.1]) k.beam([x, 0.7, z], [x + 3.1, 1.5, z], 0.2, c).beam([x + 3.1, 1.5, z], [x + 6.2, 0.7, z], 0.2, c); }
  k.box(2 * h + 20, 0.7, 7.6, 0, 1.6, 0, c); for (const z of [-3.8, 3.8]) k.box(2 * h + 20, 1.1, 0.12, 0, 2.3, z, '#66736d');
  const st = '#cfc3a9'; k.box(24, 6.4, 11, 0, -5.6, 0, st).box(26, 0.8, 12.4, 0, 0.9, 0, '#ddd2ba'); for (const z of [-5.6, 5.6]) k.box(5, 5.4, 0.3, 0, -5.4, z, '#3c4a48');
  for (let i = 0; i < 5; i++) { const x = 30 + i * 15.4; k.box(14.9, 2.1, 2.5, x, 3, -1.7, '#e8ebe4').box(14.95, 0.55, 2.55, x, 3.1, -1.7, '#4fa88c').box(14.4, 0.3, 2.2, x, 5.1, -1.7, '#aab1ad').box(14.96, 0.85, 2.56, x, 3.95, -1.7, '#1c2529'); }
  return k.mesh({ metalness: 0.15 });
}
/** École Militaire: the middle pavilion with its columns and the square dome. */
function ecole(y: number) {
  const k = at(540, y, 492, 0.72, -0.69), w = '#dccfb2', d = '#c9b997', slate = '#5d6973';      // local -z looks down the Champ de Mars
  k.box(27, 23, 23, 0, 0, 0, w).box(29, 1.2, 25, 0, 22.4, 0, d).box(19, 0.8, 5, 0, 0, -13.5, d);
  for (let i = 0; i < 8; i++) k.lathe([[0.85, 0.8], [0.78, 9], [0.66, 17], [1.05, 18]], w, -8.4 + i * 2.4, -14.4, 12); k.box(20, 1.9, 4.4, 0, 18, -13.6, w);
  const roof = (x: number, h: number) => k.beam([0, 19.9 + h, -15.4], [x, 19.9, -15.4], 0.5, d); roof(-10, 4); roof(10, 4); for (let i = 0; i < 10; i++) k.box(20 - i * 2, 0.4, 3.6, 0, 19.9 + i * 0.4, -13.4, w);
  const R = Math.SQRT2, dome: [number, number][] = M.map(i => { const a = i / 12 * 1.36; return [Math.max(0.01, (2.6 + 9.6 * Math.cos(a)) * R), 23.6 + 12.5 * Math.sin(a)]; }); k.add(new THREE.LatheGeometry(dome.map(p => new THREE.Vector2(...p)), 4).rotateY(Math.PI / 4), slate);
  k.box(7, 0.7, 7, 0, 35.4, 0, d).box(4, 2.6, 4, 0, 36, 0, w).box(5, 0.4, 5, 0, 38.6, 0, d).beam([0, 39, 0], [0, 47, 0], 0.2, '#777').box(1.5, 1.8, 0.08, 0.8, 45, 0, '#22418c').box(1.5, 1.8, 0.08, 2.3, 45, 0, '#f2f2f0').box(1.5, 1.8, 0.08, 3.8, 45, 0, '#c8283a');
  k.box(2.6, 3, 0.3, 0, 26, -12.6, w); return k.mesh();
}
/** Musée du quai Branly: a long body on stilts, coloured boxes sticking out towards the Seine, and the wall of plants. */
function branly(y: number) {
  const k = new Kit(new THREE.Vector3(0, y, 0)), N: [number, number][] = [[79, -417], [82, -426], [94, -433], [114, -444], [122, -449], [141, -456], [152, -461], [168, -466], [185, -472], [211, -477]], S: [number, number][] = [[216, -459], [189, -446], [170, -435], [151, -432], [136, -424], [124, -416], [105, -402]];
  const shape = (p: [number, number][], h: number, y0: number, c: string) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2).translate(0, y0, 0); k.add(g, c); };
  shape([...N, ...S], 10.5, 9.5, '#7a3b2c'); shape([...N, ...S], 0.5, 20, '#4a4742'); shape([...N, ...S], 0.6, 8.9, '#3a3330');
  const oval: [number, number][] = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * 6.2832; return [194 + Math.cos(a) * 20, -459 + Math.sin(a) * 8.5]; }); shape(oval, 3.4, 20.5, '#2d3a40'); shape(oval, 0.4, 23.9, '#8d8f8c');
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, col = ['#a8432c', '#c9812e', '#7c2f28', '#d3a23c', '#8f5a34', '#b5562f', '#5f3b30', '#c46a3a'];
  for (let i = 1; i + 1 < N.length; i++) { const [ax, az] = N[i], [bx, bz] = N[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 6.2)); for (let q = 0; q < n; q++) { const f = (q + 0.5) / n, w = 3 + r() * 2.4, h = 3.2 + r() * 4.6, d = 3 + r() * 4, g = new THREE.BoxGeometry(w, h, d + 2).translate(0, 11 + r() * (8.2 - h) + h / 2, -d / 2 + 1).rotateY(-Math.atan2(bz - az, bx - ax)).translate(ax + (bx - ax) * f, 0, az + (bz - az) * f); k.add(g, col[Math.floor(r() * col.length)]); } }
  for (const [x, z] of [[100, -418], [118, -430], [112, -412], [136, -441], [150, -446], [165, -450], [180, -458], [196, -464], [205, -468], [172, -440], [195, -452], [92, -424]]) k.lathe([[0.7, -1], [0.55, 9.6]], '#54443b', x, z, 10);
  // the green wall, on the corner house by the river
  const G = ['#4d7a37', '#6b9a45', '#3a6331', '#86ad55', '#577f3f', '#2f5430', '#9a8f4a', '#74603f']; for (const [a, b] of [[[14, -422], [23, -430]], [[23, -430], [34, -437]], [[34, -437], [45, -437]]]) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 1.5), ang = -Math.atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i < n; i++) for (let j = 0; j < 14; j++) { const f = (i + 0.5) / n, d = 0.4 + r() * 0.5, v = Math.sin(i * 0.7 + j * 0.45) + r() * 1.3; k.add(new THREE.BoxGeometry(1.62, 1.62, d).translate(0, 1 + j * 1.55, -d / 2 - 0.1).rotateY(ang).translate(a[0] + (b[0] - a[0]) * f, 0, a[1] + (b[1] - a[1]) * f), G[Math.abs(Math.floor(v * 3)) % G.length]); } }
  return k.mesh();
}
/** Fontaine de Varsovie: twenty water cannons pointed at the tower. You can fly through them. */
function jets(y: number) {
  const g: number[] = [], uv: number[] = [], f = Math.SQRT1_2, jet = (x: number, z: number, L: number, H: number, w: number) => {      // two crossed ribbons along the arc
    for (let i = 0; i < 14; i++) { const P = (u: number) => [x + f * L * u, y + 0.4 + H * 4 * u * (1 - u), z + f * L * u], a = P(i / 14), b = P((i + 1) / 14), wa = w * (0.25 + i / 14), wb = w * (0.25 + (i + 1) / 14); for (const [nx, ny, nz] of [[f, 0, -f], [0, 1, 0]]) { const q = [[-1, a, wa, i / 14], [1, a, wa, i / 14], [1, b, wb, (i + 1) / 14], [-1, a, wa, i / 14], [1, b, wb, (i + 1) / 14], [-1, b, wb, (i + 1) / 14]] as [number, number[], number, number][]; for (const [s, p, k, v] of q) { g.push(p[0] + nx * s * k, p[1] + ny * s * k, p[2] + nz * s * k); uv.push(s * 0.5 + 0.5, v * 3); } } } };
  for (let i = 0; i < 20; i++) { const o = (i - 9.5) * 1.05 + Math.sign(i - 9.5) * 0.8 * Math.floor(Math.abs(i - 9.5) / 5); jet(-481 + o * f, -496 - o * f, 48, 11, 0.55); }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const u = 14 + i * 13; jet(-481 + u * f + s * 12 * f, -496 + u * f - s * 12 * f, 2.2, 7, 0.5); }
  const c = document.createElement('canvas'); c.width = 32; c.height = 128; const x = c.getContext('2d')!; for (let i = 0; i < 900; i++) { const u = Math.random(), a = Math.sin(u * Math.PI); x.fillStyle = `rgba(255,255,255,${0.55 * a * Math.random()})`; x.fillRect(u * 32, Math.random() * 128, 1.5, 4 + Math.random() * 10); }
  const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(g, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.computeVertexNormals();
  const m = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ map: t, emissive: 0x33404a, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.name = 'jets'; m.userData.soft = true; m.onBeforeRender = () => { t.offset.y = -(performance.now() / 900) % 1; }; return m;
}
export const parisMeshes = (base: (x: number, z: number) => number): THREE.Mesh[] => [debilly(), birHakeim(), ecole(base(540, 480)), branly(base(150, -470)), jets(-5.1)];
