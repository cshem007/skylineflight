import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FlightModel } from '../../flight';
import { Input, type Sticks } from '../../input';
import { MotorSound } from '../../audio';
import { buildDrone } from '../../fleet';
import { spinProps, type DroneModel } from '../../models';
import type { HudState, Menu } from '../../hud';
import type { Result } from '../../missions';
import { loadManifest, floorAt, spaceAt, entrance, floorY, space, type Manifest } from '../building/manifest';
import { loadBuilding } from '../building/loader';
import { Physics } from '../physics';
import { Walker } from '../walker';
import { BAG } from '../whoop';
import { Panel } from '../ui/panel';
import { Avatar, STAND, pose } from './avatar';
import { Takeoff } from './takeoff';
import { drawFlyHud, drawGoggles, flyMenuRects } from './flyHud';
import { drawWalk, type WalkView } from './walk';
import { drawLobby, LH, LW, MISSIONS, type LobbyModel } from './lobby';
import { Trail } from './trail';
import { GearSound } from './sound';
import { portrait } from './portrait';
import { HOT, clamp01, smooth } from './theme';

// The look demo (academy-look.html): the real school with the new look, playable, apart from the game itself (../main.ts).
// It is here to be looked at and approved. The game takes the modules next to this file, not this file.
type State = 'title' | 'walk' | 'lobby' | 'takeoff' | 'fly' | 'off';
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
// inside a sandboxed page the image-bitmap loader is refused, the plain image loader is not
(window as unknown as { createImageBitmap?: unknown }).createImageBitmap = undefined;

const canvas = $<HTMLCanvasElement>('gl'), hudEl = $<HTMLCanvasElement>('hud'), hud = hudEl.getContext('2d')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9cc8ea); scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x6b6257, 1.5)); const sun = new THREE.DirectionalLight(0xfff1dc, 1.3); sun.position.set(30, 60, 20); scene.add(sun);
const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.04, 600), dcam = new THREE.PerspectiveCamera(100, 16 / 9, 0.02, 600);
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const phys = new Physics(), walker = new Walker(phys), input = new Input(), motor = new MotorSound(), gear = new GearSound(), avatar = new Avatar({ env }), trail = new Trail(), board = new Panel(LW, LH), feed = new THREE.WebGLRenderTarget(960, 540, { samples: 2 });
const drone = buildDrone('pip') as DroneModel, WH = BAG[0], fm = new FlightModel(WH); drone.visible = false;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
let man: Manifest, wall: THREE.Mesh, state: State = 'title', age = 0, seen = false, take: Takeoff | null = null, floor = 3, sel = 8, bag = 0, link = 99, offT = 0, pics: { face: HTMLCanvasElement; drones: HTMLCanvasElement[] };
const stats = { flights: 0, crashes: 0, sec: 0, best: null as number | null }, idle: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };

/* ---------- the course: small rings, for a small drone ---------- */
interface Ring { p: THREE.Vector3; r: number; g: THREE.Group; m: THREE.MeshBasicMaterial; pop: number }
const rings: Ring[] = []; let next = 0, clock = 0, result: Result | null = null; const course = new THREE.Group();
function buildRings() {
  const s = space(man, 'rings')!, y = floorY(man, 3);
  for (const q of s.rings!) {
    const r = 0.3, g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), dark = new THREE.MeshBasicMaterial({ color: 0x17191e }); g.position.set(q.x, y + q.h, q.z); g.rotation.y = Math.PI / 2;
    g.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 10, 60), m), new THREE.Mesh(new THREE.TorusGeometry(r + 0.024, 0.01, 8, 60), dark)); const h = q.h - r - 0.03, pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, h), dark), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.015, 24), dark); pole.position.y = -r - 0.03 - h / 2; foot.position.y = -q.h + 0.008; g.add(pole, foot); course.add(g); rings.push({ p: g.position, r, g, m, pop: 0 });
  } scene.add(course); resetRings();
}
function resetRings() { next = 0; clock = 0; result = null; rings.forEach(r => { r.pop = 0; }); paint(); }
const paint = () => rings.forEach((r, i) => { r.m.color.set(i === next ? HOT : i < next ? 0x9aa3ad : 0xffffff); });

