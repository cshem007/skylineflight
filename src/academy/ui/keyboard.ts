import { C, MONO, type Panel } from './panel';
import { T } from '../look/theme';

// A keyboard on a screen in the world. Works with the mouse and with a controller ray; you see the key go down, and holding a key repeats it.

/** Key = what it types, or a name: back, enter, shift, left, right, up, down, space, tab. w = width in keys. */
interface Key { k: string; cap?: string; w?: number; dark?: boolean; }
const row = (s: string): Key[] => [...s].map(k => ({ k }));
const ROWS: Key[][] = [
  [...row('1234567890'), { k: '-' }, { k: '+' }, { k: 'back', cap: '⌫', w: 1.5, dark: true }],
  [...row('qwertyuiop'), { k: '(' }, { k: ')' }, { k: ':', w: 1.5 }],
  [{ k: 'tab', cap: 'Tab', w: 1.25, dark: true }, ...row('asdfghjkl'), { k: '_' }, { k: '=' }, { k: 'enter', cap: 'Enter', w: 1.25, dark: true }],
  [{ k: 'shift', cap: '⇧', w: 1.25, dark: true }, ...row('zxcvbnm'), ...row(',.<>'), { k: '#', w: 1.25 }],
  [...row('*/%'), { k: 'space', cap: 'space', w: 6.5 }, { k: 'left', cap: '◀', dark: true }, { k: 'up', cap: '▲', dark: true }, { k: 'down', cap: '▼', dark: true }, { k: 'right', cap: '▶', dark: true }]
];
const REPEAT = ['back', 'left', 'right', 'up', 'down', 'space'], UNITS = 13.5;

export class Keyboard {
  shift = false; private down: string | null = null; private held = 0; private flash = new Map<string, number>();
  constructor(private type: (key: string) => void) {}
  /** Draws the keys in the box; their ids start with "kb ". */
  draw(p: Panel, x: number, y: number, w: number, h: number) {
    const g = p.g, u = w / UNITS, rh = h / ROWS.length, gap = 8, now = performance.now();
    ROWS.forEach((r, j) => {
      let cx = x + (w - r.reduce((n, k) => n + (k.w ?? 1), 0) * u) / 2;
      for (const k of r) {
        const kw = (k.w ?? 1) * u, id = `kb ${k.k}`, on = this.down === k.k || (this.flash.get(k.k) ?? 0) > now || (k.k === 'shift' && this.shift), hov = p.hover === id, bx = cx + gap / 2, by = y + j * rh + gap / 2 + (on ? 3 : 0), bw = kw - gap, bh = rh - gap;
        g.fillStyle = on ? T.hot : hov ? '#474f5d' : k.dark ? '#23272f' : '#343a45'; g.beginPath(); g.roundRect(bx, by, bw, bh, 12); g.fill(); g.strokeStyle = hov || on ? T.hot : '#3a404b'; g.lineWidth = 3; g.stroke();
        const cap = k.cap ?? (this.shift ? k.k.toUpperCase() : k.k); p.text(cap, cx + kw / 2, by + bh / 2 + (cap.length > 1 ? 11 : 15), cap.length > 1 ? 30 : 42, on ? '#14161b' : C.ink, 'center', 600, MONO);
        p.region(id, cx, y + j * rh, kw, rh); cx += kw;
      }
    });
  }
  press(id: string) { this.down = id.slice(3); this.held = -0.42; this.hit(this.down); }
  release() { this.down = null; }
  /** A key on a real keyboard was used: light it up here too. */
  show(k: string) { this.flash.set(k.toLowerCase(), performance.now() + 130); }
  update(dt: number) { if (this.down && REPEAT.includes(this.down)) { this.held += dt; while (this.held > 0.055) { this.held -= 0.055; this.hit(this.down); } } }
  private hit(k: string) { if (k === 'shift') { this.shift = !this.shift; return; } this.type(k === 'space' ? ' ' : k.length === 1 && this.shift ? k.toUpperCase() : k); if (k.length === 1) this.shift = false; }
}
