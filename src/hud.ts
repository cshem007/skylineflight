import { MEDAL_COLOR, type Medal } from './logbook';
import type { Objective, Result } from './missions';

const LOCK = '#FF5A4D';
export interface Extras { objective?: Objective | null; target?: { x: number; y: number; on: boolean; dist: number; /** your gun has them */ lock?: boolean } | null; flash?: number; result?: Result | null; resultKey?: string; /** a place you just found */ card?: { title: string; text: string; foot: string } | null }

// One HUD renderer, drawn into a 2D canvas. On PC that canvas sits over the
// 3D view; in VR it is a texture on the goggles screen.

export interface HudState {
  hs: number; vs: number; alt: number; agl: number; home: number; heading: number;
  battery: number; flightTime: number; mode: string; modeName: string; manual: boolean;
  phase: string; roll: number; pitch: number; drone: string; input: string;
  warnings: string[]; banner: string | null; wind: number; signal: number; camTilt: number;
  extras?: Extras;
  voltage?: number; cellV?: number; fps?: number | null;
  menu?: Menu | null;
}

/** Pause / crash menu drawn over any HUD. */
export interface Menu { title: string; items: string[]; sel: number; hint: string; }
/** Item rectangles of the last drawn menu, as fractions of the canvas (for mouse clicks on PC). */
export const menuRects: { x: number; y: number; w: number; h: number }[] = [];
export function drawMenu(g: CanvasRenderingContext2D, w: number, h: number, m: Menu, boost = 1) {
  const k = h / 1080 * boost, cw = 760 * k, rowH = 96 * k, ch = (190 + m.items.length * 108) * k, x = (w - cw) / 2, y = (h - ch) / 2;
  g.save(); g.shadowBlur = 0; g.textAlign = 'left';
  g.fillStyle = 'rgba(2,4,6,.6)'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(8,16,24,.97)'; g.beginPath(); g.roundRect(x, y, cw, ch, 22 * k); g.fill();
  g.strokeStyle = 'rgba(63,208,255,.6)'; g.lineWidth = 3 * k; g.stroke();
  g.font = `700 ${34 * k}px ${MONO}`; g.fillStyle = '#3FD0FF'; g.textAlign = 'center'; g.fillText(m.title, w / 2, y + 62 * k);
  menuRects.length = 0;
  m.items.forEach((t, i) => {
    const ry = y + 100 * k + i * 108 * k, on = i === m.sel;
    g.fillStyle = on ? '#3FD0FF' : 'rgba(255,255,255,.08)'; g.beginPath(); g.roundRect(x + 36 * k, ry, cw - 72 * k, rowH, 16 * k); g.fill();
    g.font = `700 ${40 * k}px ${SANS}`; g.fillStyle = on ? '#04131c' : '#E8F0F6'; g.fillText(t, w / 2, ry + 62 * k);
    menuRects.push({ x: (x + 36 * k) / w, y: ry / h, w: (cw - 72 * k) / w, h: rowH / h });
  });
  g.font = `500 ${24 * k}px ${SANS}`; g.fillStyle = '#8FA3B5'; g.fillText(m.hint, w / 2, y + ch - 28 * k);
  g.restore();
}

