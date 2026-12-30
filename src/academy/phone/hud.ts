import type { HudState } from '../../hud';
import { OSD, T, UI, clamp01, outExpo } from '../look/theme';
import { drawStatic, wrap, type FlyExtras } from '../look/flyHud';

// What a phone shows over the picture. The PC screen shrunk to a phone would have letters of 9 pixels, so this one is drawn in the phone's own pixels:
// what to do at the top, the few numbers a pilot needs beside it, and the way to go. The thumbs own the bottom.

interface Safe { t: number; l: number; r: number }
let safe: Safe | null = null; addEventListener('resize', () => { safe = null; });
/** Room for the notch: the same margins as the buttons. */
function margins(): Safe {
  if (safe) return safe; const e = document.createElement('div'); e.style.cssText = 'position:fixed;visibility:hidden;padding:max(10px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) 0 max(14px,env(safe-area-inset-left))'; document.body.append(e);
  const c = getComputedStyle(e); safe = { t: parseFloat(c.paddingTop), l: parseFloat(c.paddingLeft), r: parseFloat(c.paddingRight) }; e.remove(); return safe;
}
const plateBg = 'rgba(20,22,27,.88)';
/** A calm plate with text, centred on cx. Returns where it ends. */
function plate(g: CanvasRenderingContext2D, t: string, cx: number, y: number, max: number, size = 16, color = '#fff', bg = plateBg) {
  g.font = `600 ${size}px ${UI}`; const l = wrap(g, t, max - 28), w = Math.max(...l.map(a => g.measureText(a).width)) + 28, lh = size * 1.3, h = l.length * lh + 16;
  g.fillStyle = bg; g.beginPath(); g.roundRect(cx - w / 2, y, w, h, 10); g.fill(); g.fillStyle = color; g.textAlign = 'center'; l.forEach((a, i) => g.fillText(a, cx, y + 8 + size * 1.0 + i * lh)); return y + h;
}
/** The answers of a question side by side, in the order of the rings you see: the boards over the rings are too small to read on a phone. */
function row(g: CanvasRenderingContext2D, list: string[], cx: number, y: number, max: number) {
  const n = list.length, gap = 6, w = (max - gap * (n - 1)) / n; g.font = `600 14px ${UI}`; g.textAlign = 'center'; const l = list.map(t => wrap(g, t, w - 16)), h = Math.max(...l.map(a => a.length)) * 18 + 14;
  l.forEach((a, i) => { const x = cx - max / 2 + i * (w + gap); g.fillStyle = 'rgba(255,255,255,.94)'; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill(); g.fillStyle = T.ink; const top = y + (h - a.length * 18) / 2 + 14; a.forEach((t, k) => g.fillText(t, x + w / 2, top + k * 18)); });
}
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function drawPhoneFly(g: CanvasRenderingContext2D, W: number, H: number, dpr: number, s: HudState, x: FlyExtras = {}, answers: string[] | null = null) {
  g.clearRect(0, 0, W, H); g.save(); g.scale(dpr, dpr); g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  const w = W / dpr, h = H / dpr, cx = w / 2, cy = h / 2, tall = h > w, m = margins(), boot = x.boot ?? 99, blink = performance.now() % 700 < 420, quiet = !!s.menu || !!s.extras?.result;
  const O = (t: string, px: number, py: number, size: number, align: CanvasTextAlign = 'left', color = '#fff', font = UI, weight = 700, max = 9999) => { let z = size; g.textAlign = align; do g.font = `${weight} ${z}px ${font}`; while (g.measureText(t).width > max && --z > 11); g.lineWidth = Math.max(3, z * 0.24); g.strokeStyle = 'rgba(8,10,14,.9)'; g.strokeText(t, px, py); g.fillStyle = color; g.fillText(t, px, py); };
  const L = (draw: () => void, width: number, color = '#fff') => { g.beginPath(); draw(); g.lineCap = 'round'; g.strokeStyle = 'rgba(8,10,14,.8)'; g.lineWidth = width + 2.5; g.stroke(); g.strokeStyle = color; g.lineWidth = width; g.stroke(); };
  if (!quiet && boot > 0.7) {
    // the middle, and a horizon that leans with you
    g.save(); g.translate(cx, cy); g.rotate(s.roll); L(() => { for (const d of [-1, 1]) { g.moveTo(d * 44, 0); g.lineTo(d * 70, 0); } }, 1.6); g.restore(); g.beginPath(); g.arc(cx, cy, 2.2, 0, 7); g.lineWidth = 2; g.strokeStyle = 'rgba(8,10,14,.8)'; g.stroke(); g.fillStyle = '#fff'; g.fill();
    // top right: battery, time, height
    const rx = w - m.r, low = s.battery < 0.2, bc = low ? blink ? '#ff6a55' : '#fff' : '#fff'; O(`${Math.round(s.battery * 100)}%`, rx, m.t + 17, 16, 'right', bc, OSD); O(`${fmt(s.flightTime)}  ${Math.max(0, s.agl).toFixed(1)} m high`, rx, m.t + 37, 13, 'right', '#fff', OSD, 600);
    g.font = `700 16px ${OSD}`; const bw = g.measureText(`${Math.round(s.battery * 100)}%`).width, bx = rx - bw - 36; L(() => g.roundRect(bx, m.t + 4, 25, 13, 3), 1.6, bc); g.fillStyle = bc; g.fillRect(bx + 3, m.t + 7, 19 * clamp01(s.battery), 7);
    // top left, next to the pause button: the job
    const ob = s.extras?.objective, ox = m.l + 60, om = (tall ? w - m.r - 150 : cx - 40) - ox;
    if (ob) {
      O(ob.title, ox, m.t + 17, 16, 'left', '#fff', UI, 700, om); if (ob.detail) O(ob.detail, tall ? m.l : ox, tall ? m.t + 72 : m.t + 37, 14, 'left', '#fff', UI, 600, tall ? w - m.l - m.r : Math.max(om, cx + 60 - ox));
      const bar = (px: number, pw: number, on: boolean, k = 1) => { const y = m.t + (tall ? 27 : 46); g.beginPath(); g.roundRect(px, y, pw, 6, 3); g.lineWidth = 2.5; g.strokeStyle = 'rgba(8,10,14,.8)'; g.stroke(); g.fillStyle = 'rgba(255,255,255,.45)'; g.fill(); if (on) { g.beginPath(); g.roundRect(px, y, pw * k, 6, 3); g.fillStyle = T.hot; g.fill(); } };
      const n = x.steps && x.steps.total <= 20 ? x.steps : null; if (n) { const pw = Math.min(16, (Math.min(om, 200) + 4) / n.total - 4); for (let i = 0; i < n.total; i++) bar(ox + i * (pw + 4), pw, i < n.done); } else if (ob.progress !== undefined) bar(ox, Math.min(om, 130), ob.progress > 0.02, clamp01(ob.progress));
    }
    // where to go: brackets when you see it, an arrow at the edge when you do not
    const t = s.extras?.target;
    if (t && !(t.on && t.dist < 0.9)) {
      const top = m.t + (tall ? 190 : 116), px = Math.min(w - m.r - 34, Math.max(m.l + 34, t.x * w)), py = Math.min(h * (tall ? 0.52 : 0.62), Math.max(top, t.y * h));
      if (t.on) { const r = Math.min(46, Math.max(13, 42 / Math.max(0.6, t.dist))), qy = t.y * h; L(() => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(t.x * w + a * r, qy + b * r * 0.5); g.lineTo(t.x * w + a * r, qy + b * r); g.lineTo(t.x * w + a * r * 0.5, qy + b * r); } }, 2.4, T.hot); O(`${t.dist.toFixed(1)} m`, t.x * w, qy - r - 7, 13, 'center', '#fff', OSD); }
      else { g.save(); g.translate(px, py); g.rotate(Math.atan2(t.y * h - cy, t.x * w - cx)); L(() => { g.moveTo(-9, -14); g.lineTo(8, 0); g.lineTo(-9, 14); }, 5, T.hot); g.restore(); O(`${t.dist.toFixed(1)} m`, px, py + 32, 13, 'center', '#fff', OSD); }
    }
    if (x.you && !tall) { const px = x.you.x * w, py = x.you.y * h; g.fillStyle = T.hot; g.beginPath(); g.moveTo(px - 5, py - 7); g.lineTo(px + 5, py - 7); g.lineTo(px, py); g.fill(); O('you', px, py - 11, 12, 'center'); }
    let under = m.t + (tall ? 84 : 60); if (s.banner) under = plate(g, s.banner, cx, under, Math.min(w - m.l - m.r, 460));
    if (answers) row(g, answers, cx, under + 8, Math.min(w - m.l - m.r, 520));
    s.warnings.forEach((t2, i) => { if (blink) O(t2, cx, cy + 44 + i * 20, 15, 'center', '#ff6a55'); });
  }
  g.restore();
  drawStatic(g, W, H, boot < 0.28 ? 1 : boot < 0.75 ? (0.75 - boot) * (Math.sin(boot * 70) * 0.5 + 1.1) : quiet ? 0 : clamp01((0.35 - s.signal) * 1.4));
}

