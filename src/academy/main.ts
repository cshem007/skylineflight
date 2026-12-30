import * as THREE from 'three';
import { FlightModel } from '../flight';
import { Input } from '../input';
import { MotorSound } from '../audio';
import { Goggles } from '../goggles';
import { buildDrone } from '../fleet';
import { spinProps, type DroneModel } from '../models';
import { type HudState, type Menu } from '../hud';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Avatar, pose } from './look/avatar';
import { Takeoff } from './look/takeoff';
import { drawFlyHud, drawGoggles, flyMenuRects, type FlyExtras } from './look/flyHud';
import { GearSound } from './look/sound';
import { smooth } from './look/theme';
import { portrait } from './look/portrait';
import { settings, guard, qualityPreset } from '../settings';
import { inspectGlb } from '../worldimport';
import { loadManifest, floorAt, spaceAt, entrance, floorY, space as spaceById, type Manifest, type Space } from './building/manifest';
import { loadBuilding, type Building } from './building/loader';
import { Doors } from './building/doors';
import { Guide } from './building/guide';
import { Kiosk } from './ui/kiosk';
import { RoomBoard } from './ui/roomBoard';
import { picture, pictures as photos } from './look/pictures';
import { RoomSound } from './look/roomSound';
import { loadDropped, saveDropped, clearDropped } from './building/store';
import { Physics } from './physics';
import { Walker } from './walker';
import { BAG, WHOOP } from './whoop';
import { loadProfile, saveProfile, RING_SIZES } from './profile';
import { controlsOverride, firstPad, profileFor, store as ctlStore, Wizard, useStandard, forgetPad, resetKeys, standardProfile, padSticks, keyName, padName, DEFAULT_KEYS } from './controls';
import { Panel, PAPER } from './ui/panel';
import { MISSIONS, type LobbyModel } from './look/lobby';
import { drawBoard, W as BW, H as BH, type Page, type BoardModel } from './ui/whiteboard';
import { drawWalkHud, drawWrist, type WalkInfo } from './ui/walkHud';
import { RingsMission } from './missions/rings';
import { LasersMission } from './missions/lasers';
import { TriviaMission } from './missions/trivia';
import { RescueMission } from './missions/rescue';
import { LearnMission } from './missions/learn';
import { ShotMission } from './missions/shot';
import { DeliveryMission } from './missions/delivery';
import { SortMission, BuildMission } from './missions/arm';
import { CodeMission, LEVELS } from './missions/code';
import { CodeScreen } from './code/screen';
import type { Stmt } from './code/script';
import { Bench } from './bench/bench';
import { KINDS, OWN_FIRST, SEATED, type How, type Kind, type RoomEnv, type RoomMission } from './missions/room';
import { nextStar, starsFor, starText } from './missions/stars';
import { Coach } from './coach';
import { dark } from './building/dark';
import { buildOutdoor, shadeScan, outdoorSky, padMarker, type Outdoor, type OutdoorWorld } from './building/outdoor';
import { byHand, canSwitch, device } from '../device';
import { headset, lite, phone as onPhoneScreen, present, trace, warm } from './headset';
import { Phone, type PhoneAct, type PhoneCard } from './phone/phone';
import { onPhone, PHONE_KINDS } from './phone/missions';
import { drawPhoneFly, drawPhoneSkip, drawPhoneWalk } from './phone/hud';
import { Crowd } from './people/crowd';
import { AGAIN, COACH_NAME, END, JOBS, NEAR_PEOPLE, SKIP, TOO_NEAR, rankOf, readTime, type Job } from './story/day';
import { drawCaption, type Caption } from './ui/caption';
import '../style.css';

// Drone Academy: one state machine. Each state owns its camera and input.
//   walk  first person on foot (PC: WASD + mouse; VR: teleport)
//   ui    the whiteboard or the tablet is in front of you; mouse / controller ray clicks it
//   takeoff  your avatar takes the drone out of the bag and puts the goggles on (any key skips it)
//   fly   the drone, FPV (PC: full screen; VR: the goggles screen from Upsyfly)
type State = 'boot' | 'walk' | 'ui' | 'takeoff' | 'fly';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const isQuest = headset, isQuest3S = /Quest 3S/i.test(navigator.userAgent);

/* ---------- renderer, scene, cameras ---------- */
const canvas = $<HTMLCanvasElement>('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc8ea) as THREE.Scene['background'];
const hemi = new THREE.HemisphereLight(0xf4f7ff, 0x6b6257, 1.5); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 1.3); sun.position.set(30, 60, 20); scene.add(sun);
const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 600);         // PC eyes
const droneCam = new THREE.PerspectiveCamera(90, 16 / 9, 0.02, 600);
const rig = new THREE.Group(); scene.add(rig);                            // VR: your body; local-floor space sits on it
const xrCam = new THREE.PerspectiveCamera(70, 1, 0.05, 600); rig.add(xrCam);
/** Your head in the headset. three's own XR camera holds room coordinates at the start of a frame and world coordinates after it was drawn, so it must not be asked where you are. */
const xrHead = new THREE.Camera(); rig.add(xrHead); let headNew = false;
function readHead() {
  const ref = renderer.xr.getReferenceSpace(), t = ref && renderer.xr.getFrame()?.getViewerPose(ref)?.transform; if (!t) return;
  xrHead.position.set(t.position.x, t.position.y, t.position.z); xrHead.quaternion.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w); xrHead.updateMatrixWorld(true);
  if (headNew) { headNew = false; vrSyncRig(true); }      // the first real head position: stand where the walker stands
}
const hudEl = $<HTMLCanvasElement>('hud'), hud = hudEl.getContext('2d')!;
const goggles = new Goggles(), hudW = headset ? 1440 : 1920, hudH = hudW * 9 / 16; goggles.hudCanvas.width = hudW; goggles.hudCanvas.height = hudH; const gogglesCtx = goggles.hudCanvas.getContext('2d')!;
if (headset) { goggles.hudTex.generateMipmaps = false; goggles.hudTex.minFilter = THREE.LinearFilter; }
if (lite) dark.plain = true;
if (trace.crashed) guard.drop = 1;          // the last visit on this headset stopped by itself: start one step lighter

const phys = new Physics();
const walker = new Walker(phys);
const input = new Input(); input.override = controlsOverride;
/** Thumb sticks, buttons and lists on a phone or a tablet; null everywhere else. */
const phone = onPhoneScreen ? new Phone(canvas) : null; if (phone) input.touch = phone.touch;
const sound = new MotorSound();
let man!: Manifest, bld!: Building, doors!: Doors, guide!: Guide;
const kiosks: { k: Kiosk; space: Space | null }[] = [], roomBoards: { b: RoomBoard; space: Space }[] = [];
let profile = loadProfile();
let state: State = 'boot';
const hasXR = () => renderer.xr.isPresenting;
/** Mouse look. The browser may refuse (no click yet, or you just pressed Esc): then a click on the picture turns it on. */
/** The start page says which version you got. Where both could work, one tap changes it. */
function deviceLine() {
  const to = device === 'phone' ? 'computer' : 'phone', q = new URL(location.href); q.searchParams.set('device', to); const p = document.createElement('p'); p.className = 'note'; p.id = 'device'; p.dataset.device = device;
  p.textContent = `${{ quest: 'Quest', phone: 'Phone', computer: 'Computer' }[device]} version, ${byHand ? 'your choice' : 'picked for this device'}.`; if (canSwitch) { const a = document.createElement('a'); a.href = q.href; a.textContent = `Use the ${to} version`; p.append(' ', a); } $('about').closest('p')!.before(p);
}
const lockMouse = () => { if (phone) return; try { (canvas.requestPointerLock?.() as unknown as Promise<void> | undefined)?.catch?.(() => { /* a click starts it */ }); } catch { /* same */ } };

/* ---------- screens: whiteboard (home room) + tablet (anywhere) share one canvas ---------- */
const board = new Panel(BW, BH, PAPER);
let boardWall: THREE.Mesh | null = null;
const tablet = board.mesh(1.2), screenTablet = tablet; tablet.visible = false; scene.add(tablet);
// held close to your face: always draw it on top, or in a narrow hall it disappears into the wall
{ const m = tablet.material as THREE.Material; m.depthTest = false; m.depthWrite = false; m.transparent = true; tablet.renderOrder = 15; }
let page: Page = 'home', floorTab = 0, cardSel = 0, cardRoom: string | null = null, uiOn: 'wall' | 'tablet' | 'code' | 'bench' | null = null;
const onTop = (m: THREE.Mesh) => { const t = m.material as THREE.Material; t.depthTest = false; t.depthWrite = false; t.transparent = true; m.renderOrder = 15; m.visible = false; scene.add(m); return m; };
/** The code screen floats in front of you like the tablet; the bench is a real table with a screen behind it. */
const code = new CodeScreen(), codeMesh = onTop(code.panel.mesh(1.2)); codeMesh.userData.big = true; let bench: Bench | null = null, program: { level: number; stmts: Stmt[]; text: string; from: number } | null = null;
const wizard = new Wizard();
const wrist = new Panel(1024, 512); const wristMesh = wrist.mesh(0.16); wristMesh.visible = false;
const promptSprite = (() => { const p = new Panel(1024, 160); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: p.tex, toneMapped: false, depthTest: false, transparent: true })); m.scale.set(0.9, 0.14, 1); m.renderOrder = 20; m.visible = false; m.userData.p = p; scene.add(m); return m; })();
let toast: { text: string; until: number } | null = null;
const say = (text: string, s = 3) => { toast = { text, until: performance.now() + s * 1000 }; };

/* ---------- fade (PC: a div; VR: a black sphere around your head) ---------- */
const fadeEl = $('fade');
fadeEl.style.cssText = 'display:grid;place-items:center;color:#e8f0f6;font:700 64px "JetBrains Mono",monospace;position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .25s;z-index:5';
const fadeSphere = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), new THREE.MeshBasicMaterial({ color: 0, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false }));
fadeSphere.renderOrder = 999; xrCam.add(fadeSphere);
let fadeT = 0;
async function fade(work: () => void | Promise<void>) {
  fadeEl.style.opacity = '1'; fadeT = 1; await new Promise(r => setTimeout(r, 260));
  await work();
  await new Promise(r => setTimeout(r, 60)); fadeEl.style.opacity = '0'; fadeT = 0;
}

/** Laid out only for missions that end where they started. */
const landMat = padMarker(0, 0, 0); landMat.scale.setScalar(0.6); landMat.visible = false;
let outdoor: OutdoorWorld | null = null;

/* ---------- the school day: the coach gives the missions as jobs, the students fill the halls ---------- */
let crowd: Crowd | null = null, line: { text: string; from: number; until: number } | null = null, briefed = -1, jobWon = false, called = -1, restarted = false, bellT = 0;
/** ?day=off is the school without people and without the story, to compare. */
const dayOn = new URLSearchParams(location.search).get('day') !== 'off', alive = () => dayOn && bld.mapped && man.home === 'room6' && !!man.doors;
/** The job the coach has for you now. */
const job = (): Job | null => alive() ? JOBS[profile.day] ?? null : null, jobAt = (s: Space | null) => { const j = job(); return j && s?.id === j.room ? j : null; };

/* ---------- boot ---------- */
const bar = (p: number, m: string) => { trace.step(`loading: ${m.replace(/ · .*/, '')}`); $<HTMLElement>('bar').style.width = `${Math.round(p * 100)}%`; $('loadmsg').textContent = m; };
function tickClock() {
  const n = new Date();
  $('clock').textContent = n.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  $('date').textContent = n.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
}
setInterval(tickClock, 1000); tickClock();
let vrSupported = false;

