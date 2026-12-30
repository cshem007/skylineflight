import * as THREE from 'three';

// What makes a street look like Paris and not like Cairo: windows, ground floors, balconies, cornices and roofs, one style per capital.
// The walls are drawn here on canvases, in "bays" (one window wide, one floor high). Row 0 from the ground = first floor above the shops,
// so a style can put its long balcony on the second and the fifth floor, as in Paris. capital.ts adds the parts that stick out.

type G = CanvasRenderingContext2D;
type Four = [number, number, number, number];
export interface Win {
  /** Window in the bay: left, top, width, height (0..1). */ at: Four;
  /** Top: 0 flat, 1 round, 2 slightly curved, 3 pointed, 4 three-lobed. */ arch?: number;
  cols?: number; rows?: number; frame?: string; /** Stone or plaster edge around it. */ trim?: string; tw?: number;
  /** Above the window: 1 straight hood, 2 triangle, 3 curved, 4 keystone, 5 mixed per floor, 6 brick lintel. */ head?: number;
  shut?: string[]; /** Roller blinds. */ roll?: string; /** Painted railing on these floors. */ rail?: (f: number) => boolean; railCol?: string;
  pil?: string; /** Grooves in the stone, per floor. */ course?: number; band?: string; bandAt?: (f: number) => boolean; ac?: number; pair?: boolean; low?: number;
  more?: (p: Pen, f: number, b: number) => void;
}
export interface Look3 {
  a: Win; b: Win; mod: Win; /** Share of style b, or 'light': b for plaster, a for brick. */ mix: number | 'light';
  /** Wall colours of style b / a when the map does not know them. */ wallsA?: string[]; wallsB?: string[];
  bay: number; floor: number; ground: string[]; shop: string[]; door?: string;
  cornice?: { d: number; h: number; col?: string; teeth?: boolean }; eave?: number;
  bal?: { floors: (f: number, top: number) => boolean; d: number; rail: 0 | 1 | 2 | 3; run?: boolean; share: number; col?: string };
  chimney?: number; pots?: string; dormer?: number; top?: 'dish' | 'solar' | 'ac' | 'tank' | 'green'; awn?: string[]; sign?: 'ja' | 'ko'; gable?: boolean;
}

