import type { Kind } from '../missions/room';

// A school day: missions as jobs that the coach gives you, one after the other. The coach says one or two lines for each job, no more.
// The coach is invented, like everybody in the school.

export const COACH_NAME = 'Coach Dash';
export interface Job {
  /** The space of building.json where it is flown, and which of its missions. */
  room: string; kind: Kind; title: string;
  /** The halls while you do it. */
  bell: 'lesson' | 'break';
  /** Said when the job comes up, while you are still somewhere else; then next to you, before you fly. */
  call: string; brief: string;
  /** Under your result, and what you are from then on. */
  did: string; rank: string;
}
export const JOBS: Job[] = [
  { room: 'room6', kind: 'learn', title: 'show the basics', bell: 'lesson', call: 'From the start, then. Meet me in room 6.', brief: 'Good morning, trainee. I am Coach Dash. Show me the basics first, one stick at a time.', did: 'Steady hands. You are ready.', rank: 'Junior pilot' },
  { room: 'rings', kind: 'rings', title: 'the full hall', bell: 'break', call: 'There is the bell. Come with me to the far end of the hall.', brief: 'Break time, so the hall is full. Fly the rings, and stay 1 metre away from people.', did: 'The whole hall looked up.', rank: 'Hall pilot' },
  { room: 'glass', kind: 'delivery', title: 'three parcels', bell: 'break', call: 'Next job: the glass room, floor 2. Three rooms wait for a parcel.', brief: 'The doors open for you. It is still break time, so slow down near people.', did: 'Every parcel is where it belongs.', rank: 'Delivery pilot' },
  { room: 'room4', kind: 'rescue', title: 'the power cut drill', bell: 'lesson', call: 'Last job today: a power cut drill. Room 4, floor 2.', brief: 'I switch the lights off and three people hide. Find them all, then come back to me.', did: 'Everybody is safe.', rank: 'School pilot' }
];
/** For somebody who has flown here before: no lesson. */
export const SKIP = 'Good morning, pilot. You can fly already, so no lesson today. Come with me to the long hall.';
export const NEAR_PEOPLE = 'You got there, but people were scared.', TOO_NEAR = 'Too close! Keep 1 metre away from people.';
export const END = 'That was a whole school day. You are our school pilot now!', AGAIN = 'Start the school day again';
export const TRAINEE = 'Trainee', rankOf = (day: number) => day ? JOBS[Math.min(day, JOBS.length) - 1].rank : TRAINEE;
/** Seconds a line stays: time to read it twice. */
export const readTime = (t: string) => 2.4 + t.length * 0.062;