(async () => {
  try { vrSupported = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { vrSupported = false; }
  try {
    // ?building=<name> loads academy/building-<name>.json (another model to try); the default is the scanned school, ?building=placeholder is building.json
    const pick = (new URLSearchParams(location.search).get('building') ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const file = pick === 'placeholder' ? 'building.json' : `building-${pick || 'school'}.json`;
    bar(0.05, `Reading ${file}`);
    man = await loadManifest(`${import.meta.env.BASE_URL}academy/${file}`);
    floorTab = spaceById(man, man.home)?.floor ?? 0;
    if (man.intro) { $('about').textContent = man.intro; }
    bar(0.1, 'Starting physics'); await phys.init();
    const dropped = await loadDropped();
    try { bld = await loadBuilding(man, dropped, bar); }
    catch (e) {
      console.error(e); warn(`Could not load the building model (${(e as Error).message}). Using the placeholder instead.`);
      bld = await loadBuilding({ ...man, model: null }, null, bar);
    }
    scene.add(bld.root);
    bar(0.85, 'Collision'); phys.setBuilding(bld.collision);
    doors = new Doors(bld.mapped ? man : { ...man, doors: [], shut: [] }, bld.root, phys); scene.add(doors.signs); guide = new Guide(man, phys); scene.add(guide.group);
    if (man.outdoor && bld.source === 'config') { bar(0.9, 'Terrain, trees and sky'); setupOutdoor(man.outdoor); }
    // indoors the pilot puts the drone on the floor; a landing mat is only laid out for missions that end on it
    if (outdoor) { for (const s of man.spaces) if (s.pad) scene.add(padMarker(s.pad.x, groundAt(s.pad.x, s.pad.z, floorY(man, s.floor)), s.pad.z)); }
    else { landMat.traverse(o => { const m = (o as THREE.Mesh).material; if (m) [m].flat().forEach(q => dark.patch(q)); }); scene.add(landMat); }
    if (bld.mapped && man.doors) { phys.world.step(); placeKiosks(); }
    if (alive()) { bar(0.93, 'Calling the students'); crowd = new Crowd(man, phys, guide, doors); crowd.phase = job()?.bell ?? 'lesson'; crowd.settle(null); scene.add(crowd.group); }
    placeBoard();
    spawnHome();
    applyQuality();
    avatar = new Avatar({ env: new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture }); avatar.radio.visible = true; scene.add(avatar.root);
    renderer.compile(scene, cam); avatar.root.removeFromParent();
    { avatar.apply(pose({ head: [0.04, -0.3, 0] })); avatar.root.traverse(o => { o.frustumCulled = false; }); face = portrait(renderer, avatar.root, 444, new THREE.Vector3(0.55, 1.62, -1.5), new THREE.Vector3(0, 1.53, 0), 24); }
    pickFor(spaceById(man, man.home) ?? null); if (man.home === 'room6') setTitle();
    drawBoard(board, boardModel());
    // a headset must not stop for this later: a picture that arrives late holds your view still
    if (lite) { thin(true); await warm(renderer, scene, k => bar(0.95 + 0.05 * k, 'Preparing the pictures')); }
    bar(1, 'Ready'); trace.step('start page');
    if (trace.crashed) warn(`Last time the simulator stopped by itself (${trace.crashed}). It starts with lighter graphics now. If it happens again, take a picture of this line.`);
    $('loading').hidden = true; $('start').hidden = false; $('vr').hidden = !vrSupported || !!phone; phone?.startPage($('menu')); deviceLine();
    if (isQuest && vrSupported) { $('vr').classList.add('primary'); $('enter').classList.remove('primary'); }
    else if (!phone) $('enter').focus({ preventScroll: true });      // Enter starts
    resize(); renderer.setAnimationLoop(frame);
  } catch (e) { console.error(e); bar(0, 'Could not start'); warn((e as Error).message); }
})();
/** The outdoor world around a scan: terrain past its edge, trees, fence, sky, colours. */
function setupOutdoor(o: Outdoor) {
  const clear = man.spaces.flatMap(s => [s.spawn, s.pad, ...(s.rings ?? [])].filter(Boolean).map(p => new THREE.Vector2(p!.x, p!.z)));
  outdoor = buildOutdoor(man, o, phys, bld.bounds, clear);
  scene.add(outdoor.group);
  const meshes: THREE.Mesh[] = []; outdoor.group.traverse(c => { if ((c as THREE.Mesh).isMesh && c.userData.collide) meshes.push(c as THREE.Mesh); });
  phys.addStatic(meshes);
  if (o.shade !== false) shadeScan(bld.root, outdoor.groundAt);
  outdoorSky(scene, sun, hemi);
}
/** Ground under (x, z): outdoors the surface below from high up; indoors the floor near `near`. */
function groundAt(x: number, z: number, near: number) {
  const y = phys.groundBelow(new THREE.Vector3(x, (outdoor ? bld.bounds.max.y + 2 : near + 1), z), 0);
  return Number.isFinite(y) && (outdoor || Math.abs(y - near) < 0.6) ? y : near;
}
function warn(t: string) { const w = $('warn'); w.hidden = false; w.textContent = t; w.style.color = '#ffb020'; }

function placeBoard() {
  const home = bld.mapped ? spaceById(man, man.home) : null, wb = home?.whiteboard;
  if (!home || !wb) return;
  boardWall = board.mesh(wb.width);
  boardWall.position.set(wb.x, floorY(man, home.floor) + wb.y, wb.z); boardWall.rotation.y = (wb.yaw ?? 0) + Math.PI;
  const frameM = new THREE.Mesh(new THREE.BoxGeometry(wb.width + 0.12, wb.width * BH / BW + 0.12, 0.04), new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.4, metalness: 0.5 }));
  frameM.position.z = -0.025; boardWall.add(frameM);
  scene.add(boardWall);
}
/** A standing screen by every room's door (what you do in there) and by the elevators (what is on which floor). */
function placeKiosks() {
  const stand = (at: { x: number; z: number; yaw?: number }, floor: number, sp: Space | null) => { const k = new Kiosk(at.x, floorY(man, floor), at.z, at.yaw ?? 0, floor); scene.add(k.group); kiosks.push({ k, space: sp }); };
  const put = (x: number, y: number, z: number, out: THREE.Vector2, half: number, sp: Space | null) => {
    const side = new THREE.Vector2(-out.y, out.x); let best: [number, number] | null = null;
    const leaf = sp && man.doors?.find(d => d.room === sp.id), free = leaf && (leaf.hinge[0] - x) * side.x + (leaf.hinge[1] - z) * side.y > 0 ? -1 : 1;      // first the side the door does not swing to
    for (const q of [0.3, 0.42, 0.6, 0.85]) for (const o of [half + 0.38, half + 0.6, half + 0.85, half + 1.2]) for (const k of [free, -free]) { const a = x + side.x * o * k + out.x * q, b = z + side.y * o * k + out.y * q; if (!best && phys.standFree(a, y, b, 0.17) && phys.ray(new THREE.Vector3(x + out.x * 0.5, y + 1, z + out.y * 0.5), new THREE.Vector3(a - x - out.x * 0.5, 0, b - z - out.y * 0.5).normalize(), o) >= o) best = [a, b]; }
    if (!best) { console.warn('no space for a screen at', sp?.id ?? 'an elevator'); return; }
    const k = new Kiosk(best[0], y, best[1], Math.atan2(out.x, out.y), floorAt(man, y).id); scene.add(k.group); kiosks.push({ k, space: sp });
  };
  for (const s of man.spaces) if (s.kind === 'room' && s.door && s.id !== man.home) { if (s.screen) { stand(s.screen, s.floor, s); continue; } const e = entrance(man, s), out = new THREE.Vector2(e.x - s.door.x, e.z - s.door.z).normalize(); put(s.door.x, e.y, s.door.z, out, (s.door.width ?? 0.95) / 2, s); }
  for (const l of man.lifts ?? []) { if (l.screen) { stand(l.screen, l.floor, null); continue; } const out = new THREE.Vector2(Math.sin(l.yaw), Math.cos(l.yaw)); put(l.x - out.x * 0.75, floorY(man, l.floor), l.z - out.y * 0.75, out, 0.5, null); }
  placeRoomBoards(); drawKiosks(); photos.onload = drawKiosks; void document.fonts?.load('40px "Patrick Hand"').then(() => { for (const q of roomBoards) q.b.fresh(); drawKiosks(); }).catch(() => {});
  const b = man.spaces.find(s => s.bench?.length && s.pad), q = b?.bench?.[0]; if (b && q) { const fy = floorY(man, b.floor); bench = new Bench(new THREE.Vector3(q.x, phys.groundBelow(new THREE.Vector3(q.x, fy + 1.3, q.z), 0), q.z), q.yaw ?? 0, () => profile.courses[courseKey(b, 'bench')]?.text ?? null); scene.add(bench.group); }
}
/** Missions a room has, its main one first, and the one it offers now: the one you picked in the pause menu, or else the first you have not finished. */
const kindsOf = (s: Space) => { const rank = (k: Kind) => k === s.mission ? 0 : k === 'rings' && s.mission === 'learn' ? 1 : 2; return OWN_FIRST.filter(k => s[k as 'rings']?.length && s.pad && (!phone || onPhone(k))).sort((a, b) => rank(a) - rank(b)); };      // after the lesson come the rings
const kindOf = (s: Space): Kind | null => { const l = kindsOf(s); return l.find(k => k === profile.pick[s.id]) ?? l.find(k => k === jobAt(s)?.kind) ?? l.find(k => !passed(s, k)) ?? l.find(k => k !== 'learn') ?? l[0] ?? null; };
/** The lesson is the same in every room, so it counts once. */
const courseKey = (s: Space, k: Kind) => k === 'rings' ? s.id : k === 'learn' ? 'room1:learn' : `${s.id}:${k}`;
/** Done, or not worth offering first: whoever finished any mission can fly, so home does not start with the lesson. */
const passed = (s: Space, k: Kind) => !!profile.courses[courseKey(s, k)]?.completed || (k === 'learn' && s.id === man.home && Object.values(profile.courses).some(c => c.completed));
function drawKiosks() {
  const rooms = (f: number) => man.spaces.filter(s => s.kind === 'room' && s.floor === f).map(s => s.name.replace(/ \(.*/, ''));
  for (const { k, space: s } of kiosks) {
    if (!s) { k.show({ here: k.floor, floors: [...man.floors].reverse().map(f => ({ id: f.id, rooms: rooms(f.id) })) }); continue; }
    const kind = kindOf(s); if (kind) k.show({ kind, room: s.id, title: s.name, name: KINDS[kind].name, goal: KINDS[kind].goal, best: bestOf(s, kind) });
  }
  for (const { b, space: s } of roomBoards) { const kind = kindOf(s); if (kind) b.show({ kind, room: s.name.replace(/ \(home\)/, ''), name: KINDS[kind].name, goal: KINDS[kind].goal, best: bestOf(s, kind), fly: 'to start' }); }
}
function placeRoomBoards() { for (const s of man.spaces) if (s.board && kindOf(s)) { const q = s.board, b = new RoomBoard(new THREE.Vector3(q.x, q.y, q.z), q.yaw, q.w, q.h); scene.add(b.mesh); roomBoards.push({ b, space: s }); } }
/** Your best result in words, or null. */
const bestOf = (s: Space, k: Kind) => { const c = profile.courses[courseKey(s, k)]; return c && c.best !== null ? `${c.stars ? `${starText(c.stars)}  ` : ''}${c.text ?? `${c.best.toFixed(1)} s`}` : null; };
function spawnHome() {
  if (bld.mapped) {
    const h = spaceById(man, man.home)!, at = new THREE.Vector3(h.spawn.x, floorY(man, h.floor), h.spawn.z);
    if (outdoor) { at.y = groundAt(at.x, at.z, at.y); walker.place(at, h.spawn.yaw ?? 0); return; }
    // building.json may not match a newly set model yet: only use the spawn if there is a floor under it
    if (Math.abs(phys.groundBelow(at.clone().setY(at.y + 1)) - at.y) < 0.6) { walker.place(at, h.spawn.yaw ?? 0); return; }
    warn('The home spawn in building.json is not on a floor of this model. Starting near the middle instead; update the rooms in building.json.');
  }
  // a model without a room map: stand on the lowest floor with headroom, near the middle (not on a table)
  const b = bld.bounds, c = b.getCenter(new THREE.Vector3());
  let best: THREE.Vector3 | null = null;
  for (const r of [0, 1.5, 3, 5, 8, 12]) for (let k = 0; k < (r ? 8 : 1); k++) {
    const x = c.x + Math.cos(k * Math.PI / 4) * r, z = c.z + Math.sin(k * Math.PI / 4) * r;
    const spots = phys.standingSpots(x, z, b.max.y - 0.2, b.min.y - 1), y = spots[spots.length - 1];
    if (y !== undefined && (!best || y < best.y - 0.3)) best = new THREE.Vector3(x, y, z);
  }
  if (best) { walker.place(best, 0); return; }
  walker.place(new THREE.Vector3(c.x, b.max.y + 0.5, c.z), 0);       // nothing found: stand on top
}

/* ---------- the school day, what it does ---------- */
const tell = (text: string) => { const now = performance.now(); line = { text, from: now, until: now + readTime(text) * 1000 }; toast = null; if (crowd) crowd.talking = readTime(text) * 0.7; };
const caption = (): Caption | null => { const now = performance.now(); if (line && now > line.until) line = null; return line && { name: COACH_NAME, text: line.text, age: (now - line.from) / 1000, left: (line.until - now) / 1000 }; };
/** Where the pilot stands to fly from a pad: behind it; with a wall close behind, everything moves forward a little. */
function stance(pad: { x: number; z: number }, y: number, yaw: number) {
  const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), side = new THREE.Vector3(back.z, 0, -back.x); let free: number = BEHIND;
  for (const h of [0.5, 0.85, 1.3]) for (const q of [-0.2, 0, 0.2]) free = Math.min(free, phys.ray(new THREE.Vector3(pad.x, y + h, pad.z).addScaledVector(side, q), back, BEHIND)); return new THREE.Vector3(pad.x, y, pad.z).addScaledVector(back, 0.68 - (BEHIND - Math.max(0.1, free)));
}
/** A place for the coach next to a pilot, out of the way of the drone. */
function beside(feet: THREE.Vector3, yaw: number) {
  const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), side = new THREE.Vector3(back.z, 0, -back.x), p = new THREE.Vector3();
  for (const q of [0.95, 0.8, 1.2, 0.7]) for (const b of [0, 0.3, -0.25, 0.55]) for (const k of [1, -1]) { p.copy(feet).addScaledVector(side, q * k).addScaledVector(back, b); if (phys.standFree(p.x, feet.y, p.z, 0.22) && Math.abs(groundAt(p.x, p.z, feet.y) - feet.y) < 0.1 && phys.ray(feet.clone().setY(feet.y + 1.2), p.clone().sub(feet).normalize(), q) >= q) return { x: p.x, z: p.z, yaw: yaw + k * 0.5 }; }
  return null;
}
/** In the morning the coach stands in front of you; later, next to the place you fly from. */
function coachSpot(j: Job | null): { at: { x: number; z: number; yaw: number }; y: number } | null {
  const s = spaceById(man, j?.room ?? man.home)!, y = floorY(man, s.floor); if (s.id === man.home) return { at: { x: -13.55, z: 0.4, yaw: 1.15 }, y };
  const yaw = s.pad!.yaw ?? 0, at = beside(stance(s.pad!, y, yaw), yaw); return at && { at: { ...at, yaw: at.yaw + Math.PI * 0.75 }, y };
}
/** The bell, when the halls change. */
function ring(p: 'lesson' | 'break') { if (!crowd || crowd.phase === p) return; crowd.setPhase(p); air.schoolBell(); bellT = 0; }
/** A new job: the bell rings if it is time, the coach says where, and goes ahead. */
function callJob(text?: string) {
  const j = job(); if (!crowd || called === profile.day) return; called = profile.day; if (j) ring(j.bell); tell(text ?? j?.call ?? END); const c = coachSpot(j); if (c && j) crowd.coachTo(c.at, c.y); if (j) aimNext(); drawKiosks();
}
/** The day begins, or goes on where you left it. */
function startDay() {
  if (!crowd) return; const flown = Object.values(profile.courses).some(c => c.completed), c = coachSpot(null)!; crowd.coachAt(c.at, c.y);
  if (innerWidth < innerHeight && !profile.day && !hasXR()) walker.yaw += 0.24;      // an upright phone sees little to the side: turn to the coach
  if (!profile.day && flown && !restarted) { profile.day = 1; saveProfile(profile); drawKiosks(); called = 1; tell(SKIP); setTimeout(() => { const j = job(), to = j && coachSpot(j); if (profile.day !== 1 || state === 'fly' || state === 'takeoff' || !j || !to) return; ring(j.bell); crowd!.coachTo(to.at, to.y); }, readTime(SKIP) * 700); }
  else if (!profile.day) { called = 0; if (!phone) { briefed = 0; tell(JOBS[0].brief); } } else callJob();
}
function restartDay() { profile.day = 0; restarted = true; briefed = called = -1; saveProfile(profile); callJob(); }
/** Every frame, whatever you do: the people, and the coach's line when you come near. */
function dayStep(dt: number) {
  if (!crowd) return; const flying = state === 'fly', you = youPos(), eye = flying ? droneCam.position : hasXR() ? xrHead.getWorldPosition(new THREE.Vector3()) : state === 'takeoff' ? take!.camera.position : cam.position;
  crowd.update(dt, { drone: flying && fm.phase !== 'crashed' ? fm : null, you, eye, yaw: flying ? fm.yaw : youYaw(), walking: state === 'walk' || state === 'ui', room: spaceAt(man, eye.x, eye.y - 1, eye.z)?.id ?? null });
  for (const e of crowd.events.splice(0)) if (e === 'scared' && flying) { if (!mission?.done) tell(TOO_NEAR); sound.fail(); input.buzz(0.7, 160); }
  if (state === 'walk' && !phone?.listOpen && briefed !== profile.day && job() && crowd.coachNear(you) < 2.7) { briefed = profile.day; tell(job()!.brief); }
  if (!job() && (bellT += dt) > 180) ring(crowd.phase === 'break' ? 'lesson' : 'break');
}
/** What the coach can do for you when you stand in front of them. */
function coachAct(p: THREE.Vector3): Act | null {
  if (!crowd || crowd.coachNear(p) > 2.4) return null; const j = job(), at = crowd.coach.p.at.clone().setY(crowd.coach.p.at.y + 2.05);
  return j ? { label: `Take the job: ${KINDS[j.kind].name.toLowerCase()}`, run: () => { const s = spaceById(man, j.room)!; void enterFly(s, j.kind); }, at } : { label: AGAIN, run: restartDay, at };
}

/* ---------- the start page: the pilot in room 6, with the drone over one hand ---------- */
const TITLE = { at: new THREE.Vector3(-15.05, 3.57, 0.85), yaw: -1.95, from: new THREE.Vector3(-13.15, 5.02, 1.75), to: new THREE.Vector3(-15.6, 4.72, 0.95) };
let titleDrone: DroneModel | null = null;
function setTitle() {
  titleDrone = buildDrone('pip'); titleDrone.scale.setScalar(2.4); scene.add(titleDrone, avatar.root); avatar.root.position.copy(TITLE.at); avatar.root.rotation.y = TITLE.yaw;
  avatar.body.visible = true; avatar.wear(1); avatar.setGoggles(0); avatar.radio.visible = false;
}
function titleStep(now: number, dt: number) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, s = calm ? 0 : Math.sin(now / 2600), y = calm ? 0 : Math.sin(now / 700) * 0.02, w = innerWidth, h = innerHeight, d = titleDrone!;
  avatar.apply(pose({ head: [0.02, 0.18 + s * 0.12, 0], chest: [-0.02 + (calm ? 0 : Math.sin(now / 900) * 0.008), 0, 0], handR: [0.36, 1.15, -0.33], elbowR: [1, -0.9, 0.5] })); avatar.root.updateMatrixWorld(true);
  d.position.copy(avatar.root.localToWorld(new THREE.Vector3(0.42, 1.36 + y, -0.44))); d.rotation.set(s * 0.06, TITLE.yaw + 0.5, s * 0.08); spinProps(d, 0.5, true, dt);
  cam.position.copy(TITLE.from).add(new THREE.Vector3(s * 0.06, 0, s * 0.1)); cam.lookAt(TITLE.to); cam.fov = 44; cam.aspect = w / h; cam.setViewOffset(w, h, w <= 860 ? 0 : -Math.min(w * 0.44, 640) / 2, 0, w, h);
  renderer.render(scene, cam);
}
function endTitle() { if (!titleDrone) return; titleDrone.removeFromParent(); titleDrone = null; avatar.root.removeFromParent(); avatar.body.visible = true; cam.clearViewOffset(); cam.view = null; cam.fov = 72; cam.updateProjectionMatrix(); if (phone) resize(); }

