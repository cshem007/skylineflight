// Room codes and names, for every game that has rooms.
const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const newCode = () => [...crypto.getRandomValues(new Uint32Array(6))].map(n => ABC[n % ABC.length]).join('');
export const cleanCode = (s: string) => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 6 && [...c].every(x => ABC.includes(x)) ? c : ''; };
export const cleanName = (s: unknown, max = 14) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, max);
export const codeFromLink = () => { const m = /[#&]room=([A-Za-z0-9]+)/.exec(location.hash); return m ? cleanCode(m[1]) : ''; };