/** Walking: where the arrows lead, and short messages. */
export function drawPhoneWalk(g: CanvasRenderingContext2D, W: number, H: number, dpr: number, s: { place: string; floor: number | null; goal: { text: string; dist: number; turn: number } | null; toast: string | null; age: number }) {
  g.clearRect(0, 0, W, H); g.save(); g.scale(dpr, dpr); g.textBaseline = 'alphabetic'; const w = W / dpr, h = H / dpr, tall = h > w, m = margins(), k = outExpo(s.age / 0.7); g.globalAlpha = k;
  // left: where you are
  g.font = `600 15px ${UI}`; const pw = g.measureText(s.place).width + (s.floor === null ? 28 : 62); g.fillStyle = plateBg; g.beginPath(); g.roundRect(m.l, m.t, pw, 48, 12); g.fill(); let x = m.l + 14;
  if (s.floor !== null) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(m.l + 9, m.t + 9, 30, 30, 7); g.fill(); g.fillStyle = T.ink; g.font = `700 19px ${UI}`; g.textAlign = 'center'; g.fillText(String(s.floor), m.l + 24, m.t + 31); x = m.l + 48; }
  g.font = `600 15px ${UI}`; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(s.place, x, m.t + 29);
  let y = m.t + (tall ? 58 : 0);
  if (s.goal) {
    const max = tall ? w - m.l - m.r - 62 : w - 2 * (Math.max(pw + m.l, 130) + 12) - 62; let z = 15; do g.font = `600 ${z}px ${UI}`; while (g.measureText(s.goal.text).width > max && --z > 11);
    const tw = Math.max(90, Math.min(max, g.measureText(s.goal.text).width)), q = tw + 62, gx = tall ? m.l : w / 2 - q / 2; g.fillStyle = plateBg; g.beginPath(); g.roundRect(gx, y, q, 48, 12); g.fill();
    g.save(); g.translate(gx + 25, y + 24); g.rotate(s.goal.turn); g.beginPath(); g.moveTo(0, -12); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fillStyle = T.hot; g.fill(); g.restore();
    g.fillStyle = '#fff'; g.fillText(s.goal.text, gx + 48, y + 21); g.font = `500 13px ${UI}`; g.fillStyle = T.dim; g.fillText(s.goal.dist < 1.5 ? 'You are there' : `${Math.round(s.goal.dist)} m away`, gx + 48, y + 39); y += 58;
  } else y = m.t + 58;
  if (s.toast) plate(g, s.toast, w / 2, y, Math.min(w - m.l - m.r, 440), 15);
  g.restore();
}
/** Under the take-off film. */
export function drawPhoneSkip(g: CanvasRenderingContext2D, W: number, H: number, dpr: number, k: number) {
  g.save(); g.scale(dpr, dpr); g.textBaseline = 'alphabetic'; g.globalAlpha = k; plate(g, 'Tap to skip', W / dpr / 2, H / dpr - 58, 200, 14); g.restore();
}