/* ---------- start buttons, VR ---------- */
$('enter').onclick = e => { (e.currentTarget as HTMLElement).blur(); start(); lockMouse(); phone?.begin(); };
$('vr').onclick = e => { (e.currentTarget as HTMLElement).blur(); void enterVR(); };
const homeLine = () => { if (phone) return 'Left thumb: walk. Right thumb: look around.'; const h = spaceById(man, man.home), k = h && kindOf(h); return k === 'learn' ? 'You are in your home room. New to flying? Press F to learn it here. Q: another mission.' : 'You are in your home room. F: fly here. Q: another mission. Or follow the arrows to the next room.'; };
function start() { if (state !== 'boot') return; endTitle(); gear.start(); air.start(); $('menu').hidden = true; sound.start(); state = 'walk'; aimNext(); startDay(); if (!crowd) say(boardWall ? (man.doors ? homeLine() : 'You are in your home room. The whiteboard has the map. M opens the tablet.') : `You are in: ${spaceById(man, man.home)?.name ?? 'the building'}. M opens the tablet (map and controllers).`, 6); }
async function enterVR() {
  try {
    trace.step('entering VR'); const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    const qn = qualityPreset(isQuest, isQuest3S).name; renderer.xr.setFramebufferScaleFactor(qn === 'low' ? 0.8 : qn === 'medium' ? 0.9 : 1);
    await present(renderer, session); sound.start(); applyQuality(); slowT = -6; boardOld = '';
    headNew = true; start(); vrSyncRig(true);
    session.addEventListener('end', () => { trace.step('back on the page'); input.xrGamepads = {}; wristMesh.visible = false; promptSprite.visible = false; if (state === 'ui') closeUi(); resize(); });
  } catch (e) { $('vr').textContent = 'VR could not start'; trace.step('start page'); console.warn(e); }
}
/** Graphics on Auto: 3 s below 45 frames a second (60 in a headset) = one step down (preset by preset, then a softer picture on a PC). */
let slowT = 0, sharpness = 1;
function watchFps(raw: number) {
  if (settings.v.quality !== 'auto' || raw > 0.5 || document.hidden || state === 'boot') return; const xr = hasXR();
  slowT = 1 / raw < (xr ? 60 : phone ? 27 : 45) ? slowT + raw : Math.max(0, slowT - raw * 2);
  if (slowT < 3) return;
  slowT = -4;
  if (qualityPreset(isQuest, isQuest3S).name !== 'low') guard.drop++; else if (xr) return; else if (sharpness > (phone ? 0.8 : 0.6)) sharpness -= 0.2; else return;
  applyQuality(); if (!xr) resize();
}
function applyQuality() {
  const q = qualityPreset(isQuest, isQuest3S);
  if (!hasXR()) renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio) * (settings.v.quality === 'auto' ? sharpness : 1));
  goggles.setQuality(q.feed[0], q.feed[1], q.samples); goggles.setScale(settings.v.screen);
  renderer.xr.setFoveation(q.foveation); dark.fancy(q.name !== 'low');
}

/* ---------- VR controllers: rays (click screens), teleport arc, wrist screen ---------- */
interface Hand { ray: THREE.Group; grip: THREE.Group; hand: string; laser: THREE.Line; }
const hands: Hand[] = []; let codeHand: Hand | null = null, codeLast: [number, number] | null = null;
for (let i = 0; i < 2; i++) {
  const ray = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i);
  const laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xff4a1c }));
  laser.visible = false; ray.add(laser); rig.add(ray, grip);
  const h: Hand = { ray, grip, hand: '', laser }; hands.push(h);
  ray.addEventListener('connected', (e: { data?: XRInputSource }) => { h.hand = e.data?.handedness ?? ''; if (h.hand === 'left') grip.add(wristMesh); });
  ray.addEventListener('selectstart', () => vrSelect(h)); ray.addEventListener('selectend', () => { if (codeHand === h) { codeHand = null; if (codeLast) code.release(...codeLast); else code.cancel(); } });
}
wristMesh.position.set(0, 0.03, 0.06); wristMesh.rotation.set(-Math.PI / 2 + 0.5, 0, 0);
const arc = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x5be38c })); arc.visible = false; arc.frustumCulled = false; scene.add(arc);
const arcTarget = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32), new THREE.MeshBasicMaterial({ color: 0x5be38c, toneMapped: false })); arcTarget.rotation.x = -Math.PI / 2; arcTarget.visible = false; scene.add(arcTarget);
const raycaster = new THREE.Raycaster();
const screens = () => uiOn === 'code' ? [codeMesh] : [boardWall, tablet.visible ? tablet : null].filter(Boolean) as THREE.Mesh[];
function rayHit(origin: THREE.Vector3, dir: THREE.Vector3, max = 12) {
  raycaster.set(origin, dir); raycaster.far = max;
  const hit = raycaster.intersectObjects(screens(), false)[0];
  if (!hit || !hit.uv) return null;
  if (hit.object === boardWall && phys.ray(origin, dir, hit.distance) < hit.distance - 0.05) return null;   // a wall in between
  return hit;
}

/* ---------- UI: open, close, actions ---------- */
function openUi(mode: 'wall' | 'tablet') {
  uiOn = mode; state = 'ui'; board.hover = null;
  if (mode === 'tablet') placeTablet();
  if (document.pointerLockElement) document.exitPointerLock();
  const sp = currentSpace(); pickFor(sp); floorTab = sp ? sp.floor : floorAt(man, youPos().y).id;
}
function closeUi(lock = true) { if (uiOn === 'code') code.cancel(); uiOn = null; tablet.visible = codeMesh.visible = false; if (bench) bench.active = bench.screen.visible = false; sound.update(0, false); wizard.close(); state = 'walk'; uiCam = null; if (lock && !hasXR()) lockMouse(); }
/** Missions that start at a screen: writing a program, or the workbench. */
function sit(sp: Space, kind: Kind) {
  const fly = kindsOf(sp).filter(k => !SEATED.includes(k)), to = fly.find(k => !profile.courses[courseKey(sp, k)]?.completed) ?? fly[0], other = to ? { label: `Fly instead: ${KINDS[to].name.toLowerCase()}`, run: () => { profile.pick[sp.id] = to; saveProfile(profile); closeUi(false); void enterFly(sp, to); } } : null;
  state = 'ui'; if (document.pointerLockElement) document.exitPointerLock(); const click = () => sound.bump(0.1);
  if (kind === 'code') {
    uiOn = 'code'; placeCode(); codeMesh.visible = true;
    code.go = { close: () => closeUi(), other, click, run: (level, stmts, text) => { program = { level, stmts, text, from: Math.random() * (LEVELS[level].shift ?? 0) }; closeUi(false); void enterFly(sp, 'code'); } };
  } else if (bench) {
    uiOn = 'bench'; bench.active = bench.screen.visible = true;
    bench.go = { close: () => closeUi(), other, click, good: () => sound.success(), bad: () => sound.fail(), motor: k => sound.update(k, k > 0.02, fm.drone.id), won: (s, tries) => record(sp, 'bench', true, Math.round(s), `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}${tries === 1 ? ', first try' : ''}`, true) };
    const g = bench.group, yaw = g.rotation.y; if (hasXR()) placeYou(g.position.clone().add(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.62)).setY(floorY(man, sp.floor)), yaw);
  }
}
/** The code screen: as big as fits (PC), or at arm's length (VR). */
function placeCode() {
  if (hasXR()) { placeTablet(codeMesh); codeMesh.scale.setScalar(0.8); return; }
  const h = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.6 * 2, k = Math.min(h * 0.95 / (1.2 * code.panel.H / code.panel.W), h * innerWidth / innerHeight * 0.98 / 1.2); placeTablet(codeMesh); codeMesh.scale.setScalar(k);
}
function placeTablet(tablet: THREE.Mesh = screenTablet) {
  const head = hasXR() ? xrHead : cam, p = new THREE.Vector3(), q = new THREE.Quaternion();
  head.getWorldPosition(p); head.getWorldQuaternion(q);
  const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'), fwd = new THREE.Vector3(-Math.sin(e.y), 0, -Math.cos(e.y));
  const d = hasXR() ? 0.62 : 0.6;
  tablet.scale.setScalar(hasXR() ? 0.72 : 1);
  if (hasXR()) { tablet.position.copy(p).addScaledVector(fwd, d); tablet.position.y -= 0.12; tablet.rotation.set(-0.2, e.y, 0, 'YXZ'); }
  else { tablet.position.copy(p).add(new THREE.Vector3(0, 0, -d).applyQuaternion(q)); tablet.quaternion.copy(q); }   // PC: straight in front of your eyes
  tablet.visible = true;
}
function act(id: string | null) {
  if (!id) return;
  const [k, v] = id.split(':');
  const pad = firstPad();
  if (k === 'close') closeUi();
  else if (k === 'page') { page = v as Page; wizard.close(); }
  else if (k === 'floor') floorTab = +v;
  else if (k === 'mission') pickCard(+v);
  else if (k === 'room') pickCard(cardSel, v);
  else if (k === 'start' || k === 'way') goMission(k === 'way');
  else if (k === 'go') { const sp = spaceById(man, v); if (sp) { closeUi(); void teleportTo(sp); } }
  else if (k === 'drone') { const i = BAG.findIndex(d => d.id === profile.drone); profile.drone = BAG[(i + +v + BAG.length) % BAG.length].id; saveProfile(profile); }
  else if (k === 'mode') { const order: ('N' | 'S' | 'M')[] = ['N', 'S', 'M'], i = order.indexOf(settings.v.startMode); settings.set('startMode', order[(i + +v + 3) % 3]); }
  else if (k === 'stick') settings.set('stickMode', settings.v.stickMode === 2 ? 1 : 2);
  else if (k === 'cal') {
    if (v === 'pad' && pad) wizard.startPad(pad);
    else if (v === 'std' && pad) { useStandard(pad); say('Standard layout saved for this controller.'); }
    else if (v === 'forget' && pad) forgetPad(pad);
    else if (v === 'keys') wizard.startKeys();
    else if (v === 'keysreset') resetKeys();
  } else if (k === 'wiz') {
    if (v === 'next') wizard.next(pad); else if (v === 'back') wizard.back(); else if (v === 'cancel') wizard.close();
    else if (v === 'redo') { if (wizard.device === 'pad' && pad) wizard.startPad(pad); else wizard.startKeys(); }
    else if (v === 'springs') wizard.springs = !wizard.springs;
    else if (v === 'save' && wizard.save()) say('Controls saved in this browser.');
  } else if (k === 'model') { if (v === 'load') pickModel(); else if (v === 'clear') void clearDropped().then(() => location.reload()); }
}
/* ---------- the lobby: missions, where they are, your results ---------- */
const CARD: Record<number, Kind> = { 1: 'lasers', 2: 'sort', 3: 'build', 4: 'delivery', 5: 'shot', 6: 'learn', 7: 'trivia', 8: 'rings', 9: 'bench', 10: 'code', 11: 'rescue' };
const roomsOf = (n: number) => { const k = CARD[n]; return k && bld.mapped ? man.spaces.filter(s => kindsOf(s).includes(k)) : []; };
/** Choose a mission, and one of its rooms (else the one you are in, the first unfinished one, or the first). */
function pickCard(n: number, room?: string) {
  const l = roomsOf(n), here = currentSpace()?.id, k = CARD[n]; cardSel = n;
  const s = l.find(s => s.id === room) ?? l.find(s => s.id === here) ?? l.find(s => !profile.courses[courseKey(s, k)]?.completed) ?? l[0]; cardRoom = s?.id ?? null; if (s) floorTab = s.floor;
}
/** The mission this place offers now. */
function pickFor(s: Space | null) { const k = s && kindOf(s), n = k && Object.keys(CARD).find(n => CARD[+n] === k); if (n) pickCard(+n, s!.id); else pickCard(cardSel || 8); }
/** Keyboard on the lobby: left and right choose a mission, up and down one of its rooms, Enter goes there. */
function boardKey(code: string) {
  if (page !== 'home') return false; const l = roomsOf(cardSel), i = l.findIndex(s => s.id === cardRoom), step = (d: number) => pickCard((cardSel - 1 + d + MISSIONS.length) % MISSIONS.length + 1);
  if (code === 'ArrowRight') step(1); else if (code === 'ArrowLeft') step(-1); else if (code === 'ArrowDown' && l.length) pickCard(cardSel, l[(i + 1) % l.length].id); else if (code === 'ArrowUp' && l.length) pickCard(cardSel, l[(i - 1 + l.length) % l.length].id);
  else if (code === 'Enter') { if (l.length) goMission(false); } else return false; gear.play('tap'); return true;
}
/** Fly the chosen mission: at once when you are in its room, else go to the door (or let the arrows lead you). */
function goMission(walk: boolean) {
  const s = roomsOf(cardSel).find(s => s.id === cardRoom); if (!s) return;
  profile.pick[s.id] = CARD[cardSel]; saveProfile(profile); drawKiosks(); const here = currentSpace()?.id === s.id; closeUi(!here);
  if (here) { void enterFly(s, CARD[cardSel]); return; } if (man.doors) guide.aim(s); if (walk) say(`Arrows to ${s.name}, floor ${s.floor}`); else void teleportTo(s);
}
function lobbyModel(): LobbyModel {
  const you = youPos(), sp = currentSpace(), short = (t: string) => t.replace(/,.*| \(home\)/g, ''), f = bld.mapped ? floorAt(man, you.y).id : 0, pad = firstPad(), d = BAG.find(x => x.id === profile.drone) ?? WHOOP, mode = d.modes.find(m => m.id === settings.v.startMode) ?? d.modes[0], size = bld.bounds.getSize(new THREE.Vector3());
  const note: LobbyModel['drone']['note'] = pad && !profileFor(pad) ? { text: `${padName(pad)} is not set up yet`, kind: 'todo', id: 'page:controllers' } : profile.lastCrash ? { text: `Last crash: ${new Date(profile.lastCrash).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}`, kind: 'info' } : { text: 'Ready to fly', kind: 'ok' };
  return {
    m: man, mapped: bld.mapped ? null : { name: bld.name, w: size.x, d: size.z }, floor: floorTab, you: { x: you.x, z: you.z, yaw: youYaw(), floor: f },
    pilot: { name: crowd ? rankOf(profile.day) : 'Pilot', place: sp ? `${short(sp.name)}${/floor/i.test(sp.name) || man.floors.length < 2 ? '' : `, floor ${f}`}` : bld.name, picture: face, flights: profile.flights, minutes: Math.round(profile.secondsFlown / 60), crashes: profile.crashes },
    drone: { name: d.name, cls: d.cls, picture: bagPicture(), mode: `${mode.name}${mode.id !== settings.v.startMode ? ` (no ${settings.v.startMode} here)` : ''}`, note },
    missions: MISSIONS.map(c => ({ ...c, rooms: roomsOf(c.n).map(s => { const q = profile.courses[courseKey(s, CARD[c.n])]; return { id: s.id, name: short(s.name), floor: s.floor, best: q && q.best !== null ? q.text ?? `${q.best.toFixed(1)} s` : null, done: !!q?.completed, here: sp?.id === s.id }; }) })),
    sel: cardSel, room: cardRoom, way: !!man.doors, pages: true, vr: hasXR()
  };
}
function boardModel(): BoardModel {
  const pad = firstPad();
  return {
    page, lobby: lobbyModel(), building: bld, pad, padProfile: profileFor(pad), keys: ctlStore.keys, stickMode: settings.v.stickMode, wizard, sticks: input.sticks,
    source: input.source === 'gamepad' ? 'gamepad' : input.source === 'quest' ? 'Quest controllers' : 'keyboard', vr: hasXR(), canPickFile: true
  };
}

/* the "Load a .glb" dialog: measure the file, pick a scale, store it in this browser, reload */
function pickModel() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.glb,model/gltf-binary';
  inp.onchange = async () => {
    const f = inp.files?.[0]; if (!f) return;
    const safeName = f.name.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
    const dlg = document.createElement('div'); dlg.style.cssText = 'position:fixed;inset:0;z-index:40;background:rgba(2,6,10,.8);display:grid;place-items:center;font:500 16px "Space Grotesk",system-ui,sans-serif;color:#e8f0f6';
    dlg.innerHTML = `<div style="width:min(560px,92vw);background:#0a1219;border:1px solid #3fd0ff;border-radius:16px;padding:22px"><h3 style="margin:0 0 10px;color:#3fd0ff;font:700 18px 'JetBrains Mono',monospace">Reading ${safeName}…</h3></div>`;
    document.body.appendChild(dlg);
    const card = dlg.firstElementChild as HTMLElement;
    try {
      const buffer = await f.arrayBuffer(), info = await inspectGlb(buffer);
      const big = Math.max(info.w, info.d), guess = big > 400 ? (big > 4000 ? 0.01 : 0.0254) : 1;   // centimetres / inches → metres
      card.innerHTML = `<h3 style="margin:0 0 10px;color:#3fd0ff;font:700 18px 'JetBrains Mono',monospace">${safeName}</h3>
<p>${(f.size / 1048576).toFixed(1)} MB · ${info.tris.toLocaleString()} triangles · ${info.meshes} meshes<br>Size in the file’s units: <b>${info.w.toFixed(1)} × ${info.d.toFixed(1)}</b>, height <b>${info.h.toFixed(1)}</b></p>
<p>Metres per unit: <input id="sc" type="number" min="0.0001" step="any" value="${guess}" style="width:110px;background:#0d1b26;border:1px solid #1d3a4c;color:#fff;border-radius:8px;padding:8px"> <span id="out"></span></p>
<p style="color:#8fa3b5">A school floor is about 3 to 4 m high. If the size below looks wrong, change the number (0.01 for centimetres).</p>
<p><button id="ok" style="padding:10px 16px;border-radius:10px;border:0;background:#3fd0ff;color:#04131c;font:700 15px inherit;cursor:pointer">Use this model</button> <button id="no" style="padding:10px 16px;border-radius:10px;border:1px solid #1d3a4c;background:#0d1b26;color:#cfe3f1;font:600 15px inherit;cursor:pointer">Cancel</button></p>`;
      const sc = card.querySelector<HTMLInputElement>('#sc')!, out = card.querySelector('#out')!;
      const upd = () => { const k = +sc.value || 1; out.textContent = `→ ${(info.w * k).toFixed(1)} × ${(info.d * k).toFixed(1)} m, ${(info.h * k).toFixed(1)} m tall`; }; sc.oninput = upd; upd();
      card.querySelector('#no')!.addEventListener('click', () => dlg.remove());
      card.querySelector('#ok')!.addEventListener('click', async () => { await saveDropped({ name: f.name.replace(/\.glb$/i, ''), buffer, scale: +sc.value || 1 }); location.reload(); });
    } catch (err) {
      card.innerHTML = `<h3 style="margin:0 0 10px;color:#ffb020">Could not read that file</h3><p>${String((err as Error).message).replace(/[<>&]/g, '')}</p><p>Use a binary .glb (glTF 2.0).</p><button id="no" style="padding:10px 16px;border-radius:10px;border:0;background:#3fd0ff;color:#04131c;font:700 15px inherit">OK</button>`;
      card.querySelector('#no')!.addEventListener('click', () => dlg.remove());
    }
  };
  inp.click();
}

