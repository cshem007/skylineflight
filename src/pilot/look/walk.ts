import type { Manifest } from '../building/manifest';
import { LOCALE, isTurned, mirrored, straight } from '../lang/lang';
import { T, UI, clamp01, outExpo } from './theme';
import { hint, plate, plateWidth } from './flyHud';

// The walking screen: you are a pilot on the way to a flight. Top left the time, top middle your job and where it is,
// top right the plan of this floor, bottom left what is in your bag. Everything sits on ink plates, because the school's walls are white.
export interface WalkView {
  place: string; floor: number; drone: { name: string; battery: number; ok: boolean; picture?: HTMLCanvasElement | null };
  goal?: { text: string; dist: number; /** Where it is seen from your face: radians, 0 = ahead, + = to the right. */ turn: number } | null;
  /** "E: Take the drone out". More than one action: "E · Open the door      F · Free fly from here", each gets its own plate. */
  prompt?: string | null; toast?: string | null;
  /** [key, what it does] */
  keys?: [string, string][];
  map?: { m: Manifest; floor: number; x: number; z: number; yaw: number; path?: [number, number][] } | null;
  /** Only this line, bottom left: a screen in the room has your attention. */
  tip?: string | null;
  /** Seconds since this screen came up. */
  age?: number; crosshair?: boolean;
}
let promptAt = 0, promptWas = '';

export function drawWalk(g: CanvasRenderingContext2D, W: number, H: number, s: WalkView) { mirrored(g, W / 2, () => walk(g, W, H, s)); }
function walk(g: CanvasRenderingContext2D, W: number, H: number, s: WalkView) {
  const u = Math.min(W / 1920, H / 1080) * (W < 1500 ? 1.12 : 1); g.clearRect(0, 0, W, H); g.save(); g.scale(u, u); const w = W / u, h = H / u, m = 32, age = s.age ?? 9;
  const P = (x: number, y: number, pw: number, ph: number) => { g.fillStyle = 'rgba(20,22,27,.9)'; g.beginPath(); g.roundRect(x, y, pw, ph, 14); g.fill(); };
  const X = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 600, max = 9999) => { let z = size; g.textAlign = align; do g.font = `${weight} ${z}px ${UI}`; while (g.measureText(t).width > max && --z > 14); g.fillStyle = color; g.fillText(t, x, y); };
  if (s.tip === '') { g.restore(); return; }      // a screen fills the picture: nothing over it
  if (s.tip != null) { g.font = `500 24px ${UI}`; const tw = g.measureText(s.tip).width; P(m, h - m - 60, tw + 44, 60); X(s.tip, m + 22, h - m - 22, 24, '#fff', 'left', 500); g.restore(); return; }
  const drop = (d: number) => { const k = outExpo((age - d) / 0.7); g.globalAlpha = k; return (1 - k) * -24; };
  const now = new Date();

  // time and date
  let dy = drop(0.05); g.save(); g.translate(0, dy); P(m, m, 250, 104);
  X(now.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false }), m + 22, m + 57, 50, '#fff', 'left', 700); X(now.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }), m + 23, m + 87, 22, T.dim, 'left', 500); g.restore();

  // your job, with a needle that points at it
  if (s.goal) {
    dy = drop(0.15); g.save(); g.translate(0, dy); g.font = `600 30px ${UI}`; const tw = Math.min(620, Math.max(260, g.measureText(s.goal.text).width)), pw = tw + 124, x = w / 2 - pw / 2; P(x, m, pw, 104);
    g.save(); g.translate(x + 52, m + 52); g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fillStyle = T.ink2; g.fill(); g.rotate(isTurned(g) ? -s.goal.turn : s.goal.turn); g.beginPath(); g.moveTo(0, -23); g.lineTo(14, 15); g.lineTo(0, 7); g.lineTo(-14, 15); g.closePath(); g.fillStyle = T.hot; g.fill(); g.restore();
    X(s.goal.text, x + 100, m + 47, 30, '#fff', 'left', 600, tw); X(s.goal.dist < 1.5 ? 'You are there' : `${Math.round(s.goal.dist)} m away`, x + 100, m + 82, 24, T.dim, 'left', 500); g.restore();
  }
  // plan of this floor
  dy = drop(0.25); g.save(); g.translate(0, dy); const mw = 380, mh = 250, mx = w - m - mw; P(mx, m, mw, mh);
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(mx + 16, m + 16, 48, 48, 9); g.fill(); X(String(s.floor), mx + 40, m + 53, 36, T.ink, 'center', 700); X(s.place || 'School', mx + 78, m + 38, 25, '#fff', 'left', 600, mw - 96); X(`Floor ${s.floor}`, mx + 78, m + 63, 20, T.dim, 'left', 500);
  if (s.map) { const q = s.map; straight(g, mx + mw / 2, () => plan(g, q, mx + 16, m + 78, mw - 32, mh - 94)); } g.restore();

  // the bag
  dy = drop(0.35); g.save(); g.translate(0, -dy); const bw = 400, bh = 124, by = h - m - bh; P(m, by, bw, bh); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(m + 12, by + 12, 100, 100, 9); g.fill();
  if (s.drone.picture) g.drawImage(s.drone.picture, m + 12, by + 12, 100, 100);
  X('In your bag', m + 130, by + 36, 20, T.dim, 'left', 500); X(s.drone.name, m + 130, by + 68, 28, '#fff', 'left', 600, bw - 146);
  const cells = 8, on = Math.ceil(clamp01(s.drone.battery) * cells); for (let i = 0; i < cells; i++) { g.fillStyle = i < on ? '#fff' : '#4a505b'; g.beginPath(); g.roundRect(m + 130 + i * 15, by + 87, 11, 18, 3); g.fill(); }
  X(s.drone.ok ? 'Ready to fly' : 'Needs a check', m + 262, by + 104, 21, s.drone.ok ? '#fff' : '#ff9d85', 'left', 600); g.restore();

  // keys, bottom right; they fade once you know them
  if (s.keys?.length) { const k = Math.min(outExpo((age - 0.45) / 0.7), 1 - clamp01((age - 22) / 2)); if (k > 0.01) { g.globalAlpha = k; let x = w - m - 18; const y = h - m - 60; g.font = `500 22px ${UI}`; const wid = s.keys.map(([a, b]) => { g.font = `700 21px ${UI}`; const kw = Math.max(40, g.measureText(a).width + 22); g.font = `500 22px ${UI}`; return [kw, g.measureText(b).width]; }), tot = wid.reduce((a, [p, q]) => a + p + q + 34, 0) - 6; P(x - tot, y, tot + 18, 60); x -= tot; x += 14; s.keys.forEach(([a, b], i) => { const [kw, tw] = wid[i]; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x, y + 12, kw, 36, 7); g.fill(); X(a, x + kw / 2, y + 38, 21, T.ink, 'center', 700); X(b, x + kw + 10, y + 38, 22, '#fff', 'left', 500); x += kw + tw + 34; }); } }
  g.globalAlpha = 1;
  if (s.crosshair) { g.beginPath(); g.arc(w / 2, h / 2, 4, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = 'rgba(20,22,27,.75)'; g.stroke(); }
  if (s.prompt !== promptWas) { promptWas = s.prompt ?? ''; promptAt = performance.now(); }
  if (s.prompt) {
    const all = s.prompt.split(/\s{3,}/).filter(Boolean).map(t => t.replace(/^(\S{1,6})\s*·\s*/, '$1: ')), k = clamp01((performance.now() - promptAt) / 260), ws = all.map(t => plateWidth(g, t)), tot = ws.reduce((a, b) => a + b, (all.length - 1) * 16); let x = w / 2 - tot / 2;
    all.forEach((t, i) => { plate(g, t, x + ws[i] / 2, h - 170, k, i > 0); x += ws[i] + 16; });
  }
  if (s.toast) hint(g, s.toast, w / 2, 160);
  g.restore();
}

