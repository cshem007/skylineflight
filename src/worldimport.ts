import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CustomWorld } from './world';

// Your own world: a .glb file kept in this browser (IndexedDB). Import it once on each device (laptop, Quest).
const DB = 'skyline-worlds', STORE = 'w', FLAG = 'skyline.world';

const open = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); return new Promise<T>((res, rej) => { const r = f(db.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };

export type WorldKind = 'original' | 'city' | 'custom';
/** Which world to load. Meridian (original, licence-clean) is the default. */
export const worldKind = (): WorldKind => { try { const v = localStorage.getItem(FLAG); return v === 'custom' || v === 'city' ? v : 'original'; } catch { return 'original'; } };
export const setKind = (k: WorldKind) => { try { localStorage.setItem(FLAG, k); } catch { /* ignore */ } };
export const customActive = () => { try { return localStorage.getItem(FLAG) === 'custom'; } catch { return false; } };
export async function loadCustomWorld(): Promise<CustomWorld | null> { try { return ((await tx('readonly', s => s.get('active'))) as CustomWorld | undefined) ?? null; } catch { return null; } }
export async function saveCustomWorld(w: CustomWorld) { await tx('readwrite', s => s.put(w, 'active')); try { localStorage.setItem(FLAG, 'custom'); } catch { /* ignore */ } }
export async function clearCustomWorld() { try { localStorage.removeItem(FLAG); await tx('readwrite', s => s.delete('active')); } catch { /* ignore */ } }
export const worldId = (w: CustomWorld | null) => w ? `${w.name}:${w.buffer.byteLength}:${w.scale}` : worldKind() === 'city' ? 'city' : 'meridian';

export interface GlbInfo { tris: number; meshes: number; w: number; d: number; h: number; }
/** Parse a file just to measure it (size in model units, triangle count). */
export async function inspectGlb(buffer: ArrayBuffer): Promise<GlbInfo> {
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); l.setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/'));
  const g = await l.parseAsync(buffer.slice(0), ''); g.scene.updateMatrixWorld(true);
  let tris = 0, meshes = 0; g.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { meshes++; const i = m.geometry.getIndex(); tris += (i ? i.count : m.geometry.getAttribute('position').count) / 3; } });
  const b = new THREE.Box3().setFromObject(g.scene), s = b.getSize(new THREE.Vector3());
  g.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); } });
  return { tris: Math.round(tris), meshes, w: s.x, d: s.z, h: s.y };
}

const CSS = `
#wi{margin-top:14px;font:500 14px "Space Grotesk",system-ui,sans-serif;color:#9fb2c2}
#wi button,#wi label.btn{padding:9px 14px;border-radius:10px;border:1px solid #1d3a4c;background:#0d1b26;color:#cfe3f1;font:600 14px "Space Grotesk",system-ui,sans-serif;cursor:pointer;display:inline-block;margin-right:8px}
#wi .wl{font:600 11px "JetBrains Mono",monospace;letter-spacing:2px;text-transform:uppercase;color:#8fa3b5;margin-bottom:8px}
#wi .wr{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
#wi .wr button,#wi .wr label.btn{margin:0;text-align:left;display:flex;flex-direction:column;gap:3px;background:rgba(12,24,33,.7)}
#wi .wr i{font:400 12px "Space Grotesk",sans-serif;color:#8fa3b5}
#wi .wr .on{border-color:#3fd0ff;box-shadow:0 0 0 1px #3fd0ff inset}
#wi .wr :focus-visible{outline:2px solid #ffb020;outline-offset:2px}
#wi .dlg{position:fixed;inset:0;z-index:40;background:rgba(2,6,10,.78);display:grid;place-items:center}
#wi .card{width:min(560px,92vw);background:#0a1219;border:1px solid #3fd0ff;border-radius:16px;padding:22px;color:#e8f0f6}
#wi .card h3{margin:0 0 10px;font:700 18px "JetBrains Mono",monospace;color:#3fd0ff}
#wi .card input{background:#0d1b26;border:1px solid #1d3a4c;color:#fff;border-radius:8px;padding:8px;font:inherit;width:110px}
#wi .card .go{background:#3fd0ff;color:#04131c;border-color:#3fd0ff}
#wi .card p{margin:8px 0;line-height:1.45}
#wi .warn{color:#ffb020}
`;

