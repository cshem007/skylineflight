import * as THREE from 'three';
import { settings } from './settings';
import { FreeRide, type MissionEnv, type Objective } from './missions';

// Explore: real places to find while you fly around. No clock, no points. You get a stamp and one fact, and a group finds them together.
// Every place must look like itself from the air and lie inside the flying area; facts are checked and short enough to read while flying.
export interface Place { id: string; name: string; x: number; z: number; /** metres above the ground there */ y: number; /** how close counts */ r: number; fact: string }
export interface Card { title: string; text: string; foot: string }

const PLACES: Record<string, Place[]> = {
  paris: [
    { id: 'eiffel', name: 'Under the Eiffel Tower', x: -110, z: -140, y: 22, r: 30, fact: 'It was built to stand for 20 years. It stayed because the army wanted it as a radio mast.' },
    { id: 'floor2', name: 'Second floor of the Eiffel Tower', x: -74, z: -104, y: 112, r: 32, fact: 'The tower grows in summer. Iron swells in the heat, by about 15 cm.' },
    { id: 'iena', name: "Pont d'Iéna", x: -284, z: -312, y: 12, r: 32, fact: 'In 1815 the Prussian army wanted to blow this bridge up. It is named after a battle they lost.' },
    { id: 'fountain', name: 'Trocadéro fountains', x: -450, z: -465, y: 10, r: 32, fact: '20 water cannons, all pointed at the Eiffel Tower. They can shoot 50 metres.' },
    { id: 'chaillot', name: 'Palais de Chaillot', x: -556, z: -563, y: 14, r: 36, fact: 'In 1948 the Universal Declaration of Human Rights was adopted here.' },
    { id: 'debilly', name: 'Debilly footbridge', x: 68, z: -618, y: 12, r: 32, fact: 'Built for the world fair of 1900 and only meant to stay for a while. In 1906 they moved it along the river instead.' },
    { id: 'branly', name: 'Quai Branly museum', x: 118, z: -466, y: 14, r: 34, fact: 'The museum stands on stilts with a garden underneath. One of its walls is a garden too, with about 15,000 plants.' },
    { id: 'mars', name: 'Champ de Mars', x: 150, z: 118, y: 14, r: 40, fact: 'The first hydrogen balloon took off here in 1783. Where it landed, frightened villagers attacked it with pitchforks.' },
    { id: 'ecole', name: 'École Militaire', x: 520, z: 468, y: 24, r: 38, fact: 'Napoleon went to school here. He finished a two-year course in one year, at the age of 16.' },
    { id: 'birhakeim', name: 'Pont de Bir-Hakeim', x: -596, z: 180, y: 14, r: 38, fact: 'Cars below, metro above. You may know it from the film Inception.' }
  ]
};
export const EXPLORE_CITY = 'paris';
let here = '';
export const setExploreCity = (id: string) => { here = id; };
/** The places of the city you are in (none = no exploring here yet). */
export const places = (city = here) => PLACES[city] ?? [];

const KEY = 'skyline.places';
const read = (): Record<string, unknown> => { try { const o = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
let memory: Record<string, string[]> = {};      // private window: at least until the page closes
export const stamps = (city = here): string[] => { const l = read()[city], ids = [...(Array.isArray(l) ? l : []), ...(memory[city] ?? [])]; return places(city).map(p => p.id).filter(id => ids.includes(id)); };
/** Returns true if this one is new to you. */
export function stamp(id: string, city = here) {
  if (!places(city).some(p => p.id === id) || stamps(city).includes(id)) return false;
  memory[city] = [...(memory[city] ?? []), id]; try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [city]: stamps(city) })); } catch { /* kept in memory */ } return true;
}
export const progress = (city = here) => `${stamps(city).length} of ${places(city).length} found`;

export class Explore extends FreeRide {
  card: Card | null = null; private cardT = 0; private at: Place | null = null;
  private beam: THREE.Mesh | null = null; private said = new Set<string>(); private spot = new THREE.Vector3();
  /** You reached a place yourself: the group hears about it. */ onReach = (_id: string) => { };
  constructor(private city: string, friends: boolean) { super(true, friends); this.name = `Explore ${city}`; this.objectives = ['Fly to the amber light.', friends ? 'What one of you finds, all of you get.' : `${places().length} places to find. Take your time.`]; }
  setup(env: MissionEnv) {
    super.setup(env); const H = 90, g = new THREE.CylinderGeometry(1.6, 1.6, H, 20, 1, true).translate(0, H / 2, 0), p = g.getAttribute('position'), c = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) c.set([1, 0.62, 0.12, 0.5 * (1 - p.getY(i) / H)], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    this.beam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })); this.beam.visible = false; this.group.add(this.beam); this.aim(env);
  }
  private pos(p: Place, env: MissionEnv) { return new THREE.Vector3(p.x, (env.world.capital?.base(p.x, p.z) ?? 0) + p.y, p.z); }
  update(dt: number, env: MissionEnv) {
    super.update(dt, env); const pos = env.fm.pos;
    if (this.card && (this.cardT -= dt) <= 0) this.card = null;
    if (env.fm.armed && env.fm.phase !== 'crashed') for (const p of places()) if (!this.said.has(p.id) && this.pos(p, env).distanceTo(pos) < p.r) { this.reach(p.id); this.onReach(p.id); }
    this.aim(env);
  }
  private aim(env: MissionEnv) {
    const pos = env.fm.pos, mine = stamps();
    // the nearest one you miss; stick to it unless another is clearly nearer, so the arrow does not jump about
    const todo = places().filter(p => !mine.includes(p.id)), d = (p: Place) => this.pos(p, env).distanceTo(pos); if (this.at && !todo.includes(this.at)) this.at = null;
    for (const p of todo) if (!this.at || d(p) < d(this.at) * 0.6) this.at = p;
    if (this.beam) { this.beam.visible = !!this.at; if (this.at) { this.spot.copy(this.pos(this.at, env)); this.beam.position.set(this.at.x, this.spot.y - this.at.y, this.at.z); this.beam.scale.y = (this.at.y + 75) / 90; } }
  }
  /** Somebody (you, or `by`) got there. quiet = it happened before you came. */
  reach(id: string, by = '') {
    const p = places().find(q => q.id === id); if (!p || this.said.has(id)) return; this.said.add(id); const neu = stamp(id); if (by && !neu) return;
    const n = stamps().length, all = places().length; this.events.push('place'); this.cardT = 9;
    this.card = { title: by ? `${by} found: ${p.name}` : p.name, text: p.fact, foot: !neu ? 'You found this one before' : n === all ? `All ${all} places found. You know this part of ${this.city} now!` : n === 5 && settings.v.easy ? `${n} of ${all}. Want to fly like a real pilot? Try the First flight lesson` : `Stamp ${n} of ${all}` };
  }
  target() { return this.at && !this.card ? this.spot : null; }
  objective(_env: MissionEnv): Objective { const n = stamps().length; return this.at ? { title: 'EXPLORE', detail: `${this.at.name} · ${n} of ${places().length} found`, progress: n / places().length } : { title: 'EXPLORE', detail: `All ${places().length} places found`, progress: 1 }; }
}
