// Flight plans: a compact text code that goes into a link (#plan=…) or a small .skyplan file.
// Plan on the laptop, open the link (or import the file) on the Quest.

export interface PlanWp { x: number; z: number; alt: number; spd: number; act: number; }
export interface Plan { v: 1; world: string; drone?: number; mission?: number; wps: PlanWp[]; }

const b64u = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

/** wps as flat int rows: [x, z, alt, speed×10, action] */
export function encodePlan(p: Plan): string {
  const rows = p.wps.map(w => [Math.round(w.x), Math.round(w.z), Math.round(w.alt), Math.round(w.spd * 10), w.act | 0]);
  return b64u(JSON.stringify({ v: 1, w: p.world, d: p.drone, m: p.mission, r: rows }));
}
export function decodePlan(code: string): Plan | null {
  try {
    const o = JSON.parse(unb64u(code.trim()));
    if (!o || o.v !== 1 || !Array.isArray(o.r)) return null;
    const wps = (o.r as number[][]).filter(r => r.length >= 5 && r.every(Number.isFinite)).slice(0, 200).map(r => ({ x: r[0], z: r[1], alt: r[2], spd: r[3] / 10, act: r[4] }));
    return { v: 1, world: String(o.w ?? 'city'), drone: o.d, mission: o.m, wps };
  } catch { return null; }
}
export const planLink = (p: Plan) => `${location.origin}${location.pathname}#plan=${encodePlan(p)}`;
export function planFromHash(): Plan | null {
  const m = /[#&]plan=([^&]+)/.exec(location.hash); return m ? decodePlan(m[1]) : null;
}
export function planToFile(p: Plan) { return new Blob([JSON.stringify({ app: 'skyline-fpv', ...p }, null, 1)], { type: 'application/json' }); }
export function planFromText(t: string): Plan | null {
  try { const o = JSON.parse(t); if (o?.v === 1 && Array.isArray(o.wps)) return { v: 1, world: String(o.world ?? 'city'), drone: o.drone, mission: o.mission, wps: o.wps }; } catch { /* not json: maybe a bare code or link */ }
  const m = /plan=([A-Za-z0-9_-]+)/.exec(t); return decodePlan(m ? m[1] : t);
}
const KEY = 'skyline.plan';
export const savePlanLocal = (p: Plan) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };
export const loadPlanLocal = (): Plan | null => { try { const t = localStorage.getItem(KEY); return t ? planFromText(t) : null; } catch { return null; } };
