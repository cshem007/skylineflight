import { drawWalk, type WalkView } from '../look/walk';
import { T, UI } from '../look/theme';
import { LOCALE, mirrored } from '../lang/lang';

// Walking HUD: time, your goal, where you are, the drone in your bag, and what you can do here.
// PC: drawn over the 3D view (look/walk.ts). VR: drawn on a small screen on your left wrist.
export interface WalkInfo {
  minimal?: boolean; place: string; /** "FLOOR 3" */ floor: string; drone: string; prompt: string | null; /** "WASD walk · E use": the last word is what the key does. */ hints: string; crosshair: boolean; toast: string | null;
  /** The floor plan with you and your way on it, the goal with a needle, the drone's picture. Left out, the screen shows less. */
  map?: WalkView['map']; goal?: WalkView['goal']; picture?: HTMLCanvasElement | null;
}
const short = (p: string) => p.replace(/,? floor \d+| \(home\)/gi, '');
let since = 0, last = 0;

export function drawWalkHud(g: CanvasRenderingContext2D, W: number, H: number, s: WalkInfo) {
  const now = performance.now(); if (!s.minimal) { if (now - last > 600) since = now; last = now; }      // comes in again after a flight or the whiteboard
  drawWalk(g, W, H, {
    place: short(s.place), floor: parseInt(s.floor.replace(/\D/g, '')) || 0, drone: { name: s.drone, battery: 1, ok: true, picture: s.picture }, goal: s.goal, map: s.map, prompt: s.prompt, toast: s.toast,
    keys: s.hints.split(' · ').map(t => { const i = t.lastIndexOf(' '); return [t.slice(0, i), t.slice(i + 1)] as [string, string]; }), age: (now - since) / 1000, crosshair: s.crosshair, tip: s.minimal ? s.hints : null
  });
}

/** The same information, laid out for a 1024 x 512 wrist screen in VR. */
export function drawWrist(g: CanvasRenderingContext2D, s: WalkInfo) { mirrored(g, 512, () => wrist(g, s)); }
function wrist(g: CanvasRenderingContext2D, s: WalkInfo) {
  const W = 1024, H = 512; g.clearRect(0, 0, W, H);
  g.fillStyle = T.ink; g.beginPath(); g.roundRect(0, 0, W, H, 40); g.fill();
  const X = (t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', weight = 600, max = W - 96) => { let z = size; g.textAlign = align; do g.font = `${weight} ${z}px ${UI}`; while (g.measureText(t).width > max && --z > 20); g.fillStyle = color; g.fillText(t, x, y); };
  const now = new Date(), f = s.floor.replace(/\D/g, '');
  X(now.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false }), 48, 136, 116, '#fff', 'left', 700); X(now.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }), 52, 190, 40, T.dim, 'left', 500);
  if (f) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(W - 142, 46, 94, 94, 18); g.fill(); X(f, W - 95, 118, 70, T.ink, 'center', 700); } X(short(s.place) || 'School', W - 48, 190, 42, '#fff', 'right', 600, 480);
  X(`In your bag: ${s.drone}`, 48, 268, 42, T.dim, 'left', 500);
  if (s.prompt) { g.fillStyle = T.hot; g.beginPath(); g.roundRect(36, 300, W - 72, 96, 20); g.fill(); X(s.prompt.replace(/\s{3,}/g, '    '), 64, 362, 44, T.ink, 'left', 600, W - 128); }
  X(s.goal ? `${s.goal.text} · ${Math.round(s.goal.dist)} m` : 'Stick: teleport and turn · Y: tablet · B: back', 48, 460, 36, T.dim, 'left', 500);
}