/* ---------- where you are ---------- */
const head = new THREE.Vector3();
function youPos() {
  if (hasXR()) { xrHead.getWorldPosition(head); return new THREE.Vector3(head.x, rig.position.y, head.z); }
  return walker.feet.clone();
}
function youYaw() { if (hasXR()) { const q = new THREE.Quaternion(); xrHead.getWorldQuaternion(q); return new THREE.Euler().setFromQuaternion(q, 'YXZ').y; } return walker.yaw; }
function currentSpace(): Space | null { if (!bld?.mapped) return null; const p = youPos(); return spaceAt(man, p.x, p.y, p.z); }

/** Map teleport: fade, move, face the door. */
async function teleportTo(sp: Space) {
  const isHall = sp.kind === 'hall', e = isHall ? { x: sp.spawn.x, y: floorY(man, sp.floor), z: sp.spawn.z, yaw: sp.spawn.yaw ?? 0 } : entrance(man, sp);
  if (outdoor) e.y = groundAt(e.x, e.z, e.y);
  await fade(() => { placeYou(new THREE.Vector3(e.x, e.y, e.z), e.yaw); });
  say(isHall ? sp.name : `${sp.name} · walk in through the door`);
}
function placeYou(feet: THREE.Vector3, yaw: number) {
  walker.place(feet, yaw);
  if (hasXR()) vrSyncRig(true, yaw);
}
/** VR: put the rig so your head stands over the walker's feet (after a teleport or on entering VR). */
function vrSyncRig(face = false, yaw = walker.yaw) {
  const xc = xrHead, local = new THREE.Vector3(), q = new THREE.Quaternion();
  if (face) { // turn the rig so that where you look now becomes `yaw`
    xc.getWorldQuaternion(q); const headYaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y - rig.rotation.y;
    rig.rotation.set(0, yaw - headYaw, 0);
  }
  rig.updateMatrixWorld(true);
  xc.getWorldPosition(local); const off = local.sub(rig.position); off.y = 0;
  rig.position.set(walker.feet.x - off.x, walker.feet.y, walker.feet.z - off.z); rig.updateMatrixWorld(true);
}

/* ---------- interactions in the building ---------- */
interface Act { label: string; run: () => void; at: THREE.Vector3; }
const above = (p: THREE.Vector3, h = 1.4) => p.clone().add(new THREE.Vector3(0, h, 0));
/** Something to use here: a door, the elevator, the whiteboard. */
function nearby(): Act | null {
  if (!bld.mapped) return null; const p = youPos(), coach = coachAct(p), other = thingNear(p); if (!coach || !other) return coach ?? other;
  // the coach stands next to something you can use: what is near, and in front of you
  const far = (q: THREE.Vector3) => { const x = q.x - p.x, z = q.z - p.z, l = Math.hypot(x, z), a = Math.atan2(-x, -z) - youYaw(); return l + (l > 0.2 ? Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) : 0); };
  return far(other.at) < far(coach.at) ? other : coach;
}
function thingNear(p: THREE.Vector3): Act | null {
  const c = doors.shutNear(p, 1.3), d = doors.nearest(p, 1.7, youYaw()); if (d?.shut && !(c && Math.hypot(c.x - p.x, c.z - p.z) < Math.hypot(d.center.x - p.x, d.center.z - p.z))) return { label: `Open the door: ${d.name}`, run: () => { d.want = 1; }, at: above(d.center) };
  const l = man.lifts?.find(l => l.floor === floorAt(man, p.y).id && Math.hypot(p.x - l.x, p.z - l.z) < 0.9), to = l && man.lifts!.find(o => o.floor !== l.floor);
  if (l && to) return { label: `Elevator to floor ${to.floor}`, run: () => void ride(l.floor, to), at: above(p) };
  if (c) return { label: `${c.name} is closed: not scanned yet`, run: () => say(`${c.name} is not in the simulator yet. ${phone ? 'Follow the arrows' : 'Press G for arrows'} to a room you can fly in.`, 4), at: new THREE.Vector3(c.x, c.y + 1.6, c.z) };
  const sp = currentSpace(), pc = sp?.code?.[1]; if (bench && sp?.bench && !phone && Math.hypot(p.x - bench.group.position.x, p.z - bench.group.position.z) < 1.6) return { label: 'Use the workbench: build a drone', run: () => sit(sp, 'bench'), at: bench.group.position.clone().add(new THREE.Vector3(0, 0.5, 0)) };
  if (sp && pc && !phone && Math.hypot(p.x - pc.x, p.z - pc.z) < 1.3) return { label: 'Use the computer: code a drone', run: () => sit(sp, 'code'), at: new THREE.Vector3(pc.x, floorY(man, sp.floor) + 1.5, pc.z) };
  if (boardWall && !phone && currentSpace()?.id === man.home && boardWall.position.distanceTo(p.clone().setY(boardWall.position.y)) < 5) return { label: 'Use the whiteboard', run: () => openUi('wall'), at: boardWall.position.clone().add(new THREE.Vector3(0, 1.15, 0)) };
  return null;
}
/** Flying from here: a room's mission, a mission pad in a hall, or free flight where you stand. */
function flyHere(): Act | null {
  const p = youPos(); if (!bld.mapped) return { label: 'Fly from here', run: () => void enterFly(null), at: above(p) };
  const here = currentSpace(), mission = (s: Space) => ({ label: kindOf(s) ? `Start: ${KINDS[kindOf(s)!].name}` : `Free fly in the ${s.name.toLowerCase()}`, run: () => void enterFly(s), at: new THREE.Vector3(s.pad!.x, (outdoor ? p.y : floorY(man, s.floor)) + 1.5, s.pad!.z) });
  if (here?.kind === 'room' && here.pad) return mission(here);
  for (const s of man.spaces) if (s.pad && s.floor === floorAt(man, p.y).id && Math.hypot(p.x - s.pad.x, p.z - s.pad.z) < 1.4) return mission(s);
  if (here && (here.kind === 'room' || (here.freeFly && !(outdoor && here.pad)))) return { label: 'Free fly from here', run: () => void enterFly(null), at: above(p) };
  return null;
}
/** The missions of the room you stand in; Q goes through them. */
const choice = () => { const s = currentSpace(), l = s?.kind === 'room' ? kindsOf(s) : []; return l.length > 1 ? { s: s!, l, i: l.indexOf(kindOf(s!)!) } : null; };
function nextMission() { const c = choice(); if (!c) return; const k = c.l[(c.i + 1) % c.l.length]; profile.pick[c.s.id] = k; saveProfile(profile); sound.bump(0.1); say(`${KINDS[k].name}: ${KINDS[k].goal}`, 5); drawKiosks(); }
const useOrFly = () => (nearby() ?? flyHere())?.run();
async function ride(from: number, to: { floor: number; x: number; z: number; yaw: number }) {
  fadeEl.textContent = `Floor ${from}`; sound.chime();
  await fade(async () => { await wait(500); fadeEl.textContent = `Floor ${to.floor}`; await wait(700); placeYou(new THREE.Vector3(to.x, floorY(man, to.floor), to.z), to.yaw + Math.PI); });
  air.bell(); say(`Floor ${to.floor}`); setTimeout(() => { fadeEl.textContent = ''; }, 300);
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Arrows to a room. Next = the first room whose course you have not finished. */
const goals = () => man.spaces.filter(s => s.kind === 'room' && (s.mission || s.freeFly));
function aimNext() { if (!bld.mapped || !man.doors) return; const here = currentSpace(), j = job(); if (j) { guide.aim(j.room === here?.id ? null : spaceById(man, j.room)!); return; } const now = here && kindOf(here) === 'learn' && !passed(here, 'learn'), l = goals().filter(s => s.id !== here?.id); guide.aim(l.find(s => !passed(s, kindOf(s) ?? 'rings') && !(now && kindOf(s) === 'learn')) ?? l[0] ?? null); }
function aimCycle() { if (!bld.mapped || !man.doors) return; const l = goals().filter(s => s.id !== currentSpace()?.id), i = l.findIndex(s => s.id === guide.target?.id); guide.aim(l[i + 1] ?? (i < 0 ? l[0] : null)); say(guide.target ? `Arrows to ${guide.target.name}, floor ${guide.target.floor}` : 'Arrows off'); }

/* ---------- keyboard and mouse (PC walking) ---------- */
const keys = new Set<string>(); let lookX = 0, lookY = 0, dragging = false;
addEventListener('keydown', e => {
  if (state === 'ui' && (uiOn === 'code' || uiOn === 'bench')) { if (uiOn === 'code' ? code.key(e) : bench!.key(e)) e.preventDefault(); return; }
  if (state === 'takeoff') { if (!e.repeat) skipTake(); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  if (state === 'ui' && wizard.step >= 0 && wizard.device === 'keyboard' && !wizard.reviewing) { wizard.key(e.code); e.preventDefault(); return; }
  if (e.repeat) return;
  if (state === 'walk') { if (e.code === 'KeyE') useOrFly(); else if (e.code === 'KeyF') flyHere()?.run(); else if (e.code === 'KeyQ') nextMission(); else if (e.code === 'KeyG') aimCycle(); else if (e.code === 'KeyM' || e.code === 'Tab') { e.preventDefault(); openUi('tablet'); } }
  else if (state === 'ui') { if (e.code === 'Escape' || e.code === 'KeyM' || e.code === 'Tab') { e.preventDefault(); if (wizard.step >= 0) wizard.close(); else closeUi(); } else if (boardKey(e.code)) e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('click', e => {
  if (state === 'takeoff') { skipTake(); return; }
  if (state === 'walk' && !hasXR() && !document.pointerLockElement) lockMouse();
  if (state === 'ui' && !hasXR() && uiOn !== 'code' && uiOn !== 'bench') act(screenPick(e.clientX, e.clientY));
});
hudEl.style.pointerEvents = 'none';
canvas.addEventListener('mousedown', e => { dragging = true; if (state !== 'ui' || hasXR() || e.button) return; if (uiOn === 'code') { const q = codeAt(e.clientX, e.clientY); if (q) code.press(...q); } else if (uiOn === 'bench') { mouseRay(e.clientX, e.clientY); bench!.press(raycaster); } });
addEventListener('mouseup', e => { dragging = false; if (state === 'ui' && uiOn === 'code' && !hasXR()) { const q = codeAt(e.clientX, e.clientY); if (q) code.release(...q); else code.cancel(); } });
addEventListener('wheel', e => { if (state === 'ui' && uiOn === 'code') code.wheel(e.deltaY); }, { passive: true });
const mouseRay = (cx: number, cy: number) => { raycaster.setFromCamera(ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1), uiCam ?? cam); raycaster.far = 20; };
/** Where on the code screen a mouse position or a controller ray is, in its own pixels. */
const codePx = (uv?: THREE.Vector2): [number, number] | null => uv ? [uv.x * code.panel.W, (1 - uv.y) * code.panel.H] : null;
const codeAt = (cx: number, cy: number) => { mouseRay(cx, cy); return codePx(raycaster.intersectObject(codeMesh, false)[0]?.uv); };
addEventListener('mousemove', e => {
  if (state === 'walk' && (document.pointerLockElement === canvas || dragging)) { lookX += e.movementX; lookY += e.movementY; }
  if (state === 'ui' && !hasXR()) { if (uiOn === 'code') { const q = codeAt(e.clientX, e.clientY); if (q) code.move(...q); } else if (uiOn === 'bench') { mouseRay(e.clientX, e.clientY); bench!.point(raycaster); } else board.hover = screenPick(e.clientX, e.clientY); }
  if (state === 'fly' && menuOpen) { const i = menuAt(e); if (i >= 0) menuSel = i; }
});
addEventListener('click', e => { if (state === 'fly' && menuOpen && !hasXR()) { const i = menuAt(e); if (i >= 0) menuItems()[i]?.act(); } });
const ndc = new THREE.Vector2();
function screenPick(cx: number, cy: number) {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, uiCam ?? cam); raycaster.far = 20;
  const hit = raycaster.intersectObjects(screens(), false)[0]; return hit?.uv ? board.pick(hit.uv) : null;
}
let uiCam: THREE.PerspectiveCamera | null = null;

/* ---------- walking (PC + gamepad) ---------- */
const leanDir = new THREE.Vector3();
function walkStep(dt: number) {
  const k = (c: string) => keys.has(c);
  let mx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0), mz = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
  let ly = -lookX * 0.0022 + ((k('ArrowLeft') ? 1 : 0) - (k('ArrowRight') ? 1 : 0)) * 2.2 * dt;
  let lp = -lookY * 0.0022 + ((k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0)) * 1.6 * dt;
  lookX = lookY = 0; if (phone && input.source === 'touch') { mx += phone.touch.left.x; mz += phone.touch.left.y; }
  const pad = firstPad();
  if (pad && input.source === 'gamepad') {
    const prof = profileFor(pad), d = (v: number) => Math.abs(v) < 0.15 ? 0 : v;
    if (!prof || prof.layout === 'standard') {             // a normal gamepad: left stick walks, right stick looks
      mx += d(pad.axes[0] ?? 0); mz -= d(pad.axes[1] ?? 0); ly -= d(pad.axes[2] ?? 0) * 2.6 * dt; lp -= d(pad.axes[3] ?? 0) * 1.8 * dt;
    } else {                                               // a calibrated radio: sticks by function
      const s = padSticks(pad, prof);
      if (prof.throttleSprings) { mx += s.yaw; mz += s.throttle; ly -= s.roll * 2.6 * dt; lp += s.pitch * 1.8 * dt; }
      else { mx += s.roll; mz += s.pitch; ly -= s.yaw * 2.6 * dt; }   // throttle stays put on a radio: walk with the right stick
    }
    if (input.justPressed('arm')) useOrFly();
    else if (input.justPressed('mode')) flyHere()?.run();
    else if (input.justPressed('rth')) nextMission();
    else if (input.justPressed('view')) aimCycle();
    else if (input.justPressed('menu')) openUi('tablet');
  }
  walker.update(dt, { x: mx, z: mz }, k('ShiftLeft') || k('ShiftRight') || !!pad?.buttons[10]?.pressed, { yaw: ly, pitch: lp });
  // walking into a door opens it
  const l = Math.hypot(mx, mz), sy = Math.sin(walker.yaw), cy = Math.cos(walker.yaw); leanDir.set(l ? (-sy * mz + cy * mx) / l : 0, 0, l ? (-cy * mz - sy * mx) / l : 0);
  for (const d of doors.list) d.lean(walker.feet, leanDir, dt);
  if (walker.feet.y < -20) spawnHome();
}

/* ---------- walking (VR): teleport with either stick, snap turn with the right stick ---------- */
let snapReady = true; const aim: { hand: Hand | null; ok: boolean; to: THREE.Vector3 } = { hand: null, ok: false, to: new THREE.Vector3() };
function vrWalkStep() {
  const L = input.xrGamepads.left, R = input.xrGamepads.right;
  const sx = R?.axes[2] ?? 0;
  if (Math.abs(sx) > 0.7 && snapReady) { snapTurn(-Math.sign(sx) * Math.PI / 6); snapReady = false; } else if (Math.abs(sx) < 0.3) snapReady = true;
  const pushL = -(L?.axes[3] ?? 0), pushR = -(R?.axes[3] ?? 0);
  const want = pushR > 0.6 ? hands.find(h => h.hand === 'right') : pushL > 0.6 ? hands.find(h => h.hand === 'left') : null;
  if (want) { aim.hand = want; traceArc(want); }
  else if (aim.hand) { if (aim.ok) teleportVR(aim.to); aim.hand = null; arc.visible = false; arcTarget.visible = false; }
  if (vrPressed('A')) useOrFly(); else if (vrPressed('X')) flyHere()?.run(); else if (vrPressed('B')) nextMission();
  if (vrPressed('Y')) openUi('tablet');
}
function snapTurn(a: number) {
  const xc = xrHead, hp = new THREE.Vector3(); xc.getWorldPosition(hp);
  rig.position.sub(hp).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(hp); rig.rotation.y += a; rig.updateMatrixWorld(true);
}
function traceArc(h: Hand) {
  const o = new THREE.Vector3(), q = new THREE.Quaternion(); h.ray.getWorldPosition(o); h.ray.getWorldQuaternion(q);
  const v = new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(7), pts = [o.clone()], p = o.clone(), dt = 0.03;
  aim.ok = false;
  for (let i = 0; i < 80; i++) {
    const nv = v.clone(); nv.y -= 9.8 * dt; const step = nv.clone().multiplyScalar(dt), len = step.length();
    const hit = phys.rayNormal(p, step.clone().normalize(), len);
    if (hit) {
      p.addScaledVector(step.normalize(), hit.t); pts.push(p.clone());
      const floorOk = hit.n.y > 0.75 && phys.ray(p.clone().add(new THREE.Vector3(0, 0.05, 0)), new THREE.Vector3(0, 1, 0), 1.9) > 1.85;
      aim.ok = floorOk && p.distanceTo(youPos()) < 10; aim.to.copy(p); break;
    }
    p.add(step); v.copy(nv); pts.push(p.clone());
  }
  arc.geometry.setFromPoints(pts); arc.visible = true; (arc.material as THREE.LineBasicMaterial).color.set(aim.ok ? 0x5be38c : 0xff5d5d);
  arcTarget.visible = aim.ok; arcTarget.position.copy(aim.to).add(new THREE.Vector3(0, 0.02, 0));
}
function teleportVR(to: THREE.Vector3) { walker.place(to, walker.yaw); vrSyncRig(false); }

/* ---------- VR buttons (edge detected) ---------- */
const vrPrev: Record<string, boolean> = {}, vrNow: Record<string, boolean> = {};
function vrButtons() {
  const L = input.xrGamepads.left, R = input.xrGamepads.right;
  const map: Record<string, boolean> = { A: !!R?.buttons[4]?.pressed, B: !!R?.buttons[5]?.pressed, X: !!L?.buttons[4]?.pressed, Y: !!L?.buttons[5]?.pressed };
  for (const k of Object.keys(map)) { vrNow[k] = map[k] && !vrPrev[k]; vrPrev[k] = map[k]; }
}
const vrPressed = (k: string) => !!vrNow[k];
function vrSelect(h: Hand) {
  if (!hasXR() || state === 'fly') return;
  const o = new THREE.Vector3(), q = new THREE.Quaternion(); h.ray.getWorldPosition(o); h.ray.getWorldQuaternion(q);
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q); if (state === 'ui' && uiOn === 'bench') { raycaster.set(o, dir); raycaster.far = 6; bench!.press(raycaster); return; }
  const hit = rayHit(o, dir);
  if (!hit) return; if (state === 'ui' && uiOn === 'code') { codeHand = h; code.press(...(codeLast = codePx(hit.uv)!)); return; }
  if (state === 'walk' && hit.object === boardWall) openUi('wall');
  act(board.pick(hit.uv!));
}
function vrLasers() {
  let hover: string | null = null;
  for (const h of hands) {
    if (!h.hand) { h.laser.visible = false; continue; }
    const o = new THREE.Vector3(), q = new THREE.Quaternion(); h.ray.getWorldPosition(o); h.ray.getWorldQuaternion(q);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q); if (state === 'ui' && uiOn === 'bench') { if (h.hand === 'left') { h.laser.visible = false; continue; } raycaster.set(o, dir); raycaster.far = 6; h.laser.scale.z = bench!.point(raycaster) ?? 1.2; h.laser.visible = true; continue; }
    const hit = rayHit(o, dir); if (uiOn === 'code' && hit && (codeHand ? codeHand === h : h.hand !== 'left')) code.move(...(codeLast = codePx(hit.uv)!));
    h.laser.visible = !!hit && state !== 'fly'; if (hit) { h.laser.scale.z = hit.distance; hover = board.pick(hit.uv!) ?? hover; }
  }
  board.hover = hover;
}

