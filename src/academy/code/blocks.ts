import { block, infoOf, type Block, type BlockOp } from './script';
import { C, MONO, SANS, type Panel } from '../ui/panel';

// The block side of the code screen: stack blocks by clicking, or drag them where you want them.
export const HUE: Record<BlockOp, string> = { takeoff: '#2f7fe0', land: '#2f7fe0', forward: '#1497b8', back: '#1497b8', left: '#1497b8', right: '#1497b8', up: '#1497b8', down: '#1497b8', turn_left: '#8a5ce0', turn_right: '#8a5ce0', wait: '#5d7384', repeat: '#d98a12', while: '#d9601f' };
const ICON: Record<BlockOp, string> = { takeoff: '⏶', land: '⏷', forward: '↑', back: '↓', left: '←', right: '→', up: '⤒', down: '⤓', turn_left: '↺', turn_right: '↻', wait: '◷', repeat: '⟳', while: '⇥' };
export const UNIT = { cm: 'cm', deg: '°', s: 's' };
const RH = 62, FOOT = 26, EMPTY = 46, GAP = 6, IND = 38;
interface Row { b: Block; list: Block[]; i: number; depth: number; y: number; h: number; }
interface Slot { list: Block[]; i: number; y: number; depth: number; }

export class BlockEditor {
  list: Block[] = []; sel: Block | null = null; changed: () => void = () => { /* set by the screen */ };
  /** The digits you are typing into the selected block. */
  entry: string | null = null;
  drag: { b: Block; from: Block[] | null; dx: number; dy: number } | null = null; private at = { x: 0, y: 0 }; private slot: Slot | null = null;
  private rows: Row[] = []; private slots: Slot[] = []; private box = { x: 0, y: 0, w: 0, h: 0 }; private top = 0; private full = 0; private undo: string[] = [];
  set(b: Block[]) { this.list = b; this.sel = null; this.entry = null; this.top = 0; this.undo = []; }
  private keep() { this.undo.push(JSON.stringify(this.list)); if (this.undo.length > 60) this.undo.shift(); }
  back() { const u = this.undo.pop(); if (u) { this.list = JSON.parse(u) as Block[]; this.sel = null; this.entry = null; this.changed(); } }
  get canUndo() { return this.undo.length > 0; }
  private find(b: Block, l = this.list, up: { list: Block[]; i: number } | null = null): { list: Block[]; i: number; up: { list: Block[]; i: number } | null } | null { for (let i = 0; i < l.length; i++) { if (l[i] === b) return { list: l, i, up }; const f = l[i].body && this.find(b, l[i].body, { list: l, i }); if (f) return f; } return null; }
  private count(l = this.list): number { return l.reduce((n, b) => n + 1 + (b.body ? this.count(b.body) : 0), 0); }
  /** Click on a block in the list of blocks: goes after the selected one, or into a loop that is still empty. */
  add(op: BlockOp) {
    if (this.count() >= 60) return; this.keep(); const b = block(op), f = this.sel && this.find(this.sel);
    if (f && this.sel!.body && !this.sel!.body.length) this.sel!.body.push(b); else if (f) f.list.splice(f.i + 1, 0, b);
    else { const last = this.list[this.list.length - 1]; this.list.splice(last?.op === 'land' && op !== 'land' ? this.list.length - 1 : this.list.length, 0, b); }
    this.sel = b; this.entry = null; this.show = true; this.changed();
  }
  remove() { const f = this.sel && this.find(this.sel); if (!f) return; this.keep(); f.list.splice(f.i, 1); this.sel = f.list[Math.min(f.i, f.list.length - 1)] ?? (f.up ? f.up.list[f.up.i] : null); this.entry = null; this.changed(); }
  /** One place up or down; at the edge of a loop the block goes in or out. */
  move(d: 1 | -1) {
    const b = this.sel, f = b && this.find(b); if (!b || !f) return; const to = f.list[f.i + d];
    if (!to && !f.up) return; this.keep(); f.list.splice(f.i, 1);
    if (!to) f.up!.list.splice(f.up!.i + (d > 0 ? 1 : 0), 0, b); else if (to.body) to.body.splice(d > 0 ? 0 : to.body.length, 0, b); else f.list.splice(f.i + d, 0, b);
    this.show = true; this.changed();
  }
  private put(n: number) { const b = this.sel; if (!b) return; const c = infoOf(b.op); if (c.max === undefined) return; b.n = Math.max(c.min!, Math.min(c.max, +n.toFixed(1))); this.changed(); }
  nudge(k: number) { const b = this.sel; if (!b) return; this.keep(); this.entry = null; const c = infoOf(b.op); this.put(b.n + k * (c.step ?? 1)); }
  digit(d: string) {
    const b = this.sel; if (!b || infoOf(b.op).max === undefined) return; if (this.entry === null) this.keep();
    let e = this.entry ?? ''; if (d === 'back') e = this.entry === null ? String(b.n).slice(0, -1) : e.slice(0, -1); else if (d === '.' ? !e.includes('.') && b.op === 'wait' : e.length < 4) e += d === '.' && !e ? '0.' : d;
    this.entry = e; const c = infoOf(b.op), n = +e; if (e && n >= c.min! && n <= c.max!) { b.n = n; this.changed(); }
  }
  /** Is what you typed still outside the limits? */
  get entryBad() { const b = this.sel; if (!b || this.entry === null) return false; const c = infoOf(b.op), n = +this.entry; return !this.entry || n < c.min! || n > c.max!; }
  settle() { this.entry = null; }
  walk(d: 1 | -1) { const l = this.rows.map(r => r.b), i = this.sel ? l.indexOf(this.sel) : d > 0 ? -1 : l.length; const b = l[i + d]; if (b) { this.sel = b; this.entry = null; this.show = true; } }
  scroll(px: number) { this.top = Math.max(0, Math.min(Math.max(0, this.full - this.box.h + 40), this.top + px)); }
  private show = false;

