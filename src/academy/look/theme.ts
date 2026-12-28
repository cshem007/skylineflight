// The Academy's look in one place.
// The school is bright: white walls, blue chairs, teal window frames. So the screens are ink and paper,
// and one hot colour means "you": your avatar, your drone, your way, the thing you can do now.
export const T = {
  ink: '#14161b', ink2: '#23272f', paper: '#ffffff', wash: '#eceff3', line: '#cfd5dd', muted: '#5b6470', dim: '#aeb6c1',
  hot: '#ff4a1c', hotDeep: '#c92f08', school: '#1746c4', schoolWash: '#dbe4fb', ok: '#16794a', bad: '#c4162a'
};
export const HOT = 0xff4a1c, INK = 0x17191e;
export const UI = '"Rubik", "Space Grotesk", system-ui, sans-serif', OSD = '"JetBrains Mono", ui-monospace, monospace';

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Slow, fast, slow: how a body moves between two poses. */
export const smooth = (v: number) => { const t = clamp01(v); return t * t * t * (t * (t * 6 - 15) + 10); };
export const outExpo = (v: number) => { const t = clamp01(v); return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); };
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Small repeatable random numbers, so the facets are the same every time. */
export const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
