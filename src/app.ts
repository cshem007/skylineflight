// The simulator as an app: our Android app around this page, or "install" where the browser offers it.
interface Phone { share(text: string): void; save?(name: string, b64: string): boolean }
interface InstallEvent extends Event { prompt(): Promise<void> }
const w = window as unknown as { SkylineApp?: Phone; __back?: () => boolean };
export const inApp = !!w.SkylineApp;
const quest = /OculusBrowser|Quest/i.test(navigator.userAgent), android = /Android/.test(navigator.userAgent) && !quest, apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
let offer: InstallEvent | null = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; });

/** What the menu can say about getting the app; null when there is nothing to get. */
export function appRow(): { sub: string } | null {
  if (inApp || installed && !android) return null;
  return android ? { sub: 'Works with the DJI remote cable, and without internet' } : offer || apple ? { sub: 'An icon on your home screen, full screen, works offline' } : null;
}
/** Android gets the file, others the browser's own question. Returns text to show when the player has to do it by hand. */
export function getApp(): string | null {
  if (android) { const a = document.createElement('a'); a.href = './app/skyline.apk'; a.download = 'skyline.apk'; a.click(); return '<p><b>1.</b> Open the downloaded file, skyline.apk.</p><p><b>2.</b> Android asks if your browser may install apps. Allow it once.</p><p><b>3.</b> Open Skyline FPV. For the DJI remote: close DJI Fly, switch the remote on and plug the phone in like always.</p><p class="soft">Android warns about apps from outside the Play Store. That is normal here: this one is not in the store.</p>'; }
  if (offer) { void offer.prompt(); offer = null; return null; }
  return '<p>In Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>.</p>';
}
/** Sends a text with a link through whatever this device has. Resolves to what happened. */
export async function send(text: string): Promise<'shared' | 'copied' | 'failed'> {
  if (w.SkylineApp) { w.SkylineApp.share(text); return 'shared'; }
  if (navigator.share && navigator.maxTouchPoints > 0) try { await navigator.share({ text }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'shared'; }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
/** Keeps a photo where this device keeps photos. Says what happened, in words for the player. */
export async function keepPhoto(b: Blob): Promise<string> {
  const d = new Date(), name = `skyline-${[d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join('')}.jpg`;
  if (w.SkylineApp) {
    if (!w.SkylineApp.save) return 'To keep photos, get the new app';
    const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
    return w.SkylineApp.save(name, url.slice(url.indexOf(',') + 1)) ? 'Saved to your photos' : 'This phone could not save it';
  }
  const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000); return 'Saved to Downloads';
}
/** Android's back button. The page says what is open; an open window always goes first. */
export function onBack(more: () => boolean = () => false) {
  w.__back = () => { const d = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].pop(); if (d) { d.close(); return true; } return more(); };
}
onBack();

if ('serviceWorker' in navigator && (import.meta as unknown as { env: { PROD: boolean } }).env.PROD) addEventListener('load', () => setTimeout(async () => {
  try { const first = !navigator.serviceWorker.controller; await navigator.serviceWorker.register('./sw.js'); const r = await navigator.serviceWorker.ready; if (first) r.active?.postMessage([location.href, ...performance.getEntriesByType('resource').map(e => e.name)].filter(u => u.startsWith('http'))); } catch { /* no offline copy, nothing else changes */ }
}, 4000));