/* ---------- flying ---------- */
const fm = new FlightModel(WHOOP);
let droneMesh: DroneModel | null = null;
/* the pilot, made at the start so that the first take-off does not stutter */
let avatar!: Avatar, take: Takeoff | null = null, takeAge = 0, seenTake = false, link = 99, offT = 1, center = 0, feed: THREE.WebGLRenderTarget | null = null; const gear = new GearSound(0.45), air = new RoomSound(), heard = new Map<object, number>();
let mission: RoomMission | null = null, flyKind: Kind | null = null;
let flySpace: Space | null = null, flyPad = new THREE.Vector3(), flyYaw = 0;
let returnTo: { feet: THREE.Vector3; yaw: number } | null = null;
let menuOpen = false, menuSel = 0, crashT = 0, gimbal = 0, warnings: string[] = [], banner: string | null = null, acc = 0, flewThisRun = 0;
/** Touching things: time since the last bump, how much the picture still shakes, and time since a crash. The picture leans with the drone. */
let bumpT = 0, shake = 0, downT = 0; const lean = { p: 0, r: 0 }, stillPic = matchMedia('(prefers-reduced-motion: reduce)');
const coach = new Coach(() => profile.knows, s => { profile.knows.push(s); saveProfile(profile); });
const STEP = 1 / 120, before = new THREE.Vector3(), after = new THREE.Vector3(), tmp = new THREE.Vector3();

