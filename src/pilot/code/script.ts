// The drone's little language: a small part of Python. The same program can be shown as blocks or as text.
//   takeoff()  forward(100)  turn_right(90)  wait(1)  land()
//   for i in range(4):   while front() > 100:   if front() < 100:   else:   x = 50
// Nothing here touches the game, so it can be tested on its own (tools/academy/test/script.mjs).

export interface Cmd { say: string; unit?: 'cm' | 'deg' | 's'; min?: number; max?: number; def?: number; step?: number; }
export const CMDS = {
  takeoff: { say: 'take off' }, land: { say: 'land' },
  forward: { say: 'fly forward', unit: 'cm', min: 5, max: 600, def: 100, step: 10 }, back: { say: 'fly back', unit: 'cm', min: 5, max: 600, def: 100, step: 10 },
  left: { say: 'slide left', unit: 'cm', min: 5, max: 600, def: 50, step: 10 }, right: { say: 'slide right', unit: 'cm', min: 5, max: 600, def: 50, step: 10 },
  up: { say: 'go up', unit: 'cm', min: 5, max: 200, def: 20, step: 5 }, down: { say: 'go down', unit: 'cm', min: 5, max: 200, def: 20, step: 5 },
  turn_left: { say: 'turn left', unit: 'deg', min: 1, max: 360, def: 90, step: 15 }, turn_right: { say: 'turn right', unit: 'deg', min: 1, max: 360, def: 90, step: 15 },
  wait: { say: 'wait', unit: 's', min: 0.1, max: 20, def: 1, step: 0.5 }
} satisfies Record<string, Cmd>;
export type Op = keyof typeof CMDS;
const cmd = (n: string): Cmd | undefined => Object.hasOwn(CMDS, n) ? CMDS[n as Op] : undefined;

export class ScriptError extends Error { constructor(public line: number, message: string) { super(message); } }

/* ---------- text to program ---------- */
export type Expr = { k: 'num'; v: number } | { k: 'var'; n: string } | { k: 'front' } | { k: 'op'; o: string; a: Expr; b: Expr } | { k: 'not'; a: Expr };
export type Stmt = { line: number } & (
  | { k: 'cmd'; op: Op; arg: Expr | null }
  | { k: 'for'; v: string; n: Expr; body: Stmt[] }
  | { k: 'while'; c: Expr; body: Stmt[] }
  | { k: 'if'; c: Expr; body: Stmt[]; other: Stmt[] | null }
  | { k: 'set'; v: string; e: Expr });

const WORDS = ['for', 'in', 'while', 'if', 'else', 'and', 'or', 'not', 'True', 'False'];
/** Words the editor offers while you type. */
export const VOCAB = [...Object.entries(CMDS).map(([n, c]) => ({ word: n, text: `${n}(${(c as Cmd).def ?? ''})` })), { word: 'for', text: 'for i in range(4):' }, { word: 'while', text: 'while front() > 100:' }, { word: 'if', text: 'if front() < 100:' }, { word: 'else', text: 'else:' }, { word: 'front', text: 'front()' }];

function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + +(a[i - 1] !== b[j - 1]));
  return d[a.length][b.length];
}
function closest(w: string) {
  const l = w.toLowerCase().replace(/[^a-z]/g, ''), alias: Record<string, string> = { move: 'forward', moveforward: 'forward', fly: 'forward', go: 'forward', backward: 'back', backwards: 'back', turn: 'turn_right', rotate: 'turn_right', sleep: 'wait', repeat: 'for', loop: 'for', start: 'takeoff', stop: 'land' };
  if (Object.hasOwn(alias, l)) return alias[l]; let best = '', n = 3;
  for (const { word } of VOCAB) { const d = distance(l, word.replace('_', '')); if (d < n && d < word.length / 2) { n = d; best = word; } } return best;
}
const maybe = (w: string) => { const c = closest(w); return c ? ` Did you mean ${c}?` : ''; };

