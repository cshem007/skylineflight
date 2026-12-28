import * as THREE from 'three';
import { inPolygon } from '../building/manifest';

// A screen in the 3D world: a canvas drawn in 2D, shown as a texture on one or more planes.
// Clicks come in as a UV point (mouse ray on PC, controller ray in VR), so the same screen works everywhere.

export const MONO = '"JetBrains Mono", ui-monospace, monospace', SANS = '"Space Grotesk", system-ui, sans-serif';
export const C = { bg: '#071019', card: '#0c1822', line: '#1d3a4c', ink: '#e8f0f6', muted: '#8fa3b5', cyan: '#3fd0ff', amber: '#ffb020', green: '#5be38c', red: '#ff5d5d' };

export interface Hit { id: string; x: number; y: number; w: number; h: number; /** True shape in panel pixels, when it is not a rectangle. */ shape?: [number, number][]; }

export class Panel {
  canvas = document.createElement('canvas');
  g: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  hits: Hit[] = [];
  hover: string | null = null;
  constructor(public W: number, public H: number) {
    this.canvas.width = W; this.canvas.height = H; this.g = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
  }
  /** A plane showing this panel, `width` metres wide. */
  mesh(width: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width * this.H / this.W), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    m.userData.panel = this; return m;
  }
  begin() { this.hits = []; this.g.clearRect(0, 0, this.W, this.H); }
  end() { this.tex.needsUpdate = true; }
  /** Which button is under a UV point on the plane. */
  pick(uv: THREE.Vector2) { const x = uv.x * this.W, y = (1 - uv.y) * this.H; for (let i = this.hits.length - 1; i >= 0; i--) { const h = this.hits[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h && (!h.shape || inPolygon(h.shape, x, y))) return h.id; } return null; }

  /* ---------- drawing helpers ---------- */
  text(t: string, x: number, y: number, size: number, color = C.ink, align: CanvasTextAlign = 'left', weight = 600, font = SANS) {
    const g = this.g; g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillText(t, x, y);
  }
  /** Wrapped text; returns the y below the last line. */
  para(t: string, x: number, y: number, w: number, size: number, color = C.muted, lh = 1.35) {
    const g = this.g; g.font = `500 ${size}px ${SANS}`; g.fillStyle = color; g.textAlign = 'left';
    let line = ''; for (const word of t.split(' ')) { const test = line ? `${line} ${word}` : word; if (g.measureText(test).width > w && line) { g.fillText(line, x, y); y += size * lh; line = word; } else line = test; }
    if (line) { g.fillText(line, x, y); y += size * lh; } return y;
  }
  card(x: number, y: number, w: number, h: number, title?: string) {
    const g = this.g; g.fillStyle = C.card; g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill();
    g.strokeStyle = C.line; g.lineWidth = 3; g.stroke();
    if (title) this.text(title, x + 32, y + 56, 30, C.cyan, 'left', 700, MONO);
  }
  button(id: string, label: string, x: number, y: number, w: number, h: number, kind: 'primary' | 'normal' | 'on' | 'ghost' = 'normal', size = 34) {
    const g = this.g, hov = this.hover === id;
    const fill = kind === 'primary' ? C.cyan : kind === 'on' ? '#173b4f' : kind === 'ghost' ? 'rgba(255,255,255,.04)' : '#10222f';
    g.fillStyle = hov && kind !== 'primary' ? '#1b4258' : fill; g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill();
    g.strokeStyle = kind === 'primary' ? C.cyan : hov || kind === 'on' ? C.cyan : C.line; g.lineWidth = hov ? 5 : 3; g.stroke();
    this.text(label, x + w / 2, y + h / 2 + size * 0.36, size, kind === 'primary' ? '#04131c' : C.ink, 'center', 700);
    this.hits.push({ id, x, y, w, h });
  }
  region(id: string, x: number, y: number, w: number, h: number, shape?: [number, number][]) { this.hits.push({ id, x, y, w, h, shape }); }
}
