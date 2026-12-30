import * as THREE from 'three';
import type { Physics } from '../physics';
import { inSpace, floorY, type Manifest, type Space } from './manifest';

// Arrows on the floor that lead you to a room. The walkable floor is sampled once (is there a floor, is there
// room for a person), then the shortest way is found on that grid; the stairs join the floors.

const S = 0.22;
interface Cell { x: number; y: number; z: number; floor: number; wall: number; }
type Pt = THREE.Vector3;

export class Guide {
  group = new THREE.Group();
  target: Space | null = null; path: Pt[] = [];
  private grids = new Map<number, Map<number, Cell>>(); private from = new THREE.Vector3(1e9, 0, 0); private tex: THREE.Texture | null = null; private t = 0;
  private geo = new THREE.PlaneGeometry(0.42, 0.42); private arrows: THREE.Mesh[] = [];
  constructor(private m: Manifest, private phys: Physics) { }

  private key = (ix: number, iz: number) => (ix + 4096) * 8192 + iz + 4096;
  private grid(floor: number) {
    let g = this.grids.get(floor); if (g) return g;
    g = new Map(); this.grids.set(floor, g);
    const y = floorY(this.m, floor), sp = this.m.spaces.filter(s => s.floor === floor), gates = (this.m.doors ?? []).filter(d => Math.abs(d.y - y) < 0.5).map(d => [d.hinge[0] + d.along[0] * d.w / 2, d.hinge[1] + d.along[1] * d.w / 2]);
    // an open door hangs in the way: go around the leaf, not through it
    const leaves = (this.m.doors ?? []).filter(d => Math.abs(d.y - y) < 0.5).map(d => ({ d, x: Math.cos(d.open) * d.along[0] + Math.sin(d.open) * d.along[1], z: Math.cos(d.open) * d.along[1] - Math.sin(d.open) * d.along[0] }));
    const inLeaf = (x: number, z: number) => leaves.some(({ d, x: a, z: b }) => { const u = x - d.hinge[0], v = z - d.hinge[1], s = Math.max(0, Math.min(d.w, u * a + v * b)); return Math.hypot(u - a * s, v - b * s) < 0.28; });
    const x0 = Math.min(...sp.map(s => s.bounds[0])), x1 = Math.max(...sp.map(s => s.bounds[2])), z0 = Math.min(...sp.map(s => s.bounds[1])), z1 = Math.max(...sp.map(s => s.bounds[3]));
    for (let ix = Math.floor(x0 / S); ix * S < x1; ix++) for (let iz = Math.floor(z0 / S); iz * S < z1; iz++) {
      const x = ix * S, z = iz * S;
      if (!sp.some(s => inSpace(s, x, z)) && !gates.some(d => Math.hypot(d[0] - x, d[1] - z) < 0.6)) continue;
      if (this.phys.standFree(x, y, z) && !inLeaf(x, z)) g.set(this.key(ix, iz), { x, y, z, floor, wall: 0 });
    }
    // keep away from walls and tables where there is space to
    for (const [k, c] of g) { const ix = Math.floor(k / 8192) - 4096, iz = k % 8192 - 4096; let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!g.has(this.key(ix + a, iz + b))) n++; c.wall = n; }
    return g;
  }
  private snap(p: Pt, floor: number) { let best = -1, d = 1.6; for (const [k, c] of this.grid(floor)) { const e = Math.hypot(c.x - p.x, c.z - p.z); if (e < d) { d = e; best = k; } } return best; }
  /** Shortest way between two points of one floor. */
  private way(a: Pt, b: Pt, floor: number): Pt[] | null {
    const g = this.grid(floor), s = this.snap(a, floor), e = this.snap(b, floor); if (s < 0 || e < 0) return null;
    const cost = new Map([[s, 0]]), prev = new Map<number, number>(), end = g.get(e)!, heap: [number, number][] = [[0, s]], done = new Set<number>();
    while (heap.length) {
      const k = pop(heap)[1]; if (k === e) break; if (done.has(k)) continue; done.add(k);
      const ix = Math.floor(k / 8192) - 4096, iz = k % 8192 - 4096, c0 = cost.get(k)!;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue; const n = this.key(ix + dx, iz + dz), c = g.get(n); if (!c || (dx && dz && (!g.has(this.key(ix + dx, iz)) || !g.has(this.key(ix, iz + dz))))) continue;
        const v = c0 + S * Math.hypot(dx, dz) * (1 + c.wall * 0.18); if (v < (cost.get(n) ?? Infinity)) { cost.set(n, v); prev.set(n, k); push(heap, [v + Math.hypot(c.x - end.x, c.z - end.z), n]); }
      }
    }
    if (!cost.has(e)) return null;
    const out: Pt[] = []; for (let k: number | undefined = e; k !== undefined; k = prev.get(k)) { const c = g.get(k)!; out.unshift(new THREE.Vector3(c.x, c.y, c.z)); } return out;
  }
  /** The way from your feet to a room's door (its middle, for a hall), stairs included. Empty when there is none. */
  route(from: Pt, fromFloor: number, to: Space): Pt[] {
    const y = floorY(this.m, to.floor), d = this.m.doors?.find(q => q.room === to.id), goal = new THREE.Vector3(to.spawn.x, y, to.spawn.z), gate = d ? new THREE.Vector3(d.hinge[0] + d.along[0] * d.w / 2, y, d.hinge[1] + d.along[1] * d.w / 2) : null;
    const last = (a: Pt) => { if (!gate) return this.way(a, goal, to.floor); const w = this.way(a, gate, to.floor), n = this.way(gate, goal, to.floor); return w && [...w, ...(n ?? []).slice(0, 8)]; };
    return this.link(from, fromFloor, to.floor, last);
  }
  /** The way between two places on foot, stairs included. */
  between(from: Pt, fromFloor: number, to: Pt, toFloor: number): Pt[] { return this.link(from, fromFloor, toFloor, a => this.way(a, to, toFloor)); }
  private link(from: Pt, fromFloor: number, toFloor: number, last: (a: Pt) => Pt[] | null): Pt[] {
    if (fromFloor === toFloor) return smooth(last(from) ?? []);
    const st = this.m.stairs.find(s => s.path && [s.from, s.to].includes(fromFloor) && [s.from, s.to].includes(toFloor)); if (!st) return [];
    const up = st.from === fromFloor, p = st.path!.map(q => new THREE.Vector3(...q)); if (!up) p.reverse();
    const a = this.way(from, p[0], fromFloor), b = last(p[p.length - 1]); if (!a || !b) return [];
    const steps: Pt[] = []; for (let i = 0; i + 1 < p.length; i++) { const n = Math.max(1, Math.round(p[i].distanceTo(p[i + 1]) / S)); for (let j = 0; j < n; j++) steps.push(p[i].clone().lerp(p[i + 1], j / n)); }
    return [...smooth(a), ...steps, p[p.length - 1], ...smooth(b)];
  }
  aim(to: Space | null) { this.target = to; this.from.set(1e9, 0, 0); if (!to) this.draw([]); }
  update(dt: number, feet: Pt, floor: number, here: Space | null, show: boolean) {
    this.group.visible = show && !!this.target; if (!this.group.visible) return;
    if (here && here.id === this.target!.id) { this.aim(null); return; }
    if (this.from.distanceTo(feet) > 1.2 && Math.abs(feet.y - floorY(this.m, floor)) < 0.25) { this.from.copy(feet); this.path = this.route(feet, floor, this.target!); this.draw(this.path); }
    this.t += dt; this.arrows.forEach((a, i) => { const near = a.position.distanceTo(feet) < 0.7; (a.material as THREE.MeshBasicMaterial).opacity = near ? 0 : 0.45 + 0.5 * Math.max(0, Math.cos((i * 0.9 - this.t * 4))); });
  }
  private draw(p: Pt[]) {
    for (const a of this.arrows) { a.removeFromParent(); (a.material as THREE.Material).dispose(); } this.arrows = []; let run = 0.7;
    for (let i = 1; i < p.length && this.arrows.length < 90; i++) {
      run += p[i].distanceTo(p[i - 1]); if (run < 0.95) continue; run = 0;
      const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 2)], m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: this.tex ??= arrow(), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
      m.position.copy(p[i]); m.position.y += 0.03; const g = this.phys.groundBelow(p[i], 0.4); if (Math.abs(g - p[i].y) < 0.35) m.position.y = g + 0.03;
      const slope = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)); m.rotation.set(-Math.PI / 2 + slope, Math.atan2(a.x - b.x, a.z - b.z), 0, 'YXZ'); if (Math.abs(slope) > 0.2) m.position.y += 0.12;
      this.group.add(m); this.arrows.push(m);
    }
  }
}
/** Rounds the corners of a grid path. */
function smooth(p: Pt[]) { let q = p; for (let k = 0; k < 3; k++) q = q.map((v, i) => i && i < q.length - 1 ? v.clone().multiplyScalar(2).add(q[i - 1]).add(q[i + 1]).multiplyScalar(0.25) : v); return q; }
function arrow() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.lineWidth = 22; g.lineCap = g.lineJoin = 'round';
  for (const [w, s] of [[34, 'rgba(4,18,26,.55)'], [20, '#ff4a1c']] as [number, string][]) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); g.moveTo(26, 86); g.lineTo(64, 44); g.lineTo(102, 86); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function push(h: [number, number][], v: [number, number]) { let i = h.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function pop(h: [number, number][]) { const r = h[0], l = h.pop()!; if (h.length) { h[0] = l; let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[i][0] <= h[c][0]) break; [h[c], h[i]] = [h[i], h[c]]; i = c; } } return r; }
