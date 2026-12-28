import { CMDS, VOCAB, parse, ScriptError } from './script';
import { C, MONO, type Panel } from '../ui/panel';

// The text side of the code screen: a small editor with colours, help while typing, undo, and Python's indents.
const TAB = '    ';
export class TextEditor {
  lines: string[] = ['']; r = 0; c = 0; private top = 0; private undo: { t: string; r: number; c: number }[] = []; private lastEdit = 0;
  error: { line: number; message: string } | null = null; changed: () => void = () => { /* set by the screen */ };
  private box = { x: 0, y: 0, w: 0, h: 0, lh: 46, cw: 20 };
  get text() { return this.lines.join('\n'); }
  set(t: string) { this.lines = t.split('\n'); if (!this.lines.length) this.lines = ['']; this.r = this.lines.length - 1; this.c = this.lines[this.r].length; this.top = 0; this.undo = []; this.check(); }
  private keep(sure = false) { const n = performance.now(); if (sure || n - this.lastEdit > 600) { this.undo.push({ t: this.text, r: this.r, c: this.c }); if (this.undo.length > 100) this.undo.shift(); } this.lastEdit = n; }
  private check() { try { parse(this.text); this.error = null; } catch (e) { if (!(e instanceof ScriptError)) throw e; this.error = { line: e.line, message: e.message }; } }
  private done() { this.check(); this.changed(); }
  type(k: string) {
    const l = this.lines[this.r], a = l.slice(0, this.c), b = l.slice(this.c);
    if (k === 'left') { if (this.c) this.c--; else if (this.r) { this.r--; this.c = this.lines[this.r].length; } return; }
    if (k === 'right') { if (this.c < l.length) this.c++; else if (this.r < this.lines.length - 1) { this.r++; this.c = 0; } return; }
    if (k === 'up' || k === 'down') { const n = this.r + (k === 'up' ? -1 : 1); if (n >= 0 && n < this.lines.length) { this.r = n; this.c = Math.min(this.c, this.lines[n].length); } return; }
    if (k === 'home') { this.c = 0; return; } if (k === 'end') { this.c = l.length; return; }
    if (k === 'undo') { const u = this.undo.pop(); if (u) { this.lines = u.t.split('\n'); this.r = u.r; this.c = u.c; this.done(); } return; }
    if (k === 'tab') { const s = this.offers()[0]; if (this.word() && s) { this.accept(s.word); return; } this.keep(); this.lines[this.r] = a + TAB + b; this.c += 4; this.done(); return; }
    if (k === 'back') {
      if (!this.c && !this.r) return; this.keep();
      if (!this.c) { const p = this.lines[this.r - 1]; this.lines.splice(this.r, 1); this.r--; this.c = p.length; this.lines[this.r] = p + b; }
      else { const n = !a.trim() ? (a.length % 4 || 4) : 1; this.lines[this.r] = a.slice(0, -n) + b; this.c -= n; }
      this.done(); return;
    }
    if (k === 'delete') { this.keep(); if (this.c < l.length) this.lines[this.r] = a + b.slice(1); else if (this.r < this.lines.length - 1) { this.lines[this.r] = l + this.lines[this.r + 1]; this.lines.splice(this.r + 1, 1); } this.done(); return; }
    if (k === 'enter') { if (this.lines.length >= 200) return; this.keep(true); const ind = /^ */.exec(a)![0] + (/:\s*$/.test(a) ? TAB : ''); this.lines[this.r] = a; this.lines.splice(++this.r, 0, ind + b.trimStart()); this.c = ind.length; this.done(); return; }
    if (k.length !== 1 || l.length > 90) return;
    this.keep(); if (k === ')' && b[0] === ')') { this.c++; return; }
    // else typed at the depth of the loop's body belongs one step back, like in any Python editor
    let left = a + k; if (/^ {4,} *else:$/.test(left) && !b) left = left.slice(4);
    this.lines[this.r] = left + (k === '(' && !b.trim() ? ')' : '') + b; this.c = left.length; this.done();
  }
  /** The word before the cursor. */
  private word() { return /[A-Za-z_]\w*$/.exec(this.lines[this.r].slice(0, this.c))?.[0] ?? ''; }
  /** What could come here: all commands on an empty line, or the ones that go on from what you typed. */
  offers() { const w = this.word(), l = this.lines[this.r], start = !l.slice(0, this.c - w.length).trim(); if (!w) return l.trim() ? [] : VOCAB.filter(v => v.word !== 'front'); return VOCAB.filter(v => v.word.startsWith(w.toLowerCase()) && (v.word === 'front' ? !start : start) && v.word !== l.trim().replace(/\W.*$/, '')); }
  accept(word: string) {
    const v = VOCAB.find(q => q.word === word); if (!v) return; this.keep(true);
    const l = this.lines[this.r], w = this.word(), a = l.slice(0, this.c - w.length), rest = l.slice(this.c).replace(/^\(?\)?/, ''); let left = a + v.text; if (word === 'else' && a.length >= 4) left = left.slice(4);
    this.lines[this.r] = left + rest; this.c = left.length; const n = /\d+(?=\)?:?$)/.exec(left);
    this.pick = n ? { r: this.r, a: n.index, b: n.index + n[0].length } : null; if (this.pick) this.c = this.pick.b; this.done();
  }
  /** A number that the next digit replaces (after a command was put in for you). */
  private pick: { r: number; a: number; b: number } | null = null;
  key(k: string) {
    const p = this.pick; this.pick = null;
    if (p && p.r === this.r && /^\d$/.test(k)) { this.keep(true); const l = this.lines[p.r]; this.lines[p.r] = l.slice(0, p.a) + k + l.slice(p.b); this.c = p.a + 1; this.done(); return; }
    if (p && p.r === this.r && k === 'enter') this.c = this.lines[this.r].length;
    this.type(k);
  }
  click(x: number, y: number) { const b = this.box; this.pick = null; this.r = Math.max(0, Math.min(this.lines.length - 1, this.top + Math.floor((y - b.y) / b.lh))); this.c = Math.max(0, Math.min(this.lines[this.r].length, Math.round((x - b.x - 92) / b.cw))); }
  scroll(n: number) { this.top = Math.max(0, Math.min(Math.max(0, this.lines.length - 3), this.top + n)); this.free = true; }
  private free = false; private seen = '';
  draw(p: Panel, x: number, y: number, w: number, h: number, focus: boolean) {
    const g = p.g, lh = 46, size = 33, rows = Math.floor((h - 16) / lh); g.fillStyle = '#050c13'; g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill(); g.strokeStyle = focus ? '#2a5a74' : C.line; g.lineWidth = 3; g.stroke();
    g.font = `500 ${size}px ${MONO}`; const cw = g.measureText('m').width; this.box = { x, y: y + 8, w, h, lh, cw };
    const at = `${this.r},${this.c},${this.lines.length}`; if (at !== this.seen) { this.seen = at; this.free = false; } if (!this.free) { if (this.r < this.top) this.top = this.r; if (this.r >= this.top + rows) this.top = this.r - rows + 1; }
    p.region('text', x, y, w, h); g.save(); g.beginPath(); g.rect(x + 2, y + 2, w - 4, h - 4); g.clip();
    const max = Math.floor((w - 110) / cw), sx = Math.max(0, this.c - max) * cw;
    for (let i = 0; i < rows && this.top + i < this.lines.length; i++) {
      const n = this.top + i, l = this.lines[n], ly = y + 8 + i * lh, base = ly + lh * 0.72, bad = this.error?.line === n + 1 && (n !== this.r || !focus);
      if (n === this.r && focus) { g.fillStyle = 'rgba(63,208,255,.07)'; g.fillRect(x + 3, ly, w - 6, lh); } if (bad) { g.fillStyle = 'rgba(255,93,93,.16)'; g.fillRect(x + 3, ly, w - 6, lh); }
      const q = this.pick; if (q && q.r === n) { g.fillStyle = 'rgba(255,176,32,.35)'; g.fillRect(x + 92 + q.a * cw - sx, ly + 5, (q.b - q.a) * cw, lh - 10); }
      g.font = `500 ${size}px ${MONO}`; g.textAlign = 'left'; const re = /(#.*)|([A-Za-z_]\w*)|(\d+\.?\d*)|(\s+)|(.)/g; let m; while ((m = re.exec(l))) { if (m[4]) continue; g.fillStyle = m[1] ? '#6f8798' : m[2] ? (Object.hasOwn(CMDS, m[2]) ? C.cyan : ['for', 'in', 'while', 'if', 'else', 'and', 'or', 'not', 'True', 'False'].includes(m[2]) ? C.amber : ['range', 'front'].includes(m[2]) ? '#b8a1ff' : C.ink) : m[3] ? C.green : '#b9c9d6'; g.fillText(m[0], x + 92 + m.index * cw - sx, base); }
      if (n === this.r && focus && performance.now() % 1000 < 560) { g.fillStyle = C.cyan; g.fillRect(x + 92 + this.c * cw - sx - 1, ly + 5, 4, lh - 10); }
      g.fillStyle = '#050c13'; g.fillRect(x + 3, ly, 76, lh); g.font = `500 26px ${MONO}`; g.textAlign = 'right'; g.fillStyle = bad ? C.red : n === this.r ? C.ink : '#6a8294'; g.fillText(String(n + 1), x + 68, base);
    }
    g.restore();
    if (this.lines.length > rows) { const s = h - 24, t = rows / this.lines.length; g.fillStyle = '#2a5a74'; g.beginPath(); g.roundRect(x + w - 14, y + 12 + s * this.top / this.lines.length, 7, s * Math.min(1, t), 4); g.fill(); }
  }
}