/* ---------- boot ---------- */
(async () => {
  const b = $<HTMLButtonElement>('start');
  try {
    man = await loadManifest('academy/building-school.json'); await phys.init();
    const bld = await loadBuilding(man, null, p => { b.textContent = `Loading the school, ${Math.round(p * 100)}%`; }); scene.add(bld.root); phys.setBuilding(bld.collision); phys.setDroneRadius(WH.radius);
    try { await Promise.all(['700 40px Rubik', '600 40px Rubik', '500 40px Rubik', '700 40px "JetBrains Mono"'].map(f => document.fonts.load(f))); } catch { /* the fallback fonts are fine */ }
    const h = space(man, man.home)!, wb = h.whiteboard!; wall = board.mesh(2.26); wall.position.set(-16.965, floorY(man, 3) + 1.58, 1.715); wall.rotation.y = wb.yaw! + Math.PI;      // exactly on the room's own projector screen
    scene.add(wall, trail.mesh, drone);
    buildRings(); makePictures(); walker.place(new THREE.Vector3(h.spawn.x, floorY(man, 3), h.spawn.z), h.spawn.yaw!); setTitle(); drawLobby(board, lobby());
    document.querySelectorAll<HTMLButtonElement>('#title button').forEach(q => { q.disabled = false; }); b.textContent = 'Start'; b.focus({ preventScroll: true }); resize(); renderer.setAnimationLoop(frame);
  } catch (e) { console.error(e); b.textContent = `Could not load: ${(e as Error).message}`; }
})();
function makePictures() {
  const a = new Avatar({ env }); a.apply(pose({ head: [0.04, -0.3, 0] })); a.root.traverse(o => { o.frustumCulled = false; });
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  pics = { face: portrait(renderer, a.root, 540, v(0.55, 1.62, -1.5), v(0, 1.53, 0), 24), drones: BAG.map(d => { const m = buildDrone(d.id === 'whoop' ? 'pip' : d.id), s = new THREE.Box3().setFromObject(m).getSize(v(0, 0, 0)).length(); return portrait(renderer, m, 340, v(0.75, 0.75, -1.1).multiplyScalar(s), v(0, 0, 0), 38); }) }; a.dispose();
}
const TITLE = { at: new THREE.Vector3(-15.05, 3.57, 0.85), yaw: -1.95, from: new THREE.Vector3(-13.15, 5.02, 1.75), to: new THREE.Vector3(-15.6, 4.72, 0.95) };
function setTitle() { scene.add(avatar.root); avatar.root.position.copy(TITLE.at); avatar.root.rotation.y = TITLE.yaw; avatar.body.visible = true; avatar.wear(1); avatar.setGoggles(0); avatar.radio.visible = false; drone.visible = true; }

/* ---------- where to go ---------- */
const START = () => { const s = space(man, 'rings')!.pad!; return new THREE.Vector3(s.x + 0.65, floorY(man, 3), s.z); };
let path: THREE.Vector3[] = [], pathAt = 0;
/** From you to the start of the course. The way out of room 6 is a fixed list here; in the game it comes from the build thread's route finder. */
function route() {
  const y = floorY(man, 3), V = (x: number, z: number) => new THREE.Vector3(x, y, z), p = walker.feet, goal = START(), d = space(man, 'room6')!.door!, pts: THREE.Vector3[] = [V(p.x, p.z)];
  if (floorAt(man, p.y).id !== 3) return [];
  if (spaceAt(man, p.x, p.y, p.z)?.id === 'room6') { pts.push(V(d.x, -0.1), V(d.x, -1.5)); } if (p.x < -14.5) pts.push(V(-14.6, -2.35)); pts.push(goal); return pts;
}
function goalInfo(): WalkView['goal'] {
  if (path.length < 2) return null; const n = path[1].distanceTo(path[0]) < 0.8 && path[2] ? path[2] : path[1], a = Math.atan2(-(n.x - walker.feet.x), -(n.z - walker.feet.z)); let l = 0; for (let i = 1; i < path.length; i++) l += path[i].distanceTo(path[i - 1]);
  return { text: 'Rings: go to the start', dist: l, turn: walker.yaw - a };
}

