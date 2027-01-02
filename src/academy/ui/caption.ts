import { T, UI, clamp01, outExpo } from '../look/theme';
import { wrap } from '../look/flyHud';

// What the coach says: a white plate with the name on it. White, because the plates of the game itself are ink.

export interface Caption { name: string; text: string; /** Seconds since it came up, and until it goes. */ age: number; left: number }
/** Drawn around (cx, y): y is the bottom of the plate, or its top with `down`. Units are pixels of a screen `k` times as large. */
export function drawCaption(g: CanvasRenderingContext2D, c: Caption, cx: number, y: number, max: number, k: number, down = false) {
  const on = Math.min(outExpo(c.age / 0.5), clamp01(c.left / 0.25)); if (on <= 0) return;
  g.save(); g.scale(k, k); g.globalAlpha = on; g.textBaseline = 'alphabetic'; cx /= k; y /= k; max /= k;
  const S = 28, pad = 26; g.font = `600 ${S}px ${UI}`; const l = wrap(g, c.text, max - pad * 2), w = Math.max(180, ...l.map(t => g.measureText(t).width)) + pad * 2, h = l.length * S * 1.3 + 62, x = cx - w / 2, top = (down ? y : y - h) + (1 - on) * 14;
  g.fillStyle = '#fff'; g.shadowColor = 'rgba(10,12,18,.35)'; g.shadowBlur = 18; g.beginPath(); g.roundRect(x, top, w, h, 16); g.fill(); g.shadowBlur = 0; g.shadowColor = 'transparent';
  g.textAlign = 'left'; g.font = `700 20px ${UI}`; g.fillStyle = T.school; g.fillText(c.name, x + pad, top + 34); g.font = `600 ${S}px ${UI}`; g.fillStyle = T.ink; l.forEach((t, i) => g.fillText(t, x + pad, top + 34 + S * 1.3 * (i + 1) - 1)); g.restore();
}
