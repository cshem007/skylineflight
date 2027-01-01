import type * as THREE from 'three';
import { send } from './app';
import { device } from './device';

// Nothing may end in a frozen picture. One broken frame is skipped. If the graphics of the device stop, the player is told and starts again with lighter graphics.
// If the whole page was closed by the phone (too little memory), the next visit notices and starts lighter. Nothing of this is sent anywhere, unless you send the report yourself.

/* ---------- small repairs for browsers ---------- */
{ // a very short tap is already over when we ask for it: not worth stopping for
  const f = Element.prototype.setPointerCapture; Element.prototype.setPointerCapture = function (id) { try { f.call(this, id); } catch { /* the finger is gone */ } };
  const P = CanvasRenderingContext2D.prototype; P.roundRect ??= function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | DOMPointInit | (number | DOMPointInit)[] = 0) {      // Safari before 16
    const k = Math.min(typeof r === 'number' ? r : Array.isArray(r) && typeof r[0] === 'number' ? r[0] : 0, Math.abs(w) / 2, Math.abs(h) / 2); this.moveTo(x + k, y); this.arcTo(x + w, y, x + w, y + h, k); this.arcTo(x + w, y + h, x, y + h, k); this.arcTo(x, y + h, x, y, k); this.arcTo(x, y, x + w, y, k); this.closePath();
  };
}

/* ---------- what happened, kept on this device ---------- */
interface Trace { page: string; step: string; at: number; from: number; open: boolean; tab: string; /** how often it stopped lately */ bad: number; badAt: number; errs: string[]; gpu: string }
const KEY = 'skyline.trace', DAYS = 3 * 864e5, page = document.body.dataset.page ?? (/(\w+)(\.html)?$/.exec(location.pathname)?.[1] || 'index');
const tab = (() => { try { const t = sessionStorage.getItem(KEY) ?? Math.random().toString(36).slice(2, 10); sessionStorage.setItem(KEY, t); return t; } catch { return ''; } })();
const old = (() => { try { const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Trace | null; return t && typeof t === 'object' && typeof t.at === 'number' ? t : null; } catch { return null; } })(), now = Date.now();
/** The last visit ended without saying goodbye. Another tab that is simply still open does not count. */
const died = !!old?.open && now - old.at < 864e5 && (old.tab === tab || now - old.at > 20000);
const T: Trace = { page, step: 'loading', at: now, from: now, open: true, tab, bad: (old && now - (old.badAt || 0) < DAYS ? old.bad || 0 : 0) + +died, badAt: died ? now : old?.badAt ?? 0, errs: [], gpu: '' };
/** How many steps lighter than normal the graphics should start, because it stopped lately. */
export const lighter = Math.min(2, T.bad);
let inXr = () => false; const save = () => { try { T.at = Date.now(); T.open = !document.hidden || inXr(); localStorage.setItem(KEY, JSON.stringify(T)); } catch { /* full, or a private window */ } };
save(); setInterval(() => { if (!document.hidden || inXr()) save(); }, 5000); document.addEventListener('visibilitychange', save); addEventListener('pageshow', e => { if (e.persisted) save(); });
addEventListener('pagehide', () => { try { T.open = false; localStorage.setItem(KEY, JSON.stringify(T)); } catch { /* same */ } });
/** What the player is doing, for the report. */
export function step(s: string) { T.step = s; save(); }
function note(e: unknown) { const x = e as Error, s = `${x?.message ?? String(e)} | ${(x?.stack ?? '').split('\n').filter(l => /\.(js|ts)/.test(l)).slice(0, 3).map(l => l.trim().replace(/https?:\/\/[^/]+\//, '')).join(' < ')}`.slice(0, 400); if (T.errs.includes(s) || T.errs.length > 7) return; T.errs.push(s); save(); }

const build = () => /([\w-]+)\.js/.exec([...document.querySelectorAll<HTMLScriptElement>('script[type=module][src]')].pop()?.src ?? '')?.[1] ?? '?';
function report(t: Trace) { const n = navigator as Navigator & { deviceMemory?: number }; return [`Upsyfly report`, `Where: ${t.page}, ${t.step}, after ${Math.round((t.at - t.from) / 1000)} s`, `Stopped lately: ${T.bad}`, ...t.errs.map(e => `Error: ${e}`), `Device: ${device}, ${n.userAgent}`, `Screen: ${screen.width}x${screen.height} @${devicePixelRatio}${n.deviceMemory ? `, memory ${n.deviceMemory} GB` : ''}`, `Graphics: ${t.gpu || T.gpu || '?'}`, `Version: ${build()}`].join('\n'); }
async function sendReport(t: Trace, b: HTMLButtonElement) { const how = await send(report(t)); b.textContent = how === 'copied' ? 'Copied. Now paste it in a message' : how === 'shared' ? 'Thank you' : 'This did not work here'; }