/* ---------- models for the screens ---------- */
const fmtT = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
function lobby(): LobbyModel {
  const d = BAG[bag], p = walker.feet;
  return { m: man, floor, you: { x: p.x, z: p.z, yaw: walker.yaw, floor: floorAt(man, p.y).id }, pilot: { name: 'Pilot', place: `${spaceAt(man, p.x, p.y, p.z)?.name.replace(/,.*| \(home\)/g, '') ?? 'School'}, floor ${floorAt(man, p.y).id}`, picture: pics.face, flights: stats.flights, minutes: Math.round(stats.sec / 60), crashes: stats.crashes },
    drone: { name: d.name, cls: d.cls, picture: pics.drones[bag], checks: [['Battery', true, '100%'], ['Props', true, '4 of 4'], ['Radio', true, 'linked'], ['Goggles', true, 'ready']] },
    missions: MISSIONS.map(c => c.n === 8 ? { ...c, space: 'rings', state: stats.best ? 'done' : 'ready', best: stats.best ? fmtT(stats.best) : null } : { ...c, space: null, state: 'soon' }), sel };
}
function walkView(): WalkView {
  const p = walker.feet, f = floorAt(man, p.y).id, sp = spaceAt(man, p.x, p.y, p.z), g = goalInfo();
  return { place: sp?.name.replace(', floor 3', '').replace(', floor 2', '').replace(' (home)', '') ?? 'School', floor: f, drone: { name: BAG[bag].name, battery: 1, ok: true, picture: pics.drones[bag] }, goal: g, prompt: touch ? null : nearBoard() ? 'E: Use the whiteboard' : inHall() ? 'F: Take the drone out' : null, toast: null,
    keys: touch ? [] : [['W A S D', 'walk'], ['Mouse', 'look'], ['Shift', 'run'], ['F', 'fly'], ['M', 'map']], map: { m: man, floor: f, x: p.x, z: p.z, yaw: walker.yaw, path: path.map(q => [q.x, q.z]) }, age, crosshair: true };
}
const nearBoard = () => walker.feet.distanceTo(new THREE.Vector3(wall.position.x, walker.feet.y, wall.position.z)) < 3 && Math.cos(walker.yaw - Math.PI / 2) > 0.3, inHall = () => /^(hall|rings)/.test(spaceAt(man, walker.feet.x, walker.feet.y, walker.feet.z)?.id ?? '');

/* ---------- state changes ---------- */
const go = (s: State) => { state = s; age = 0; $('pads').classList.toggle('on', touch && (s === 'walk')); };
async function fade(f: () => void) { const e = $('fade').style; e.opacity = '1'; await new Promise(r => setTimeout(r, 230)); f(); await new Promise(r => setTimeout(r, 40)); e.opacity = '0'; }
const lock = () => { if (!touch) try { void Promise.resolve(canvas.requestPointerLock?.() as unknown).catch(() => null); } catch { /* not allowed here: drag or use the arrow keys */ } };
function start(where: string) {
  gear.start(); motor.start(); $('title').classList.add('gone'); hide();
  const h = space(man, 'room6')!, s = START(); if (where === 'walk') { walker.place(new THREE.Vector3(h.spawn.x, floorY(man, 3), h.spawn.z), h.spawn.yaw!); go('walk'); lock(); }
  else if (where === 'lobby') { walker.place(new THREE.Vector3(h.spawn.x + 0.2, floorY(man, 3), h.spawn.z), Math.PI / 2); openLobby(); }
  else { walker.place(s, Math.PI / 2); walker.applyTo(cam); if (where === 'fly') { seen = true; begin(); take!.skip(); } else { seen = false; begin(); } }
}
const hide = () => { if (cam.view) { cam.clearViewOffset(); cam.view = null; cam.fov = 72; cam.updateProjectionMatrix(); } drone.scale.setScalar(1); avatar.root.removeFromParent(); drone.visible = false; };
function openLobby() { if (document.pointerLockElement) document.exitPointerLock(); floor = floorAt(man, walker.feet.y).id; walker.applyTo(cam); go('lobby'); }
function click(id: string | null) {
  if (!id) return; const [k, v] = id.split(':'); gear.play('tap');
  if (k === 'close') { go('walk'); lock(); } else if (k === 'floor') floor = +v; else if (k === 'mission') sel = +v; else if (k === 'drone') bag = (bag + +v + BAG.length) % BAG.length;
  else if (k === 'start' || v === 'rings') void fade(() => { walker.place(START(), Math.PI / 2); go('walk'); });
  else if (k === 'go') { const s = space(man, v)!, e = s.kind === 'hall' ? { x: s.spawn.x, y: floorY(man, s.floor), z: s.spawn.z, yaw: s.spawn.yaw ?? 0 } : entrance(man, s); void fade(() => { walker.place(new THREE.Vector3(e.x, e.y, e.z), e.yaw); go('walk'); }); }
}
function begin() {
  if (document.pointerLockElement) document.exitPointerLock(); walker.applyTo(cam); cam.updateMatrixWorld(true);
  take = new Takeoff(scene, avatar, { feet: walker.feet.clone(), yaw: walker.yaw, drone, eyes: cam, quick: seen, feed: feed.texture, cue: c => gear.play(c), clear: (a, d, m) => phys.ray(a, d, m), floorAt: (x, z) => { const y = phys.groundBelow(new THREE.Vector3(x, walker.feet.y + 0.5, z)); return Math.abs(y - walker.feet.y) < 0.4 ? y : walker.feet.y; } });
  course.visible = true; resetRings(); seen = true; go('takeoff'); placeDrone();
}
function placeDrone() { const p = take!.spot.clone(); p.y += WH.radius + 0.03; phys.placeDrone(p); fm.setDrone(WH); fm.reset(p, take!.yaw); fm.home.copy(p); fm.battery = 1; prev.copy(p); menuOpen = false; crashT = 0; }
function toFly() { link = 0; stats.flights++; drone.visible = false; go('fly'); }
function takeOff() { motor.update(0, false); gear.play('off'); offT = 0; hide(); go('off'); }

