import { DRONES, type Drone } from '../drones';

// A 65 mm "tiny whoop": the usual indoor trainer. Slow, light and forgiving, so it is the default
// inside the building. Kept here (not in drones.ts) so the city sim's drone list does not change.
export const WHOOP: Drone = {
  id: 'whoop', name: 'Academy Whoop', cls: 'Indoor · 65 mm whoop', mass: 0.032, radius: 0.055,
  flightTimeMin: 5, windResist: 3, vfov: 100, camTilt: 12, twr: 3.6, maxRate: 560, avoidance: false, cells: 1, immersive: true,
  modes: [
    { id: 'N', name: 'Normal', kind: 'assisted', vmax: 3, vUp: 1.6, vDown: 1.4, yawRate: 110, accel: 4, stabilisedCam: true },
    { id: 'S', name: 'Sport', kind: 'assisted', vmax: 6, vUp: 2.6, vDown: 2.2, yawRate: 180, accel: 8, stabilisedCam: true },
    { id: 'M', name: 'Manual', kind: 'manual', vmax: 9, vUp: 0, vDown: 0, yawRate: 0, accel: 0, stabilisedCam: false }
  ]
};
/** Drones you can carry in your bag inside the building: the whoop, plus the small FPV drones from the city sim. */
export const BAG: Drone[] = [WHOOP, ...DRONES.filter(d => d.id === 'pebble' || d.id === 'drift')];
