import * as THREE from 'three';
import type { Kind } from '../missions/room';
import { dark } from '../building/dark';
import { lite, phone } from '../headset';

// The whiteboard of a room, written with markers: what you do here, a sketch of it, how to win, your best result.
// Only the ink is drawn (the board itself is part of the school), so it catches the same light and reflections.
const FONT = '"Patrick Hand", "Rubik", system-ui, sans-serif', INK = '#20242e', RED = '#d8341a', BLUE = '#1f49bd', GREEN = '#1d7f52';
export interface RoomBoardText { kind: Kind; room: string; name: string; goal: string; best: string | null; fly: string }
const HOW: Record<Kind, [string, string, string]> = {
  rings: ['Fly slowly to the first ring', 'Look at the next ring, then turn', 'Same height as the middle'], lasers: ['Stop before each gate', 'Find the gap between the beams', 'Three touches: alarm!'],
  trivia: ['Read the question first', 'Pick A, B or C', 'Fly through that ring'], rescue: ['Your lamp is the only light', 'Look under the tables too', 'Find 3 people, then come back'],
  learn: ['Up and down first', 'Then turn, then forward', 'Small moves of the stick'], shot: ['Stay the same distance away', 'Fly sideways and keep turning', 'One smooth circle'],
  delivery: ['Follow the line to the door', 'Put the parcel on the circle', 'Three parcels, one clock'], sort: ['Hover right above a block', 'Go down slowly to grab it', 'Same colour, same box'],
  build: ['Two posts first', 'Then the long block on top', 'Let go only when it is still'], code: ['Put the blocks in order', 'Run it and watch the drone', 'Change one thing, try again'],
  bench: ['Motors go on the arms', 'Two props turn left, two right', 'The battery goes in last']
};
const W = 1408, K = lite ? 0.625 : 1;
export class RoomBoard {
  mesh: THREE.Mesh; private c = document.createElement('canvas'); private tex: THREE.CanvasTexture; private last = ''; private H: number;
  /** at: the middle of the board, yaw: the way it looks, w and h in metres. */
  constructor(at: THREE.Vector3, yaw: number, w: number, h: number) {
    this.H = Math.round(W * h / w); this.c.width = W * K; this.c.height = Math.round(this.H * K); this.c.getContext('2d')!.scale(K, K); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dark.patch(new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    this.mesh.position.copy(at); this.mesh.rotation.y = yaw; this.mesh.renderOrder = 1;
  }
  /** The marker font has arrived: write it again. */
  fresh() { this.last = ''; }
  show(t: RoomBoardText) {
    const k = JSON.stringify(t); if (k === this.last) return; this.last = k; const g = this.c.getContext('2d')!, H = this.H, u = H / 560; let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
    const X = (s: string, x: number, y: number, size: number, c = INK, max = 9999, align: CanvasTextAlign = 'left') => { let z = size * u; do g.font = `${z}px ${FONT}`; while (g.measureText(s).width > max && --z > 18); g.save(); g.translate(x, y); g.rotate(-0.008 + R() * 0.01); g.fillStyle = c; g.textAlign = align; g.fillText(s, 0, 0); g.restore(); return g.measureText(s).width; };
    /** A line by hand: through the points, a little off. */
    const L = (p: [number, number][], c = INK, w = 7) => { g.beginPath(); p.forEach(([x, y], i) => { const a = x + R() * 5, b = y + R() * 5; if (!i) g.moveTo(a, b); else { const [q, r] = p[i - 1]; g.quadraticCurveTo((q + x) / 2 + R() * 8, (r + y) / 2 + R() * 8, a, b); } }); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
    const O = (x: number, y: number, a: number, b = a, c = INK, w = 7) => { g.beginPath(); for (let i = 0; i <= 26; i++) { const t = i / 24 * Math.PI * 2 - 1.3, k = 1 + (i / 26 - 0.5) * 0.05; g.lineTo(x + Math.cos(t) * a * k, y + Math.sin(t) * b * k); } g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
    const box = (x: number, y: number, w: number, h: number, c = INK, fill = false) => { if (fill) { for (let i = -h; i < w; i += 13) { const a = Math.max(0, i), b = Math.min(w, i + h); L([[x + a, y + a - i], [x + b, y + b - i]], c, 5); } } L([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], c); };
    const drone = (x: number, y: number, s = 1, c = RED) => { L([[x - 30 * s, y], [x + 30 * s, y]], c, 11 * s); L([[x - 62 * s, y - 14 * s], [x - 22 * s, y - 14 * s]], c, 6 * s); L([[x + 22 * s, y - 14 * s], [x + 62 * s, y - 14 * s]], c, 6 * s); L([[x - 42 * s, y - 14 * s], [x - 30 * s, y]], c, 6 * s); L([[x + 42 * s, y - 14 * s], [x + 30 * s, y]], c, 6 * s); O(x, y + 13 * s, 8 * s, 8 * s, c, 5 * s); };
    const arrow = (p: [number, number][], c = BLUE) => { L(p, c, 6); const [a, b] = p[p.length - 1], [q, r] = p[p.length - 2], t = Math.atan2(b - r, a - q); L([[a - 26 * Math.cos(t - 0.5), b - 26 * Math.sin(t - 0.5)], [a, b], [a - 26 * Math.cos(t + 0.5), b - 26 * Math.sin(t + 0.5)]], c, 6); };
    const dash = (f: (t: number) => [number, number], n: number, c = BLUE) => { for (let i = 0; i < n; i++) L([f(i / n), f((i + 0.55) / n)], c, 6); };

    /* left: the words */
    const x = 54; X(t.room, x, 74 * u, 44, BLUE); const tw = X(t.name, x, 166 * u, 104, INK, 720); L([[x, 186 * u], [x + tw * 0.5, 192 * u], [x + tw, 184 * u]], RED, 8);
    HOW[t.kind].forEach((s, i) => { const y = (268 + i * 66) * u; O(x + 20 * u, y - 15 * u, 25 * u, 25 * u, BLUE, 5); X(String(i + 1), x + 20 * u, y + 1 * u, 42, BLUE, 99, 'center'); X(s, x + 66 * u, y, 52, INK, 640); });
    X(t.best ? `Your best: ${t.best}` : 'Not flown yet. Ready?', x, 494 * u, 50, t.best ? GREEN : RED, 460); if (!phone) { const kx = 560, ky = 446 * u; box(kx, ky, 62 * u, 62 * u, INK); X('F', kx + 31 * u, ky + 47 * u, 52, INK, 90, 'center'); X(t.fly, kx + 82 * u, ky + 46 * u, 50, INK, 200); }

    /* right: the sketch */
    g.save(); g.translate(800, H / 2 - 250 * Math.min(u, 1.15)); const z = Math.min(u, 1.15); g.scale(z, z); const S = (W - 830) / z / 560; g.scale(Math.min(1, S), Math.min(1, S));
    switch (t.kind) {
      case 'rings': [[150, 270, 46, 66], [290, 170, 40, 58], [420, 250, 48, 70]].forEach(([a, b, c, d], i) => { O(a, b, c, d, i ? BLUE : RED, 9); L([[a, b + d], [a, 430]], INK, 5); X(String(i + 1), a, b - d - 16, 44, INK, 99, 'center'); }); dash(q => [40 + q * 460, 300 - Math.sin(q * 5.6) * 74], 15, INK); drone(40, 330, 0.8); arrow([[470, 220], [530, 170]]); break;
      case 'lasers': for (const [a, l] of [[150, [[150, 380], [330, 180]]], [330, [[190, 150], [300, 360]]]] as [number, number[][]][]) { L([[a, 110], [a, 430]], INK, 10); L([[a + 110, 110], [a + 110, 430]], INK, 10); for (const [p, q] of l) L([[a, p], [a + 110, q]], RED, 7); } dash(q => [30 + q * 470, 250 + Math.sin(q * 8) * 60], 14); drone(50, 250, 0.8, INK); break;
      case 'trivia': X('?', 90, 300, 260, BLUE); 'ABC'.split('').forEach((c, i) => { O(330 + (i % 2) * 90, 120 + i * 130, 56, 56, i === 1 ? GREEN : INK, 9); X(c, 330 + (i % 2) * 90, 140 + i * 130, 66, i === 1 ? GREEN : INK, 99, 'center'); }); arrow([[215, 300], [350, 255]], RED); drone(215, 330, 0.7); break;
      case 'rescue': drone(110, 130, 1); L([[130, 160], [470, 250]], INK, 5); L([[100, 165], [250, 430]], INK, 5); for (let i = 0; i < 8; i++) L([[150 + i * 34, 200 + i * 14], [140 + i * 22, 260 + i * 22]], '#d9a400', 5); O(390, 340, 24, 24, RED, 8); L([[390, 366], [380, 430], [430, 432]], RED, 9); L([[386, 390], [440, 370]], RED, 7); L([[30, 446], [530, 446]], INK); break;
      case 'learn': for (const [a, l, r] of [[140, 'up', 'turn'], [390, 'forward', 'sideways']] as [number, string, string][]) { O(a, 260, 88, 88, INK, 8); O(a, 260, 26, 26, RED, 10); arrow([[a, 222], [a, 128]]); arrow([[a, 298], [a, 392]]); arrow([[a - 36, 260], [a - 124, 260]]); arrow([[a + 36, 260], [a + 118, 260]]); X(l, a, 108, 42, INK, 200, 'center'); X(r, a, 440, 42, INK, 200, 'center'); } break;
      case 'shot': dash(q => [280 + Math.cos(q * 6.28) * 210, 280 + Math.sin(q * 6.28) * 120], 22); L([[250, 330], [310, 330], [280, 200], [250, 330]], INK, 8); drone(280, 190, 0.6, '#c98a00'); drone(480, 330, 0.8); L([[450, 326], [316, 268]], RED, 4); L([[450, 334], [312, 330]], RED, 4); arrow([[300, 402], [390, 392]]); break;
      case 'delivery': box(40, 250, 90, 80, '#a8662a'); L([[85, 250], [85, 330]], '#a8662a', 5); arrow([[150, 280], [250, 230]]); box(270, 110, 110, 230, BLUE); O(358, 236, 6, 6, BLUE, 6); arrow([[395, 270], [470, 330]]); O(490, 390, 62, 26, RED, 8); drone(85, 190, 0.8); L([[85, 212], [85, 248]], INK, 4); break;
      case 'sort': drone(270, 90, 1); L([[270, 112], [270, 190], [244, 214]], INK, 7); L([[270, 190], [296, 214]], INK, 7); box(244, 214, 52, 48, RED, true); [[60, RED], [230, BLUE], [400, GREEN]].forEach(([a, c]) => { L([[+a, 350], [+a + 12, 440], [+a + 98, 440], [+a + 110, 350]], c as string, 10); }); arrow([[232, 250], [130, 330]]); break;
      case 'build': box(130, 300, 60, 60, BLUE, true); box(130, 366, 60, 60, BLUE, true); box(370, 300, 60, 60, GREEN, true); box(370, 366, 60, 60, GREEN, true); L([[40, 434], [520, 434]]); box(120, 236, 320, 54, RED); drone(280, 110, 1); L([[280, 132], [280, 226]], INK, 5); arrow([[330, 160], [330, 222]]); break;
      case 'code': ['take off', 'forward 100', 'turn right', 'land'].forEach((s, i) => { box(30, 90 + i * 88, 230, 66, [BLUE, GREEN, '#7a4fb0', BLUE][i]); X(s, 48, 136 + i * 88, 44, INK, 200); if (i < 3) L([[145, 158 + i * 88], [145, 176 + i * 88]], INK, 5); }); arrow([[290, 250], [350, 250]]); dash(q => [390 + q * 120, 400 - Math.min(1, q * 2.4) * 220 + Math.max(0, q - 0.7) * 300], 10); drone(470, 150, 0.8); break;
      default: L([[180, 160], [380, 360]], INK, 16); L([[380, 160], [180, 360]], INK, 16); box(238, 222, 84, 78, INK); for (const [a, b, c] of [[180, 160, RED], [380, 160, BLUE], [180, 360, BLUE], [380, 360, RED]] as [number, number, string][]) { O(a, b, 64, 64, c, 6); arrow(c === RED ? [[a - 40, b - 26], [a, b - 46], [a + 36, b - 30]] : [[a + 40, b - 26], [a, b - 46], [a - 36, b - 30]], c); } X('front', 280, 90, 46, INK, 200, 'center'); arrow([[280, 206], [280, 112]], INK);
    }
    g.restore(); this.tex.needsUpdate = true;
  }
}