/* ---------- flying (the game's flight model and physics) ---------- */
let menuOpen = false, menuSel = 0, crashT = 0, acc = 0; const prev = new THREE.Vector3(), before = new THREE.Vector3(), after = new THREE.Vector3(), e1 = new THREE.Euler();
const items: [string, () => void][] = [['Keep flying', () => { menuOpen = false; }], ['Start again', () => { placeDrone(); resetRings(); }], ['Take the goggles off', () => { menuOpen = false; takeOff(); }]];
const list = () => fm.phase === 'crashed' ? items.slice(1) : items;
let pilot = touch;
/** Flies the course by itself (on a phone, or ?auto): good enough for assisted mode. */
function autopilot(): Sticks { const g = rings[next]; if (!g || !fm.armed) return idle; const d = g.p.clone().sub(fm.pos), flat = Math.hypot(d.x, d.z), a = Math.atan2(-d.x, -d.z), off = Math.atan2(Math.sin(a - fm.yaw), Math.cos(a - fm.yaw)), near = flat < 0.35; return { throttle: near ? 0 : THREE.MathUtils.clamp(d.y * 2.2, -1, 1), yaw: near ? 0 : THREE.MathUtils.clamp(-off * 2.2, -1, 1), pitch: Math.abs(off) > 0.5 ? 0.05 : near ? 0.5 : Math.abs(d.y) > 0.22 && flat < 1.1 ? 0.06 : 0.5, roll: 0 }; }
function fly(dt: number) {
  link += dt; const sticks = pilot ? autopilot() : input.sticks; input.manualMode = fm.manual;
  if (result) { if (input.justPressed('arm')) { placeDrone(); resetRings(); } else if (input.justPressed('menu')) { takeOff(); return; } }
  else if (menuOpen) { const l = list(); if (input.nav) menuSel = (menuSel + input.nav + l.length) % l.length; if (input.justPressed('arm')) { l[Math.min(menuSel, l.length - 1)][1](); return; } if (input.justPressed('menu') && fm.phase !== 'crashed') menuOpen = false; motor.update(0, false); return; }
  else if (input.justPressed('menu')) { menuOpen = true; menuSel = 0; return; }
  else if (link > 1.2 && (input.justPressed('arm') || (pilot && fm.phase === 'landed' && link > 3))) { if (fm.phase === 'landed') fm.arm(); else if (!fm.manual) fm.phase = fm.phase === 'landing' ? 'flying' : 'landing'; }
  if (input.justPressed('mode')) fm.cycleMode();
  const p0 = phys.drone.translation(); fm.pos.set(p0.x, p0.y, p0.z); const ground = phys.groundBelow(fm.pos, 0.05), on = fm.pos.y - ground < WH.radius + 0.06, was = fm.phase === 'crashed'; acc += dt; let n = 0;
  while (acc >= 1 / 120 && n++ < 10) { acc -= 1 / 120; const p = phys.drone.translation(); fm.pos.set(p.x, p.y, p.z); fm.step(1 / 120, sticks, ground, on); before.copy(fm.vel); phys.drone.setLinvel(fm.vel, true); phys.world.step(); const v = phys.drone.linvel(); after.set(v.x, v.y, v.z); if (fm.armed && fm.phase !== 'takeoff' && before.sub(after).length() > (fm.manual ? 6 : 4)) fm.crash(); fm.vel.copy(after); }
  const p1 = phys.drone.translation(); fm.pos.set(p1.x, p1.y, p1.z);
  if (fm.armed) { stats.sec += dt; if (!result) clock += dt; } if (!was && fm.phase === 'crashed') { stats.crashes++; motor.crash(); } if (fm.phase === 'crashed') { crashT += dt; if (crashT > 1.1) { menuOpen = true; menuSel = 0; } }
  const g = rings[next]; if (g && !result && (prev.x - g.p.x) * (fm.pos.x - g.p.x) < 0 && Math.hypot(fm.pos.y - g.p.y, fm.pos.z - g.p.z) < g.r) { g.pop = 1; next++; paint(); motor.chime(); if (next === rings.length) { stats.best = Math.min(stats.best ?? 1e9, clock); motor.success(); result = { title: 'All rings done', success: true, score: clock, rows: [['Time', fmtT(clock)], ['Your best', fmtT(stats.best)], ['Rings', `${next} of ${rings.length}`]], best: stats.best, newBest: true }; } } prev.copy(fm.pos);
  motor.update(fm.throttleOut, fm.armed, 'whoop', fm.vel.length(), fm.washing); take!.idle(dt, sticks);
}
function droneEyes() { dcam.position.copy(fm.pos); if (fm.manual) dcam.quaternion.copy(fm.quat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(fm.camTilt))); else dcam.quaternion.setFromEuler(e1.set(0, fm.yaw, 0, 'YXZ')); dcam.updateMatrixWorld(true); }
const seenAt = (p: THREE.Vector3) => { const v = p.clone().project(dcam), back = v.z > 1; return { x: (back ? -v.x : v.x) * 0.5 + 0.5, y: (back ? v.y : -v.y) * 0.5 + 0.5, on: !back && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.92, back }; };
function flyState(): [HudState, Parameters<typeof drawFlyHud>[4]] {
  const e = new THREE.Euler().setFromQuaternion(dcam.quaternion, 'YXZ'), g = rings[next], t = g && !result ? { ...seenAt(g.p), dist: g.p.distanceTo(fm.pos) } : null, top = avatar.eye(new THREE.Vector3()); top.y += 0.24; const y = seenAt(top), d = top.clone().sub(fm.pos), far = d.length(), free = far > 0.5 && phys.ray(fm.pos, d.normalize(), far) >= far;
  const menu: Menu | null = menuOpen && !result ? { title: fm.phase === 'crashed' ? 'CRASHED' : 'PAUSED', items: list().map(i => i[0]), sel: menuSel, hint: 'Arrow keys to choose, Enter to pick' } : null;
  return [{ hs: fm.speedH(), vs: fm.vel.y, alt: fm.pos.y - fm.home.y, agl: Math.max(0, fm.pos.y - phys.groundBelow(fm.pos, 0.05) - WH.radius), home: 0, heading: 0, battery: fm.battery, flightTime: fm.flightTime, mode: fm.mode.id, modeName: fm.mode.name, manual: fm.manual, phase: fm.phase, roll: fm.manual ? e.z : fm.tiltR, pitch: 0, drone: WH.name, input: '', warnings: [...(fm.battery < 0.2 ? ['LAND NOW: LOW BATTERY'] : []), ...(fm.phase === 'crashed' ? ['SIGNAL LOST'] : [])], banner: fm.phase === 'landed' && !menuOpen ? (pilot ? 'The autopilot takes off' : 'Enter: Take off') : null, wind: 0, signal: fm.phase === 'crashed' ? 0.12 : 1, camTilt: 0, extras: { objective: { title: `RING ${Math.min(next + 1, rings.length)} OF ${rings.length}`, detail: `${fmtT(clock)}` }, target: t, result, resultKey: touch ? 'Tap to take the goggles off' : 'Enter to fly again, Esc to take the goggles off' }, cellV: fm.cellV, voltage: fm.voltage, menu }, { boot: link, you: y.on && free ? y : null, steps: { done: next, total: rings.length } }];
}

