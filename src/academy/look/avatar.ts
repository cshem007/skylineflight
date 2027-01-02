import * as THREE from 'three';
import { dark } from '../building/dark';
import { rbox } from '../../models';
import { HOT, INK, mix } from './theme';
import { LIMBS, Rig, STAND, bodyParts, type Bones, type Pose, type V } from './body';
export { STAND, blend, pose, type Pose, type V } from './body';

// The pilot: a figure cut from red-orange crystal, with a backpack, FPV goggles and a radio.
// Everything is generated (no model file); the body and how it moves are in body.ts.
// Figure space: feet at the origin, facing -Z, right hand on +X, metres. The figure is 1.74 m tall.

export interface AvatarOptions { env?: THREE.Texture | null }

export class Avatar {
  root = new THREE.Group();
  /** The body only (hidden when you look through your own eyes). */
  body = new THREE.Group();
  private shade: THREE.Mesh[] = [];
  bag = new THREE.Group(); private lid = new THREE.Group(); private straps: THREE.Object3D;
  goggles = new THREE.Group(); private screen: THREE.MeshBasicMaterial;
  radio = new THREE.Group(); private sticks: THREE.Object3D[] = [];
  /** Where a thing sits when the right hand holds it. */
  readonly palmR = new THREE.Object3D(); readonly palmL = new THREE.Object3D();
  private pelvis: THREE.Mesh; private chest: THREE.Mesh; private head: THREE.Group;
  private limbs: Record<string, THREE.Object3D> = {};
  private skin: THREE.MeshStandardMaterial;

