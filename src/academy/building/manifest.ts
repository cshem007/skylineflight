// building.json: everything the game needs to know about the building. Code only reads this file,
// so the placeholder building and the real model are swappable: point `model.url` at the real file
// and rewrite the rooms to match it.
import type { Outdoor } from './outdoor';

/** [x0, z0, x1, z1] in metres, x0 < x1, z0 < z1. North is -Z. */
export type Bounds = [number, number, number, number];
/** A spot on a floor. yaw: the way you face, radians, 0 = north (-Z), PI/2 = west (-X). */
export interface Spot { x: number; z: number; yaw?: number; }

export interface ModelRef {
  /** Path under public/, e.g. "academy/models/apex-g149.glb" (.glb or .gltf). */
  url: string;
  /** Metres per model unit (0.01 for a model in centimetres). */
  scale?: number;
  /** Move the model after scaling, metres. */
  position?: [number, number, number];
  /** Turn the model, radians. */
  rotationY?: number;
  /** Picture with the baked light, laid out by the model's second texture coordinates. */
  light?: string;
  /** The same picture at half the size, for headsets. */
  lightSmall?: string;
  /** What shiny surfaces mirror: a map of the lamps seen from above (see building/dark.ts). box = [x0, z0, x1, z1]. */
  shine?: { url: string; box: number[]; floors: number[]; ceiling: number };
}

export interface Floor { id: number; name: string; y: number; }
export interface Door { x: number; z: number; width?: number; height?: number; }
export interface Whiteboard extends Spot { y: number; width: number; }
export interface Ring { x: number; z: number; h: number; r?: number; }

export interface Space {
  id: string; name: string; kind: 'room' | 'hall'; floor: number; bounds: Bounds;
  door?: Door; spawn: Spot; pad?: Spot; whiteboard?: Whiteboard;
  /** The room's own whiteboard, where its mission is written: its middle (metres), the way it looks, its size. */
  board?: { x: number; y: number; z: number; yaw: number; w: number; h: number };
  mission?: string; rings?: Ring[]; freeFly?: boolean;
  /** Rooms with more than the ring course: gate middles for lasers and trivia, places where people sit for the rescue. */
  lasers?: Spot[]; trivia?: Ring[]; rescue?: Spot[];
  /** Balls to reach in the free part of the lesson; where the statue to film stands; ids of the rooms that get a parcel. */
  learn?: Ring[]; shot?: Spot[]; delivery?: string[];
  /** Three boxes, then the blocks to sort; the building site, then its five blocks. Blocks stand on the furniture under them. */
  sort?: Spot[]; build?: Spot[];
  /** Where programs start (yaw = forward), then a computer to write them at; the middle of the table with the drone parts (yaw = the way you face there). */
  code?: Spot[]; bench?: Spot[];
  /** Where the room's standing screen goes, when the game should not look for a place next to the door. yaw: the way the screen looks (0 = south). */
  screen?: Spot;
  /** True shape [x, z][] for the map, when the space is not a rectangle, and where its name goes. */
  outline?: [number, number][]; label?: [number, number];
}
export interface Stairs { id: string; name: string; from: number; to: number; bounds: Bounds; up: 'north' | 'south' | 'east' | 'west'; /** Where you walk, bottom to top: [x, y, z][]. */ path?: [number, number, number][]; }
/** A door leaf the game swings: node = its name in the model, drawn in the open pose. along = direction from the hinge when shut, open = turn from shut to open, radians. */
export interface DoorLeaf { room: string; node: string; hinge: [number, number]; y: number; along: [number, number]; open: number; w: number; h: number; }
/** A door that stays shut because nobody scanned the room behind it. yaw: the way its face looks. */
export interface ShutDoor { name: string; x: number; y: number; z: number; yaw: number; w: number; h: number; }
/** Standing place in front of an elevator door. yaw: away from the door. */
export interface Lift { floor: number; x: number; z: number; yaw: number; /** Its standing screen: what is on which floor. */ screen?: Spot; }
export interface Railing { floor: number; from: [number, number]; to: [number, number]; }
export interface Sign { text: string; x: number; y: number; z: number; yaw: number; }

export interface Manifest {
  version: number; name: string; note?: string;
  /** Text on the start screen (default: the placeholder building's). */
  intro?: string;
  /** "Current task" on the whiteboard, and the line under the mission list. */
  task?: string; missionNote?: string;
  model: ModelRef | null;
  floors: Floor[]; footprint: Bounds; roofY: number; home: string;
  spaces: Space[]; stairs: Stairs[]; railings: Railing[]; signs: Sign[];
  doors?: DoorLeaf[]; shut?: ShutDoor[]; lifts?: Lift[];
  /** An outdoor scan: terrain, trees, fence, sky, wind and outdoor flight rules (see outdoor.ts). */
  outdoor?: Outdoor;
}