/* ---------- frame ---------- */
const keys = new Set<string>(); let lx = 0, ly = 0, drag = false, last = performance.now(), slow = 0, sharp = Math.min(devicePixelRatio, 1.5), bt = 0, stepAt = 0, tw = false;
function frame() {
  const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; age += dt; input.update();
  slow = raw > 1 / 42 && raw < 0.5 ? slow + raw : Math.max(0, slow - raw * 2); if (slow > 2.5 && sharp > 0.65) { sharp = Math.max(0.65, sharp * 0.8); slow = -3; resize(); }      // a slow laptop gets a softer picture, not a slower one
  const aspect = innerWidth / innerHeight, W = hudEl.width, H = hudEl.height; let c = cam; rings.forEach(r => { r.pop = Math.max(0, r.pop - dt * 3); r.g.scale.setScalar(1 + Math.sin(r.pop * Math.PI) * 0.25); });
  if (state === 'title') { const s = Math.sin(now / 2600), y = Math.sin(now / 700) * 0.02; avatar.apply(pose({ head: [0.02, 0.18 + s * 0.12, 0], chest: [-0.02 + Math.sin(now / 900) * 0.008, 0, 0], handR: [0.36, 1.15, -0.33], elbowR: [1, -0.9, 0.5] }, STAND)); avatar.root.updateMatrixWorld(true); drone.position.copy(avatar.root.localToWorld(new THREE.Vector3(0.42, 1.36 + y, -0.44))); drone.rotation.set(s * 0.06, TITLE.yaw + 0.5, s * 0.08); drone.scale.setScalar(2.4); spinProps(drone, 0.5, true, dt); cam.position.copy(TITLE.from).add(new THREE.Vector3(s * 0.06, 0, s * 0.1)); cam.lookAt(TITLE.to); cam.fov = aspect < 1 ? 62 : 44; const pw = aspect < 1 ? 0 : Math.min(0.44, 640 / innerWidth); cam.setViewOffset(innerWidth, innerHeight, -innerWidth * pw / 2, aspect < 1 ? innerHeight * 0.2 : 0, innerWidth, innerHeight); hud.clearRect(0, 0, W, H); }
  if (state === 'walk') {
    const k = (a: string) => keys.has(a) ? 1 : 0, was = walker.feet.clone(); walker.update(dt, { x: k('KeyD') - k('KeyA'), z: Math.max(k('KeyW'), tw ? 1 : 0) - k('KeyS') }, !!k('ShiftLeft'), { yaw: -lx * 0.0022 + (k('ArrowLeft') - k('ArrowRight')) * 2.2 * dt, pitch: -ly * 0.0022 + (k('ArrowUp') - k('ArrowDown')) * 1.6 * dt }); lx = ly = 0; walker.applyTo(cam); stepAt += was.distanceTo(walker.feet); if (stepAt > 0.75) { stepAt = 0; gear.play('step'); }
    if ((pathAt -= dt) < 0) { pathAt = 0.3; path = route(); if (path.length > 1) trail.set(path); } trail.mesh.visible = path.length > 1; if (!calm) trail.update(dt); if (++bt % 60 === 0) drawLobby(board, lobby()); drawWalk(hud, W, H, walkView());
  } else if (state === 'lobby') {
    const w = 2.26, hh = w * LH / LW, tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dist = Math.max(hh / 2 / tan, w / 2 / (tan * aspect)) * 1.05, n = new THREE.Vector3(0, 0, 1).applyQuaternion(wall.quaternion), q = 1 - Math.exp(-dt * (calm ? 60 : 7)); cam.position.lerp(wall.position.clone().addScaledVector(n, dist), q); cam.quaternion.slerp(wall.quaternion, q); drawLobby(board, lobby()); hud.clearRect(0, 0, W, H);
  } else trail.mesh.visible = false;
  if (state === 'takeoff') {
    take!.update(dt); c = take!.camera; hud.clearRect(0, 0, W, H); if (take!.t > 5) { droneEyes(); dcam.aspect = 16 / 9; dcam.updateProjectionMatrix(); drone.visible = false; renderer.setRenderTarget(feed); renderer.render(scene, dcam); renderer.setRenderTarget(null); drone.visible = true; }
    if (age > 0.6 && !take!.done) { const u = H / 1080; hud.save(); hud.scale(u, u); hud.globalAlpha = clamp01((age - 0.6) * 3); hud.font = '500 26px Rubik'; hud.textAlign = 'right'; const x = W / u - 40, y = 1080 - 44, t = touch ? 'Tap to skip' : 'Any key to skip', wd = hud.measureText(t).width; hud.fillStyle = 'rgba(20,22,27,.9)'; hud.beginPath(); hud.roundRect(x - wd - 22, y - 34, wd + 44, 52, 10); hud.fill(); hud.fillStyle = '#fff'; hud.fillText(t, x, y); hud.restore(); }
    if (take!.done) toFly();
  }
  if (state === 'fly') fly(dt);
  if (state === 'fly') { droneEyes(); c = dcam; drawFlyHud(hud, W, H, ...flyState()); }
  if (state === 'off') { offT += dt / 0.75; walker.applyTo(cam); hud.clearRect(0, 0, W, H); drawGoggles(hud, W, H, 1 - smooth(offT)); if (offT >= 1) { go('walk'); lock(); } }
  if (c.aspect !== aspect) { c.aspect = aspect; c.updateProjectionMatrix(); } renderer.render(scene, c);
}
function resize() { renderer.setPixelRatio(sharp); renderer.setSize(innerWidth, innerHeight, false); const d = Math.min(devicePixelRatio, touch ? 2 : 1.5); hudEl.width = Math.round(innerWidth * d); hudEl.height = Math.round(innerHeight * d); }
addEventListener('resize', resize);

