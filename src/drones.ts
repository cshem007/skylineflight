// The Upsyfly fleet: our own drones. Each one is a real type of aircraft, with the weight, speed and flight time
// that type has; the force and rate numbers are tuned so that every airframe feels different.
// Race rooms send the place in this list: add new drones at the end, and raise the room version in race/party.ts.

export type ModeKind = 'assisted' | 'manual';

export interface FlightMode {
  id: string;          // letter shown on the HUD
  name: string;
  kind: ModeKind;
  vmax: number;        // horizontal speed cap, m/s
  vUp: number;         // climb speed, m/s
  vDown: number;       // descent speed, m/s
  yawRate: number;     // deg/s at full stick
  accel: number;       // max horizontal acceleration, m/s^2 (assisted)
  stabilisedCam: boolean; // horizon kept level (gimbal / electronic)
}

export interface Drone {
  id: string;
  name: string;
  cls: string;
  line?: string;         // one sentence for the hangar
  sight?: number;        // how far away you can still see it from the ground, m
  mass: number;          // kg
  radius: number;        // collision sphere, m
  flightTimeMin: number; // hover-ish endurance
  windResist: number;    // m/s
  vfov: number;          // camera vertical FOV, deg (rectilinear stand-in)
  camTilt: number;       // default camera uptilt in manual, deg
  twr: number;           // thrust-to-weight in manual
  maxRate: number;       // deg/s at full stick in manual
  avoidance: boolean;    // obstacle braking in C/N modes
  cells: number;         // LiPo / Li-ion cells in series (4S = 4)
  immersive: boolean;    // supports head-tracked 360 FPV (goggles drones)
  modes: FlightMode[];
}

const A = (id: string, name: string, vmax: number, vUp: number, vDown: number, yawRate: number, accel: number): FlightMode =>
  ({ id, name, kind: 'assisted', vmax, vUp, vDown, yawRate, accel, stabilisedCam: true });

const M = (vmax: number): FlightMode => ({ id: 'M', name: 'Manual', kind: 'manual', vmax, vUp: 0, vDown: 0, yawRate: 0, accel: 0, stabilisedCam: false });

