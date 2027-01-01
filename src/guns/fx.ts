import * as THREE from 'three';

// Everything that flashes, burns and flies off. Fixed pools, nothing is created during a fight.

const V = THREE.Vector3, v0 = new V(), q0 = new THREE.Quaternion(), m0 = new THREE.Matrix4(), s0 = new V(), FWD = new V(0, 0, 1), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const r = () => Math.random() * 2 - 1;

/** Round soft dots. Each: place, speed, colour, size from → to, life, drag, lift. */
class Dots {
  points: THREE.Points; private n: number; private i = 0; private p: Float32Array; private c: Float32Array; private s: Float32Array; private d: { vx: number; vy: number; vz: number; t: number; life: number; a: number; b: number; drag: number; lift: number; k: number }[];
  constructor(n: number, add: boolean) {
    this.n = n; this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.s = new Float32Array(n); this.d = Array.from({ length: n }, () => ({ vx: 0, vy: 0, vz: 0, t: 1, life: 0, a: 0, b: 0, drag: 0, lift: 0, k: 1 }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('size', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { h: { value: 800 } }, vertexShader: 'attribute vec4 col; attribute float size; uniform float h; varying vec4 c; void main(){ c = col; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = size > 0. ? clamp(size * h * projectionMatrix[1][1] * .5 / -p.z, 0., 420.) : 0.; }',
      fragmentShader: `varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = ${add ? 'pow(max(0., 1. - d), 1.6)' : 'smoothstep(1., .25, d)'}; if (a * c.a < .004) discard; gl_FragColor = vec4(c.rgb, a * c.a); }` })); this.points.frustumCulled = false; this.points.renderOrder = add ? 7 : 6;
  }
  add(p: THREE.Vector3, v: THREE.Vector3, col: [number, number, number], a: number, b: number, life: number, drag = 1, lift = 0, alpha = 1) { const i = this.i = (this.i + 1) % this.n, d = this.d[i]; this.p.set([p.x, p.y, p.z], i * 3); this.c.set([...col, alpha], i * 4); Object.assign(d, { vx: v.x, vy: v.y, vz: v.z, t: 0, life, a, b, drag, lift, k: alpha }); this.s[i] = a; }
  update(dt: number) { let any = false; for (let i = 0; i < this.n; i++) { const d = this.d[i]; if (d.t >= d.life) { if (this.s[i]) { this.s[i] = 0; any = true; } continue; } any = true; d.t += dt; const u = Math.min(1, d.t / d.life), f = Math.exp(-d.drag * dt); d.vx *= f; d.vy = d.vy * f + d.lift * dt; d.vz *= f; this.p[i * 3] += d.vx * dt; this.p[i * 3 + 1] += d.vy * dt; this.p[i * 3 + 2] += d.vz * dt; this.s[i] = d.a + (d.b - d.a) * u; this.c[i * 4 + 3] = d.k * (1 - u) * (1 - u * 0.3); } if (any) for (const k of ['position', 'col', 'size']) this.points.geometry.getAttribute(k).needsUpdate = true; }
}