type Tok = { t: 'num' | 'name' | 'sym'; s: string };
function tokens(s: string, line: number): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < s.length) {
    if (s[i] === ' ' || s[i] === '\t') { i++; continue; } if (s[i] === '#') break;
    const m = /^(\d+\.\d*|\.\d+|\d+)|^([A-Za-z_]\w*)|^(==|!=|<=|>=|\+=|-=|\*=|\/\/|[-+*/%<>=():,])/.exec(s.slice(i));
    if (!m) throw new ScriptError(line, `I can't read "${s[i]}" here.`);
    if (m[1] && /[A-Za-z_]/.test(s[i + m[1].length] ?? '')) throw new ScriptError(line, `"${/^\w+/.exec(s.slice(i))![0]}" is not a number. Numbers go without a unit.`);
    out.push({ t: m[1] ? 'num' : m[2] ? 'name' : 'sym', s: m[0] }); i += m[0].length;
  }
  return out;
}
class Line {
  i = 0; constructor(public t: Tok[], public n: number) {}
  peek() { return this.t[this.i]?.s ?? null; }
  fail(m: string): never { throw new ScriptError(this.n, m); }
  eat(s: string, why: string) { if (this.peek() !== s) this.fail(why); this.i++; }
  is(...s: string[]) { const p = this.peek(); if (p !== null && s.includes(p)) { this.i++; return p; } return null; }
  end(why = 'There is something extra at the end of this line.') { if (this.i < this.t.length) this.fail(why); }
  private level(next: () => Expr, ops: string[]) { let a = next(), o; while ((o = this.is(...ops))) a = { k: 'op', o, a, b: next() }; return a; }
  expr = (): Expr => this.level(this.and, ['or']);
  private and = (): Expr => this.level(this.not, ['and']);
  private not = (): Expr => this.is('not') ? { k: 'not', a: this.not() } : this.cmp();
  private cmp = (): Expr => { const a = this.sum(), o = this.is('<', '>', '<=', '>=', '==', '!='); if (this.peek() === '=') this.fail('To compare two values, write == (two equal signs).'); return o ? { k: 'op', o, a, b: this.sum() } : a; };
  private sum = (): Expr => this.level(this.mul, ['+', '-']);
  private mul = (): Expr => this.level(this.unary, ['*', '/', '//', '%']);
  private unary = (): Expr => this.is('-') ? { k: 'op', o: '-', a: { k: 'num', v: 0 }, b: this.unary() } : this.atom();
  private atom(): Expr {
    const t = this.t[this.i++]; if (!t) this.fail('A number is missing at the end.');
    if (t.t === 'num') return { k: 'num', v: +t.s };
    if (t.s === '(') { const e = this.expr(); this.eat(')', 'A closing bracket ) is missing.'); return e; }
    if (t.s === 'True' || t.s === 'False') return { k: 'num', v: +(t.s === 'True') };
    if (t.t === 'name' && !WORDS.includes(t.s)) {
      if (t.s === 'front') { this.eat('(', 'front needs brackets: front()'); this.eat(')', 'front() takes nothing between its brackets.'); return { k: 'front' }; }
      if (this.peek() === '(') this.fail(`${t.s}() does not give a number.${cmd(t.s) ? '' : maybe(t.s)}`);
      return { k: 'var', n: t.s };
    }
    return this.fail(t.s === ')' ? 'A number is missing between the brackets.' : `I did not expect "${t.s}" here.`);
  }
}
export function parse(text: string): Stmt[] {
  const rows = text.split('\n').map((s, i) => ({ n: i + 1, ind: /^[ \t]*/.exec(s)![0].replace(/\t/g, '    ').length, t: tokens(s, i + 1) })).filter(r => r.t.length); let at = 0;
  const block = (ind: number): Stmt[] => {
    const out: Stmt[] = [];
    while (at < rows.length) {
      const r = rows[at]; if (r.ind < ind) break; if (r.ind > ind) throw new ScriptError(r.n, 'This line starts too far to the right. Only lines inside a loop or an if are moved in.');
      at++; const l = new Line(r.t, r.n), w = l.t[l.i++], line = r.n;
      const inside = (what: string) => { if (l.peek() !== ':') l.fail(l.i >= l.t.length ? `A colon : is missing at the end of the ${what} line.` : `I did not expect "${l.peek()}" here.`); l.i++; l.end(`Put the commands of the ${what} on the next lines, moved in by 4 spaces.`); const k = rows[at]; if (!k || k.ind <= ind) throw new ScriptError(line, `The ${what} is empty. Move the lines that belong to it in by 4 spaces.`); return block(k.ind); };
      if (w.s === 'for') {
        const v = l.t[l.i++]; if (!v || v.t !== 'name' || WORDS.includes(v.s)) l.fail('Write it like this: for i in range(4):'); l.eat('in', 'Write it like this: for i in range(4):'); l.eat('range', 'Write it like this: for i in range(4):'); l.eat('(', 'range needs brackets: range(4)');
        const n = l.expr(); l.eat(')', 'A closing bracket ) is missing.'); out.push({ k: 'for', v: v.s, n, body: inside('for loop'), line });
      } else if (w.s === 'while') { const c = l.expr(); out.push({ k: 'while', c, body: inside('while loop'), line }); }
      else if (w.s === 'if') { const c = l.expr(); out.push({ k: 'if', c, body: inside('if'), other: null, line }); }
      else if (w.s === 'else') { const p = out[out.length - 1]; if (p?.k !== 'if' || p.other) l.fail('else needs an if right before it.'); (p as { other: Stmt[] | null }).other = inside('else'); }
      else if (w.t !== 'name' || WORDS.includes(w.s)) l.fail(`A line can't start with "${w.s}".`);
      else if (['=', '+=', '-=', '*='].includes(l.peek() ?? '')) {
        if (cmd(w.s) || w.s === 'front' || w.s === 'range') l.fail(`${w.s} is a command, so it can't be a name for a number.`);
        const o = l.t[l.i++].s, e = l.expr(); l.end(); out.push({ k: 'set', v: w.s, e: o === '=' ? e : { k: 'op', o: o[0], a: { k: 'var', n: w.s }, b: e }, line });
      } else {
        const c = cmd(w.s); if (!c) { if (w.s === 'front') l.fail('front() only measures. Use it in a while or an if.'); l.fail(`${w.s} is not a command.${maybe(w.s)}`); }
        l.eat('(', `${w.s} needs brackets: ${w.s}(${c!.def ?? ''})`); let arg: Expr | null = null;
        if (c!.unit) { if (l.peek() === ')') l.fail(`How ${c!.unit === 'cm' ? 'far? Put centimetres' : c!.unit === 'deg' ? 'much? Put degrees' : 'long? Put seconds'} between the brackets: ${w.s}(${c!.def})`); arg = l.expr(); }
        else if (l.peek() !== ')' && l.peek() !== null) l.fail(`${w.s}() takes nothing between its brackets.`);
        l.eat(')', 'A closing bracket ) is missing.'); l.end(); out.push({ k: 'cmd', op: w.s as Op, arg, line });
      }
    }
    return out;
  };
  if (rows.length && rows[0].ind) throw new ScriptError(rows[0].n, 'The first line must start at the left edge.');
  return block(0);
}
/** How many commands a program has; a loop counts as one. */
export const size = (p: Stmt[]): number => p.reduce((n, s) => n + 1 + ('body' in s ? size(s.body) : 0) + (s.k === 'if' && s.other ? size(s.other) : 0), 0);

