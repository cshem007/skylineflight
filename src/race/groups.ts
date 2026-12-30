// Your groups: a name and the code that opens it, kept only on this device. There is no account and no list on a server:
// a group is online while somebody has it open.
export interface Group { code: string; name: string; who: string[]; at: number }
const KEY = 'skyline.groups', MAX = 8;
const ok = (g: unknown): g is Group => { const o = g as Group; return !!o && typeof o === 'object' && typeof o.code === 'string' && /^[A-Z0-9]{6}$/.test(o.code) && typeof o.name === 'string' && typeof o.at === 'number' && Array.isArray(o.who) && o.who.every(w => typeof w === 'string'); };
export function groups(): Group[] { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter(ok).sort((a, b) => b.at - a.at) : []; } catch { return []; } }
const write = (l: Group[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(0, MAX))); } catch { /* private window */ } };
export const groupOf = (code: string) => groups().find(g => g.code === code) ?? null;
/** Remember it, newest first. People you met there stay in the list. */
export function keepGroup(code: string, name: string, who: string[]) { const was = groupOf(code); write([{ code, name: name || was?.name || '', who: [...new Set([...who, ...(was?.who ?? [])])].slice(0, 7), at: Date.now() }, ...groups().filter(g => g.code !== code)]); }
export const forgetGroup = (code: string) => write(groups().filter(g => g.code !== code));
export function ago(at: number) { const d = Math.floor((Date.now() - at) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 60 ? `${d} days ago` : 'long ago'; }
