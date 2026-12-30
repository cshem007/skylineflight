import type { Kind } from '../missions/room';

// What the phone version has. Two thumbs fly a drone well, so everything that is only flying is here.
// The arm needs centimetres and a second picture, and the program and the workbench are screens full of small parts: those stay on a computer or a Quest.

/** In the order a beginner should take them. */
export const PHONE_KINDS: Kind[] = ['learn', 'rings', 'trivia', 'shot', 'delivery', 'rescue', 'lasers'];
export const FULL_ONLY: Kind[] = ['sort', 'build', 'code', 'bench'];
export const onPhone = (k: Kind) => PHONE_KINDS.includes(k);
