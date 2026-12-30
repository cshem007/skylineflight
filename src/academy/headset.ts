import * as THREE from 'three';
import { device } from '../device';
import { isTouch } from '../touch';

// The Quest 3 and the Quest 3S run the same school as a PC with a phone's memory. What is lighter for them is decided here:
// smaller pictures, no lamp reflections, smaller screens, and no hidden page behind the headset picture.
// It also writes down how far the game got. A crash takes the whole page away, so the next start tells where the last one stopped.

export const headset = device === 'quest' || new URLSearchParams(location.search).has('lite');
/** A phone or a tablet: thumb sticks and some of the missions (src/academy/phone). */
export const phone = isTouch && !headset;
/** Runs the lighter school. */
export const lite = headset || phone;
/** Canvas pixels of a screen in the school, as a part of what a PC gets. */
export const screenScale = lite ? 0.75 : 1;
/** The longest side of a picture on a wall or a floor. */
const LONGEST = 1280;

/** Make the pictures of a model smaller, and let go of the originals once the graphics card has its own copy. */
export async function shrink(root: THREE.Object3D) {
  const maps = new Set<THREE.Texture>(), used = new Map<THREE.Source, number>();
  root.traverse(o => { const m = (o as THREE.Mesh).material; if (m) for (const q of [m].flat() as THREE.MeshBasicMaterial[]) if (q.map) maps.add(q.map); });
  for (const t of maps) used.set(t.source, (used.get(t.source) ?? 0) + 1);
  for (const s of used.keys()) {
    const i = s.data as ImageBitmap; if (!(i instanceof ImageBitmap)) continue; const k = LONGEST / Math.max(i.width, i.height); if (k >= 1) continue;
    s.data = await createImageBitmap(i, { resizeWidth: Math.round(i.width * k), resizeHeight: Math.round(i.height * k), resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); i.close();
  }
  for (const t of maps) if (used.get(t.source) === 1) t.onUpdate = () => { const i = t.source.data as ImageBitmap; if (i instanceof ImageBitmap) i.close(); };
}

/** Start the headset picture. three.js makes the page's own canvas as large as the headset picture (with 4x smoothing over 150 MB on a Quest 3), and nobody can see it: keep it tiny. */
export async function present(r: THREE.WebGLRenderer, session: XRSession) {
  const size = r.setSize; r.setSize = (_w, _h, style) => size.call(r, 16, 16, style);
  try { await r.xr.setSession(session); } finally { r.setSize = size; }
}

/** Hand every picture that can be seen from the start to the graphics card now, a few at a time. */
export async function warm(r: THREE.WebGLRenderer, scene: THREE.Object3D, on: (k: number) => void) {
  const maps = new Set<THREE.Texture>();
  scene.traverseVisible(o => { const m = (o as THREE.Mesh).material; if (m) for (const q of [m].flat() as THREE.MeshBasicMaterial[]) for (const t of [q.map, q.lightMap]) if (t?.image) maps.add(t); });
  let n = 0; for (const t of maps) { r.initTexture(t); if (++n % 4 === 0) { on(n / maps.size); await new Promise(f => setTimeout(f)); } }
}

/* ---------- how far it got ---------- */
interface Trace { step: string; since: number; at: number; seen: string; open: boolean }
const KEY = 'academy:trace', read = (): Trace | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Trace | null; } catch { return null; } };
const before = lite ? read() : null; let failed = false, now: Trace = { step: 'opening the page', since: Date.now(), at: Date.now(), seen: '', open: true };
const save = () => { if (lite) try { now.at = Date.now(); localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* storage is full or off: the game does not need it */ } };
export const trace = {
  /** Where the last visit stopped by itself, or null when it was closed the normal way. */
  crashed: before?.open ? `${before.step}${before.seen ? `, ${before.seen}` : ''}, after ${Math.max(0, Math.round((before.at - before.since) / 1000))} s` : null,
  step(step: string) { if (failed || step === now.step) return; now = { step, since: Date.now(), at: Date.now(), seen: '', open: true }; save(); },
  /** Every second or two: still alive, and what is going on. */
  alive(seen: string) { if (failed) return; now.seen = seen; save(); },
  /** It stopped, but the page still lives: keep this record for the next visit, whatever happens now. */
  fail(what: string) { if (failed) return ''; failed = true; now.seen = [what, now.seen].filter(Boolean).join(', '); save(); return `${now.step}, ${now.seen}`; },
  /** The page is closed or put aside on purpose. */
  close() { now.open = failed; save(); }
};
if (lite) { save(); addEventListener('pagehide', () => trace.close()); }
// a phone throws away pages in the background without a word: that is not a crash
if (phone) document.addEventListener('visibilitychange', () => { if (document.hidden) trace.close(); else { now.open = true; save(); } });
