import * as THREE from 'three';
import type { Drone, FlightMode } from './drones';
import type { FlightModel } from './flight';
import type { InputSource, Sticks } from './input';
import type { Life } from './life';
import type { World } from './world';

// Easy: for people who want to see a city, not to learn a drone. One thumb flies (forward and turn), walls push you
// gently aside, nothing breaks, and it is slow between houses and quick above the roofs.
// It is not how a real remote works, so lessons, races and missions with a medal do not offer it.

export const EASY: FlightMode = { id: 'E', name: 'Easy', kind: 'assisted', vmax: 8, vUp: 6, vDown: 5, yawRate: 85, accel: 7, stabilisedCam: true };
/** Free ride, photo hunt and your own route. */
export const easyFor = (mission: number) => mission === 0 || mission === 2 || mission === 5;
/** The drone with Easy as its first mode. A copy: the speed in it changes while you fly. */
export const withEasy = (d: Drone): Drone => ({ ...d, modes: [{ ...EASY }, ...d.modes] });

/** Forward and turn on the same stick (or on W A S D), climb and sideways on the other. In stick mode 1 they already are. */
export function easySticks(s: Sticks, source: InputSource, stickMode: 1 | 2): Sticks {
  if (source === 'keyboard') return { ...s, pitch: s.throttle, throttle: s.pitch };
  return stickMode === 1 ? s : { ...s, yaw: s.roll, roll: s.yaw };
}
/** 8 m/s near the ground or a roof, 20 m/s from 40 m above it. */
export function easySpeed(m: FlightMode, agl: number, dt: number) { m.vmax += (8 + 12 * THREE.MathUtils.clamp((agl - 6) / 34, 0, 1) - m.vmax) * (1 - Math.exp(-dt * 1.5)); }

const KEEP = 0.8, d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Feel around in the direction of flight and take out only the part of the speed that goes into a wall, so you slide along it. */
export function keepOff(fm: FlightModel, world: World, life: Life | null) {
  const v = fm.vel, speed = v.length(); if (speed < 0.3 || fm.phase === 'takeoff') return;
  const a = fm.mode.accel, reach = speed * speed / (2 * a) + KEEP + 2;
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
    d.copy(fm.vel); const l = d.length(); if (l < 0.05) return; d.divideScalar(l).applyAxisAngle(UP, turn);
    const h = world.wall(fm.pos, d, reach); if (!h || h.n.y > 0.7) continue;      // the ground is for landing on
    const gap = h.d * Math.abs(d.dot(h.n)) - KEEP - fm.drone.radius, into = -v.dot(h.n), ok = Math.sqrt(2 * a * Math.max(0, gap)); if (into > ok) v.addScaledVector(h.n, into - ok);
  }
  const l = v.length(); if (!life || l < 0.3) return;
  const c = life.ahead(fm.pos, d.copy(v).divideScalar(l), Math.min(reach, 14)); if (c < reach) v.multiplyScalar(Math.min(1, Math.sqrt(2 * a * Math.max(0, c - KEEP)) / l));
}