let sd = 5; const R = () => { sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Draws on three canvases at once: colour, surface (red = keeps its own colour on any wall, green = roughness, dark = glass) and night light. */
export class Pen {
  constructor(public c: G, public s: G, public e: G) {}
  at(k: number, x: number, y: number) { this.c.setTransform(k, 0, 0, k, x * k, y * k); for (const g of [this.s, this.e]) g.setTransform(k / 2, 0, 0, k / 2, x * k / 2, y * k / 2); }
  box(x: number, y: number, w: number, h: number, col: string, own = true) { this.c.fillStyle = col; this.c.fillRect(x, y, w, h); this.s.fillStyle = own ? '#ffdd00' : '#00dd00'; this.s.fillRect(x, y, w, h); }
  shade(x: number, y: number, w: number, h: number, a: number) { this.c.fillStyle = a > 0 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${-a})`; this.c.fillRect(x, y, w, h); }
  poly(p: number[], col: string, own = true) { for (const g of own ? [this.c, this.s] : [this.c]) { g.fillStyle = g === this.c ? col : '#ffdd00'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]); g.closePath(); g.fill(); } }
  lines(p: number[], col: string, w: number) { for (const g of [this.c, this.s]) { g.strokeStyle = g === this.c ? col : '#ffdd00'; g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 4) { g.moveTo(p[i], p[i + 1]); g.lineTo(p[i + 2], p[i + 3]); } g.stroke(); } }
  shape(g: G, x: number, y: number, w: number, h: number, arch = 0, grow = 0) {
    x -= grow; y -= grow; w += grow * 2; h += grow * (arch ? 1 : 2); const r = w / 2, b = y + h; g.beginPath();
    if (!arch) { g.rect(x, y, w, h); return; } g.moveTo(x, b);
    if (arch === 1) { g.lineTo(x, y + r); g.arc(x + r, y + r, r, Math.PI, 0); } else if (arch === 2) { g.lineTo(x, y + w * 0.16); g.quadraticCurveTo(x + r, y - w * 0.14, x + w, y + w * 0.16); }
    else if (arch === 3) { g.lineTo(x, y + w * 0.75); g.quadraticCurveTo(x + w * 0.05, y + w * 0.25, x + r, y); g.quadraticCurveTo(x + w * 0.95, y + w * 0.25, x + w, y + w * 0.75); }
    else { const q = w / 6; g.lineTo(x, y + q * 1.6); g.arc(x + q, y + q * 1.6, q, Math.PI, 0); g.arc(x + 3 * q, y + q, q, Math.PI, 0); g.arc(x + 5 * q, y + q * 1.6, q, Math.PI, 0); }
    g.lineTo(x + w, b); g.closePath();
  }
  /** Glass with frame and bars. `lit`: 0 dark at night, else brightness. */
  pane(x: number, y: number, w: number, h: number, o: { arch?: number; frame?: string; fw?: number; cols?: number; rows?: number; lit?: number; warm?: number; drape?: number; low?: number } = {}) {
    const { c, s, e } = this, fw = o.fw ?? 0.022, fr = o.frame ?? '#f2efe6';
    c.fillStyle = 'rgba(0,0,0,.3)'; this.shape(c, x, y, w, h, o.arch, fw + 0.016); c.fill(); c.fillStyle = fr; s.fillStyle = '#ffcc00'; for (const g of [c, s]) { this.shape(g, x, y, w, h, o.arch, fw); g.fill(); }
    const q = c.createLinearGradient(x, y, x + w * 0.6, y + h); q.addColorStop(0, '#5f747e'); q.addColorStop(0.45, '#33444d'); q.addColorStop(1, '#1b262d'); c.fillStyle = q; this.shape(c, x, y, w, h, o.arch); c.fill(); s.fillStyle = '#ff2200'; this.shape(s, x, y, w, h, o.arch); s.fill();
    const d = o.drape ?? 0; if (d > 0.45) { c.save(); this.shape(c, x, y, w, h, o.arch); c.clip(); c.fillStyle = `rgba(236,229,212,${0.35 + d * 0.35})`; if (d > 0.75) c.fillRect(x, y, w, h * (d - 0.3)); else { c.fillRect(x, y, w * 0.24, h); c.fillRect(x + w * 0.76, y, w * 0.24, h); } c.restore(); }
    c.fillStyle = 'rgba(0,0,0,.4)'; if (!o.arch) { c.fillRect(x, y, w, 0.022); c.fillRect(x, y, 0.014, h); }
    if (o.lit) { const k = o.lit, t = (o.warm ?? 0.5) < 0.2 ? '196,218,255' : (o.warm ?? 0.5) < 0.7 ? '255,204,136' : '255,226,180', l = e.createLinearGradient(x, y, x, y + h); l.addColorStop(0, `rgba(${t},${k})`); l.addColorStop(1, `rgba(${t},${k * 0.45})`); e.fillStyle = l; this.shape(e, x, y, w, h, o.arch); e.fill(); }
    const bar = 0.016, C = o.cols ?? 2, W = o.rows ?? 1; for (const g of [c, e]) { g.fillStyle = g === c ? fr : '#000'; for (let i = 1; i < C; i++) g.fillRect(x + w * i / C - bar / 2, y, bar, h); for (let i = 1; i < W; i++) g.fillRect(x, y + h * i / W - bar / 2, w, bar); } if (o.low) this.box(x, y + h * (1 - o.low), w, h * o.low, fr);
  }
  /** Iron railing painted on the wall, with the shadow of its slab. */
  rail(x: number, w: number, y: number, col = '#1d2022', h = 0.27) { const n = Math.round(w / 0.036), p: number[] = []; for (let i = 0; i <= n; i++) p.push(x + w * i / n, y - h, x + w * i / n, y); this.lines(p, col, 0.009); this.box(x, y - h, w, 0.017, col); this.box(x, y - h * 0.8, w, 0.009, col); this.box(x, y - 0.012, w, 0.03, '#a9a398'); this.shade(x, y + 0.018, w, 0.05, 0.28); }
}

const window3 = (p: Pen, w: Win, f: number, b: number) => {
  const xs = w.pair ? [0.09, 0.55] : [w.at[0]], [, y, W0, h] = w.at, W = w.pair ? 0.36 : W0, t = R(), lit = R() < 0.36 ? 0.5 + R() * 0.45 : 0, tr = w.trim, tw = w.tw ?? 0.05;
  if (w.course) for (let i = 0; i < w.course; i++) { p.shade(0, i / w.course, 1, 0.012, 0.2); p.shade(0, i / w.course + 0.012, 1, 0.01, -0.35); }
  if (!w.bandAt || w.bandAt(f)) { if (w.band) { p.box(0, 0.955, 1, 0.045, w.band); p.shade(0, 0.985, 1, 0.015, 0.25); } else { p.shade(0, 0.965, 1, 0.012, 0.1); } }
  if (w.pil) { p.box(-0.06, 0, 0.12, 1, w.pil); p.shade(0.055, 0, 0.018, 1, 0.22); p.box(0.94, 0, 0.12, 1, w.pil); p.shade(0.925, 0, 0.015, 1, 0.1); }
  for (const x of xs) {
    if (tr) { const { c, s } = p; c.fillStyle = 'rgba(0,0,0,.25)'; p.shape(c, x + 0.012, y + 0.014, W, h, w.arch, tw); c.fill(); for (const g of [c, s]) { g.fillStyle = g === c ? tr : '#ffdd00'; p.shape(g, x, y, W, h, w.arch, tw); g.fill(); } p.box(x - tw - 0.02, y + h, W + tw * 2 + 0.04, 0.034, tr); p.shade(x - tw - 0.02, y + h + 0.034, W + tw * 2 + 0.04, 0.02, 0.3); }
    p.pane(x, y, W, h, { arch: w.arch, frame: w.frame, cols: w.cols, rows: w.rows, lit, warm: t, drape: R(), low: w.low });
    const H = w.head === 5 ? (f % 3 === 0 ? 2 : f % 3 === 1 ? 3 : 1) : w.head, l = x - tw - 0.035, r = x + W + tw + 0.035, top = y - tw, C = tr ?? '#efe9dc';
    if (H === 1) { p.box(l, top - 0.04, r - l, 0.04, C); p.shade(l, top, r - l, 0.02, 0.3); } else if (H === 2) { p.poly([l, top - 0.01, (l + r) / 2, top - 0.115, r, top - 0.01], C); p.shade(l + 0.05, top - 0.035, r - l - 0.1, 0.012, 0.25); p.shade(l, top - 0.01, r - l, 0.02, 0.3); }
    else if (H === 3) { for (const g of [p.c, p.s]) { g.fillStyle = g === p.c ? C : '#ffdd00'; g.beginPath(); g.moveTo(l, top); g.quadraticCurveTo((l + r) / 2, top - 0.19, r, top); g.fill(); } p.shade(l, top, r - l, 0.02, 0.3); } else if (H === 4) p.poly([x + W / 2 - 0.035, top - 0.045, x + W / 2 + 0.035, top - 0.045, x + W / 2 + 0.022, y + 0.02, x + W / 2 - 0.022, y + 0.02], C);
    else if (H === 6) { p.box(x - 0.05, y - 0.09, W + 0.1, 0.068, C); p.shade(x - 0.05, y - 0.022, W + 0.1, 0.012, 0.3); }
    if (w.roll) { const q = R(), k = q < 0.25 ? 0 : q < 0.7 ? 0.35 : 1; if (k) { p.box(x, y, W, h * k, w.roll); for (let i = 0; i < 22 * k; i++) p.shade(x, y + h * i / 22, W, 0.008, 0.16); p.e.fillStyle = '#000'; p.e.fillRect(x, y, W, h * k); } }
    if (w.shut) { const c = w.shut[(b >> 2) % w.shut.length], q = R(), sw = W / 2 - 0.01, leaf = (X: number) => { p.box(X, y, sw, h, c); p.shade(X, y, 0.012, h, 0.25); for (let i = 1; i < 17; i++) p.shade(X + 0.018, y + h * i / 17, sw - 0.036, 0.011, 0.22); }; if (q < 0.18) { leaf(x); leaf(x + W / 2 + 0.005); p.e.fillStyle = '#000'; p.e.fillRect(x, y, W, h); } else { leaf(x - sw - 0.012); leaf(x + W + 0.012); } }
  }
  if (w.rail?.(f)) p.rail(w.pair ? 0.02 : Math.max(0, w.at[0] - 0.1), w.pair ? 0.96 : Math.min(1, w.at[2] + 0.2), Math.min(0.93, y + h), w.railCol);
  if (w.ac && R() < w.ac) { const x = R() < 0.5 ? 0.02 : 0.8; p.shade(x + 0.01, 0.72, 0.2, 0.16, 0.25); p.box(x, 0.7, 0.18, 0.14, '#dcdcd6'); p.c.fillStyle = '#4b4f50'; p.c.beginPath(); p.c.arc(x + 0.07, 0.77, 0.052, 0, 7); p.c.fill(); p.shade(x + 0.08, 0.84, 0.01, 0.16, 0.4); }
  w.more?.(p, f, b);
};

/* ---------- extra drawing used by some capitals ---------- */
const fins = (n: number, col: string) => (p: Pen) => { for (let i = 0; i < n; i++) { p.box(i / n, 0.04, 0.035, 0.9, col); p.shade(i / n + 0.035, 0.04, 0.03, 0.9, 0.35); } };
const lattice = (x: number, y: number, w: number, h: number, n: number, col: string) => (p: Pen) => { const k = Math.round(n * h / w), l: number[] = []; for (let i = 0; i <= n; i++) l.push(x + w * i / n, y, x + w * i / n, y + h); for (let i = 0; i <= k; i++) l.push(x, y + h * i / k, x + w, y + h * i / k); p.c.fillStyle = 'rgba(20,16,12,.75)'; p.c.fillRect(x, y, w, h); p.lines(l, col, w / n * 0.42); };
const stripes = (n: number, col: string) => (p: Pen, f: number) => { if (f < 0) return; for (let i = 0; i < n; i++) p.c.fillStyle = col, p.c.fillRect(0, i / n, 1, 0.5 / n); };
const tiles = (p: Pen, x: number, y: number, w: number, h: number, n: number, c1: string, c2: string) => { const s = w / n, m = Math.round(h / s), g = p.c; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const X = x + i * s, Y = y + j * s; g.fillStyle = c1; g.fillRect(X, Y, s, s); g.fillStyle = c2; g.beginPath(); g.moveTo(X + s / 2, Y + s * 0.12); g.lineTo(X + s * 0.88, Y + s / 2); g.lineTo(X + s / 2, Y + s * 0.88); g.lineTo(X + s * 0.12, Y + s / 2); g.fill(); g.fillStyle = c1; g.fillRect(X + s * 0.4, Y + s * 0.4, s * 0.2, s * 0.2); g.fillStyle = c2; for (const [a, b] of [[0, 0], [0.86, 0], [0, 0.86], [0.86, 0.86]]) g.fillRect(X + a * s, Y + b * s, s * 0.14, s * 0.14); } };
const swag = (col: string) => (p: Pen, f: number, b: number) => { if (f % 2 || b % 2) return; for (const g of [p.c, p.s]) { g.strokeStyle = g === p.c ? col : '#ffdd00'; g.lineWidth = 0.025; g.beginPath(); g.moveTo(0.3, 0.87); g.quadraticCurveTo(0.5, 0.97, 0.7, 0.87); g.stroke(); } };
/** Bhutan: a painted timber bay with small three-lobed windows and rows of coloured beam ends. */
const rabsel = (p: Pen, f: number) => {
  if (f % 2 && f > 1) return; p.shade(0, 0.9, 1, 0.07, 0.35); p.box(0.03, 0.07, 0.94, 0.85, '#6d3a20'); p.box(0.03, 0.07, 0.94, 0.05, '#c98a2c'); p.box(0.03, 0.87, 0.94, 0.05, '#8c2a20'); for (let i = 0; i < 14; i++) { p.box(0.045 + i * 0.066, 0.125, 0.04, 0.045, ['#d9d2bd', '#2f6a5c', '#c2492f', '#2c4f86'][i % 4]); p.box(0.045 + i * 0.066, 0.82, 0.04, 0.04, i % 2 ? '#d8a23c' : '#e6dfca'); }
  for (let i = 0; i < 3; i++) { const x = 0.085 + i * 0.3; p.box(x - 0.025, 0.2, 0.28, 0.58, '#93562c'); p.pane(x, 0.24, 0.23, 0.36, { arch: 4, frame: '#e3c98f', cols: 1, fw: 0.014, lit: R() < 0.4 ? 0.8 : 0 }); p.box(x, 0.63, 0.23, 0.12, ['#2f6a5c', '#a5402c', '#2c4f86'][(i + f) % 3]); p.box(x + 0.085, 0.66, 0.06, 0.06, '#e2bb54'); }
};
const spandrel = (y: number, h: number, col: string) => (p: Pen) => { p.box(0, y, 1, h, col); p.shade(0, y, 1, 0.012, -0.3); p.shade(0, y + h, 1, 0.02, 0.35); };
const both = (...a: ((p: Pen, f: number, b: number) => void)[]) => (p: Pen, f: number, b: number) => a.forEach(q => q(p, f, b));

/* ---------- the capitals ---------- */
const every = () => true, only = (...n: number[]) => (f: number) => n.includes(f);
const ribbon: Win = { at: [0, 0.24, 1, 0.46], cols: 3, frame: '#c9ccca', band: '#d6d4cc' }, grid: Win = { at: [0.1, 0.14, 0.8, 0.7], cols: 2, frame: '#3a3f42' };
const DEF: Look3 = { a: { at: [0.3, 0.16, 0.4, 0.62], cols: 2, rows: 2 }, b: { at: [0.28, 0.2, 0.44, 0.56], cols: 2 }, mod: ribbon, mix: 0.3, bay: 3.1, floor: 3.25, ground: ['shop', 'door', 'shop', 'plain'], shop: ['#2f4a44', '#6a2a24', '#22303f', '#8a6a2c'], cornice: { d: 0.4, h: 0.5 }, chimney: 0.3 };
export const STYLES: Record<string, Partial<Look3>> = {
  paris: {
    a: { at: [0.31, 0.13, 0.38, 0.77], cols: 2, rows: 4, frame: '#efece2', trim: '#e9e0cc', tw: 0.045, head: 4, course: 4, rail: every, band: '#d8cdb6', bandAt: only(0, 3), low: 0.12 },
    b: { at: [0.32, 0.16, 0.36, 0.72], cols: 2, rows: 3, frame: '#f2efe6', shut: ['#dfe2df', '#cfd6d6', '#e6e3d8'], rail: every }, mix: 0.35, mod: { ...grid, more: spandrel(0.86, 0.14, '#bdb6a6') },
    bay: 2.7, floor: 3.15, ground: ['shop', 'rustic', 'shop', 'arcade'], shop: ['#1f3b33', '#5e1f1d', '#1f2f45', '#2a2522', '#8c2f24', '#355a4c'], cornice: { d: 0.5, h: 0.45, teeth: true }, bal: { floors: f => f === 1 || f === 4, d: 0.7, rail: 0, run: true, share: 0.85 }, chimney: 0.9, pots: '#b5613c', dormer: 1, awn: ['#8c2f24', '#1f3b33', '#24405e']
  },
  london: {
    a: { at: [0.32, 0.17, 0.36, 0.62], cols: 3, rows: 4, frame: '#f6f5f0', head: 6, band: '#e6dfcf', bandAt: only(0) },
    b: { at: [0.31, 0.13, 0.38, 0.7], cols: 2, rows: 4, frame: '#fbfaf5', trim: '#f4f0e4', head: 5, rail: only(0), band: '#f1ecdf' }, mix: 'light', wallsA: ['#a9785c', '#8f5f49', '#b08a63', '#9a6650'], wallsB: ['#ece6d8', '#e4dccb', '#d9d0bd', '#efeadf'],
    mod: { ...ribbon, frame: '#50565a' }, bay: 2.6, floor: 3.1, ground: ['stoop', 'shop', 'stoop', 'shop'], shop: ['#14283c', '#1f3d2e', '#5a1b22', '#24221f', '#6d5a2a'], door: '#1c2f4a', cornice: { d: 0.3, h: 0.35, col: '#e9e2d2' }, chimney: 1, pots: '#c07a4c', bal: { floors: f => f === 0, d: 0.75, rail: 1, share: 0.3, run: true }
  },
  rome: {
    a: { at: [0.32, 0.18, 0.36, 0.58], cols: 2, rows: 2, frame: '#e2d8c4', trim: '#eadfc8', shut: ['#4a5a44', '#5b4632', '#6d5438', '#4d5f50'], head: 1 },
    b: { at: [0.31, 0.16, 0.38, 0.62], cols: 2, rows: 3, frame: '#6a5238', trim: '#efe5d0', tw: 0.07, head: 5, band: '#e4d6ba', course: 0 }, mix: 0.4, mod: { ...grid, roll: '#a08a68' },
    bay: 3.3, floor: 3.7, ground: ['rustic', 'shop', 'arcade', 'door'], shop: ['#5a4028', '#7c3a24', '#33443a', '#6a5a3a'], door: '#4a3322', eave: 0.9, cornice: { d: 0.55, h: 0.5, col: '#e4d8c0', teeth: true }, awn: ['#d8c79c', '#b5562f', '#e2dccb'], chimney: 0.4, bal: { floors: f => f === 1, d: 0.8, rail: 1, share: 0.25 }
  },
  berlin: {
    a: { at: [0.3, 0.15, 0.4, 0.64], cols: 2, rows: 2, frame: '#f4f1e8', trim: '#efe7d6', tw: 0.06, head: 5, band: '#e5dac3', more: swag('#efe7d6') },
    b: { at: [0.17, 0.24, 0.66, 0.48], cols: 3, frame: '#e9ebea', more: p => { p.shade(0, 0, 0.012, 1, 0.3); p.shade(0, 0, 1, 0.012, 0.3); } }, mix: 0.4, wallsB: ['#d3cfc4', '#c6cbc9', '#d9c9a4', '#c9b3a0', '#b9c4c2'], mod: { ...grid, at: [0.12, 0.12, 0.76, 0.76], cols: 1, frame: '#2c3033' },
    bay: 3, floor: 3.4, ground: ['shop', 'rustic', 'door', 'shop'], shop: ['#22272b', '#7a2a20', '#2b4a3c', '#c2a22c'], cornice: { d: 0.45, h: 0.5 }, bal: { floors: f => f % 2 === 0, d: 1.2, rail: 3, share: 0.35, col: '#d8cfbc' }, chimney: 0.6, pots: '#8a4a38', dormer: 0.4
  },
  washington: {
    a: { at: [0.33, 0.18, 0.34, 0.6], cols: 3, rows: 4, frame: '#f6f3ea', head: 6, shut: ['#1f2723', '#20303a', '#2a2422'] },
    b: { at: [0.24, 0.1, 0.52, 0.72], cols: 2, rows: 4, frame: '#4b5552', pil: '#ece7da', band: '#e3dccb', bandAt: f => f % 3 === 2, more: spandrel(0.84, 0.13, '#75807a') }, mix: 'light', wallsA: ['#a4644c', '#96573f', '#b07458'], wallsB: ['#e8e3d6', '#ded8c9', '#e5dfd0'], mod: { ...grid, at: [0.08, 0.2, 0.84, 0.52], cols: 2 },
    bay: 3.4, floor: 3.7, ground: ['arcade', 'stoop', 'rustic', 'shop'], shop: ['#23303a', '#3c2a22', '#2a4436'], door: '#6a1f1c', cornice: { d: 0.8, h: 0.8, col: '#ece7da', teeth: true }, chimney: 0.4, pots: '#8a4a38'
  },
  tokyo: {
    a: { at: [0.1, 0.2, 0.8, 0.42], cols: 2, frame: '#9aa0a2', ac: 0.45, more: p => { p.box(0, 0.66, 1, 0.27, '#e4e2da', false); p.shade(0, 0.93, 1, 0.03, 0.35); p.shade(0, 0.655, 1, 0.012, -0.5); for (let i = 1; i < 6; i++) p.shade(i / 6, 0.67, 0.006, 0.25, 0.12); } },
    b: { at: [0.16, 0.14, 0.68, 0.6], cols: 2, frame: '#4a4f52', more: p => { const n = 10; for (let i = 0; i < n; i++) { p.shade(0, i / n, 1, 0.006, 0.13); p.shade((i % 2 ? 0.25 : 0) + 0.02, i / n, 0.005, 0.1, 0.1); p.shade((i % 2 ? 0.25 : 0) + 0.52, i / n, 0.005, 0.1, 0.1); } }, ac: 0.25 }, mix: 0.5, wallsB: ['#c9b9a3', '#a98f78', '#b7bfc2', '#dedbd2', '#8f8478', '#d3c2ae'],
    mod: { ...ribbon, at: [0.04, 0.16, 0.92, 0.6], cols: 2 }, bay: 2.8, floor: 3, ground: ['shop', 'garage', 'shop', 'door'], shop: ['#b3202a', '#f0ead8', '#1f4f8a', '#e0a21c', '#1f6b45', '#d8571e'], cornice: { d: 0.12, h: 0.25 }, top: 'ac', sign: 'ja', chimney: 0, bal: { floors: every, d: 0.9, rail: 3, run: true, share: 0.4, col: '#dcdad2' }, awn: ['#1f3a6a', '#a5262a']
  },
  cairo: {
    a: { at: [0.3, 0.2, 0.4, 0.58], cols: 2, frame: '#7a6248', shut: ['#8a6f4c', '#5f7a62', '#6f5a40', '#4f6f7a'], ac: 0.4, more: p => { p.shade(0.1 * R(), 0.8, 0.02, 0.2, 0.12); } },
    b: { at: [0.29, 0.14, 0.42, 0.66], arch: 3, cols: 2, rows: 2, frame: '#6b4a2c', trim: '#e6d6b4', tw: 0.06, more: both(stripes(8, 'rgba(150,84,52,.2)'), lattice(0.24, 0.42, 0.52, 0.42, 9, '#7a5230')) }, mix: 0.35, mod: { ...grid, roll: '#b7a688', ac: 0.4 },
    bay: 3.1, floor: 3.2, ground: ['garage', 'shop', 'arcade', 'garage'], shop: ['#1f6a4c', '#b0402a', '#2a5a8a', '#d0a03a'], cornice: { d: 0.3, h: 0.3 }, top: 'dish', chimney: 0, bal: { floors: every, d: 1.1, rail: 3, share: 0.75, col: '#c8b08a' }, awn: ['#3a7a58', '#b0402a', '#d9cfae']
  },
  nairobi: {
    a: { at: [0.12, 0.22, 0.76, 0.5], cols: 3, frame: '#5a4e42', more: p => { p.box(0, 0.08, 1, 0.075, '#e6ddc9'); p.shade(0, 0.155, 1, 0.05, 0.4); p.box(-0.03, 0, 0.06, 1, '#e6ddc9'); } },
    b: { at: [0.2, 0.22, 0.6, 0.5], cols: 2, rows: 2, frame: '#6a3a26', band: '#a5543a' }, mix: 0.45, wallsB: ['#e3c98f', '#c98a5a', '#dfd6c2', '#9fb7a0', '#d9a878'], mod: { at: [0.08, 0.16, 0.84, 0.66], cols: 2, frame: '#4a4640', more: fins(5, '#ddd3bd') },
    bay: 3.3, floor: 3.2, ground: ['garage', 'shop', 'garage', 'shop'], shop: ['#1f7a3c', '#c2281f', '#e0a21c', '#1f4f9a', '#222'], cornice: { d: 0.5, h: 0.25, col: '#d8ccb4' }, eave: 0.6, top: 'tank', chimney: 0, bal: { floors: every, d: 1.1, rail: 3, share: 0.35, col: '#dccfb6' }, awn: ['#1f7a3c', '#c2281f', '#e0a21c']
  },
  brasilia: {
    a: { at: [0, 0.2, 1, 0.52], cols: 4, frame: '#dfe2df', band: '#f2efe6', more: p => p.shade(0, 0.72, 1, 0.03, 0.3) },
    b: { at: [0.05, 0.1, 0.9, 0.78], cols: 2, frame: '#c9c6bc', more: lattice(0, 0.05, 1, 0.88, 7, '#efebe0') }, mix: 0.4, mod: { at: [0.05, 0.06, 0.9, 0.86], cols: 1, frame: '#8f9490', more: fins(4, '#f3f0e8') },
    bay: 3.4, floor: 3.1, ground: ['pilotis', 'pilotis', 'shop', 'pilotis'], shop: ['#2a5a8a', '#d9a21c', '#2f7a4c'], cornice: { d: 0.9, h: 0.35, col: '#f3f0e8' }, chimney: 0
  },
  thimphu: {
    a: { at: [0.3, 0.3, 0.4, 0.4], cols: 1, more: rabsel }, b: { at: [0.3, 0.24, 0.4, 0.48], arch: 4, cols: 2, rows: 2, frame: '#7a4424', trim: '#a5562c', tw: 0.05, more: p => { p.box(0.2, 0.05, 0.6, 0.06, '#b5542c'); for (let i = 0; i < 9; i++) p.box(0.215 + i * 0.065, 0.06, 0.035, 0.035, i % 2 ? '#e2bb54' : '#ece5d2'); } }, mix: 0.4, mod: { at: [0.3, 0.3, 0.4, 0.4], more: rabsel },
    bay: 3.2, floor: 2.9, ground: ['dzong', 'dzong', 'dzong', 'dzong'], shop: ['#7a2a20', '#2f5a4c', '#c98a2c'], eave: 1.5, cornice: { d: 0.35, h: 0.5, col: '#8c3a24', teeth: true }, chimney: 0
  },
  madrid: {
    a: { at: [0.32, 0.12, 0.36, 0.78], cols: 2, rows: 4, frame: '#ece5d4', trim: '#efe6d2', rail: every, roll: '#7d8a5a' }, b: { at: [0.3, 0.14, 0.4, 0.74], cols: 2, rows: 3, frame: '#f4f1e8', trim: '#f0e8d6', head: 5, rail: every, band: '#eadfc6', more: (p, f, b) => { if (b % 4 !== 1) return; p.box(0.08, 0.02, 0.84, 0.96, '#f6f3ea'); for (let i = 0; i < 4; i++) p.pane(0.12 + i * 0.195, 0.08, 0.165, 0.55, { cols: 1, rows: 3, frame: '#ffffff', fw: 0.01, lit: 0.5 * +(R() < 0.4) }); p.shade(0.08, 0.7, 0.84, 0.012, 0.25); } }, mix: 0.45, mod: { ...grid, roll: '#8a9a72' },
    bay: 2.9, floor: 3.4, ground: ['shop', 'rustic', 'shop', 'door'], shop: ['#6a1f1c', '#2a3a2c', '#3a2a1c', '#a5762c'], door: '#3f2a1a', cornice: { d: 0.6, h: 0.45, teeth: true }, eave: 0.6, bal: { floors: f => f < 5, d: 0.6, rail: 1, share: 0.7 }, chimney: 0.6, pots: '#b06a48', dormer: 0.35, awn: ['#3f6a48', '#c9b98a', '#a5402c']
  },
  athens: {
    a: { at: [0.1, 0.12, 0.8, 0.78], cols: 3, frame: '#8a8f8c', roll: '#c9c2ae', ac: 0.15 }, b: { at: [0.32, 0.17, 0.36, 0.66], cols: 2, rows: 3, frame: '#4f6a72', trim: '#f4eee0', head: 2, pil: '#f4eee0', band: '#f1e9d8' }, mix: 0.3, wallsB: ['#e3b98a', '#dcaa8c', '#ecd6a6', '#cfd9d6'], mod: { ...ribbon, roll: '#b9b3a2' },
    bay: 3.2, floor: 3.1, ground: ['shop', 'garage', 'pilotis', 'door'], shop: ['#1f5a8a', '#a5402c', '#2a6a5a', '#3a3a3a'], cornice: { d: 0.35, h: 0.3 }, bal: { floors: every, d: 1.4, rail: 1, run: true, share: 0.85, col: '#ece6d8' }, top: 'solar', chimney: 0, awn: ['#d98a3c', '#3f7a58', '#cfc3a0', '#5a86a5']
  },
  lisbon: {
    a: { at: [0.33, 0.13, 0.34, 0.76], cols: 2, rows: 4, frame: '#f4f1e6', trim: '#ece4d2', tw: 0.055, rail: every }, b: { at: [0.32, 0.17, 0.36, 0.64], cols: 2, rows: 3, frame: '#2f6a52', trim: '#f1ebdc', tw: 0.055, band: '#f1ebdc', bandAt: only(0) }, mix: 0.5, wallsA: ['#7fa6cc', '#8fbf9f', '#e2c25c', '#c9d8e2', '#6f9ac2', '#d9b9a0'], wallsB: ['#f3e2b8', '#f1c98a', '#efb7a0', '#f6f0e4', '#e9a58c', '#cfe0dc'], mod: { ...grid, roll: '#d9d2c0' },
    bay: 2.7, floor: 3.1, ground: ['shop', 'door', 'door', 'arcade'], shop: ['#2f5a4a', '#7a2a24', '#24405e', '#a5762c'], door: '#2f5f4c', eave: 0.55, cornice: { d: 0.3, h: 0.3, col: '#f1ebdc' }, bal: { floors: f => f < 4, d: 0.45, rail: 1, share: 0.6 }, chimney: 0.7, pots: '#c06a45', dormer: 0.3
  },
  vienna: {
    a: { at: [0.32, 0.17, 0.36, 0.62], cols: 2, rows: 2, frame: '#f6f3ea', trim: '#f2ebdb', tw: 0.065, head: 5, band: '#efe6d2', course: 0, more: swag('#f2ebdb') }, b: { at: [0.31, 0.16, 0.38, 0.62], arch: 2, cols: 2, rows: 2, frame: '#3f6a5a', trim: '#f6f1e4', more: (p, f, b) => { if (b % 2) return; for (const x of [0.12, 0.88]) for (const g of [p.c, p.s]) { g.fillStyle = g === p.c ? '#c9a03c' : '#ffdd00'; g.beginPath(); g.arc(x, 0.12, 0.05, 0, 7); g.fill(); g.fillRect(x - 0.008, 0.17, 0.016, 0.16); } } }, mix: 0.25, wallsB: ['#f1ece0', '#e9efe6', '#f3ead2'], mod: grid,
    bay: 3, floor: 3.7, ground: ['rustic', 'shop', 'rustic', 'arcade'], shop: ['#1d2a24', '#3a2420', '#22303f', '#5a4a24'], door: '#3a2a1c', cornice: { d: 0.8, h: 0.7, teeth: true }, bal: { floors: f => f === 1, d: 0.9, rail: 0, share: 0.35 }, chimney: 0.7, pots: '#9a5a44', dormer: 0.5
  },
  prague: {
    a: { at: [0.32, 0.18, 0.36, 0.58], cols: 2, rows: 3, frame: '#fbf8ee', trim: '#fbf6e8', tw: 0.07, head: 3, band: '#f6eeda', more: swag('#fbf6e8') }, b: { at: [0.33, 0.2, 0.34, 0.54], cols: 2, rows: 2, frame: '#f4efe0', trim: '#efe6d0', more: p => { const n = 6, c = p.c; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i / n, y = j / n, s = 1 / n; if (x + s > 0.24 && x < 0.76 && y + s > 0.1 && y < 0.84) continue; c.fillStyle = 'rgba(70,52,40,.42)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + s, y); c.lineTo(x, y + s); c.fill(); } } }, mix: 0.2, wallsA: ['#ecd08c', '#e8b48c', '#cfdcb4', '#f1e4c4', '#e0a890', '#d2dde0', '#f0d6a8'], wallsB: ['#eadfc6', '#e4d6b8'], mod: grid,
    bay: 2.9, floor: 3.4, ground: ['arcade', 'shop', 'rustic', 'door'], shop: ['#5a2420', '#2a4436', '#3a2f22', '#7a5a24'], door: '#4a3020', eave: 0.6, cornice: { d: 0.45, h: 0.5, col: '#f6eeda' }, chimney: 0.9, pots: '#b5563a', dormer: 0.8
  },
  amsterdam: {
    a: { at: [0.17, 0.12, 0.66, 0.72], cols: 2, rows: 3, frame: '#fbfaf4', head: 6 }, b: { at: [0.2, 0.16, 0.6, 0.64], cols: 2, rows: 2, frame: '#f6f4ea', arch: 2, shut: ['#7a231d', '#1f4434', '#24382f'] }, mix: 0.25, wallsA: ['#8a4f3c', '#7a4335', '#9c5f47', '#6b3f34', '#5d4038', '#4c3a36', '#b98f6a', '#a5583f'], mod: grid,
    bay: 1.95, floor: 3.05, ground: ['stoop', 'shop', 'stoop', 'stoop'], shop: ['#1c3a2e', '#24262a', '#5a1f1c', '#1f3350'], door: '#1c3a2e', cornice: { d: 0.35, h: 0.45, col: '#f4f1e6' }, gable: true, chimney: 0.5, pots: '#b5633f', dormer: 0.2
  },
  budapest: {
    a: { at: [0.3, 0.15, 0.4, 0.66], pair: true, arch: 1, cols: 2, rows: 2, frame: '#6a4e34', trim: '#eee2c8', tw: 0.035, band: '#e9dcbf' }, b: { at: [0.31, 0.16, 0.38, 0.64], cols: 2, rows: 2, frame: '#f1ebda', trim: '#f1e9d6', tw: 0.06, head: 5, more: (p, f) => { if (f % 2) return; tiles(p, 0, 0.86, 1, 0.12, 9, '#3f7a6a', '#d9a83c'); p.s.fillStyle = '#ffdd00'; p.s.fillRect(0, 0.86, 1, 0.11); } }, mix: 0.45, mod: grid,
    bay: 3.1, floor: 3.7, ground: ['arcade', 'rustic', 'shop', 'rustic'], shop: ['#3a2420', '#24382f', '#5a4420', '#22303f'], door: '#4a3020', cornice: { d: 0.75, h: 0.7, teeth: true }, bal: { floors: f => f === 0 || f === 2, d: 0.9, rail: 0, share: 0.45 }, chimney: 0.7, pots: '#9a5a44', dormer: 0.4
  },
  seoul: {
    a: { at: [0.03, 0.18, 0.94, 0.5], cols: 3, frame: '#6a7072', ac: 0.2, more: (p, f, b) => { if (R() > 0.55) return; const c = ['#c9252c', '#1f5fae', '#e6b21c', '#1f8a4c', '#e9e6dc', '#e06a1c', '#6a2f8a'][(b * 5 + f * 3) % 7]; p.box(0.04, 0.74, 0.92, 0.2, c); p.e.fillStyle = c; p.e.globalAlpha = 0.8; p.e.fillRect(0.04, 0.74, 0.92, 0.2); p.e.globalAlpha = 1; const w = HANGUL[(b + f) % HANGUL.length]; w.forEach((q, i) => { for (const g of [p.c, p.e]) glyph(g, q, 0.24 + i * 0.27, 0.765, 0.15, c === '#e9e6dc' || c === '#e6b21c' ? '#1c1c1c' : '#ffffff', 0.13); }); } },
    b: { at: [0.18, 0.24, 0.64, 0.44], cols: 2, frame: '#eceae2', band: '#d8d2c4', ac: 0.15 }, mix: 0.35, wallsB: ['#a5583f', '#b4694c', '#8f4c3a', '#c98f6c'], mod: { ...ribbon, at: [0, 0.12, 1, 0.62], cols: 3, frame: '#3f474b' },
    bay: 3, floor: 3.2, ground: ['shop', 'shop', 'pilotis', 'garage'], shop: ['#c9252c', '#1f5fae', '#e6b21c', '#1f8a4c', '#2a2a2c', '#e06a1c'], cornice: { d: 0.12, h: 0.25 }, top: 'green', sign: 'ko', chimney: 0, awn: ['#1f5fae', '#c9252c']
  },
  ottawa: {
    a: { at: [0.32, 0.17, 0.36, 0.62], arch: 2, cols: 2, rows: 2, frame: '#f2efe4', head: 0, trim: '#d9cdb0', tw: 0.05, band: '#cbbd9c', bandAt: f => f % 2 === 0 }, b: { at: [0.3, 0.13, 0.4, 0.7], arch: 3, cols: 2, rows: 3, frame: '#4a5a52', trim: '#e2d8bf', tw: 0.055, course: 5 }, mix: 'light', wallsA: ['#a25c42', '#8f4e3a', '#b0704f'], wallsB: ['#c9b68f', '#bfae8a', '#d4c5a2', '#a99c80'], mod: { at: [0.1, 0.18, 0.8, 0.58], cols: 2, frame: '#3a4144', band: '#cfcabd' },
    bay: 3.1, floor: 3.5, ground: ['shop', 'stoop', 'rustic', 'shop'], shop: ['#22303a', '#5a2420', '#2a4436', '#7a5a24'], door: '#2a4a3c', cornice: { d: 0.5, h: 0.5, teeth: true }, chimney: 0.5, pots: '#8a4a38', dormer: 0.6
  },
  buenosaires: {
    a: { at: [0.31, 0.12, 0.38, 0.78], cols: 2, rows: 4, frame: '#ece6d6', trim: '#f1eada', tw: 0.05, head: 5, rail: every, band: '#e9e0cb' }, b: { at: [0.1, 0.13, 0.8, 0.77], cols: 3, frame: '#d8d5cc', roll: '#cfc6ae' }, mix: 0.55, mod: { ...ribbon, roll: '#c2bba8' },
    bay: 3, floor: 3.05, ground: ['shop', 'rustic', 'shop', 'door'], shop: ['#1f3a5a', '#5a1f1c', '#2a2a2a', '#2f5a44', '#a5762c'], door: '#2a2622', cornice: { d: 0.55, h: 0.5, teeth: true }, bal: { floors: every, d: 1.0, rail: 1, share: 0.7, run: true, col: '#e4dcca' }, dormer: 0.6, chimney: 0.2, top: 'tank', awn: ['#5a8ac2', '#7a231d', '#d8cfb4']
  }
};
export const styleOf = (id: string): Look3 => ({ ...DEF, ...STYLES[id] });

/* ---------- a few words in Japanese and Korean, as strokes: no font needed ---------- */
type Glyph = number[][];
const J: Record<string, Glyph> = { ra: [[.2, .15, .8, .15], [.15, .4, .85, .4, .7, .75, .35, .95]], bar: [[.5, .08, .5, .92]], me: [[.75, .1, .55, .55, .15, .9], [.25, .35, .8, .8]], n: [[.15, .2, .4, .35], [.15, .9, .55, .75, .9, .3]], ka: [[.15, .3, .85, .3, .75, .9, .6, .85], [.45, .08, .42, .5, .15, .92]], fu: [[.15, .2, .85, .2, .7, .65, .3, .93]], e: [[.25, .45, .75, .45], [.5, .45, .5, .85], [.18, .85, .82, .85]], ho: [[.15, .3, .85, .3], [.5, .08, .5, .92], [.3, .5, .15, .75], [.7, .5, .85, .75]], te: [[.28, .15, .72, .15], [.12, .4, .88, .4], [.52, .4, .48, .7, .25, .93]], ru: [[.3, .2, .3, .6, .1, .9], [.6, .1, .6, .88, .92, .6]], o: [[.12, .3, .88, .3], [.62, .08, .62, .92], [.6, .32, .15, .8]], ke: [[.3, .1, .12, .5], [.25, .32, .9, .32], [.62, .32, .55, .7, .3, .93]] };
const O = (x: number, y: number, r: number) => { const o: number[] = []; for (let i = 0; i <= 12; i++) o.push(x + Math.cos(i / 6 * Math.PI) * r, y + Math.sin(i / 6 * Math.PI) * r); return o; };
const KANA: Glyph[][] = [[J.ra, J.bar, J.me, J.n], [J.ka, J.fu, J.e], [J.ho, J.te, J.ru], [J.ka, J.ra, J.o, J.ke]];      // ramen, cafe, hotel, karaoke
const HANGUL: Glyph[][] = [      // cafe, pharmacy, chicken, hotel
  [[[.1, .2, .5, .2, .4, .55, .1, .85], [.12, .48, .45, .48], [.7, .08, .7, .95], [.7, .48, .92, .48]], [[.08, .22, .48, .22], [.08, .78, .48, .78], [.2, .22, .2, .78], [.36, .22, .36, .78], [.5, .5, .66, .5], [.66, .1, .66, .92], [.85, .05, .85, .95]]],
  [[O(.28, .3, .17), [.65, .05, .65, .6], [.65, .2, .88, .2], [.65, .4, .88, .4], [.2, .7, .72, .7, .72, .97]], [[.25, .08, .75, .08, .72, .3], [.1, .42, .9, .42], [.5, .42, .5, .62], [.25, .7, .75, .7, .72, .97]]],
  [[[.25, .08, .4, .08], [.1, .25, .55, .25], [.33, .25, .08, .85], [.33, .5, .56, .82], [.8, .05, .8, .95]], [[.12, .1, .5, .1, .42, .35, .15, .6], [.15, .32, .45, .32], [.8, .05, .8, .65], [.2, .68, .2, .94, .85, .94]]],
  [[[.35, .05, .65, .05], [.15, .2, .85, .2], O(.5, .42, .14), [.5, .62, .5, .8], [.08, .82, .92, .82]], [[.1, .08, .45, .08], [.1, .3, .45, .3], [.45, .55, .1, .55, .1, .08], [.48, .3, .62, .3], [.62, .05, .62, .6], [.82, .05, .82, .6], [.2, .68, .8, .68, .8, .81, .2, .81, .2, .95, .82, .95]]]
];
function glyph(g: G, q: Glyph, x: number, y: number, s: number, col: string, lw = 0.12) { g.strokeStyle = col; g.lineWidth = s * lw; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (const p of q) for (let i = 0; i < p.length; i += 2) g[i ? 'lineTo' : 'moveTo'](x + p[i] * s, y + p[i + 1] * s); g.stroke(); }

/* ---------- pictures ---------- */
export interface Skin { map: THREE.Texture; em: THREE.Texture; rough: THREE.Texture }
function sheet(w: number, h: number, draw: (p: Pen) => void): Skin {
  const mk = (W: number, H: number, bg: string) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, W, H); return g; }, c = mk(w, h, '#fff'), s = mk(w / 2, h / 2, '#00dd00'), e = mk(w / 2, h / 2, '#000');
  for (let i = 0; i < 5000; i++) { c.fillStyle = `rgba(0,0,0,${R() * 0.045})`; c.fillRect(R() * w, R() * h, 3, 3); } draw(new Pen(c, s, e));
  for (const [g, k, b] of [[c, 1, '#fff'], [s, 0.5, '#00dd00'], [e, 0.5, '#000']] as const) { g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = b; g.fillRect(0, h - 10, 10, 10); }      // texel 0,0 = plain wall
  const t = (g: G, srgb: boolean) => { const q = new THREE.CanvasTexture(g.canvas); q.wrapS = q.wrapT = THREE.RepeatWrapping; if (srgb) q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 8; return q; }; return { map: t(c, true), em: t(e, true), rough: t(s, false) };
}
/** 8 bays x 8 floors. */
export function wallSkin(w: Win, S: number, seed: number, id: string): Skin {
  sd = seed; return sheet(S * 8, S * 8, p => { for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) { p.at(S, b, r); if (id === 'lisbon' && seed === 11) tiles(p, 0, 0, 1, 1, 9, 'rgb(255,255,255)', 'rgb(168,176,196)'); } for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) { p.at(S, b, r); window3(p, w, 7 - r, b); } });
}
/** Curtain walls: glass from floor to floor. */
export function glassSkin(S: number, seed: number): Skin {
  sd = seed; return sheet(S * 8, S * 8, p => { for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) { p.at(S, b, r); const t = R(), l = R() < 0.42 ? 0.5 + R() * 0.4 : 0, c = p.c; const q = c.createLinearGradient(0, 0, 0.4, 1); q.addColorStop(0, '#93a8b2'); q.addColorStop(1, '#4d606b'); c.fillStyle = q; c.fillRect(0, 0, 1, 1); p.s.fillStyle = '#002200'; p.s.fillRect(0, 0, 1, 1); if (t > 0.7) p.shade(0, 0, 1, 0.3 + t * 0.3, -0.2); p.shade(0, 0.8, 1, 0.2, 0.35); if (l) { p.e.fillStyle = t < 0.3 ? `rgba(196,218,255,${l})` : `rgba(255,212,150,${l})`; p.e.fillRect(0.02, 0.03, 0.96, 0.74); } for (const x of [0, 0.5]) { p.c.fillStyle = 'rgba(214,224,230,.85)'; p.c.fillRect(x - 0.012, 0, 0.024, 1); p.c.fillRect(x + 0.988, 0, 0.024, 1); } p.c.fillRect(0, 0.79, 1, 0.02); p.c.fillRect(0, 0.985, 1, 0.025); } });
}

export const GROUND = { top: 4.1, low: 1.2, all: 5.3 };
/** Ground floors: 8 bays x 4 kinds. Row k from the bottom = kind k. 1 row = 5.3 m, of which 1.2 m below the street (slopes). */
export function groundSkin(st: Look3, S: number, id: string): Skin {
  sd = 99; words = SHOPS[id] ?? ['CAFE', 'BAKERY', 'BOOKS', 'PHARMACY']; const Y = (m: number) => (GROUND.top - m) / GROUND.all, H = (m: number) => m / GROUND.all;
  return sheet(S * 8, S * 4, p => { for (let k = 0; k < 4; k++) for (let b = 0; b < 8; b++) { p.at(S, b, 3 - k); GF[st.ground[k]](p, b, st, Y, H); p.box(0, Y(0.35), 1, H(1.6), '#a39c90', false); p.shade(0, Y(0.35), 1, 0.01, -0.4); p.shade(0, Y(0.1), 1, H(0.12), 0.18); p.box(0, 0, 1, 0.045, '#e9e3d6', false); p.shade(0, 0.045, 1, 0.02, 0.28); } });
}
type Gf = (p: Pen, b: number, st: Look3, Y: (m: number) => number, H: (m: number) => number) => void;
/** Shelves with goods behind the glass. */
const goods = (p: Pen, x: number, y: number, w: number, h: number) => { const g = p.c; for (let r = 1; r < 4; r++) { const Y = y + h * (r / 3); g.fillStyle = 'rgba(214,190,150,.55)'; g.fillRect(x, Y - 0.012, w, 0.012); for (let X = x + 0.01; X < x + w - 0.03;) { const s = 0.02 + R() * 0.04, k = h * (0.1 + R() * 0.13); if (R() < 0.82) { g.fillStyle = ['rgba(176,72,52,.6)', 'rgba(206,170,84,.6)', 'rgba(226,218,200,.6)', 'rgba(84,120,92,.6)', 'rgba(92,110,146,.6)'][Math.floor(R() * 5)]; g.fillRect(X, Y - 0.012 - k, s, k); } X += s + 0.008; } } };
/** What is written over the shops: cafe, bakery, books, pharmacy in the language of the city. Japanese and Korean are drawn (see below). */
const SHOPS: Record<string, string[]> = {
  paris: ['BOULANGERIE', 'CAFÉ', 'LIBRAIRIE', 'PHARMACIE'], london: ['BAKERY', 'THE CROWN', 'BOOKSHOP', 'CHEMIST'], rome: ['PANETTERIA', 'CAFFÈ', 'LIBRERIA', 'FARMACIA'], berlin: ['BÄCKEREI', 'CAFÉ', 'BUCHLADEN', 'APOTHEKE'], washington: ['BAKERY', 'COFFEE', 'BOOKS', 'DRUGSTORE'],
  tokyo: ['ja0', 'ja1', 'ja2', 'ja3'], seoul: ['ko0', 'ko1', 'ko2', 'ko3'], cairo: ['مخبز', 'قهوة', 'مكتبة', 'صيدلية'], nairobi: ['MKATE', 'MKAHAWA', 'VITABU', 'DUKA LA DAWA'], brasilia: ['PADARIA', 'CAFÉ', 'LIVRARIA', 'FARMÁCIA'], thimphu: ['BAKERY', 'TEA HOUSE', 'HANDICRAFTS', 'PHARMACY'],
  madrid: ['PANADERÍA', 'CAFÉ', 'LIBRERÍA', 'FARMACIA'], athens: ['ΦΟΥΡΝΟΣ', 'ΚΑΦΕ', 'ΒΙΒΛΙΑ', 'ΦΑΡΜΑΚΕΙΟ'], lisbon: ['PADARIA', 'CAFÉ', 'LIVRARIA', 'FARMÁCIA'], vienna: ['BÄCKEREI', 'KAFFEEHAUS', 'BÜCHER', 'APOTHEKE'], prague: ['PEKÁRNA', 'KAVÁRNA', 'KNIHY', 'LÉKÁRNA'],
  amsterdam: ['BAKKERIJ', 'CAFÉ', 'BOEKEN', 'APOTHEEK'], budapest: ['PÉKSÉG', 'KÁVÉHÁZ', 'KÖNYVEK', 'GYÓGYSZERTÁR'], ottawa: ['BOULANGERIE', 'COFFEE', 'LIBRAIRIE', 'PHARMACY'], buenosaires: ['PANADERÍA', 'CAFÉ', 'LIBROS', 'FARMACIA']
};
let words: string[] = [];
function say(p: Pen, t: string, x: number, y: number, w: number, h: number, col: string) {
  const m = /^(ja|ko)(\d)$/.exec(t); for (const g of [p.c, p.e]) { if (m) { const q = (m[1] === 'ja' ? KANA : HANGUL)[+m[2]], s = Math.min(h, w / q.length); q.forEach((c, i) => glyph(g, m[1] === 'ja' && c === J.bar ? [[.1, .5, .9, .5]] : c, x + (i - q.length / 2) * s, y - s / 2, s * 0.9, col, 0.13)); continue; }
    g.save(); g.translate(x, y); g.scale(0.01, 0.01); g.font = `600 ${h * 100}px Georgia, "Times New Roman", serif`; const k = Math.min(1, w * 100 / g.measureText(t).width); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, 0, 0); g.restore(); }
}
const leafDoor = (p: Pen, x: number, w: number, y0: number, y1: number, col: string, arch = 0) => { for (const g of [p.c, p.s]) { g.fillStyle = g === p.c ? col : '#ff9900'; p.shape(g, x, y1, w, y0 - y1, arch); g.fill(); } p.shade(x + w / 2 - 0.006, y1, 0.012, y0 - y1, 0.5); for (const s of [0, 1]) for (const [a, h] of [[0.18, 0.3], [0.56, 0.34]]) { const X = x + w * (0.08 + s * 0.48), W = w * 0.36, T = y1 + (y0 - y1) * a, Q = (y0 - y1) * h; p.shade(X, T, W, Q, 0.22); p.shade(X, T + Q, W, 0.01, -0.3); } p.box(x + w * 0.55, y1 + (y0 - y1) * 0.55, 0.02, 0.02, '#d9b45a'); };
const GF: Record<string, Gf> = {
  shop(p, b, st, Y, H) {
    const c = st.shop[(b >> 1) % st.shop.length], light = parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) > 330; p.box(0, Y(3.95), 1, H(3.95), c); p.shade(0, Y(3.15), 1, 0.014, 0.4); p.shade(0, Y(3.9), 1, 0.012, -0.3); const door = b % 4 === 1;
    p.pane(0.07, Y(2.95), 0.86, H(door ? 2.9 : 2.35), { cols: door ? 2 : 1, frame: c, fw: 0.016, lit: R() < 0.8 ? 0.95 : 0.25, warm: R() }); if (!door) goods(p, 0.1, Y(2.4), 0.8, H(1.75)); else p.box(0.4, Y(1.15), 0.02, H(0.35), '#d9c27a');
    if (b % 2) say(p, words[(b >> 1) % words.length], 0, Y(3.54), 1.7, H(0.44), light ? '#26221c' : '#f3ead0');
    p.shade(0, Y(3.95), 0.02, H(3.95), -0.15); p.shade(0.98, Y(3.95), 0.02, H(3.95), 0.25);
  },
  door(p, b, st, Y, H) { const w = st.a; if (b % 4 === 1) { p.box(0.24, Y(3.2), 0.52, H(3.2), w.trim ?? '#e6dfce'); leafDoor(p, 0.31, 0.38, Y(0), Y(2.5), st.door ?? '#4a3a2a'); p.pane(0.31, Y(3.05), 0.38, H(0.45), { cols: 3, fw: 0.008, lit: 0.8 }); } else { if (w.trim) p.box(0.27, Y(3.25), 0.46, H(2.35), w.trim); p.pane(0.32, Y(3.1), 0.36, H(2.05), { frame: w.frame, cols: 2, rows: 2, lit: R() < 0.4 ? 0.7 : 0, drape: R() }); p.lines([0.32, Y(2.5), 0.68, Y(2.5), 0.41, Y(3.1), 0.41, Y(1.05), 0.5, Y(3.1), 0.5, Y(1.05), 0.59, Y(3.1), 0.59, Y(1.05)], '#2a2a2a', 0.009); } },
  stoop(p, b, st, Y, H) { if (b % 3 === 1) { p.box(0.12, Y(3.7), 0.76, H(3.7), '#f4f1e6'); p.shade(0.12, Y(3.45), 0.76, 0.016, 0.3); leafDoor(p, 0.26, 0.48, Y(0.45), Y(2.75), st.door ?? '#1c2f4a'); p.pane(0.26, Y(3.35), 0.48, H(0.5), { arch: 1, cols: 3, fw: 0.01, lit: 0.9 }); for (let i = 0; i < 3; i++) p.box(0.08 + i * 0.03, Y(0.15 * (i + 1)), 0.84 - i * 0.06, H(0.15), ['#8f8a80', '#a19b90', '#b3ada2'][i]); } else { p.pane(0.2, Y(3.35), 0.6, H(2.3), { frame: '#fbfaf4', fw: 0.03, cols: 2, rows: 3, lit: R() < 0.5 ? 0.75 : 0, drape: R() }); p.box(0.16, Y(1.02), 0.68, 0.03, '#efeadc'); p.pane(0.28, Y(0.62), 0.44, H(0.4), { cols: 3, fw: 0.01, frame: '#d9d4c6' }); } },
  rustic(p, b, st, Y, H) { for (let i = 0; i < 8; i++) { p.shade(0, Y(4 - i * 0.5), 1, 0.014, 0.3); p.shade(0, Y(4 - i * 0.5) + 0.014, 1, 0.01, -0.4); if (i < 7) p.shade(i % 2 ? 0.03 : 0.12, Y(4 - i * 0.5), 0.01, H(0.5), 0.22); } const c = st.a.trim ?? '#e6dcc6'; if (b % 4 === 2) { for (const g of [p.c, p.s]) { g.fillStyle = g === p.c ? c : '#ffdd00'; p.shape(g, 0.16, Y(3.6), 0.68, H(3.6), 1, 0.05); g.fill(); } leafDoor(p, 0.18, 0.64, Y(0), Y(3.55), st.door ?? '#3f2c1c', 1); p.poly([0.45, Y(4), 0.55, Y(4), 0.53, Y(3.4), 0.47, Y(3.4)], c); } else { p.pane(0.26, Y(3.4), 0.48, H(2.5), { arch: 1, frame: st.a.frame, cols: 2, rows: 3, lit: R() < 0.5 ? 0.8 : 0, drape: R() * 0.6, fw: 0.03 }); p.poly([0.46, Y(3.75), 0.54, Y(3.75), 0.525, Y(3.35), 0.475, Y(3.35)], c); p.box(0.2, Y(0.92), 0.6, 0.03, c); } },
  arcade(p, b, st, Y, H) { p.c.fillStyle = 'rgba(0,0,0,.2)'; p.shape(p.c, 0.12, Y(3.6), 0.76, H(3.6), 1, 0.055); p.c.fill(); const c = st.a.trim ?? '#e9dfca'; for (const g of [p.c, p.s]) { g.fillStyle = g === p.c ? c : '#ffdd00'; p.shape(g, 0.13, Y(3.55), 0.74, H(3.55), 1, 0.045); g.fill(); g.fillStyle = g === p.c ? '#2b241d' : '#ffdd00'; p.shape(g, 0.13, Y(3.55), 0.74, H(3.55), 1); g.fill(); } const q = p.c.createLinearGradient(0, Y(3.5), 0, Y(0)); q.addColorStop(0, 'rgba(0,0,0,.5)'); q.addColorStop(1, 'rgba(150,130,100,.45)'); p.c.fillStyle = q; p.shape(p.c, 0.13, Y(3.55), 0.74, H(3.55), 1); p.c.fill(); p.pane(0.26, Y(2.5), 0.48, H(2.4), { cols: 2, frame: st.shop[b % st.shop.length], lit: 0.8, warm: 0.5 }); p.e.fillStyle = 'rgba(255,190,110,.3)'; p.shape(p.e, 0.13, Y(3.55), 0.74, H(3.55), 1); p.e.fill(); p.box(-0.08, Y(2.35), 0.2, 0.03, c); p.box(0.88, Y(2.35), 0.2, 0.03, c); },
  garage(p, b, st, Y, H) { const c = st.shop[(b * 3) % st.shop.length]; p.box(0.03, Y(3.7), 0.94, H(0.7), c); p.e.fillStyle = c; p.e.globalAlpha = 0.7; p.e.fillRect(0.03, Y(3.7), 0.94, H(0.7)); p.e.globalAlpha = 1; say(p, words[(b + 1) % words.length], 0.5, Y(3.35), 0.82, H(0.36), parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) > 330 ? '#26221c' : '#fff'); if (b % 3 === 0) { p.box(0.07, Y(2.9), 0.86, H(2.9), '#8f9695'); for (let i = 0; i < 24; i++) p.shade(0.07, Y(2.9 - i * 0.12), 0.86, 0.008, 0.2); } else { p.box(0.07, Y(2.9), 0.86, H(2.9), '#2e2822'); p.box(0.07, Y(2.9), 0.86, H(0.3), '#8f9695'); p.e.fillStyle = 'rgba(255,240,210,.85)'; p.e.fillRect(0.07, Y(2.6), 0.86, H(2.6)); goods(p, 0.1, Y(2.4), 0.8, H(2.3)); goods(p, 0.1, Y(1.5), 0.8, H(1.5)); } p.shade(0.07, Y(2.9), 0.86, 0.03, 0.4); },
  pilotis(p, b, st, Y, H) { p.box(0, Y(3.7), 1, H(3.7), '#4a4844'); p.pane(0.14, Y(3.2), 0.72, H(3.1), { cols: 3, frame: '#6a6a66', lit: 0.6, drape: 0.2 }); p.shade(0, Y(3.7), 1, H(0.6), 0.45); p.box(0, Y(3.7), 0.09, H(3.7), '#efece4'); p.shade(0.07, Y(3.7), 0.03, H(3.7), 0.3); if (b % 4 === 2) leafDoor(p, 0.4, 0.3, Y(0), Y(2.4), '#6a4a30'); },
  plain(p, b, st, Y, H) { p.pane(0.25, Y(3), 0.5, H(1.7), { frame: st.a.frame, cols: 2, lit: R() < 0.4 ? 0.7 : 0, drape: R() }); },
  dzong(p, b, st, Y, H) { p.box(0, Y(4.05), 1, H(0.3), '#8c3a24'); for (let i = 0; i < 12; i++) p.box(0.02 + i * 0.083, Y(4), 0.045, H(0.18), i % 2 ? '#e2bb54' : '#ece5d2'); if (b % 4 === 1) { p.box(0.2, Y(3.2), 0.6, H(3.2), '#8a4a26'); p.box(0.2, Y(3.2), 0.6, H(0.3), '#c98a2c'); leafDoor(p, 0.29, 0.42, Y(0), Y(2.6), '#5a2418'); } else if (b % 2) { p.box(0.26, Y(3), 0.48, H(1.75), '#7a4424'); p.pane(0.32, Y(2.8), 0.36, H(1.35), { arch: 4, cols: 2, frame: '#c98f4a', lit: R() < 0.5 ? 0.8 : 0 }); } }
};

/* ---------- parts that stick out: railings, awnings, dormers, signs on one picture ---------- */
export const PART = { iron: 0, bars: 1, wood: 2, awning: 3, dormer: 4, sign: 5, plain: 7, teeth: 8 };
/** 1024 x 1024 with strips; `v` of a strip runs from [0] (bottom) to [1] (top). */
export const STRIP: Record<keyof typeof PART, [number, number]> = { iron: [0.908, 0.998], bars: [0.814, 0.904], wood: [0.72, 0.81], awning: [0.627, 0.716], dormer: [0.502, 0.622], sign: [0.127, 0.498], plain: [0.07, 0.12], teeth: [0.004, 0.056] };
export function partSkin(sign?: 'ja' | 'ko'): { map: THREE.Texture; em: THREE.Texture } {
  sd = 31; const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; return c.getContext('2d')!; }, g = mk(), e = mk(); e.fillStyle = '#000'; e.fillRect(0, 0, 1024, 1024); const I = '#ffffff';
  g.strokeStyle = g.fillStyle = I; g.lineWidth = 3.4; for (const [y, k] of [[2, 0], [98, 1]]) { g.fillRect(0, y, 1024, 7); g.fillRect(0, y + 84, 1024, 7); if (!k) g.fillRect(0, y + 17, 1024, 4); for (let x = 0; x < 1024; x += 16) g.fillRect(x + 6, y, 4, 90); if (!k) for (let x = 0; x < 1024; x += 64) { for (const [a, b, r] of [[16, 40, 10], [16, 62, 10], [48, 51, 14]]) { g.beginPath(); g.arc(x + a, y + b, r, 0, 7); g.stroke(); } } }
  for (let x = 0; x < 1024; x += 16) { g.fillRect(x, 196, 7, 90); } for (let y = 196; y < 286; y += 15) g.fillRect(0, y, 1024, 6);
  for (let x = 0; x < 1024; x += 64) { g.fillStyle = '#fff'; g.fillRect(x, 290, 32, 94); g.fillStyle = '#b9b9b9'; g.fillRect(x + 32, 290, 32, 94); }
  for (let i = 0; i < 8; i++) { const x = i * 128; g.fillStyle = '#e9e6dc'; g.fillRect(x, 384, 128, 128); g.fillStyle = '#2b3a43'; g.fillRect(x + 20, 400, 88, 104); g.fillStyle = 'rgba(150,175,190,.35)'; g.beginPath(); g.moveTo(x + 20, 400); g.lineTo(x + 80, 400); g.lineTo(x + 20, 480); g.fill(); g.fillStyle = '#e9e6dc'; g.fillRect(x + 60, 400, 8, 104); g.fillRect(x + 20, 432, 88, 5); g.fillRect(x + 20, 468, 88, 5); if (i % 3 === 0) { e.fillStyle = 'rgba(255,205,140,.8)'; e.fillRect(x + 20, 400, 40, 104); e.fillRect(x + 68, 400, 40, 104); } }
  const words = sign === 'ko' ? HANGUL : KANA, cols = [['#c9252c', '#fff'], ['#f4f0e2', '#1c1c1c'], ['#1f4f9a', '#fff'], ['#e9b81c', '#7a1414'], ['#157a46', '#fff'], ['#1a1a1e', '#ff5a7a'], ['#e06a1c', '#fff'], ['#f6f3ea', '#c9252c']];
  for (let i = 0; i < 8; i++) { const [a, b] = cols[i], x = i * 128, w = words[i % 4], s = Math.min(96, 340 / w.length); for (const q of [g, e]) { q.fillStyle = a; q.globalAlpha = q === e ? 0.85 : 1; q.fillRect(x, 512, 128, 384); q.globalAlpha = 1; q.strokeStyle = b; q.lineWidth = 4; q.strokeRect(x + 8, 520, 112, 368); w.forEach((c, k) => glyph(q, c, x + 64 - s / 2 + 4, 536 + k * (344 / w.length), s * 0.88, b, 0.13)); } }
  g.fillStyle = '#fff'; g.fillRect(0, 896, 1024, 64); g.fillStyle = '#a9a9a9'; g.fillRect(0, 960, 1024, 64); for (let x = 0; x < 1024; x += 32) { g.fillStyle = '#fff'; g.fillRect(x, 960, 18, 50); g.fillStyle = '#7d7d7d'; g.fillRect(x + 18, 960, 5, 50); } const t = (q: G) => { const c = new THREE.CanvasTexture(q.canvas); c.wrapS = THREE.RepeatWrapping; c.colorSpace = THREE.SRGBColorSpace; c.anisotropy = 8; return c; }; return { map: t(g), em: t(e) };
}