/** Room for the pilot behind the drone, metres (drone to wall). */
const BEHIND = 0.98;
async function enterFly(sp: Space | null, kind: Kind | null = sp && kindOf(sp)) {
  if (state !== 'walk' && state !== 'ui') return;
  if (sp && kind && SEATED.includes(kind) && !(kind === 'code' && program)) { sit(sp, kind); return; }
  let d = BAG.find(x => x.id === profile.drone) ?? WHOOP;
  // a 65 mm whoop cannot hold position in outdoor wind: outside, the Pebble flies instead (the bag choice is kept for indoors)
  if (outdoor && d.id === 'whoop') { d = BAG.find(x => x.id === 'pebble') ?? d; say('Outside the whoop is too light for the wind, so you fly the Pebble.', 5); }
  const feet = walker.feet.clone(); let yaw = walker.yaw; const xr = hasXR(), cp = kind === 'code' ? sp!.code![0] : null, from = (program?.from ?? 0) / 100, seat = { feet: walker.feet.clone(), yaw: walker.yaw };
  const pad = cp ? { x: cp.x - Math.sin(cp.yaw!) * from, z: cp.z - Math.cos(cp.yaw!) * from, yaw: cp.yaw } : sp?.pad;       // a program always starts from its own place
  if (sp && pad) {     // stand behind the start; with a wall close behind, everything moves forward a little
    yaw = pad.yaw ?? sp.spawn.yaw ?? 0; const y = bld.source === 'placeholder' ? floorY(man, sp.floor) : groundAt(pad.x, pad.z, floorY(man, sp.floor)); feet.copy(stance(pad, y, yaw));
  } else {             // where you stand: turn to the first side that has floor for the drone
    const ok = (a: number) => { const f = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)); for (const h of [0.12, 0.4]) if (phys.ray(feet.clone().setY(feet.y + h), f, 1) < 0.95) return false; return Math.abs(phys.groundBelow(feet.clone().addScaledVector(f, 0.68).setY(feet.y + 0.5)) - feet.y) < 0.15; }, turns = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.5, -2.5, Math.PI]; yaw += turns.find(t => ok(yaw + t)) ?? 0;
  }
  const near = feet.distanceTo(walker.feet) < 1.2, setup = () => {
    if (!near || xr) placeYou(feet, yaw); else { walker.applyTo(cam); cam.updateMatrixWorld(true); } returnTo = cp ? seat : { feet: feet.clone(), yaw };
    if (!near && !xr) { walker.applyTo(cam); cam.updateMatrixWorld(true); }
    flySpace = sp; flyKind = kind; flyYaw = yaw;
    fm.setDrone(d); phys.setDroneRadius(d.radius);
    const si = d.modes.findIndex(m => m.id === settings.v.startMode); if (si >= 0 && !(phone && settings.v.startMode === 'M')) fm.modeIdx = si;
    droneCam.fov = Math.min(d.vfov, 100); droneCam.updateProjectionMatrix();
    if (droneMesh) scene.remove(droneMesh); droneMesh = buildDrone(d.id === 'whoop' ? 'pip' : d.id);
    if (!xr) feed ??= new THREE.WebGLRenderTarget(phone ? 640 : 960, phone ? 360 : 540, { samples: 2 });
    if (state === 'ui') { uiOn = null; tablet.visible = false; uiCam = null; } if (speech) speech.m.visible = false; promptSprite.visible = arc.visible = arcTarget.visible = wristMesh.visible = false;
    if (document.pointerLockElement) document.exitPointerLock();
    const floor = feet.y; const again = !!cp && seenTake; take = new Takeoff(scene, avatar, { feet: feet.clone(), yaw, drone: droneMesh, eyes: xr ? xrCam : cam, quick: seenTake, vr: xr, feed: feed?.texture ?? null, cue: c => gear.play(c), clear: (a, v, m) => phys.ray(a, v, m), floorAt: (x, z) => { const y = phys.groundBelow(new THREE.Vector3(x, floor + 0.5, z)); return Math.abs(y - floor) < 0.4 ? y : floor; } });
    flyPad.copy(take.spot).setY(take.spot.y + 0.01); if (cp) flyPad.set(pad!.x, flyPad.y, pad!.z); startMission(); setDark(false); landMat.visible = false; if (mission?.dark) mission.group.visible = false;      // the lights go out, and the people appear, when the goggles are on
    if (crowd) { const j = jobAt(sp), c = crowd.coach; if (j?.kind === kind) { ring(j.bell); called = profile.day; line = null; } if (j?.kind === kind || c.out && c.p.at.distanceTo(feet) < 9) { const q = beside(feet, yaw); if (q) crowd.coachAt(q, feet.y); else crowd.coachHide(); } }
    state = 'takeoff'; takeAge = 0; menuOpen = false; seenTake = true; profile.flights++; saveProfile(profile); hud.clearRect(0, 0, hudEl.width, hudEl.height);
    if (again) take.skip();      // trying a program again and again: straight to the flight
  };
  if (near && !xr) setup(); else await fade(setup);
}
/** The goggles are on: from here you see what the drone sees. */
function linkUp() {
  crowd?.settle(flySpace?.kind === 'room' ? flySpace.id : null); { const j = jobAt(flySpace); if (j && j.kind === flyKind && briefed !== profile.day) { briefed = profile.day; tell(j.brief); } }
  state = 'fly'; link = 0; if (mission) mission.group.visible = true; setDark(flyKind === 'rescue'); if (droneMesh) droneMesh.visible = false;
  landMat.visible = !outdoor && (flyKind === 'learn' || flyKind === 'rescue'); landMat.position.copy(flyPad).setY(flyPad.y + 0.002);
  if (hasXR()) { rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true); center = 2; }
}
const skipTake = () => { if (state === 'takeoff' && takeAge > 0.3) take!.skip(); };
/** One frame of taking the drone out. */
function takeoffStep(dt: number, xr: boolean) {
  const t = take!; takeAge += dt; if (xr ? vrPressed('A') || vrPressed('B') || vrPressed('X') || vrPressed('Y') : input.source !== 'keyboard' && (['arm', 'rth', 'mode', 'menu', 'view'] as const).some(b => input.justPressed(b))) skipTake();
  t.update(dt);
  if (xr) { fadeSphere.material.opacity = Math.max(fadeT, smooth(t.goggles)); renderer.render(scene, xrCam); if (t.done) linkUp(); return; }
  const a = innerWidth / innerHeight; hud.clearRect(0, 0, hudEl.width, hudEl.height);
  if (t.t > 5 && feed) { updateDroneCam(false); droneCam.aspect = 16 / 9; droneCam.updateProjectionMatrix(); const v = droneMesh!.visible; droneMesh!.visible = false; renderer.setRenderTarget(feed); renderer.render(scene, droneCam); renderer.setRenderTarget(null); droneMesh!.visible = v; }
  if (phone) { if (takeAge > 0.6 && !t.done) drawPhoneSkip(hud, hudEl.width, hudEl.height, hudEl.width / innerWidth, Math.min(1, (takeAge - 0.6) * 3)); } else if (takeAge > 0.6 && !t.done) { const u = hudEl.height / 1080; hud.save(); hud.scale(u, u); hud.globalAlpha = Math.min(1, (takeAge - 0.6) * 3); hud.font = '500 26px Rubik, "Space Grotesk", sans-serif'; hud.textAlign = 'right'; hud.textBaseline = 'alphabetic'; const x = hudEl.width / u - 40, y = 1036, w = hud.measureText('Any key to skip').width; hud.fillStyle = 'rgba(20,22,27,.9)'; hud.beginPath(); hud.roundRect(x - w - 22, y - 34, w + 44, 52, 10); hud.fill(); hud.fillStyle = '#fff'; hud.fillText('Any key to skip', x, y); hud.restore(); }
  const c = t.camera; if (c.aspect !== a) { c.aspect = a; c.updateProjectionMatrix(); } renderer.render(scene, c); if (t.done) linkUp();
}
/** How far the lesson can go to the left and to the right of its first ball without coming near a wall. */
function sideRoom(start: THREE.Vector3, yaw: number): [number, number] {
  const o = start.clone().setY(flyPad.y + 1.3).add(tmp.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(2.4)), r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), free = (k: number) => Math.min(1.1, Math.max(0.5, phys.ray(o, r.clone().multiplyScalar(k), 2.4) - 0.6));
  return [free(-1), free(1)];
}
function startMission() {
  dropPhoto(); coach.begin(); jobWon = false; if (crowd) crowd.scared = 0;
  if (mission) { mission.dispose(); mission = null; }
  resetOnPad();
  const sp = flySpace, kind = flyKind; got = null; setDark(kind === 'rescue'); if (!sp || !kind) return;
  // indoors a height is above the floor; outdoors it is above the ground under the ring
  const fy = floorY(man, sp.floor), gy = (x: number, z: number) => outdoor ? groundAt(x, z, fy) : fy, start = flyPad.clone().setY(flyPad.y + 0.6), at = (q: { x: number; z: number; h?: number }) => new THREE.Vector3(q.x, gy(q.x, q.z) + (q.h ?? 0), q.z);
  mission = kind === 'code' ? new CodeMission(program!.level, program!.stmts, program!.text, sp.id, flyPad.clone().setY(fy), flyYaw, program!.from, (p, d) => phys.ray(p, d, 20))
    : kind === 'lasers' ? new LasersMission(sp.lasers!.map(at), sp.id, start, fy)
    : kind === 'trivia' ? new TriviaMission(sp.trivia!.map(at), sp.id, start, fy)
      : kind === 'rescue' ? new RescueMission(sp.rescue!.map(q => ({ at: at(q), yaw: q.yaw ?? 0 })), sp.id, start, (a, b) => { const d = b.clone().sub(a), l = d.length(); return phys.ray(a, d.normalize(), l) > l - 0.35; })
        : kind === 'learn' ? new LearnMission(sp.learn!.map(at), sp.id, start, flyYaw, fy, how, sideRoom(start, flyYaw))
          : kind === 'shot' ? new ShotMission(at(sp.shot![0]), sp.id, buildDrone('pip'))
            : kind === 'delivery' ? new DeliveryMission(sp.delivery!.map(id => spaceById(man, id)!).map(s => ({ name: s.name, at: new THREE.Vector3(s.pad!.x, floorY(man, s.floor), s.pad!.z) })), sp.id, (from, i) => guide.route(from.clone().setY(fy), sp.floor, spaceById(man, sp.delivery![i])!))
            : kind === 'sort' || kind === 'build' ? new (kind === 'sort' ? SortMission : BuildMission)(sp[kind]!.map(at), sp.id, fy, (x, y, z) => phys.groundBelow(tmp.set(x, y, z), 0.05))
        : new RingsMission(sp.rings!.map(r => ({ pos: at(r), r: r.r ?? profile.ringSize / 200 })), sp.id, start, outdoor ? gy : fy);
  mission.onDone = (ok, score, text, lower) => { if (ok) rate(sp, kind, score); record(sp, kind, ok, score, text, lower); };
  if (mission instanceof CodeMission) mission.ended = r => { code.back(r); record(sp, 'code', r.ok && code.solved === LEVELS.length, code.solved, `${code.solved} programs`, false); };
  scene.add(mission.group); mission.setup(env as never); gimbal = mission.tilt;
}
/** Stars of the run that just ended, and what the next one takes. */
let got: { stars: number; next: string | null } | null = null;
function rate(sp: Space, kind: Kind, score: number) {
  const r = mission instanceof RingsMission ? { score, course: mission.length, ring: profile.ringSize } : { score, crashes: mission instanceof LearnMission ? mission.crashes : 0 }, n = starsFor(kind, r); if (n === null) return;
  got = { stars: n, next: nextStar(kind, r) }; const c = profile.courses[courseKey(sp, kind)] ??= { runs: 0, completed: 0, best: null }; c.stars = Math.max(c.stars ?? 0, n);
}
/** What to fly after this: something new in the same room, or else in another one. */
function upNext(): { s: Space; k: Kind } | null {
  if (!flySpace || !bld.mapped || flyKind === 'code') return null; { const j = job(); if (jobWon && j) return { s: spaceById(man, j.room)!, k: j.kind }; } const s = flySpace, k = kindsOf(s).find(k => k !== flyKind && !passed(s, k)); if (k) return { s, k };
  const o = goals().find(q => q.id !== s.id && !!kindOf(q) && !passed(q, kindOf(q)!)); return o ? { s: o, k: kindOf(o)! } : null;
}
function goNext() {
  const n = upNext(); if (!n) return; if (n.s === flySpace) { switchTo(n.k); return; }
  guide.aim(n.s); if (phone) { void exitFly(() => void enterFly(n.s, n.k)); return; } void exitFly().then(() => job() || say(`Next: ${KINDS[n.k].name}, ${n.s.name}, floor ${n.s.floor}. Follow the arrows.`, 8));
}
/** Another mission of the room you fly in. */
function switchTo(to: Kind) {
  const s = flySpace!; profile.pick[s.id] = to; saveProfile(profile); menuOpen = false;
  if (SEATED.includes(to)) void exitFly(() => { program = null; sit(s, to); }); else if (flyKind === 'code') void exitFly(() => { program = null; void enterFly(s, to); }); else { flyKind = to; startMission(); landMat.visible = !outdoor && (to === 'learn' || to === 'rescue'); }
}
/** Keep the result of a run. */
function record(sp: Space, kind: Kind, ok: boolean, score: number, text: string, lower: boolean) {
  const rows = mission?.result?.rows, j = job(), n = crowd?.scared ?? 0, halls = !!crowd && (sp.kind === 'hall' || kind === 'delivery'); if (rows && halls && (ok || n)) rows.push(['People scared', n ? String(n) : 'nobody']);
  if (ok && j && kind === j.kind && (sp.id === j.room || kind === 'learn')) { profile.day++; jobWon = true; const d = rows?.findIndex(r => r[0] === 'Drone') ?? -1; if (d >= 0) rows!.splice(d, 1); rows?.push(['You are now', j.rank], [COACH_NAME, halls && n ? NEAR_PEOPLE : j.did]); line = null; }
  const c = profile.courses[courseKey(sp, kind)] ??= { runs: 0, completed: 0, best: null }; c.runs++;
  if (ok) { delete profile.pick[sp.id]; c.completed++; if (c.best === null || (lower ? score < c.best : score > c.best)) { c.best = score; c.text = text; } }
  if (kind === 'rings') { const r = profile.rings; r.runs++; if (ok) { r.completed++; r.last = score; if (r.best === null || score < r.best) r.best = score; } }
  saveProfile(profile);
}
/** The camera under the drone, as a small picture at the bottom right. */
const bellyCam = new THREE.PerspectiveCamera(78, 1, 0.02, 30);
function bellyView(w: number, h: number, rt?: THREE.WebGLRenderTarget) {
  const s = Math.round(h * 0.3), x = Math.round(w - s - h * 0.03), y = Math.round(h * 0.03), b = Math.max(2, Math.round(h * 0.004)), bg = scene.background;
  bellyCam.position.copy(fm.pos); bellyCam.position.y -= 0.03; bellyCam.rotation.set(-Math.PI / 2, -fm.heading() * Math.PI / 180, 0, 'YXZ');
  const area = (x0: number, y0: number, a: number) => { if (rt) { rt.viewport.set(x0, y0, a, a); rt.scissor.set(x0, y0, a, a); rt.scissorTest = true; renderer.setRenderTarget(rt); } else { renderer.setViewport(x0, y0, a, a); renderer.setScissor(x0, y0, a, a); renderer.setScissorTest(true); } };
  const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha(); renderer.setClearColor(0x3fd0ff, 1); area(x - b, y - b, s + 2 * b); renderer.clear(); renderer.setClearColor(old, oa);
  area(x, y, s); renderer.render(scene, bellyCam); scene.background = bg;
  if (rt) { rt.viewport.set(0, 0, rt.width, rt.height); rt.scissor.set(0, 0, rt.width, rt.height); rt.scissorTest = false; } else { renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); }
}
const env: RoomEnv = { fm, cam: droneCam, how: k => how(k) };
/** The impressive shot keeps its best picture and shows it next to the result, to save (PC only: in VR there is no page to show it on). */
const photo = document.createElement('canvas'); let photoCard: HTMLAnchorElement | null = null;
function dropPhoto() { photoCard?.remove(); photoCard = null; }
function photoStep() {
  const m = mission; if (!(m instanceof ShotMission)) return;
  if (m.snap) { const w = canvas.width, h = canvas.height; photo.width = 1280; photo.height = Math.round(1280 * h / w); photo.getContext('2d')!.drawImage(canvas, 0, 0, photo.width, photo.height); }
  if (m.done && m.result?.success && !photoCard && photo.width === 1280) {
    const a = photoCard = document.createElement('a'); a.id = 'photo'; a.download = 'my-drone-shot.jpg'; a.href = photo.toDataURL('image/jpeg', 0.9);
    a.style.cssText = 'position:fixed;right:2vw;top:50%;transform:translateY(-50%) rotate(2deg);width:min(25vw,420px);background:#fff;padding:10px 10px 12px;border-radius:4px;box-shadow:0 12px 40px rgba(0,0,0,.5);color:#14202a;font:600 15px "Space Grotesk",system-ui,sans-serif;text-align:center;text-decoration:none;z-index:5';
    const i = new Image(); i.src = a.href; i.alt = 'Your best picture'; i.style.cssText = 'width:100%;display:block;margin-bottom:8px'; a.append(i, 'Your best picture · click to save'); if (!phone) document.body.append(a);
  }
}
/** The same on a phone: which thumb, and where to. */
const touchHow = (k: string) => { const m1 = settings.v.stickMode === 1, right = /roll/.test(k) || (/pitch/.test(k) ? !m1 : /throttle/.test(k) && m1), way = { Up: 'up', Fwd: 'up', Down: 'down', Back: 'down', Left: 'to the left', Right: 'to the right' }[/Up|Fwd|Down|Back|Left|Right/.exec(k)![0]]; return `Slide your ${right ? 'right' : 'left'} thumb ${way}`; };
/** What to press, on the controller you hold. */
const how: How = k => {
  if (input.source === 'touch') return k === 'arm' ? 'Press Land' : touchHow(k);
  if (k === 'arm') return input.source === 'keyboard' ? 'Press Enter' : 'Press A';
  if (input.source === 'keyboard') return `Hold ${keyName((ctlStore.keys ?? DEFAULT_KEYS)[k])}`;
  const m1 = settings.v.stickMode === 1, [side, dir] = ({ throttleUp: [m1, 'up'], throttleDown: [m1, 'down'], yawLeft: [false, 'left'], yawRight: [false, 'right'], pitchFwd: [!m1, 'up'], pitchBack: [!m1, 'down'], rollLeft: [true, 'left'], rollRight: [true, 'right'] } as Record<string, [boolean, string]>)[k];
  return `Push the ${side ? 'right' : 'left'} stick ${dir}`;
};
/** Lights out for the rescue; the lamps for the few things that are not part of the school go off with them. */
const SKY = new THREE.Color(0x05070a); let day: { bg: THREE.Scene['background']; hemi: number; sun: number } | null = null;
function setDark(on: boolean) {
  if (on === !!day) return; dark.set(on);
  if (on) { day = { bg: scene.background, hemi: hemi.intensity, sun: sun.intensity }; scene.background = SKY; hemi.intensity *= 0.03; sun.intensity = 0; }
  else if (day) { scene.background = day.bg; hemi.intensity = day.hemi; sun.intensity = day.sun; day = null; }
}
function resetOnPad() {
  const p = flyPad.clone().setY(flyPad.y + fm.drone.radius + 0.03);
  phys.placeDrone(p); fm.reset(p, flyYaw); fm.home.copy(p); fm.battery = 1; gimbal = mission?.tilt ?? 0; crashT = downT = shake = lean.p = lean.r = 0; menuOpen = false; acc = 0; fm.wind.set(0, 0, 0); autoRth = false;
}
const backToCode = () => { const sp = flySpace!; void exitFly(() => { program = null; sit(sp, 'code'); }); };
async function exitFly(then?: () => void) {
  if (state !== 'fly') return; const done = () => {
    dropPhoto();
    if (mission) { mission.dispose(); mission = null; } setDark(false); landMat.visible = false;
    take?.dispose(); take = null; if (droneMesh) droneMesh.visible = false;
    profile.secondsFlown += flewThisRun; flewThisRun = 0; saveProfile(profile);
    sound.update(0, false); gear.play('off');
    phys.placeDrone(new THREE.Vector3(0, -50, 0));
    state = 'walk'; hud.clearRect(0, 0, hudEl.width, hudEl.height);
    if (returnTo) placeYou(returnTo.feet, returnTo.yaw);
    drawKiosks(); if (jobWon) { jobWon = false; callJob(); } else if (!guide.target) aimNext();
    if (then) then(); else { program = null; if (!hasXR()) { offT = 0; lockMouse(); } }
  };
  if (hasXR()) await fade(done); else done();      // PC: you lift the goggles, and there is the room again
}
interface MenuItem { label: string; act: () => void; }
function menuItems(): MenuItem[] {
  const it: MenuItem[] = [];
  if (fm.phase !== 'crashed') it.push({ label: 'Resume', act: () => { menuOpen = false; } });
  if (flyKind === 'code') it.push({ label: 'Back to the code', act: () => { menuOpen = false; backToCode(); } }); else it.push({ label: 'Back to the start', act: () => { resetOnPad(); } });
  if (mission) it.push({ label: flyKind === 'code' ? 'Run the program again' : 'Restart the mission', act: () => { startMission(); } });
  if (mission?.kind === 'rings' && flySpace?.rings?.every(r => !r.r)) it.push({ label: `Ring size: ${profile.ringSize} cm`, act: () => { profile.ringSize = RING_SIZES[(RING_SIZES.indexOf(profile.ringSize) + 1) % RING_SIZES.length]; saveProfile(profile); startMission(); menuOpen = true; } });
  if (flySpace && kindsOf(flySpace).length > 1) { const s = flySpace, l = kindsOf(s), to = l[(l.indexOf(flyKind!) + 1) % l.length]; it.push({ label: `Switch to: ${KINDS[to].name}`, act: () => switchTo(to) }); }
  if (phone) it.push({ label: `Speed: ${fm.mode.name}`, act: () => { fm.modeIdx = fm.mode.id === 'N' ? Math.max(0, fm.drone.modes.findIndex(m => m.id === 'S')) : 0; } }, { label: 'All missions', act: () => { menuOpen = false; void exitFly(() => phone.open()); } });
  it.push({ label: phone ? 'Walk around' : 'Back to walking', act: () => { menuOpen = false; void exitFly(); } });
  return it;
}
function menuModel(): Menu | null {
  if (!menuOpen) return null; const pad = input.source !== 'keyboard';
  return { title: fm.phase === 'crashed' ? 'CRASHED' : 'PAUSED', items: menuItems().map(i => i.label), sel: menuSel, hint: pad ? 'stick: choose  ·  A: select  ·  B: close' : '↑ ↓ choose  ·  Enter select  ·  Esc close' };
}
const menuAt = (e: MouseEvent) => { const fx = e.clientX / innerWidth, fy = e.clientY / innerHeight; return flyMenuRects.findIndex(m => fx >= m.x && fx <= m.x + m.w && fy >= m.y && fy <= m.y + m.h); };

/* ---------- outdoor flight: wind, fence, height limit (the city's rules, sized for a school yard) ---------- */
let windT = 0, autoRth = false; const windDir = new THREE.Vector3(), turb = new THREE.Vector3();
function outdoorWind(dt: number, ground: number) {
  const o = man.outdoor!, from = THREE.MathUtils.degToRad(o.windFrom ?? 270);
  windDir.set(-Math.sin(from), 0, Math.cos(from));                  // blows FROM that bearing: from the west (270) pushes east (+X)
  windT += dt;
  const mean = o.wind ?? 3, gust = mean * (1 + 0.38 * Math.sin(windT * 0.21) + 0.2 * Math.sin(windT * 0.83 + 1.3) + 0.14 * Math.sin(windT * 2.3 + 0.7));
  // calm near the ground and in the lee of the school, full strength above the roof line
  const agl = fm.pos.y - ground, belowRoof = outdoor!.onScan(fm.pos.x, fm.pos.z) && fm.pos.y < bld.bounds.max.y - 2;
  const shelter = THREE.MathUtils.clamp(agl / 12, 0.25, 1) * (belowRoof ? 0.6 : 1);
  const k = gust * shelter * settings.v.wind;
  fm.wind.copy(windDir).multiplyScalar(k).add(turb.set(Math.sin(windT * 1.7) * 0.6, Math.sin(windT * 1.3 + 2) * 0.35, Math.sin(windT * 2.1 + 4) * 0.6).multiplyScalar(k * 0.25));
}
function geofence() {
  const [x0, z0, x1, z1] = man.outdoor!.fence, m = 3, look = 0.6, px = fm.pos.x + fm.vel.x * look, pz = fm.pos.z + fm.vel.z * look;
  if ((px < x0 + m && fm.vel.x < 0) || (px > x1 - m && fm.vel.x > 0)) { fm.vel.x *= -0.2; warnOnce('BOUNDARY'); }
  if ((pz < z0 + m && fm.vel.z < 0) || (pz > z1 - m && fm.vel.z > 0)) { fm.vel.z *= -0.2; warnOnce('BOUNDARY'); }
  if (fm.pos.y - fm.home.y >= (man.outdoor!.maxAlt ?? 40) && fm.vel.y > 0) { fm.vel.y = 0; warnOnce('ALTITUDE LIMIT'); }
}
const warnOnce = (w: string) => { if (!warnings.includes(w)) warnings.push(w); };

