import './privacy.css';

// The privacy page (privacy.html): everything Upsyfly keeps in this browser, gone with one button.

const wipe = document.getElementById('wipe') as HTMLButtonElement, no = document.getElementById('no') as HTMLButtonElement, said = document.getElementById('said')!;
/** Older browsers cannot list them. */ const WORLDS = ['skyline-worlds', 'academy-model', 'pilot-model'];
const drop = (name: string) => new Promise<boolean>(res => { const r = indexedDB.deleteDatabase(name); r.onsuccess = () => res(true); r.onerror = r.onblocked = () => res(false); });

async function everything() {
  // first the flights on the public board: that needs the key we are about to delete
  const [{ takeBack }, { today }] = await Promise.all([import('./daily/board'), import('./daily/skills')]), asked = await takeBack(today()).catch(() => 0);
  const names = new Set([...WORLDS, ...(await indexedDB.databases?.().catch(() => []) ?? []).map(d => d.name ?? '')].filter(Boolean)), gone = await Promise.all([...names].map(drop));
  for (const r of await navigator.serviceWorker?.getRegistrations().catch(() => []) ?? []) await r.unregister();
  if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
  localStorage.clear(); sessionStorage.clear();
  return { asked, all: gone.every(Boolean) };
}
const calm = () => { wipe.classList.remove('sure'); wipe.textContent = 'Delete everything'; no.hidden = true; };
no.onclick = () => { calm(); said.textContent = 'Nothing was deleted.'; wipe.focus(); };
wipe.onclick = async () => {
  if (!wipe.classList.contains('sure')) { wipe.classList.add('sure'); wipe.textContent = 'Yes, delete it all'; no.hidden = false; said.textContent = ''; return; }
  wipe.disabled = true; no.hidden = true; said.textContent = 'Deleting';
  try {
    const { asked, all } = await everything();
    said.textContent = !all ? 'Almost. Upsyfly is still open in another tab: close it, then press the button again.' : `Done. This browser has forgotten everything.${asked === 0 ? ' The public servers did not answer, so your daily flights drop out by themselves within two weeks.' : ''}`;
  } catch { said.textContent = 'That did not work. You can also clear the data of this website in your browser settings.'; }
  wipe.disabled = false; calm();
};