/** Adds "Your own world" to the start screen. Picking a file → measure it → choose the scale → save → reload into it. */
export function mountWorldImport(host: HTMLElement, current: CustomWorld | null) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'wi';
  const k = current ? 'custom' : worldKind();
  box.innerHTML = `<div class="wl">World</div><div class="wr"><button data-w="original" class="${k === 'original' ? 'on' : ''}"><b>Meridian</b><i>Downtown, park, stadium, building site</i></button><button data-w="city" class="${k === 'city' ? 'on' : ''}"><b>Classic city</b><i>The first city (test build only)</i></button><label class="btn ${k === 'custom' ? 'on' : ''}"><b>${current ? current.name : 'Your own world'}</b><i>${current ? `Scale ×${current.scale} · pick another .glb` : 'Import a .glb file'}</i><input type="file" accept=".glb,model/gltf-binary" hidden></label></div>`;
  host.appendChild(box);
  box.querySelectorAll<HTMLElement>('[data-w]').forEach(b => b.addEventListener('click', async () => { const w = b.dataset.w as WorldKind; if (w === k) return; if (current) await clearCustomWorld(); setKind(w); location.reload(); }));
  box.querySelector<HTMLInputElement>('input[type=file]')?.addEventListener('change', async e => {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; (e.target as HTMLInputElement).value = '';
    const dlg = document.createElement('div'); dlg.className = 'dlg'; dlg.innerHTML = `<div class="card"><h3>Reading ${f.name}…</h3></div>`; box.appendChild(dlg);
    let buffer: ArrayBuffer, info: GlbInfo;
    try { buffer = await f.arrayBuffer(); info = await inspectGlb(buffer); }
    catch (err) { dlg.innerHTML = `<div class="card"><h3>Could not read that file</h3><p class="warn">${(err as Error).message}</p><p>Use a binary .glb (glTF 2.0). Draco and meshopt compression are supported.</p><button class="go">OK</button></div>`; dlg.querySelector('button')!.addEventListener('click', () => dlg.remove()); return; }
    const big = Math.max(info.w, info.d), guess = big < 20 ? Math.round(300 / big) : 1;
    dlg.innerHTML = `<div class="card"><h3>${f.name}</h3>
<p>${(f.size / 1048576).toFixed(1)} MB · ${info.tris.toLocaleString()} triangles · ${info.meshes} meshes<br>Size in the file’s own units: <b>${info.w.toFixed(1)} × ${info.d.toFixed(1)}</b>, height <b>${info.h.toFixed(1)}</b></p>
<p>Scale to metres: <input id="sc" type="number" min="0.001" step="any" value="${guess}"> <span id="out"></span></p>
<p class="${info.tris > 1500000 ? 'warn' : ''}">${info.tris > 1500000 ? 'Heavy model: fine on a laptop, may stutter on Quest 3S.' : 'Size looks fine for Quest.'} Free flying and My route work everywhere; street missions need open flat ground.</p>
<p><button class="go">Use this world</button><button data-c>Cancel</button></p></div>`;
    const sc = dlg.querySelector<HTMLInputElement>('#sc')!, out = dlg.querySelector('#out')!;
    const upd = () => { const k = +sc.value || 1; out.textContent = `→ ${(info.w * k).toFixed(0)} × ${(info.d * k).toFixed(0)} m, ${(info.h * k).toFixed(0)} m tall`; }; sc.oninput = upd; upd();
    dlg.querySelector('[data-c]')!.addEventListener('click', () => dlg.remove());
    dlg.querySelector('.go')!.addEventListener('click', async () => { await saveCustomWorld({ name: f.name.replace(/\.glb$/i, ''), buffer, scale: +sc.value || 1 }); location.reload(); });
  });
}
