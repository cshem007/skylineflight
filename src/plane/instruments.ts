import * as THREE from 'three';
import { FT, KT, LIMITS, type Airplane } from './physics';

// Working gauges. Faces are drawn once into one shared picture; needles are real geometry, so they stay sharp in a headset.
const CELL = 512, COLS = 4, ROWS = 4, TAU = Math.PI * 2, W = '#f4f6f4', FONT = '"Space Grotesk", system-ui, sans-serif';
type Draw = (g: CanvasRenderingContext2D) => void;
export const mach = (a: Airplane) => a.ias / KT;

const faces: Record<string, Draw> = {}, order = ['asi', 'ai', 'alt', 'tc', 'hi', 'vsi', 'rpm', 'fuel', 'oil', 'suction', 'card', 'clock'];
const tick = (g: CanvasRenderingContext2D, a: number, r0: number, r1: number, w: number, c = W) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1); g.stroke(); };
const num = (g: CanvasRenderingContext2D, s: string, a: number, r: number, size: number, c = W) => { g.fillStyle = c; g.font = `600 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, Math.sin(a) * r, -Math.cos(a) * r); };
const arc = (g: CanvasRenderingContext2D, a0: number, a1: number, r: number, w: number, c: string) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, a0 - Math.PI / 2, a1 - Math.PI / 2); g.stroke(); };
const label = (g: CanvasRenderingContext2D, s: string, y: number, size = 30, x = 0, c = W) => { g.fillStyle = c; g.font = `600 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };

/** Airspeed needle angle. The scale opens up in the range where it matters, as on the real dial. */
const ASI = [[0, 0], [40, 32], [60, 74], [80, 124], [100, 172], [120, 214], [140, 252], [160, 287], [180, 318], [200, 340]];
const asiA = (kt: number) => { for (let i = 1; i < ASI.length; i++) if (kt <= ASI[i][0]) { const [a, b] = [ASI[i - 1], ASI[i]]; return (b[1] * (kt - a[0]) + a[1] * (b[0] - kt)) / (b[0] - a[0]) * Math.PI / 180; } return 340 * Math.PI / 180; };
const vsiA = (fpm: number) => -Math.PI / 2 + THREE.MathUtils.clamp(fpm / 2000, -1.04, 1.04) * 2.95;
const rpmA = (r: number) => -2.2 + THREE.MathUtils.clamp(r, 0, 3500) / 3500 * 4.4;