/* ---------- what you see ---------- */
const css = document.createElement('style'); css.textContent = '#stopped,#wasbad{font:500 17px/1.45 "Space Grotesk",system-ui,sans-serif;color:#f5f8fa;box-sizing:border-box}#stopped{position:fixed;inset:0;z-index:2147482000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;background:rgba(4,7,10,.93)}#stopped h2{margin:0;font-size:clamp(28px,5vw,44px);line-height:1.1}#stopped p{margin:0 0 8px;max-width:42ch;color:#c6d2dc}#stopped button,#wasbad button{font:inherit;font-weight:600;min-height:48px;padding:0 20px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:none;color:inherit;cursor:pointer}#stopped button.main{min-height:60px;padding:0 36px;border:0;background:#ffb020;color:#1a1000;font-size:20px;font-weight:700}#wasbad{position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:12px;width:max-content;max-width:calc(100vw - 24px);padding:10px 10px 10px 18px;border-radius:16px;background:#14212b;box-shadow:0 8px 30px rgba(0,0,0,.4);font-size:16px}#wasbad button{flex:none}#wasbad button:last-child{border:0;padding:0 14px}'; document.head.append(css);
let over = false, isReady = false;
function show(title: string, text: string) {
  if (document.getElementById('stopped')) return; document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d => d.close()); if (document.pointerLockElement) document.exitPointerLock();
  const d = document.createElement('div'); d.id = 'stopped'; d.setAttribute('role', 'alertdialog'); d.innerHTML = `<h2>${title}</h2><p>${text}</p><button type="button" class="main">Start again</button><button type="button">Send a report</button>`; const [a, b] = d.querySelectorAll('button'); a.onclick = () => location.reload(); b.onclick = () => void sendReport(T, b); document.body.append(d); a.focus();
}
/** It is over for this page: say so, and make the next start lighter. */
function stop(title: string, text: string, count = true) { if (over) return; over = true; if (count) { T.bad++; T.badAt = Date.now(); } save(); show(title, text); }

addEventListener('error', e => { if (!e.error) return; note(e.error); early(e.error); }); addEventListener('unhandledrejection', e => { note(e.reason); early(e.reason); });
/** An error before anything was on the screen. Give it a moment: it may be something small. */
function early(e: unknown) { if (isReady || over) return; setTimeout(() => { if (isReady) return; if (/webgl/i.test(String((e as Error)?.message ?? e))) stop('No 3D graphics here', 'This browser cannot draw 3D. Update it, or open Upsyfly in Chrome or Safari.', false); else stop('It could not start', 'Check your internet connection and start again. Your scores and settings are safe.', false); }, 5000); }
/** The page has loaded. After a visit that stopped by itself: say what changed, and offer the report. */
export function ready() {
  isReady = (window as unknown as { __up: boolean }).__up = true; if (T.step === 'loading') step('menu'); if (over) { over = false; document.getElementById('stopped')?.remove(); } if (!died || !old) return;
  const d = document.createElement('div'); d.id = 'wasbad'; d.setAttribute('role', 'status'); d.innerHTML = '<span>Upsyfly stopped last time. The graphics are lighter now.</span><button type="button">Send a report</button><button type="button" aria-label="Close">✕</button>'; const [a, b] = d.querySelectorAll('button'); a.onclick = () => void sendReport(old, a); b.onclick = () => d.remove(); document.body.append(d); setTimeout(() => d.remove(), 25000);
}

/** Around the picture loop. three.js asks for the next frame only when this one went well, so one error would freeze everything. */
export function steady(r: THREE.WebGLRenderer, frame: (t: number, f?: XRFrame) => void) {
  inXr = () => r.xr.isPresenting; let bad = 0; const gl = r.getContext(); try { const i = gl.getExtension('WEBGL_debug_renderer_info'); T.gpu = String(gl.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 120); } catch { /* not told */ }
  const lost = () => { T.errs.push('the graphics stopped'); void r.xr.getSession()?.end().catch(() => null); stop('The graphics stopped', 'Your device ran out of room for the picture. Start again: it will be a bit lighter. Your scores and settings are safe.', !document.hidden); };
  r.domElement.addEventListener('webglcontextlost', lost); if (gl.isContextLost()) lost();
  return (t: number, f?: XRFrame) => { if (over) return; try { frame(t, f); bad = 0; } catch (e) { note(e); if (!bad) console.error(e); if (!r.xr.enabled) r.xr.enabled = true; if (++bad > 90) { void r.xr.getSession()?.end().catch(() => null); stop('Something broke', 'This should not happen. Please send the report, then start again. Your scores and settings are safe.'); } } };
}
