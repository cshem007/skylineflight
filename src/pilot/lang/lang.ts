import { HEBREW } from './he';

// English or Hebrew. The code is written in English; in Hebrew every text is looked up when it is put on the screen:
// text on a canvas in the hooks below (so also text from the shared modules), text on the page with tr().
// Hebrew is read from the right, so whole screens are drawn as in a mirror (see mirrored), with the letters turned back.

const KEY = 'academy.lang';
export type Lang = 'en' | 'he';
function choose(): Lang {
  const q = new URLSearchParams(location.search).get('lang'); if (q === 'he' || q === 'en') { save(q); return q; }
  try { const s = localStorage.getItem(KEY); if (s === 'he' || s === 'en') return s; } catch { /* storage blocked */ }
  return navigator.languages?.some(l => /^(he|iw)\b/i.test(l)) ? 'he' : 'en';
}
function save(l: Lang) { try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ } }
export const LANG: Lang = choose(), HE = LANG === 'he';
/** For dates and times. */
export const LOCALE: string | undefined = HE ? 'he-IL' : undefined;
/** Everything already on the screens is in the old language, so the page starts again. */
export function setLang(l: Lang) { save(l); const u = new URL(location.href); u.searchParams.delete('lang'); if (u.href === location.href) location.reload(); else { history.replaceState(null, '', u); location.reload(); } }

/* ---------- looking up ---------- */
const HEB = /[\u0590-\u05ff]/, LATIN = /[A-Za-z]{2}/;
const exact = new Map<string, string>(), shapes: { re: RegExp; he: string; /** Which of the gaps hold program text. */ code: boolean[]; len: number }[] = [];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "{}" stands for any text, "{n}" for a number, "{c}" for program text; in the Hebrew, "{1}" and "{2}" say which one when the order changes
for (const [en, he] of Object.entries(HEBREW)) {
  if (!/\{[nc]?\}/.test(en)) { exact.set(en.toLowerCase(), he); continue; }
  shapes.push({ re: new RegExp(`^${en.split(/(\{[nc]?\})/).map(p => p === '{}' || p === '{c}' ? '(.+?)' : p === '{n}' ? '([−+-]?[\\d.,:]+)' : esc(p)).join('')}$`, 'i'), he, code: [...en.matchAll(/\{([nc]?)\}/g)].map(m => m[1] === 'c'), len: en.replace(/\{[nc]?\}/g, '').length + (en.includes('{n}') ? 0.5 : 0) + (en.startsWith('Line {n}') ? 100 : 0) });
}
shapes.sort((a, b) => b.len - a.len);
/** Numbers with something between them ("3 / 7") and code keep their order inside a Hebrew line. */
const keep = (s: string) => `\u2066${s}\u2069`;
const tidy = (s: string) => HEB.test(s) ? s.replace(/[\u2066][^\u2069]*[\u2069]|[−+]?\d[\d.,:]*(?:\s*[/×–-]\s*\d[\d.,:]*)+|[−+]\d[\d.,:]*/g, m => m[0] === '\u2066' ? m : keep(m)) : s;
const JOINTS = [/(\s{2,})/, /(\s+·\s+)/, /(\. )/, /(: )/, /(, )/];
/** This exact text, or one of the shapes. */
function whole(s: string): string | null {
  const x = exact.get(s.toLowerCase()) ?? exact.get(s.toLowerCase().replace(/\.$/, '')); if (x !== undefined) return s.endsWith('.') && !/[.!?]$/.test(x) ? `${x}.` : x;
  for (const p of shapes) { const m = p.re.exec(s); if (!m) continue; const parts = m.slice(1).map((q, k) => p.code[k] ? code(q) : word(q)); let i = 0; return p.he.replace(/\{(n|\d?)\}/g, (_, k: string) => parts[k && k !== 'n' ? +k - 1 : i++] ?? ''); }
  return null;
}
function look(s: string): string | null {
  if (s.length === 1 && s !== s.toLowerCase()) return null;      // M is a key, m is metres
  const x = whole(s); if (x !== null) return x;
  // a line put together from parts
  for (const j of JOINTS) { const l = s.split(j); if (l.length < 3) continue; const out: string[] = []; let found = false;
    for (let i = 0; i < l.length; i += 2) {      // the longest run of parts that is known as one text
      let n = l.length - 1, t: string | null = null; for (; n >= i; n -= 2) { if (n - i === l.length - 1) continue; const q = l.slice(i, n + 1).join('').trim(); if (/[A-Za-z]/.test(q) && (t = n > i ? whole(q) : look(q) ?? whole(q)) !== null) break; }
      if (t !== null) { found = true; out.push(t); i = n; } else out.push(word(l[i])); if (i + 1 < l.length) out.push(l[i + 1]);
    }
    if (found) return out.join('');
  }
  const both = s.split(' and '), l = both.length > 1 ? both.map(look) : []; if (l.length && l.every(q => q !== null)) return l.join(' ו');
  if (s.endsWith('.')) { const t = look(s.slice(0, -1)); if (t !== null) return `${t}.`; }
  return null;
}
/** A part of a line: translated, or kept as it is and in its own order. */
const code = (s: string) => /[^\w\s]/.test(s) ? keep(s) : s;
const word = (s: string): string => { const t = look(s.trim()); return t !== null ? t : LATIN.test(s) && !HEB.test(s) && /[^\w\s]/.test(s) ? keep(s) : s; };

