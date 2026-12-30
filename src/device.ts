// What are you holding? A Quest, a phone or tablet, or a computer. Every page asks here, so they all agree.
export type Device = 'quest' | 'phone' | 'computer';
/** What the browser says about itself. */
export interface Clues { ua: string; platform: string; points: number; noHover: boolean; coarse: boolean; small: boolean; app: boolean }

export function guess(c: Clues): Device {
  if (/OculusBrowser|Quest/i.test(c.ua)) return 'quest';
  if (c.app) return 'phone';                                           // our Android app
  if (!c.points) return 'computer';                                    // no touch screen
  if (c.noHover && c.coarse) return 'phone';                           // a finger is the main pointer
  // Some phones (Samsung, with or without a pen) claim to have a mouse, and "desktop site" hides the name of the phone. So look for more signs.
  const mobile = /Android|iPhone|iPad|iPod/i.test(c.ua) || /Linux (arm|aarch)/i.test(c.platform) || /Mac/.test(c.platform) && c.points > 1;
  return mobile && (c.coarse || c.small) ? 'phone' : 'computer';       // a tablet with a mouse, or a phone on a big screen, is a computer
}

const quest = () => /OculusBrowser|Quest/i.test(navigator.userAgent), KEY = 'device';
/** Your own choice wins until you close the tab: ?device=phone, ?device=computer, ?device=auto. */
function chosen(): Device | null {
  let v = new URLSearchParams(location.search).get(KEY);
  try { if (v) sessionStorage.setItem(KEY, v); else v = sessionStorage.getItem(KEY); } catch { /* private window */ }
  return !quest() && (v === 'phone' || v === 'computer') ? v : null;
}
const is = (q: string) => matchMedia(q).matches;
const small = Math.min(screen.width, screen.height) < 600, mine = chosen();
/** You picked the version yourself. */
export const byHand = mine !== null;
export const device: Device = mine ?? guess({ ua: navigator.userAgent, platform: navigator.platform ?? '', points: navigator.maxTouchPoints, noHover: is('(hover: none)'), coarse: is('(pointer: coarse)'), small, app: !!(window as unknown as { SkylineApp?: unknown }).SkylineApp });
/** A laptop with a touch screen or a tablet: both versions can work there. On a small phone only the way back from a choice. */
export const canSwitch = device !== 'quest' && navigator.maxTouchPoints > 0 && (!small || byHand);
