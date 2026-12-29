import type { Kind } from '../missions/room';

// Photos of the missions, taken in the game itself (tools/academy/pictures.mjs). The lobby, the screens by the doors and the pause menu show them.
// The rings are in every room, so they have one picture per room.
const cache = new Map<string, HTMLImageElement>();
/** Called when a picture has arrived: draw again. */
export const pictures = { onload: () => { /* set by the game */ } };
export function picture(kind: Kind, room?: string | null): HTMLImageElement | null {
  const id = kind === 'rings' ? `rings-${room ?? 'room6'}` : kind; let i = cache.get(id);
  if (!i) { i = new Image(); i.onload = () => pictures.onload(); i.src = `${import.meta.env.BASE_URL}academy/look/${id}.webp`; cache.set(id, i); }
  return i.complete && i.naturalWidth ? i : null;
}
/** Fill a rounded box with a picture, cut to fit. No picture yet: a quiet field. */
export function cover(g: CanvasRenderingContext2D, i: HTMLImageElement | null, x: number, y: number, w: number, h: number, r: number | number[] = 0, zoom = 1, empty = '#2c313b') {
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); g.fillStyle = empty; g.fillRect(x, y, w, h);
  if (i) { const k = Math.max(w / i.naturalWidth, h / i.naturalHeight) * zoom, a = i.naturalWidth * k, b = i.naturalHeight * k; g.drawImage(i, x + (w - a) / 2, y + (h - b) / 2, a, b); }
  g.restore();
}