  constructor(o: AvatarOptions = {}) {
    const skin = this.skin = new THREE.MeshStandardMaterial({ color: 0xf42c0c, vertexColors: true, flatShading: true, roughness: 0.28, metalness: 0.05, envMap: o.env ?? null, envMapIntensity: 0.7, emissive: 0xff2a08, emissiveIntensity: 0.14 });
    const m = (g: THREE.BufferGeometry, parent: THREE.Object3D = this.body) => { const x = new THREE.Mesh(g, skin); x.castShadow = true; parent.add(x); return x; };
    this.root.add(this.body); const parts = bodyParts();

    this.pelvis = m(parts.pelvis);
    this.chest = m(parts.chest);
    this.head = new THREE.Group(); this.body.add(this.head);
    m(parts.head, this.head);

    for (const n of LIMBS) this.limbs[n] = m(parts[n]);
    this.rig = new Rig({ pelvis: this.pelvis, chest: this.chest, head: this.head, ...this.limbs } as unknown as Bones);
    this.limbs.handR.add(this.palmR); this.limbs.handL.add(this.palmL); this.palmR.position.set(-0.03, -0.1, 0); this.palmL.position.set(0.03, -0.1, 0);

    /* ---- gear: ink, with a little of the hot colour ---- */
    const std = (color: number, rough = 0.7, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMap: o.env ?? null, envMapIntensity: 0.6 });
    const cloth = std(0x262a32, 0.85), cloth2 = std(0x343944, 0.85), hot = std(HOT, 0.6), black = std(INK, 0.35), gloss = std(0x08090c, 0.08, 0.2), metal = std(0xb9c0c8, 0.3, 0.9);
    const put = (g: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Object3D, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const q = new THREE.Mesh(g, mat); q.position.set(x, y, z); q.rotation.set(rx, ry, rz); q.castShadow = true; p.add(q); return q; };
    // backpack: origin at the middle of its bottom, its back panel (the side you wear) towards -Z
    put(rbox(0.29, 0.4, 0.15, 0.045), cloth, this.bag, 0, 0.2, 0); put(rbox(0.23, 0.18, 0.055, 0.022), cloth2, this.bag, 0, 0.13, 0.088); put(rbox(0.235, 0.012, 0.06, 0.005), hot, this.bag, 0, 0.222, 0.088);
    for (const s of [-1, 1]) { put(rbox(0.022, 0.3, 0.012, 0.005), cloth2, this.bag, s * 0.088, 0.22, 0.076); put(rbox(0.05, 0.16, 0.09, 0.02), cloth2, this.bag, s * 0.15, 0.13, 0); }
    put(new THREE.TorusGeometry(0.035, 0.007, 8, 20, Math.PI), cloth2, this.bag, 0, 0.395, -0.045);
    this.lid.position.set(0, 0.395, -0.062); put(rbox(0.285, 0.045, 0.16, 0.02), cloth2, this.lid, 0, 0.005, 0.072); put(rbox(0.05, 0.07, 0.012, 0.005), hot, this.lid, 0, -0.025, 0.155); this.bag.add(this.lid);
    put(rbox(0.24, 0.01, 0.1, 0.004), black, this.bag, 0, 0.392, 0);
    // shoulder straps stay on the body only while you wear the bag
    this.straps = new THREE.Group(); this.chest.add(this.straps);
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([[s * 0.075, 0.39, 0.1], [s * 0.095, 0.437, 0.02], [s * 0.1, 0.385, -0.095], [s * 0.1, 0.25, -0.137], [s * 0.115, 0.1, -0.112], [s * 0.128, 0.03, 0.0], [s * 0.1, 0.05, 0.1]].map(p => new THREE.Vector3(...p as V)));
      const g = new THREE.TubeGeometry(c, 28, 0.02, 6); put(g, cloth2, this.straps); put(rbox(0.045, 0.02, 0.012, 0.004), hot, this.straps, s * 0.1, 0.25, -0.158);
    }
    // goggles: origin at the eyes
    this.screen = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
    put(rbox(0.17, 0.088, 0.075, 0.02), black, this.goggles, 0, 0, -0.05); put(rbox(0.15, 0.066, 0.012, 0.012), gloss, this.goggles, 0, 0, -0.087); put(new THREE.PlaneGeometry(0.104, 0.0585), this.screen, this.goggles, 0, 0, -0.0935, 0, Math.PI, 0);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 4, 28, Math.PI * 1.1), cloth2); strap.scale.set(0.086, 0.118, 0.16); strap.rotation.set(Math.PI / 2, 0, -Math.PI * 0.05); strap.position.set(0, 0.002, -0.004); this.goggles.add(strap);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.0035, 0.0035, 0.05, 8), black, this.goggles, s * 0.066, 0.064, -0.06, 0, 0, -s * 0.3); put(new THREE.CylinderGeometry(0.0075, 0.0075, 0.02, 10), black, this.goggles, s * 0.0755, 0.095, -0.06, 0, 0, -s * 0.3); }
    this.head.add(this.goggles);
    // radio: held in both hands, sticks up
    put(rbox(0.17, 0.034, 0.1, 0.015), black, this.radio); put(rbox(0.065, 0.004, 0.034, 0.002), gloss, this.radio, 0, 0.018, 0.022); put(new THREE.CylinderGeometry(0.006, 0.007, 0.075, 10), black, this.radio, 0, 0.02, -0.075, -0.9);
    for (const s of [-1, 1]) { put(new THREE.CylinderGeometry(0.02, 0.022, 0.008, 18), metal, this.radio, s * 0.046, 0.018, -0.012); const st = new THREE.Group(); st.position.set(s * 0.046, 0.02, -0.012); put(new THREE.CylinderGeometry(0.0028, 0.0028, 0.024, 8), metal, st, 0, 0.012, 0); put(new THREE.CylinderGeometry(0.006, 0.005, 0.007, 10), hot, st, 0, 0.026, 0); this.radio.add(st); this.sticks.push(st); }
    this.root.add(this.bag, this.radio);
    // soft shadows on the floor (the school's own light is baked, so nothing else grounds the figure)
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d')!, rg = sg.createRadialGradient(64, 64, 4, 64, 64, 64); rg.addColorStop(0, 'rgba(10,12,18,.62)'); rg.addColorStop(0.45, 'rgba(10,12,18,.28)'); rg.addColorStop(1, 'rgba(10,12,18,0)'); sg.fillStyle = rg; sg.fillRect(0, 0, 128, 128);
    const sm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, toneMapped: false });
    for (const [w, d] of [[1, 0.9], [0.62, 0.5]]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d), sm); q.rotation.x = -Math.PI / 2; q.position.y = 0.006; q.renderOrder = 1; this.root.add(q); this.shade.push(q); }
    // the figure goes dark with the room, the little screen does not
    this.root.traverse(q => { const mat = (q as THREE.Mesh).material as THREE.Material | undefined; if (mat && mat !== this.screen) dark.patch(mat); });
    this.wear(1); this.setGoggles(0); this.setLid(0); this.radio.visible = false; this.apply(STAND);
  }

  private worn = 1; private bagAt = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  /** 1 = the bag is on your back, 0 = it stands at `at` (figure space), in between it swings there. */
  wear(k: number, at?: V, turn = 0) { this.worn = k; this.straps.visible = k > 0.92; if (at) { this.bagAt.p.set(...at); this.bagAt.q.setFromEuler(new THREE.Euler(0, turn, 0)); } }
  setLid(k: number) { this.lid.rotation.x = -k * 1.9; }
  /** 0 = pushed up on the forehead, 1 = over the eyes. */
  setGoggles(k: number) { this.goggles.position.set(0, mix(0.212, 0.142, k), mix(-0.048, -0.076, k) + Math.sin(k * Math.PI) * -0.05); this.goggles.rotation.x = mix(0.62, 0, k); }
  /** Light of the video picture inside the goggles, 0..1. */
  setScreen(k: number) { const f = this.screen.map; this.screen.color.setRGB((f ? 1 : 0.55) * k, (f ? 1 : 0.8) * k, (f ? 1 : 1.1) * k); }
  setFeed(t: THREE.Texture | null) { this.screen.map = t; this.screen.needsUpdate = true; }
  /** The thumbs follow your real sticks. */
  setSticks(s: { throttle: number; yaw: number; pitch: number; roll: number }) { const a = 0.42; this.sticks[0]?.rotation.set(-s.throttle * a, 0, -s.yaw * a); this.sticks[1]?.rotation.set(-s.pitch * a, 0, -s.roll * a); }
  setFade(k: number) { this.skin.transparent = k < 1; this.skin.opacity = k; }

  private a = new THREE.Vector3(); private e = new THREE.Euler(); private q = new THREE.Quaternion(); private rig: Rig;
  apply(p: Pose) {
    const { a, e, q } = this; this.rig.apply(p); q.setFromEuler(e.set(...p.chest));
    // the bag: on the back, on the floor, or between the two
    a.set(0, -0.035, 0.185).applyQuaternion(q).add(this.chest.position);
    const k = this.worn, swing = Math.sin(Math.PI * k) * 0.22;
    this.bag.position.lerpVectors(this.bagAt.p, a, k); this.bag.position.x += swing; this.bag.quaternion.slerpQuaternions(this.bagAt.q, q, k);
    this.shade[0].position.set(p.hip[0], 0.006, (p.footR[2] + p.footL[2]) / 2); this.shade[0].visible = this.body.visible; this.shade[1].position.set(this.bagAt.p.x, 0.007, this.bagAt.p.z); this.shade[1].visible = this.bag.visible && k < 0.5;
  }
  /** World position of the goggles' lens and the direction it looks. */
  lens(out: THREE.Vector3) { return this.goggles.localToWorld(out.set(0, 0, -0.09)); }
  eye(out: THREE.Vector3) { return this.head.localToWorld(out.set(0, 0.14, -0.07)); }
  dispose() { this.root.removeFromParent(); this.root.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}