faces.asi = g => {
  arc(g, asiA(LIMITS.vs), asiA(LIMITS.vno), 214, 18, '#2fbf5b'); arc(g, asiA(LIMITS.vno), asiA(LIMITS.vne), 214, 18, '#f1c232'); arc(g, asiA(LIMITS.vso), asiA(LIMITS.vfe), 194, 12, '#ffffff');
  for (let k = 40; k <= 200; k += 5) tick(g, asiA(k), k % 10 ? 206 : 188, 224, k % 10 ? 3 : 5); for (let k = 40; k <= 200; k += 20) num(g, String(k), asiA(k), 150, 42); tick(g, asiA(LIMITS.vne), 176, 228, 10, '#ff3b30'); label(g, 'AIRSPEED', -62, 26); label(g, 'KNOTS', 74, 26);
};
faces.ai = () => {};
faces.alt = g => { for (let i = 0; i < 50; i++) tick(g, i / 50 * TAU, i % 5 ? 206 : 188, 224, i % 5 ? 3 : 6); for (let i = 0; i < 10; i++) num(g, String(i), i / 10 * TAU, 156, 50); label(g, 'ALTITUDE', -70, 24); label(g, 'FEET', 76, 24); };
faces.tc = g => { for (const s of [-1, 1]) { tick(g, s * Math.PI / 2, 178, 222, 9); tick(g, s * (Math.PI / 2 + 0.36), 178, 222, 9); } label(g, 'L', 104, 34, -190); label(g, 'R', 104, 34, 190); label(g, 'TURN COORDINATOR', -120, 24); label(g, '2 MIN', 196, 24); g.fillStyle = '#d8d8c8'; g.beginPath(); g.roundRect(-116, 116, 232, 52, 26); g.fill(); g.fillStyle = '#111'; g.fillRect(-32, 116, 5, 52); g.fillRect(27, 116, 5, 52); };
faces.hi = () => {};
faces.vsi = g => { for (let f = -2000; f <= 2000; f += 100) tick(g, vsiA(f), f % 500 ? 208 : 186, 224, f % 500 ? 3 : 6); for (const f of [0, 500, 1000, 1500, 2000]) { num(g, String(f / 100), vsiA(f), 152, 40); if (f && f < 2000) num(g, String(f / 100), vsiA(-f), 152, 40); } label(g, 'UP', -62, 26, -60); label(g, 'DOWN', 66, 26, -46); label(g, '100 FT/MIN', 0, 24, 60); };
faces.rpm = g => { arc(g, rpmA(2100), rpmA(2700), 212, 18, '#2fbf5b'); for (let r = 0; r <= 3500; r += 100) tick(g, rpmA(r), r % 500 ? 206 : 186, 224, r % 500 ? 3 : 6); for (let r = 0; r <= 3500; r += 500) num(g, String(r / 100), rpmA(r), 150, 44); tick(g, rpmA(2700), 174, 228, 10, '#ff3b30'); label(g, 'RPM', 90, 32); label(g, '× 100', 126, 24); };
/** Twin gauges: two half-scales side by side. */
const twin = (g: CanvasRenderingContext2D, t: string, l: string, r: string, L: string[], R: string[], gl: [number, number], gr: [number, number]) => {
  label(g, t, -196, 30); label(g, l, 186, 26, -92); label(g, r, 186, 26, 92);
  for (const [s, names, gg] of [[-1, L, gl], [1, R, gr]] as const) { g.save(); g.translate(s * 40, 0); arc(g, s > 0 ? (1 - gg[1]) * 2 + 0.57 : -(1 - gg[0]) * 2 - 0.57, s > 0 ? (1 - gg[0]) * 2 + 0.57 : -(1 - gg[1]) * 2 - 0.57, 156, 14, '#2fbf5b'); names.forEach((n, i) => { const a = s * (0.57 + (1 - i / (names.length - 1)) * 2); tick(g, a, 146, 170, 5); num(g, n, a, 116, 26); }); g.restore(); }
};
faces.fuel = g => twin(g, 'FUEL', 'LEFT', 'RIGHT', ['E', '½', 'F'], ['E', '½', 'F'], [0.12, 1], [0.12, 1]);
faces.oil = g => twin(g, 'OIL', '°C', 'PSI', ['20', '70', '120'], ['0', '60', '120'], [0.3, 0.96], [0.42, 0.76]);
faces.suction = g => twin(g, 'VAC  AMP', 'IN HG', 'AMP', ['3', '5', '7'], ['−60', '0', '60'], [0.38, 0.62], [0.5, 0.7]);
faces.card = g => { for (let d = 0; d < 360; d += 5) tick(g, d / 360 * TAU, d % 10 ? 200 : 186, 216, d % 30 ? 3 : 6); for (let d = 0; d < 360; d += 30) { const a = d / 360 * TAU; g.save(); g.rotate(a); label(g, d % 90 ? String(d / 10) : 'NESW'[d / 90], -154, d % 90 ? 40 : 50, 0, d === 0 ? '#ffb020' : W); g.restore(); } };
faces.clock = g => { for (let i = 0; i < 60; i++) tick(g, i / 60 * TAU, i % 5 ? 208 : 186, 222, i % 5 ? 3 : 7); for (const h of [3, 6, 9, 12]) num(g, String(h), h / 12 * TAU, 148, 48); };

