import { mirrored, tr } from '../lang/lang';
import type { HudState } from '../../hud';
import { OSD, T, UI, clamp01, outExpo } from './theme';

// The flight screen: what a real pilot sees in the goggles. White characters with a black outline, straight on the video,
// because a real drone's text has to stay readable over a white wall and over a dark cupboard.
// One canvas for the PC screen and for the goggles screen in VR.

export interface FlyExtras {
  /** Seconds since the video link came up; the picture starts with static and the system checks run through. */
  boot?: number;
  /** Your own avatar in the picture (0..1 screen position of the spot above its head), or null when it is out of view. */
  you?: { x: number; y: number } | null;
  /** Steps of the mission: done / total. */
  steps?: { done: number; total: number } | null;
  /** The game draws a square picture in the bottom right corner (30 % of the height, 3 % margin): keep it free. */
  corner?: boolean;
  /** The end of a mission: stars (null = this mission has none), what more stars take, your best, and what to do next. */
  end?: { stars: number | null; age: number; need: string | null; best: string | null; items: string[]; sel: number; hint: string } | null;
  /** Before take-off: what this mission is about. */
  brief?: string | null;
  /** A word for a moment under the cross, with its age in seconds. */
  pop?: { text: string; good: boolean | null; age: number } | null;
}
/** Seconds after the result comes up at which each star lands. */
export const STAR_AT = [0.35, 0.65, 0.95];
export const flyMenuRects: { x: number; y: number; w: number; h: number }[] = [];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

let frame: HTMLCanvasElement | null = null, grain: HTMLCanvasElement[] = [];
/** Edge of the goggles' optics: dark rounded corners. Drawn once per size. */
function optics(W: number, H: number) {
  if (frame && frame.width === W && frame.height === H) return frame;
  frame = document.createElement('canvas'); frame.width = W; frame.height = H; const g = frame.getContext('2d')!, r = H * 0.09;
  const v = g.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, Math.hypot(W, H) * 0.54); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  g.fillStyle = '#000'; g.beginPath(); g.rect(0, 0, W, H); g.roundRect(0, 0, W, H, r); g.fill('evenodd');
  return frame;
}
function noise() {
  if (!grain.length) grain = Array.from({ length: 4 }, () => { const c = document.createElement('canvas'); c.width = 240; c.height = 135; const g = c.getContext('2d')!, d = g.createImageData(240, 135); for (let i = 0; i < d.data.length; i += 4) { const line = Math.floor(i / 960), v = Math.random() * 235 * (line % 9 < 1 ? 0.35 : 1); d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return c; });
  return grain[Math.floor(performance.now() / 45) % 4];
}
/** Video static, 0..1. */
export function drawStatic(g: CanvasRenderingContext2D, W: number, H: number, k: number) {
  if (k <= 0) return; g.save(); g.globalAlpha = k; g.imageSmoothingEnabled = false; g.drawImage(noise(), 0, 0, W, H);
  g.globalAlpha = k * 0.8; g.fillStyle = '#fff'; const y = (performance.now() * 0.7) % H; g.fillRect(0, y, W, H * 0.012); g.restore();
}
/** Goggles coming down over your own eyes (0 = off, 1 = on, all black). For VR, and for taking them off after a flight. */
export function drawGoggles(g: CanvasRenderingContext2D, W: number, H: number, k: number) {
  if (k <= 0) return; if (k >= 1) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); return; }
  // a dark frame with a window in it slides down from the forehead; the window closes as it reaches the eyes
  const y = -H * 1.35 * (1 - k), shut = clamp01((k - 0.72) / 0.28), w = W * 0.86 * (1 - shut), h = H * 0.7 * (1 - shut);
  g.save(); g.fillStyle = '#08090c'; g.beginPath(); g.rect(0, y - H * 0.6, W, H * 2.05); if (w > 1) g.roundRect((W - w) / 2, y + H / 2 - h / 2, w, h, Math.min(w, h) * 0.18); g.fill('evenodd'); g.restore();
}

