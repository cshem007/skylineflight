import * as THREE from 'three';
import { decal, eyes, hull, Kit, lathe, lens, mats, mesh, motor, plastic, prop, rbox, screw, strut, vents, wire, type DroneModel, type V3 } from './models';

// The Skyline fleet, our own designs. Real-world metres, nose towards -Z. Every fixed part is merged per material.
type Sec = [number, number, number, number, number];
const QUAD: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]], UP: V3 = [-Math.PI / 2, 0, 0], TAU = Math.PI * 2;

/** What every builder works with. */
class Bench {
  g = new THREE.Group() as DroneModel; k = new Kit(); gk = new Kit(); gimbal = new THREE.Group(); props: THREE.Group[] = []; strobes: THREE.Mesh[] = []; M = mats();
  prop(x: number, y: number, z: number, r: number, blades: number, dir: number, color = 0x15181b, tip = 0, fold = false) { const p = prop(r, blades, dir, color, tip, fold); p.position.set(x, y, z); this.g.add(p); this.props.push(p); }
  strobe(x: number, y: number, z: number, r = 0.0025) { const o = mesh(new THREE.SphereGeometry(r, 12, 8), this.M.red, x, y, z); o.castShadow = false; this.g.add(o); this.strobes.push(o); }
  /** Flat carbon plate. */
  plate(w: number, d: number, y: number, z = 0, th = 0.002) { this.k.add(rbox(w, th, d, 0.0008, 1), this.M.carbon, [0, y, z]); }
  /** A flat carbon arm with a round motor pad. */
  arm(a: V3, b: V3, w: number, th: number) { this.k.along(rbox(w, th, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 0.0008, 1), this.M.carbon, a, b); this.k.add(new THREE.CylinderGeometry(w * 0.72, w * 0.72, th * 1.02, 28), this.M.carbon, b); }
  /** Aluminium standoffs between two plates. */
  posts(xs: number, zs: number[], y0: number, y1: number, color: THREE.Material) { for (const z of zs) for (const s of [-1, 1]) { this.k.add(new THREE.CylinderGeometry(0.0021, 0.0021, y1 - y0, 12), color, [s * xs, (y0 + y1) / 2, z]); screw(this.k, [s * xs, y1 + 0.0014, z], 0.0021); } }
  /** Flight controller and speed controller boards, with chips, plugs and a capacitor. */
  stack(y: number, z: number, s = 0.03, tall = 0.007) {
    const board = plastic(0x10261c, 0.5, 0.3); for (let i = 0; i < 2; i++) { const h = y + i * tall; this.k.add(rbox(s, 0.0014, s, 0.0005, 1), board, [0, h, z]); this.k.add(rbox(s * 0.3, 0.0014, s * 0.3, 0.0003, 1), this.M.black, [-s * 0.12, h + 0.0013, z]); this.k.add(rbox(s * 0.16, 0.002, s * 0.3, 0.0003, 1), this.M.metal, [s * 0.4, h + 0.0014, z]); for (const [a, b] of QUAD) this.k.add(new THREE.CylinderGeometry(s * 0.05, s * 0.05, 0.003, 10), this.M.rubber, [a * s * 0.42, h, z + b * s * 0.42]); }
    this.k.add(new THREE.CylinderGeometry(s * 0.13, s * 0.13, s * 0.5, 16), this.M.dark, [0, y + tall * 0.5, z + s * 0.68], [0, 0, Math.PI / 2]);
  }
  /** Shrink-wrapped LiPo with strap, label, plug and leads. */
  lipo(w: number, h: number, l: number, p: V3, color: number, cells: string) {
    const [x, y, z] = p, wrap = plastic(color, 0.35, 0.8); this.k.add(rbox(w, h, l, h * 0.16, 3), wrap, p); this.k.add(rbox(w * 0.9, h * 0.86, l * 1.03, h * 0.16, 2), this.M.dark, p);
    for (const s of [-0.24, 0.24]) this.k.add(rbox(w * 1.05, h * 1.05, l * 0.13, h * 0.12, 2), this.M.rubber, [x, y, z + s * l]); this.k.add(rbox(w * 0.3, 0.002, l * 0.13, 0.0006, 1), this.M.gun, [x, y + h * 0.53, z + 0.24 * l]);
    decal(this.g, cells, w * 0.95, [x, y + h * 0.505 + 0.0004, z], UP, '#ffffff', 'SKYLINE POWER');
    wire(this.k, this.M.amber, [[x + w * 0.18, y, z + l * 0.5], [x + w * 0.2, y - h * 0.2, z + l * 0.62], [x + w * 0.1, y - h * 0.7, z + l * 0.6]], h * 0.05 + 0.0004); wire(this.k, this.M.black, [[x - w * 0.02, y, z + l * 0.5], [x, y - h * 0.2, z + l * 0.64], [x - w * 0.05, y - h * 0.7, z + l * 0.6]], h * 0.05 + 0.0004);
  }
  /** Small FPV camera that tilts between two side plates. */
  fpv(y: number, z: number, s = 1, color = 0x14171a, cage = true) {
    const c = plastic(color, 0.5); this.gimbal.position.set(0, y, z); this.gk.add(rbox(0.019 * s, 0.019 * s, 0.014 * s, 0.002 * s), c); lens(this.gk, 0.0055 * s, [0, 0, -0.0115 * s]); this.gk.add(rbox(0.021 * s, 0.004 * s, 0.008 * s, 0.001 * s, 1), this.M.gun);
    if (cage) for (const q of [-1, 1]) { this.k.add(rbox(0.0022, 0.03 * s, 0.024 * s, 0.001, 1), this.M.carbon, [q * 0.0125 * s, y, z + 0.004 * s]); screw(this.k, [q * 0.0125 * s + q * 0.0014, y, z], 0.0018 * s, [0, 0, Math.PI / 2]); }
  }
  /** Mushroom video antenna on a bent stalk. */
  antenna(a: V3, b: V3, r = 0.0065, color: THREE.Material = this.M.dark) { const m: V3 = [(a[0] + b[0]) / 2, a[1] * 0.4 + b[1] * 0.6, a[2] * 0.4 + b[2] * 0.6]; wire(this.k, this.M.black, [a, m, b], r * 0.22); this.k.add(lathe([[0, -r * 0.5], [r * 0.9, -r * 0.45], [r, 0], [r * 0.8, r * 0.55], [0, r * 0.75]], 24), color, b); }
  /** Whip antennas for the control link. */
  whip(a: V3, b: V3) { this.k.along(new THREE.CylinderGeometry(0.0009, 0.0009, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 6).rotateX(Math.PI / 2), this.M.rubber, a, b); }
  lamp(x: number, y: number, z: number, front: boolean, w = 0.006) { this.k.add(rbox(w, w * 0.28, w * 0.6, w * 0.12), front ? this.M.green : this.M.red, [x, y, z]); }
  ring(r: number, tube: number, p: V3, m: THREE.Material) { this.k.add(new THREE.TorusGeometry(r, tube, 10, 60), m, p, UP); }
}