let atlas: THREE.CanvasTexture | null = null;
function atlasTex() {
  if (atlas) return atlas; const cv = document.createElement('canvas'); cv.width = CELL * COLS; cv.height = CELL * ROWS; const g = cv.getContext('2d')!;
  order.forEach((k, i) => { g.save(); g.translate((i % COLS + 0.5) * CELL, (Math.floor(i / COLS) + 0.5) * CELL); g.fillStyle = '#0b0c0d'; g.fillRect(-CELL / 2, -CELL / 2, CELL, CELL); faces[k](g); g.restore(); });
  atlas = new THREE.CanvasTexture(cv); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; return atlas;
}
const disc = (r: number, key?: string) => { const m = new THREE.CircleGeometry(r, 48); if (key) { const i = order.indexOf(key), uv = m.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % COLS) + 0.5 + (uv.getX(k) - 0.5) * 0.94) / COLS, 1 - (Math.floor(i / COLS) + 0.5 - (uv.getY(k) - 0.5) * 0.94) / ROWS); } return m; };
/** Flat needle pointing up, length l, pivot at the origin. */
function needleGeo(l: number, w: number, tail = 0.2) { const s = new THREE.Shape(); s.moveTo(-w, -l * tail); s.lineTo(w, -l * tail); s.lineTo(w * 0.8, l * 0.8); s.lineTo(0, l); s.lineTo(-w * 0.8, l * 0.8); return new THREE.ShapeGeometry(s); }

export interface Panel { group: THREE.Group; update(a: Airplane, dt: number, env: { qnh: number; bug: number }): void; light(k: number): void; knobs: { qnh: THREE.Object3D; bug: THREE.Object3D } }