export class Fx {
  group = new THREE.Group(); private fire = new Dots(520, true); private smoke = new Dots(260, false); private trace: THREE.InstancedMesh; private bolts: { a: THREE.Vector3; d: THREE.Vector3; len: number; at: number }[] = []; private bi = 0;
  private bits: THREE.InstancedMesh; private bd: { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; t: number }[]; private di = 0; private rings: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number; r: number }[]; private ri = 0;
  constructor() {
    this.trace = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 70); for (let i = 0; i < 70; i++) { this.bolts.push({ a: new V(), d: new V(0, 0, 1), len: 0, at: 1e9 }); this.trace.setMatrixAt(i, HIDE); this.trace.setColorAt(i, new THREE.Color(1, 1, 1)); }
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.07, 0.17), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.3 }), 60); this.bd = Array.from({ length: 60 }, (_, i) => { this.bits.setMatrixAt(i, HIDE); this.bits.setColorAt(i, new THREE.Color(0.1, 0.1, 0.1)); return { p: new V(), v: new V(), q: new THREE.Quaternion(), w: new V(), t: 9 }; });
    this.rings = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false })); m.visible = false; this.group.add(m); return { m, t: 9, r: 1 }; });
    for (const o of [this.trace, this.bits]) { o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); } this.trace.renderOrder = 7; this.group.add(this.smoke.points, this.fire.points, this.trace, this.bits);
  }
  /** Height of the picture in pixels: the dots need it. */
  tall(h: number) { for (const d of [this.fire, this.smoke]) (d.points.material as THREE.ShaderMaterial).uniforms.h.value = h; }
  /** A shot from a to b. The light runs along that line; the hit itself already happened. */
  tracer(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Color, hot = false) { const i = this.bi = (this.bi + 1) % this.bolts.length, x = this.bolts[i]; x.a.copy(a); x.d.copy(b).sub(a); x.len = x.d.length(); x.d.divideScalar(x.len || 1); x.at = 0; this.trace.setColorAt(i, new THREE.Color(c.r * 2.4 + 0.5, c.g * 2.4 + 0.45, c.b * 2.4 + 0.35)); this.trace.instanceColor!.needsUpdate = true; this.fire.add(a, v0.set(0, 0, 0), hot ? [1, 0.45, 1] : [1, 0.8, 0.45], hot ? 1.3 : 0.9, 0.3, 0.05); }
  sparks(p: THREE.Vector3, n: THREE.Vector3, hit: boolean, c?: THREE.Color) { const k = hit ? 7 : 4; for (let i = 0; i < k; i++) this.fire.add(p, v0.set(n.x * 5 + r() * 6, n.y * 5 + r() * 6 + 1, n.z * 5 + r() * 6), c && i % 2 ? [c.r * 1.5 + 0.2, c.g * 1.5 + 0.2, c.b * 1.5 + 0.2] : [1, 0.7, 0.3], 0.17, 0.03, 0.18 + Math.random() * 0.25, 2, -14); this.fire.add(p, v0.set(0, 0, 0), [1, 0.85, 0.6], hit ? 1.4 : 0.7, 0.2, 0.07); if (!hit) this.smoke.add(p, v0.copy(n).multiplyScalar(1.2), [0.62, 0.59, 0.54], 0.25, 1, 0.5, 2, 0.4, 0.4); }
  boom(p: THREE.Vector3, size: number, c?: THREE.Color) {
    this.fire.add(p, v0.set(0, 0, 0), [1, 0.92, 0.75], size * 3.6, size * 1.2, 0.13); for (let i = 0; i < 15; i++) this.fire.add(p, v0.set(r(), r(), r()).multiplyScalar(size * 4.5), i % 3 ? [1, 0.42, 0.1] : [1, 0.75, 0.3], size * (0.9 + Math.random() * 0.6), size * 0.3, 0.28 + Math.random() * 0.3, 3.5);
    for (let i = 0; i < 11; i++) this.smoke.add(p, v0.set(r(), r() * 0.8 + 0.3, r()).multiplyScalar(size * 2.6), [0.13, 0.12, 0.115], size * 0.7, size * (1.8 + Math.random()), 0.9 + Math.random() * 0.9, 2.4, 1.2, 0.75); for (let i = 0; i < 20; i++) this.fire.add(p, v0.set(r(), r() + 0.3, r()).multiplyScalar(size * 11), c && i % 2 ? [c.r * 2, c.g * 2, c.b * 2] : [1, 0.7, 0.3], 0.2, 0.04, 0.4 + Math.random() * 0.5, 1.2, -16);
    const g = this.rings[this.ri = (this.ri + 1) % this.rings.length]; g.t = 0; g.r = size * 4.2; g.m.position.copy(p); g.m.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2 + r() * 0.5, r() * 0.5, 0)); g.m.material.color.setRGB(1, 0.75, 0.45);
  }
  wreck(p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color) { for (let i = 0; i < 12; i++) { const k = this.di = (this.di + 1) % this.bd.length, b = this.bd[k]; b.p.copy(p); b.v.copy(v).multiplyScalar(0.5).add(v0.set(r() * 9, r() * 7 + 4, r() * 9)); b.w.set(r() * 14, r() * 14, r() * 14); b.t = 0; this.bits.setColorAt(k, i % 2 ? c : new THREE.Color(0.06, 0.065, 0.07)); } this.bits.instanceColor!.needsUpdate = true; }
  puff(p: THREE.Vector3, v: THREE.Vector3, dark: number, size = 0.5) { this.smoke.add(p, v0.copy(v).multiplyScalar(0.25), [dark, dark, dark * 0.97], size, size * 3, 0.8, 1.5, 1.4, 0.5); }
  streak(p: THREE.Vector3, c: THREE.Color, size = 0.7) { this.fire.add(p, v0.set(0, 0, 0), [c.r * 1.1, c.g * 1.1, c.b * 1.1], size, 0.1, 0.3); }
  flame(p: THREE.Vector3, v: THREE.Vector3) { this.fire.add(p, v0.copy(v).multiplyScalar(-0.1), [1, 0.55, 0.18], 0.65, 0.2, 0.16); this.smoke.add(p, v0.copy(v).multiplyScalar(-0.03), [0.6, 0.58, 0.55], 0.3, 1.1, 0.7, 1, 0.3, 0.5); }
  update(dt: number, eye: THREE.Vector3) {
    this.fire.update(dt); this.smoke.update(dt);
    this.bolts.forEach((b, i) => { if (b.at > b.len && b.at < 1e8) { b.at = 1e9; this.trace.setMatrixAt(i, HIDE); } if (b.at > 1e8) return; const head = Math.min(b.len, b.at + 9), tail = b.at, l = Math.max(0.05, head - tail); v0.copy(b.a).addScaledVector(b.d, (head + tail) / 2); const w = THREE.MathUtils.clamp(v0.distanceTo(eye) * 0.055, 0.6, 2.6); this.trace.setMatrixAt(i, m0.compose(v0, q0.setFromUnitVectors(FWD, b.d), s0.set(w, w, l))); b.at += 300 * dt; }); this.trace.instanceMatrix.needsUpdate = true;
    this.bd.forEach((b, i) => { if (b.t > 2.2) return; b.t += dt; if (b.t > 2.2) { this.bits.setMatrixAt(i, HIDE); return; } b.v.y -= 20 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.06) { b.p.y = 0.06; b.v.set(b.v.x * 0.6, -b.v.y * 0.35, b.v.z * 0.6); b.w.multiplyScalar(0.6); } const a = b.w.length() * dt; if (a > 1e-4) b.q.premultiply(q0.setFromAxisAngle(v0.copy(b.w).normalize(), a)); const k = Math.min(1, (2.2 - b.t) * 3); this.bits.setMatrixAt(i, m0.compose(b.p, b.q, s0.setScalar(k))); }); this.bits.instanceMatrix.needsUpdate = true;
    for (const g of this.rings) { if (g.t > 0.45) { g.m.visible = false; continue; } g.t += dt; const u = Math.min(1, g.t / 0.45); g.m.visible = true; g.m.scale.setScalar(0.3 + g.r * (1 - (1 - u) ** 3)); g.m.material.opacity = (1 - u) * 0.8; }
  }
}