const seen = new Map<string, string>(); let quiet = 0;
/** Lines with no Hebrew yet, for the automatic checks. */
export const missing = new Set<string>(); (globalThis as unknown as { __missing: Set<string> }).__missing = missing;
/** The text in the language of the page. */
export function tr(s: string): string {
  if (!HE || quiet || !s || HEB.test(s)) return s; const had = seen.get(s); if (had !== undefined) return had;
  const lead = /^\s*/.exec(s)![0], tail = lead.length < s.length ? /\s*$/.exec(s)![0] : '', mid = s.slice(lead.length, s.length - tail.length), t = mid ? look(mid) : null;
  if (t === null && LATIN.test(s)) missing.add(s); const out = t === null ? s : lead + tidy(t) + tail; if (seen.size > 4000) seen.clear(); seen.set(s, out); return out;
}
/** Draw this as it is: program text, a keyboard. */
export function verbatim<R>(f: () => R): R { quiet++; try { return f(); } finally { quiet--; } }
/** Without the invisible marks, for a file. */
export const plain = (s: string) => s.replace(/[\u2066-\u2069]/g, '');

/** The words that are in the page's HTML. */
export function trPage(root: Element | Document = document) {
  if (!HE) return; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), l: Text[] = []; while (w.nextNode()) l.push(w.currentNode as Text);
  for (const n of l) if (!/^(SCRIPT|STYLE)$/.test(n.parentElement?.tagName ?? '')) { const t = tr(n.data.replace(/\s+/g, ' ')); if (t !== n.data) n.data = t; }
  for (const e of root.querySelectorAll('[placeholder],[aria-label],[title]')) for (const a of ['placeholder', 'aria-label', 'title']) { const v = e.getAttribute(a); if (v) e.setAttribute(a, tr(v)); }
}
if (HE) { document.documentElement.lang = 'he'; document.documentElement.dir = 'rtl'; document.title = tr(document.title); }

/* ---------- canvas ---------- */
type G = CanvasRenderingContext2D;
/** Which canvases are being drawn as in a mirror right now. */
const turned = new WeakSet<G>();
export const isTurned = (g: G) => turned.has(g);
/** Draws f as in a mirror that stands at x = mid, in Hebrew only: what is on the left goes to the right. Letters and pictures are turned back. */
export function mirrored(g: G, mid: number, f: () => void) {
  if (!HE || turned.has(g)) { f(); return; } g.save(); g.translate(2 * mid, 0); g.scale(-1, 1); turned.add(g); try { f(); } finally { turned.delete(g); g.restore(); }
}
/** Inside a mirrored drawing: a part that has a real left and right (a map, sticks, program text). It keeps its place. */
export function straight(g: G, mid: number, f: () => void) {
  if (!turned.has(g)) { f(); return; } g.save(); g.translate(2 * mid, 0); g.scale(-1, 1); turned.delete(g); try { f(); } finally { turned.add(g); g.restore(); }
}
if (HE) {
  const P = CanvasRenderingContext2D.prototype, measure = P.measureText, draw = P.drawImage, fonts = new Map<string, string>();
  /** The mono font has no Hebrew letters. */
  const dress = (g: G, s: string) => { const he = HEB.test(s); g.direction = he ? 'rtl' : 'ltr'; if (!he) return null; const f = g.font; if (f.includes('Rubik')) return null; let q = fonts.get(f); if (!q) { q = f.replace(/(\d(?:px|pt))\s.*$/, '$1 Rubik, system-ui, sans-serif'); fonts.set(f, q); } g.font = q; return f; };
  P.measureText = function (s) { const t = tr(String(s)), was = dress(this, t), m = measure.call(this, t); if (was) this.font = was; return m; };
  for (const k of ['fillText', 'strokeText'] as const) {
    const put = P[k];
    P[k] = function (s, x, y, max) {
      const t = tr(String(s)), was = dress(this, t);
      if (turned.has(this)) { const a = this.textAlign; this.save(); this.translate(x, y); this.scale(-1, 1); this.textAlign = a === 'left' ? 'right' : a === 'right' ? 'left' : a; if (max === undefined) put.call(this, t, 0, 0); else put.call(this, t, 0, 0, max); this.restore(); }
      else if (max === undefined) put.call(this, t, x, y); else put.call(this, t, x, y, max);
      if (was) this.font = was;
    };
  }
  P.drawImage = function (this: G, ...a: unknown[]) {
    if (!turned.has(this) || a.length !== 5) { (draw as (...q: unknown[]) => void).apply(this, a); return; }
    const [i, x, y, w, h] = a as [CanvasImageSource, number, number, number, number]; this.save(); this.translate(x + w, y); this.scale(-1, 1); (draw as (...q: unknown[]) => void).call(this, i, 0, 0, w, h); this.restore();
  } as typeof P.drawImage;
}
/** The letters have to be there before a sign is drawn: a canvas does not wait for a font. */
export async function letters() {
  if (!HE) return; try { await Promise.race([Promise.all(['500 20px Rubik', '600 20px Rubik', '700 20px Rubik'].map(f => document.fonts.load(f, 'שלום 123 abc'))), new Promise(r => setTimeout(r, 4000))]); } catch { /* the computer's own font */ }
}
/** A canvas that is always drawn in the mirror: the screens in the school. */
export function turnScreen(g: G, W: number) { if (!HE) return; g.setTransform(-1, 0, 0, 1, W, 0); turned.add(g); }