/** The flight instruments and engine gauges, laid out on the panel plane (x right, y up, metres from the six-pack centre). */
export function buildInstruments(): Panel {
  const group = new THREE.Group(), R = 0.039, P = 0.092, lit: THREE.MeshBasicMaterial[] = [];
  const basic = (o: THREE.MeshBasicMaterialParameters) => { const m = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false, ...o }); m.userData.c = m.color.clone(); lit.push(m); return m; };
  const face = basic({ map: atlasTex() }), white = basic({ color: 0xf4f6f4 }), orange = basic({ color: 0xffa01e }), black = basic({ color: 0x0b0c0d }), rim = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.5, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.05, metalness: 0, depthWrite: false });
  const gauge = (key: string, x: number, y: number, r = R, bg = true) => { const g = new THREE.Group(); g.position.set(x, y, 0); if (bg) g.add(new THREE.Mesh(disc(r, key), face)); const t = new THREE.Mesh(new THREE.TorusGeometry(r * 1.04, r * 0.09, 10, 48), rim); t.position.z = 0.001; const gl = new THREE.Mesh(disc(r), glass); gl.position.z = 0.0052; gl.renderOrder = 3; g.add(t, gl); group.add(g); return g; };
  const needle = (g: THREE.Group, l: number, w = 0.0011, m: THREE.Material = white, z = 0.0025, x = 0) => { const n = new THREE.Mesh(needleGeo(l, w), m); n.position.set(x, 0, z); g.add(n); return n; };
  const hub = (g: THREE.Group, r = 0.0036, z = 0.0042, m: THREE.Material = black) => { const h = new THREE.Mesh(new THREE.CircleGeometry(r, 20), m); h.position.z = z; g.add(h); };
  // six-pack
  const asi = gauge('asi', -P, P / 2), nAsi = needle(asi, 0.032); hub(asi);
  const ai = gauge('ai', 0, P / 2, R, false), aiMat = new THREE.ShaderMaterial({ uniforms: { pitch: { value: 0 }, roll: { value: 0 }, k: { value: 1 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy / 0.039; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform float pitch, roll, k; float L(float d, float w){ float a = fwidth(d); return 1. - smoothstep(w - a, w + a, abs(d)); }
      void main(){ float c = cos(roll), s = -sin(roll); vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y); float r = length(p), y = q.y + pitch * 1.55, d = y / 1.55 * 57.29578;
        vec3 col = d > 0. ? mix(vec3(.16,.48,.86), vec3(.07,.27,.62), clamp(d / 40., 0., 1.)) : mix(vec3(.45,.28,.13), vec3(.25,.15,.08), clamp(-d / 40., 0., 1.));
        col = mix(col, vec3(1.), L(y, .012));
        for (int i = 1; i < 5; i++){ float a = float(i) * 5., w = i == 2 || i == 4 ? .26 : .13; for (int j = -1; j < 2; j += 2) col = mix(col, vec3(1.), L(y - float(j) * a * 1.55 / 57.29578, .009) * step(abs(q.x), w)); }
        if (r > .83){ float an = atan(q.x, q.y) * 57.29578; col = d > 0. ? vec3(.1,.34,.7) : vec3(.3,.18,.09); for (int i = 0; i < 5; i++){ float t = i == 0 ? 0. : i == 1 ? 10. : i == 2 ? 20. : i == 3 ? 30. : 60.; col = mix(col, vec3(1.), L(abs(an) - t, i == 0 || i == 3 ? 1.5 : .9)); } }
        if (p.y > .70 && p.y < .83 && abs(p.x) < (p.y - .70) * .55) col = vec3(1.,.63,.1);
        float bar = step(abs(p.y), .022) * step(.2, abs(p.x)) * step(abs(p.x), .56) + step(length(p), .035); col = mix(col, vec3(1.,.63,.1), min(bar, 1.));
        gl_FragColor = vec4(pow(col * k, vec3(1.)), 1.); #include <colorspace_fragment>
      }`.replace('gl_FragColor = vec4(pow(col * k, vec3(1.)), 1.); #include <colorspace_fragment>', 'gl_FragColor = vec4(col * k, 1.);') });
  ai.add(new THREE.Mesh(disc(R), aiMat));
  const alt = gauge('alt', P, P / 2), n10k = needle(alt, 0.034, 0.0006, white, 0.0022), n1k = needle(alt, 0.019, 0.0017, white, 0.0028), n100 = needle(alt, 0.031, 0.0011, white, 0.0034); hub(alt);
  const kc = document.createElement('canvas'); kc.width = 128; kc.height = 48; const kt = new THREE.CanvasTexture(kc); kt.colorSpace = THREE.SRGBColorSpace; const kw = new THREE.Mesh(new THREE.PlaneGeometry(0.0135, 0.0052), basic({ map: kt })); kw.position.set(0.0185, 0, 0.0008); alt.add(kw);
  const tc = gauge('tc', -P, -P / 2), plane = new THREE.Group(); { const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.054, 0.0022), white), b = new THREE.Mesh(new THREE.CircleGeometry(0.0036, 20), white), t = new THREE.Mesh(new THREE.PlaneGeometry(0.0016, 0.009), white); t.position.y = 0.006; plane.add(wing, b, t); plane.position.set(0, 0.002, 0.0025); tc.add(plane); }
  const ball = new THREE.Mesh(new THREE.CircleGeometry(0.0036, 24), black); ball.position.set(0, -0.0232, 0.0025); tc.add(ball);
  const hi = gauge('hi', 0, -P / 2, R, false), card = new THREE.Mesh(disc(R, 'card'), face); hi.add(card); { const s = new THREE.Shape(); s.moveTo(0, 0.017); s.lineTo(0.0022, 0.006); s.lineTo(0.015, -0.002); s.lineTo(0.015, -0.005); s.lineTo(0.002, -0.001); s.lineTo(0.0016, -0.010); s.lineTo(0.006, -0.014); s.lineTo(-0.006, -0.014); s.lineTo(-0.0016, -0.010); s.lineTo(-0.002, -0.001); s.lineTo(-0.015, -0.005); s.lineTo(-0.015, -0.002); s.lineTo(-0.0022, 0.006); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), orange); m.position.z = 0.003; hi.add(m); const lub = needle(hi, 0.004, 0.0016, orange, 0.003); lub.position.y = 0.0335; }
  const bug = new THREE.Group(), bm = new THREE.Mesh(new THREE.PlaneGeometry(0.006, 0.0035), basic({ color: 0xff5a3c })); bm.position.set(0, 0.0355, 0.0014); bug.add(bm); hi.add(bug);
  const vsi = gauge('vsi', P, -P / 2), nV = needle(vsi, 0.031); hub(vsi);
  // engine
  const tach = gauge('rpm', P * 2 + 0.004, -P / 2), nR = needle(tach, 0.031); hub(tach); const r2 = 0.026;
  const twinN = (key: string, x: number, y: number) => { const g = gauge(key, x, y, r2), k = r2 / R; return [needle(g, 0.0165 * k * 1.3, 0.0009, white, 0.0025, -0.0065 * k), needle(g, 0.0165 * k * 1.3, 0.0009, white, 0.0025, 0.0065 * k)]; };
  const fuel = twinN('fuel', -P * 2 + 0.012, P * 0.72), oil = twinN('oil', -P * 2 + 0.012, 0.004), vac = twinN('suction', -P * 2 + 0.012, -P * 0.64);
  const tw = (m: THREE.Mesh, side: number, k: number) => { m.rotation.z = -side * (0.57 + (1 - THREE.MathUtils.clamp(k, -0.03, 1.03)) * 2); };
  const knob = (x: number, y: number) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0066, 0.013, 14).rotateX(Math.PI / 2), rim); k.position.set(x, y, 0.007); group.add(k); return k; };
  const kq = knob(P - 0.036, P / 2 - 0.036), kb = knob(-0.036, -P / 2 - 0.036);
  // magnetic compass sits on the windscreen post; built by the airframe with this card
  let vs = 0, turn = 0, slip = 0, last = -1, hdg = 0, gyro = 0;
  return {
    group, knobs: { qnh: kq, bug: kb },
    light(k) { for (const m of lit) m.color.copy(m.userData.c as THREE.Color).multiplyScalar(k); aiMat.uniforms.k.value = k; },
    update(a, dt, env) {
      const e = a.euler, ft = (a.pos.y - 1.2) / FT + (env.qnh - 1013.25) * 27.3, f = (t: number) => 1 - Math.exp(-dt / t); void hdg;
      nAsi.rotation.z = -asiA(a.ias / KT); aiMat.uniforms.pitch.value = e.pitch; aiMat.uniforms.roll.value = e.roll;
      n100.rotation.z = -(ft % 1000) / 1000 * TAU; n1k.rotation.z = -(ft % 10000) / 10000 * TAU; n10k.rotation.z = -ft / 100000 * TAU;
      vs += (a.vel.y / FT * 60 - vs) * f(1.1); nV.rotation.z = -vsiA(vs);                                   // the real one lags too
      const rate = a.r * Math.cos(e.roll) + a.q * Math.sin(e.roll) + a.p * 0.18; turn += (rate - turn) * f(0.18); plane.rotation.z = -THREE.MathUtils.clamp(turn / 0.0524, -1.6, 1.6) * 0.36;
      slip += (THREE.MathUtils.clamp(-a.ny / Math.max(0.4, a.nz) * 7, -1, 1) - slip) * f(0.16); ball.position.x = slip * 0.0145; ball.position.y = -0.0232 + slip * slip * 0.0012;
      card.rotation.z = e.hdg; bug.rotation.z = e.hdg - env.bug; nR.rotation.z = -rpmA(a.rpm);
      gyro += ((a.running ? 1 : 0) - gyro) * f(4); const amp = a.running ? 0.58 : a.ctl.master ? 0.3 : 0.5;
      const fq = a.ctl.master ? a.fuel / 200 : 0; tw(fuel[0], -1, fq - 0.02); tw(fuel[1], 1, fq); tw(oil[0], -1, (a.oilT - 20) / 100); tw(oil[1], 1, a.oilP / 120); tw(vac[0], -1, gyro * 0.5); tw(vac[1], 1, amp);
      if (last !== env.qnh) { last = env.qnh; const g = kc.getContext('2d')!; g.fillStyle = '#e8e8dc'; g.fillRect(0, 0, 128, 48); g.fillStyle = '#111'; g.font = `700 38px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(env.qnh)), 64, 26); kt.needsUpdate = true; }
    }
  };
}