export async function loadManifest(url: string): Promise<Manifest> {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`building.json: HTTP ${r.status}`);
  const m = await r.json() as Manifest;
  validate(m);
  return m;
}

/** Catch typos in building.json early, with a message that says where. */
export function validate(m: Manifest) {
  const err = (s: string) => { throw new Error(`building.json: ${s}`); };
  if (!Array.isArray(m.floors) || !m.floors.length) err('needs at least one floor');
  if (!Array.isArray(m.spaces) || !m.spaces.length) err('needs at least one space');
  const floors = new Set(m.floors.map(f => f.id)), ids = new Set<string>();
  for (const s of m.spaces) {
    if (ids.has(s.id)) err(`space id "${s.id}" is used twice`); ids.add(s.id);
    if (!floors.has(s.floor)) err(`space "${s.id}" is on floor ${s.floor}, which is not in "floors"`);
    const [x0, z0, x1, z1] = s.bounds ?? []; if (!(x0 < x1 && z0 < z1)) err(`space "${s.id}" bounds must be [x0, z0, x1, z1] with x0 < x1 and z0 < z1`);
    if (!s.spawn) err(`space "${s.id}" needs a spawn`);
    if (s.mission === 'rings' && !(s.rings?.length && s.pad)) err(`space "${s.id}" runs the rings mission, so it needs "rings" and a "pad"`);
  }
  if (!ids.has(m.home)) err(`home "${m.home}" is not a space id`);
  if (m.outdoor) { const [a, b, c, d] = m.outdoor.fence ?? []; if (!(a < c && b < d)) err('outdoor.fence must be [x0, z0, x1, z1] with x0 < x1 and z0 < z1'); }
  m.stairs ??= []; m.railings ??= []; m.signs ??= [];
}

export const floorY = (m: Manifest, id: number) => m.floors.find(f => f.id === id)?.y ?? 0;
export const space = (m: Manifest, id: string) => m.spaces.find(s => s.id === id);
export const inBounds = (b: Bounds, x: number, z: number, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && z >= b[1] - pad && z <= b[3] + pad;
/** Inside the space: its true shape when it has an outline (a building may stand askew), its bounds when not. */
export function inSpace(s: Space, x: number, z: number) {
  if (!inBounds(s.bounds, x, z)) return false;
  return !s.outline || inPolygon(s.outline, x, z);
}
export function inPolygon(o: [number, number][], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const [ax, az] = o[i], [bx, bz] = o[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside; }
  return inside;
}
/** The floor you are on: the highest floor at or below your feet (+ a little for stairs). */
export function floorAt(m: Manifest, y: number) {
  let best = m.floors[0];
  for (const f of m.floors) if (f.y <= y + 0.6 && f.y >= best.y) best = f;
  return best;
}
/** The space you are in. Rooms win over halls when they overlap. */
export function spaceAt(m: Manifest, x: number, y: number, z: number) {
  const f = floorAt(m, y), here = m.spaces.filter(s => s.floor === f.id && inSpace(s, x, z));
  return here.find(s => s.kind === 'room') ?? here[0] ?? null;
}
/** Just outside a room's door, facing the door: where the map teleports you. */
export function entrance(m: Manifest, s: Space): { x: number; y: number; z: number; yaw: number } {
  const y = floorY(m, s.floor);
  if (!s.door) return { x: s.spawn.x, y, z: s.spawn.z, yaw: s.spawn.yaw ?? 0 };
  if (s.outline) {                                         // straight out through the wall the door is in
    const o = s.outline, dd = s.door; let best = Infinity, nx = 0, nz = 1;
    for (let i = 0; i < o.length; i++) {
      const [ax, az] = o[i], [bx, bz] = o[(i + 1) % o.length], ux = bx - ax, uz = bz - az, l = Math.hypot(ux, uz), t = Math.min(1, Math.max(0, ((dd.x - ax) * ux + (dd.z - az) * uz) / (l * l))), far = Math.hypot(ax + ux * t - dd.x, az + uz * t - dd.z);
      if (far < best) { best = far; nx = uz / l; nz = -ux / l; }
    }
    if (inSpace(s, dd.x + nx * 0.6, dd.z + nz * 0.6)) { nx = -nx; nz = -nz; }
    return { x: dd.x + nx * 1.3, y, z: dd.z + nz * 1.3, yaw: Math.atan2(nx, nz) };
  }
  const [x0, z0, x1, z1] = s.bounds, d = s.door, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  // which wall is the door on? step 1.6 m out through it, then turn to face it
  const onZ = Math.abs(d.z - z0) < 0.3 || Math.abs(d.z - z1) < 0.3;
  if (onZ) { const out = Math.sign(d.z - cz); return { x: d.x, y, z: d.z + out * 1.6, yaw: out > 0 ? 0 : Math.PI }; }
  const out = Math.sign(d.x - cx); return { x: d.x + out * 1.6, y, z: d.z, yaw: out > 0 ? Math.PI / 2 : -Math.PI / 2 };
}
