import { parse, size, toBlocks, toText, infoOf, ScriptError, CMDS, type BlockOp, type Stmt } from './script';
import { TextEditor } from './editor';
import { BlockEditor, HUE, UNIT } from './blocks';
import { Keyboard } from '../ui/keyboard';
import { Panel, C, MONO } from '../ui/panel';
import { LEVELS, HOVER, type Report } from '../missions/code';
import { mine } from '../profile';
import { HE, verbatim } from '../lang/lang';

// The code screen: goal and map on the left, your program in the middle, blocks or a keyboard to make it with.
// It takes presses in its own pixels, from the mouse or from a controller ray.
const KEY = 'academy.code', W = 2048, H = 1152;
interface Save { level: number; done: boolean[]; mode: 'blocks' | 'text'; src: string[]; }
function load(): Save { const d: Save = { level: 0, done: LEVELS.map(() => false), mode: 'blocks', src: LEVELS.map(l => l.start) }; try { const s = JSON.parse(localStorage.getItem(mine(KEY)) ?? 'null') as Save | null; if (s) return { level: Math.min(LEVELS.length - 1, s.level | 0), mode: s.mode === 'text' ? 'text' : 'blocks', done: d.done.map((_, i) => !!s.done?.[i]), src: d.src.map((t, i) => typeof s.src?.[i] === 'string' ? s.src[i] : t) }; } catch { /* storage blocked or broken: start fresh */ } return d; }
export interface Go { run: (level: number, program: Stmt[], text: string) => void; close: () => void; /** Fly the room's other mission; null when there is none. */ other: { label: string; run: () => void } | null; click: () => void; }

export class CodeScreen {
  panel = new Panel(W, H); s = load(); text = new TextEditor(); blocks = new BlockEditor(); keys = new Keyboard(k => { this.text.key(k); }); go!: Go;
  private report: Report | null = null; private note = ''; private down: { id: string | null; x: number; y: number; from: BlockOp | null } | null = null; private sure = 0; private last = 0;
  constructor() { this.text.changed = () => this.edited(); this.blocks.changed = () => this.edited(); this.open(this.s.level); }
  private save() { try { localStorage.setItem(mine(KEY), JSON.stringify(this.s)); } catch { /* storage blocked */ } }
  private edited() { this.s.src[this.s.level] = this.s.mode === 'text' ? this.text.text : toText(this.blocks.list); this.report = this.report && { ...this.report, line: null }; this.note = ''; this.save(); }
  /** Another pilot sits down. */ reload() { this.s = load(); this.open(this.s.level); }
  get solved() { return this.s.done.filter(Boolean).length; }
  open(level: number) { this.s.level = level; this.report = null; this.note = ''; this.mode(this.s.mode); this.save(); }
  private mode(m: 'blocks' | 'text') {
    const t = this.s.src[this.s.level]; this.note = '';
    if (m === 'blocks') { try { this.blocks.set(toBlocks(parse(t))); } catch (e) { if (!(e instanceof ScriptError)) throw e; this.note = `Line ${e.line}: ${e.message}`; m = 'text'; } }
    if (m === 'text' && (this.s.mode !== 'text' || this.text.text !== t)) this.text.set(t); this.s.mode = m; this.save();
  }
  /** After a flight: show what happened, and open the next program when this one works. */
  back(r: Report) {
    this.report = r; this.note = ''; if (!r.ok) return; const l = this.s.level; this.s.done[l] = true; const n = this.s.done.findIndex(d => !d);
    if (n >= 0) { this.open(n); this.note = `Program ${l + 1} works. Next: ${LEVELS[n].name.toLowerCase()}.`; } this.save();
  }
  markDone(l: number) { this.s.done[l] = true; this.save(); }
  private launch() {
    const t = this.s.src[this.s.level]; this.blocks.settle();
    try { const p = parse(t); if (!p.length) { this.note = 'The program is empty. Start with takeoff().'; return; } this.report = null; this.go.run(this.s.level, p, t); }
    catch (e) { if (!(e instanceof ScriptError)) throw e; this.report = { ok: false, title: `Line ${e.line} is not right yet`, text: e.message, line: e.line, trace: this.report?.trace ?? [], from: this.report?.from ?? 0 }; }
  }

