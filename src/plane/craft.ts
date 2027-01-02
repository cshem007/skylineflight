import { FLAPS, LIMITS } from './physics';
import { JET_FLAPS, JET_REST, JV } from './jet';
import { FIGHTER_REST } from './fighter';
import { HELI_REST } from './heli';

/** All four aircraft are built while the page loads; `become` only says which one you sit in now. */
export type CraftId = 'sky' | 'jet' | 'viper' | 'heli';
export const CRAFTS: [CraftId, string, string][] = [['sky', 'Skylark 180', 'Light aircraft. Up to 126 knots.'], ['heli', 'Skylift 5', 'Helicopter. Stands still in the air.'], ['viper', 'Skyblade 16', 'Fighter jet. Mach 1.2 and 9 g.'], ['jet', 'Skyliner 70', 'Passenger jet, 72 people. Up to 330 knots.']];
/** plane.html?fly=glide (from the stories page): start there, in the aircraft that has it. ?craft=heli picks only the aircraft. */
const q = new URLSearchParams(location.search), HOME: Record<CraftId, string[]> = { sky: ['cold', 'quit'], jet: ['birds', 'glide', 'gear', 'belly', 'flaps', 'pressure', 'surprise'], viper: ['show', 'rings', 'flameout', 'upset'], heli: ['hover', 'roof', 'rescue', 'auto', 'tail'] }, ask = q.get('craft');
export const wanted = q.get('fly');
if (wanted || ask) { const to = CRAFTS.find(c => c[0] === ask)?.[0] ?? (Object.keys(HOME) as CraftId[]).find(k => HOME[k].includes(wanted ?? '')) ?? 'sky'; try { localStorage.setItem('skyline.craft', to); } catch { /* private window */ } const u = new URL(location.href); u.searchParams.delete('fly'); u.searchParams.delete('craft'); history.replaceState(null, '', u); }
/** The one you sit in, and what depends on it. These change while the page runs (live bindings). */
export let craft: CraftId = 'sky', JET = false, FIGHTER = false, HELI = false, REST = 1.163, FLAP: readonly number[] = FLAPS;
export function become(c: CraftId, keep = true) { craft = c; JET = c === 'jet'; FIGHTER = c === 'viper'; HELI = c === 'heli'; REST = JET ? JET_REST : FIGHTER ? FIGHTER_REST : HELI ? HELI_REST : 1.163; FLAP = JET ? JET_FLAPS : FLAPS; if (keep) try { localStorage.setItem('skyline.craft', c); } catch { /* private window */ } }
become((() => { try { const c = localStorage.getItem('skyline.craft'); return CRAFTS.find(k => k[0] === c)?.[0] ?? 'sky'; } catch { return 'sky'; } })(), false);
/** The next or the previous one in the row. */
export const beside = (d: number): CraftId => CRAFTS[(CRAFTS.findIndex(c => c[0] === craft) + d + CRAFTS.length) % CRAFTS.length][0];
/** Top speed with this much flap. */
export const vfe = (n: number) => JET ? JV.vfe[JET_FLAPS.indexOf(n)] : n > 10 ? LIMITS.vfe : LIMITS.vfe10;