export function drawFlyHud(g: CanvasRenderingContext2D, W: number, H: number, s: HudState, x: FlyExtras = {}) {
  const u = Math.min(H / 1080, W / 1500), w = W / u, h = H / u, cx = w / 2, cy = h / 2, now = performance.now(), blink = now % 700 < 420;
  g.clearRect(0, 0, W, H); g.drawImage(optics(W, H), 0, 0);
  const boot = x.boot ?? 99, up = (t: number) => boot >= t;
  g.save(); g.scale(u, u); g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  /** Outlined on-screen text. */
  const O = (t: string, px: number, py: number, size: number, align: CanvasTextAlign = 'left', color = '#fff', font = OSD, weight = 700) => { g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.lineWidth = Math.max(5, size * 0.2); g.strokeStyle = 'rgba(8,10,14,.92)'; g.strokeText(t, px, py); g.fillStyle = color; g.fillText(t, px, py); };
  /** Outlined lines. */
  const L = (draw: () => void, width = 4, color = '#fff') => { g.beginPath(); draw(); g.lineCap = 'round'; g.strokeStyle = 'rgba(8,10,14,.85)'; g.lineWidth = width + 5; g.stroke(); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
  const m = 74;

  // the middle: a small cross, and a horizon that tilts with you
  if (up(0.7)) {
    g.save(); g.translate(cx, cy); g.rotate(s.roll); g.translate(0, s.pitch * 600); L(() => { for (const d of [-1, 1]) { g.moveTo(d * 150, 0); g.lineTo(d * 240, 0); g.moveTo(d * 150, 0); g.lineTo(d * 150, 14); } }, 4); g.restore();
    L(() => { g.moveTo(cx - 22, cy); g.lineTo(cx - 8, cy); g.moveTo(cx + 8, cy); g.lineTo(cx + 22, cy); g.moveTo(cx, cy - 16); g.lineTo(cx, cy - 8); }, 4);
    O((s.hs * 3.6).toFixed(0), cx - 330, cy + 14, 46, 'right'); O('km/h', cx - 318, cy + 14, 24, 'left', '#fff');
    O(`${Math.max(0, s.agl).toFixed(1)}`, cx + 372, cy + 14, 46, 'right'); O('m', cx + 384, cy + 14, 24, 'left', '#fff');
    if (Math.abs(s.vs) > 0.25) { const d = s.vs > 0 ? -1 : 1, ax = cx + 262, ay = cy; L(() => { g.moveTo(ax - 10, ay - d * 5); g.lineTo(ax, ay + d * 7); g.lineTo(ax + 10, ay - d * 5); }, 4); }
  }
  // bottom left: battery. Cell voltage first: it is the number a pilot lands by.
  if (up(0.45)) {
    const by = h - m, low = s.battery < 0.2, c = low ? (blink ? '#ff6a55' : '#fff') : '#fff', bw = 92;
    L(() => g.roundRect(m, by - 44, bw, 40, 6), 4, c); L(() => { g.moveTo(m + bw + 8, by - 32); g.lineTo(m + bw + 8, by - 16); }, 6, c);
    g.fillStyle = c; g.fillRect(m + 8, by - 36, (bw - 16) * clamp01(s.battery), 24);
    O(`${(s.cellV ?? 0).toFixed(2)}V`, m + bw + 32, by - 6, 46, 'left', c); O(`${Math.round(s.battery * 100)}%`, m + bw + 196, by - 6, 28, 'left', c);
  }
  // bottom right: flight time and the drone; next to the corner picture when there is one
  if (up(0.55)) { const rx = x.corner ? w - h * 0.33 - 36 : w - m; O(fmt(s.flightTime), rx, h - m - 6, 46, 'right'); O(s.drone, rx, h - m - 58, 24, 'right', '#fff', UI, 600); }
  // top right: flight mode, link
  if (up(0.65)) {
    const k = clamp01(s.signal), bx = w - m - 62, bars = 4; O(s.modeName.toUpperCase(), bx - 24, m + 24, 32, 'right', s.manual ? '#ffb79f' : '#fff');
    for (let i = 0; i < bars; i++) { const on = k > i / bars + 0.02, bh = 10 + i * 8; g.fillStyle = 'rgba(8,10,14,.85)'; g.fillRect(bx + i * 16 - 3, m + 26 - bh - 3, 17, bh + 6); g.fillStyle = on ? '#fff' : 'rgba(255,255,255,.28)'; g.fillRect(bx + i * 16, m + 26 - bh, 11, bh); }
  }
  // top left: what you are doing, and how far you are
  const ob = s.extras?.objective;
  if (ob && up(0.8)) {
    O(ob.title, m, m + 26, 36, 'left'); if (ob.detail) O(ob.detail, m, m + 66, 26, 'left');
    if (!x.steps && ob.progress !== undefined) { const k = clamp01(ob.progress); g.beginPath(); g.roundRect(m, m + 90, 300, 12, 4); g.lineWidth = 6; g.strokeStyle = 'rgba(8,10,14,.85)'; g.stroke(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fill(); if (k > 0.01) { g.beginPath(); g.roundRect(m, m + 90, 300 * k, 12, 4); g.fillStyle = T.hot; g.fill(); } }
    if (x.steps && x.steps.total <= 20) for (let i = 0; i < x.steps.total; i++) { const px = m + i * 30; g.beginPath(); g.roundRect(px, m + 88, 22, 12, 4); g.lineWidth = 6; g.strokeStyle = 'rgba(8,10,14,.85)'; g.stroke(); g.fillStyle = i < x.steps.done ? T.hot : i === x.steps.done && blink ? '#fff' : 'rgba(255,255,255,.45)'; g.fill(); }
  }
  // where to go: brackets around it when you see it, an arrow at the edge when you don't
  const t = s.extras?.target;
  if (t && up(1.2) && !(t.on && t.dist < 0.9)) {
    const px = Math.min(w - 150, Math.max(150, t.x * w)), py = Math.min(h - 210, Math.max(190, t.y * h));
    if (t.on) { const r = Math.min(120, Math.max(26, 110 / Math.max(0.6, t.dist))); L(() => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(px + a * r, py + b * r * 0.55); g.lineTo(px + a * r, py + b * r); g.lineTo(px + a * r * 0.55, py + b * r); } }, 5, T.hot); O(`${t.dist.toFixed(1)} m`, px, py - r - 18, 26, 'center'); }
    else { const a = Math.atan2(py - cy, px - cx); g.save(); g.translate(px, py); g.rotate(a); L(() => { g.moveTo(-16, -26); g.lineTo(14, 0); g.lineTo(-16, 26); }, 9, T.hot); g.restore(); O(`${t.dist.toFixed(1)} m`, px, py + 62, 26, 'center'); }
  }
  // you, standing there with the radio
  if (x.you && up(1.2)) { const px = x.you.x * w, py = x.you.y * h; g.fillStyle = T.hot; g.beginPath(); g.moveTo(px - 11, py - 16); g.lineTo(px + 11, py - 16); g.lineTo(px, py); g.fill(); O('you', px, py - 26, 26, 'center', '#fff', UI, 700); }
  // how that ring went
  if (x.pop && x.pop.age < 1.1 && !s.extras?.result) { const k = outExpo(x.pop.age / 0.25); g.save(); g.globalAlpha = 1 - clamp01((x.pop.age - 0.75) / 0.35); O(x.pop.text, cx, cy + 116 + (1 - k) * 16, 40, 'center', x.pop.good === null ? '#fff' : x.pop.good ? '#7dffb0' : '#ffc2b0', UI, 700); g.restore(); }
  // warnings
  s.warnings.forEach((t2, i) => { if (blink) O(t2, cx, cy + 130 + i * 44, 36, 'center', '#ff6a55'); });
  // start checks, line by line, then they go
  if (boot > 0.5 && boot < 2.7) {
    const list = [['VIDEO', 'OK'], ['BATTERY', `${(s.cellV ?? 4.2).toFixed(2)}V`], ['PROPS', 'OK'], ['RADIO LINK', '100%']]; g.globalAlpha = 1 - clamp01((boot - 2.4) / 0.3);
    list.forEach(([a, b], i) => { if (up(0.7 + i * 0.22)) { O(a, cx - 24, cy + 118 + i * 42, 28, 'right'); O(b, cx + 24, cy + 118 + i * 42, 28, 'left'); } }); g.globalAlpha = 1;
  } else if (s.banner && !s.menu && !s.extras?.result) { const key = /(?:^|·\s*)press (\S+) to (.+)$/i.exec(s.banner); if (key) plate(g, `${key[1]}: ${key[2][0].toUpperCase()}${key[2].slice(1)}`, cx, h - 150); else if (/^\S{1,6}: /.test(s.banner)) plate(g, s.banner, cx, h - 150); else hint(g, s.banner, cx, m + 118); }
  if (x.brief && boot >= 2.7 && !s.menu && !s.extras?.result) hint(g, x.brief, cx, m + 118);
  // a weak picture, but never over a menu you have to read
  g.restore(); drawStatic(g, W, H, boot < 0.75 ? 0 : clamp01((0.35 - s.signal) * 1.4)); g.save(); g.scale(u, u);
  mirrored(g, w / 2, () => { if (s.extras?.result) result(g, w, h, s, x.end ?? null); else if (s.menu) menu(g, w, h, s); });
  if (s.fps != null) O(`${Math.round(s.fps)} fps`, w - m, m + 66, 22, 'right');
  g.restore();
  if (boot < 0.75) drawStatic(g, W, H, boot < 0.28 ? 1 : (0.75 - boot) * (Math.sin(boot * 70) * 0.5 + 1.1));
}

