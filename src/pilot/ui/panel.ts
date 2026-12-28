import * as THREE from 'three';
import { inPolygon } from '../building/manifest';
import { T, UI } from '../look/theme';
import { HE, straight, tr, turnScreen } from '../lang/lang';

// A screen in the 3D world: a canvas drawn in 2D, shown as a texture on one or more planes.
// Clicks come in as a UV point (mouse ray on PC, controller ray in VR), so the same screen works everywhere.

export const MONO = '"JetBrains Mono", ui-monospace, monospace', SANS = UI;
/** The colours of a screen. C: an ink plate (screens in the school). PAPER: the whiteboard and the tablet. */
export interface Skin { bg: string; card: string; line: string; ink: string; muted: string; cyan: string; amber: string; green: string; red: string; key: string; keyOver: string; on: string; onInk: string }
export const C: Skin = { bg: T.ink, card: T.ink2, line: '#3a404b', ink: '#ffffff', muted: T.dim, cyan: '#9db8ff', amber: '#ff7a55', green: '#5be38c', red: '#ff6b6b', key: '#343a45', keyOver: '#474f5d', on: '#ffffff', onInk: T.ink };
export const PAPER: Skin = { bg: T.paper, card: T.wash, line: T.line, ink: T.ink, muted: T.muted, cyan: T.school, amber: T.hotDeep, green: T.ok, red: T.bad, key: '#ffffff', keyOver: T.schoolWash, on: T.ink, onInk: '#ffffff' };

export interface Hit { id: string; x: number; y: number; w: number; h: number; /** True shape in panel pixels, when it is not a rectangle. */ shape?: [number, number][]; }

export class Panel {
  canvas = document.createElement('canvas');
  g: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  hits: Hit[] = [];
  hover: string | null = null;
  constructor(public W: number, public H: number, public skin: Skin = C) {
    this.canvas.width = W; this.canvas.height = H; this.g = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
  }
  /** A plane showing this panel, `width` metres wide. */
  mesh(width: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * this.H / this.W), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    m.userData.panel = this; return m;
  }
  begin() { this.hits = []; turnScreen(this.g, this.W); this.g.clearRect(0, 0, this.W, this.H); }
  end() { this.tex.needsUpdate = true; }
  /** A UV point on the plane, in the pixels the screen is laid out in. */
  px(uv: THREE.Vector2): [number, number] { return [(HE ? 1 - uv.x : uv.x) * this.W, (1 - uv.y) * this.H]; }
  /** Which button is under a UV point on the plane. */
  pick(uv: THREE.Vector2) { return this.at(...this.px(uv)); }
  at(x: number, y: number) { for (let i = this.hits.length - 1; i >= 0; i--) { const h = this.hits[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h && (!h.shape || inPolygon(h.shape, x, y))) return h.id; } return null; }

  /** A part that is not turned around in Hebrew (a map, a keyboard), between x and x + w. Its buttons move along with it. */
  straight(x: number, w: number, f: () => void) {
    const n = this.hits.length, turn = (a: number) => 2 * x + w - a; straight(this.g, x + w / 2, f);
    if (HE) for (const h of this.hits.slice(n)) { h.x = turn(h.x + h.w); h.shape = h.shape?.map(([a, b]) => [turn(a), b]); }
  }

  /* ---------- drawing helpers ---------- */
  text(t: string, x: number, y: number, size: number, color = this.skin.ink, align: CanvasTextAlign = 'left', weight = 600, font = SANS) {
    const g = this.g; g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(t, x, y);
  }
  /** Wrapped text; returns the y below the last line. */
  para(t: string, x: number, y: number, w: number, size: number, color = this.skin.muted, lh = 1.35) {
    const g = this.g; g.font = `500 ${size}px ${SANS}`; g.fillStyle = color; g.textAlign = 'left';
    let line = ''; for (const word of tr(t).split(' ')) { const test = line ? `${line} ${word}` : word; if (g.measureText(test).width > w && line) { g.fillText(line, x, y); y += size * lh; line = word; } else line = test; }
    if (line) { g.fillText(line, x, y); y += size * lh; } return y;
  }
  card(x: number, y: number, w: number, h: number, title?: string) {
    const g = this.g; g.fillStyle = this.skin.card; g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill();
    if (title) this.text(title, x + 32, y + 62, 40, this.skin.ink, 'left', 700);
  }
  /** primary = the one thing to do here (hot), on = chosen, ghost = quiet. */
  button(id: string, label: string, x: number, y: number, w: number, h: number, kind: 'primary' | 'normal' | 'on' | 'ghost' = 'normal', size = 34) {
    const g = this.g, hov = this.hover === id, k = this.skin;
    g.fillStyle = kind === 'primary' ? hov ? '#ff6a44' : T.hot : kind === 'on' ? k.on : hov ? k.keyOver : kind === 'ghost' ? 'transparent' : k.key; g.beginPath(); g.roundRect(x, y, w, h, 14); g.fill();
    if (kind === 'ghost' && !hov) { g.strokeStyle = k.line; g.lineWidth = 3; g.stroke(); }
    this.text(label, x + w / 2, y + h / 2 + size * 0.36, size, kind === 'primary' ? T.ink : kind === 'on' ? k.onInk : k.ink, 'center', 600);
    this.hits.push({ id, x, y, w, h });
  }
  region(id: string, x: number, y: number, w: number, h: number, shape?: [number, number][]) { this.hits.push({ id, x, y, w, h, shape }); }
}
