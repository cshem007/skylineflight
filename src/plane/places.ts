import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { van } from '../cars';
import { dressed, folkMaterial, person } from '../kit';
import type { CraftId } from './craft';
import { canvasTex } from './model';
import { CITY, FIELD, landAt, type Scenery } from './scenery';

// Places made for the lessons: helicopter pads, a deck on a city roof, a mountain ledge with somebody waiting, rings in the air.
export interface Spot { x: number; z: number; /** Height of the surface. */ y: number; r: number; name: string }
/** n rings at R metres from the middle of the city, in a zigzag, hs metres above what is below. */
const CIRCUIT: Record<CraftId, { n: number; R: number; zig: number; r: number; hs: number[]; /** how much of the way around */ arc?: number }> = { viper: { n: 12, R: 3700, zig: 420, r: 62, hs: [150, 260, 130, 340, 200, 120] }, sky: { n: 10, R: 1950, zig: 90, r: 50, hs: [110, 150, 100, 170, 130] }, heli: { n: 8, R: 1500, zig: 80, arc: 0.74, r: 35, hs: [70, 110, 60, 120, 90] }, jet: { n: 6, R: 6500, zig: 40, r: 160, arc: 0.62, hs: [330, 420, 300, 450, 380] } };
const FONT = '"Space Grotesk", system-ui, sans-serif';