/** "[Enter] take off": the key as a key, the rest as words. The label starts with the key name before a colon, or has none. */
const plateParts = (label: string) => { const i = label.indexOf(':'), key = i > 0 && i < 8 ? label.slice(0, i) : ''; return [key, key ? label.slice(i + 1).trim() : label]; };
export function plateWidth(g: CanvasRenderingContext2D, label: string) { const [key, text] = plateParts(label); g.font = `600 32px ${UI}`; const tw = g.measureText(text).width; g.font = `700 28px ${UI}`; return tw + (key ? Math.max(52, g.measureText(key).width + 30) + 16 : 0) + 48; }
/** An action plate: hot for the main action, ink for a second one next to it. */
export function plate(g: CanvasRenderingContext2D, label: string, cx: number, cy: number, k = 1, second = false) { mirrored(g, cx, () => drawPlate(g, label, cx, cy, k, second)); }
function drawPlate(g: CanvasRenderingContext2D, label: string, cx: number, cy: number, k: number, second: boolean) {
  const [key, text] = plateParts(label); g.save(); g.textBaseline = 'alphabetic';
  g.font = `600 32px ${UI}`; const tw = g.measureText(text).width; g.font = `700 28px ${UI}`; const kw = key ? Math.max(52, g.measureText(key).width + 30) : 0, w = tw + kw + (key ? 16 : 0) + 48, h = 76, x = cx - w / 2, y = cy - h / 2;
  g.globalAlpha *= k; g.translate(0, (1 - outExpo(k)) * 14); g.shadowColor = 'rgba(10,12,18,.35)'; g.shadowBlur = 24; g.shadowOffsetY = 8; g.fillStyle = second ? T.ink : T.hot; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill(); g.shadowColor = 'transparent';
  if (key) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x + 14, y + 13, kw, 50, 9); g.fill(); g.fillStyle = T.ink; g.textAlign = 'center'; g.fillText(key, x + 14 + kw / 2, y + 48); }
  g.font = `600 32px ${UI}`; g.fillStyle = second ? '#fff' : T.ink; g.textAlign = 'left'; g.fillText(text, x + (key ? 14 + kw + 16 : 24), y + 49); g.restore();
}
/** The size, `size` or smaller, at which the text fits. Sets the font. */
function fit(g: CanvasRenderingContext2D, t: string, max: number, size: number, weight = 600) { do g.font = `${weight} ${size}px ${UI}`; while (g.measureText(t).width > max && --size > 16); }
/** Text in as few lines as fit in `max`, evenly filled. */
export function wrap(g: CanvasRenderingContext2D, t: string, max: number): string[] {
  const all = g.measureText(t).width, n = Math.ceil(all / max); if (n < 2) return [t]; const out: string[] = []; let line = '';
  for (const word of t.split(' ')) { const next = line ? `${line} ${word}` : word, w = g.measureText(next).width; if (line && (w > max || (out.length < n - 1 && w > all / n * 1.08))) { out.push(line); line = word; } else line = next; }
  return [...out, line];
}
/** What to do now, for as long as it takes: calm, at the top, clear of the parcel, the ground and the corner picture. */
export function hint(g: CanvasRenderingContext2D, t: string, cx: number, top: number) {
  g.save(); g.font = `600 34px ${UI}`; const l = wrap(g, tr(t), 900), w = Math.max(...l.map(a => g.measureText(a).width)) + 56, h = l.length * 44 + 28;
  g.fillStyle = 'rgba(20,22,27,.88)'; g.beginPath(); g.roundRect(cx - w / 2, top, w, h, 14); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; l.forEach((a, i) => g.fillText(a, cx, top + 47 + i * 44)); g.restore();
}
function sheet(g: CanvasRenderingContext2D, w: number, h: number, cw: number, ch: number) { g.fillStyle = 'rgba(12,14,18,.55)'; g.fillRect(0, 0, w, h); const x = (w - cw) / 2, y = (h - ch) / 2; g.fillStyle = T.paper; g.beginPath(); g.roundRect(x, y, cw, ch, 20); g.fill(); return [x, y]; }
function rows(g: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, cw: number, items: string[], sel: number) {
  flyMenuRects.length = 0; items.forEach((t, i) => { const ry = y + i * 92, on = i === sel; g.fillStyle = on ? T.hot : T.wash; g.beginPath(); g.roundRect(x, ry, cw, 78, 12); g.fill(); fit(g, t, cw - 56, 34); g.textAlign = 'left'; g.fillStyle = T.ink; g.fillText(t, x + 28, ry + 51); flyMenuRects.push({ x: x / w, y: ry / h, w: cw / w, h: 78 / h }); });
}
function menu(g: CanvasRenderingContext2D, w: number, h: number, s: HudState) {
  const m = s.menu!, crashed = /crash/i.test(m.title), ch = 208 + m.items.length * 92, [x, y] = sheet(g, w, h, 720, ch);
  g.textAlign = 'left'; g.font = `700 54px ${UI}`; g.fillStyle = T.ink; g.fillText(crashed ? 'You crashed' : 'Paused', x + 44, y + 86); rows(g, w, h, x + 44, y + 122, 632, m.items, m.sel); g.font = `500 24px ${UI}`; g.fillStyle = T.muted; g.fillText(m.hint, x + 44, y + ch - 34);
}
/** A star, points up, r = outer radius. */
export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | null, line?: string) {
  g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.46 : r; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.lineJoin = 'round';
  if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = r * 0.14; g.stroke(); }
}
function result(g: CanvasRenderingContext2D, w: number, h: number, s: HudState, e: FlyExtras['end']) {
  const r = s.extras!.result!, cw = 760, stars = e?.stars ?? null, big = r.success && stars !== null, head = big ? 236 : 150, notes = [e?.best, e?.need].filter(Boolean) as string[], items = e?.items ?? [];
  const ch = head + 34 + r.rows.length * 50 + (notes.length ? notes.length * 36 + 14 : 0) + items.length * 92 + 66, [x, y] = sheet(g, w, h, cw, ch); g.fillStyle = r.success ? T.hot : T.ink; g.beginPath(); g.roundRect(x, y, cw, head, [20, 20, 0, 0]); g.fill();
  g.textAlign = 'left'; fit(g, r.title, 672, 60, 700); g.fillStyle = r.success ? T.ink : '#fff'; g.fillText(r.title, x + 44, y + 92);
  if (big) for (let i = 0; i < 3; i++) { const sx = x + 82 + i * 88, sy = y + 168; star(g, sx, sy, 34, 'rgba(20,22,27,.2)'); const k = clamp01((e!.age - STAR_AT[i]) / 0.28); if (i < stars! && k > 0) star(g, sx, sy, 34 * (k < 0.6 ? 0.4 + k * 1.4 : 1.24 - (k - 0.6) * 0.6), '#fff'); }
  let ly = y + head + 54; r.rows.forEach(([a, b]) => { g.font = `500 30px ${UI}`; g.fillStyle = T.muted; g.textAlign = 'left'; g.fillText(a, x + 44, ly); fit(g, b, 640 - g.measureText(a).width, 30, 700); g.fillStyle = T.ink; g.textAlign = 'right'; g.fillText(b, x + 716, ly); ly += 50; });
  g.textAlign = 'left'; if (notes.length) { ly += 2; for (const t of notes) { fit(g, t, 672, 26, 500); g.fillStyle = T.ink; g.fillText(t, x + 44, ly); ly += 36; } ly += 12; }
  if (items.length) rows(g, w, h, x + 44, ly - 28, 672, items, e!.sel); fit(g, e?.hint ?? s.extras!.resultKey ?? '', 672, 24, 500); g.fillStyle = T.muted; g.fillText(e?.hint ?? s.extras!.resultKey ?? '', x + 44, y + ch - 30);
}