/** The floor plan, fitted in a box, with you and your way on it. */
function plan(g: CanvasRenderingContext2D, p: NonNullable<WalkView['map']>, x: number, y: number, w: number, h: number) {
  const on = p.m.spaces.filter(s => s.floor === p.floor), B = on.map(s => s.bounds), x0 = Math.min(...B.map(b => b[0])), z0 = Math.min(...B.map(b => b[1])), x1 = Math.max(...B.map(b => b[2])), z1 = Math.max(...B.map(b => b[3]));
  // a long floor fits; a square one is shown around you instead of tiny
  const k = Math.max(Math.min(w / (x1 - x0), h / (z1 - z0)), 11), cx = (x1 - x0) * k > w ? p.x : (x0 + x1) / 2, cz = (z1 - z0) * k > h ? p.z : (z0 + z1) / 2, U = (a: number) => x + w / 2 + (a - cx) * k, V = (a: number) => y + h / 2 + (a - cz) * k;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 8); g.clip();
  for (const s of [...on].sort((a, b) => (a.kind === 'hall' ? 0 : 1) - (b.kind === 'hall' ? 0 : 1))) { if (s.kind === 'hall' && !s.outline) continue; const o = s.outline ?? [[s.bounds[0], s.bounds[1]], [s.bounds[2], s.bounds[1]], [s.bounds[2], s.bounds[3]], [s.bounds[0], s.bounds[3]]]; g.beginPath(); o.forEach(([a, b], i) => i ? g.lineTo(U(a), V(b)) : g.moveTo(U(a), V(b))); g.closePath(); g.fillStyle = s.kind === 'hall' ? '#3c434f' : '#59616f'; g.fill(); g.strokeStyle = '#14161b'; g.lineWidth = 2.5; g.stroke(); }
  for (const s of p.m.stairs) if (s.from === p.floor || s.to === p.floor) { const [a, b, c, d] = s.bounds; g.strokeStyle = '#8b94a3'; g.lineWidth = 1.5; for (let i = 0; i <= 8; i++) { const t = b + (d - b) * i / 8; g.beginPath(); g.moveTo(U(a), V(t)); g.lineTo(U(c), V(t)); g.stroke(); } }
  if (p.path?.length) { g.beginPath(); p.path.forEach(([a, b], i) => i ? g.lineTo(U(a), V(b)) : g.moveTo(U(a), V(b))); g.setLineDash([7, 6]); g.lineDashOffset = -performance.now() / 45; g.lineWidth = 4; g.strokeStyle = T.hot; g.stroke(); g.setLineDash([]); const [a, b] = p.path[p.path.length - 1]; g.beginPath(); g.arc(U(a), V(b), 7, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.stroke(); }
  g.translate(U(p.x), V(p.z)); g.rotate(-p.yaw); g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 9); g.lineTo(0, 4); g.lineTo(-9, 9); g.closePath(); g.fillStyle = T.hot; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.restore();
}
