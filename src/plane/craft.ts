import { FLAPS, LIMITS } from './physics';
import { JET_FLAPS, JET_REST, JV } from './jet';
import { RWY } from './field';

/** Which aircraft this visit flies. Changing it loads the page again, because the jet has a longer runway. */
export type CraftId = 'sky' | 'jet';
/** plane.html?fly=glide (from the stories page): start there, in the aircraft that has it. */
export const wanted = new URLSearchParams(location.search).get('fly');
if (wanted) { try { localStorage.setItem('skyline.craft', ['birds', 'glide', 'gear', 'belly', 'flaps', 'pressure', 'surprise'].includes(wanted) ? 'jet' : 'sky'); } catch { /* private window */ } const u = new URL(location.href); u.searchParams.delete('fly'); history.replaceState(null, '', u); }
export const craft: CraftId = (() => { try { return localStorage.getItem('skyline.craft') === 'jet' ? 'jet' : 'sky'; } catch { return 'sky'; } })();
export const setCraft = (c: CraftId) => { try { localStorage.setItem('skyline.craft', c); } catch { /* private window */ } location.reload(); };
export const JET = craft === 'jet'; if (JET) RWY.half = 1100;
export const REST = JET ? JET_REST : 1.163, FLAP = JET ? JET_FLAPS : FLAPS, vfe = (n: number) => JET ? JV.vfe[JET_FLAPS.indexOf(n)] : n > 10 ? LIMITS.vfe : LIMITS.vfe10;
