import type { Kind } from './missions/room';

// The course: 12 lessons in an order that builds up, one to three stars for each, and a licence at the end.
// Nothing is locked: a teacher may want to start a class anywhere, and nobody should get stuck behind one hard lesson.

/** One finished run, as far as stars are concerned. */
export interface Run { /** What the mission counts: seconds, points, right answers, tries, programs. */ score: number; crashes?: number; /** Opening of the rings, cm. */ ring?: number }
export interface Lesson {
  n: number; kind: Kind; /** Where it is flown: a space in the building file. */ room: string; title: string;
  /** What you learn, for the student and for the teacher's list. */ skill: string;
  /** What two and three stars take. */ two: string; three: string;
  /** 0 = not passed yet. Only called for a run that counts. */ rate: (r: Run) => number;
}
/** Less is better: three stars up to a, two up to b. */
const under = (a: number, b: number) => (r: Run) => r.score <= a ? 3 : r.score <= b ? 2 : 1;
const s = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
/** Seconds. Rings wider than 60 cm give two stars at most, so that times in one class can be compared. */
const timed = (a: number, b: number, rings = false) => ({ two: `under ${s(b)}`, three: `under ${s(a)}${rings ? ' with rings of 60 cm or less' : ''}`, rate: (r: Run) => Math.min(rings && (r.ring ?? 50) > 60 ? 2 : 3, under(a, b)(r)) });

export const LESSONS: Lesson[] = ([
  { kind: 'learn', room: 'room1', title: 'First flight', skill: 'Take off, turn, move and land', two: 'two crashes or less', three: 'no crash', rate: r => (r.crashes ?? 9) === 0 ? 3 : (r.crashes ?? 9) <= 2 ? 2 : 1 },
  { kind: 'rings', room: 'room1', title: 'Rings', skill: 'Fly a line and look ahead', ...timed(35, 60, true) },
  { kind: 'trivia', room: 'room3', title: 'Drone trivia', skill: 'How a drone works, and the safety rules', two: '4 of 5 right', three: '5 of 5 right', rate: r => r.score >= 5 ? 3 : 2 },
  { kind: 'bench', room: 'room2', title: 'Build a drone', skill: 'The parts and what each one does', two: 'three test flights or less', three: 'it flies on the first try', rate: r => r.score <= 1 ? 3 : r.score <= 3 ? 2 : 1 },
  { kind: 'lasers', room: 'room2', title: 'Laser gates', skill: 'Timing, height and small corrections', ...timed(45, 80) },
  { kind: 'shot', room: 'art', title: 'The shot', skill: 'Two sticks together: a smooth circle', two: '72 points', three: '85 points', rate: r => r.score >= 85 ? 3 : r.score >= 72 ? 2 : 1 },
  { kind: 'rescue', room: 'room4', title: 'Search and rescue', skill: 'Search a dark room in order', ...timed(60, 110) },
  { kind: 'delivery', room: 'glass', title: 'Delivery', skill: 'Fly a route through doors and halls', ...timed(110, 180) },
  { kind: 'sort', room: 'room6', title: 'Pick and place', skill: 'Hover exactly over a point', ...timed(80, 150) },
  { kind: 'build', room: 'room4', title: 'Build a gate', skill: 'Place parts in a plan', ...timed(90, 160) },
  { kind: 'code', room: 'room6', title: 'Code a drone', skill: 'Commands, loops and a sensor', two: '3 of the 4 programs', three: 'all 4 programs', rate: r => Math.max(0, r.score - 1) },
  { kind: 'rings', room: 'rings', title: 'Licence flight', skill: 'Everything together, in the long hall', ...timed(50, 85, true) }
] as Omit<Lesson, 'n'>[]).map((l, i) => ({ ...l, n: i + 1 }));

export type Stars = number[];
export const TOTAL = LESSONS.length * 3;
export const lessonOf = (room: string, kind: Kind) => LESSONS.find(l => l.room === room && l.kind === kind) ?? null;
export const keyOf = (l: { room: string; kind: Kind }) => l.kind === 'rings' ? l.room : `${l.room}:${l.kind}`;
/** What comes after lesson n (0 = the start): the first one after it without a star, else the first one without, else null. */
export function nextLesson(stars: Stars, n = 0): Lesson | null { return LESSONS.find(l => l.n > n && !stars[l.n - 1]) ?? LESSONS.find(l => l.n !== n && !stars[l.n - 1]) ?? null; }
export const sum = (stars: Stars) => stars.reduce((a, b) => a + b, 0);
export const passed = (stars: Stars) => stars.filter(Boolean).length;
/** What more stars take, for the result screen. */
export const wanted = (l: Lesson, got: number) => got >= 3 ? null : got === 2 ? `3 stars: ${l.three}` : l.two === l.three || got === 1 ? `2 stars: ${l.two}  ·  3 stars: ${l.three}` : null;