  /* ---------- presses ---------- */
  press(x: number, y: number) {
    const id = this.panel.at(x, y); this.down = { id, x, y, from: id?.startsWith('add ') ? id.slice(4) as BlockOp : null }; if (!id) return; if (!id.startsWith('kb ')) this.go.click();
    if (id.startsWith('kb ')) { this.keys.press(id); this.go.click(); } else if (id === 'text') this.text.click(HE ? 2 * 630 + 1378 - x : x, y);
  }
  move(x: number, y: number) {
    this.panel.hover = this.panel.at(x, y); this.blocks.over = this.blocks.rowAt(x, y)?.b ?? null; const d = this.down; if (!d) return;
    if (!this.blocks.drag && this.s.mode === 'blocks' && Math.hypot(x - d.x, y - d.y) > 22 && (d.from || d.id === 'area')) this.blocks.grab(d.x, d.y, d.from); this.blocks.dragTo(x, y);
  }
  release(x: number, y: number) {
    this.keys.release(); const d = this.down; this.down = null; if (!d) return; if (this.blocks.drag) { this.blocks.dragTo(x, y); this.blocks.drop(); return; }
    if (d.id === 'area') { this.blocks.sel = this.blocks.rowAt(x, y)?.b ?? null; this.blocks.settle(); return; } const id = this.panel.at(x, y); if (d.id && d.id === id) this.act(id);
  }
  cancel() { this.keys.release(); this.down = null; if (this.blocks.drag) this.blocks.drop(); }
  wheel(n: number) { if (this.s.mode === 'text') this.text.scroll(Math.sign(n) * 2); else this.blocks.scroll(Math.sign(n) * 60); }
  private act(id: string) {
    const [k, v] = id.split(' '), b = this.blocks;
    if (k === 'close') this.go.close(); else if (k === 'run') this.launch(); else if (k === 'other') this.go.other?.run(); else if (k === 'level') this.open(+v); else if (k === 'mode') this.mode(v as 'blocks' | 'text');
    else if (k === 'add') b.add(v as BlockOp); else if (k === 'nudge') b.nudge(+v); else if (k === 'digit') b.digit(v); else if (k === 'shift') b.move(+v as 1 | -1); else if (k === 'delete') b.remove(); else if (k === 'offer') this.text.accept(v);
    else if (k === 'undo') { if (this.s.mode === 'text') this.text.key('undo'); else b.back(); }
    else if (k === 'reset') { if (performance.now() - this.sure > 3000) { this.sure = performance.now(); return; } this.sure = 0; this.s.src[this.s.level] = LEVELS[this.s.level].start; this.text.set(LEVELS[this.s.level].start); this.report = null; this.mode(this.s.mode); }
  }
  /** A key on the real keyboard. Gives false for keys it leaves alone. */
  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') { if (this.blocks.entry !== null) this.blocks.settle(); else this.go.close(); return true; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'Enter') { if (!e.repeat) this.launch(); return true; }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { this.act('undo'); return true; } if (e.ctrlKey && !e.altKey || e.metaKey) return false;
    const named: Record<string, string> = { Backspace: 'back', Enter: 'enter', NumpadEnter: 'enter', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Tab: 'tab', Home: 'home', End: 'end', Delete: 'delete' }, n = named[e.code], b = this.blocks;
    if (this.s.mode === 'text') { const k = n ?? (e.key.length === 1 ? latin(e) : ''); if (!k) return false; this.text.key(k); this.keys.show(k === ' ' ? 'space' : k); return true; }
    if (/^[0-9.]$/.test(e.key)) b.digit(e.key); else if (n === 'back' && b.entry !== null) b.digit('back'); else if (n === 'back' || n === 'delete') b.remove(); else if (n === 'enter') b.settle(); else if (n === 'up' || n === 'down') { const d = n === 'up' ? -1 : 1; if (e.shiftKey || e.altKey) b.move(d); else b.walk(d); } else if (n === 'left' || n === 'right') b.nudge(n === 'left' ? -1 : 1); else return n === 'tab';
    return true;
  }

  /* ---------- drawing ---------- */
  draw() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.keys.update(dt);
    const p = this.panel, g = p.g, L = LEVELS[this.s.level], text = this.s.mode === 'text'; p.begin(); g.fillStyle = C.bg; g.fillRect(0, 0, W, H); g.strokeStyle = C.line; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
    // top bar
    p.text('Code a drone', 44, 82, 48, C.ink, 'left', 700); LEVELS.forEach((_, i) => { p.button(`level ${i}`, `${i + 1}${this.s.done[i] ? ' ✓' : ''}`, 470 + i * 112, 30, 100, 72, i === this.s.level ? 'on' : 'normal', 32); });
    p.button('mode blocks', 'Blocks', 1010, 30, 180, 72, text ? 'normal' : 'on', 32); p.button('mode text', 'Text', 1200, 30, 150, 72, text ? 'on' : 'normal', 32); if (this.go.other) p.button('other', this.go.other.label, 1390, 30, 470, 72, 'ghost', 28); p.button('close', '✕', 1880, 30, 124, 72, 'normal', 38);
    // goal and map
    p.card(40, 128, 560, 984); p.text(L.name, 72, 186, 38, C.ink, 'left', 700); let y = p.para(L.goal, 72, 234, 500, 28, '#dfe3e8', 1.32); y = p.para(L.tip, 72, y + 8, 500, 25, C.amber, 1.3); p.straight(64, 512, () => this.map(64, y - 8, 512, 1096 - y));
    // program and what to make it with
    let lines = 0; try { lines = size(parse(this.s.src[this.s.level])); } catch { lines = this.s.src[this.s.level].split('\n').filter(l => l.trim()).length; }
    const err = this.report?.line ?? null, err2 = text ? this.text.error : null;
    if (text) { if (err && !this.text.error) this.text.error = { line: err, message: this.report!.text }; p.straight(630, 1378, () => verbatim(() => this.text.draw(p, 630, 128, 1378, 398, true))); if (err2 === null && err) this.text.error = null; this.offers(630, 540, 1378); p.straight(630, 1378, () => verbatim(() => this.keys.draw(p, 630, 618, 1378, 368))); }
    else { this.blocks.draw(p, 630, 128, 690, 858, err); this.palette(1346, 128); }
    // bottom bar: message, run
    const bad = this.report && !this.report.ok, live = text && this.text.error && this.text.error.line !== this.text.r + 1 ? this.text.error : null, head = this.report ? this.report.title : live ? `Line ${live.line}` : null, body = this.report ? this.report.text : live ? live.message : this.note || (this.solved === LEVELS.length ? 'All four programs work. You can still improve them: fewer lines, less time.' : text ? 'Type here or on your keyboard. Ctrl + Enter runs the program.' : 'Click a block to add it, or drag it. Click a block in your program to change it.');
    if (head) { p.text(head, 640, 1040, 32, bad || live ? '#ff8a8a' : C.green, 'left', 700); p.para(body, 640, 1078, 720, 25, '#dfe3e8', 1.2); } else p.para(body, 640, 1046, 720, 28, this.note ? C.amber : C.muted, 1.25);
    p.text(`${lines} / ${L.max}`, 1440, 1050, 34, lines > L.max ? C.amber : C.ink, 'center', 700, MONO); p.text('lines', 1440, 1084, 24, C.muted, 'center', 500);
    p.button('undo', 'Undo', 1510, 1012, 110, 86, 'normal', 28); p.button('reset', now - this.sure < 3000 && this.sure ? 'Sure?' : 'Start over', 1632, 1012, 156, 86, 'normal', 27); p.button('run', '▶ Fly it', 1800, 1012, 208, 86, 'primary', 38);
    this.blocks.ghost(p); p.end();
  }
  private offers(x: number, y: number, w: number) { const p = this.panel, g = p.g, l = this.text.offers(); let cx = x; g.font = `600 28px ${MONO}`; for (const o of l) { g.font = `600 27px ${MONO}`; const t = o.word, bw = verbatim(() => g.measureText(t).width) + 30; if (cx + bw > x + w) break; verbatim(() => p.button(`offer ${o.word}`, t, cx, y, bw, 62, 'normal', 27)); cx += bw + 7; } if (!l.length) p.text('Commands show up here on an empty line, or when you start to type one', x + 10, y + 40, 26, C.muted, 'left', 500); }
  private palette(x: number, y: number) {
    const p = this.panel, g = p.g, b = this.blocks, w = 662; p.card(x, y, w, 566); const ops: BlockOp[] = [...Object.keys(CMDS) as BlockOp[], 'repeat', 'while'];
    ops.forEach((op, i) => { const last = op === 'while', bx = x + 20 + (i % 2) * 316, by = y + 20 + Math.floor(i / 2) * 76, bw = last ? 622 : 306, id = `add ${op}`, py = last ? y + 20 + 6 * 76 + 0 : by, q = op === 'repeat' ? { x: x + 336, y: y + 20 + 5 * 76 } : { x: bx, y: py }; b.one(p, op, q.x, q.y, bw, 66, last ? infoOf(op).def! : null, { hov: p.hover === id }); p.region(id, q.x, q.y, bw, 66); });
    const s = b.sel, cy = y + 582, ch = 276; p.card(x, cy, w, ch); if (!s) { p.para('Click a block in your program to change its number, move it or delete it.', x + 32, cy + 62, w - 64, 29, C.muted); return; }
    const c = infoOf(s.op), num = c.max !== undefined; g.fillStyle = HUE[s.op]; g.beginPath(); g.roundRect(x + 20, cy + 18, 14, 60, 7); g.fill(); p.text(c.say.replace('is farther than', '>'), x + 50, cy + 60, 32, C.ink, 'left', 700);
    if (num) { p.button('nudge -1', '−', x + 356, cy + 18, 72, 62, 'normal', 42); const t = b.entry ?? String(s.n); p.text(t || '…', x + 497, cy + 62, 38, b.entryBad ? C.red : C.ink, 'center', 700, MONO); p.button('nudge 1', '+', x + 566, cy + 18, 72, 62, 'normal', 42);
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].forEach((d, i) => p.button(`digit ${d}`, d, x + 20 + (i % 5) * 80, cy + 92 + Math.floor(i / 5) * 74, 74, 66, 'normal', 34)); p.button('digit back', '⌫', x + 420, cy + 92, 74, 66, 'normal', 30); if (s.op === 'wait') p.button('digit .', '.', x + 420, cy + 166, 74, 66, 'normal', 34);
      p.text(`${c.min} to ${c.max}${c.unit ? ` ${UNIT[c.unit]}` : ''}`, x + 24, cy + 262, 22, b.entryBad ? C.red : C.muted, 'left', 500); }
    p.button('shift -1', '↑', x + 506, cy + 92, 62, 66, 'normal', 36); p.button('shift 1', '↓', x + 576, cy + 92, 62, 66, 'normal', 36); p.button('delete', 'Delete', x + 506, cy + 166, 132, 66, 'normal', 28);
  }
  /** The room from above, start at the bottom, forward is up. */
  private map(x: number, y: number, w: number, h: number) {
    const p = this.panel, g = p.g, L = LEVELS[this.s.level], wall = 'wall' in L.land, f0 = -50, f1 = wall ? 640 : 520, r0 = -100, r1 = 300, k = Math.min((w - 50) / (r1 - r0), (h - 44) / (f1 - f0)), ox = x + 50 + (w - 50 - (r1 - r0) * k) / 2, X = (r: number) => ox + (r - r0) * k, Y = (f: number) => y + 10 + (f1 - f) * k;
    g.save(); g.fillStyle = '#0c0e12'; g.fillRect(X(r0), Y(f1), (r1 - r0) * k, (f1 - f0) * k); g.lineWidth = 2;
    for (let r = r0; r <= r1; r += 50) { g.strokeStyle = r % 100 ? '#1a1e25' : '#343a45'; g.beginPath(); g.moveTo(X(r), Y(f0)); g.lineTo(X(r), Y(f1)); g.stroke(); if (r % 100 === 0) p.text(String(r), X(r), Y(f0) + 26, 20, C.muted, 'center', 500, MONO); }
    for (let f = f0; f <= f1; f += 50) { g.strokeStyle = f % 100 ? '#1a1e25' : '#343a45'; g.beginPath(); g.moveTo(X(r0), Y(f)); g.lineTo(X(r1), Y(f)); g.stroke(); if (f % 100 === 0) p.text(String(f), X(r0) - 10, Y(f) + 7, 20, C.muted, 'right', 500, MONO); }
    if (wall && 'wall' in L.land) { const [a, b] = L.land.wall, W0 = 606; g.fillStyle = '#6a8294'; g.fillRect(X(r0), Y(W0 + 14), (r1 - r0) * k, 14 * k); p.text('wall', X(200), Y(W0) + 26, 22, C.muted, 'center', 600); g.fillStyle = 'rgba(255,176,32,.4)'; g.fillRect(X(-80), Y(W0 - a), 160 * k, (b - a) * k); g.fillStyle = 'rgba(63,208,255,.25)'; g.fillRect(X(-10), Y(L.shift!), 20 * k, L.shift! * k); }
    else if ('f' in L.land) { const c = [X(L.land.r), Y(L.land.f)]; g.strokeStyle = '#ffc93c'; g.lineWidth = 5; g.beginPath(); g.arc(c[0], c[1], 38 * k, 0, 7); g.stroke(); p.text('H', c[0], c[1] + 11, 30, '#ffc93c', 'center', 700); }
    const t = this.report?.trace ?? []; if (t.length > 1) { g.strokeStyle = this.report!.ok ? C.green : '#ff8a8a'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); t.forEach(([f, r], i) => i ? g.lineTo(X(r), Y(f)) : g.moveTo(X(r), Y(f))); g.stroke(); const e = t[t.length - 1]; g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(X(e[1]), Y(e[0]), 9, 0, 7); g.fill(); }
    const s = [X(0), Y(this.report && t.length ? this.report.from : 0)]; g.fillStyle = C.cyan; g.beginPath(); g.moveTo(s[0], s[1] - 22); g.lineTo(s[0] + 15, s[1] + 14); g.lineTo(s[0], s[1] + 6); g.lineTo(s[0] - 15, s[1] + 14); g.fill();
    L.marks.forEach((m, i) => { g.fillStyle = C.cyan; g.beginPath(); g.arc(X(m.r), Y(m.f), 19, 0, 7); g.fill(); p.text(String(i + 1), X(m.r), Y(m.f) + 9, 26, '#14161b', 'center', 700); p.text(`${m.h} high`, X(m.r) + 28, Y(m.f) + (L.marks.some(q => q.h !== HOVER) ? 8 : -14), 21, C.ink, 'left', 600); });
    g.restore();
  }
}
/** Letters as on a Latin keyboard, so that typing works while the computer is set to Hebrew. */
function latin(e: KeyboardEvent) { if (/^[\x20-\x7e]$/.test(e.key)) return e.key; const m = /^Key([A-Z])$/.exec(e.code); return m ? (e.shiftKey ? m[1] : m[1].toLowerCase()) : ''; }