/* ---------- running it ---------- */
export interface Step { op: Op; n: number; line: number; }
const MAX = 20000;
/** Gives the drone's next command each time it is asked. front: free distance ahead, cm. */
export function* run(p: Stmt[], front: () => number): Generator<Step, void, void> {
  const vars = new Map<string, number>(); let idle = 0;
  const ev = (e: Expr, line: number): number => {
    if (e.k === 'num') return e.v; if (e.k === 'front') return Math.round(front()); if (e.k === 'not') return +!ev(e.a, line);
    if (e.k === 'var') { const v = vars.get(e.n); if (v === undefined) throw new ScriptError(line, `${e.n} has no value yet.${maybe(e.n)}`); return v; }
    const a = ev(e.a, line); if (e.o === 'and' && !a) return a; if (e.o === 'or' && a) return a; const b = ev(e.b, line);
    if (['/', '//', '%'].includes(e.o) && b === 0) throw new ScriptError(line, 'You can\'t divide by 0.');
    switch (e.o) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b; case '//': return Math.floor(a / b); case '%': return a - b * Math.floor(a / b); case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b); case '==': return +(a === b); case '!=': return +(a !== b); default: return b; }
  };
  const tick = (line: number) => { if (++idle > MAX) throw new ScriptError(line, 'This loop never ends, and the drone does nothing in it.'); };
  function* list(l: Stmt[]): Generator<Step, void, void> {
    for (const s of l) {
      tick(s.line);
      if (s.k === 'set') vars.set(s.v, ev(s.e, s.line));
      else if (s.k === 'for') { const n = ev(s.n, s.line); for (let i = 0; i < n; i++) { tick(s.line); vars.set(s.v, i); yield* list(s.body); } }
      else if (s.k === 'while') while (ev(s.c, s.line)) { tick(s.line); yield* list(s.body); }
      else if (s.k === 'if') { if (ev(s.c, s.line)) yield* list(s.body); else if (s.other) yield* list(s.other); }
      else {
        const c = CMDS[s.op] as Cmd, n = s.arg ? ev(s.arg, s.line) : 0;
        if (c.unit && !(n >= c.min! && n <= c.max!)) throw new ScriptError(s.line, `${s.op}(${+n.toFixed(2)}): the number must be from ${c.min} to ${c.max}.`);
        idle = 0; yield { op: s.op, n, line: s.line };
      }
    }
  }
  yield* list(p);
}