function flyStep(dt: number) {
  input.manualMode = fm.manual; link += dt; if (link < 1 && !mission?.done && !menuOpen && !input.justPressed('menu')) return;
  const auto = mission instanceof CodeMission ? mission : null;
  if (mission?.done) {
    menuOpen = false; const early = fm.phase === 'crashed' && downT < CARD_AFTER;      // no card yet: a key you still hold must not skip it
    if (!early && input.justPressed('arm')) { if (auto) backToCode(); else startMission(); return; }
    if (!early && (input.justPressed('rth') || input.justPressed('menu'))) { void exitFly(); return; }
    if (input.justPressed('view') && mission.result?.success && !auto) { goNext(); return; }
  } else if (menuOpen || input.justPressed('menu')) {
    if (input.justPressed('menu') && !menuOpen) { menuOpen = true; menuSel = 0; }
    else if (input.justPressed('menu') || (input.justPressed('rth') && fm.phase !== 'crashed')) menuOpen = false;
    else { const it = menuItems(); if (input.nav) menuSel = (menuSel + input.nav + it.length) % it.length; if (input.justPressed('arm')) it[Math.min(menuSel, it.length - 1)].act(); }
    sound.update(0, false); return;
  } else if (input.justPressed('arm')) {
    if (auto) { backToCode(); return; }
    if (fm.phase === 'crashed') resetOnPad(); else if (fm.phase === 'landed') fm.arm(); else if (!fm.manual) fm.phase = fm.phase === 'landing' ? 'flying' : 'landing';
  }
  // B: outdoors in an assisted mode it is return-to-home (like the city); indoors, or in manual, it opens the menu
  if (input.justPressed('rth') && !mission?.done) {
    if (outdoor && !fm.manual && fm.armed) fm.phase = fm.phase === 'rth' ? 'flying' : 'rth'; else { menuOpen = true; menuSel = 0; }
  }
  if (input.justPressed('mode') && !auto) fm.cycleMode();
  if (input.justPressed('recenter') && hasXR()) goggles.recenter(xrHead);
  const tilt = (input.isHeld('tiltUp') ? 1 : 0) - (input.isHeld('tiltDown') ? 1 : 0);
  if (fm.manual) fm.camTilt = THREE.MathUtils.clamp(fm.camTilt + tilt * 30 * dt, 0, 50); else gimbal = THREE.MathUtils.clamp(gimbal + tilt * 30 * dt, -90, 20);

  const p0 = phys.drone.translation(); fm.pos.set(p0.x, p0.y, p0.z);
  const ground = phys.groundBelow(fm.pos, 0.05), onGround = fm.pos.y - ground < fm.drone.radius + 0.06;
  warnings = [];
  if (outdoor) outdoorWind(dt, ground);
  const wasCrashed = fm.phase === 'crashed'; downT = wasCrashed ? downT + dt : 0; let hit = 0;
  if (wasCrashed && !mission?.done) { crashT += dt; if (crashT > 1.2 && !menuOpen) { menuOpen = true; menuSel = 0; } } else crashT = 0;
  const s = auto ? auto.pilot(dt, env) : input.sticks; acc += dt; let n = 0;
  while (acc >= STEP && n++ < 10) {
    acc -= STEP;
    const p = phys.drone.translation(); fm.pos.set(p.x, p.y, p.z);
    fm.step(STEP, s, ground, onGround);
    if (outdoor && fm.armed) geofence();
    before.copy(fm.vel); phys.drone.setLinvel(fm.vel, true); phys.world.step();
    const lv = phys.drone.linvel(); after.set(lv.x, lv.y, lv.z);
    // whoops bounce off walls; only a hard hit is a crash (indoor thresholds are a bit higher than in the city)
    // (outdoors the city's thresholds: bigger, faster drones)
    const dv = tmp.subVectors(before, after).length(); if (fm.armed && fm.phase !== 'takeoff' && fm.phase !== 'landing') hit = Math.max(hit, dv);
    if (fm.armed && fm.phase !== 'takeoff' && dv > (outdoor ? (fm.manual ? 5 : 3.5) : (fm.manual ? 6 : 4))) fm.crash();
    fm.vel.copy(after);
  }
  const p1 = phys.drone.translation(); fm.pos.set(p1.x, p1.y, p1.z);
  if (fm.armed) flewThisRun += dt;
  // a touch you hear, see and feel, as hard as the hit was
  bumpT -= dt; shake *= Math.exp(-dt * 7);
  if (hit > 0.35 && bumpT <= 0 && fm.armed) { const k = Math.min(1, hit / 3); bumpT = 0.3; shake = Math.max(shake, 0.25 + 0.75 * k); sound.bump(k); input.buzz(0.2 + 0.6 * k, 60 + 90 * k); }
  if (!phone) coach.update(dt, input.sticks, input.source, !auto && !mission?.done && fm.armed && !fm.manual);
  if (fm.pos.y < -10) { fm.crash(); resetOnPad(); }

  const wasDone = !!mission?.done; env.drop = input.justPressed('view');
  if (mission && !mission.done) { if (!wasCrashed && fm.phase === 'crashed') mission.onCrash(env as never); else mission.update(dt, env as never); }
  if (!wasCrashed && fm.phase === 'crashed') { shake = 1; sound.crash(); input.buzz(1, 300); profile.crashes++; profile.lastCrash = new Date().toISOString(); saveProfile(profile); }
  if (mission) { for (const e of mission.events.splice(0)) { if (e === 'hit') { sound.fail(); input.buzz(1, 250); } else if (e === 'ping') input.buzz(0.15, 30); else { sound.chime(); input.buzz(0.5, 70); } } if (mission.done && !wasDone) { if (mission.result?.success) sound.success(); else sound.fail(); } }
  if (fm.battery < 0.2 && fm.armed) warnings.push('LOW BATTERY');
  if (outdoor && fm.battery < 0.15 && fm.armed && !fm.manual && !autoRth && fm.phase === 'flying') { fm.phase = 'rth'; autoRth = true; }
  if (fm.phase === 'rth') warnings.push('RETURNING HOME');
  if (fm.phase === 'crashed') warnings.push('SIGNAL LOST');
  sound.lowBattery(fm.armed ? (fm.battery < 0.1 ? 'critical' : fm.battery < 0.2 ? 'low' : null) : null);
  const key = input.source === 'keyboard' ? 'Enter' : 'A';
  banner = mission?.done ? null : auto ? auto.hint() : fm.phase === 'landed' ? `${key}: ${fm.manual ? 'Arm the motors' : 'Take off'}` : fm.phase === 'crashed' ? `${key}: Start again` : fm.phase === 'landing' ? `${key}: Stop the landing` : mission?.hint(env) ?? null;
  if (input.source === 'touch' && !mission?.done && fm.phase !== 'flying') banner = fm.phase === 'landed' ? 'Press Take off' : null;      // the button itself says the rest
  sound.update(fm.throttleOut, fm.armed, fm.drone.id, fm.vel.length(), fm.washing);
}
/** Seconds between a crash and the card that tells you about it: first you see that you fell. */
const CARD_AFTER = 0.9;
const X = new THREE.Vector3(1, 0, 0), tq = new THREE.Quaternion(), te = new THREE.Euler();
function updateDroneCam(mesh = true) {
  droneCam.position.copy(fm.pos);
  if (fm.manual) droneCam.quaternion.copy(fm.quat).multiply(tq.setFromAxisAngle(X, THREE.MathUtils.degToRad(fm.camTilt)));
  else {
    // the camera sits on the drone: it leans a part of the way. Half of it on the goggles screen of a headset, none if you asked for calm pictures
    const c = stillPic.matches ? 0 : hasXR() ? 0.5 : 1, on = fm.phase === 'crashed' ? 0 : c; lean.p = fm.tiltP * 0.26 * on; lean.r = fm.tiltR * 0.4 * on;
    droneCam.quaternion.setFromEuler(te.set(THREE.MathUtils.degToRad(gimbal) + lean.p, fm.yaw, lean.r, 'YXZ'));
  }
  if (shake > 0.01 && !stillPic.matches) { const t = performance.now() / 1000, a = shake * (hasXR() ? 0.012 : 0.028); droneCam.quaternion.multiply(tq.setFromEuler(te.set(Math.sin(t * 71) * a * 0.7, Math.sin(t * 53 + 1) * a * 0.5, Math.sin(t * 61 + 2) * a, 'YXZ'))); }
  if (mesh && droneMesh) { droneMesh.position.copy(fm.pos); droneMesh.quaternion.copy(fm.quat); }
}
function hudState(): HudState {
  const e = new THREE.Euler().setFromQuaternion(droneCam.quaternion, 'YXZ'), pxPerRad = 540 / Math.tan(THREE.MathUtils.degToRad(droneCam.fov / 2));
  let target: NonNullable<HudState['extras']>['target'] = null; const t = mission?.target() ?? null;
  if (t) { const v = t.clone().project(droneCam), behind = v.z > 1, x = behind ? -v.x : v.x, y = behind ? -v.y : v.y, k = behind ? 3 / Math.max(Math.abs(x), Math.abs(y), 0.001) : 1; target = { x: x * k * 0.5 + 0.5, y: -y * k * 0.5 + 0.5, on: !behind && Math.abs(x) <= 1 && Math.abs(y) <= 1, dist: t.distanceTo(fm.pos) }; }
  const key = input.source === 'keyboard' ? 'Enter' : 'A', back = input.source === 'keyboard' ? 'Esc' : 'B', res = fm.phase === 'crashed' && downT < CARD_AFTER ? null : mission?.result ?? null, nx = res?.success ? upNext() : null;
  return {
    hs: fm.speedH(), vs: fm.vel.y, alt: fm.pos.y - fm.home.y, agl: Math.max(0, fm.pos.y - phys.groundBelow(fm.pos, 0.05) - fm.drone.radius), home: Math.hypot(fm.pos.x - fm.home.x, fm.pos.z - fm.home.z),
    heading: fm.heading(), battery: fm.battery, flightTime: fm.flightTime, mode: fm.mode.id, modeName: fm.mode.name, manual: fm.manual, phase: fm.phase,
    roll: e.z, pitch: fm.manual ? e.x * pxPerRad / 600 : 0, drone: fm.drone.name,
    input: input.source === 'quest' ? 'Quest controllers' : input.source === 'gamepad' ? 'Gamepad' : 'Keyboard',
    warnings, banner, wind: fm.wind.length(), signal: fm.phase === 'crashed' ? 0.12 : outdoor ? THREE.MathUtils.clamp(1 - Math.hypot(fm.pos.x - fm.home.x, fm.pos.z - fm.home.z) / 400, 0.3, 1) : 1, camTilt: fm.manual ? fm.camTilt : gimbal,
    extras: { objective: mission ? mission.objective(env as never) : { title: flySpace?.freeFly ? 'FREE FLY' : 'FLY', detail: outdoor ? `${flySpace?.name ?? 'School grounds'} · ${input.source === 'keyboard' ? 'H' : 'B'}: return home · ${input.source === 'keyboard' ? 'Esc' : 'Start'}: menu` : `${flySpace?.name ?? 'Free flight'} · Esc / B: menu` }, target, flash: 0, result: res, resultKey: `${key}  ${flyKind === 'code' ? 'back to the code' : 'fly again'}    ·    ${nx ? `${input.source === 'keyboard' ? 'V' : 'Y'}  next: ${KINDS[nx.k].name}    ·    ` : ''}${back}  back to walking` },
    menu: menuModel(), voltage: fm.voltage, cellV: fm.cellV, fps: settings.v.fps ? fpsAvg : null
  };
}

/** What only the new flight screen shows: the start-up checks, your own pilot in the picture, and the steps of the mission. */
const eyeAt = new THREE.Vector3(), eyeTo = new THREE.Vector3();
function flyExtras(s: HudState): FlyExtras {
  let you: FlyExtras['you'] = null;
  if (take && !dark.on) { avatar.eye(eyeAt); eyeAt.y += 0.24; const d = eyeTo.copy(eyeAt).sub(fm.pos), far = d.length(); if (far > 0.5 && phys.ray(fm.pos, d.normalize(), far) >= far) { const v = eyeAt.clone().project(droneCam); if (v.z < 1 && Math.abs(v.x) < 0.96 && Math.abs(v.y) < 0.92) you = { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5 }; } }
  const n = /(\d+) \/ (\d+)/.exec(s.extras?.objective?.title ?? ''), found = /FOUND/.test(s.extras?.objective?.title ?? '');
  return { boot: link, you, steps: n && s.extras?.objective?.progress === undefined ? { done: +n[1] - (found ? 0 : 1), total: +n[2] } : null, corner: !!mission?.down && !mission.done, coach: coach.view(ctlStore.keys ?? DEFAULT_KEYS, settings.v.stickMode), stars: got, about: flySpace && flyKind ? { picture: picture(flyKind, flySpace.id), name: KINDS[flyKind].name, room: flySpace.name.replace(/ \(home\)/, ''), goal: KINDS[flyKind].goal, best: bestOf(flySpace, flyKind) } : null };
}