const MONO = '"JetBrains Mono", ui-monospace, monospace', SANS = '"Space Grotesk", system-ui, sans-serif';
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** big = the screen in the headset: 31 px is 1 degree of view there, Meta's minimum for text. So no small letters, and less of them. */
export function drawHud(g: CanvasRenderingContext2D, W: number, H: number, s: HudState, big = false) {
  const u = H / 1080; // design units: 1920x1080
  g.clearRect(0, 0, W, H);
  g.save(); g.scale(u, u); const w = W / u, h = 1080;
  g.lineJoin = 'round'; g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 6;
  const T = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 700, font = MONO) => {
    g.font = `${weight} ${big ? Math.max(34, size) : size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y);
  };
  const cx = w / 2, cy = h / 2, dy = (n: number, b: number) => big ? b : n;

  // compass tape
  g.save(); g.beginPath(); g.rect(cx - 330, 20, 660, 60); g.clip();
  const pxDeg = 5.5;
  for (let d = Math.floor(s.heading - 70); d <= s.heading + 70; d++) {
    if (d % 5) continue; const x = cx + (d - s.heading) * pxDeg, dd = ((d % 360) + 360) % 360;
    g.fillStyle = '#fff'; g.fillRect(x - 1, 62, 2, dd % 15 ? 8 : 16);
    if (dd % 45 === 0) T(({ 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' } as Record<number, string>)[dd], x, 52, 24, dd === 0 ? '#FFB020' : '#fff', 'center');
    else if (dd % 15 === 0) T(String(dd), x, 50, 16, 'rgba(255,255,255,.75)', 'center', 500);
  }
  g.restore();
  g.fillStyle = '#3FD0FF'; g.beginPath(); g.moveTo(cx - 9, 92); g.lineTo(cx + 9, 92); g.lineTo(cx, 80); g.fill();
  T(`${Math.round(s.heading).toString().padStart(3, '0')}°`, cx, dy(124, 132), 24, '#fff', 'center');

  // attitude: horizon bar relative to the camera, plus centre reticle
  g.save(); g.translate(cx, cy); g.rotate(s.roll); g.translate(0, s.pitch * 600);
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(-300, 0); g.lineTo(-90, 0); g.moveTo(90, 0); g.lineTo(300, 0); g.stroke();
  g.restore();
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 18, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(cx - 46, cy); g.lineTo(cx - 24, cy); g.moveTo(cx + 24, cy); g.lineTo(cx + 46, cy); g.stroke();

  // left: speed
  T('H.S', 300, cy - 70, 22, 'rgba(255,255,255,.8)', 'left', 500);
  T(s.hs.toFixed(1), 300, cy - 10, 64);
  T(big ? `${Math.round(s.hs * 3.6)} km/h` : `m/s · ${Math.round(s.hs * 3.6)} km/h`, 300, cy + dy(22, 36), 20, 'rgba(255,255,255,.8)', 'left', 500);
  T('V.S', 300, cy + dy(78, 98), 22, 'rgba(255,255,255,.8)', 'left', 500);
  T(`${s.vs >= 0 ? '+' : ''}${s.vs.toFixed(1)}`, 300, cy + dy(118, 144), 38);

  // right: altitude + home
  T('ALT', w - 300, cy - 70, 22, 'rgba(255,255,255,.8)', 'right', 500);
  T(s.alt.toFixed(1), w - 300, cy - 10, 64, s.warnings.includes('ALTITUDE LIMIT') ? '#FFB020' : '#fff', 'right');
  T(`m · AGL ${s.agl.toFixed(1)}`, w - 300, cy + dy(22, 36), 20, 'rgba(255,255,255,.8)', 'right', 500);
  T('HOME', w - 300, cy + dy(78, 98), 22, 'rgba(255,255,255,.8)', 'right', 500);
  T(`${Math.round(s.home)} m`, w - 300, cy + dy(118, 144), 38, '#fff', 'right');

  // top-left status
  g.shadowBlur = 0; g.fillStyle = s.manual ? '#FF5A4E' : '#FFB020'; g.beginPath(); g.roundRect(40, 30, 54, 40, 6); g.fill();
  T(s.mode, 67, 60, 26, '#05080C', 'center'); g.shadowBlur = 6;
  T(s.modeName.toUpperCase(), 108, dy(58, 62), 20, '#fff', 'left', 600);
  const bars = Math.round(s.signal * 5); for (let i = 0; i < 5; i++) { g.fillStyle = i < bars ? '#fff' : 'rgba(255,255,255,.25)'; g.fillRect(260 + i * 10, 62 - i * 6 - 8, 6, i * 6 + 8); }
  if (!big) T('GPS 18', 330, 60, 20, '#fff', 'left', 600);
  T(`WIND ${s.wind.toFixed(1)}`, dy(440, 336), dy(60, 62), 20, s.wind > 8 ? '#FFB020' : '#fff', 'left', 600);
  if (!big) T(`${s.drone} · ${s.input}`, 40, 100, 18, 'rgba(255,255,255,.75)', 'left', 500);

  // top-right clock (every screen shows real time/date)
  const now = new Date();
  T(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: big ? undefined : '2-digit' }), w - 40, 62, 30, '#fff', 'right');
  T(now.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short', year: big ? undefined : 'numeric' }), w - 40, dy(92, 104), 18, 'rgba(255,255,255,.8)', 'right', 500);

  // bottom-left battery + time
  const bc = s.battery > 0.3 ? '#5BE38C' : s.battery > 0.15 ? '#FFB020' : '#FF5A4E';
  T('BATTERY', 40, h - 112, 20, 'rgba(255,255,255,.8)', 'left', 500);
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(40, h - 96, 160, 26); g.fillStyle = '#fff'; g.fillRect(200, h - 89, 6, 12);
  g.fillStyle = bc; g.fillRect(44, h - 92, 152 * s.battery, 18);
  T(`${Math.round(s.battery * 100)}%`, 220, h - 74, 30, bc);
  if (s.voltage !== undefined) T(big ? `${s.voltage.toFixed(1)} V` : `${s.voltage.toFixed(1)} V · ${(s.cellV ?? 0).toFixed(2)} V/cell`, dy(318, 330), h - 74, 20, (s.cellV ?? 4) < 3.5 ? '#FFB020' : 'rgba(255,255,255,.85)', 'left', 600);
  if (s.fps) T(`${Math.round(s.fps)} FPS`, w - 40, dy(124, 146), 18, s.fps < 60 ? '#FFB020' : '#5BE38C', 'right', 600);
  T(`FLIGHT ${fmt(s.flightTime)}`, 40, h - 36, 22, '#fff', 'left', 600);
  T(`CAM ${s.camTilt >= 0 ? '+' : ''}${Math.round(s.camTilt)}°`, dy(250, 330), h - 36, 22, 'rgba(255,255,255,.8)', 'left', 600);

  // warnings + banner
  s.warnings.forEach((wn, i) => {
    g.shadowBlur = 0; g.font = `700 ${dy(24, 34)}px ${MONO}`; const tw = g.measureText(wn).width + 40, st = dy(48, 64);
    g.fillStyle = wn === 'LOW BATTERY' || wn === 'CRASHED' || wn.startsWith('HIT A') ? 'rgba(255,90,78,.9)' : 'rgba(255,176,32,.92)';
    g.beginPath(); g.roundRect(cx - tw / 2, 150 + i * st, tw, dy(38, 52), 8); g.fill(); T(wn, cx, dy(178, 188) + i * st, 24, '#05080C', 'center');
  });
  g.shadowBlur = 6;
  if (s.banner) {
    g.shadowBlur = 0; g.fillStyle = 'rgba(4,8,12,.72)'; g.font = `600 ${dy(28, 34)}px ${SANS}`; const tw = Math.max(520, g.measureText(s.banner).width + 60);
    g.beginPath(); g.roundRect(cx - tw / 2, h - 170, tw, 64, 12); g.fill(); g.strokeStyle = 'rgba(63,208,255,.6)'; g.lineWidth = 2; g.stroke();
    T(s.banner, cx, h - 128, 28, '#fff', 'center', 600, SANS);
  }
  if (s.extras) drawExtras(g, w, h, s.extras, 40, 132, big);
  if (s.menu) drawMenu(g, w, h, s.menu, big ? Math.min(1.4, 1040 / (190 + s.menu.items.length * 108)) : 1);
  g.restore();
}

/** Mission objective box, target pointer, camera flash and results card. Coordinates in 1080p design units. */
function drawExtras(g: CanvasRenderingContext2D, w: number, h: number, e: Extras, ox: number, oy: number, big = false) {
  const T = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 700, font = MONO) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  g.save(); g.shadowBlur = 0;
  if (e.objective && !e.result) {
    const o = e.objective; g.font = `600 22px ${SANS}`; const bw = Math.max(320, g.measureText(o.detail).width + 40), q = big ? Math.min(1.55, 700 / bw) : 1; g.save(); g.translate(ox, oy); g.scale(q, q); ox = oy = 0;
    g.fillStyle = 'rgba(4,8,12,.62)'; g.beginPath(); g.roundRect(ox, oy, bw, o.progress !== undefined ? 92 : 78, 10); g.fill();
    g.fillStyle = '#FFB020'; g.fillRect(ox, oy + 10, 4, 58);
    T(o.title, ox + 18, oy + 34, 22, '#FFB020'); T(o.detail, ox + 18, oy + 64, 22, '#fff', 'left', 600, SANS);
    if (o.progress !== undefined) { g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(ox + 18, oy + 76, bw - 36, 6); g.fillStyle = '#3FD0FF'; g.fillRect(ox + 18, oy + 76, (bw - 36) * Math.min(1, Math.max(0, o.progress)), 6); }
    g.restore();
  }
  if (e.target && !e.result) {
    const t = e.target, x = t.x * w, y = t.y * h;
    const C = t.lock ? LOCK : '#FFB020'; g.strokeStyle = C; g.lineWidth = t.lock ? 5 : 3; g.fillStyle = C;
    if (t.lock) g.strokeRect(x - 30, y - 30, 60, 60);
    if (t.on) { g.beginPath(); g.moveTo(x, y - 18); g.lineTo(x + 18, y); g.lineTo(x, y + 18); g.lineTo(x - 18, y); g.closePath(); g.stroke(); T(`${Math.round(t.dist)} m`, x, y + (big ? 56 : 44), big ? 34 : 20, C, 'center'); }
    else { const ex = Math.min(w - 70, Math.max(70, x)), ey = Math.min(h - 70, Math.max(150, y)), a = Math.atan2(y - h / 2, x - w / 2); g.save(); g.translate(ex, ey); g.rotate(a); g.beginPath(); g.moveTo(22, 0); g.lineTo(-12, -15); g.lineTo(-12, 15); g.fill(); g.restore(); }
  }
  if (e.flash) { g.fillStyle = `rgba(255,255,255,${0.7 * e.flash})`; g.fillRect(0, 0, w, h); }
  if (e.card && !e.result) drawCard(g, w, 170, big ? 1120 : 780, big ? 1.45 : 1, e.card);
  if (e.result) drawResult(g, w, h, e.result, e.resultKey ?? 'Enter', big);
  g.restore();
}

/** A place you found: name, one fact, stamp. y = its top edge, k = size of the letters. */
function drawCard(g: CanvasRenderingContext2D, w: number, y: number, cw: number, k: number, c: NonNullable<Extras['card']>) {
  g.save(); g.shadowBlur = 0; g.textAlign = 'left'; const p = 26 * k, x = (w - cw) / 2, a = tipLines(g, c.title, cw - 2 * p, `700 ${32 * k}px ${SANS}`), b = tipLines(g, c.text, cw - 2 * p, `500 ${26 * k}px ${SANS}`), f = tipLines(g, c.foot, cw - 2 * p, `600 ${21 * k}px ${SANS}`);
  g.fillStyle = 'rgba(6,14,21,.92)'; g.beginPath(); g.roundRect(x, y, cw, 2 * p + (a.length * 38 + b.length * 33 + f.length * 27 + 2) * k, 16 * k); g.fill(); let q = y + p + 26 * k;
  for (const [l, size, wt, col, step] of [[a, 32, 700, '#fff', 38], [b, 26, 500, '#dfe8ee', 33], [f, 21, 600, '#FFB020', 27]] as const) { g.font = `${wt} ${size * k}px ${SANS}`; g.fillStyle = col; for (const t of l) { g.fillText(t, x + p, q); q += step * k; } }
  g.restore();
}
/** Medal disc with ribbon. */
function drawMedal(g: CanvasRenderingContext2D, x: number, y: number, r: number, m: Medal) {
  g.save(); g.shadowBlur = 0; g.fillStyle = '#2B7FB8'; g.beginPath(); g.moveTo(x - r * 0.75, y - r * 1.9); g.lineTo(x - r * 0.1, y - r * 1.9); g.lineTo(x + r * 0.35, y - r * 0.5); g.lineTo(x - r * 0.25, y - r * 0.5); g.fill();
  g.fillStyle = '#3FD0FF'; g.beginPath(); g.moveTo(x + r * 0.75, y - r * 1.9); g.lineTo(x + r * 0.1, y - r * 1.9); g.lineTo(x - r * 0.35, y - r * 0.5); g.lineTo(x + r * 0.25, y - r * 0.5); g.fill();
  g.fillStyle = MEDAL_COLOR[m]; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = r * 0.12; g.beginPath(); g.arc(x, y, r * 0.74, 0, 7); g.stroke();
  g.fillStyle = 'rgba(0,0,0,.6)'; g.textAlign = 'center'; g.font = `700 ${r * 0.9}px ${MONO}`; g.fillText(m === 'gold' ? '1' : m === 'silver' ? '2' : '3', x, y + r * 0.33); g.restore();
}

/** The coach's sentence, in lines that fit. */
function tipLines(g: CanvasRenderingContext2D, t: string | undefined, w: number, font: string) { const l: string[] = []; if (!t) return l; g.font = font; for (const q of t.split(' ')) { const n = l.length ? `${l[l.length - 1]} ${q}` : q; if (l.length && g.measureText(n).width <= w) l[l.length - 1] = n; else l.push(q); } return l; }
function drawResult(g: CanvasRenderingContext2D, w: number, h: number, r: Result, key: string, big = false) {
  const T = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 700, font = MONO) => { g.font = `${weight} ${big ? Math.max(24, size) : size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  g.fillStyle = 'rgba(2,4,6,.55)'; g.fillRect(0, 0, w, h);
  const cw = 760, tip = tipLines(g, r.tip, cw - 80, `500 25px ${SANS}`), ty = 160 + r.rows.length * 48, ch = 220 + r.rows.length * 48 + (tip.length ? tip.length * 34 + 14 : 0), x = (w - cw) / 2, y = (h - ch) / 2;
  if (big) { const q = Math.min(1.42, 1020 / ch); g.translate(w / 2 * (1 - q), h / 2 * (1 - q)); g.scale(q, q); }
  g.fillStyle = 'rgba(8,16,24,.96)'; g.beginPath(); g.roundRect(x, y, cw, ch, 20); g.fill();
  g.strokeStyle = r.success ? 'rgba(91,227,140,.7)' : 'rgba(255,90,78,.7)'; g.lineWidth = 3; g.stroke();
  T(r.head ?? (r.success ? 'MISSION COMPLETE' : 'MISSION OVER'), x + 40, y + 52, 20, r.success ? '#5BE38C' : '#FF7A70');
  T(r.title, x + 40, y + 104, 44, '#fff', 'left', 700, SANS);
  if (r.success) { T(r.newBest ? 'NEW BEST' : r.best !== null ? `best ${r.best}` : '', r.medal ? x + cw - 130 : x + cw - 40, y + 52, 20, r.newBest ? '#FFB020' : '#8FA3B5', 'right'); }
  r.rows.forEach(([k, v], i) => { const yy = y + 160 + i * 48; T(k, x + 40, yy, 24, '#8FA3B5', 'left', 500, SANS); T(v, x + cw - 40, yy, 26, '#fff', 'right'); });
  tip.forEach((t, i) => T(t, x + 40, y + ty + 6 + i * 34, 25, '#FFD48A', 'left', 500, SANS));
  if (r.medal) { drawMedal(g, x + cw - 78, y + 92, 28, r.medal); }
  if (r.xp) T(`+${r.xp} XP`, r.medal ? x + cw - 130 : x + cw - 40, y + 104, 24, '#3FD0FF', 'right');
  T(key, w / 2, y + ch - 28, 22, '#FFB020', 'center', 600);
}

export interface LosState {
  visible: boolean; reason: string | null; lostFor: number; dist: number; alt: number; hs: number; battery: number;
  marker: { x: number; y: number; on: boolean } | null; pip: { x: number; y: number; w: number; h: number } | null;
  mode: string; warnings: string[]; banner: string | null; range: number;
  extras?: Extras; menu?: Menu | null;
}

/** Line-of-sight overlay (PC): sight status, drone marker, frame around the remote's screen. */
export function drawLosHud(g: CanvasRenderingContext2D, W: number, H: number, s: LosState, phone = 0) {
  if (phone) { drawTouchLos(g, W, H, phone, s); return; }
  const u = H / 1080; g.clearRect(0, 0, W, H); g.save(); g.scale(u, u);
  const w = W / u, h = 1080, cx = w / 2;
  const T = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 700, font = MONO) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 6;

  // sight status pill + meter (how close to the edge of visual range)
  const ok = s.visible, label = ok ? `DRONE IN SIGHT · ${Math.round(s.dist)} m` : `LINE OF SIGHT LOST · ${s.reason}`;
  g.shadowBlur = 0; g.font = `700 26px ${MONO}`; const tw = g.measureText(label).width + 48;
  g.fillStyle = ok ? 'rgba(91,227,140,.92)' : 'rgba(255,90,78,.94)'; g.beginPath(); g.roundRect(cx - tw / 2, 28, tw, 46, 10); g.fill();
  T(label, cx, 61, 26, '#05080C', 'center');
  const frac = Math.min(1, s.dist / s.range);
  g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.roundRect(cx - 220, 86, 440, 8, 4); g.fill();
  g.fillStyle = frac > 0.8 ? '#FFB020' : ok ? '#5BE38C' : '#FF5A4E'; g.beginPath(); g.roundRect(cx - 220, 86, 440 * frac, 8, 4); g.fill();
  T(`visual range ${s.range} m`, cx + 220, 116, 16, 'rgba(255,255,255,.8)', 'right', 500);
  if (!ok) T(`${s.lostFor.toFixed(1)} s`, cx - 220, 116, 16, '#FF8A80', 'left', 600);
  g.shadowBlur = 6;

  // drone marker
  if (s.marker) {
    const { x, y, on } = s.marker, mx = x / u, my = y / u;
    g.strokeStyle = ok ? 'rgba(91,227,140,.95)' : 'rgba(255,90,78,.95)'; g.lineWidth = 2.5;
    if (on) { g.beginPath(); g.arc(mx, my, 26, 0, Math.PI * 2); g.stroke(); T(`${Math.round(s.dist)} m · ${Math.round(s.alt)} m up`, mx + 34, my + 6, 18, '#fff', 'left', 600); }
    else { // off-screen: arrow at the edge
      const ex = Math.min(w - 60, Math.max(60, mx)), ey = Math.min(h - 60, Math.max(140, my)), a = Math.atan2(my - h / 2, mx - w / 2);
      g.save(); g.translate(ex, ey); g.rotate(a); g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(18, 0); g.lineTo(-12, -12); g.lineTo(-12, 12); g.fill(); g.restore();
    }
  }

  // remote screen frame + telemetry
  if (s.pip) {
    const p = { x: s.pip.x / u, y: s.pip.y / u, w: s.pip.w / u, h: s.pip.h / u };
    g.shadowBlur = 0; g.strokeStyle = '#0E1013'; g.lineWidth = 14; g.beginPath(); g.roundRect(p.x - 7, p.y - 7, p.w + 14, p.h + 14, 14); g.stroke();
    g.strokeStyle = 'rgba(63,208,255,.5)'; g.lineWidth = 2; g.beginPath(); g.roundRect(p.x - 14, p.y - 14, p.w + 28, p.h + 28, 18); g.stroke();
    g.shadowBlur = 6;
    T(s.mode, p.x + 10, p.y + 28, 20, '#FFB020'); T(`ALT ${s.alt.toFixed(0)} m`, p.x + 10, p.y + p.h - 12, 18);
    T(`${s.hs.toFixed(1)} m/s`, p.x + p.w / 2, p.y + p.h - 12, 18, '#fff', 'center'); T(`${Math.round(s.battery * 100)} %`, p.x + p.w - 10, p.y + p.h - 12, 18, s.battery > 0.3 ? '#5BE38C' : '#FF5A4E', 'right');
  }

  const now = new Date();
  T(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }), w - 40, 62, 30, '#fff', 'right');
  T(now.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }), w - 40, 92, 18, 'rgba(255,255,255,.85)', 'right', 500);
  s.warnings.forEach((wn, i) => { g.shadowBlur = 0; g.font = `700 22px ${MONO}`; const ww = g.measureText(wn).width + 36; g.fillStyle = 'rgba(255,176,32,.92)'; g.beginPath(); g.roundRect(40, 40 + i * 44, ww, 36, 8); g.fill(); T(wn, 58, 66 + i * 44, 22, '#05080C'); });
  if (s.banner) { g.shadowBlur = 0; g.fillStyle = 'rgba(4,8,12,.75)'; g.font = `600 26px ${SANS}`; const bw = g.measureText(s.banner).width + 60; g.beginPath(); g.roundRect(cx - bw / 2, 140, bw, 58, 12); g.fill(); T(s.banner, cx, 178, 26, '#fff', 'center', 600, SANS); }
  if (s.extras) drawExtras(g, w, h, s.extras, 40, 40 + s.warnings.length * 44 + 8);
  if (s.menu) drawMenu(g, w, h, s.menu);
  g.restore();
}

