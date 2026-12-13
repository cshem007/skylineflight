import { C, MONO, SANS } from './panel';

// Walking HUD: time, where you are, the drone in your bag, and what you can do here.
// PC: drawn over the 3D view. VR: drawn on a small screen on your left wrist.
export interface WalkInfo { minimal?: boolean; place: string; floor: string; drone: string; prompt: string | null; hints: string; crosshair: boolean; toast: string | null; }

export function drawWalkHud(g: CanvasRenderingContext2D, W: number, H: number, s: WalkInfo) {
  const u = Math.min(W / 1920, H / 1080) * 1.0; g.clearRect(0, 0, W, H); g.save(); g.scale(u, u); const w = W / u, h = H / u;
  g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 8;
  const T = (t: string, x: number, y: number, size: number, color = C.ink, align: CanvasTextAlign = 'left', weight = 700, font = MONO) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  if (s.minimal) { g.shadowBlur = 6; T(s.hints, 36, h - 36, 22, 'rgba(200,214,226,.85)', 'left', 500, SANS); g.restore(); return; }
  const now = new Date();
  T(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 36, 70, 52);
  T(now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }), 38, 106, 24, C.muted, 'left', 500, SANS);
  T(s.floor, w - 36, 64, 34, C.cyan, 'right');
  T(s.place, w - 36, 104, 28, C.ink, 'right', 600, SANS);
  T(`Drone in bag · ${s.drone}`, w - 36, 140, 22, C.muted, 'right', 500, SANS);
  if (s.crosshair) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(w / 2, h / 2, 4, 0, 7); g.fill(); }
  if (s.prompt) {
    g.shadowBlur = 0; g.font = `700 34px ${SANS}`; const tw = g.measureText(s.prompt).width + 70;
    g.fillStyle = 'rgba(6,14,20,.86)'; g.beginPath(); g.roundRect(w / 2 - tw / 2, h - 190, tw, 72, 18); g.fill(); g.strokeStyle = C.amber; g.lineWidth = 3; g.stroke();
    T(s.prompt, w / 2, h - 142, 34, C.amber, 'center', 700, SANS);
  }
  if (s.toast) {
    g.shadowBlur = 0; g.font = `600 28px ${SANS}`; const tw = g.measureText(s.toast).width + 60;
    g.fillStyle = 'rgba(6,14,20,.9)'; g.beginPath(); g.roundRect(w / 2 - tw / 2, 150, tw, 62, 16); g.fill(); g.strokeStyle = C.cyan; g.lineWidth = 2; g.stroke();
    T(s.toast, w / 2, 191, 28, C.ink, 'center', 600, SANS);
  }
  g.shadowBlur = 6; T(s.hints, 36, h - 36, 22, 'rgba(200,214,226,.8)', 'left', 500, SANS);
  g.restore();
}

/** The same information, laid out for a 1024 x 512 wrist screen in VR. */
export function drawWrist(g: CanvasRenderingContext2D, s: WalkInfo) {
  const W = 1024, H = 512; g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(6,14,20,.92)'; g.beginPath(); g.roundRect(0, 0, W, H, 40); g.fill(); g.strokeStyle = C.cyan; g.lineWidth = 6; g.stroke();
  const T = (t: string, x: number, y: number, size: number, color = C.ink, align: CanvasTextAlign = 'left', weight = 700, font = MONO) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  const now = new Date();
  T(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 48, 130, 110);
  T(now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }), 52, 188, 40, C.muted, 'left', 500, SANS);
  T(s.floor, W - 48, 110, 56, C.cyan, 'right');
  T(s.place, W - 48, 176, 44, C.ink, 'right', 600, SANS);
  T(`Bag: ${s.drone}`, 48, 270, 40, C.muted, 'left', 500, SANS);
  if (s.prompt) T(s.prompt, 48, 360, 44, C.amber, 'left', 700, SANS);
  T('Stick: teleport · turn   Y: tablet   B: back', 48, 460, 34, 'rgba(200,214,226,.8)', 'left', 500, SANS);
}