/* ---------- frame ---------- */
let last = performance.now(), fpsAvg = 60, frames = 0, boardTick = 0, hudTick = 0;
/** Steps, doors and the air of the place you are in. */
function soundStep(dt: number) {
  const you = youPos(), flying = state !== 'walk' && state !== 'ui', kind = bld.mapped ? currentSpace()?.kind : 'yard';
  air.update(dt, { x: you.x, y: you.y, z: you.z, place: outdoor ? 'out' : kind === 'room' ? 'room' : 'hall', walking: state === 'walk', flying });
  for (const d of doors?.list ?? []) { if ((heard.get(d) ?? 0) !== d.want) { heard.set(d, d.want); air.door(d.want > 0, d.center.distanceTo(you)); } }
}
/** What nobody can see from here is not drawn: the workbench and the screens of the other floor. */
function thin(now = false) {
  if (!now && frames % 12) return; const y = state === 'fly' ? fm.pos.y : youPos().y, near = (o: THREE.Object3D) => Math.abs(o.position.y - y) < 2.4;
  for (const { k } of kiosks) k.group.visible = near(k.group); for (const { b } of roomBoards) b.mesh.visible = Math.abs(b.mesh.position.y - 1.4 - y) < 2.4;
  if (bench) bench.group.visible = uiOn === 'bench' || Math.abs(bench.group.position.y - 0.7 - y) < 2.4 && bench.group.position.distanceTo(state === 'fly' ? fm.pos : youPos()) < 14;
}
/** The big screen is a large picture to send to the graphics card. In a headset: when something on it changed, a few times a second while you use it, else once a second. */
let boardOld = '', boardAt = 0;
function boardDue(xr: boolean, now: number) {
  if (!xr && !phone) return state === 'ui' || ++boardTick % 60 === 0;
  const live = page === 'controllers' || wizard.step >= 0, k = [state, page, board.hover, floorTab, cardSel, cardRoom].join('|');
  if (k === boardOld && now - boardAt < (phone ? 60000 : state !== 'ui' ? 1000 : live ? 100 : 250)) return false;
  boardOld = k; boardAt = now; return true;
}
/** One mistake in one frame must not end the game: three.js asks for the next headset frame only after this one went well. */
let lastError = '';
function frame() {
  try { drawFrame(); } catch (e) {
    const t = `${(e as Error).message ?? e}`; if (t !== lastError) { lastError = t; console.error(e); say(`Something went wrong: ${t.slice(0, 80)}`, 8); } trace.alive(`error "${t.slice(0, 120)}"`);
    renderer.setRenderTarget(null); renderer.xr.enabled = true;
  }
}
canvas.addEventListener('webglcontextlost', () => { trace.fail('the graphics stopped'); warn('The graphics of this device stopped. Reload the page to go on.'); $('menu').hidden = false; void renderer.xr.getSession()?.end().catch(() => {}); });
// in a headset, no new picture for 3 s while you look at it: that is a freeze, write it down
if (headset) setInterval(() => { const s = renderer.xr.getSession(); if (!hasXR() || s?.visibilityState !== 'visible' || performance.now() - last < 3000) return; const t = trace.fail('the picture stood still for 3 s'); if (t) warn(`The simulator stopped by itself (${t}). Take a picture of this line.`); $('menu').hidden = false; }, 1000);
let traceAt = 0;
function traceStep(now: number, xr: boolean) {
  if (!lite || now - traceAt < 1000) return; traceAt = now;
  if (state !== 'boot') trace.step(`${xr ? 'in VR' : 'on the page'}, ${state === 'ui' ? `screen ${uiOn}` : state}`);
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  trace.alive([currentSpace()?.name, `${Math.round(fpsAvg)} frames a second`, `${renderer.info.memory.textures} pictures`, m && `${Math.round(m.usedJSHeapSize / 1e6)} MB`, lastError && `error "${lastError.slice(0, 80)}"`].filter(Boolean).join(', '));
}
function drawFrame() {
  frames++;
  const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; if (raw > 0) fpsAvg = fpsAvg * 0.95 + 0.05 / raw;
  watchFps(raw);
  const xr = hasXR(); thin(); traceStep(now, xr);
  if (xr) {
    readHead(); const pads: typeof input.xrGamepads = {};
    for (const src of renderer.xr.getSession()!.inputSources) { const h = src.handedness; if (src.gamepad && (h === 'left' || h === 'right')) pads[h] = src.gamepad; }
    input.xrGamepads = pads; vrButtons();
  }
  input.update();
  if (state === 'boot' && titleDrone) { titleStep(now, dt); return; }
  if (state === 'boot') { cam.position.set(walker.feet.x, walker.feet.y + 1.62, walker.feet.z); cam.rotation.set(0, walker.yaw + Math.sin(now / 4000) * 0.4, 0, 'YXZ'); renderer.render(scene, cam); return; }

  soundStep(dt); dayStep(dt);
  if (phone && state === 'takeoff') phone.step({ state });
  if (state === 'takeoff') { guide.group.visible = false; doors.update(dt, [youPos()], null); takeoffStep(dt, xr); return; }
  if (state === 'fly') {
    guide.group.visible = false; take?.idle(dt, input.sticks); doors.update(dt, [fm.pos], fm.pos); flyStep(dt);
    if (state !== 'fly') return;
    updateDroneCam(); if (dark.on) dark.lamp(droneCam); if (droneMesh) spinProps(droneMesh, fm.throttleOut, fm.armed, dt);
    if (xr) {
      if (droneCam.aspect !== 16 / 9) { droneCam.aspect = 16 / 9; droneCam.updateProjectionMatrix(); }
      const prev = renderer.getRenderTarget(); renderer.xr.enabled = false; renderer.setRenderTarget(goggles.rt); renderer.render(scene, droneCam); if (mission?.down && !mission.done) bellyView(goggles.rt.width, goggles.rt.height, goggles.rt); renderer.setRenderTarget(prev); renderer.xr.enabled = true;
      if (++hudTick % (headset ? 3 : 2) === 0) { const h = hudState(); drawFlyHud(gogglesCtx, hudW, hudH, h, flyExtras(h)); { const c = caption(); if (c && !h.extras?.result && !h.menu) drawCaption(gogglesCtx, c, hudW / 2, hudH - hudW * 0.12, hudW * 0.5, hudW / 1920); } goggles.hudTex.needsUpdate = true; }
      // the headset's place is one frame old: put the screen in front of you only after your body has moved, or it hangs in the old room
      fadeSphere.material.opacity = center ? 1 : fadeT; renderer.render(goggles.scene, xrCam); if (center && !--center) goggles.recenter(xrHead);
    } else {
      if (droneCam.aspect !== innerWidth / innerHeight) { droneCam.aspect = innerWidth / innerHeight; droneCam.updateProjectionMatrix(); }
      renderer.render(scene, droneCam); photoStep(); if (mission?.down && !mission.done) bellyView(innerWidth, innerHeight); { const h = hudState(); if (phone) { drawPhoneFly(hud, hudEl.width, hudEl.height, hudEl.width / innerWidth, h, flyExtras(h), mission instanceof TriviaMission ? mission.inView(fm.pos, fm.yaw) : null); phoneFly(h.extras?.result ?? null); } else drawFlyHud(hud, hudEl.width, hudEl.height, h, flyExtras(h)); const c = caption(), W = hudEl.width, H = hudEl.height, d = W / innerWidth; if (c && !h.extras?.result && !h.menu) { if (phone) drawCaption(hud, c, W / 2, Math.min(H * 0.36, 128 * d), Math.min(W * 0.92, 470 * d), d * 0.56, true); else { const u = Math.min(W / 1920, H / 1080); drawCaption(hud, c, W / 2, H - 230 * u, 860 * u, u); } } }
    }
    return;
  }

  // walking and screens
  if (doors.update(dt, [youPos()], null)) phys.world.step();
  { const y = youPos(); guide.update(dt, y, floorAt(man, y.y).id, currentSpace(), bld.mapped); }
  if (state === 'walk') { if (xr) vrWalkStep(); else walkStep(dt); }
  else if (state === 'ui') {
    wizard.update(dt, firstPad());
    const back = xr ? vrPressed('B') || vrPressed('Y') : input.source === 'gamepad' && (input.justPressed('rth') || input.justPressed('menu'));
    if (back) { if (wizard.step >= 0) wizard.close(); else closeUi(); }
  }
  if (xr) vrLasers();
  if (uiOn === 'code') { if (!xr) placeCode(); code.draw(); } else if (uiOn === 'bench') bench!.update(dt);
  // redraw the board: every frame while you use it, once a second otherwise (the clock)
  if (boardDue(xr, now)) drawBoard(board, boardModel());

  let use = state === 'walk' ? nearby() : null, fly = state === 'walk' ? flyHere() : null; const j = job(), twice = !!j && !!use && /^Take the job/.test(use.label) && fly?.label === `Start: ${KINDS[j.kind].name}`;
  if (twice) { if (phone) { fly = use; use = null; } else fly = null; }      // two buttons that do the same: one is enough
  const act = use ?? fly, padHeld = xr || input.source === 'gamepad';
  const more = state === 'walk' ? choice() : null, sp = currentSpace(), you = youPos(), f = bld.mapped ? floorAt(man, you.y) : null;
  if (toast && performance.now() > toast.until) toast = null;
  const info: WalkInfo = {
    place: sp?.name ?? (bld.mapped ? '' : bld.name), floor: f ? `FLOOR ${f.id}` : '', drone: (BAG.find(d => d.id === profile.drone) ?? WHOOP).name,
    prompt: [use && `${padHeld ? 'A' : 'E'} · ${use.label}`, fly && `${padHeld ? 'X' : 'F'} · ${fly.label}`, more && (fly || twice) && `${padHeld ? 'B' : 'Q'} · Other mission (${more.i + 1} of ${more.l.length})`].filter(Boolean).join('      ') || null,
    hints: state === 'ui' ? (uiOn === 'code' ? '' : uiOn === 'bench' ? 'Click a part, then its place · R turn · Enter test flight · Esc back to walking' : uiOn === 'wall' ? 'Click the whiteboard · or arrow keys and Enter · Esc back to walking' : 'Click the tablet · or arrow keys and Enter · M or Esc close') : input.source === 'gamepad' ? 'Left stick walk · right stick look · A use · X fly · B mission · Y arrows · Start tablet' : 'WASD walk · mouse or arrows look · Shift run · E use · F fly · Q mission · G arrows · M tablet',
    crosshair: state === 'walk', toast: toast?.text ?? null, minimal: state === 'ui', picture: bagPicture(), goal: goalInfo(you),
    map: f ? { m: man, floor: f.id, x: you.x, z: you.z, yaw: youYaw(), path: guide.target && guide.path.length > 1 ? guide.path.filter(q => Math.abs(q.y - floorY(man, f.id)) < 0.3).map(q => [q.x, q.z] as [number, number]) : undefined } : null
  };
  if (xr) {
    wristMesh.visible = true; if (frames % 15 === 0) { drawWrist(wrist.g, info); wrist.tex.needsUpdate = true; }
    promptSprite.visible = !!act; if (act) { const pp = promptSprite.userData.p as Panel; if (promptSprite.userData.label !== act.label) { promptSprite.userData.label = act.label; pp.begin(); pp.g.fillStyle = 'rgba(6,14,20,.9)'; pp.g.beginPath(); pp.g.roundRect(0, 0, 1024, 160, 40); pp.g.fill(); pp.text(`A · ${act.label}`, 512, 102, 64, '#ffb020', 'center', 700); pp.end(); } promptSprite.position.copy(act.at); }
    vrCaption(dt, state === 'walk' ? caption() : null); fadeSphere.material.opacity = fadeT;
    renderer.render(scene, xrCam);
  } else {
    if (state === 'walk' || !uiCam) walker.applyTo(cam);
    if (state === 'ui' && uiOn === 'wall' && boardWall) glideToBoard(dt); else if (state === 'ui' && uiOn === 'bench') glideToBench(dt);
    const c = state === 'ui' && uiCam ? uiCam : cam;
    if (c.aspect !== innerWidth / innerHeight) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
    renderer.render(scene, c);
    if (phone) phoneWalk(use, fly, info); else drawWalkHud(hud, hudEl.width, hudEl.height, info); { const c = state === 'walk' && !phone?.listOpen ? caption() : null, W = hudEl.width, H = hudEl.height, d = W / innerWidth; if (c && phone) drawCaption(hud, c, W / 2, 74 * d, Math.min(W * 0.92, 470 * d), d * 0.56, true); else if (c) { const u = Math.min(W / 1920, H / 1080) * (W < 1500 ? 1.12 : 1); drawCaption(hud, c, W / 2, H - 250 * u, 860 * u, u); } } if (offT < 1) { offT += dt / 0.75; drawGoggles(hud, hudEl.width, hudEl.height, 1 - smooth(offT)); }
  }
}
/** In the headset the coach's line hangs in front of you, a little low, and comes along slowly when you turn. */
let speech: { p: Panel; m: THREE.Sprite; text: string } | null = null;
function vrCaption(dt: number, c: Caption | null) {
  if (!c) { if (speech) speech.m.visible = false; return; }
  if (!speech) { const p = new Panel(1100, 300); speech = { p, m: new THREE.Sprite(new THREE.SpriteMaterial({ map: p.tex, toneMapped: false, depthTest: false, transparent: true })), text: '' }; speech.m.scale.set(1.15, 1.15 * 300 / 1100, 1); speech.m.renderOrder = 21; scene.add(speech.m); }
  if (speech.text !== c.text) { speech.text = c.text; speech.p.begin(); drawCaption(speech.p.g, { ...c, age: 9, left: 9 }, 550, 20, 1060, 1.5, true); speech.p.end(); }
  const h = xrHead.getWorldPosition(new THREE.Vector3()), y = youYaw(), to = h.clone().add(new THREE.Vector3(-Math.sin(y) * 1.5, -0.42, -Math.cos(y) * 1.5)); if (!speech.m.visible || speech.m.position.distanceTo(to) > 4) speech.m.position.copy(to); else speech.m.position.lerp(to, 1 - Math.exp(-dt * 3)); speech.m.visible = true;
}
/** The pilot's picture for the lobby, made at the start. */
let face: HTMLCanvasElement | null = null;
/** A small picture of the drone in your bag, made once per drone. */
const pictures = new Map<string, HTMLCanvasElement>();
function bagPicture() {
  const id = profile.drone; let c = pictures.get(id); if (c || renderer.xr.isPresenting) return c ?? null;
  const m = buildDrone(id === 'whoop' ? 'pip' : id), s = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).length();
  c = portrait(renderer, m, 360, new THREE.Vector3(0.75, 0.75, -1.1).multiplyScalar(s), new THREE.Vector3(), 38); pictures.set(id, c); return c;
}
/** The room the floor arrows lead to: how far along the way, and which side of you the way goes. */
function goalInfo(you: THREE.Vector3): WalkInfo['goal'] {
  const t = guide.target, p = guide.path; if (!t || p.length < 2) return null; let k = 0, d = Infinity; p.forEach((q, i) => { const e = q.distanceTo(you); if (e < d) { d = e; k = i; } });
  let left = 0; for (let i = k + 1; i < p.length; i++) left += p[i].distanceTo(p[i - 1]); let n = k; while (n < p.length - 1 && p[n].distanceTo(you) < 1.3) n++;
  const kind = kindOf(t), j = jobAt(t); return { text: j ? `Job ${profile.day + 1} of ${JOBS.length}: ${j.title}` : `${t.name.replace(/ \(home\)/, '')}${kind ? `: ${KINDS[kind].name.toLowerCase()}` : ''}`, dist: left, turn: youYaw() - Math.atan2(you.x - p[n].x, you.z - p[n].z) };
}
/** PC: glide the view to stand in front of the whiteboard so it fills the screen. */
function glideToBoard(dt: number) {
  if (!boardWall) return;
  if (!uiCam) { uiCam = cam.clone(); }
  const w = (boardWall.geometry as THREE.PlaneGeometry).parameters.width, h = w * BH / BW, aspect = innerWidth / innerHeight;
  const fitH = h / 2 / Math.tan(THREE.MathUtils.degToRad(uiCam.fov / 2)), fitW = w / 2 / Math.tan(Math.atan(Math.tan(THREE.MathUtils.degToRad(uiCam.fov / 2)) * aspect));
  const dist = Math.max(fitH * 1.15, fitW * 1.04), n = new THREE.Vector3(0, 0, 1).applyQuaternion(boardWall.quaternion);
  const goal = boardWall.position.clone().addScaledVector(n, dist).setY(boardWall.position.y - Math.max(0, dist / fitH - 1) * h * 0.24), k = 1 - Math.exp(-dt * 7);
  uiCam.position.lerp(goal, k); uiCam.quaternion.slerp(boardWall.quaternion, k);
}
/** PC: lean over the workbench. */
function glideToBench(dt: number) {
  if (!uiCam) uiCam = cam.clone(); const g = bench!.group, k = 1 - Math.exp(-dt * 6), at = g.localToWorld(new THREE.Vector3(0, 0.56, 0.72)), look = g.localToWorld(new THREE.Vector3(0, 0.24, -0.14)), wide = Math.min(1, innerWidth / innerHeight / 1.6);
  uiCam.position.lerp(at, k); uiCam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(at, look, new THREE.Vector3(0, 1, 0))), k); uiCam.fov += (THREE.MathUtils.clamp(58 / wide, 58, 95) - uiCam.fov) * k; uiCam.updateProjectionMatrix();
}

/* ---------- phone: the buttons, lists and sheets of src/academy/phone follow the game ---------- */
if (phone) {
  phone.onButton = id => input.tap(id); phone.onLook = (dx, dy) => { lookX += dx * 2; lookY += dy * 2; };
  phone.onMissions = () => PHONE_KINDS.map((kind): PhoneCard => ({ kind, rooms: man.spaces.filter(s => kindsOf(s).includes(kind)).sort((a, b) => +(b.mission === kind) - +(a.mission === kind)).slice(0, kind === 'rings' ? 99 : 1).map(s => ({ id: s.id, name: s.name.replace(/,.*| \(home\)/g, ''), best: bestOf(s, kind), done: !!profile.courses[courseKey(s, kind)]?.completed })) })).filter(c => c.rooms.length);
  phone.onJob = () => { const j = job(); return j && crowd ? { head: `School day · job ${profile.day + 1} of ${JOBS.length}`, name: KINDS[j.kind].name, text: j.brief, kind: j.kind, room: j.room } : null; };
  phone.onPick = (kind, room) => { const s = spaceById(man, room); if (!s || state !== 'walk') return; profile.pick[s.id] = kind; saveProfile(profile); void enterFly(s, kind); };
  // a call, another app or a dark screen: the flight waits
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'fly' && !mission?.done && fm.phase !== 'crashed') { menuOpen = true; menuSel = 0; } });
}
let walkSince = 0, walkLast = 0;
function phoneWalk(use: PhoneAct | null, fly: PhoneAct | null, i: WalkInfo) {
  const now = performance.now(); if (now - walkLast > 600) walkSince = now; walkLast = now; phone!.step({ state, use, fly });
  if (phone!.listOpen) { hud.clearRect(0, 0, hudEl.width, hudEl.height); return; }
  drawPhoneWalk(hud, hudEl.width, hudEl.height, hudEl.width / innerWidth, { place: i.place.replace(/,? floor \d+| \(home\)/gi, '') || 'School', floor: parseInt(i.floor.replace(/\D/g, '')) || null, goal: i.goal ?? null, toast: i.toast, age: (now - walkSince) / 1000 });
}
function phoneFly(r: { success: boolean; title: string; rows: [string, string][] } | null) {
  if (state !== 'fly') return; const pad = input.source === 'gamepad', next = r?.success ? upNext() : null, st = r?.success ? got : null, item = (label: string, act: () => void) => ({ label, act });
  phone!.touch.choose(pad && (menuOpen || r) ? r ? next ? 1 : 0 : menuSel : -1);
  phone!.step({ state, phase: fm.phase, ready: link > 0.6, pad, mode1: settings.v.stickMode === 1, calm: fm.flightTime > 14,
    sheet: r ? { title: r.title, bad: !r.success, stars: st?.stars, rows: st?.next ? [...r.rows, ['Next star', st.next]] : r.rows, picture: photoCard?.href, items: [...(next ? [item(`Next: ${KINDS[next.k].name}`, goNext)] : []), item(r.success ? 'Fly it again' : 'Try again', startMission), ...(photoCard ? [item('Save your picture', () => photoCard?.click())] : []), item('All missions', () => void exitFly(() => phone!.open())), item('Walk around', () => void exitFly())] }
      : menuOpen ? { title: fm.phase === 'crashed' ? 'You crashed' : 'Paused', items: menuItems() } : null });
}

function resize() {
  if (hasXR()) return; if (phone) { cam.fov = innerHeight > innerWidth ? 88 : 72; cam.updateProjectionMatrix(); }
  renderer.setSize(innerWidth, innerHeight, false);
  const dpr = Math.min(devicePixelRatio, 2); hudEl.width = Math.round(innerWidth * dpr); hudEl.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
settings.onChange(applyQuality);

// test hook: lets automated checks read and drive the academy
(window as unknown as { __academy: unknown }).__academy = {
  rig, scene, renderer, droneCam, get drone() { return droneMesh; }, get you() { return youPos(); }, THREE, walker, fm, phys, input, board, settings, profile: () => profile,
  get state() { return state; }, get mission() { return mission; }, get menu() { return { open: menuOpen, sel: menuSel }; }, get building() { return bld; }, get outdoor() { return outdoor; }, get manifest() { return man; }, get frames() { return frames; },
  start, act, enterFly: async (id: string | null, watch = false) => { await enterFly(id ? spaceById(man, id) ?? null : null); if (watch) return; take?.skip(); while (state === 'takeoff') await wait(5); link = 9; }, get take() { return take; }, get avatar() { return avatar; }, exitFly, openUi, closeUi, nearby: () => nearby()?.label ?? null, flyHere: () => flyHere()?.label ?? null, get doors() { return doors; }, get guide() { return guide; }, get crowd() { return crowd; }, get line() { return caption()?.text ?? null; }, get job() { return job(); }, get kiosks() { return kiosks.length; }, code, codeMesh, get cam() { return uiCam ?? cam; }, get bench() { return bench; }, sit: (id: string, k: Kind) => sit(spaceById(man, id)!, k), record, placeYou, dark,
  space: () => currentSpace()?.id ?? null, teleport: (id: string) => teleportTo(spaceById(man, id)!), controls: ctlStore, standardProfile
};