/** Compact HUD for the small screen on the virtual remote (VR line of sight).
 *  Drawn on a 960x540 canvas that is seen from ~40 cm away on a screen about 20 cm wide, so it has few items,
 *  large numbers, and a dark outline on every glyph. Text is never smaller than 22 canvas px. */
export function drawRemoteHud(g: CanvasRenderingContext2D, W: number, H: number, s: HudState) {
  const k = H / 540; g.clearRect(0, 0, W, H); g.save(); g.scale(k, k);
  const w = W / k, h = 540, cx = w / 2;
  const T = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 700, font = MONO) => {
    g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.lineJoin = 'round';
    g.lineWidth = Math.max(5, size / 6); g.strokeStyle = 'rgba(0,0,0,.9)'; g.strokeText(t, x, y);
    g.fillStyle = color; g.fillText(t, x, y);
  };
  const e = s.extras;
  // results card: shown alone over the dimmed video
  if (e?.result) {
    const r = e.result, rows = r.rows.slice(0, h < 700 ? 5 : 8), cw = 760, tip = tipLines(g, r.tip, cw - 64, `500 28px ${SANS}`), ch = 170 + rows.length * 48 + 56 + (tip.length ? tip.length * 36 + 10 : 0), x = (w - cw) / 2, y = Math.max(10, (h - ch) / 2);
    g.fillStyle = 'rgba(2,4,6,.6)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(8,16,24,.97)'; g.beginPath(); g.roundRect(x, y, cw, ch, 18); g.fill();
    g.strokeStyle = r.success ? 'rgba(91,227,140,.8)' : 'rgba(255,90,78,.8)'; g.lineWidth = 4; g.stroke();
    T(r.head ?? (r.success ? 'MISSION COMPLETE' : 'MISSION OVER'), x + 32, y + 46, 26, r.success ? '#5BE38C' : '#FF7A70');
    if (r.success && r.newBest) T('NEW BEST', x + cw - 32, y + 46, 26, '#FFB020', 'right');
    T(r.title, x + 32, y + 110, 48, '#fff', 'left', 700, SANS);
    rows.forEach(([a, b], i) => { const yy = y + 168 + i * 48; T(a, x + 32, yy, 30, '#9FB0BF', 'left', 500, SANS); T(b, x + cw - 32, yy, 34, '#fff', 'right'); });
    tip.forEach((t, i) => T(t, x + 32, y + 172 + rows.length * 48 + i * 36, 28, '#FFD48A', 'left', 500, SANS));
    if (r.medal) drawMedal(g, x + cw - 70, y + 74, 26, r.medal);
    T(e.resultKey ?? '', cx, y + ch - 22, 28, '#FFB020', 'center', 600);
    g.restore(); return;
  }
  const pill = (text: string, y: number, bg: string, fg = '#05080C') => {
    g.font = `700 30px ${MONO}`; const tw = g.measureText(text).width + 44;
    g.fillStyle = bg; g.beginPath(); g.roundRect(cx - tw / 2, y, tw, 46, 12); g.fill(); T(text, cx, y + 34, 30, fg, 'center');
    g.lineWidth = 0;
  };

  // top: flight mode (left) and real time + date (right)
  g.fillStyle = s.manual ? '#FF5A4E' : '#FFB020'; g.beginPath(); g.roundRect(16, 14, 56, 46, 8); g.fill();
  g.font = `700 32px ${MONO}`; g.fillStyle = '#05080C'; g.textAlign = 'center'; g.fillText(s.mode, 44, 48);
  T(s.modeName.toUpperCase(), 84, 48, 26, '#fff', 'left', 600);
  const now = new Date();
  T(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), w - 16, 42, 36, '#fff', 'right');
  T(now.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' }), w - 16, 70, 24, 'rgba(255,255,255,.9)', 'right', 500);

  // mission objective
  if (e?.objective && !e.result) {
    const o = e.objective; g.font = `600 26px ${SANS}`; const bw = Math.min(560, Math.max(300, g.measureText(o.detail).width + 36));
    g.fillStyle = 'rgba(4,8,12,.7)'; g.beginPath(); g.roundRect(16, 78, bw, o.progress !== undefined ? 96 : 84, 10); g.fill();
    g.fillStyle = '#FFB020'; g.fillRect(16, 88, 4, 62);
    T(o.title, 32, 110, 26, '#FFB020'); T(o.detail, 32, 142, 26, '#fff', 'left', 600, SANS);
    if (o.progress !== undefined) { g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(32, 154, bw - 32, 8); g.fillStyle = '#3FD0FF'; g.fillRect(32, 154, (bw - 32) * Math.min(1, Math.max(0, o.progress)), 8); }
  }

  // centre: reticle, and the next target
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, h / 2 - 30, 14, 0, Math.PI * 2); g.stroke();
  if (e?.target && !e.result) {
    const t = e.target, x = t.x * w, y = t.y * h; const C = t.lock ? LOCK : '#FFB020'; g.strokeStyle = C; g.fillStyle = C; g.lineWidth = t.lock ? 6 : 4; if (t.lock) g.strokeRect(x - 38, y - 38, 76, 76);
    if (t.on) { g.beginPath(); g.moveTo(x, y - 24); g.lineTo(x + 24, y); g.lineTo(x, y + 24); g.lineTo(x - 24, y); g.closePath(); g.stroke(); T(`${Math.round(t.dist)} m`, x, y + (t.lock ? 72 : 56), 28, C, 'center'); }
    else { const ex = Math.min(w - 50, Math.max(50, x)), ey = Math.min(380, Math.max(190, y)), a = Math.atan2(y - h / 2, x - w / 2); g.save(); g.translate(ex, ey); g.rotate(a); g.beginPath(); g.moveTo(26, 0); g.lineTo(-14, -18); g.lineTo(-14, 18); g.fill(); g.restore(); }
  }

  // alerts and prompts above the metrics bar
  const alerts = [...s.warnings].sort((a, b) => Number(/CRASH|LOW BATTERY|VOLTAGE/.test(b)) - Number(/CRASH|LOW BATTERY|VOLTAGE/.test(a))).slice(0, 2);
  let ay = 342 - (s.banner ? 54 : 0) - (alerts.length - 1) * 54;
  if (!e?.result) {
    for (const wn of alerts) { pill(wn, ay, /CRASH|LOW BATTERY|VOLTAGE/.test(wn) ? 'rgba(255,90,78,.95)' : 'rgba(255,176,32,.95)'); ay += 54; }
    if (s.banner) pill(s.banner, 342, 'rgba(10,22,32,.92)', '#fff');
  }

  // bottom bar: the four numbers you need while flying
  g.fillStyle = 'rgba(2,6,10,.62)'; g.fillRect(0, 408, w, 132);
  const bc = s.battery > 0.3 ? '#5BE38C' : s.battery > 0.15 ? '#FFB020' : '#FF5A4E';
  const cols: [string, string, string][] = [
    ['ALT  m', s.alt.toFixed(0), s.warnings.includes('ALTITUDE LIMIT') ? '#FFB020' : '#fff'],
    ['SPEED  m/s', s.hs.toFixed(1), '#fff'],
    ['HOME  m', String(Math.round(s.home)), '#fff'],
    ['BATTERY  %', String(Math.round(s.battery * 100)), bc]
  ];
  cols.forEach(([label, value, color], i) => { const x = w * (0.125 + 0.25 * i); T(label, x, 442, 24, '#B8C8D6', 'center', 600); T(value, x, 508, 62, color, 'center'); });

  if (e?.card) drawCard(g, w, 84, 760, 1.05, e.card);
  if (e?.flash) { g.fillStyle = `rgba(255,255,255,${0.7 * e.flash})`; g.fillRect(0, 0, w, h); }

  if (s.menu) drawMenu(g, w, h, s.menu, 1.5);
  g.restore();
}

