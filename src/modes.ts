// Three ways to use the simulator. One small card row, the same on every page.
export type Mode = 'screen' | 'quest' | 'main';
export const asked = new URLSearchParams(location.search).get('mode');
const onQuest = /OculusBrowser|Quest/i.test(navigator.userAgent), PLANE = /plane(\.html)?$/.test(location.pathname);
export const mode: Mode = asked === 'screen' ? 'screen' : asked === 'quest' || onQuest || document.body.dataset.page === 'desk' ? (PLANE ? 'main' : 'quest') : 'screen';
/** Enter VR is only for a headset's own browser. Phones and laptops can claim VR too (Android does, for cardboard viewers), but there it is just a button in the way.
 *  A PC with a headset on a cable can still open ?mode=quest. */
export async function vrHere() {
  if (!/OculusBrowser|Quest|Pico|Wolvic|VIVE/i.test(navigator.userAgent) && (asked !== 'quest' || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent))) return false;
  try { return !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { return false; }
}
const LIST: { id: Mode; name: string; text: string; url: string }[] = [
  { id: 'screen', name: 'Regular', text: 'Drones and the airplane on this screen', url: PLANE ? './plane.html?mode=screen' : './?mode=screen' },
  { id: 'quest', name: 'Quest regular', text: 'Drones in the headset', url: './?mode=quest' },
  { id: 'main', name: 'Quest main', text: 'The airplane, from inside a real cabin', url: './plane.html?mode=quest' }
];
const css = `.modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;width:100%;margin:0}.modes a{display:grid;gap:3px;align-content:start;padding:10px 12px;border:1px solid rgba(255,255,255,.18);border-radius:10px;background:rgba(8,15,22,.82);color:#c3d1dd;text-decoration:none;font:500 13px/1.35 var(--display);transition:border-color .18s,background .18s}.modes b{font-size:15px;color:#fff}.modes a:hover{border-color:rgba(255,255,255,.55)}.modes a:focus-visible{outline:2px solid #ffb020;outline-offset:2px}.modes [aria-current]{border-color:#3fd0ff;background:rgba(20,80,106,.75)}@media(max-width:560px),(max-height:500px){.modes span{display:none}.modes a{padding:12px 8px;text-align:center}.modes b{font-size:14px}}
#modedlg{border:1px solid rgba(255,255,255,.18);border-radius:16px;background:#0a1118;color:#fff;padding:24px;width:min(680px,calc(100vw - 32px));box-sizing:border-box}#modedlg::backdrop{background:rgba(2,4,6,.7)}#modedlg h2{margin:0 0 16px;font:700 24px var(--display)}#modedlg .modes a{padding:16px}#modedlg button{margin-top:16px;height:44px;padding:0 20px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:none;color:#fff;font:600 15px var(--display);cursor:pointer}@media(max-width:560px){#modedlg .modes{grid-template-columns:1fr}#modedlg .modes span{display:block}#modedlg .modes a{text-align:left}}`;
{ const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); }
export const modeName = LIST.find(m => m.id === mode)!.name;
export const modeCards = () => `<nav class="modes" aria-label="Mode">${LIST.map(m => `<a href="${m.url}"${m.id === mode ? ' aria-current="page"' : ''}><b>${m.name}</b><span>${m.text}</span></a>`).join('')}</nav>`;
export function openModes() { let d = document.getElementById('modedlg') as HTMLDialogElement | null; if (!d) { d = document.createElement('dialog'); d.id = 'modedlg'; d.innerHTML = `<h2>How do you want to fly?</h2>${modeCards()}<button type="button">Close</button>`; d.querySelector('button')!.onclick = () => d!.close(); document.body.appendChild(d); } d.showModal(); }