const BUILD: Record<string, (b: Bench) => void> = {
  /* Cinewhoop: carbon sandwich between four ducts, battery on top, HD camera in a cage */
  drift(b) {
    const { k, M } = b, shell = plastic(0x23282e, 0.5), teal = plastic(0x1fb5a8, 0.35), sand = plastic(0xd9d3c4, 0.4);
    const duct = lathe([[0.0435, -0.013], [0.0462, -0.016], [0.0508, -0.015], [0.0535, -0.006], [0.054, 0.008], [0.052, 0.0165], [0.0486, 0.0205], [0.0455, 0.0185], [0.0437, 0.011], [0.0432, 0], [0.0435, -0.013]], 60);
    b.plate(0.036, 0.15, 0.006, 0, 0.0022); b.plate(0.032, 0.135, 0.032, 0.002, 0.0018); b.posts(0.0135, [-0.05, -0.018, 0.018, 0.055], 0.007, 0.031, M.metal); b.stack(0.012, 0.0, 0.026);
    k.add(hull([[-0.062, 0.012, 0.007, 0.02, 3], [-0.05, 0.0165, 0.011, 0.0195, 3.4], [-0.022, 0.0165, 0.0115, 0.0195, 3.6]]), teal); k.add(hull([[0.02, 0.0165, 0.0115, 0.0195, 3.6], [0.052, 0.0165, 0.011, 0.0195, 3.4], [0.068, 0.011, 0.007, 0.02, 3]]), shell);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.067, z = sz * 0.062, dir = sx * sz > 0 ? 1 : -1; k.add(duct, shell, [x, 0.012, z]); b.ring(0.0538, 0.0022, [x, 0.013, z], M.rubber); b.ring(0.0486, 0.0011, [x, 0.0325, z], sz < 0 ? teal : sand);
      b.arm([sx * 0.012, 0.004, sz * 0.026], [x, 0.004, z], 0.011, 0.003); for (const a of [0.5, 2.6, 4.7]) k.along(strut(0.036, 0.004, 0.003, 0.8), shell, [x + Math.cos(a) * 0.009, 0.001, z + Math.sin(a) * 0.009], [x + Math.cos(a) * 0.045, 0.002, z + Math.sin(a) * 0.045]);
      motor(k, 0.0092, 0.0125, [x, 0.0055, z]); b.prop(x, 0.0205, z, 0.0408, 5, dir, 0x2a3036, sz < 0 ? 1 : 0); k.add(new THREE.CylinderGeometry(0.004, 0.0032, 0.008, 14), M.rubber, [x, -0.007, z]); b.lamp(x + sx * 0.026, -0.0045, z + sz * 0.038, sz < 0, 0.008);
    }
    for (const s of [-1, 1]) k.add(rbox(0.014, 0.022, 0.02, 0.003), shell, [s * 0.067, 0.014, 0]);
    b.lipo(0.034, 0.026, 0.074, [0, 0.0475, 0.024], 0x1fb5a8, '4S 850');
    b.gimbal.position.set(0, 0.03, -0.076); b.gk.add(rbox(0.03, 0.026, 0.022, 0.004), M.dark); lens(b.gk, 0.0078, [0.003, 0.002, -0.0135]); b.gk.add(rbox(0.006, 0.005, 0.001, 0.0004, 1), M.red, [-0.0105, 0.008, -0.0112]);
    for (const s of [-1, 1]) { k.add(rbox(0.0024, 0.036, 0.036, 0.001, 1), M.carbon, [s * 0.0175, 0.028, -0.07]); screw(k, [s * 0.0192, 0.03, -0.076], 0.0022, [0, 0, Math.PI / 2]); b.antenna([s * 0.01, 0.034, 0.068], [s * 0.022, 0.068, 0.084], 0.0055, teal); } k.add(rbox(0.037, 0.0022, 0.034, 0.0008, 1), M.carbon, [0, 0.0465, -0.066]);
    decal(b.g, 'DRIFT', 0.03, [0, 0.0479, -0.066], UP); b.strobe(0, 0.02, 0.0715);
  },
  /* Folding camera drone under 250 g: a slim bird body with a scoop, arms that fold along it */
  wren(b) { folder(b, { K: 1, shell: 0xe9e4d8, top: 0xb5553a, dark: 0x2a2623, tail: 0.074, blades: 2, name: 'WREN', ink: '#4a3a30', eye: 1 }); },
  /* The big one: black and white, two cameras in a ball, three-blade props */
  magpie(b) { folder(b, { K: 1.62, shell: 0x1b1f24, top: 0xe8ecef, dark: 0x0e1113, tail: 0.088, blades: 3, name: 'MAGPIE PRO', ink: '#1a1f24', eye: 2 }); },
  /* Palm drone: a round pebble with four caged rotors */
  pebble(b) {
    const { k, M } = b, shell = plastic(0xa9d8c4, 0.34), cage = plastic(0xf3f1ea, 0.4), dk = plastic(0x2d3b38, 0.45);
    k.add(lathe([[0, -0.002], [0.02, -0.001], [0.033, 0.005], [0.0375, 0.0135], [0.034, 0.0225], [0.02, 0.029], [0, 0.0305]], 56), shell); b.ring(0.0374, 0.0011, [0, 0.0135, 0], dk); k.add(new THREE.CylinderGeometry(0.012, 0.013, 0.0016, 40), dk, [0, 0.0305, 0.004]); b.ring(0.0098, 0.0006, [0, 0.0315, 0.004], M.green); k.add(new THREE.CylinderGeometry(0.0042, 0.0042, 0.001, 24), M.metal, [0, 0.0315, 0.004]);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.0575, z = sz * 0.0555, dir = sx * sz > 0 ? 1 : -1; for (const y of [0.007, 0.0235]) b.ring(0.0368, y > 0.01 ? 0.0016 : 0.0022, [x, y, z], cage); b.ring(0.018, 0.001, [x, 0.0252, z], cage);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2; k.along(strut(0.017, 0.003, 0.002, 1, 2), cage, [x + Math.cos(a) * 0.0368, 0.007, z + Math.sin(a) * 0.0368], [x + Math.cos(a) * 0.0368, 0.0235, z + Math.sin(a) * 0.0368]); k.along(strut(0.034, 0.0015, 0.0013, 0.8, 2), cage, [x + Math.cos(a) * 0.004, 0.0262, z + Math.sin(a) * 0.004], [x + Math.cos(a + 0.5) * 0.0365, 0.0236, z + Math.sin(a + 0.5) * 0.0365]); }
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; k.along(strut(0.034, 0.0036, 0.0024, 0.7), cage, [x + Math.cos(a) * 0.004, 0.005, z + Math.sin(a) * 0.004], [x + Math.cos(a) * 0.0365, 0.007, z + Math.sin(a) * 0.0365]); }
      k.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0018, 20), dk, [x, 0.0264, z]); k.add(new THREE.CylinderGeometry(0.0082, 0.0074, 0.004, 24), dk, [x, 0.004, z]); motor(k, 0.006, 0.0085, [x, 0.0055, z]); b.prop(x, 0.0168, z, 0.0328, 3, dir, 0x5d736c); b.lamp(x, 0.0014, z, sz < 0, 0.005);
    }
    k.add(rbox(0.026, 0.018, 0.012, 0.004), dk, [0, 0.0145, -0.036]); b.gimbal.position.set(0, 0.0145, -0.0425); b.gk.add(new THREE.SphereGeometry(0.0095, 28, 18), M.dark); lens(b.gk, 0.0046, [0, 0, -0.0088]); eyes(k, [0, -0.0022, 0.004], 0.006, 0.002, [Math.PI / 2, 0, 0]); decal(b.g, 'PEBBLE', 0.026, [0, 0.0303, -0.0145], [-Math.PI / 2 - 0.2, 0, 0], '#23403a'); b.strobe(0, 0.0135, 0.0385, 0.0018);
  },
  /* Five-inch freestyle: X frame, open stack, battery and action camera on top */
  razor(b) {
    const { k, M } = b, red = plastic(0xd4303a, 0.35), red2 = new THREE.MeshStandardMaterial({ color: 0xe23b45, metalness: 0.8, roughness: 0.3 });
    b.plate(0.042, 0.15, 0.0055, 0, 0.003); b.plate(0.034, 0.145, 0.031, 0, 0.0024); b.posts(0.0145, [-0.062, -0.027, 0.027, 0.064], 0.007, 0.03, red2); b.stack(0.012, 0, 0.032, 0.008); b.stack(0.012, 0.043, 0.02, 0.006); b.fpv(0.0185, -0.063);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.082, z = sz * 0.078, dir = sx * sz > 0 ? 1 : -1; b.arm([sx * 0.008, 0.002, sz * 0.012], [x, 0.002, z], 0.0125, 0.005); motor(k, 0.0142, 0.0165, [x, 0.0048, z]); b.prop(x, 0.0245, z, 0.0645, 3, dir, 0xe05058);
      wire(k, M.black, [[sx * 0.014, 0.011, sz * 0.012], [sx * 0.035, 0.0062, sz * 0.036], [sx * 0.07, 0.0058, sz * 0.067]], 0.0014); k.along(rbox(0.009, 0.002, 0.03, 0.0006, 1), red, [x * 0.6, 0.0058, z * 0.6], [x * 0.85, 0.0058, z * 0.85]); k.add(rbox(0.012, 0.007, 0.012, 0.003), M.rubber, [x, -0.0035, z]); b.lamp(x * 0.42, -0.0014, z * 0.42, sz < 0, 0.007);
    }
    b.lipo(0.037, 0.034, 0.078, [0, 0.052, 0.02], 0x20242a, '6S 1300'); k.add(rbox(0.03, 0.008, 0.026, 0.002), red, [0, 0.0365, -0.052], [0.35, 0, 0]);
    k.add(rbox(0.044, 0.032, 0.022, 0.004), M.dark, [0, 0.057, -0.058], [0.35, 0, 0]); const cam = new Kit(); lens(cam, 0.0078, [0.0105, 0.0045, -0.0145]); const cg = new THREE.Group(); cam.build(cg); cg.position.set(0, 0.057, -0.058); cg.rotation.x = 0.35; b.g.add(cg);
    b.antenna([0, 0.03, 0.072], [0, 0.066, 0.1], 0.0072, red); for (const s of [-1, 1]) b.whip([s * 0.01, 0.022, 0.072], [s * 0.042, 0.03, 0.092]); decal(b.g, 'RAZOR 5', 0.03, [0, 0.0325, 0.071], UP); b.strobe(0, 0.018, 0.076);
  },
  /* Five-inch racer: stretched X, everything under one slim canopy */
  comet(b) {
    const { k, M } = b, body = plastic(0xf5f2ea, 0.25, 0.9), hot = plastic(0xff5a1f, 0.3, 0.9);
    b.plate(0.03, 0.12, 0.004, 0, 0.004);
    k.add(hull([[-0.082, 0.004, 0.003, 0.012, 2.2], [-0.066, 0.0135, 0.011, 0.016, 2.4], [-0.04, 0.0185, 0.018, 0.022, 2.5], [-0.01, 0.0195, 0.0225, 0.0265, 2.5], [0.03, 0.017, 0.018, 0.0225, 2.5], [0.066, 0.011, 0.01, 0.0155, 2.4], [0.086, 0.004, 0.004, 0.012, 2.2]]), body);
    k.add(hull([[-0.03, 0.0204, 0.0222, 0.0258, 2.5], [-0.012, 0.0205, 0.0231, 0.0265, 2.5], [0.002, 0.0202, 0.0222, 0.026, 2.5]]), hot); k.add(hull([[0.036, 0.0176, 0.0172, 0.0212, 2.5], [0.043, 0.0168, 0.0162, 0.0206, 2.5]]), hot); k.add(hull([[0.02, 0.0012, 0.004, 0.045, 2], [0.05, 0.0016, 0.013, 0.043, 2], [0.078, 0.0014, 0.012, 0.036, 2], [0.092, 0.0008, 0.004, 0.036, 2]]), hot);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.066, z = sz * 0.092, dir = sx * sz > 0 ? 1 : -1; b.arm([sx * 0.006, 0.002, sz * 0.02], [x, 0.002, z], 0.0098, 0.006); motor(k, 0.0138, 0.0155, [x, 0.0052, z]); b.prop(x, 0.0238, z, 0.0645, 3, dir, sz < 0 ? 0xff7a45 : 0xf1efe8); k.along(strut(0.045, 0.0066, 0.0026, 0.8), M.black, [x * 0.35, 0.0062, z * 0.45], [x * 0.85, 0.0062, z * 0.88]); b.lamp(x, -0.0018, z, sz < 0, 0.009);
    }
    b.fpv(0.022, -0.068, 0.9, 0xff5a1f, false); for (const s of [-1, 1]) { k.add(rbox(0.0024, 0.024, 0.03, 0.001, 1), M.carbon, [s * 0.0125, 0.017, -0.06]); vents(k, [s * 0.0186, 0.022, 0.018], 5, 0.0014, [0, 0, 0.0045], [0, 0, 0], 0.008); decal(b.g, 'COMET', 0.036, [s * 0.0198, 0.027, 0.016], [0, s * Math.PI / 2, 0], '#ff5a1f'); }
    b.lipo(0.03, 0.024, 0.066, [0, -0.0135, 0.004], 0xff5a1f, '6S 1050'); b.antenna([0, 0.034, 0.06], [0, 0.062, 0.088], 0.006, hot); b.strobe(0, 0.014, 0.087);
  },
  /* Three-inch ultralight: bare carbon, a scrap of canopy, two-blade props */
  gnat(b) {
    const { k, M } = b, lilac = plastic(0x8d6bff, 0.32, 0.8); b.plate(0.024, 0.034, 0.003, 0, 0.0016); b.stack(0.007, 0, 0.02, 0.005);
    k.add(hull([[-0.028, 0.0095, 0.009, 0.0155, 2.6], [-0.018, 0.0105, 0.012, 0.0165, 2.6], [0.002, 0.0085, 0.0085, 0.0165, 2.4], [0.016, 0.004, 0.003, 0.0135, 2.2]]), lilac);
    for (const [sx, sz] of QUAD) { const x = sx * 0.0475, z = sz * 0.0475, dir = sx * sz > 0 ? 1 : -1; b.arm([sx * 0.004, 0.0015, sz * 0.004], [x, 0.0015, z], 0.0058, 0.0025); motor(k, 0.0068, 0.0095, [x, 0.0028, z]); b.prop(x, 0.0144, z, 0.0382, 2, dir, 0xb39cff); wire(k, M.black, [[sx * 0.008, 0.007, sz * 0.008], [sx * 0.02, 0.0036, sz * 0.021], [sx * 0.041, 0.0034, sz * 0.041]], 0.0008); }
    b.fpv(0.0175, -0.0285, 0.62, 0x14171a, false); b.lipo(0.017, 0.015, 0.05, [0, -0.0085, 0.002], 0x8d6bff, '4S 300'); b.antenna([0, 0.014, 0.014], [0, 0.031, 0.034], 0.0036, lilac); b.whip([0.004, 0.009, 0.014], [0.026, 0.012, 0.024]); b.whip([-0.004, 0.009, 0.014], [-0.026, 0.012, 0.024]); for (const s of [-1, 1]) decal(b.g, 'GNAT', 0.014, [s * 0.0104, 0.0165, -0.011], [0, s * Math.PI / 2, 0]); b.strobe(0, 0.006, 0.019, 0.0014);
  },
  /* 65 mm whoop: four little rings around a dome */
  pip(b) {
    const { k, M } = b, sun = plastic(0xffc928, 0.35, 0.7), frame = plastic(0x2b2f36, 0.5); const duct = lathe([[0.0163, -0.0045], [0.0172, -0.0055], [0.0184, -0.004], [0.0187, 0.0035], [0.0178, 0.0058], [0.0166, 0.0048], [0.0162, 0], [0.0163, -0.0045]], 48);
    k.add(rbox(0.017, 0.0012, 0.017, 0.0004, 1), plastic(0x10261c, 0.5), [0, 0.0045, 0], [0, Math.PI / 4, 0]); k.add(rbox(0.017, 0.002, 0.017, 0.001), frame, [0, 0.002, 0], [0, Math.PI / 4, 0]);
    k.add(hull([[-0.0165, 0.006, 0.0055, 0.0125, 2.6], [-0.012, 0.0095, 0.0085, 0.0125, 2.6], [0, 0.0115, 0.0105, 0.0125, 2.4], [0.0095, 0.0085, 0.0075, 0.0115, 2.3], [0.016, 0.003, 0.0025, 0.0085, 2.2]]), sun);
    for (const [sx, sz] of QUAD) { const x = sx * 0.023, z = sz * 0.023, dir = sx * sz > 0 ? 1 : -1; k.add(duct, frame, [x, 0.004, z]); b.ring(0.0186, 0.0007, [x, 0.0062, z], sun); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.4; k.along(strut(0.014, 0.0018, 0.0014, 0.8), frame, [x + Math.cos(a) * 0.003, -0.0005, z + Math.sin(a) * 0.003], [x + Math.cos(a) * 0.0168, 0, z + Math.sin(a) * 0.0168]); } motor(k, 0.0042, 0.006, [x, -0.0002, z]); b.prop(x, 0.0072, z, 0.0156, 4, dir, sz < 0 ? 0x3fd0ff : 0xffffff); b.lamp(x, -0.0016, z, sz < 0, 0.0036); }
    b.fpv(0.0135, -0.017, 0.42, 0x14171a, false); k.add(rbox(0.0115, 0.0068, 0.034, 0.0015), plastic(0x3a72ff, 0.35, 0.8), [0, -0.0032, 0.002]); wire(k, M.black, [[0, 0.02, 0.006], [0, 0.026, 0.012], [0, 0.032, 0.013]], 0.0004); for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.0016, 12, 8), M.black, [s * 0.0064, 0.0185, -0.0105]); decal(b.g, 'PIP', 0.013, [0, 0.0234, 0.0015], UP, '#2b2f36'); b.strobe(0, 0.008, 0.0165, 0.001);
  },
  /* Cinema lifter: eight motors in four pairs, tube arms, a real cinema camera on dampers */
  goliath(b) {
    const { k, M } = b, orange = plastic(0xff8a1e, 0.35, 0.8), grey = plastic(0x5b636b, 0.42);
    b.plate(0.09, 0.27, 0.002, 0, 0.004); b.plate(0.082, 0.25, 0.046, 0, 0.003); b.posts(0.034, [-0.11, -0.05, 0.05, 0.11], 0.004, 0.045, M.metal); b.stack(0.012, 0, 0.05, 0.013); b.stack(0.012, 0.075, 0.04, 0.01);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.185, z = sz * 0.175, dir = sx * sz > 0 ? 1 : -1, d = Math.hypot(x, z), a: V3 = [x * 0.16, 0.024, z * 0.16]; k.along(new THREE.CylinderGeometry(0.011, 0.011, d * 0.84, 28).rotateX(Math.PI / 2), M.carbon, a, [x, 0.024, z]); k.along(rbox(0.03, 0.03, 0.04, 0.005), orange, [x * 0.2, 0.024, z * 0.2], [x * 0.36, 0.024, z * 0.36]); k.along(rbox(0.036, 0.032, 0.036, 0.007), grey, [x * 0.93, 0.024, z * 0.93], [x * 1.06, 0.024, z * 1.06]);
      motor(k, 0.021, 0.024, [x, 0.041, z]); b.prop(x, 0.069, z, 0.115, 3, dir, 0x1c1f23, 1); const low = new Kit(); motor(low, 0.021, 0.024, [0, 0, 0]); const lg = new THREE.Group(); low.build(lg); lg.position.set(x, 0.007, z); lg.rotation.x = Math.PI; b.g.add(lg); b.prop(x, -0.021, z, 0.115, 3, -dir, 0x1c1f23, 1);
      wire(k, M.black, [[a[0], 0.04, a[2]], [x * 0.5, 0.0375, z * 0.5], [x * 0.9, 0.037, z * 0.9]], 0.0026); b.lamp(x * 1.09, 0.024, z * 1.09, sz < 0, 0.012);
      k.along(strut(0.09, 0.012, 0.01, 0.8), grey, [sx * 0.04, 0, sz * 0.09], [sx * 0.075, -0.082, sz * 0.105]);
    }
    for (const s of [-1, 1]) { k.add(new THREE.CapsuleGeometry(0.0065, 0.23, 6, 16), M.rubber, [s * 0.075, -0.084, 0], [Math.PI / 2, 0, 0]); b.lipo(0.042, 0.05, 0.14, [s * 0.0235, 0.076, 0.035], 0x2a2f35, '8S 5000'); b.antenna([s * 0.03, 0.046, 0.12], [s * 0.05, 0.105, 0.155], 0.009, orange); }
    b.gimbal.position.set(0, -0.034, -0.11); b.gk.add(rbox(0.07, 0.066, 0.085, 0.006), M.dark, [0, 0, 0.012]); b.gk.add(rbox(0.05, 0.004, 0.05, 0.001, 1), M.red, [0, 0.034, 0.012]); b.gk.add(new THREE.CylinderGeometry(0.029, 0.031, 0.05, 40), M.gun, [0, 0, -0.052], [Math.PI / 2, 0, 0]); for (const z of [-0.038, -0.052, -0.064]) b.gk.add(new THREE.TorusGeometry(0.0305, 0.0016, 8, 48), z === -0.052 ? orange : M.rubber, [0, 0, z]); lens(b.gk, 0.0205, [0, 0, -0.078]); vents(b.gk, [0.0355, 0, 0.02], 7, 0.001, [0, 0, 0.006], [0, 0, 0], 0.03);
    for (const [sx, sz] of QUAD) k.add(new THREE.SphereGeometry(0.006, 14, 10), M.rubber, [sx * 0.028, -0.004, -0.1 + sz * 0.024]); k.add(rbox(0.074, 0.004, 0.07, 0.001, 1), M.carbon, [0, -0.0085, -0.1]);
    const f = new Kit(), fg = new THREE.Group(); f.add(rbox(0.022, 0.022, 0.016, 0.003), orange); lens(f, 0.0062, [0, 0, -0.0125]); f.build(fg); fg.position.set(0, 0.026, -0.132); b.g.add(fg); decal(b.g, 'GOLIATH X8', 0.08, [0, 0.0482, -0.08], UP, '#ff8a1e'); b.strobe(0, 0.054, 0.12, 0.005);
  },
  /* Survey hexacopter: dome body, six folding arms, skids, camera ball underneath, satellite puck */
  beetle(b) {
    const { k, M } = b, shell = plastic(0x1c6a52, 0.3, 0.9), pale = plastic(0xdfe5e2, 0.4), y0 = 0.03;
    k.add(lathe([[0, 0], [0.066, 0.002], [0.09, 0.014], [0.094, 0.028], [0.084, 0.05], [0.058, 0.068], [0.028, 0.077], [0, 0.079]], 64), shell); b.ring(0.0932, 0.0032, [0, 0.026, 0], pale); k.add(lathe([[0.0585, 0.0683], [0.0445, 0.0735], [0.044, 0.0728]], 64), M.dark); k.add(rbox(0.056, 0.03, 0.05, 0.006), pale, [0, 0.03, 0.082]); for (let i = 0; i < 4; i++) k.add(new THREE.SphereGeometry(0.0022, 10, 8), i < 3 ? M.green : M.black, [-0.012 + i * 0.008, 0.036, 0.1072]);
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) / 6 * TAU, c = Math.cos(a), s = Math.sin(a), R = 0.262, x = c * R, z = s * R, front = s < -0.1; k.along(new THREE.CylinderGeometry(0.0085, 0.0085, 0.17, 24).rotateX(Math.PI / 2), M.carbon, [c * 0.085, y0, s * 0.085], [x, y0, z]); k.along(rbox(0.028, 0.026, 0.04, 0.006), M.dark, [c * 0.085, y0, s * 0.085], [c * 0.125, y0, s * 0.125]); k.along(new THREE.CylinderGeometry(0.0115, 0.0115, 0.014, 24).rotateX(Math.PI / 2), pale, [c * 0.13, y0, s * 0.13], [c * 0.144, y0, s * 0.144]);
      k.add(lathe([[0, -0.016], [0.013, -0.015], [0.0185, -0.004], [0.0185, 0.008], [0, 0.008]], 32), shell, [x, y0, z]); motor(k, 0.0172, 0.019, [x, y0 + 0.008, z]); b.prop(x, y0 + 0.0315, z, 0.122, 2, i % 2 ? 1 : -1, 0x1a1d20, 2, true); b.lamp(x, y0 - 0.0175, z, front, 0.011);
    }
    for (const s of [-1, 1]) { for (const z of [-0.05, 0.05]) k.along(strut(0.12, 0.01, 0.008, 0.85), M.dark, [s * 0.045, 0.004, z * 0.8], [s * 0.105, -0.1, z]); k.add(new THREE.CapsuleGeometry(0.006, 0.19, 6, 16), M.rubber, [s * 0.106, -0.102, 0], [Math.PI / 2, 0, 0]); }
    k.add(new THREE.CylinderGeometry(0.0025, 0.0025, 0.04, 12), M.metal, [0, 0.096, 0.03]); k.add(lathe([[0, 0], [0.018, 0], [0.0205, 0.004], [0.017, 0.0095], [0, 0.011]], 36), pale, [0, 0.114, 0.03]); eyes(k, [0, 0.022, -0.0925], 0.02, 0.006); eyes(k, [0, -0.001, 0.05], 0.018, 0.005, [Math.PI / 2, 0, 0]);
    k.add(new THREE.CylinderGeometry(0.02, 0.026, 0.012, 32), M.dark, [0, -0.006, -0.04]); for (const s of [-1, 1]) k.along(strut(0.045, 0.008, 0.012, 1), M.dark, [s * 0.031, -0.01, -0.04], [s * 0.031, -0.05, -0.04]); k.add(rbox(0.07, 0.008, 0.016, 0.003), M.dark, [0, -0.0125, -0.04]);
    b.gimbal.position.set(0, -0.042, -0.04); b.gk.add(new THREE.SphereGeometry(0.0275, 40, 28), pale); lens(b.gk, 0.0105, [-0.007, 0.003, -0.0262]); lens(b.gk, 0.0052, [0.0135, 0.006, -0.0238]); lens(b.gk, 0.0046, [0.011, -0.0095, -0.0238]);
    decal(b.g, 'BEETLE 6', 0.062, [0, 0.0752, -0.034], [-Math.PI / 2 - 0.32, 0, 0]); b.strobe(0, 0.1275, 0.03, 0.0035);
  },
  /* Seven-inch long range: wide front arms out of the picture, huge battery, satellite mast */
  nomad(b) {
    const { k, M } = b, sand = plastic(0xc8a878, 0.5, 0.2), green = plastic(0x4b5a41, 0.55, 0.2);
    b.plate(0.044, 0.2, 0.0055, 0.004, 0.003); b.plate(0.038, 0.19, 0.034, 0.004, 0.0025); b.posts(0.0155, [-0.082, -0.036, 0.03, 0.09], 0.007, 0.033, M.gun); b.stack(0.012, 0, 0.032, 0.008); b.fpv(0.02, -0.082, 1.1); k.add(rbox(0.034, 0.02, 0.05, 0.003), green, [0, 0.0195, 0.058]);
    for (const [sx, sz] of QUAD) {
      const f = sz < 0, x = sx * (f ? 0.134 : 0.108), z = f ? -0.075 : 0.118, dir = sx * sz > 0 ? 1 : -1; b.arm([sx * 0.012, 0.002, f ? -0.012 : 0.03], [x, 0.002, z], 0.0135, 0.006); motor(k, 0.0158, 0.0185, [x, 0.0052, z]); b.prop(x, 0.0268, z, 0.0895, 2, dir, 0x3a4038, 1); wire(k, M.black, [[sx * 0.016, 0.012, f ? -0.008 : 0.034], [x * 0.5, 0.0068, z * 0.5 + (f ? 0 : 0.014)], [x * 0.88, 0.0066, z * 0.9]], 0.0016); k.along(strut(0.03, 0.007, 0.009, 0.7), sand, [x, 0, z], [x + sx * 0.003, -0.03, z]); b.lamp(x * 0.55, -0.0016, f ? z * 0.6 : z * 0.72, f, 0.008);
    }
    b.lipo(0.044, 0.038, 0.13, [0, 0.0565, 0.012], 0xc8a878, '6S 4000'); k.add(new THREE.CylinderGeometry(0.0022, 0.0022, 0.05, 12), M.carbon, [0, 0.06, 0.097]); k.add(lathe([[0, 0], [0.0125, 0], [0.014, 0.003], [0.0115, 0.0068], [0, 0.0078]], 32), sand, [0, 0.085, 0.097]);
    for (const s of [-1, 1]) { b.whip([s * 0.014, 0.03, 0.1], [s * 0.056, 0.062, 0.15]); k.along(new THREE.CapsuleGeometry(0.0022, 0.03, 4, 10).rotateX(Math.PI / 2), M.dark, [s * 0.05, 0.057, 0.143], [s * 0.066, 0.07, 0.162]); } b.antenna([0, 0.032, 0.102], [0, 0.05, 0.135], 0.0078, sand);
    decal(b.g, 'NOMAD 7', 0.036, [0, 0.0356, -0.068], UP, '#e6d3b0'); b.strobe(0, 0.02, 0.1, 0.0028);
  },
  /* Speed machine: an upright bullet with four finned arms. It lies down to fly. */
  bolt(b) {
    const { k, M } = b, skin = plastic(0xf2c400, 0.22, 1), black = plastic(0x15181c, 0.3, 0.9);
    k.add(lathe([[0, -0.127], [0.012, -0.124], [0.022, -0.108], [0.0315, -0.075], [0.037, -0.03], [0.039, 0.02], [0.0375, 0.066], [0.031, 0.106], [0.02, 0.134], [0.008, 0.149], [0, 0.152]], 64), skin); k.add(lathe([[0.0272, 0.1212], [0.0209, 0.1346], [0.0086, 0.1499], [0.0004, 0.153]], 56), black); k.add(lathe([[0.0395, 0.004], [0.0398, 0.02], [0.0395, 0.03]], 64), black); k.add(lathe([[0.0173, -0.118], [0.0229, -0.1082], [0.0325, -0.0745]], 56), black);
    for (const [sx, sz] of QUAD) {
      const x = sx * 0.076, z = sz * 0.076, dir = sx * sz > 0 ? 1 : -1, ang = Math.atan2(sx, sz); k.add(hull([[0.03, 0.0042, 0.02, -0.004, 2], [0.06, 0.0036, 0.015, -0.006, 2], [0.108, 0.003, 0.0105, -0.008, 2]], 24), black, [0, 0, 0], [0, ang, 0]); k.add(lathe([[0, -0.05], [0.004, -0.044], [0.0105, -0.022], [0.0135, 0], [0.0135, 0.006], [0, 0.006]], 32), skin, [x, 0, z]); motor(k, 0.0128, 0.017, [x, 0.006, z]); b.prop(x, 0.0268, z, 0.0635, 3, dir, 0x202429, 1);
      k.add(hull([[0.012, 0.002, 0.024, -0.098, 2], [0.032, 0.0016, 0.02, -0.114, 2], [0.05, 0.001, 0.011, -0.13, 2]], 20), skin, [0, 0, 0], [0, ang, 0]); k.add(new THREE.SphereGeometry(0.0028, 10, 8), sz < 0 ? M.green : M.red, [x, -0.05, z]);
    }
    k.add(rbox(0.026, 0.034, 0.012, 0.005), black, [0, 0.078, -0.0325], [-0.1, 0, 0]); b.gimbal.position.set(0, 0.078, -0.0385); b.gk.add(new THREE.SphereGeometry(0.0085, 24, 16), M.dark); lens(b.gk, 0.0052, [0, 0, -0.0082]); wire(k, M.black, [[0, 0.02, 0.0385], [0, 0.03, 0.045], [0, 0.056, 0.048]], 0.0009);
    for (const s of [-1, 1]) { decal(b.g, 'BOLT', 0.05, [s * 0.0386, 0.05, 0], [0, s * Math.PI / 2, 0], '#15181c'); vents(k, [s * 0.0372, -0.022, 0], 5, 0.0014, [0, 0.005, 0], [0, 0, 0], 0.0018); } b.strobe(0, -0.04, 0.0375, 0.0025);
  }
};