  /* ---------- dragging ---------- */
  rowAt(x: number, y: number) { const b = this.box; if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) return null; return this.rows.find(r => y >= r.y && y <= r.y + RH && x >= b.x + 16 + r.depth * IND) ?? null; }
  grab(x: number, y: number, from: BlockOp | null) {
    this.at = { x, y }; if (from) { this.drag = { b: block(from), from: null, dx: 60, dy: RH / 2 }; return; }
    const r = this.rowAt(x, y); if (!r) return; this.keep(); this.drag = { b: r.b, from: r.list, dx: x - (this.box.x + 16 + r.depth * IND), dy: y - r.y }; r.list.splice(r.i, 1); this.sel = null; this.entry = null; this.changed();
  }
  dragTo(x: number, y: number) {
    this.at = { x, y }; if (!this.drag) return; const b = this.box, py = y - this.drag.dy, px = x - this.drag.dx;
    if (y < b.y + 40) this.scroll(-8); if (y > b.y + b.h - 40) this.scroll(8);
    this.slot = null; if (x < b.x - 40 || x > b.x + b.w + 40 || y < b.y - 60 || y > b.y + b.h + 60) return;
    let best = Infinity; for (const s of this.slots) { const d = Math.abs(s.y - py) + Math.abs(b.x + 16 + s.depth * IND - px) * 0.12; if (d < best) { best = d; this.slot = s; } }
  }
  drop() { const d = this.drag; if (!d) return; this.drag = null; if (this.slot && this.count() < 60) { if (!d.from) this.keep(); this.slot.list.splice(this.slot.i, 0, d.b); this.sel = d.b; } this.slot = null; this.changed(); }

  /* ---------- drawing ---------- */
  one(p: Panel, op: BlockOp, x: number, y: number, w: number, h: number, n: number | null, o: { sel?: boolean; hov?: boolean; entry?: string | null; bad?: boolean; alpha?: number } = {}) {
    const g = p.g, c = infoOf(op); g.save(); g.globalAlpha = o.alpha ?? 1; g.fillStyle = HUE[op]; g.beginPath(); g.roundRect(x, y, w, h, 13); g.fill(); if (o.hov) { g.fillStyle = 'rgba(255,255,255,.13)'; g.fill(); }
    g.strokeStyle = o.sel ? '#fff' : 'rgba(0,0,0,.28)'; g.lineWidth = o.sel ? 5 : 3; g.stroke();
    p.text(ICON[op], x + 30, y + h / 2 + 12, 34, '#fff', 'center', 700, SANS); g.font = `600 30px ${SANS}`; const name = c.say, tw = g.measureText(name).width; p.text(name, x + 58, y + h / 2 + 11, 30, '#fff', 'left', 600);
    let end = x + 58 + tw;
    if (n !== null && c.max !== undefined) {
      const t = o.entry ?? String(n), unit = op === 'repeat' ? (n === 1 ? 'time' : 'times') : c.unit ? UNIT[c.unit] : ''; g.font = `700 30px ${MONO}`; const vw = Math.max(58, g.measureText(t).width + 32); g.fillStyle = o.bad ? '#ffd3d3' : '#fff'; g.beginPath(); g.roundRect(end + 16, y + 9, vw, h - 18, 10); g.fill();
      p.text(t + (o.sel && o.entry != null && performance.now() % 1000 < 560 ? '|' : ''), end + 16 + vw / 2, y + h / 2 + 11, 30, o.bad ? '#b01818' : '#0b2230', 'center', 700, MONO); p.text(unit, end + 28 + vw, y + h / 2 + 11, 28, '#fff', 'left', 600); g.font = `600 28px ${SANS}`; end += 28 + vw + g.measureText(unit).width;
    }
    g.restore(); return end - x;
  }
  draw(p: Panel, x: number, y: number, w: number, h: number, err: number | null) {
    const g = p.g; this.box = { x, y, w, h }; g.fillStyle = '#050c13'; g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill(); g.strokeStyle = this.drag ? C.cyan : C.line; g.lineWidth = 3; g.stroke();
    this.rows = []; this.slots = []; let line = 0;
    const lay = (l: Block[], depth: number, y0: number): number => {
      l.forEach((b, i) => { this.slots.push({ list: l, i, y: y0, depth }); const r: Row = { b, list: l, i, depth, y: y0, h: RH }; this.rows.push(r); y0 += RH + GAP; if (b.body) { y0 = b.body.length ? lay(b.body, depth + 1, y0) : (this.slots.push({ list: b.body, i: 0, y: y0, depth: depth + 1 }), y0 + EMPTY + GAP); y0 += FOOT + GAP; } r.h = y0 - GAP - r.y; });
      this.slots.push({ list: l, i: l.length, y: y0, depth }); return y0;
    };
    this.full = lay(this.list, 0, y + 16) - y; if (this.show && this.sel) { const r = this.rows.find(q => q.b === this.sel); if (r) { if (r.y - this.top < y + 16) this.top = r.y - y - 16; if (r.y + RH - this.top > y + h - 16) this.top = r.y + RH - y - h + 16; } } this.show = false; this.top = Math.max(0, Math.min(this.top, Math.max(0, this.full - h + 40)));
    for (const r of this.rows) r.y -= this.top; for (const s of this.slots) s.y -= this.top;
    p.region('area', x, y, w, h); g.save(); g.beginPath(); g.rect(x + 2, y + 2, w - 4, h - 4); g.clip();
    if (!this.list.length && !this.drag) p.text('Click a block on the right, or drag it here', x + w / 2, y + h / 2, 32, C.muted, 'center', 600);
    for (const r of this.rows) {
      line++; const bx = x + 16 + r.depth * IND, sel = this.sel === r.b, hov = p.hover === 'area' && !this.drag && this.over === r.b;
      if (r.b.body) {   // the arm and foot that hold the blocks inside
        g.fillStyle = HUE[r.b.op]; g.beginPath(); g.roundRect(bx, r.y, 24, r.h, 13); g.fill(); g.beginPath(); g.roundRect(bx, r.y + r.h - FOOT, 210, FOOT, 13); g.fill();
        if (!r.b.body.length) { g.strokeStyle = 'rgba(255,255,255,.25)'; g.setLineDash([10, 9]); g.lineWidth = 3; g.strokeRect(bx + IND + 2, r.y + RH + GAP + 3, 330, EMPTY - 6); g.setLineDash([]); p.text('blocks to repeat go here', bx + IND + 20, r.y + RH + GAP + 33, 25, C.muted, 'left', 500); }
      }
      g.font = `600 30px ${SANS}`; const c = infoOf(r.b.op), bw = Math.min(x + w - bx - 30, 80 + g.measureText(c.say).width + (c.max !== undefined ? (g.font = `700 30px ${MONO}`, Math.max(58, g.measureText(sel && this.entry !== null ? this.entry : String(r.b.n)).width + 32)) + (r.b.op === 'repeat' ? 114 : 66) : 0));
      this.one(p, r.b.op, bx, r.y, bw, RH, r.b.n, { sel, hov, entry: sel ? this.entry : null, bad: sel && this.entryBad }); if (err === line) { g.strokeStyle = C.red; g.lineWidth = 7; g.beginPath(); g.roundRect(bx - 4, r.y - 4, bw + 8, RH + 8, 16); g.stroke(); }
    }
    const s = this.slot; if (this.drag && s) { g.fillStyle = C.cyan; g.beginPath(); g.roundRect(x + 16 + s.depth * IND, s.y - 6, 420, 9, 5); g.fill(); g.beginPath(); g.arc(x + 16 + s.depth * IND, s.y - 1.5, 11, 0, 7); g.fill(); }
    g.restore(); if (this.full > h) { const t = h - 24; g.fillStyle = '#2a5a74'; g.beginPath(); g.roundRect(x + w - 14, y + 12 + t * this.top / (this.full + 20), 7, t * h / (this.full + 20), 4); g.fill(); }
  }
  /** The block that follows your pointer; drawn last. */
  ghost(p: Panel) { const d = this.drag; if (!d) return; const x = this.at.x - d.dx, y = this.at.y - d.dy, g = p.g; g.font = `600 30px ${SANS}`; this.one(p, d.b.op, x, y, 110 + g.measureText(infoOf(d.b.op).say).width + (infoOf(d.b.op).max !== undefined ? 130 : 0), RH, d.b.n, { alpha: this.slot ? 0.92 : 0.5 }); if (d.b.body?.length) p.text(`+ ${this.count(d.b.body)} inside`, x + 20, y + RH + 34, 28, C.ink); if (!this.slot) p.text(d.from ? 'let go to delete' : 'drop it on the program', x + 20, y - 14, 26, d.from ? C.red : C.muted); }
  over: Block | null = null;
}
