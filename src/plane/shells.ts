import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CraftId } from './craft';
import type { Fighter } from './fighter';
import type { FighterShip } from './fightermodel';
import type { Jet } from './jet';
import type { Skylark } from './model';
import type { Airplane } from './physics';
import { reclad } from './skin';

// The aircraft of your friends. Each is a plaster cast of the one you can sit in, seen from outside: everything of one material in one piece,
// so eight of them cost about as much to draw as your own. Cast once per type, when the first friend flies one.

const M = new THREE.Matrix4(), INV = new THREE.Matrix4(), B = new THREE.Box3(), S = new THREE.Vector3();
type Skip = (o: THREE.Object3D) => boolean;

function cast(of: THREE.Object3D, root: THREE.Object3D, skip: Skip, mats: Map<THREE.Material, THREE.Material>): THREE.Group {
  const bins = new Map<THREE.Material, THREE.BufferGeometry[]>(), out = new THREE.Group(); INV.copy(root.matrixWorld).invert();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || skip(o)) return; const m = o as THREE.Mesh, k = m.material as THREE.MeshStandardMaterial;
    if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(k) && k.visible && k.opacity > 0.01 && !(k as unknown as THREE.ShaderMaterial).isShaderMaterial) {
      const g0 = m.geometry; g0.computeBoundingSphere(); M.multiplyMatrices(INV, m.matrixWorld); const r = g0.boundingSphere!.radius * M.getMaxScaleOnAxis(), glows = (k as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial;
      if (r > (glows && !k.map ? 0.03 : 0.09) && !(glows && k.map && !k.transparent)) {      // knobs, needles and screens: nobody sees those from outside
        const g = new THREE.BufferGeometry(), n = g0.getAttribute('position').count; g.setAttribute('position', g0.getAttribute('position').clone()); g.setAttribute('normal', (g0.getAttribute('normal') ?? new THREE.BufferAttribute(new Float32Array(n * 3), 3)).clone()); if (k.map) g.setAttribute('uv', (g0.getAttribute('uv') ?? new THREE.BufferAttribute(new Float32Array(n * 2), 2)).clone());
        if (k.userData.clad) g.setAttribute('occ', (g0.getAttribute('occ') ?? new THREE.BufferAttribute(new Float32Array(n), 1)).clone());
        const ix = g0.index ? Array.from(g0.index.array) : Array.from({ length: n }, (_, i) => i); if (M.determinant() < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.setIndex(ix); g.applyMatrix4(M); bins.set(k, [...(bins.get(k) ?? []), g]);
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(of);
  for (const [k, l] of bins) { const g = mergeGeometries(l); l.forEach(x => x.dispose()); if (!g) continue; let m = mats.get(k); if (!m) mats.set(k, m = reclad(k.clone())); const o = new THREE.Mesh(g, m); if (k.transparent) o.renderOrder = 4; out.add(o); } return out;
}

interface Cast { up: THREE.Group; down: THREE.Group | null; spin: THREE.Group | null; hub: THREE.Vector3; fire: THREE.Group | null }
export interface Shell { root: THREE.Group; pose(wheels: boolean, burn: number, turn: number, dt: number): void }

export class Shells {
  private casts = new Map<CraftId, Cast>();
  /** ship and model: the ones you fly yourself. `keep` = things of the player that hang in the aircraft (arms, boards, cameras). */
  constructor(private ship: (c: CraftId) => Skylark, private model: () => Airplane, private env: { qnh: number; bug: number }, private keep: Skip) {}
  private make(c: CraftId, like: Airplane): Cast {
    const s = this.ship(c); if (c === 'viper') for (const b of (s as FighterShip).bombs) b.visible = true; const P = s.parts ?? {}, mats = new Map<THREE.Material, THREE.Material>(), now = this.model(), home = s.root.parent, shot = (wheels: boolean) => {
      like.reset(now.pos.x, now.pos.y, now.pos.z, 0, wheels ? 0 : 60); like.ctl.master = true; like.running = true; like.rpm = 2400; if (c === 'jet') (like as Jet).gear = wheels ? [1, 1, 1] : [0, 0, 0]; if (c === 'viper') { (like as Fighter).gear = +wheels; (like as Fighter).burn = 1; } s.update(like, 0.016, this.env); s.outside(true); s.root.updateMatrixWorld(true);
      return cast(s.root, s.root, o => o === P.spin || o === P.fire || o === s.guest || o === s.coach.mesh || this.keep(o) || c === 'sky' && deep(o, s.root), mats); };
    const up = shot(c === 'sky' || c === 'heli'), down = c === 'jet' || c === 'viper' ? shot(true) : null, part = (o?: THREE.Object3D) => o ? cast(o, o === P.spin ? o : s.root, () => false, mats) : null, hub = new THREE.Vector3(); if (P.spin) { P.spin.updateWorldMatrix(true, false); hub.setFromMatrixPosition(P.spin.matrixWorld).applyMatrix4(INV.copy(s.root.matrixWorld).invert()); }
    const r = { up, down, spin: part(P.spin), hub, fire: part(P.fire) }; if (home) s.update(now, 0, this.env); return r;      // the one you sit in goes back to how it was
  }
  make1(c: CraftId, like: Airplane): Shell {
    let k = this.casts.get(c); if (!k) this.casts.set(c, k = this.make(c, like)); const root = new THREE.Group(), up = k.up.clone(), down = k.down?.clone() ?? null, spin = k.spin?.clone() ?? null, fire = k.fire?.clone() ?? null; root.add(up); if (down) root.add(down); if (spin) { spin.position.copy(k.hub); root.add(spin); } if (fire) root.add(fire);
    return { root, pose(wheels, burn, turn, dt) { if (down) { down.visible = wheels; up.visible = !wheels; } if (spin) spin.rotation.y -= turn * 41 * dt; if (fire) { fire.visible = burn > 0.05; } } };
  }
}
/** Deep inside the cabin of the light aircraft: pedals, rods, radios. The people stay. */
function deep(o: THREE.Object3D, root: THREE.Object3D) { const m = o as THREE.Mesh; if (!m.isMesh) return false; for (let q: THREE.Object3D | null = o; q && q !== root; q = q.parent) if (q.name === 'pilot') return false; B.setFromObject(m).applyMatrix4(INV.copy(root.matrixWorld).invert()); B.getSize(S); return B.min.x > -0.72 && B.max.x < 0.72 && B.min.y > -0.75 && B.max.y < 0.5 && B.min.z > -1.9 && B.max.z < 2; }
