import type { Doing } from './person';

// Where the students of the scanned school are. x, z in metres on their floor; yaw 0 looks north (-Z).
// The spots keep clear of the ring course in the long hall (its middle line is at z = -2.06) and of the way the parcels go.
export interface Spot { x: number; z: number; yaw: number }
export interface Life {
  floor: number; spot: Spot; does: Doing;
  /** Walks from the spot to here and back, all day. */
  to?: Spot;
  /** Only out in the halls during a break. In class they are in this room, or somewhere down the stairs. */
  from?: { room: string } | 'stairs';
}
export const LIVES: Life[] = [
  { floor: 3, spot: { x: -4.75, z: -1.0, yaw: -1.6 }, does: 'talk', from: 'stairs' }, { floor: 3, spot: { x: -3.95, z: -1.05, yaw: 1.5 }, does: 'listen', from: 'stairs' },
  { floor: 3, spot: { x: -1.1, z: -3.05, yaw: 3.1 }, does: 'phone' }, { floor: 3, spot: { x: 4.6, z: -2.95, yaw: 0.2 }, does: 'stand', to: { x: -12.6, z: -2.75, yaw: 0.1 } },
  { floor: 2, spot: { x: 0.05, z: -7.85, yaw: -1.9 }, does: 'talk', from: { room: 'room3' } }, { floor: 2, spot: { x: 0.85, z: -8.25, yaw: 1.1 }, does: 'listen', from: { room: 'art' } },
  { floor: 2, spot: { x: -6.2, z: -2.0, yaw: -2.4 }, does: 'phone' }, { floor: 2, spot: { x: -10.4, z: 2.6, yaw: 0.6 }, does: 'stand', to: { x: 3.4, z: -10.2, yaw: 1.2 } }
];
/** What they say. Short, and not often. */
export const WORDS = { see: ['Wow, a drone!', 'Look, up there!', 'So small!', 'Is that yours?', 'Nice flying!'], scared: ['Hey! Too close!', 'Whoa!', 'Watch out!'], you: ['Hi!', 'Hello, pilot!', 'Can I try it too?'] };