/* ---------- input ---------- */
if (touch) $('about').textContent = 'Turn your phone sideways. Here the autopilot flies; on a computer you fly.';
$('start').onclick = () => start('walk'); document.querySelectorAll<HTMLElement>('[data-go]').forEach(b => { b.onclick = () => start(b.dataset.go!); });
addEventListener('keydown', e => {
  if (state === 'title') return; if (['ArrowUp', 'ArrowDown', 'Space', 'Tab'].includes(e.code)) e.preventDefault(); keys.add(e.code); if (e.repeat) return;
  if (state === 'takeoff') { if (age > 0.3) take!.skip(); } else if (state === 'walk') { if (e.code === 'KeyE') { if (nearBoard()) openLobby(); } else if (e.code === 'KeyF') { if (inHall()) begin(); } else if (e.code === 'KeyM') openLobby(); } else if (state === 'lobby' && (e.code === 'Escape' || e.code === 'KeyM')) { go('walk'); lock(); }
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
const ray = new THREE.Raycaster(), pick = (e: PointerEvent) => { ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); const h = ray.intersectObject(wall, false)[0]; return h?.uv ? board.pick(h.uv) : null; };
const menuAt = (e: PointerEvent) => flyMenuRects.findIndex(m => { const x = e.clientX / innerWidth, y = e.clientY / innerHeight; return x > m.x && x < m.x + m.w && y > m.y && y < m.y + m.h; });
let px = 0, py = 0;
canvas.addEventListener('pointerdown', e => { drag = true; px = e.clientX; py = e.clientY; if (state === 'walk' && !document.pointerLockElement) lock(); else if (state === 'lobby') click(pick(e)); else if (state === 'takeoff') { if (age > 0.3) take!.skip(); } else if (state === 'fly') { if (result) takeOff(); else if (menuOpen) { const i = menuAt(e); if (i >= 0) list()[i]?.[1](); } else if (touch) { menuOpen = true; menuSel = 0; } } });
addEventListener('pointerup', () => { drag = false; tw = false; });
addEventListener('pointermove', e => { const locked = document.pointerLockElement === canvas; if (state === 'walk' && (locked || drag) && !tw) { lx += locked ? e.movementX : e.clientX - px; ly += locked ? e.movementY : e.clientY - py; } px = e.clientX; py = e.clientY; if (state === 'lobby') { board.hover = pick(e); canvas.style.cursor = board.hover ? 'pointer' : 'default'; } else canvas.style.cursor = 'default'; if (state === 'fly' && menuOpen) { const i = menuAt(e); if (i >= 0) menuSel = i; } });
$('tWalk').onpointerdown = () => { tw = true; }; $('tMap').onclick = openLobby; $('tUse').onclick = () => begin();
// for automated checks
(window as unknown as { __look: unknown }).__look = { start, click, walker, fm, rings, THREE, get state() { return state; }, get take() { return take; }, get next() { return next; }, get result() { return result; }, get menu() { return menuOpen; }, openLobby, begin, cam, avatar, set auto(v: boolean) { pilot = v; }, set link(v: number) { link = v; }, get board() { return board; }, step: () => frame() };
