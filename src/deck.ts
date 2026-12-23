import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Goggles } from './goggles';

// The flight desk: a control room you stand or sit in, with things you take in your hand. A lever on the left lifts the drone,
// a stick on the right steers it, four buttons you push with a finger, and a small hologram of the city with your drone above it.
// The room never moves, only the picture on the big screen does, which keeps it comfortable.
// Hands: Quest controllers (grip or trigger to hold). On a laptop or phone the same controls work with the mouse or a finger.

export type DeskButton = 'arm' | 'rth' | 'mode' | 'menu';
export interface DeskInfo { alt: number; vs: number; speed: number; heading: number; battery: number; phase: string; mode: string; pos: THREE.Vector3; yaw: number; home: THREE.Vector3; ground: number; target: THREE.Vector3 | null; lift: number; fly: boolean }
interface Grid { x0: number; z0: number; w: number; h: number; cell: number; data: ArrayLike<number> }
interface Hand { g: THREE.Group; fingers: THREE.Group[]; side: 'left' | 'right'; p: THREE.Vector3; q: THREE.Quaternion; hold: 'lever' | 'stick' | null; p0: THREE.Vector3; y0: number; yaw0: number; was: boolean; push: string | null; curl: number; on: boolean; near: string | null }
type Pad = Gamepad | undefined;

const SANS = '"Space Grotesk", system-ui, sans-serif', MONO = '"JetBrains Mono", ui-monospace, monospace', EYE = 1.25, TOP = 0.72, clamp = THREE.MathUtils.clamp;
const LEVER = new THREE.Vector3(-0.4, TOP + 0.13, -0.06), ARM = 0.4, SWING = 0.4, STICK = new THREE.Vector3(0.36, TOP + 0.02, -0.4), HOLO = new THREE.Vector3(0, TOP + 0.035, -0.62), HR = 0.21, SPAN = 250;
const BTN: { id: DeskButton; label: string; x: number; c: number }[] = [{ id: 'arm', label: 'TAKE OFF', x: -0.165, c: 0x2fd06f }, { id: 'rth', label: 'HOME', x: -0.055, c: 0xffa51f }, { id: 'mode', label: 'MODE', x: 0.055, c: 0x2aa9e0 }, { id: 'menu', label: 'MENU', x: 0.165, c: 0xc9d2d8 }], BZ = -0.31;