export const DRONES: Drone[] = [
  {
    id: 'drift', name: 'Drift', cls: 'FPV · Cinewhoop', line: 'Ducted FPV. Built for gaps and dives.',
    mass: 0.377, radius: 0.13, sight: 300, flightTimeMin: 23, windResist: 10.7, vfov: 95, camTilt: 18, twr: 4.2, maxRate: 720, avoidance: false, cells: 4, immersive: true,
    modes: [A('N', 'Normal', 8, 6, 6, 120, 7), A('S', 'Sport', 16, 9, 9, 180, 12), M(27)]
  },
  {
    id: 'wren', name: 'Wren', cls: 'Camera · under 250 g', line: 'Light camera drone that brakes for walls.',
    mass: 0.249, radius: 0.16, sight: 220, flightTimeMin: 34, windResist: 10.7, vfov: 52, camTilt: 0, twr: 2.6, maxRate: 300, avoidance: true, cells: 2, immersive: false,
    modes: [A('C', 'Cine', 5, 3, 3, 40, 3), A('N', 'Normal', 10, 5, 5, 90, 6), A('S', 'Sport', 16, 5, 5, 150, 9)]
  },
  {
    id: 'magpie', name: 'Magpie Pro', cls: 'Camera · Pro', line: 'Heavy camera drone. Fast and steady.',
    mass: 0.958, radius: 0.22, sight: 400, flightTimeMin: 43, windResist: 12, vfov: 54, camTilt: 0, twr: 2.4, maxRate: 250, avoidance: true, cells: 4, immersive: false,
    modes: [A('C', 'Cine', 5, 3, 3, 40, 2.5), A('N', 'Normal', 15, 6, 6, 90, 5), A('S', 'Sport', 21, 8, 6, 150, 7.5)]
  },
  {
    id: 'pebble', name: 'Pebble', cls: 'Micro · Palm', line: 'Tiny and fully caged. Weak in wind.',
    mass: 0.135, radius: 0.1, sight: 140, flightTimeMin: 18, windResist: 8, vfov: 72, camTilt: 10, twr: 3.2, maxRate: 600, avoidance: false, cells: 2, immersive: true,
    modes: [A('N', 'Normal', 8, 2, 2, 90, 5), A('S', 'Sport', 12, 4, 4, 140, 8), M(16)]
  },
  {
    id: 'razor', name: 'Razor 5', cls: 'FPV · 5 inch freestyle', line: 'The classic for flips. Strong and direct.',
    mass: 0.68, radius: 0.15, sight: 260, flightTimeMin: 7, windResist: 14, vfov: 100, camTilt: 28, twr: 7.5, maxRate: 860, avoidance: false, cells: 6, immersive: true,
    modes: [A('N', 'Normal', 10, 7, 6, 140, 9), A('S', 'Sport', 20, 11, 10, 220, 15), M(42)]
  },
  {
    id: 'comet', name: 'Comet', cls: 'FPV · 5 inch racer', line: 'Pure racer. Light, sharp and nervous.',
    mass: 0.52, radius: 0.14, sight: 240, flightTimeMin: 4, windResist: 13, vfov: 98, camTilt: 35, twr: 9, maxRate: 980, avoidance: false, cells: 6, immersive: true,
    modes: [A('N', 'Normal', 11, 8, 7, 150, 10), A('S', 'Sport', 22, 13, 11, 240, 18), M(50)]
  },
  {
    id: 'gnat', name: 'Gnat', cls: 'FPV · 3 inch ultralight', line: 'Almost no weight. Turns on a coin.',
    mass: 0.142, radius: 0.09, sight: 150, flightTimeMin: 8, windResist: 9, vfov: 96, camTilt: 25, twr: 7, maxRate: 900, avoidance: false, cells: 4, immersive: true,
    modes: [A('N', 'Normal', 9, 6, 5, 150, 9), A('S', 'Sport', 17, 10, 9, 230, 16), M(33)]
  },
  {
    id: 'pip', name: 'Pip', cls: 'Indoor · 65 mm whoop', line: 'Fits in your palm. Slow, cute, hard to hit.',
    mass: 0.034, radius: 0.055, sight: 90, flightTimeMin: 5, windResist: 4, vfov: 100, camTilt: 15, twr: 3.6, maxRate: 640, avoidance: false, cells: 1, immersive: true,
    modes: [A('N', 'Normal', 5, 3, 3, 130, 6), A('S', 'Sport', 9, 4, 4, 190, 10), M(14)]
  },
  {
    id: 'goliath', name: 'Goliath X8', cls: 'FPV · Cinema lifter', line: 'Eight motors and a cinema camera. Do not get hit by it.',
    mass: 3.4, radius: 0.33, sight: 600, flightTimeMin: 9, windResist: 16, vfov: 80, camTilt: 15, twr: 4.5, maxRate: 420, avoidance: false, cells: 8, immersive: true,
    modes: [A('N', 'Normal', 9, 6, 4, 80, 5), A('S', 'Sport', 18, 9, 6, 120, 9), M(36)]
  },
  {
    id: 'beetle', name: 'Beetle 6', cls: 'Survey · Hexacopter', line: 'Six arms. Calm and hard to push around.',
    mass: 2.1, radius: 0.36, sight: 620, flightTimeMin: 38, windResist: 14, vfov: 50, camTilt: 0, twr: 2.2, maxRate: 180, avoidance: true, cells: 6, immersive: false,
    modes: [A('C', 'Cine', 4, 3, 2, 35, 2), A('N', 'Normal', 12, 5, 4, 70, 4), A('S', 'Sport', 17, 6, 5, 110, 6)]
  },
  {
    id: 'nomad', name: 'Nomad 7', cls: 'FPV · 7 inch long range', line: 'Long arms, big battery. Glides through wind.',
    mass: 1.05, radius: 0.2, sight: 380, flightTimeMin: 26, windResist: 17, vfov: 90, camTilt: 25, twr: 5.5, maxRate: 560, avoidance: false, cells: 6, immersive: true,
    modes: [A('N', 'Normal', 12, 7, 6, 100, 7), A('S', 'Sport', 22, 10, 8, 150, 11), M(40)]
  },
  {
    id: 'bolt', name: 'Bolt', cls: 'Speed record · Bullet', line: 'A bullet with four motors. Brakes like a train.',
    mass: 0.74, radius: 0.15, sight: 280, flightTimeMin: 3, windResist: 15, vfov: 88, camTilt: 45, twr: 10, maxRate: 520, avoidance: false, cells: 8, immersive: true,
    modes: [A('N', 'Normal', 14, 9, 6, 90, 6), A('S', 'Sport', 26, 14, 8, 130, 10), M(64)]
  }
];

/** Games with friends: exactly the same speed, push, turning, wind and battery for every drone, and no faster mode hidden behind a button. Only looks, sound, size and weight stay its own. */
export const even = (d: Drone, modes: FlightMode[]): Drone => ({ ...d, avoidance: false, twr: 6, maxRate: 650, windResist: 12, camTilt: Math.max(18, d.camTilt), modes });
const RACE: FlightMode = { id: 'S', name: 'Race', kind: 'assisted', vmax: 18, vUp: 10, vDown: 9, yawRate: 160, accel: 14, stabilisedCam: true };
export const raceDrone = (d: Drone) => even(d, [{ ...RACE }]);
/** The park with friends: every drone gets Manual, because only Manual can flip. */
export const parkDrone = (d: Drone) => even(d, [{ ...RACE, name: 'Park', vmax: 15 }, M(30)]);

/* Drones were renamed: carry saved best results over. */
const WAS: Record<string, string> = { avata2: 'drift', mini4pro: 'wren', mavic3pro: 'magpie', neo: 'pebble' };
try {
  for (const k of Object.keys(localStorage)) { const i = k.lastIndexOf('.'), to = WAS[k.slice(i + 1)]; if (k.startsWith('skyline.') && to) { const n = k.slice(0, i + 1) + to; if (localStorage.getItem(n) === null) localStorage.setItem(n, localStorage.getItem(k)!); localStorage.removeItem(k); } }
} catch { /* storage blocked */ }