/* ---------- blocks ---------- */
export type BlockOp = Op | 'repeat' | 'while';
export interface Block { op: BlockOp; n: number; body?: Block[]; }
export const LOOPS = { repeat: { say: 'repeat', min: 1, max: 50, def: 4, step: 1 }, while: { say: 'while wall is farther than', unit: 'cm', min: 20, max: 600, def: 100, step: 10 } } as const;
export const infoOf = (op: BlockOp): Cmd => op === 'repeat' || op === 'while' ? { ...LOOPS[op] } as Cmd : CMDS[op];
export const block = (op: BlockOp): Block => ({ op, n: infoOf(op).def ?? 0, ...(op === 'repeat' || op === 'while' ? { body: [] } : {}) });
/** Blocks as text; an empty loop gives a program that parse() turns down, with a reason. */
export function toText(b: Block[], depth = 0): string {
  const names = 'ijklmn';
  return b.map(x => '    '.repeat(depth) + (x.op === 'repeat' ? `for ${names[depth % 6]} in range(${x.n}):` : x.op === 'while' ? `while front() > ${x.n}:` : `${x.op}(${infoOf(x.op).unit ? x.n : ''})`) + (x.body?.length ? `\n${toText(x.body, depth + 1)}` : '')).join('\n');
}
/** Text as blocks. Throws when the program uses something there is no block for. */
export function toBlocks(p: Stmt[]): Block[] {
  const no = (line: number, what: string): never => { throw new ScriptError(line, `There is no block for ${what}, so this program stays text.`); };
  const num = (e: Expr | null, line: number) => !e ? 0 : e.k === 'num' ? e.v : no(line, 'a calculation or a name');
  return p.map((s): Block => {
    if (s.k === 'cmd') return { op: s.op, n: num(s.arg, s.line) };
    if (s.k === 'for') return { op: 'repeat', n: num(s.n, s.line), body: toBlocks(s.body) };
    if (s.k === 'while') { const c = s.c; if (c.k === 'op' && c.o === '>' && c.a.k === 'front') return { op: 'while', n: num(c.b, s.line), body: toBlocks(s.body) }; return no(s.line, 'this kind of while'); }
    return no(s.line, s.k === 'if' ? 'if' : `the name ${s.v}`);
  });
}
