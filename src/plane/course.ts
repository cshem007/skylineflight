import * as THREE from 'three';
import { FIELD, RWY } from './field';
import type { Airplane } from './physics';

// What the lessons of the fighter and the helicopter have in common.
export type Key = (pc: string, vr: string) => string;
export interface Result { html: string; score: number; safe: boolean }
export interface Course {
  id: string; readonly emergency: boolean; alerts: string[]; alarm: 'fire' | 'warn' | null; target: { x: number; z: number; y?: number } | null; turn: number; advice: string; /** Set when the lesson is over while still flying. */ done: Result | null;
  begin(id: string, city: THREE.Vector3, hi: number): void; tick(dt: number, ground: number): void; coach(K: Key, easy: boolean, land: boolean, ready: boolean, touch: boolean): string; act(): string; result(easy: boolean): Result;
}
export const clamp = THREE.MathUtils.clamp, R2D = 57.29578, em = (s: string) => `<em>${s}</em> `, /** A step of a lesson, where em is an alarm. */ tag = (s: string) => `<em class="tag">${s}</em> `, wrapA = (x: number) => Math.atan2(Math.sin(x), Math.cos(x)), les = (s: string) => `<br><span class="les">${s}</span>`;
/** Heading to a place, in words. */
export function toward(a: Airplane, p: { x: number; z: number }) { const to = Math.atan2(p.x - a.pos.x, -(p.z - a.pos.z)), d = wrapA(to - a.euler.hdg) * R2D, hd = Math.round(((to * R2D + 360) % 360) / 10) * 10 || 360; return { d, dist: Math.hypot(p.x - a.pos.x, p.z - a.pos.z), text: Math.abs(d) < 9 ? '' : `Turn <b>${d > 0 ? 'right' : 'left'}</b> to heading ${String(hd).padStart(3, '0')}.` }; }
/** The way home: past the airfield on one side, turn, and back to runway 36 from the south. */
export class Home { private base = false; private way = 0; target = { x: 0, z: 0 }; reset() { this.base = false; this.way = 0; } go(a: Airplane, far = 11500, wide = 4300) { const { x, z } = a.pos, s = this.way ||= x > 300 ? 1 : -1; if (z > far * 0.78) this.base = true; if (this.base && z < far * 0.4) { this.base = false; this.way = x > 0 ? 1 : -1; } this.target = this.base ? { x: 0, z: Math.max(2500, z - Math.max(1200, Math.abs(x) * 1.1)) } : { x: s * wide, z: far }; const t = toward(a, this.target); return { d: t.d, text: t.text || `Good heading. ${this.base ? 'The runway is ahead.' : 'Fly past the airfield, then turn back to it.'}` }; } }
export const toRunway = (a: Airplane) => { const dir = a.pos.z > 0 ? 1 : -1, d = (a.pos.z - dir * (RWY.half - 300)) * dir; return { dir, d, x: a.pos.x * dir, h: a.pos.y - FIELD }; };
