// Rooms you were in: the code and who was there, kept only on this device, so you can play with the same people again.
// There is no account and no list on a server: a room is online while somebody has it open.
export interface Recent { code: string; who: string[]; at: number }
const KEY = 'skyline.groups', MAX = 8;      // the old name of the key: lists people already have keep working
const ok = (g: unknown): g is Recent => { const o = g as Recent; return !!o && typeof o === 'object' && typeof o.code === 'string' && /^[A-Z0-9]{6}$/.test(o.code) && typeof o.at === 'number' && Array.isArray(o.who) && o.who.every(w => typeof w === 'string'); };
export function recent(): Recent[] { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter(ok).sort((a, b) => b.at - a.at) : []; } catch { return []; } }
const write = (l: Recent[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MAX))); } catch { /* private window */ } };
export const recentOf = (code: string) => recent().find(g => g.code === code) ?? null;
/** Remember it, newest first. People you met there stay in the list. */
export function keepRoom(code: string, who: string[]) { write([{ code, who: [...new Set([...who, ...(recentOf(code)?.who ?? [])])].slice(0, 7), at: Date.now() }, ...recent().filter(g => g.code !== code)]); }
export const forgetRoom = (code: string) => write(recent().filter(g => g.code !== code));
export function ago(at: number) { const d = Math.floor((Date.now() - at) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 60 ? `${d} days ago` : 'long ago'; }