/* ---------- phone: few numbers, readable at arm's length, clear of the thumbs. Units are CSS pixels. ---------- */
const OUT = 'rgba(0,0,0,.85)';
function phoneText(g: CanvasRenderingContext2D) {
  return (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 700, font = MONO) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.shadowColor = OUT; g.shadowBlur = 5; g.fillText(t, x, y); g.shadowBlur = 0; };
}
function phonePill(g: CanvasRenderingContext2D, t: string, cx: number, y: number, bg: string, ink: string, w: number) {
  let z = 14; g.font = `600 ${z}px ${SANS}`; let tw = g.measureText(t).width; if (tw > w - 40) { z = Math.max(11, z * (w - 40) / tw); g.font = `600 ${z}px ${SANS}`; tw = g.measureText(t).width; }
  g.shadowBlur = 0; g.fillStyle = bg; g.beginPath(); g.roundRect(cx - tw / 2 - 12, y, tw + 24, 26, 8); g.fill(); g.fillStyle = ink; g.textAlign = 'center'; g.fillText(t, cx, y + 18);
}
/** Four numbers in a row under the top buttons, then objective, warnings and messages. Returns the free y below them. */
function phoneTop(g: CanvasRenderingContext2D, w: number, h: number, n: [string, string, string?][], e: Extras | undefined, warnings: string[], banner: string | null) {
  const T = phoneText(g), tall = h > w, cx = w / 2, y0 = tall ? 70 : 10, sp = tall ? w / (n.length + 0.4) : Math.min(82, (w - 400) / n.length), mid = tall ? cx : Math.min(cx - 46, w - 354 - sp * 1.5);
  n.forEach(([k, v, c], i) => { const x = mid + (i - (n.length - 1) / 2) * sp; T(v, x, y0 + 20, 19, c ?? '#fff', 'center'); T(k, x, y0 + 35, 11, 'rgba(255,255,255,.9)', 'center', 500, SANS); });
  let y = y0 + 48; const o = e?.objective;
  if (o && !e?.result) { phonePill(g, `${o.title.charAt(0)}${o.title.slice(1).toLowerCase()}: ${o.detail}`, cx, y, 'rgba(4,8,12,.72)', '#ffd27a', w); if (o.progress !== undefined) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(cx - 90, y + 29, 180, 3); g.fillStyle = '#3FD0FF'; g.fillRect(cx - 90, y + 29, 180 * Math.min(1, Math.max(0, o.progress)), 3); } y += 36; }
  for (const q of warnings.slice(0, 2)) { phonePill(g, q.charAt(0) + q.slice(1).toLowerCase(), cx, y, q === 'LOW BATTERY' || q === 'CRASHED' || q.startsWith('HIT A') ? '#ff5a4e' : '#ffb020', '#05080c', w); y += 31; }
  if (banner) { phonePill(g, banner, cx, y, 'rgba(4,8,12,.8)', '#fff', w); y += 31; } if (e?.card && !e.result) drawCard(g, w, y, Math.min(w - 32, tall ? 420 : 380), 0.56, e.card); return y;
}
function phoneTarget(g: CanvasRenderingContext2D, w: number, h: number, e: Extras | undefined) {
  const t = e?.target; if (!t || e?.result) return; const T = phoneText(g), x = t.x * w, y = t.y * h; const C = t.lock ? LOCK : '#FFB020'; g.strokeStyle = g.fillStyle = C; g.lineWidth = t.lock ? 3.5 : 2.5; if (t.lock) g.strokeRect(x - 20, y - 20, 40, 40);
  if (t.on) { g.beginPath(); g.moveTo(x, y - 12); g.lineTo(x + 12, y); g.lineTo(x, y + 12); g.lineTo(x - 12, y); g.closePath(); g.stroke(); T(`${Math.round(t.dist)} m`, x, y + (t.lock ? 38 : 30), 13, C, 'center'); }
  else { const ex = Math.min(w - 34, Math.max(34, x)), ey = Math.min(h * (h > w ? 0.6 : 0.5), Math.max(h > w ? 190 : 110, y)), a = Math.atan2(y - h / 2, x - w / 2); g.save(); g.translate(ex, ey); g.rotate(a); g.shadowColor = OUT; g.shadowBlur = 5; g.beginPath(); g.moveTo(16, 0); g.lineTo(-9, -11); g.lineTo(-9, 11); g.fill(); g.restore(); T(`${Math.round(t.dist)} m`, ex, ey + 30, 13, '#FFB020', 'center'); }
}
export function drawTouchHud(g: CanvasRenderingContext2D, W: number, H: number, dpr: number, s: HudState) {
  g.clearRect(0, 0, W, H); g.save(); g.scale(dpr, dpr); const w = W / dpr, h = H / dpr, cx = w / 2, cy = h / 2;
  g.shadowColor = OUT; g.shadowBlur = 4; g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5;
  g.save(); g.translate(cx, cy); g.rotate(s.roll); g.translate(0, s.pitch * h * 600 / 1080); g.beginPath(); g.moveTo(-92, 0); g.lineTo(-30, 0); g.moveTo(30, 0); g.lineTo(92, 0); g.stroke(); g.restore();
  g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.stroke(); g.shadowBlur = 0;
  phoneTarget(g, w, h, s.extras);
  const n: [string, string, string?][] = [['km/h', String(Math.round(s.hs * 3.6))], ['m high', String(Math.round(s.alt) || 0), s.warnings.includes('ALTITUDE LIMIT') ? '#FFB020' : undefined], ['m to home', String(Math.round(s.home))], ['battery', `${Math.round(s.battery * 100)}%`, s.battery > 0.3 ? '#7CF0A6' : s.battery > 0.15 ? '#FFB020' : '#FF8A80']];
  phoneTop(g, w, h, n, s.extras, s.warnings, s.banner);
  if (s.extras?.flash) { g.fillStyle = `rgba(255,255,255,${0.7 * s.extras.flash})`; g.fillRect(0, 0, w, h); }
  g.restore();
}
function drawTouchLos(g: CanvasRenderingContext2D, W: number, H: number, dpr: number, s: LosState) {
  g.clearRect(0, 0, W, H); g.save(); g.scale(dpr, dpr); const w = W / dpr, h = H / dpr, T = phoneText(g), ok = s.visible, col = ok ? '#5BE38C' : '#FF5A4E';
  if (s.pip) { const p = s.pip; g.strokeStyle = '#0E1013'; g.lineWidth = 5; g.beginPath(); g.roundRect(p.x / dpr - 2, p.y / dpr - 2, p.w / dpr + 4, p.h / dpr + 4, 6); g.stroke(); }
  if (s.marker) {
    const x = s.marker.x / dpr, y = s.marker.y / dpr; g.strokeStyle = g.fillStyle = col; g.lineWidth = 2;
    if (s.marker.on) { g.beginPath(); g.arc(x, y, 16, 0, 7); g.stroke(); T(`${Math.round(s.dist)} m`, x + 21, y + 5, 13); }
    else { const ex = Math.min(w - 30, Math.max(30, x)), ey = Math.min(h * 0.5, Math.max(110, y)); g.save(); g.translate(ex, ey); g.rotate(Math.atan2(y - h / 2, x - w / 2)); g.beginPath(); g.moveTo(14, 0); g.lineTo(-9, -10); g.lineTo(-9, 10); g.fill(); g.restore(); }
  }
  phoneTarget(g, w, h, s.extras);
  const warn = ok ? s.warnings : [`YOU CANNOT SEE THE DRONE: ${s.reason} · ${s.lostFor.toFixed(0)} S`, ...s.warnings];
  phoneTop(g, w, h, [['km/h', String(Math.round(s.hs * 3.6))], ['m high', String(Math.round(s.alt) || 0)], ['m away', String(Math.round(s.dist)), s.dist > s.range * 0.8 ? '#FFB020' : ok ? '#7CF0A6' : '#FF8A80'], ['battery', `${Math.round(s.battery * 100)}%`, s.battery > 0.3 ? '#7CF0A6' : '#FF8A80']], s.extras, warn, s.banner);
  if (s.extras?.flash) { g.fillStyle = `rgba(255,255,255,${0.7 * s.extras.flash})`; g.fillRect(0, 0, w, h); }
  g.restore();
}
