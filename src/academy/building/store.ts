// A building model dropped in from the browser (.glb), kept in this browser's IndexedDB so it
// survives a reload. Separate from the city sim's "your own world" store.
export interface DroppedModel { name: string; buffer: ArrayBuffer; scale: number; }

const DB = 'academy-model', STORE = 'm';
const open = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await open();
  return new Promise<T>((res, rej) => { const r = f(db.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
};
export async function loadDropped(): Promise<DroppedModel | null> { try { return ((await tx('readonly', s => s.get('active'))) as DroppedModel | undefined) ?? null; } catch { return null; } }
export async function saveDropped(m: DroppedModel) { await tx('readwrite', s => s.put(m, 'active')); }
export async function clearDropped() { try { await tx('readwrite', s => s.delete('active')); } catch { /* nothing stored */ } }
