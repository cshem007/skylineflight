import * as THREE from 'three';
import { Mission } from '../../missions';
import type { FlightModel } from '../../flight';

/** Missions that start at a screen or a table instead of in the air. */
export const SEATED: Kind[] = ['code', 'bench'];
/** What a mission inside a room gets to see each frame. */
export type RoomEnv = { fm: FlightModel; /** The drone's camera. */ cam?: THREE.Camera; /** The "let go" button went down. */ drop?: boolean };
export type Kind = 'rings' | 'lasers' | 'trivia' | 'rescue' | 'learn' | 'shot' | 'delivery' | 'sort' | 'build' | 'code' | 'bench';
/** A room's own mission comes before the rings, which every room has. */
export const OWN_FIRST: Kind[] = ['learn', 'lasers', 'trivia', 'rescue', 'shot', 'delivery', 'sort', 'build', 'bench', 'code', 'rings'];
/** Words for the screens and menus. */
export const KINDS: Record<Kind, { name: string; goal: string }> = {
  rings: { name: 'Fly through rings', goal: 'Fly through the rings in order' },
  lasers: { name: 'Avoid the lasers', goal: 'Pass every laser gate. Three touches and the alarm goes off' },
  trivia: { name: 'Drone trivia', goal: 'Read the question, fly through the right answer' },
  rescue: { name: 'Search and rescue', goal: 'The lights are out. Find 3 people, then land where you started' },
  learn: { name: 'Learn to fly', goal: 'One stick at a time, from take-off to landing' },
  shot: { name: 'The impressive shot', goal: 'Film the golden drone in one smooth circle' },
  delivery: { name: 'Fast delivery', goal: 'Bring three parcels to other rooms, against the clock' },
  sort: { name: 'Pick and place', goal: 'Use the arm to bring each block to the box of its colour' },
  build: { name: 'Build with the drone', goal: 'Stack five blocks into a gate with the arm' },
  code: { name: 'Code a drone', goal: 'Write a program, and the drone flies it. Four programs, each a bit harder' },
  bench: { name: 'Build a drone', goal: 'Put a drone together from its parts, then see if it flies' }
};

/** good: true = better than before or very exact, false = behind, null = just so you know. */
export interface Pop { text: string; good: boolean | null }

export abstract class RoomMission extends Mission {
  abstract readonly kind: Kind;
  /** The room is dark; the drone has a lamp. */
  readonly dark: boolean = false;
  /** Show a second camera that looks straight down, and tilt the front camera (degrees). */
  readonly down: boolean = false; readonly tilt: number = 0;
  /** One line at the bottom of the picture: what to do now. */
  hint(_env: RoomEnv): string | null { return null; }
  /** A word for the middle of the picture, for a moment: "Perfect", "0.8 s ahead". The game takes it away once it is shown. */
  pop: Pop | null = null;
  /** Called when a run ends. best: how to write this result, lower: a smaller score is better. */
  onDone: ((success: boolean, score: number, text: string, lower: boolean) => void) | null = null;
}
export const glow = (c: number, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), toneMapped: false, transparent: o < 1, opacity: o, depthWrite: o >= 1, side: THREE.DoubleSide });
export const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
/** Ways through a row of gates: each looks along the course, from the one before to the one after. */
export function facing(at: THREE.Vector3[], start: THREE.Vector3) {
  return at.map((p, i) => { const a = i ? at[i - 1] : start, b = at[i + 1] ?? p.clone().add(p).sub(a); return b.clone().sub(a).setY(0).normalize(); });
}