export class Places {
  base: Spot = { x: 52, z: 0, y: FIELD + 0.06, r: 10, name: 'the pad' }; second: Spot = { x: 52, z: -130, y: FIELD + 0.06, r: 10, name: 'the second pad' }; roof!: Spot; peak!: Spot; camp!: Spot;
  rings: { p: THREE.Vector3; n: THREE.Vector3; r: number }[] = []; private ringM: THREE.Mesh[] = []; private ringKey = ''; private beam: THREE.Mesh; private beamM: THREE.MeshBasicMaterial; who: THREE.InstancedMesh | null = null; private sm: THREE.Points | null = null; private smT = 0; private extra = new THREE.Group();
  constructor(private S: Scenery, private lite: boolean) {
    const t = canvasTex(64, 128, g => { const q = g.createLinearGradient(0, 128, 0, 0); q.addColorStop(0, 'rgba(255,255,255,.85)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 128); }); this.beamM = new THREE.MeshBasicMaterial({ map: t, color: 0xffb020, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }); this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0), this.beamM); this.beam.visible = false; this.beam.renderOrder = 6; S.scene.add(this.beam, this.extra);
  }
  /** A light column over the place to go to. */
  mark(s: { x: number; z: number; y?: number } | null, cam: THREE.Vector3) { const b = this.beam; b.visible = !!s; if (!s) return; const d = Math.hypot(cam.x - s.x, cam.z - s.z), y = s.y ?? landAt(s.x, s.z); b.position.set(s.x, y, s.z); b.scale.set(Math.max(0.35, d * 0.006), 60 + d * 0.16, Math.max(0.35, d * 0.006)); this.beamM.opacity = 0.42 * THREE.MathUtils.clamp((d - 14) / 40, 0, 1); }

  /* ---------- for the helicopter ---------- */
  heli() {
    const S = this.S; this.roof = this.findRoof(); const [peak, camp] = this.findPeak(); this.peak = peak; this.camp = camp; const H = canvasTex(512, 512, g => { g.fillStyle = '#3d444a'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 5000; i++) { g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.08)'; g.fillRect(Math.random() * 512, Math.random() * 512, 3, 3); } g.strokeStyle = '#f2f4f4'; g.lineWidth = 16; g.beginPath(); g.arc(256, 256, 226, 0, 7); g.stroke(); g.strokeStyle = '#ffb020'; g.lineWidth = 9; g.beginPath(); g.arc(256, 256, 132, 0, 7); g.stroke(); g.fillStyle = '#f2f4f4'; g.font = `700 200px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 256, 268); }), top = new THREE.MeshLambertMaterial({ map: H, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), lampM = new THREE.MeshBasicMaterial({ color: 0x7dffb0, toneMapped: false }), steel = new THREE.MeshStandardMaterial({ color: 0x8d979f, roughness: 0.5, metalness: 0.5 }), stone = new THREE.MeshLambertMaterial({ color: 0x7c776c }), lamps: THREE.BufferGeometry[] = [], beams: THREE.BufferGeometry[] = [], rock: THREE.BufferGeometry[] = [], M = new THREE.Matrix4();
    for (const s of [this.base, this.second, this.roof, this.peak, this.camp]) {
      S.pads.push([s.x, s.z, s.r, s.y]); const d = new THREE.Mesh(new THREE.CircleGeometry(s.r, 40).rotateX(-Math.PI / 2), top); d.position.set(s.x, s.y + 0.01, s.z); d.receiveShadow = true; S.scene.add(d); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; lamps.push(new THREE.SphereGeometry(0.11, 6, 5).applyMatrix4(M.makeTranslation(s.x + Math.cos(a) * (s.r - 0.3), s.y + 0.1, s.z + Math.sin(a) * (s.r - 0.3)))); }
      if (s === this.roof) { beams.push(new THREE.CylinderGeometry(s.r, s.r, 0.5, 40).translate(s.x, s.y - 0.26, s.z)); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; beams.push(new THREE.BoxGeometry(1.5, 0.06, 0.06).applyMatrix4(M.makeRotationY(-a).setPosition(s.x + Math.cos(a) * (s.r + 0.7), s.y - 0.1, s.z + Math.sin(a) * (s.r + 0.7)))); } beams.push(new THREE.TorusGeometry(s.r + 1.4, 0.05, 6, 48).rotateX(Math.PI / 2).translate(s.x, s.y + 0.05, s.z)); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.4, q = s.r * 0.72; beams.push(new THREE.CylinderGeometry(0.16, 0.16, 7, 8).translate(s.x + Math.cos(a) * q, s.y - 4, s.z + Math.sin(a) * q)); } beams.push(new THREE.BoxGeometry(2.4, 5.5, 2.4).translate(s.x, s.y - 3.2, s.z)); }
      if (s === this.peak || s === this.camp) rock.push(new THREE.CylinderGeometry(s.r, s.r + 9, 14, 11).translate(s.x, s.y - 7.02, s.z));
    }
    S.scene.add(new THREE.Mesh(mergeGeometries(lamps), lampM)); const b = new THREE.Mesh(mergeGeometries(beams.map(g => g.index ? g.toNonIndexed() : g)), steel); b.castShadow = b.receiveShadow = true; S.scene.add(b); const rk = new THREE.Mesh(mergeGeometries(rock.map(g => g.toNonIndexed())), stone); for (const g of [rk.geometry]) g.computeVertexNormals(); rk.receiveShadow = true; S.scene.add(rk);
    // the rescue: one person in red, signal smoke; tents and two cars at the camp
    this.who = new THREE.InstancedMesh(dressed(person(this.lite ? 6 : 9)), folkMaterial(), 1); this.who.setColorAt(0, new THREE.Color(0xd8321c)); this.who.frustumCulled = false; this.extra.add(this.who); const puff = canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }); { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(60 * 3), 3)); this.sm = new THREE.Points(g, new THREE.PointsMaterial({ map: puff, size: 4.2, color: 0xff6a2a, transparent: true, opacity: 0.55, depthWrite: false })); this.sm.frustumCulled = false; this.extra.add(this.sm); }
    const c = this.camp, tent = new THREE.MeshLambertMaterial({ color: 0xe07b1e, side: THREE.DoubleSide }), tg: THREE.BufferGeometry[] = [], cars = new THREE.InstancedMesh(van(10).geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 2), m = new THREE.Matrix4(); for (let i = 0; i < 4; i++) { const a = 0.7 + i * 0.36, x = c.x + Math.cos(a) * 23, z = c.z + Math.sin(a) * 23; tg.push(new THREE.CylinderGeometry(0.05, 2.2, 2, 4, 1).rotateY(0.785 - a).translate(x, landAt(x, z) + 0.9, z)); } this.extra.add(new THREE.Mesh(mergeGeometries(tg), tent)); for (let i = 0; i < 2; i++) { const a = 2.5 + i * 0.35, x = c.x + Math.cos(a) * 21, z = c.z + Math.sin(a) * 21; cars.setMatrixAt(i, m.makeRotationY(a).setPosition(x, landAt(x, z) + 0.05, z)); cars.setColorAt(i, new THREE.Color(i ? 0xf2f2f2 : 0xc21d14)); } cars.computeBoundingSphere(); this.extra.add(cars); this.extra.visible = false;
  }
  /** Show the people and the smoke of the rescue. k: 0 waiting at the pad edge … 1 at the door of the helicopter at d; above 1 = on board. */
  rescue(on: boolean, k = 0, d?: THREE.Vector3) { this.extra.visible = on; if (!on || !this.who || !this.sm) return; const p = this.peak, x0 = p.x + 7, z0 = p.z + 4, q = new THREE.Matrix4(), w = this.who; w.visible = k <= 1; if (w.visible) { const x = d ? x0 + (d.x - x0) * k : x0, z = d ? z0 + (d.z - z0) * k : z0; q.makeRotationY(d ? Math.atan2(d.x - x0, d.z - z0) : Math.sin(performance.now() / 700) * 0.4).setPosition(x, p.y, z); w.setMatrixAt(0, q); w.instanceMatrix.needsUpdate = true; } this.sm.visible = k < 0.05; }
  update(dt: number, wind: THREE.Vector3) { if (!this.extra.visible || !this.sm?.visible) return; this.smT += dt; const a = this.sm.geometry.getAttribute('position') as THREE.BufferAttribute, p = this.peak; for (let i = 0; i < a.count; i++) { const f = (i / a.count + this.smT * 0.12) % 1, q = i * 2.4; a.setXYZ(i, p.x + 7.5 + wind.x * f * 6 + Math.sin(q) * f * 4 + f * 8, p.y + 0.2 + f * 26, p.z + 6 + wind.z * f * 6 + Math.cos(q * 1.3) * f * 4); } a.needsUpdate = true; }
  /** The best roof: as high as its neighbours or higher, near the middle of the city, on the side you come from. */
  private findRoof(): Spot {
    const S = this.S, R = 1000, n = R / 5 + 1, g = new Float32Array(n * n), X = (i: number) => CITY.x - R + i * 10; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[j * n + i] = S.solidAt(X(i), CITY.z - R + j * 10); let best = -1e9, bi = 0, bj = 0, by = 0;
    for (let j = 8; j < n - 8; j++) for (let i = 8; i < n - 8; i++) { const x = X(i), z = CITY.z - R + j * 10, h = g[j * n + i], gr = landAt(x, z); if (h - gr < 14 || h - gr > 130) continue; let low = 0, near = -1e9, far = -1e9; for (let q = -7; q <= 7; q++) for (let p = -7; p <= 7; p++) { const v = g[(j + q) * n + i + p], m = Math.max(Math.abs(p), Math.abs(q)); if (m <= 1) { if (v < h - 7) low++; near = Math.max(near, v); } else far = Math.max(far, v - Math.max(0, m - 2) * 4); } if (near > h + 3 || far > h + 5) continue; const d = Math.hypot(x - CITY.x, z - CITY.z), s = Math.min(h - gr, 70) * 0.5 - low * 2.5 - Math.abs(d - 420) * 0.03 - Math.max(0, far - h) * 3; if (s > best) { best = s; bi = i; bj = j; by = near; } }
    if (best < -1e8) { const x = CITY.x, z = CITY.z + 1300; return { x, z, y: S.solidAt(x, z) + 6, r: 11, name: 'the roof' }; } return { x: X(bi), z: CITY.z - R + bj * 10, y: by + 3.4, r: 11, name: 'the roof' };
  }
  /** A summit in the east, and a flat place below it towards the airfield. */
  private findPeak(): [Spot, Spot] {
    let b = -1e9, px = 9000, pz = 0; const top = (x: number, z: number, r: number) => { let m = -1e9; for (let i = 0; i < 16; i++) m = Math.max(m, landAt(x + Math.cos(i / 8 * Math.PI) * r * (i % 2 ? 1 : 0.5), z + Math.sin(i / 8 * Math.PI) * r * (i % 2 ? 1 : 0.5))); return Math.max(m, landAt(x, z)); };
    for (let x = 7500; x <= 14000; x += 125) for (let z = -5000; z <= 6000; z += 125) { const h = landAt(x, z); if (h < 320 || h > 900) continue; let hi = 0, drop = 0; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, v = landAt(x + Math.cos(a) * 190, z + Math.sin(a) * 190); hi = Math.max(hi, v - h); drop += h - v; } if (hi > 0) continue; const s = drop / 8 - x * 0.02 + h * 0.08; if (s > b) { b = s; px = x; pz = z; } }
    let c = 1e9, cx = px - 2500, cz = pz; for (let a = 0; a < 6.28; a += 0.12) for (let r = 1900; r < 3400; r += 150) { const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r, h = landAt(x, z); if (h < 8 || x > px) continue; let sl = 0; for (let i = 0; i < 8; i++) sl = Math.max(sl, Math.abs(landAt(x + Math.cos(i * 0.785) * 60, z + Math.sin(i * 0.785) * 60) - h)); const s = sl * 3 + h * 0.05 + (this.S.thingAt(x, z) ? 400 : 0); if (s < c) { c = s; cx = x; cz = z; } }
    return [{ x: px, z: pz, y: top(px, pz, 11) + 0.4, r: 11, name: 'the mountain' }, { x: cx, z: cz, y: top(cx, cz, 11) + 0.3, r: 11, name: 'the camp' }];
  }

  /* ---------- rings ---------- */
  ringsOn(on: boolean) { this.setRings(on ? this.circuit('viper') : null); }
  private plans = new Map<CraftId, number[][]>();
  /** Rings around the city for this aircraft, as wide apart as it needs to turn. Rows of place, direction and radius: that is also how a friend's device gets them. */
  circuit(c: CraftId): number[][] {
    const had = this.plans.get(c); if (had) return had; const { n, R, zig, r, hs, arc = 0.93 } = CIRCUIT[c], pts: THREE.Vector3[] = [], S = this.S, flat = (i: number) => { const a = Math.PI * 0.72 - i / n * 6.283 * arc, d = R + (i % 2 ? zig : -zig); return [CITY.x + Math.cos(a) * d, CITY.z + Math.sin(a) * d]; };
    for (let i = 0; i < n; i++) { const [x, z] = flat(i); let h = 0; for (let k = 0; k < 9; k++) h = Math.max(h, S.solidAt(x + (k % 3 - 1) * 90, z + (Math.floor(k / 3) - 1) * 90)); if (c !== 'viper') for (const s of [-1, 1]) { const [u, v] = flat(i + s); for (let k = 1; k < 24; k++) h = Math.max(h, S.solidAt(x + (u - x) * k / 46, z + (v - z) * k / 46)); } pts.push(new THREE.Vector3(x, h + hs[i % hs.length], z)); }
    const rows = pts.map((p, i) => { const q = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(); return [p.x, p.y, p.z, q.x, q.y, q.z, r].map(v => +v.toFixed(3)); }); this.plans.set(c, rows); return rows;
  }
  setRings(rows: number[][] | null) {
    const key = rows ? rows.join() : ''; if (key !== this.ringKey && rows) {
      this.ringKey = key; for (const m of this.ringM) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.ringM = []; this.rings = rows.map(g => ({ p: new THREE.Vector3(g[0], g[1], g[2]), n: new THREE.Vector3(g[3], g[4], g[5]).normalize(), r: g[6] }));
      for (const { p, n, r } of this.rings) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.055, 10, 56), new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.9, toneMapped: false, fog: false })); m.position.copy(p); m.lookAt(p.clone().add(n)); this.S.scene.add(m); this.ringM.push(m); }
    } for (const m of this.ringM) m.visible = !!rows;
  }
  /** Colours: next one bright, the one after it white, done ones gone. */
  ringAt(i: number, t: number) { this.ringM.forEach((m, k) => { const q = m.material as THREE.MeshBasicMaterial; m.visible = k >= i; q.color.setHex(k === i ? 0xffb020 : 0xffffff); q.opacity = k === i ? 0.8 + Math.sin(t * 7) * 0.2 : k === i + 1 ? 0.5 : 0.16; }); }
}