const tex = (w: number, h: number, f?: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; f?.(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { t, g, c }; };
const std = (color: number, roughness: number, metalness = 0, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
const glow = (color: number, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
const rbox = (w: number, h: number, d: number, r = 0.008) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));

export class Deck {
  scene = new THREE.Scene(); body = new THREE.Group();
  /** What the hands are doing now. A stick value is there only while the control is held or springing back. */
  out: { sticks: { throttle?: number; yaw?: number; pitch?: number; roll?: number }; press: Set<DeskButton>; mute: { left: boolean; right: boolean } } = { sticks: {}, press: new Set(), mute: { left: false, right: false } };
  lever = 0; stickX = 0; stickY = 0; twist = 0;        // -1..1: where the controls stand
  buzz: (side: 'left' | 'right', k: number, ms: number) => void = () => {};
  cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 60);
  private vid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private hands: Hand[] = []; private leverG = new THREE.Group(); private leverGlow = glow(0xffa51f, 0.9); private stickG = new THREE.Group(); private stickTop = new THREE.Group(); private stickGlow = glow(0x3fd0ff, 0.9);
  private caps: Record<string, { g: THREE.Group; m: THREE.MeshStandardMaterial; down: number; hot: boolean; label: { t: THREE.CanvasTexture; g: CanvasRenderingContext2D }; text: string; c: number }> = {}; private bars: THREE.Mesh[] = []; private barOn = [glow(0x3fd0ff, 1.2), glow(0x12313f), glow(0xffa51f, 1.2), glow(0xf4f8fa, 1.1)];
  private lcd = tex(512, 320); private lcdT = 0; private tips: { m: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; k: number }[] = []; private strip = glow(0x3fd0ff, 1);
  private holo = new THREE.Group(); private spin = new THREE.Group(); private cells: THREE.InstancedMesh | null = null; private hu = { uMap: { value: null as THREE.Texture | null }, uGrid: { value: new THREE.Vector4() }, uSize: { value: new THREE.Vector2(1, 1) }, uAt: { value: new THREE.Vector2() }, uRef: { value: 0 }, uTime: { value: 0 } }; private dot = new THREE.Group(); private line: THREE.Mesh; private homeDot: THREE.Mesh; private goal: THREE.Mesh; private ref = NaN;
  private tick = 0; private ptr = new Map<number, { what: 'lever' | 'stick' | DeskButton; x: number; y: number; v: number }>(); private hits: THREE.Mesh[] = []; private ray = new THREE.Raycaster(); private used = { lever: false, stick: false }; private t = 0; private v = new THREE.Vector3(); private demoOn = false;

  constructor(private gog: Goggles, env: THREE.Texture) {
    const S = this.scene, B = this.body; S.background = new THREE.Color(0x04070a); S.environment = env; S.environmentIntensity = 0.42; S.fog = new THREE.Fog(0x04070a, 5, 13); S.add(B);
    const sun = new THREE.DirectionalLight(0xcfe6ff, 1.5); sun.position.set(-1.5, 4, 2); S.add(sun); const warm = new THREE.PointLight(0x5fd0ff, 1.2, 4, 1.6); warm.position.set(0, 1.5, -1.6); B.add(warm);
    this.room();
    /* the big screen: curved, 100 degrees wide, the same picture and instruments as the goggles */
    const R = 2.25, arc = THREE.MathUtils.degToRad(98), h = R * arc * 9 / 16, curve = (r: number, a: number, H: number) => new THREE.CylinderGeometry(r, r, H, 72, 1, true, Math.PI - a / 2, a), geo = curve(R, arc, h).scale(-1, 1, 1);
    this.vid = new THREE.Mesh(geo as THREE.BufferGeometry, new THREE.MeshBasicMaterial({ map: gog.rt.texture, toneMapped: false, fog: false })); const hud = new THREE.Mesh(geo.clone().scale(0.995, 1, 0.995), new THREE.MeshBasicMaterial({ map: gog.hudTex, transparent: true, toneMapped: false, depthWrite: false, fog: false })); hud.renderOrder = 1; const scr = new THREE.Group(); scr.position.y = EYE + 0.2; scr.add(this.vid, hud);
    const shell = new THREE.Mesh(curve(R + 0.06, arc + 0.05, h + 0.12), std(0x0c1116, 0.5, 0.4, { side: THREE.DoubleSide })); scr.add(shell); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.TorusGeometry(R + 0.005, 0.012, 8, 72, arc + 0.03).rotateX(Math.PI / 2).rotateY(Math.PI / 2 + (arc + 0.03) / 2), s > 0 ? std(0x161d24, 0.4, 0.6) : this.strip); e.position.y = s * (h / 2 + 0.02); scr.add(e); } B.add(scr);
    this.desk(); this.makeLever(); this.makeStick(); this.makeButtons(); this.line = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6).translate(0, 0.5, 0), glow(0xffa51f, 1.3)); this.homeDot = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0016, 6, 20).rotateX(Math.PI / 2), glow(0x5be38c, 1.4)); this.goal = new THREE.Mesh(new THREE.OctahedronGeometry(0.007), glow(0xff5a4a, 1.6)); this.makeHolo();
    for (const side of ['left', 'right'] as const) this.hands.push(this.makeHand(side));
    this.cam.position.set(0, EYE + 0.05, 0.42); this.cam.rotation.set(-0.23, 0, 0); B.add(this.cam); B.traverse(o => { o.frustumCulled = false; });
  }

  /* ---------- building the room ---------- */
  private room() {
    const f = tex(1024, 1024, g => { g.fillStyle = '#0d1318'; g.fillRect(0, 0, 1024, 1024); g.strokeStyle = 'rgba(120,170,200,.16)'; g.lineWidth = 2; for (let i = 0; i <= 1024; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 1024); g.moveTo(0, i); g.lineTo(1024, i); g.stroke(); } const q = g.createRadialGradient(512, 430, 40, 512, 512, 520); q.addColorStop(0, 'rgba(63,208,255,.17)'); q.addColorStop(1, 'rgba(0,0,0,.75)'); g.fillStyle = q; g.fillRect(0, 0, 1024, 1024); });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5.2, 64).rotateX(-Math.PI / 2), std(0xffffff, 0.42, 0.2, { map: f.t })); this.scene.add(floor);
    const wall = tex(1024, 512, g => { const q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, '#05080b'); q.addColorStop(0.6, '#10181f'); q.addColorStop(1, '#0a0f13'); g.fillStyle = q; g.fillRect(0, 0, 1024, 512); for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(i * 128, 0, 5, 512); g.fillStyle = 'rgba(255,255,255,.03)'; g.fillRect(i * 128 + 5, 0, 2, 512); } g.fillStyle = '#3fd0ff'; g.globalAlpha = 0.75; g.fillRect(0, 330, 1024, 3); g.globalAlpha = 0.12; g.fillRect(0, 318, 1024, 27); }); wall.t.wrapS = THREE.RepeatWrapping; wall.t.repeat.x = 4;
    const w = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 4.2, 64, 1, true), new THREE.MeshBasicMaterial({ map: wall.t, side: THREE.BackSide, fog: false })); w.position.y = 2.1; this.scene.add(w); const roof = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x05080b })); roof.position.y = 4.2; this.scene.add(roof); const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.018, 8, 72).rotateX(Math.PI / 2), glow(0xbfe9ff, 0.8)); ring.position.y = 3.9; this.scene.add(ring);
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = this.body) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; }
  private desk() {
    const top = std(0x12181d, 0.38, 0.35), side = std(0x222b33, 0.42, 0.5), shape = new THREE.Shape(); shape.moveTo(-0.66, 0.06); shape.lineTo(-0.66, 0.42); shape.quadraticCurveTo(-0.6, 0.86, 0, 0.92); shape.quadraticCurveTo(0.6, 0.86, 0.66, 0.42); shape.lineTo(0.66, 0.06); shape.quadraticCurveTo(0.62, 0.0, 0.54, 0.0); shape.quadraticCurveTo(0.24, 0.02, 0.22, 0.24); shape.lineTo(-0.22, 0.24); shape.quadraticCurveTo(-0.24, 0.02, -0.54, 0.0); shape.quadraticCurveTo(-0.62, 0.0, -0.66, 0.06);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 24 }).rotateX(-Math.PI / 2); const d = new THREE.Mesh(g, top); d.position.y = TOP - 0.057; this.body.add(d);
    const e = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2).scale(1.022, 1, 1.02); this.add(e, this.strip, 0, TOP - 0.07, 0.009); this.add(rbox(0.5, 1.6, 0.3, 0.04), side, 0, TOP - 0.87, -0.55);
    // side read-out next to the lever
    const lcd = this.add(new THREE.PlaneGeometry(0.2, 0.125), new THREE.MeshBasicMaterial({ map: this.lcd.t, toneMapped: false, fog: false }), -0.3, TOP + 0.115, -0.61); lcd.rotation.set(-0.42, 0.32, 0, 'YXZ'); const back = this.add(rbox(0.218, 0.143, 0.014), side, 0, 0, -0.0085, lcd); back.renderOrder = 0; this.add(rbox(0.03, 0.1, 0.02), side, -0.302, TOP + 0.04, -0.635);
  }
  private makeLever() {
    const dark = std(0x1a2026, 0.4, 0.6), rub = std(0x0c0e10, 0.85), metal = std(0xaab4bc, 0.25, 0.95), L = this.leverG;
    // housing with a slot, and a ladder of lights that shows how far you pull
    this.add(rbox(0.12, 0.12, 0.2, 0.018), dark, LEVER.x, TOP + 0.05, LEVER.z - 0.02); for (const s of [-1, 1]) this.add(new THREE.CylinderGeometry(0.036, 0.036, 0.018, 28).rotateZ(Math.PI / 2), metal, LEVER.x + s * 0.066, LEVER.y, LEVER.z);
    L.position.copy(LEVER); this.body.add(L); for (const s of [-1, 1]) this.add(rbox(0.014, 0.026, ARM, 0.005), metal, s * 0.045, 0, -ARM / 2, L); this.add(rbox(0.104, 0.03, 0.04), dark, 0, 0, -ARM + 0.045, L);
    const bar = this.add(new THREE.CapsuleGeometry(0.0195, 0.112, 6, 20).rotateZ(Math.PI / 2), rub, 0, 0, -ARM, L); for (let i = -3; i <= 3; i++) this.add(new THREE.TorusGeometry(0.0197, 0.0016, 6, 20).rotateY(Math.PI / 2), dark, i * 0.0145, 0, 0, bar); for (const s of [-1, 1]) this.add(new THREE.CylinderGeometry(0.0212, 0.0212, 0.009, 24).rotateZ(Math.PI / 2), this.leverGlow, s * 0.063, 0, 0, bar);
    const post = this.add(rbox(0.024, 0.37, 0.024, 0.008), dark, LEVER.x - 0.115, LEVER.y, LEVER.z - ARM + 0.02); for (let i = -7; i <= 7; i++) this.bars.push(this.add(rbox(i ? 0.03 : 0.04, i ? 0.012 : 0.016, 0.006, 0.002), this.barOn[1], 0, i * 0.0225, 0.014, post));
    const hit = this.add(new THREE.BoxGeometry(0.24, 0.16, 0.16), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, -ARM, L); hit.userData.what = 'lever'; this.hits.push(hit);
    this.tip('GRAB AND LIFT', 'up to climb, down to descend', LEVER.x + 0.02, TOP + 0.36, LEVER.z - ARM - 0.02, 0.2);
  }
  private makeStick() {
    const dark = std(0x1a2026, 0.4, 0.6), rub = std(0x0e1113, 0.75), P = this.stickG, T = this.stickTop; this.add(new THREE.CylinderGeometry(0.058, 0.07, 0.03, 40), dark, STICK.x, TOP + 0.012, STICK.z); P.position.copy(STICK); this.body.add(P);
    for (let i = 0; i < 4; i++) this.add(new THREE.TorusGeometry(0.036 - i * 0.006, 0.0075, 8, 28).rotateX(Math.PI / 2), rub, 0, 0.012 + i * 0.011, 0, P); P.add(T); const pts = [[0.013, 0.04], [0.021, 0.055], [0.0205, 0.085], [0.0175, 0.115], [0.021, 0.145], [0.0235, 0.168], [0.019, 0.186], [0, 0.19]].map(p => new THREE.Vector2(p[0], p[1])); this.add(new THREE.LatheGeometry(pts, 28), rub, 0, 0, 0, T);
    this.add(new THREE.TorusGeometry(0.0222, 0.0026, 8, 32).rotateX(Math.PI / 2), this.stickGlow, 0, 0.157, 0, T); this.add(new THREE.SphereGeometry(0.0075, 16, 10), std(0xc9372a, 0.4), 0, 0.184, -0.007, T); this.add(rbox(0.01, 0.02, 0.012, 0.004), std(0xc9372a, 0.4), 0, 0.142, -0.0215, T);
    const hit = this.add(new THREE.BoxGeometry(0.14, 0.24, 0.14), new THREE.MeshBasicMaterial({ visible: false }), 0, 0.11, 0, P); hit.userData.what = 'stick'; this.hits.push(hit); this.tip('GRAB AND TILT', 'to move. Twist to turn', STICK.x, TOP + 0.33, STICK.z - 0.02, 0.2);
  }
  private tip(a: string, b: string, x: number, y: number, z: number, w: number) {
    const q = tex(512, 176, g => { g.fillStyle = 'rgba(6,14,20,.9)'; g.beginPath(); g.roundRect(4, 4, 504, 140, 26); g.fill(); g.strokeStyle = '#3fd0ff'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#3fd0ff'; g.beginPath(); g.moveTo(236, 145); g.lineTo(276, 145); g.lineTo(256, 172); g.fill(); g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `700 50px ${SANS}`; g.fillText(a, 256, 66); g.fillStyle = '#bccbd8'; g.font = `500 32px ${SANS}`; g.fillText(b, 256, 115); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 176 / 512), new THREE.MeshBasicMaterial({ map: q.t, transparent: true, depthWrite: false, toneMapped: false, fog: false })); m.position.set(x, y, z); m.rotation.set(-0.3, 0, 0); m.renderOrder = 6; this.body.add(m); this.tips.push({ m, k: 1 });
  }
  private makeButtons() {
    const dark = std(0x1a2026, 0.4, 0.6); this.add(rbox(0.46, 0.014, 0.1, 0.006), dark, 0, TOP + 0.004, BZ + 0.005);
    for (const b of BTN) {
      const g = new THREE.Group(); g.position.set(b.x, TOP + 0.024, BZ - 0.012); this.body.add(g); const m = std(b.c, 0.35, 0, { emissive: b.c, emissiveIntensity: 0.12 }); this.add(new THREE.CylinderGeometry(0.0245, 0.0265, 0.022, 36), m, 0, 0, 0, g); this.add(new THREE.CylinderGeometry(0.021, 0.0245, 0.003, 36), m, 0, 0.0125, 0, g); this.add(new THREE.TorusGeometry(0.031, 0.0045, 10, 40).rotateX(Math.PI / 2), std(0x8e989f, 0.25, 0.95), b.x, TOP + 0.013, BZ - 0.012);
      const l = tex(256, 64), p = this.add(new THREE.PlaneGeometry(0.1, 0.025).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: l.t, transparent: true, toneMapped: false, fog: false }), b.x, TOP + 0.0125, BZ + 0.04); p.renderOrder = 1; const hit = this.add(new THREE.CylinderGeometry(0.04, 0.04, 0.07), new THREE.MeshBasicMaterial({ visible: false }), 0, 0, 0, g); hit.userData.what = b.id; this.hits.push(hit); this.caps[b.id] = { g, m, down: 0, hot: false, label: l, text: '', c: b.c }; this.setLabel(b.id, b.label);
    }
  }
  private setLabel(id: DeskButton, s: string) { const c = this.caps[id]; if (c.text === s) return; c.text = s; const g = c.label.g; g.clearRect(0, 0, 256, 64); g.font = `700 36px ${SANS}`; g.textAlign = 'center'; g.fillStyle = '#eaf2f7'; g.fillText(s, 128, 44, 250); c.label.t.needsUpdate = true; }
  private makeHand(side: 'left' | 'right'): Hand {
    const g = new THREE.Group(), s = side === 'left' ? 1 : -1, glove = std(0x20272d, 0.72), pad = std(0x3a454e, 0.6), ball = (p: THREE.Object3D, x: number, y: number, z: number, a: number, b: number, c: number, m: THREE.Material = glove) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), m); o.scale.set(a, b, c); o.position.set(x, y, z); p.add(o); }, fingers: THREE.Group[] = [];
    ball(g, 0, 0, 0.012, 0.041, 0.019, 0.048); ball(g, 0, 0.012, 0.012, 0.03, 0.012, 0.034, pad); ball(g, 0, 0.001, 0.072, 0.03, 0.024, 0.034); const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0035, 8, 28), glow(side === 'left' ? 0xffa51f : 0x3fd0ff, 0.9)); cuff.position.set(0, 0.001, 0.088); g.add(cuff);
    for (let f = 0; f < 4; f++) { const k = new THREE.Group(), tipG = new THREE.Group(), L = [0.038, 0.043, 0.041, 0.034][side === 'left' ? 3 - f : f]; k.position.set(-0.029 + f * 0.0193, 0.002, -0.032); ball(k, 0, 0, -L / 2, 0.0098, 0.0098, L / 2 + 0.008); tipG.position.z = -L; ball(tipG, 0, 0, -L * 0.4, 0.0092, 0.0092, L * 0.4 + 0.007); k.add(tipG); g.add(k); fingers.push(k, tipG); }
    const th = new THREE.Group(); th.position.set(s * 0.036, -0.004, 0.01); th.rotation.set(0, -s * 0.75, 0); ball(th, 0, 0, -0.024, 0.0112, 0.0112, 0.03); const tt = new THREE.Group(); tt.position.z = -0.046; ball(tt, 0, 0, -0.012, 0.0102, 0.0102, 0.019); th.add(tt); g.add(th); fingers.push(th, tt); g.visible = false; this.body.add(g);
    return { g, fingers, side, p: new THREE.Vector3(), q: new THREE.Quaternion(), hold: null, p0: new THREE.Vector3(), y0: 0, yaw0: 0, was: false, push: null, curl: 0, on: false, near: null };
  }

  /* ---------- the hologram: real building heights around the drone, 1 : 1190 ---------- */
  private makeHolo() {
    const H = this.holo, dark = std(0x141b21, 0.35, 0.7); H.position.copy(HOLO); this.body.add(H); H.add(this.spin); this.add(new THREE.CylinderGeometry(HR + 0.02, HR + 0.03, 0.03, 64), dark, 0, -0.022, 0, H); this.add(new THREE.CircleGeometry(HR + 0.004, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x03141d }), 0, -0.0062, 0, H); this.add(new THREE.TorusGeometry(HR + 0.01, 0.003, 8, 80).rotateX(Math.PI / 2), this.strip, 0, -0.005, 0, H);
    const q = tex(64, 64, g => { g.fillStyle = '#ffb020'; g.beginPath(); g.moveTo(32, 6); g.lineTo(54, 56); g.lineTo(32, 44); g.lineTo(10, 56); g.fill(); }); const arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.022).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: q.t, transparent: true, toneMapped: false, side: THREE.DoubleSide, depthWrite: false })); this.dot.add(arrow, new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.0011, 6, 32).rotateX(Math.PI / 2), glow(0xffa51f, 1.4))); H.add(this.dot, this.line); this.spin.add(this.homeDot, this.goal);
  }
  setCity(grid: Grid, lite: boolean) {
    const n = grid.w * grid.h, a = new Float32Array(n); for (let i = 0; i < n; i++) { const v = grid.data[i]; a[i] = Number.isFinite(v) ? v : -999; } const t = new THREE.DataTexture(a, grid.w, grid.h, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; this.hu.uMap.value = t; this.hu.uGrid.value.set(grid.x0, grid.z0, grid.cell, 0); this.hu.uSize.value.set(grid.w, grid.h);
    const N = lite ? 48 : 72, cell = SPAN * 2 / N, k = HR / SPAN, m = new THREE.ShaderMaterial({ uniforms: this.hu, transparent: true, vertexShader: `
      uniform sampler2D uMap; uniform vec4 uGrid; uniform vec2 uSize, uAt; uniform float uRef; varying float vY, vR, vF; varying vec3 vN;
      void main() {
        float N = ${N.toFixed(1)}, cell = ${cell.toFixed(4)}; float id = float(gl_InstanceID); vec2 c = vec2(mod(id, N), floor(id / N)) - N / 2.; vec2 w = (floor(uAt / cell) + c + .5) * cell;
        vec2 g = (w - uGrid.xy) / uGrid.z; float h = -999.; if (g.x >= 0. && g.y >= 0. && g.x < uSize.x && g.y < uSize.y) h = texelFetch(uMap, ivec2(g), 0).r;
        float H = clamp(h - uRef, 0., 330.); vec2 d = w - uAt; vR = length(d) / ${SPAN.toFixed(1)}; if (h < -900. || vR > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float s = 1. - smoothstep(.88, 1., vR); vec3 p = vec3(d.x + position.x * cell * .86, (position.y) * (H * s + .8), d.y + position.z * cell * .86) * ${k.toFixed(7)}; vY = H * position.y; vN = normal; vF = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`, fragmentShader: `varying float vY, vR, vF; varying vec3 vN; uniform float uTime; void main() { float up = step(.5, vN.y); vec3 c = mix(vec3(.02, .13, .2), vec3(.1, .62, .86), clamp(vY / 95., 0., 1.)); c *= mix(.45 + .55 * vF, 1.25, up) * (1. + .25 * vN.x); float sweep = fract(uTime * .22); c += vec3(.12, .5, .65) * smoothstep(.05, 0., abs(vR - sweep)) * .6; gl_FragColor = vec4(c, 1. - smoothstep(.9, 1., vR)); }` });
    if (this.cells) this.spin.remove(this.cells); const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); this.cells = new THREE.InstancedMesh(box, m, N * N); this.cells.frustumCulled = false; this.spin.add(this.cells);
  }

  /* ---------- hands ---------- */
  /** Put the desk in front of a head: `y` = eye height. The floor stays on your real floor. */
  recenter(x: number, y: number, z: number, yaw: number) { const e = y > 0.5 ? y : 1.5; this.body.position.set(x, e - EYE, z); this.body.rotation.set(0, yaw, 0); this.body.updateMatrixWorld(true); }
  /** Call before the sticks are read. `poses` are the controller grips in room space. */
  vr(dt: number, poses: { hand: string; obj: THREE.Object3D }[], pads: { left?: Gamepad; right?: Gamepad }) {
    this.t += dt; const o = this.out; o.sticks = {}; o.press.clear(); o.mute.left = o.mute.right = false;
    for (const h of this.hands) {
      const src = poses.find(p => p.hand === h.side)?.obj, pad: Pad = pads[h.side]; h.on = !!src && !!pad; if (!h.on || !src) { h.hold = null; h.g.visible = false; continue; }
      this.body.worldToLocal(h.p.copy(src.position)); h.q.copy(src.quaternion).premultiply(this.qInv.copy(this.body.quaternion).invert()); const sq = !!pad!.buttons[1]?.pressed || !!pad!.buttons[0]?.pressed, down = sq && !h.was; h.was = sq;
      const palm = this.v.set(0, -0.012, -0.018).applyQuaternion(h.q).add(h.p), dl = palm.distanceTo(this.leverTip(this.a)), ds = palm.distanceTo(this.b.set(0, 0.12, 0).applyQuaternion(this.stickG.quaternion).add(STICK)), near = dl < 0.13 && dl < ds ? 'lever' : ds < 0.12 ? 'stick' : null, other = this.hands.find(q => q !== h)!;
      if (near && near !== h.near && !h.hold) this.buzz(h.side, 0.12, 12); h.near = near;
      if (down && near && other.hold !== near) { h.hold = near as 'lever' | 'stick'; h.p0.copy(h.p); h.y0 = near === 'lever' ? this.lever : 0; h.yaw0 = this.yawOf(h.q); this.used[h.hold] = true; this.buzz(h.side, 0.6, 30); } if (!sq) { if (h.hold) this.buzz(h.side, 0.25, 15); h.hold = null; }
      if (h.hold === 'lever') this.setLever(h.y0 + (h.p.y - h.p0.y) / (ARM * Math.sin(SWING)), h.side);
      if (h.hold === 'stick') { this.stickX = clamp((h.p.x - h.p0.x) / 0.085, -1, 1); this.stickY = clamp(-(h.p.z - h.p0.z) / 0.085, -1, 1); const d = Math.atan2(Math.sin(this.yawOf(h.q) - h.yaw0), Math.cos(this.yawOf(h.q) - h.yaw0)); this.twist = clamp(-d / 0.62, -1, 1); }
      // push buttons with the fingertips
      const tip = this.v.set(0, -0.004, -0.085).applyQuaternion(h.q).add(h.p); let on: string | null = null; if (!h.hold) for (const b of BTN) if (Math.min(Math.hypot(tip.x - b.x, tip.z - BZ + 0.012), Math.hypot(h.p.x - b.x, h.p.z - BZ + 0.012)) < 0.036) { const y = Math.min(tip.y, h.p.y - 0.02) - (TOP + 0.036); if (y < 0.012 && y > -0.09) { this.caps[b.id].down = Math.max(this.caps[b.id].down, clamp((0.012 - y) / 0.02, 0, 1)); if (y < 0) on = b.id; } }
      if (on && h.push !== on) this.push(on as DeskButton, h.side); if (on || tip.y > TOP + 0.07) h.push = on;
      o.mute[h.side] = !!h.near || !!h.hold; h.g.visible = true; h.g.position.copy(h.p); h.g.quaternion.copy(h.q);
      if (h.hold === 'lever') { this.leverTip(h.g.position); h.g.position.y += 0.024; h.g.position.z += 0.028; h.g.quaternion.setFromEuler(this.e.set(-this.lever * SWING * 0.6 - 0.15, 0, 0)); } else if (h.hold === 'stick') { const s = h.side === 'right' ? 1 : -1; h.g.position.set(s * 0.026, 0.115, 0.012).applyQuaternion(this.stickG.quaternion).add(STICK); h.g.quaternion.copy(this.stickG.quaternion).multiply(this.qInv.setFromEuler(this.e.set(0, -this.twist * 0.5, s * -1.45, 'YXZ'))); }
      h.curl += ((h.hold ? 1 : h.near ? 0.32 : sq ? 0.8 : 0.16) - h.curl) * (1 - Math.exp(-dt * 16)); h.fingers.forEach((f, i) => { if (i < 8) f.rotation.x = -h.curl * (i % 2 ? 1.5 : 1.15); else if (i === 8) f.rotation.x = -h.curl * 0.6; else f.rotation.x = -h.curl * 0.7; });
    }
    this.finish(dt);
  }
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private e = new THREE.Euler(); private qInv = new THREE.Quaternion();
  private yawOf(q: THREE.Quaternion) { const v = this.a.set(0, 0, -1).applyQuaternion(q), w = this.b.set(1, 0, 0).applyQuaternion(q); return Math.abs(v.y) < 0.8 ? Math.atan2(-v.x, -v.z) : Math.atan2(-w.z, w.x); }
  /** Where the lever's handle is, in desk space. */
  private leverTip(o: THREE.Vector3) { return o.set(LEVER.x, LEVER.y + Math.sin(this.lever * SWING) * ARM, LEVER.z - Math.cos(this.lever * SWING) * ARM); }
  private setLever(v: number, side: 'left' | 'right') { const was = this.lever; this.lever = clamp(v, -1, 1); const n = Math.round(this.lever * 7); if (n !== this.tick) { this.tick = n; this.buzz(side, n === 0 ? 0.55 : Math.abs(n) === 7 ? 0.7 : 0.14, n === 0 || Math.abs(n) === 7 ? 25 : 9); } if (Math.abs(was) < 1 && Math.abs(this.lever) === 1) this.buzz(side, 0.7, 25); }
  private push(id: DeskButton, side: 'left' | 'right') { this.out.press.add(id); this.caps[id].down = 1; this.buzz(side, 0.75, 35); }
  /** Springs, and what the drone gets to feel. */
  private finish(dt: number) {
    const holds = (w: string) => this.hands.some(h => h.hold === w) || [...this.ptr.values()].some(p => p.what === w), o = this.out.sticks, k = Math.exp(-dt * 9), soft = (v: number, d: number) => Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d), curve = (v: number) => { const a = soft(v, 0.1); return a * (0.65 + 0.35 * a * a); };
    if (holds('lever')) { const v = soft(this.lever, 0.09); o.throttle = v; } else if (!this.demoOn) { this.lever *= k; if (Math.abs(this.lever) < 0.01) this.lever = 0; if (this.lever) o.throttle = soft(this.lever, 0.09); }
    if (holds('stick')) { o.pitch = curve(this.stickY); o.roll = curve(this.stickX); o.yaw = curve(this.twist); } else if (!this.demoOn) { this.stickX *= k; this.stickY *= k; this.twist *= k; if (Math.abs(this.stickX) + Math.abs(this.stickY) + Math.abs(this.twist) < 0.02) this.stickX = this.stickY = this.twist = 0; }
  }
  get holding() { return this.hands.map(h => h.hold); }

  /* ---------- mouse and fingers, for screens without a headset ---------- */
  private pickAt(x: number, y: number) { this.ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.cam); return (this.ray.intersectObjects(this.hits, false)[0]?.object.userData.what ?? null) as 'lever' | 'stick' | DeskButton | null; }
  hover(x: number, y: number) { return this.pickAt(x, y); }
  pointer(type: 'down' | 'move' | 'up', id: number, x: number, y: number) {
    if (type === 'down') { const w = this.pickAt(x, y); if (!w) return false; if (w !== 'lever' && w !== 'stick') { this.clicks.push(w); return true; } this.ptr.set(id, { what: w, x, y, v: this.lever }); this.used[w] = true; return true; }
    const p = this.ptr.get(id); if (!p) return false; if (type === 'up') { this.ptr.delete(id); return true; } const R = Math.min(innerWidth, innerHeight) * 0.16;
    if (p.what === 'lever') this.setLever(p.v + (p.y - y) / R, 'left'); else { this.stickX = clamp((x - p.x) / R, -1, 1); this.stickY = clamp((p.y - y) / R, -1, 1); } return true;
  }
  private clicks: DeskButton[] = [];
  /** No headset: read mouse / touch. The keys keep working, and the lever and stick follow them. */
  flat(dt: number, s: { throttle: number; yaw: number; pitch: number; roll: number }) {
    this.t += dt; this.out.sticks = {}; this.out.press.clear(); for (const c of this.clicks.splice(0)) this.push(c, 'right'); for (const h of this.hands) h.g.visible = false; this.finish(dt); const held = (w: string) => [...this.ptr.values()].some(p => p.what === w), q = 1 - Math.exp(-dt * 14);
    if (!held('lever') && this.out.sticks.throttle === undefined && s.throttle) this.lever += (s.throttle - this.lever) * q; if (!held('stick') && (s.pitch || s.roll || s.yaw)) { this.stickX += (s.roll - this.stickX) * q; this.stickY += (s.pitch - this.stickY) * q; this.twist += (s.yaw - this.twist) * q; }
    if (!held('lever') && s.throttle) delete this.out.sticks.throttle; if (!held('stick') && (s.pitch || s.roll || s.yaw)) { delete this.out.sticks.pitch; delete this.out.sticks.roll; delete this.out.sticks.yaw; }
  }
  /** Thumb sticks in VR move the real controls too, unless a hand is on them. */
  follow(dt: number, s: { throttle: number; yaw: number; pitch: number; roll: number }) { const q = 1 - Math.exp(-dt * 14); if (!this.hands.some(h => h.hold === 'lever') && s.throttle) this.lever += (s.throttle - this.lever) * q; if (!this.hands.some(h => h.hold === 'stick') && (s.pitch || s.roll || s.yaw)) { this.stickX += (s.roll - this.stickX) * q; this.stickY += (s.pitch - this.stickY) * q; this.twist += (s.yaw - this.twist) * q; } }
  /** The page before you fly: the lever moves by itself so you can see what it does. */
  demo(dt: number) { this.demoOn = true; this.t += dt; const s = Math.sin(this.t * 0.9); this.lever = Math.sign(s) * Math.abs(s) ** 0.7 * 0.85; this.stickX = Math.sin(this.t * 0.7) * 0.5; this.stickY = Math.cos(this.t * 0.55) * 0.5; this.twist = 0; }
  live() { this.demoOn = false; this.lever = this.stickX = this.stickY = this.twist = 0; }

  /* ---------- every frame ---------- */
  update(dt: number, d: DeskInfo) {
    if (this.vid.material.map !== this.gog.rt.texture) { this.vid.material.map = this.gog.rt.texture; this.vid.material.needsUpdate = true; }
    this.leverG.rotation.x = this.lever * SWING; this.stickG.rotation.set(-this.stickY * 0.34, 0, -this.stickX * 0.34); this.stickTop.rotation.y = -this.twist * 0.6;
    const n = Math.round(this.lever * 7); this.bars.forEach((b, i) => { const k = i - 7; b.material = k === 0 ? this.barOn[3] : k > 0 && k <= n ? this.barOn[2] : k < 0 && k >= n ? this.barOn[0] : this.barOn[1]; });
    const pulse = 0.65 + 0.5 * Math.sin(this.t * 3.4), hl = this.hands.some(h => h.hold === 'lever' || h.near === 'lever') || [...this.ptr.values()].some(p => p.what === 'lever'), hs = this.hands.some(h => h.hold === 'stick' || h.near === 'stick') || [...this.ptr.values()].some(p => p.what === 'stick'); this.leverGlow.color.setHex(0xffa51f).multiplyScalar(hl ? 1.7 : d.fly ? 0.8 : pulse); this.stickGlow.color.setHex(0x3fd0ff).multiplyScalar(hs ? 1.7 : 0.8);
    this.strip.color.setHex(d.phase === 'crashed' ? 0xff4a3a : d.battery < 0.2 ? 0xffa51f : 0x3fd0ff).multiplyScalar(0.85);
    this.setLabel('arm', d.phase === 'landed' ? 'TAKE OFF' : d.phase === 'crashed' ? 'RESET' : d.phase === 'landing' ? 'CANCEL' : 'LAND'); this.setLabel('rth', d.phase === 'rth' ? 'CANCEL' : 'HOME'); this.setLabel('mode', d.mode.toUpperCase());
    for (const b of BTN) { const c = this.caps[b.id]; c.g.position.y = TOP + 0.024 - c.down * 0.0125; c.down = Math.max(0, c.down - dt * 5); c.m.emissiveIntensity = 0.12 + c.down * 1.6 + (b.id === 'arm' && d.phase === 'landed' ? pulse * 0.5 : b.id === 'rth' && d.phase === 'rth' ? pulse * 0.9 : 0); }
    // the hints leave as soon as you fly
    this.tips.forEach((p, i) => { const show = !d.fly && !(i ? this.used.stick : this.used.lever); p.k += ((show ? 1 : 0) - p.k) * (1 - Math.exp(-dt * 6)); p.m.material.opacity = p.k; p.m.visible = p.k > 0.02; p.m.scale.setScalar(0.85 + p.k * 0.15); }); if (d.phase === 'landed' && !this.used.lever) { this.tips[0].m.position.y = TOP + 0.36 + Math.sin(this.t * 2.4) * 0.006; }
    // hologram
    this.hu.uTime.value = this.t; this.hu.uAt.value.set(d.pos.x, d.pos.z); this.ref = Number.isNaN(this.ref) ? d.ground : this.ref + (d.ground - this.ref) * (1 - Math.exp(-dt * 1.2)); this.hu.uRef.value = this.ref; const k = HR / SPAN, y = clamp((d.pos.y - this.ref) * k, 0.002, 0.32); this.spin.rotation.y = -d.yaw; this.dot.position.y = y; this.line.scale.y = Math.max(0.001, y); const put = (m: THREE.Mesh, p: THREE.Vector3 | null) => { m.visible = !!p; if (!p) return; const x = (p.x - d.pos.x) * k, z = (p.z - d.pos.z) * k, l = Math.hypot(x, z), q = l > HR ? HR / l : 1; m.position.set(x * q, clamp((p.y - this.ref) * k, 0.004, 0.3), z * q); }; put(this.homeDot, d.home); put(this.goal, d.target); this.goal.rotation.y = this.t * 2;
    if ((this.lcdT -= dt) <= 0) { this.lcdT = 0.1; this.drawLcd(d); }
  }
  private drawLcd(d: DeskInfo) {
    const g = this.lcd.g; g.fillStyle = '#071017'; g.fillRect(0, 0, 512, 320); g.textAlign = 'left'; g.fillStyle = '#9fb4c4'; g.font = `600 34px ${SANS}`; g.fillText('HEIGHT', 28, 50); g.fillText('CLIMB', 28, 196); g.fillStyle = '#fff'; g.font = `700 92px ${MONO}`; const a = d.alt.toFixed(d.alt < 100 ? 1 : 0); g.fillText(a, 24, 136); const w = g.measureText(a).width; g.fillStyle = '#9fb4c4'; g.font = `600 40px ${SANS}`; g.fillText('m', 34 + w, 136);
    const v = Math.abs(d.vs) < 0.05 ? 0 : d.vs; g.fillStyle = v > 0.2 ? '#ffb020' : v < -0.2 ? '#3fd0ff' : '#fff'; g.font = `700 64px ${MONO}`; g.fillText(`${v > 0 ? '+' : ''}${v.toFixed(1)}`, 24, 266); g.fillStyle = '#9fb4c4'; g.font = `600 30px ${SANS}`; g.fillText('m/s', 200, 266);
    const b = clamp(d.battery, 0, 1); g.fillStyle = '#12242f'; g.fillRect(452, 28, 34, 264); g.fillStyle = b < 0.2 ? '#ff5a4a' : '#5be38c'; g.fillRect(452, 28 + 264 * (1 - b), 34, 264 * b); g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = `700 34px ${MONO}`; g.fillText(`${Math.round(b * 100)}%`, 436, 292); this.lcd.t.needsUpdate = true;
  }
}
