import type { Room, UserIdentity } from 'trystero';
import { relays as turn } from '../../race/turn';

// A class is a room that only the teacher announces. The students stay quiet, so each of them connects to the teacher and
// never to another student: a class of 30 is 30 connections, and nobody sees a classmate's results.
// Public meeting points are used to find each other; all they carry is encrypted with the class code.
// The code is made from the teacher's key, so a student who knows the code cannot pretend to be the teacher.

// Public ones allow only a few messages in a short time from one address, and a school is one address: with a whole class at
// once some students may have to wait, or paste their results. For real use, run a small nostr relay and put it here.
const OWN: string[] = [];
const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const cleanCode = (s: string) => { const c = s.toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 6 && [...c].every(x => ABC.includes(x)) ? c : ''; };
/** The class code that belongs to a teacher's key. */
export async function codeOf(userId: string) { const h = new Uint32Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`drone-class:${userId}`))); return [...h].slice(0, 6).map(n => ABC[n % ABC.length]).join(''); }
export async function open(code: string, teacher: UserIdentity | null): Promise<Room> {
  const { joinRoom } = await import('trystero'), turnConfig = turn(); let test = ''; try { test = localStorage.getItem('skyline.relays') ?? ''; } catch { /* storage blocked */ }
  const urls = test.split(',').filter(Boolean);      // (the automated checks bring their own meeting point)
  return joinRoom({ appId: 'drone-academy-class-1', password: code, passive: !teacher, ...(teacher ? { identity: teacher } : {}), ...(turnConfig.length ? { turnConfig } : {}), relayConfig: urls.length ? { urls } : OWN.length ? { urls: OWN } : { redundancy: 10 } }, `class-${code}`);
}