/** Folding camera drones: a bird-shaped body with a dorsal scoop, arms folding along the flanks, camera ball under the beak. */
function folder(b: Bench, o: { K: number; shell: number; top: number; dark: number; tail: number; blades: number; name: string; ink: string; eye: 1 | 2 }) {
  const { k, M, gk } = b, K = o.K, v = (x: number, y: number, z: number): V3 => [x * K, y * K, z * K], S = (a: Sec[]) => a.map(s => [s[0] * K, s[1] * K, s[2] * K, s[3] * K, s[4]] as Sec), shell = plastic(o.shell, 0.38), top = plastic(o.top, 0.34, 0.8), dk = plastic(o.dark, 0.5, 0.3), T = o.tail, big = o.eye === 2;
  k.add(hull(S([[-0.082, 0.0075, 0.005, 0.019, 2.1], [-0.072, 0.0175, 0.0125, 0.0185, 2.2], [-0.045, 0.027, 0.0205, 0.0185, 2.4], [-0.005, 0.0285, 0.0225, 0.019, 2.5], [0.035, 0.024, 0.0185, 0.0205, 2.4], [T - 0.008, 0.0165, 0.0115, 0.0235, 2.3], [T, 0.011, 0.007, 0.0245, 2.2]])), shell);
  k.add(hull(S([[-0.066, 0.0075, 0.002, 0.0325, 2.2], [-0.045, 0.017, 0.0055, 0.0375, 2.3], [-0.005, 0.0195, 0.0065, 0.0405, 2.4], [0.035, 0.0155, 0.0055, 0.0385, 2.4], [T - 0.004, 0.0085, 0.003, 0.0345, 2.2]])), top);
  k.add(hull(S([[-0.012, 0.0062, 0.0035, 0.047, 2.6], [0.0, 0.0078, 0.0052, 0.0475, 2.6], [0.03, 0.0052, 0.0042, 0.0455, 2.4], [0.052, 0.0015, 0.0012, 0.0425, 2]])), dk); k.add(rbox(0.0118 * K, 0.0062 * K, 0.0012 * K, 0.0005 * K, 1), M.black, v(0, 0.0474, -0.0126));       // air scoop
  for (const s of [-1, 1]) { k.add(rbox(0.0012 * K, 0.0026 * K, 0.05 * K, 0.0005 * K, 1), dk, v(s * 0.0283, 0.0215, -0.006), [0, 0, 0]); vents(k, v(s * 0.0262, 0.0125, 0.02), 6, 0.0014 * K, v(0, 0, 0.0042), [0, 0, 0], 0.007 * K); }
  k.add(new THREE.CylinderGeometry(0.0042 * K, 0.0042 * K, 0.0012 * K, 24), M.gun, v(0, 0.0452, 0.038)); for (let i = 0; i < 4; i++) k.add(new THREE.SphereGeometry(0.0009 * K, 8, 6), i < 3 ? M.green : M.black, v(-0.0066 + i * 0.0044, 0.0432, 0.048));
  eyes(k, v(0, 0.0245, -0.0785), 0.0085 * K, 0.0026 * K, [0.35, 0, 0]); eyes(k, v(0, 0.0245, T + 0.0005), 0.0045 * K, 0.002 * K, [0, Math.PI, 0]); k.add(rbox(0.022 * K, 0.0014 * K, 0.044 * K, 0.0006 * K), dk, v(0, -0.0035, 0.008)); eyes(k, v(0, -0.0042, 0.0), 0.007 * K, 0.0025 * K, [Math.PI / 2, 0, 0]); k.add(new THREE.CylinderGeometry(0.0035 * K, 0.0035 * K, 0.001 * K, 20), M.white, v(0, -0.0046, 0.022));
  // camera under the beak: the ball hangs in a fork
  k.add(new THREE.CylinderGeometry(0.0095 * K, 0.012 * K, 0.005 * K, 32), dk, v(0, 0.0035, -0.062)); for (const s of [-1, 1]) k.along(strut(0.017 * K, 0.0032 * K, 0.0065 * K, 0.9), dk, v(s * 0.0128, 0.0015, -0.063), v(s * 0.0128, -0.0125, -0.064)); k.add(rbox(0.029 * K, 0.0032 * K, 0.0075 * K, 0.0012 * K), dk, v(0, 0.0012, -0.0625));
  b.gimbal.position.set(0, -0.0115 * K, -0.064 * K); gk.add(new THREE.SphereGeometry(0.0108 * K, 32, 22), big ? top : dk); if (big) { lens(gk, 0.0046 * K, [-0.0034 * K, 0.0006 * K, -0.0098 * K]); lens(gk, 0.0023 * K, [0.0062 * K, 0.0014 * K, -0.0084 * K]); } else lens(gk, 0.0052 * K, [0, 0, -0.0098 * K]);
  for (const [sx, sz] of QUAD) {
    const f = sz < 0, A = v(sx * 0.0235, f ? 0.0275 : 0.0135, f ? -0.036 : 0.034), B = v(sx * (f ? 0.106 : 0.098), f ? 0.024 : 0.006, f ? -0.07 : 0.084), dir = sx * sz > 0 ? 1 : -1, bend: V3 = [A[0] * 0.45 + B[0] * 0.55, (A[1] + B[1]) / 2 + 0.004 * K, A[2] * 0.6 + B[2] * 0.4], len = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 1.06;
    k.add(new THREE.CylinderGeometry(0.0082 * K, 0.0082 * K, 0.014 * K, 28), dk, A); k.add(new THREE.CylinderGeometry(0.005 * K, 0.005 * K, 0.0152 * K, 24), M.gun, A);
    k.along(strut(len(A, bend), 0.0125 * K, 0.0092 * K, 0.88, 2.3), shell, A, bend); k.along(strut(len(bend, B), 0.011 * K, 0.0081 * K, 0.8, 2.3), top, bend, B);
    k.add(lathe([[0, -0.0075], [0.006, -0.0068], [0.0108, -0.0015], [0.0112, 0.0035], [0, 0.0035]], 32), dk, B, [0, 0, 0], [K, K, K]); motor(k, 0.0098 * K, 0.012 * K, [B[0], B[1] + 0.0035 * K, B[2]]); b.prop(B[0], B[1] + 0.018 * K, B[2], (big ? 0.07 : 0.072) * K, o.blades, dir, o.dark, 1, !big);
    b.lamp(B[0], B[1] - 0.0078 * K, B[2], f, 0.006 * K); if (f) k.along(strut(0.034 * K, 0.0075 * K, 0.004 * K, 0.6, 2.2), dk, [B[0], B[1] - 0.004 * K, B[2]], [B[0] + sx * 0.004 * K, B[1] - 0.037 * K, B[2] + 0.007 * K]); else k.along(strut(0.018 * K, 0.0075 * K, 0.004 * K, 0.6, 2.2), dk, [B[0], B[1] - 0.004 * K, B[2]], [B[0], B[1] - 0.021 * K, B[2] + 0.004 * K]);
  }
  decal(b.g, o.name, 0.03 * K, v(0, 0.0447, -0.034), [-Math.PI / 2 - 0.1, 0, 0], o.ink); b.strobe(0, 0.0395 * K, (T - 0.006) * K, 0.002 * K);
}

export function buildDrone(id: string): DroneModel {
  const b = new Bench(), g = b.g; (BUILD[id] ?? BUILD.drift)(b); b.k.build(g); b.gk.build(b.gimbal); g.add(b.gimbal);
  const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()); g.children.forEach(ch => ch.position.sub(c));      // centred on its collision sphere
  g.userData.props = b.props; g.userData.gimbal = b.gimbal; g.userData.strobes = b.strobes; g.userData.t = 0; return g;
}
