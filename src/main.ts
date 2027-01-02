import { lighter, ready, steady, step } from './safe';
import { anyDialog, ControllerUI, onDji, padOverride } from './controllerui';
import { droneLabels, GuideBoard, PadGuide, type PadKind } from './padguide';
import { dji } from './dji';
import { CAPITALS, chosenCapital, fallBack, setCapital, visitCapital } from './capital';
import { CityPicker } from './citypicker';
import * as THREE from 'three';
import { World, ALT_LIMIT } from './world';
import { DRONES, parkDrone, raceDrone } from './drones';
import { FlightModel } from './flight';
import { TagRun, TagSolo, tagDrone } from './race/tag';
import type { Guns } from './guns';
import { ParkRun } from './race/park';
import { ScoreRun } from './race/score';
import { Explore, EXPLORE_CITY, places, setExploreCity, stamp } from './explore';
import { easyFor, easySpeed, easySticks, keepOff, withEasy } from './easy';
import { Input } from './input';
import { drawHud, drawRemoteHud, drawLosHud, menuRects, type HudState, type Extras, type Menu, drawTouchHud } from './hud';
import { goFullscreen, isTouch, keepAwake, TouchControls } from './touch';
import { Goggles } from './goggles';
import { FlatPlanner, ACTIONS } from './planner2d';
import { Hub, setStartMode } from './hub';
import { sharp } from './sharp';
import { icon } from './icons';
import { onBack, send, keepPhoto } from './app';
import { codeInLink, duelFromLink, duelLink, keepName, myName, type Duel } from './duel';
import { DailyDrill } from './daily/drill';
import { DailyPanel } from './daily/panel';
import { DRILL_DRONE, today } from './daily/skills';
import { FirstFlight, LESSON, type Words } from './lesson';
import { Replay } from './replay';
import './extras.css';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { customActive, loadCustomWorld, clearCustomWorld, mountWorldImport, worldId } from './worldimport';
import { log, book } from './logbook';
import type { CustomWorld } from './world';
import { planFromHash, loadPlanLocal, savePlanLocal, type Plan, type PlanWp } from './plan';
import { MotorSound } from './audio';
import { aimGimbal, freeModel, buildRemote, setReflections, spinProps, type DroneModel } from './models';
import { buildDrone } from './fleet';
import { VrHub, type Brief } from './vrhub';
import { createMission, FreeRide, setMissionWorld, setDuel, fmt, GateRun, PhotoHunt, type Mission, type MissionEnv, type Waypoint } from './missions';
import { settings, qualityPreset, guard } from './settings';
import { Life } from './life';
import { Deck } from './deck';
import { Post } from './post';
import { asked, openModes, vrHere } from './modes';
import { PHRASES, cleanCode, codeFromLink, Party, PH, type Player } from './race/party';
import { gridSpot, RaceRun, Rivals, type Hit } from './race/race';
import { RoomDialog } from './race/room';
import { QuickChat } from './race/chat';
import './style.css';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type View = 'fpv' | 'los' | 'imm' | 'desk';   // goggles screen · controller line of sight · immersive 360 (head tracked) · the flight desk (lever and stick you grab)
/** vr.html: the page for the flight desk. Same simulator, it opens at the desk. */
const DESK_PAGE = document.body.dataset.page === 'desk';
type AppState = 'boot' | 'hub' | 'lobby' | 'briefing' | 'flight' | 'guns';
interface LaunchConfig { droneIdx: number; missionIdx: number; view: View; waypoints: Waypoint[]; /** place on the grid when racing friends */ race?: number; /** today's drill */ daily?: number; /** find the places of this city */ places?: boolean; /** tag against the computer */ tag?: boolean; }

/* ---------- renderer & cameras ---------- */
const canvas = $<HTMLCanvasElement>('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
const rig = new THREE.Group();                                    // VR pilot's body in the flight world
const xrCam = new THREE.PerspectiveCamera(70, 1, 0.05, 5000); rig.add(xrCam);
const droneCam = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 5000);
const losCam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 5000);  // PC line-of-sight: pilot's eyes
const hudCanvas = $<HTMLCanvasElement>('hud'), hudCtx = hudCanvas.getContext('2d')!;
const goggles = new Goggles(), gogglesCtx = goggles.hudCanvas.getContext('2d')!;

// remote's live screen (VR line of sight)
const rcRt = new THREE.WebGLRenderTarget(960, 540, { colorSpace: THREE.SRGBColorSpace });
const rcCanvas = document.createElement('canvas'); rcCanvas.width = 960; rcCanvas.height = 540;
const rcCtx = rcCanvas.getContext('2d')!, rcTex = new THREE.CanvasTexture(rcCanvas); rcTex.colorSpace = THREE.SRGBColorSpace;
const remote = buildRemote(rcRt.texture, rcTex); remote.visible = false;
const applyRemoteScale = () => (remote.userData.mount as THREE.Object3D).scale.setScalar(settings.v.remote);
applyRemoteScale();

// Immersive 360: your head is the drone's camera. The HUD is a head-locked plane in front of you.
const imm = { headQ: new THREE.Quaternion(), headP: new THREE.Vector3(), neutralQ: new THREE.Quaternion(), neutralP: new THREE.Vector3(), yawOff: 0, has: false };
// Immersive HUD: a curved visor of glass in front of your eyes (like wearing HUD glasses), locked to your head. 76° x 43°, text ~1.2° tall.
const VISOR_R = 1.4, VISOR_A = THREE.MathUtils.degToRad(76), VISOR_H = VISOR_R * VISOR_A * 9 / 16;
const visorGeo = new THREE.CylinderGeometry(VISOR_R, VISOR_R, VISOR_H, 64, 1, true, Math.PI - VISOR_A / 2, VISOR_A);
{ const uv = visorGeo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, 1 - uv.getX(k)); }   // seen from inside
const immHud = new THREE.Mesh(visorGeo, sharp(new THREE.MeshBasicMaterial({ map: goggles.hudTex, transparent: true, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false })));
immHud.renderOrder = 999; immHud.visible = false; xrCam.add(immHud);

const world = new World();
const touch = isTouch ? new TouchControls({ left: 'stick', leftHint: 'Up, down, turn', rightHint: 'Move', top: [{ id: 'mode', label: 'Normal', aria: 'Flight mode' }, { id: 'view', label: 'View', aria: 'Drone camera or line of sight' }, { id: 'tiltUp', label: '▲', aria: 'Camera up' }, { id: 'tiltDown', label: '▼', aria: 'Camera down' }], mid: [{ id: 'arm', label: 'Take off' }, { id: 'rth', label: 'Home', aria: 'Return to home' }] }) : null;
const input = new Input(); input.override = padOverride; input.touch = touch; if (touch) touch.onTap = id => input.tap(id); const ctlUi = new ControllerUI('drone', k => myLabels(k));
/* which button does what: a picture on the screen, a board in the headset */
const myLabels = (k: PadKind) => droneLabels(k, { easy: !!fm && easy(), manual: !!fm && fm.manual }), pads = new PadGuide(myLabels), board = new GuideBoard(myLabels); let boarded = false;
const sound = new MotorSound();
let vr: VrHub | null = null;
let state: AppState = 'boot';
let WORLD_ID = 'meridian';
let hub: Hub | null = null;
let planReady = false, flat: FlatPlanner | null = null;
/** The route (metres), shared by the laptop screen, the map and the VR table. */
let route: PlanWp[] = [];
const saveRoute = () => { if (planReady) savePlanLocal({ v: 1, world: WORLD_ID, wps: route }); };
const pickState = (() => { try { const p = JSON.parse(localStorage.getItem('skyline.pick') ?? '{}'); return { droneIdx: DRONES[p.droneIdx] ? p.droneIdx as number : 0, missionIdx: p.missionIdx >= 0 && p.missionIdx < 7 ? p.missionIdx as number : 1 }; } catch { return { droneIdx: 0, missionIdx: 1 }; } })();
let cfg: LaunchConfig = { droneIdx: 0, missionIdx: 0, view: 'fpv', waypoints: [] };
let view: View = 'fpv';
const fm = new FlightModel(DRONES[0]);
let mission: Mission | null = null;
let droneMesh: DroneModel | null = null;
let gimbal = 0;
let life: Life | null = null, deck: Deck | null = null, post: Post | null = null;
const getDeck = () => { if (!deck) { deck = new Deck(goggles, studioTex()); deck.buzz = (s, k, ms) => { const h = (input.xrGamepads[s] as unknown as { hapticActuators?: { pulse(v: number, d: number): void }[] } | undefined)?.hapticActuators?.[0]; try { void h?.pulse(k, ms); } catch { /* none */ } if (!renderer.xr.isPresenting) input.buzz(k, ms); }; if (world.city) deck.setCity(world.heightGrid(), isQuest || isTouch); } return deck; };
// what you see: the drone between two physics steps, so the picture moves evenly at any frame rate
const rp = new THREE.Vector3(), rq = new THREE.Quaternion(), pp = new THREE.Vector3(), pq = new THREE.Quaternion(); let ry = 0, py = 0, bank = 0, fovK = 0, shakeT = 0, introT = 9, flown = false, airT = 0;
let autoRthDone = false;
const pilot = new THREE.Vector3();
const los = { visible: true, reason: null as string | null, lostFor: 0, dist: 0 };

const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2;

/* ---------- device detection ---------- */
const isQuest = /OculusBrowser|Quest/i.test(navigator.userAgent), isQuest3S = /Quest 3S/i.test(navigator.userAgent);

let vrSupported = false;
const startKey = () => onDji() && input.source === 'gamepad' ? dji.keys ? 'Shutter' : 'the dial right' : isQuest || input.source === 'quest' || input.source === 'gamepad' ? 'A' : 'Enter';
const padLike = () => isQuest || input.source === 'quest' || input.source === 'gamepad';
const exitKey = () => onDji() && input.source === 'gamepad' ? dji.keys ? 'Pause' : 'the dial left' : padLike() ? 'B' : 'Esc';

/** The headset draws the edges of the view softer to save power. In the city yes, but not over a page or a screen with text. */
let edgeBlur = -1; const edges = (k: number) => { if (k !== edgeBlur) { edgeBlur = k; renderer.xr.setFoveation(k); } };
/* ---------- graphics preset (Settings › Graphics) ---------- */
function applyQuality() {
  const q = qualityPreset(isQuest, isQuest3S);
  if (!renderer.xr.isPresenting) renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  goggles.setQuality(q.feed[0], q.feed[1], q.samples);
  renderer.shadowMap.enabled = q.shadows;
  if (world.city) world.setRich(q.name === 'high');
  edgeBlur = -1;
  goggles.setScale(settings.v.screen); applyRemoteScale();
  const session = renderer.xr.getSession() as (XRSession & { supportedFrameRates?: Float32Array; updateTargetFrameRate?: (r: number) => Promise<void> }) | null;
  if (session?.supportedFrameRates && session.updateTargetFrameRate) {
    const rates = [...session.supportedFrameRates], want = rates.includes(q.frameRate) ? q.frameRate : rates[0];
    session.updateTargetFrameRate(want).catch(() => null);
  }
}
settings.onChange(() => { applyQuality(); resize(); if (world && world.weather !== settings.v.weather) world.setWeather(settings.v.weather as 'clear'); });

/* ---------- boot screen ---------- */
function controlRows(): [string, string][] {
  const src = input.source === 'touch' || isTouch && input.source !== 'gamepad' ? 'touch' : isQuest || input.source === 'quest' ? 'quest' : input.source === 'gamepad' || [...(navigator.getGamepads?.() ?? [])].some(Boolean) ? 'gamepad' : 'keyboard';
  if (easy() && !(src === 'gamepad' && onDji())) { const one = settings.v.stickMode === 1; return src === 'keyboard' ? [['W / S', 'forward / back'], ['A / D', 'turn'], ['↑ ↓', 'up / down'], ['← →', 'sideways'], ['Enter', 'land'], ['H', 'fly home'], ['Esc / P', 'menu']] : [[one ? 'Left stick' : 'Right stick', 'forward · turn'], [one ? 'Right stick' : 'Left stick', 'up · sideways'], ['A', 'land'], ['B', 'fly home'], [src === 'quest' ? 'Stick click' : 'Start', 'menu']]; }
  if (src === 'gamepad' && onDji()) return [['Left stick up', 'take off'], ['Left stick down', 'land'], ['C / N / S', 'flight mode'], ['Shutter', 'photo'], ['Dial', 'camera tilt'], ['Fn', 'camera level, down'], ['Photo/Video', 'view'], ['Pause', 'tap: pause, hold: home']];
  return ({
    keyboard: [['W / S', 'throttle (climb / descend)'], ['A / D', 'yaw'], ['↑ ↓ ← →', 'pitch / roll'], ['Enter', 'take off · land · reset'], ['H', 'return to home'], ['M', 'flight mode'], ['V', 'FPV ↔ line of sight'], ['R / F', 'camera tilt'], ['Esc / P', 'menu']],
    gamepad: [['Left stick', 'throttle · yaw (Mode 2)'], ['Right stick', 'pitch · roll'], ['A', 'take off · land · reset'], ['B', 'return to home'], ['X', 'flight mode'], ['Y', 'FPV ↔ line of sight'], ['LB / RB', 'camera tilt'], ['Start', 'menu']],
    touch: [['Left thumb', 'climb, descend, turn'], ['Right thumb', 'fly forward, back, sideways'], ['Take off, Land', 'the big button'], ['Home', 'fly back by itself'], ['Mode', 'Normal, Sport, Manual'], ['▲ ▼', 'camera tilt']],
    quest: [['Left stick', 'throttle · yaw (Mode 2)'], ['Right stick', 'pitch · roll'], ['A', 'take off · land · reset'], ['B', 'return to home'], ['X', 'flight mode'], ['Y', 'FPV ↔ line of sight'], ['Grip L / R', 'camera tilt · both = recenter']]
  } as Record<string, [string, string][]>)[src];
}
const putAside = () => { if (state === 'flight' && !mission?.done && !menuOpen && !renderer.xr.isPresenting) { menuOpen = true; menuSel = 0; } };
document.addEventListener('visibilitychange', () => { if (isTouch && document.hidden) putAside(); });      // a call or another app pauses the flight
addEventListener('gate', e => { if ((e as CustomEvent<boolean>).detail) putAside(); });      // out of full screen, or the phone is upright (gate.js)

/* ---------- state changes ---------- */
/** Home: the VR panel inside the headset, the flat hangar screen everywhere else. */
function goHome() {
  shutGuns();
  step(`home in ${WORLD_ID}`);
  film.clear(); filmEl.hidden = true; afterUi(false); coachEl.hidden = true; coachKey = '';
  endFlight(); pads.hide(); pads.update(0, false); board.hide(); light(true); $('menu').hidden = true; $('brief').hidden = $('keys').hidden = true; hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  menuOpen = false; menuBtn.hidden = true; touch?.show(false); touch?.sheet(null); keepAwake(false); hudEl.style.pointerEvents = 'none'; remote.visible = false;
  if (renderer.xr.isPresenting && vr) { state = 'lobby'; hub!.hide(); flat?.close(); stopAttract(); if (droneMesh) droneMesh.visible = false; immHud.visible = false; vr.enter(); }
  else if (DESK_PAGE) { vr?.leave(); stopAttract(); showBoot(); fadeIn(); }
  else { state = 'hub'; vr?.leave(); hub!.show(); fadeIn(); if (party?.inRoom || party?.status === 'joining') roomUi!.show(); }
  party?.setHere(true);
}
const waypoints = (): Waypoint[] => route.map(w => ({ ...w, action: ACTIONS[w.act] ?? ACTIONS[0] }));
function onLaunch(c: LaunchConfig) {
  if (mission) endFlight();
  roomUi?.hide(); party?.setHere(true); if (c.race === undefined) party?.quit();
  cfg = c; if (c.daily === undefined) pickState.droneIdx = c.droneIdx; if (c.daily === undefined && c.race === undefined && c.missionIdx !== LESSON) pickState.missionIdx = c.missionIdx; savePick(); hub?.hide(); flat?.close(); state = 'briefing'; briefT = 0;
  const m = newMission();
  if (renderer.xr.isPresenting) { stopAttract(); if (vr) { if (!vr.active) vr.enter(); vr.showBrief(vrBrief = { mission: m.name, objectives: m.objectives, ready: false }); } }
  else { $('brief').innerHTML = `<h1>${m.name}</h1>${m.objectives.map(o => `<p>${o}</p>`).join('')}<div class="bar"><i></i></div>`; $('brief').hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => { const b = $('brief').querySelector('i'); if (b) b.style.width = '100%'; })); }
  mission = m; launchQueued = false;
  prepareFlight();
}
let briefT = 0, vrBrief: Brief | null = null;
addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-a=modes]')) openModes(); });
const fadeEl = document.createElement('div'); fadeEl.id = 'fade'; document.body.appendChild(fadeEl);
/** Out of black: every change of scene on a screen. */
function fadeIn() { if (renderer.xr.isPresenting) return; fadeEl.classList.remove('go'); void fadeEl.offsetWidth; fadeEl.classList.add('go'); }
const savePick = () => { try { localStorage.setItem('skyline.pick', JSON.stringify({ ...pickState, id: DRONES[pickState.droneIdx].id })); } catch { /* ignore */ } if (party?.inRoom && party.players.get(party.me)?.drone !== pickState.droneIdx) party.hello(); };
const free = (i: number) => !party?.holder(i);
/** Runs during the 3 s briefing: builds the drone model, compiles shaders, builds the mission course. */
let prepared = false;
/** The home screen is always in daylight; flights have the light of the real hour, except tag. */
function light(home: boolean) { if (world.daylight !== home) { world.daylight = home; world.updateSky(); } }
function prepareFlight() {
  const game = cfg.race !== undefined ? party?.state.game ?? 'race' : cfg.tag ? 'tag' : null;
  prepared = false; light(!!game && game !== 'race');      // these games are about seeing each other: always by day
  const d = DRONES[cfg.droneIdx], t0 = performance.now();
  const E = settings.v.easy && cfg.race === undefined && cfg.daily === undefined && easyFor(cfg.missionIdx); fm.setDrone(game === 'tag' ? tagDrone(d, settings.v.easy) : game === 'park' ? parkDrone(d) : game ? raceDrone(d) : E ? withEasy(d) : d); world.setDroneRadius(d.radius);
  const si = d.modes.findIndex(m => m.id === (cfg.daily !== undefined || cfg.missionIdx === LESSON && cfg.race === undefined ? 'N' : settings.v.startMode)); if (game || E) fm.modeIdx = 0; else if (si >= 0) fm.modeIdx = si;
  if (mission?.id === 'freestyle') { const mi = d.modes.findIndex(m => m.id === 'M'); if (mi >= 0) fm.modeIdx = mi; }      // Settings: start in Normal / Sport / Manual
  film.clear(); resetToHome(); gimbal = 0; fm.battery = 1;
  droneCam.fov = d.vfov; droneCam.updateProjectionMatrix();
  if (droneMesh) freeModel(droneMesh);
  droneMesh = buildDrone(d.id); setReflections(droneMesh, world.envTex, world.envLevel); droneMesh.visible = false; world.scene.add(droneMesh);
  if (!blob.parent) world.scene.add(blob);
  blob.scale.setScalar(d.radius * 4.5);
  placePilot();
  try { world.scene.add(mission!.group); mission!.setup(env()); }
  catch (e) { console.error('mission setup failed, falling back to free ride', e); mission!.dispose(); mission = createMission(0, []); world.scene.add(mission.group); mission.setup(env()); }
  perf.setupMs = Math.round(performance.now() - t0);
  { const r = racing(); if (r) comeBack(r); }
  const done = () => { prepared = true; if (vrBrief && state === 'briefing') { vrBrief.ready = true; vr?.redraw(); } };
  droneMesh.visible = true;                                       // visible objects only get compiled
  const comp = renderer.compileAsync(world.scene, droneCam);      // compile shaders now, not at the first flight frame
  droneMesh.visible = false; comp.then(done, done);
  renderer.compileAsync(goggles.scene, xrCam).catch(() => null);
}
const perf = { setupMs: 0 };
function startFlight() {
  if (!prepared) return;                       // still compiling: the briefing keeps the queued press and launches when done
  view = mission?.forceView ?? cfg.view;
  const d = DRONES[cfg.droneIdx];
  if (view === 'imm' && (!renderer.xr.isPresenting || !d.immersive)) view = 'fpv';      // immersive needs a headset and a goggles drone
  if (view === 'desk') { if (!renderer.xr.isPresenting && !DESK_PAGE) view = 'fpv'; else getDeck().live(); }
  djSw = ''; camGoal = null; calm = false; upT = 0; flown = false; airT = 0; introT = renderer.xr.isPresenting || view !== 'fpv' || still ? 9 : 0; fadeIn();
  if (fm.drone.id !== d.id) { fm.setDrone(d); }
  if (droneMesh) droneMesh.visible = true;
  autoRthDone = mission!.id === 'last10' || !!racing();
  if (!renderer.xr.isPresenting) { stopAttract(); $('brief').hidden = true; $('keys').innerHTML = controlRows().map(([k, v]) => `<div class="row"><kbd>${k}</kbd><span>${v}</span></div>`).join(''); }
  pads.hide(); if (pads.here) pads.show(10); if (renderer.xr.isPresenting && !boarded && view !== 'desk') { boarded = true; board.show(14); }
  vr?.leave(); vrBrief = null; state = 'flight'; needRecenter = true; sound.start(); step(`flying ${mission!.id} with ${d.id} in ${WORLD_ID}, ${qualityPreset(isQuest, isQuest3S).name}`);
  const r = racing(); if (r) party!.gridReady(r.rows());      // standing on the grid: the host waits for everybody
}
function endFlight() {
  if (racing() && !mission!.done) party!.quit(); rivals?.clear();
  bookTrip();
  if (mission) { mission.dispose(); mission = null; }
  sound.update(0, false);
}
/* logbook: what this flight added up to; booked when the mission ends, or when you leave / restart */
const trip = { s: 0, m: 0, top: 0 };
function bookTrip() {
  const r = mission?.result ?? null;
  const xp = mission && trip.s > 0 ? book({ mission: mission.id, drone: fm.drone.name, seconds: trip.s, metres: trip.m, top: trip.top, crashed: fm.phase === 'crashed', success: !!r?.success, medal: r?.medal }) : 0;
  trip.s = trip.m = trip.top = 0; return xp;
}
function resetToHome() {
  world.body.setTranslation(world.home, true); world.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  const at = roaming() ? gridSpot(world, world.home, world.homeYaw, fm.drone.radius, party!.slot(party!.me)) : world.home; if (at !== world.home) { world.body.setTranslation(at, true); rivals?.protect(2.5); }
  fm.reset(at, world.homeYaw); fm.home.copy(world.home);
  rp.copy(at); pp.copy(at); rq.copy(fm.quat); pq.copy(fm.quat); ry = py = fm.yaw; bank = fovK = 0;
  los.lostFor = 0;
}
/** Easy flying is on right now. */
const easy = () => fm.mode.id === 'E';
function placePilot() {
  const h = world.home; let best: THREE.Vector3 | null = null;
  for (const r of [6, 8, 5, 10]) for (let k = 0; k < 16 && !best; k++) {
    const a = Math.PI + k * Math.PI / 8, x = h.x + Math.sin(a) * r, z = h.z - Math.cos(a) * r, gnd = world.groundAt(x, z);
    if (!(gnd < 1.5)) continue;
    const eye = new THREE.Vector3(x, gnd + 1.7, z), to = h.clone().sub(eye), dist = to.length();
    if (world.probe(eye, to.normalize(), dist) >= dist - 0.3) best = new THREE.Vector3(x, gnd, z);
  }
  pilot.copy(best ?? h.clone().add(new THREE.Vector3(0, 0, 5)));
  losCam.position.copy(pilot).add(new THREE.Vector3(0, 1.7, 0)); losCam.lookAt(h);
  pilotYaw = Math.atan2(-(h.x - pilot.x), -(h.z - pilot.z));
  rig.position.copy(pilot); rig.rotation.set(0, pilotYaw, 0); rig.updateMatrixWorld(true);
}
let pilotYaw = 0;
function env(): MissionEnv { return { world, fm, los, pilotEye: pilot.clone().add(new THREE.Vector3(0, 1.7, 0)), droneCam, view: view === 'desk' ? 'fpv' : view }; }

$('fly').onclick = e => { (e.currentTarget as HTMLElement).blur(); if (state !== 'boot') return; if (DESK_PAGE) deskFlight(); else goHome(); };
/** Straight to the desk with a free flight: the shortest way from the page to the lever. */
function deskFlight() { sound.start(); $('menu').hidden = true; onLaunch({ droneIdx: pickState.droneIdx, missionIdx: 0, view: 'desk', waypoints: waypoints() }); launchQueued = true; }
async function enterVR(quiet = false) {
  try {
    const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    renderer.xr.setFramebufferScaleFactor(qualityPreset(isQuest, isQuest3S).eye);
    await renderer.xr.setSession(session); sound.start(); applyQuality();
    goHome(); if (DESK_PAGE) deskFlight(); else if (drillNext) { drillNext = false; flyDrill(); }
    session.addEventListener('end', () => { input.xrGamepads = {}; remote.visible = false; if (isQuest) { goHome(); showBoot(); } else goHome(); });
  } catch (e) { if (!quiet) $('vr').textContent = 'VR could not start'; console.warn(e); }
}
$('vr').onclick = e => { (e.currentTarget as HTMLElement).blur(); void enterVR(); };
/** Quest browser page (outside VR): one job, get into the headset view. */
function showBoot() { hub!.hide(); party?.setHere(false); state = 'boot'; $('menu').hidden = false; }
addEventListener('keydown', e => { if (e.code === 'Escape' && state === 'briefing') goHome(); });
let needRecenter = false;
let launchQueued = false;

// VR controller grips: the remote is held between both hands
const grips: { obj: THREE.Group; hand: string }[] = [];
for (let i = 0; i < 2; i++) {
  const g = renderer.xr.getControllerGrip(i); rig.add(g); const entry = { obj: g, hand: '' }; grips.push(entry);
  g.addEventListener('connected', (e: { data?: XRInputSource }) => { entry.hand = e.data?.handedness ?? ''; });
}
world.scene.add(rig);
rig.add(remote);

/* ---------- boot ---------- */
(async () => {
  const linkedDuel = duelFromLink(), shortDuel = codeInLink(), linkedRoom = codeFromLink(), linkedDrill = /[#&]daily\b/.test(location.hash), linkedGuns = /[#&]guns\b/.test(location.hash);      // read before the address is tidied
  vrSupported = await vrHere();
  $('vr').hidden = !vrSupported; if (!isQuest) $('novr').hidden = vrSupported; if (isQuest) { document.body.classList.add('quest'); }
  await Promise.all(['700 30px "JetBrains Mono"', '600 28px "Space Grotesk"'].map(f => document.fonts.load(f).catch(() => null)));
  const cover = document.getElementById('cover');
  const bar = (p: number, m: string) => { $<HTMLElement>('bar').style.width = `${Math.round(p * 100)}%`; $('loadmsg').textContent = m; $('pct').textContent = `${Math.round(p * 100)}%`; };
  let customW: CustomWorld | null = customActive() ? await loadCustomWorld() : null;
  const linked = customW ? undefined : planFromHash()?.world;      // a shared route opens in its own city
  if (linked && (linked === worldId(null) || CAPITALS.some(c => c.id === linked))) visitCapital(linked === worldId(null) ? '' : linked);
  const cap = customW ? null : chosenCapital((isTouch || isQuest) && lighter > 0); $('loading').dataset.city = cap?.name ?? '';
  world.initSky(renderer, isQuest || isTouch);
  try { await world.load((p, m) => bar(p * 0.85, m), customW ?? undefined, cap, isQuest || isTouch); }
  catch (e) {
    if (cap) { console.error('city failed', e); alert(`${cap.name} could not be loaded (${(e as Error).message}). Back to Meridian.`); fallBack(); return; }
    if (!customW) throw e;
    console.error('custom world failed', e); await clearCustomWorld(); alert('Your world could not be loaded (' + (e as Error).message + '). Back to the built-in city.'); location.reload(); return;
  }
  if (!customW) life = new Life(world, isQuest || isTouch);
  WORLD_ID = cap ? cap.id : worldId(customW); setMissionWorld(WORLD_ID);
  world.onEnv = () => { if (droneMesh) setReflections(droneMesh, world.envTex, world.envLevel); if (heroDrone) setReflections(heroDrone, studio, 1.1); };
  bar(0.9, 'Preparing the hangar');
  // a default 4-point route along the streets (never inside a building)
  const walk = world.streetWalk(world.home, 0); let far = -1, fd = 0; walk.dist.forEach((d, k) => { if (d > fd && d < 340) { fd = d; far = k; } });
  const path = far >= 0 ? walk.pathTo(far) : [world.home.clone()];
  const defaultRoute = [0.25, 0.5, 0.75, 1].map(f => path[Math.min(path.length - 1, Math.floor(path.length * f))]).map(p => ({ x: p.x, z: p.z }));
  const savedPlan = planFromHash() ?? loadPlanLocal();      // a plan from a shared link wins over the one saved in this browser
  const fallback = defaultRoute.map((p, i) => ({ x: p.x, z: p.z, alt: Math.min(ALT_LIMIT, Math.max([14, 22, 30, 18][i % 4], Math.ceil(Math.max(0, (world.groundAt(p.x, p.z) || 0) - world.home.y) + 10))), spd: 8, act: [2, 0, 4, 1][i % 4] }));
  route = savedPlan && savedPlan.world === WORLD_ID && savedPlan.wps.length ? savedPlan.wps : fallback;
  planReady = true;
  if (planFromHash() || location.hash.includes('city=') || location.hash.includes('duel=') || location.hash.includes('room=') || linkedDrill || linkedGuns) history.replaceState(null, '', location.pathname + location.search);   // keep the address bar clean after loading
  const applyPlan = (p: Plan) => { if (p.world !== WORLD_ID) return; route = p.wps; saveRoute(); flat?.close(); if (state === 'lobby') vr!.redraw(); else if (state === 'hub') hub!.render(); };
  addEventListener('hashchange', () => { if (/[#&]daily\b/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search); if (state === 'hub') daily?.open(); return; } if (location.hash.includes('duel=') || codeInLink()) { location.reload(); return; } const c = codeFromLink(); if (c && party && c !== party.code) { history.replaceState(null, '', location.pathname + location.search); joinRoom(c); return; } const p = planFromHash(); if (p) { applyPlan(p); history.replaceState(null, '', location.pathname + location.search); } });
  flat = new FlatPlanner({
    heightGrid: () => world.heightGrid(), groundAt: (x, z) => world.groundAt(x, z), home: world.home,
    getPlan: () => route, setPlan: w => { route = w.map(p => ({ ...p })); saveRoute(); },
    defaultSpeed: () => 8, worldId: () => WORLD_ID, extra: () => ({ drone: pickState.droneIdx, mission: pickState.missionIdx })
  });
  flat.onClose = () => { if (state === 'hub') hub!.show(); };
  const picker = new CityPicker(cap?.id ?? (customW ? 'own' : ''), async id => { if (customW) await clearCustomWorld(); setCapital(id); location.reload(); });
  hub = new Hub({
    state: pickState, free, onChange: () => { savePick(); swapHero(); },
    launch: () => { sound.start(); goFullscreen(); setDuel(null); onLaunch({ ...pickState, view: settings.v.view === 'los' ? 'los' : 'fpv', waypoints: waypoints() }); },
    learn: DESK_PAGE ? undefined : () => { sound.start(); goFullscreen(); onLaunch({ ...pickState, missionIdx: LESSON, view: 'fpv', waypoints: [] }); },
    daily: DESK_PAGE || customW ? undefined : { open: () => daily?.open(), line: () => daily?.line() ?? { skill: '', text: '', medal: null } },
    explore: DESK_PAGE || customW ? undefined : () => { if (places().length) return true; try { sessionStorage.setItem(GO_EXPLORE, '1'); } catch { /* the home screen of that city, then */ } visitCapital(EXPLORE_CITY); location.reload(); return false; },
    tag: DESK_PAGE ? undefined : playTag, guns: DESK_PAGE ? undefined : () => void playGuns(),
    findPlaces: () => { sound.start(); goFullscreen(); setDuel(null); onLaunch({ ...pickState, missionIdx: 0, view: settings.v.view === 'los' ? 'los' : 'fpv', waypoints: [], places: true }); },
    openMap: () => { hub!.hide(); flat!.show(); }, drawMap: cv => flat!.thumb(cv, route), enterVR: () => void enterVR(),
    race: DESK_PAGE ? undefined : { open: () => { sound.start(); roomUi!.show(); }, label: () => party?.inRoom ? `Friends · ${party.players.size}` : 'Friends' },
    mountWorlds: el => mountWorldImport(el, customW, cap?.name), controller: () => ctlUi.open(), city: () => picker.open(), cityName: () => customW?.name ?? cap?.name ?? 'Meridian'
  });
  hub.vr = vrSupported; setExploreCity(customW ? '' : WORLD_ID);
  if (!DESK_PAGE) setupRace(!!customW, cap?.name ?? 'Meridian', () => picker.open(), linkedRoom);
  if (vrSupported) vr = new VrHub(renderer, rig, {
    daily: () => daily ? { ...daily.line(), fly: WORLD_ID === DRILL_CITY ? flyDrill : toDrill } : null,
    state: pickState, route: () => route, setRoute: w => { route = w; saveRoute(); }, flat: () => flat!, groundAt: (x, z) => world.groundAt(x, z), controls: () => controlRows(),
    free, onChange: savePick, launch: () => onLaunch({ ...pickState, view: settings.v.view, waypoints: waypoints() }), learn: () => onLaunch({ ...pickState, missionIdx: LESSON, view: 'fpv', waypoints: [] }), tag: playTag, plane: () => { location.href = './plane.html?mode=quest'; }, guns: () => void playGuns(), start: () => { launchQueued = true; }, back: goHome,
    exitVR: () => void renderer.xr.getSession()?.end(), tick: s => input.buzz(s, 12), studio: studioTex,
    race: () => party?.inRoom ? { name: party.title, text: party.players.size > 1 ? `${party.players.size} of you are here` : 'Nobody else yet', play: party.canStart ? g => { party?.start(g); } : null, party, take: i => { pickState.droneIdx = i; savePick(); vr!.reload(); } } : null
  });
  applyQuality();
  world.setWeather(settings.v.weather as 'clear');
  setInterval(() => world.updateSky(), 60000);
  bar(1, 'Ready');
  if (!cover) $('loading').hidden = true; $('start').hidden = false; $('menu').hidden = false; resize();
  { const b = $('homecity'); b.innerHTML = `${icon('pin', 22)}<span></span>`; b.lastElementChild!.textContent = customW?.name ?? cap?.name ?? 'Meridian'; b.onclick = () => picker.open(); }
  if (isQuest || DESK_PAGE || asked === 'quest') showBoot(); else { goHome(); if (linkedGuns) void playGuns(); }
  if (vrSupported && (window as { __vrGranted?: boolean }).__vrGranted) void enterVR(true);      // from the airplane's cabin, still wearing the headset
  if (!DESK_PAGE && !customW) setupDaily(linkedDrill);
  if (linkedDuel && linkedDuel.world === WORLD_ID && !DESK_PAGE) challenged(linkedDuel, cap?.name ?? 'Meridian'); else if (shortDuel && shortDuel.world === WORLD_ID && !DESK_PAGE) void findDuel(shortDuel, cap?.name ?? 'Meridian');
  renderer.setAnimationLoop(steady(renderer, frame)); ready();
  // lift the cover once the hangar has really been drawn behind it
  savePick(); if (cover) requestAnimationFrame(() => requestAnimationFrame(() => { cover.classList.add('off'); setTimeout(() => cover.remove(), 700); }));
})();

/* ---------- simulation ---------- */
const STEP = 1 / 120;
let acc = 0, last = performance.now(), windT = 0, warnings: string[] = [], banner: string | null = null;
const before = new THREE.Vector3(), after = new THREE.Vector3(), dir = new THREE.Vector3(), tmp = new THREE.Vector3();
const WIND_DIR = new THREE.Vector3(1, 0, -1).normalize(); // from SW, blowing to NE
const turb = new THREE.Vector3();

let lastSticks = input.sticks;   // what the flight model last received (test hook)
function cycleView() {
  const order: View[] = renderer.xr.isPresenting ? fm.drone.immersive ? ['desk', 'fpv', 'imm', 'los'] : ['desk', 'fpv', 'los'] : DESK_PAGE ? ['desk', 'fpv', 'los'] : ['fpv', 'los'];
  view = order[(order.indexOf(view) + 1) % order.length]; if (view !== 'los') needRecenter = true; if (!DESK_PAGE) settings.set('view', view);
}
function recenterImmersive() {
  imm.neutralQ.copy(imm.headQ); imm.neutralP.copy(imm.headP);
  tmpE.setFromQuaternion(imm.headQ, 'YXZ'); imm.yawOff = fm.yaw - tmpE.y;   // looking straight ahead = the way the drone faces
}

/* ---------- racing friends ---------- */
let party: Party | null = null, rivals: Rivals | null = null, roomUi: RoomDialog | null = null, shout = '', shoutT = 0, beeped = 0, qchat: QuickChat | null = null, talking = false, going = false;
const lastShove = new Map<string, number>(), RELOADED = 'skyline.room.city';
/** A game on the clock, not a race. */
const tagging = () => mission instanceof TagRun || mission instanceof TagSolo || mission instanceof ScoreRun;
const racing = () => mission instanceof RaceRun ? mission : null;
const newMission = () => cfg.race !== undefined && party ? party.state.game === 'tag' ? new TagRun(party, cfg.race, rivals!) : party.state.game === 'park' ? new ParkRun(party, cfg.race) : new RaceRun(party, cfg.race) : cfg.tag ? new TagSolo(sound) : cfg.daily !== undefined ? new DailyDrill(cfg.daily, daily?.rival() ?? null) : cfg.missionIdx === LESSON ? new FirstFlight(words) : cfg.places && places().length ? exploring() : cfg.missionIdx === 0 ? new FreeRide(settings.v.easy || !!party?.inRoom, !!party?.inRoom) : createMission(cfg.missionIdx, cfg.waypoints);
function exploring() { const m = new Explore(CAPITALS.find(c => c.id === WORLD_ID)?.name ?? '', !!party?.inRoom); m.onReach = id => party?.spot(id); return m; }
/** Flying around while in a room: you see each other. */
const roaming = () => !racing() && mission?.id === 'free' && !!party?.inRoom;
/* ---------- today's drill ---------- */
let daily: DailyPanel | null = null, drillSeen: DailyDrill | null = null, drillNext = false;
const DRILL_CITY = 'meridian', GO_DRILL = 'skyline.godrill', GO_EXPLORE = 'skyline.goexplore';
function flyDrill() { onLaunch({ droneIdx: DRONES.findIndex(d => d.id === DRILL_DRONE), missionIdx: 1, view: renderer.xr.isPresenting ? settings.v.view : 'fpv', waypoints: [], daily: today() }); }
/** Everybody flies the drill in the same city. You only visit it: next time you are home again. */
function toDrill() { try { sessionStorage.setItem(GO_DRILL, '1'); } catch { /* opens the home screen then */ } visitCapital(DRILL_CITY); location.reload(); }
function setupDaily(open: boolean) {
  daily = new DailyPanel({
    home: () => world.home, here: () => WORLD_ID === DRILL_CITY, changed: () => { if (state === 'hub') hub!.render(); else if (state === 'lobby') vr?.redraw(); },
    fly: () => { if (WORLD_ID !== DRILL_CITY) { toDrill(); return; } sound.start(); goFullscreen(); flyDrill(); }
  });
  hub!.render(); let go = open; try { go ||= !!sessionStorage.getItem(GO_DRILL); sessionStorage.removeItem(GO_DRILL); } catch { /* private window */ } if (go && isQuest) drillNext = true; else if (go) daily.open();
  try { if (sessionStorage.getItem(GO_EXPLORE)) { sessionStorage.removeItem(GO_EXPLORE); if (places().length) hub!.act('explore'); } } catch { /* private window */ }
}
/** Tag with the room you are in, or against the computer. */
function playTag() {
  if (party?.inRoom && party.players.size > 1) { if (!party.start('tag')) { if (renderer.xr.isPresenting) say('The host starts the game'); else roomUi!.show(); } return; }
  sound.start(); goFullscreen(); setDuel(null); onLaunch({ droneIdx: pickState.droneIdx, missionIdx: 0, view: settings.v.view === 'los' || settings.v.view === 'desk' && !renderer.xr.isPresenting ? 'fpv' : settings.v.view, waypoints: [], tag: true });
}
/* ---------- Gunns and Roses (src/guns) ---------- */
let guns: Guns | null = null, gunsBusy = false, gunsOff = false, gunsLive = false;
/** Alone, or with the room you are in. live = the room is fighting and you are in; first = you started it. Its code only loads now. */
async function playGuns(live = false, first = false) {
  if (guns || gunsBusy) return; const P = party;
  if (!live && P?.inRoom && P.players.size > 1) { if (P.fight) live = P.join(); else { if (!P.start('guns')) { if (renderer.xr.isPresenting) say('The host starts the game'); else roomUi!.show(); } return; } }
  sound.start(); if (!live) goFullscreen(); goHome(); roomUi?.hide(); gunsBusy = true; gunsOff = false; gunsLive = live;
  try {
    const { openGuns } = await import('./guns'); if (gunsOff) return;
    const g = await openGuns({ renderer, canvas, wire: live ? P!.wire : null, first, host: () => !!P?.isHost, leave: () => { P?.quit(); goHome(); }, endAll: () => P?.endFight(), friends: () => { goHome(); roomUi!.show(); } });
    guns = g; if (gunsOff) { shutGuns(); return; }
    hub!.hide(); flat?.close(); stopAttract(); vr?.leave(); qchat?.show(false, false); keepAwake(true); state = 'guns';
  } catch (e) { console.error('guns failed', e); document.getElementById('guns')?.remove(); P?.quit(); goHome(); if (!renderer.xr.isPresenting) alert('Gunns and Roses could not be loaded. Check your internet connection, or reload the page.'); }
  finally { gunsBusy = false; if (!guns) gunsLive = false; }
}
/** The picture belongs to the drones again. */
function shutGuns() { gunsOff = true; gunsLive = false; const g = guns; if (!g) return; guns = null; g.close(); applyQuality(); resize(); }
let joinRoom = (_code: string) => { };
function setupRace(own: boolean, cityName: string, city: () => void, linked: string) {
  const P = party = new Party(() => WORLD_ID, () => pickState.droneIdx, settings.v.weather); rivals = new Rivals(P, world, sound); let label = '';
  roomUi = new RoomDialog(P, { drone: () => pickState.droneIdx, setDrone: i => { pickState.droneIdx = i; savePick(); if (state === 'hub') { swapHero(); hub!.render(); } }, cityName: () => cityName, city, own: () => own, weather: () => settings.v.weather, start: g => { party?.start(g); }, fly: () => { sound.start(); goFullscreen(); setDuel(null); onLaunch({ droneIdx: pickState.droneIdx, missionIdx: 0, view: settings.v.view === 'los' ? 'los' : 'fpv', waypoints: [] }); }, busy: () => state === 'flight', join: () => { if (P.join()) void playGuns(true); } });
  P.onDrone = (i, holder, swapped) => { const mid = state === 'flight' || state === 'briefing'; if (holder) P.note = swapped ? `Swapped with ${holder.name}. You fly the ${DRONES[i].name} now.` : `${holder.name} has the ${DRONES[pickState.droneIdx].name}. You fly the ${DRONES[i].name}.`; pickState.droneIdx = i; savePick(); if (state === 'hub') { swapHero(); hub!.render(); } else if (!mid) vr?.reload(); };
  qchat = new QuickChat(P); P.onChat = l => { if (l.from !== P.me) sound.chat(); if (!roomUi!.open) qchat!.add(l); if (renderer.xr.isPresenting && state === 'flight') say(`${l.name}: ${l.text}`, 3.5); };
  settings.onChange(() => { if (state === 'hub') hub!.render(); });
  P.onChange = () => { if (roomUi!.open) roomUi!.render(); const l = `${P.status}${P.code}${P.players.size}${P.canStart}${P.state.drones}${P.chat.length}`; if (l !== label) { label = l; if (state === 'hub') hub!.render(); else if (state === 'lobby') vr?.redraw(); } if (P.inRoom && !P.isHost && P.state.order.length && settings.v.weather !== P.state.weather) settings.borrowWeather(P.state.weather); else if (!P.inRoom) settings.borrowWeather(null); };
  P.onGrid = slot => { const old = racing(); if (old) old.done = true; if (P.fight) { void playGuns(true, P.isHost); return; } $('menu').hidden = true; onLaunch({ ...pickState, view: settings.v.view === 'desk' && !renderer.xr.isPresenting ? 'fpv' : settings.v.view === 'los' ? 'fpv' : settings.v.view, waypoints: [], race: slot }); launchQueued = true; };
  P.onSpot = (id, name, old) => { if (mission instanceof Explore && state === 'flight' && !old) mission.reach(id, name); else stamp(id); };
  P.onTag = (from, to) => { if (!(mission instanceof TagRun) || mission.done) return; if (to === P.me) { sound.bump(0.6); input.buzz(1, 260); } else { sound.chime(); if (from === P.me) input.buzz(0.6, 90); } };
  P.onAbort = () => { if (gunsLive) { goHome(); return; } if (racing() && !racing()!.done) goHome(); };
  P.onCourse = rows => { racing()?.course(rows); beeped = 4; };
  P.onBump = (v, who) => { const r = racing(); if (state !== 'flight' || !(r ? r.live && !r.done : roaming()) || menuOpen || !fm.armed) return; const h = rivals!.told(v, who, fm); if (h) shoved(h); };
  P.onKnockout = who => { if (performance.now() - (lastShove.get(who.id) ?? -1e9) < 3000) say(`You knocked out ${who.name}`); };
  P.onCity = id => {      // the host is in another city: go there and come back into the same room
    if (own) { void P.leave(); alert('That room is in one of the built-in cities, and you are in your own imported world. Leave your world in Settings, then join again.'); return; }
    let again = false; try { again = sessionStorage.getItem(RELOADED) === `${P.code}:${id}`; sessionStorage.setItem(RELOADED, `${P.code}:${id}`); } catch { again = true; }
    if (again) { P.note = `The host flies in ${CAPITALS.find(c => c.id === id)?.name ?? 'Meridian'}. Pick that city, then join again.`; roomUi!.render(); return; }
    visitCapital(id); location.reload();
  };
  settings.onChange(() => { if (P.inRoom && P.isHost) P.setWeather(settings.v.weather); });
  joinRoom = c => { if (own) { P.status = 'error'; P.note = 'That link is for a room in one of the built-in cities. You are in your own imported world: leave it in Settings first.'; return; } void P.enter(cleanCode(c), false); if (state === 'hub' || isQuest) roomUi!.show(); };
  const back = Party.remembered(); if (linked && linked !== back?.code) joinRoom(linked); else if (back && !own) void P.enter(back.code, back.host, true);
}
const STILL = new THREE.Vector3();
function say(t: string, sec = 2.2) { shout = t; shoutT = sec; }
/** Start (or start again): only the host, only when nobody is still racing. Any other mission simply restarts. */
function raceAgain() { if (mission && !racing() && mission.done) retryMission(); else party?.start(); }
/** Put the drone somewhere, standing still. */
function jump(p: THREE.Vector3, yaw: number) {
  world.body.setTranslation(p, true); world.body.setLinvel({ x: 0, y: 0, z: 0 }, true); fm.reset(p, yaw); fm.battery = 1;
  rp.copy(p); pp.copy(p); rq.copy(fm.quat); pq.copy(fm.quat); ry = py = fm.yaw; bank = fovK = 0; gimbal = 0; crashT = 0; hitBy = ''; if (view === 'imm') needRecenter = true;
}
/** Friends you can jump to: in the air or on the ground of this city, not racing. */
const around = () => roaming() ? party!.list.filter(p => p.id !== party!.me && p.pose && p.pose.p.length && performance.now() - p.pose.at < 3000 && p.pose.ph !== PH.done && !(party!.state.phase === 'race' && party!.state.grid.includes(p.id))) : [];
/** Next to a friend, looking at them, wherever there is room. */
function jumpTo(f: Player) {
  if (!f.pose) return; const c = new THREE.Vector3().fromArray(f.pose.p), q = new THREE.Vector3(); let best = 0; const p = c.clone().setY(c.y + 1.5);
  for (const up of [0.35, 0.8, 0]) for (let k = 0; k < 8 && best < 3.4; k++) { const a = k * Math.PI / 4; q.set(Math.sin(a), up, Math.cos(a)).normalize(); const room = Math.min(3.5, world.probe(c, q, 4.2) - 0.7); if (room > best + 0.1) { best = room; p.copy(c).addScaledVector(q, room); } }
  jump(p, Math.atan2(p.x - c.x, p.z - c.z)); fm.phase = 'flying'; rivals?.protect(2.5); say(`You are with ${f.name}`);
}
/** Onto the grid, or back in the air at the last ring. */
function comeBack(r: RaceRun) {
  const s = r.spot(world.home, world.homeYaw, fm.drone.radius); if (!s.air) { s.p.y = Math.max(s.p.y, world.home.y); }
  jump(s.p, s.yaw); r.moved(s.p);
  if (s.air) fm.phase = 'flying'; else if (r.live) fm.arm(); rivals?.protect(s.air ? 1.6 : 2.5);
}
function tagBack(m: TagSolo) { const s = m.spot(world.homeYaw); jump(s.p, s.yaw); if (s.air) fm.phase = 'flying'; }
/** Another drone hit yours. */
function shoved(h: Hit) {
  const k = Math.min(1, h.dv.length() / 9); fm.knock(h.dv); lastShove.set(h.who.id, performance.now()); sound.bump(k); input.buzz(0.4 + 0.6 * k, 90 + 160 * k); shakeT = Math.max(shakeT, 0.15 + 0.4 * k);
  if (h.hard && !easy()) { fm.crash(); hitBy = `KNOCKED OUT BY ${h.who.name.toUpperCase()}`; sound.crash(); party!.knockedOut(h.who.id); say(`${h.who.name} knocked you out`); }
}
function raceBanner(r: RaceRun) {
  const c = party!.clock(); if (shoutT > 0) return shout; if (c !== null && c > 1 && (r instanceof TagRun || r instanceof ScoreRun)) return fm.phase === 'crashed' ? 'Back in a moment' : r.banner(); if (c === null) return 'Waiting for everybody to be ready';
  return c < -3 ? 'Get ready' : c < 0 ? String(Math.ceil(-c)) : c < 1 ? 'GO!' : fm.phase === 'crashed' ? 'Back at your last ring in a moment' : r.next === r.gates.length - 1 ? 'Last ring' : null;
}
/** Runs also while the pause menu is open: the others do not wait. */
function raceFrame(dt: number) {
  const r = racing(); if (!r && rivals) { shoutT = Math.max(0, shoutT - dt); if (roaming()) rivals.update(dt, fm, 0, menuOpen, false, view === 'los' ? losCam : droneCam, view === 'los' ? STILL : fm.vel, true); else rivals.clear(); }
  if (r instanceof TagRun) r.pause(menuOpen);
  if (!r || !party || !rivals) return; shoutT = Math.max(0, shoutT - dt); const c = party.clock();
  if (!party.inRoom) { say('You left the room'); goHome(); return; }
  if (c !== null && c < 1) { const n = Math.max(0, Math.ceil(-c)); if (n < beeped && n <= 3) { beeped = n; sound.count(n === 0); input.buzz(0.3, 60); } }
  if (r.live && !r.launched) { r.launched = true; if (fm.phase === 'landed') fm.arm(); rivals.protect(1.5); }
  rivals.update(dt, fm, r.next, menuOpen, r.done, view === 'los' ? losCam : droneCam, view === 'los' ? STILL : fm.vel); rivals.measure(r.gates); if (r.done) r.refresh();
}

/* ---------- the first flight, a friend's challenge, the crash on film ---------- */
function words(): Words {
  const pad = padLike(), key = !pad && !touch, one = settings.v.stickMode === 1, R = touch && !pad ? 'thumb' : 'stick';
  return key ? { up: 'Hold W', turn: 'Hold D', go: 'Hold ↑', arm: 'Press Enter to take off', land: 'Press Enter to land' }
    : { up: `${one ? 'Right' : 'Left'} ${R} up`, turn: `Left ${R} sideways`, go: `${one ? 'Left' : 'Right'} ${R} forward`, arm: pad ? `Push the ${one ? 'right' : 'left'} stick up to take off` : 'Tap Take off', land: pad ? `Hold the ${one ? 'right' : 'left'} stick down to land` : 'Tap Land' };
}
const coachEl = document.createElement('div'); coachEl.id = 'lesson'; coachEl.hidden = true; coachEl.setAttribute('role', 'status'); document.body.append(coachEl); let coachKey = '';
function coachUi(xr: boolean) {
  const c = !xr && !menuOpen && mission instanceof FirstFlight && !mission.done && !film.on && fm.phase !== 'crashed' ? mission.coach() : null, k = c ? [c.n, c.text, c.good].join() : ''; if (k === coachKey) return; coachKey = k; coachEl.hidden = !c;
  if (c) { coachEl.classList.toggle('good', c.good); coachEl.innerHTML = `<div class="dots">${Array.from({ length: c.of }, (_, i) => `<i class="${i < c.n - 1 ? 'on' : ''}"></i>`).join('')}</div><b>${c.text}</b><span>${c.why}</span>`; }
}
const film = new Replay(), canReplay = () => film.ready && !renderer.xr.isPresenting && view !== 'desk' && fm.phase === 'crashed' && !racing();
const filmEl = document.createElement('button'); filmEl.type = 'button'; filmEl.id = 'film'; filmEl.hidden = true; document.body.append(filmEl); filmEl.onclick = () => film.stop();
function watchCrash() { film.play(world); if (!mission?.done) menuOpen = true; hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height); touch?.show(false); touch?.sheet(null); $('keys').hidden = menuBtn.hidden = true; afterUi(false); fadeIn(); }
/** Shows the film instead of the flight. False when it is over. */
function filmFrame(dt: number) {
  if (input.justPressed('menu') || input.justPressed('rth') || input.justPressed('arm')) film.stop();
  const f = film.on && droneMesh ? film.step(dt, droneMesh, fm.drone.radius) : null; filmEl.hidden = !f; if (!f || !droneMesh) { film.stop(); fadeIn(); return false; }
  const t = f.slow ? 'Slow motion' : 'Replay'; if (filmEl.dataset.t !== t) { filmEl.dataset.t = t; filmEl.innerHTML = `<i></i>${t}<span>${touch ? 'Tap' : 'Click'} to close</span>`; }
  if (f.hitNow) { sound.crash(); shakeT = 0; } sound.update(f.throttle * (f.slow ? 0.45 : 1), f.throttle > 0, fm.drone.id, 0, 0); spinProps(droneMesh, f.throttle, f.throttle > 0, f.slow ? dt / 4 : dt);
  droneMesh.visible = true; film.cam.aspect = innerWidth / innerHeight; film.cam.updateProjectionMatrix(); coachUi(false); draw(world.scene, film.cam, 0); return true;
}
/** What you can do after a run besides flying again: buttons on a computer, extra rows in the phone's sheet. */
function extrasNow(): MenuItem[] {
  const it: MenuItem[] = [], g = mission instanceof GateRun && !racing() ? mission.toSend(fm.drone.id, myName()) : null;
  if (mission instanceof DailyDrill) it.push({ label: "Today's board", act: () => daily!.open() });
  if (g && CAPITALS.some(c => c.id === g.world) || g?.world === 'meridian') it.push({ label: 'Challenge a friend', act: () => askChallenge(g!) }); if (canReplay()) it.push({ label: 'Watch the crash', act: watchCrash }); return it;
}
const afterEl = document.createElement('div'); afterEl.id = 'after'; afterEl.hidden = true; document.body.append(afterEl); let afterKey = '';
function afterUi(on: boolean) {
  const it = on ? extrasNow() : [], k = it.map(i => i.label).join(); if (k === afterKey) return; afterKey = k; afterEl.hidden = !it.length; afterEl.replaceChildren(...it.map(i => { const b = document.createElement('button'); b.type = 'button'; b.textContent = i.label; b.onclick = () => { b.blur(); i.act(); }; return b; }));
}
const duelEl = document.createElement('dialog'); duelEl.id = 'duel'; document.body.append(duelEl); duelEl.addEventListener('keydown', e => e.stopPropagation());
function askChallenge(d: Duel) {
  duelEl.innerHTML = `<h2>Beat my ${fmt(d.time)}</h2><p>Your friend opens the link and races your ghost through the same rings. They can do it any time, you do not have to be online.</p><label>Your name<input maxlength="16" autocomplete="nickname" placeholder="So they know who to beat"></label><p class="say" role="status"></p><div class="row2"><button type="button">Close</button><button type="button" class="go2">Send the link</button></div>`;
  const inp = duelEl.querySelector('input')!, say = duelEl.querySelector('.say')!, [no, go] = duelEl.querySelectorAll('button'); inp.value = myName(); no.onclick = () => duelEl.close();
  let link = ''; inp.oninput = () => { link = ''; go.textContent = 'Send the link'; say.textContent = ''; };
  go.onclick = async () => {
    const duel = { ...d, name: keepName(inp.value) };
    if (!link) {
      go.disabled = inp.disabled = true; say.textContent = 'Making the link'; const t = performance.now();
      const { shortLink } = await import('./challenge'); link = await shortLink(duel) ?? duelLink(duel); go.disabled = inp.disabled = false; say.textContent = '';
      // a browser only lets you share right after a tap: if it took long, ask for a new one
      if (!(navigator.userActivation?.isActive ?? performance.now() - t < 900)) { go.textContent = 'Share it'; say.textContent = 'The link is ready.'; return; }
    }
    const how = await send(`Beat my ${fmt(d.time)} in Upsyfly!\n${link}`); say.textContent = how === 'copied' ? `Copied. Paste it in a chat.${link.length > 300 ? ' The link is long this time, because your whole flight is inside it.' : ''}` : how === 'failed' ? 'This browser would not copy it.' : '';
  };
  duelEl.showModal();
}
/** A short link: get the flight first. */
async function findDuel(l: { world: string; code: string }, city: string) {
  duelEl.innerHTML = '<h2>A friend challenges you</h2><p class="say" role="status">Getting their flight</p><div class="row2"><button type="button">Not now</button><button type="button" class="go2" hidden>Try again</button></div>';
  const say = duelEl.querySelector('.say')!, [no, go] = duelEl.querySelectorAll('button'); let shut = false; no.onclick = () => { shut = true; duelEl.close(); }; duelEl.addEventListener('cancel', () => { shut = true; }, { once: true }); go.onclick = () => void look(); duelEl.showModal();
  const look = async () => {
    go.hidden = true; say.textContent = 'Getting their flight'; const d = await import('./challenge').then(m => m.fetchDuel(l.world, l.code)).catch(() => null); if (shut) return;
    if (d && d !== 'gone') { duelEl.close(); challenged(d, city); return; }
    go.hidden = false; say.textContent = d ? 'This challenge is not there any more. Ask your friend to send it again.' : 'Could not get it. Check your internet and try again.';
  };
  await look();
}
function challenged(d: Duel, city: string) {
  const dr = DRONES.find(x => x.id === d.drone)!, q = isQuest; duelEl.innerHTML = `<img src="./drones/${dr.id}.webp" alt="" width="240" height="150"><h2></h2><p><b class="t">${fmt(d.time)}</b></p><p>Gate run in ${city}, ${d.rows.length} rings, flown with the ${dr.name}. You fly the same drone against the ghost.</p><p class="say" role="status"></p><div class="row2"><button type="button">Not now</button><button type="button" class="go2">Accept</button></div>`;
  duelEl.querySelector('h2')!.textContent = `${d.name} challenges you`; const [no, go] = duelEl.querySelectorAll('button'); no.onclick = () => duelEl.close();
  go.onclick = () => {
    setDuel(d); pickState.droneIdx = DRONES.indexOf(dr); pickState.missionIdx = 1; savePick(); swapHero();
    if (q) { duelEl.querySelector('.say')!.textContent = 'Ready. Press Enter VR and start the Gate run.'; go.hidden = true; no.textContent = 'OK'; return; }
    duelEl.close(); sound.start(); goFullscreen(); onLaunch({ ...pickState, view: 'fpv', waypoints: [] });
  };
  duelEl.showModal();
}
onBack(() => { if (guns) { guns.back(); return true; } if (film.on) { film.stop(); return true; } if (state !== 'flight') return false; if (mission?.done || menuOpen && fm.phase === 'crashed') goHome(); else { menuOpen = !menuOpen; menuSel = 0; } return true; });

/* ---------- pause / crash menu: resume · respawn (same drone and mode) · restart mission · exit ---------- */
let menuOpen = false, menuSel = 0, crashT = 0, hitBy = '', rest = 0;
interface MenuItem { label: string; act: () => void }
function menuItems(): MenuItem[] {
  const it: MenuItem[] = [], rr = racing();
  if ((rr || roaming()) && talking) return [...[3, 5, 4, 0, 2].map(i => ({ label: PHRASES[i], act: () => { party!.say(i); talking = menuOpen = false; } })), { label: 'Back', act: () => { talking = false; menuSel = 0; } }];
  const man: MenuItem[] = onDji() && fm.phase !== 'crashed' && !(mission instanceof FirstFlight) && fm.drone.modes.some(m => m.kind === 'manual') ? [{ label: fm.manual ? 'Manual off' : 'Fly in Manual', act: () => { fm.setMode(fm.manual ? dji.sw || 'N' : 'M'); menuOpen = false; } }] : [];      // the switch of the remote has no place for it
  const r2 = !!rr && tagging(); if (rr) { if (fm.phase !== 'crashed') it.push({ label: r2 ? 'Keep playing' : 'Keep racing', act: () => { menuOpen = false; } }); if (rr.live && !r2) it.push({ label: 'Back to the last ring', act: () => { menuOpen = false; comeBack(rr); } }); if (!touch) it.push({ label: 'Say something', act: () => { talking = true; menuSel = 0; } }); it.push(...man, { label: r2 ? 'Leave the game' : 'Leave the race', act: goHome }); return it; }
  if (fm.phase !== 'crashed') it.push({ label: 'Resume', act: () => { menuOpen = false; } });
  if (going) return [...around().map(f => ({ label: f.name, act: () => { going = menuOpen = false; jumpTo(f); } })), { label: 'Back', act: () => { going = false; menuSel = 0; } }];
  { const fr = around(); if (fr.length === 1) it.push({ label: `Go to ${fr[0].name}`, act: () => { menuOpen = false; jumpTo(fr[0]); } }); else if (fr.length) it.push({ label: 'Go to a friend', act: () => { going = true; menuSel = 0; } }); if (roaming() && !touch && fm.phase !== 'crashed') it.push({ label: 'Say something', act: () => { talking = true; menuSel = 0; } }); }
  it.push(...man);
  if (renderer.xr.isPresenting ? view !== 'desk' : pads.here) it.push({ label: 'Which button does what', act: () => { if (renderer.xr.isPresenting) { board.show(25); menuOpen = false; } else ctlUi.open(); } });
  if (canReplay()) it.push({ label: 'Watch the crash', act: watchCrash });
  if (!(mission instanceof DailyDrill)) it.push({ label: fm.phase === 'crashed' || easy() ? 'Respawn at home' : 'Respawn at home (same mode)', act: respawn });
  if (mission?.id !== 'free') it.push({ label: mission?.id === 'first' ? 'Start the lesson again' : mission instanceof DailyDrill ? 'Start the drill again' : 'Restart mission', act: retryMission });
  it.push({ label: 'Exit to hangar', act: goHome });
  return it;
}
function menuModel(): Menu | null {
  if (!menuOpen || state !== 'flight') { talking = going = false; return null; }
  const it = menuItems(); menuSel = Math.min(menuSel, it.length - 1);
  return { title: racing() ? tagging() ? 'THE GAME GOES ON' : 'THE RACE GOES ON' : fm.phase === 'crashed' ? hitBy || 'CRASHED' : 'PAUSED', items: it.map(i => i.label), sel: menuSel, hint: onDji() && padLike() ? `stick: choose   ·   ${startKey()}: select   ·   ${exitKey()}: close` : padLike() ? 'stick: choose   ·   A: select   ·   B: close' : '↑ ↓ choose   ·   Enter select   ·   Esc close' };
}
function respawn() { film.clear(); bookTrip(); resetToHome(); fm.battery = 1; gimbal = 0; menuOpen = false; crashT = 0; }
function retryMission() {
  bookTrip();
  if (mission) mission.dispose();
  mission = newMission(); world.scene.add(mission.group);
  film.clear(); resetToHome(); fm.battery = 1; gimbal = 0; los.lostFor = 0; menuOpen = false; crashT = 0;
  try { mission.setup(env()); }
  catch (e) { console.error('mission setup failed, falling back to free ride', e); mission.dispose(); mission = createMission(0, []); world.scene.add(mission.group); mission.setup(env()); }
  autoRthDone = mission.id === 'last10'; if (mission.forceView) view = mission.forceView;
}
const menuBtn = document.createElement('button');
menuBtn.textContent = '☰  Menu · Esc'; menuBtn.hidden = true;
menuBtn.id = 'menubtn'; menuBtn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:5;padding:12px 18px;border-radius:12px;border:1px solid #3fd0ff;background:rgba(8,20,30,.85);color:#9fe6ff;font:600 15px "Space Grotesk",system-ui,sans-serif;cursor:pointer';
document.body.appendChild(menuBtn);
menuBtn.onclick = () => { menuBtn.blur(); if (state === 'flight' && !mission?.done) { menuOpen = !menuOpen; menuSel = 0; } };
const hudEl = document.getElementById('hud') as HTMLCanvasElement;
const menuAt = (e: MouseEvent) => { const r = hudEl.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height; return menuRects.findIndex(m => fx >= m.x && fx <= m.x + m.w && fy >= m.y && fy <= m.y + m.h); };
hudEl.addEventListener('mousemove', e => { if (menuOpen) { const i = menuAt(e); if (i >= 0) menuSel = i; } });
hudEl.addEventListener('click', e => { if (!menuOpen) return; const i = menuAt(e); if (i >= 0) menuItems()[i]?.act(); });

/* ---------- a DJI remote: its hands-on things ---------- */
let djSw = '', camGoal: number | null = null, upT = 0, calm = false, shotAt = 0, shotT = 0; const shotEl = document.createElement('div'); shotEl.id = 'shot'; shotEl.hidden = true; shotEl.setAttribute('role', 'status'); document.body.append(shotEl);
/** Mode switch, and motors: throttle up takes off, and so do both sticks pulled into the bottom corners. */
function djiHands(dt: number, s: typeof input.sticks) {
  if (dji.sw && dji.sw !== djSw) { const first = !djSw; djSw = dji.sw; if (!(first && easy()) && !(mission instanceof FirstFlight)) fm.setMode(djSw); }
  if (input.justPressed('rth') && fm.manual && fm.armed && !racing()) fm.setMode('N');      // Manual cannot fly home, Normal can
  if (fm.phase === 'landing' && s.throttle > 0.3) fm.phase = 'flying';
  const corners = s.throttle < -0.6 && s.pitch < -0.6 && Math.abs(s.yaw) > 0.6 && Math.abs(s.roll) > 0.6, r = racing();
  if (fm.phase === 'landed' && !(r && !r.live) && (s.throttle > 0.4 || corners)) { upT += dt; if (upT > 0.25) { upT = 0; calm = corners; fm.arm(); } } else upT = 0;
  if (calm) { if (Math.max(...[s.throttle, s.yaw, s.pitch, s.roll].map(Math.abs)) < 0.1) calm = false; else return { throttle: 0, yaw: 0, pitch: 0, roll: 0 }; }
  return s;
}
/** The shutter: a clean picture from the drone's camera, without the display. */
function takePhoto() {
  const now = performance.now(); if (now - shotAt < 600) return; shotAt = now; if (mission instanceof PhotoHunt) mission.shoot();
  const seen = droneMesh?.visible ?? false, was = droneCam.aspect; if (droneMesh) droneMesh.visible = false; droneCam.aspect = canvas.width / canvas.height; droneCam.updateProjectionMatrix(); draw(world.scene, droneCam, 0);
  canvas.toBlob(b => { if (!b) return; void keepPhoto(b).catch(() => 'This device could not save it').then(t => { const u = URL.createObjectURL(b), i = new Image(); i.alt = 'Your photo'; i.src = u; i.onload = () => setTimeout(() => URL.revokeObjectURL(u), 9000); const l = document.createElement('span'); l.textContent = t; shotEl.replaceChildren(i, l); shotEl.hidden = true; void shotEl.offsetWidth; shotEl.hidden = false; clearTimeout(shotT); shotT = window.setTimeout(() => { shotEl.hidden = true; }, 3500); }); }, 'image/jpeg', 0.92);
  droneCam.aspect = was; droneCam.updateProjectionMatrix(); if (droneMesh) droneMesh.visible = seen; sound.shutter();
}
let pushT = 0, restT = 0, rose = false;
/** Every other stick, in every mode: up takes off, down lands (flight.ts), and up again stops a landing. In Easy any push will do. */
function stickHands(dt: number, s: typeof input.sticks) {
  const r = racing(), up = s.throttle > 0.5 || easy() && s.pitch > 0.5;
  if (fm.phase === 'landed') { rose = false; restT = 0; pushT = up && !(r && !r.live) ? pushT + dt : 0; if (pushT > 0.12) { pushT = 0; fm.arm(); } return; }
  if (fm.phase === 'landing' && (up || easy() && Math.abs(s.pitch) > 0.5) && s.throttle > -0.3 || fm.phase === 'rth' && easy() && (up || Math.abs(s.pitch) > 0.5)) fm.phase = 'flying';
  // Manual has no landing by itself: down on the ground with the throttle closed for a second, and the motors stop
  const h = fm.pos.y - world.groundBelow(fm.pos) - fm.drone.radius; if (h > 1) rose = true;
  if (fm.manual && rose && fm.phase === 'flying' && h < 0.15 && s.throttle < -0.6 && fm.vel.length() < 0.6) { if ((restT += dt) > 0.8) fm.phase = 'landed'; } else restT = 0;
}
function simulate(dt: number) {
  let s = input.sticks; const dj = onDji() && input.source === 'gamepad';
  input.manualMode = fm.manual;
  if (dj && !menuOpen && (fm.phase === 'rth' || fm.phase === 'landing') && input.justPressed('menu')) { fm.phase = 'flying'; return; }      // pause also stops what the drone does by itself
  if (mission?.done) {
    menuOpen = false;
    if (anyDialog()) { /* the board is open: its buttons decide */ } else if (input.justPressed('arm')) { raceAgain(); return; }
    else if (input.justPressed('rth') || input.justPressed('menu')) { goHome(); return; }
  } else if (menuOpen || input.justPressed('menu')) {
    if (input.justPressed('menu') && !menuOpen) { menuOpen = true; menuSel = 0; }
    else if (input.justPressed('menu') || (input.justPressed('rth') && fm.phase !== 'crashed')) menuOpen = false;
    else {
      const it = menuItems(); if (input.nav) menuSel = (menuSel + input.nav + it.length) % it.length;
      if (input.justPressed('arm')) it[Math.min(menuSel, it.length - 1)].act();
    }
    sound.update(0, false); return;
  } else if (input.justPressed('arm')) {
    const r = racing();
    if (r && !r.live) { /* wait for GO */ }
    else if (fm.phase === 'crashed') { if (r) comeBack(r); else if (mission instanceof TagSolo) tagBack(mission); else { bookTrip(); resetToHome(); } }
    else if (dj) takePhoto();
    else if (fm.phase === 'landed') fm.arm();
    else if (!fm.manual) fm.phase = fm.phase === 'landing' ? 'flying' : 'landing';
  }
  if (view === 'desk' && fm.phase === 'landed' && !mission?.done && deck && deck.lever > 0.3 && !(racing() && !racing()!.live)) fm.arm();      // by hand, by thumb stick or with W: the lever is what counts
  if (easy() && !dj && view !== 'desk') s = easySticks(s, input.source, settings.v.stickMode);
  if (!dj && view !== 'desk' && !mission?.done) stickHands(dt, s);
  if (dj) s = djiHands(dt, s); else djSw = '';
  if (input.justPressed('rth') && !fm.manual && fm.armed && mission?.id !== 'last10' && !racing()) fm.phase = fm.phase === 'rth' ? 'flying' : 'rth';
  if (input.justPressed('mode')) { fm.cycleMode(); if (mission?.id === 'free' && !fm.manual) setStartMode(fm.mode.id === 'C' ? 'N' : fm.mode.id); }      // the next flight starts like this one. Not Manual: that would drop a surprised beginner
  if (input.justPressed('view') && !mission?.forceView) cycleView();
  if (input.justPressed('recenter')) { if (dj) camGoal = Math.abs(gimbal) < 5 ? -90 : 0; else needRecenter = true; }
  if (dj && fm.manual && camGoal !== null) { fm.camTilt = settings.v.uptilt >= 0 ? settings.v.uptilt : fm.drone.camTilt; camGoal = null; }      // manual: back to the usual camera angle
  const tiltDir = input.tilt * 2 + (input.isHeld('tiltUp') ? 1 : 0) - (input.isHeld('tiltDown') ? 1 : 0);
  if (fm.manual) fm.camTilt = THREE.MathUtils.clamp(fm.camTilt + tiltDir * 30 * dt, 0, 50);
  else { if (tiltDir) camGoal = null; if (camGoal !== null) { gimbal += THREE.MathUtils.clamp(camGoal - gimbal, -150 * dt, 150 * dt); if (gimbal === camGoal) camGoal = null; } else gimbal = THREE.MathUtils.clamp(gimbal + tiltDir * 30 * dt, -90, 20); }


  const p0 = world.body.translation(); fm.pos.set(p0.x, p0.y, p0.z);
  const ground = world.groundBelow(fm.pos), onGround = fm.pos.y - ground < fm.drone.radius + 0.08;
  // wind: slow gusts + turbulence; calmer down between buildings, stronger above the rooftops
  if (easy() && !tagging()) { easySpeed(fm.mode, fm.pos.y - ground, dt); if (mission?.id === 'free') fm.battery = 1; }      // nobody explores with an eye on the battery
  if (mission?.id === 'free' && fm.phase === 'landed' && fm.battery < 1) { fm.battery = 1; autoRthDone = false; }      // a fresh pack while you stand there
  windT += dt;
  const gust = 4.2 + 1.6 * Math.sin(windT * 0.21) + 0.9 * Math.sin(windT * 0.83 + 1.3) + 0.6 * Math.sin(windT * 2.3 + 0.7);
  const shelter = THREE.MathUtils.clamp((fm.pos.y - ground) / 18, 0.3, 1) * (fm.pos.y - fm.home.y > 26 ? 1.25 : 1);
  const wk = gust * shelter * (racing() ? 0.5 : settings.v.wind * (easy() ? 0.1 : mission?.windScale ?? 1) * (world.weather === 'rain' ? 1.3 : 1));      // racing: the same wind for everybody
  world.updateWeather(dt, fm.pos);
  fm.wind.copy(WIND_DIR).multiplyScalar(wk).add(turb.set(Math.sin(windT * 1.7) * 0.6, Math.sin(windT * 1.3 + 2) * 0.35, Math.sin(windT * 2.1 + 4) * 0.6).multiplyScalar(wk * 0.25));
  warnings = [];
  const wasCrashed = fm.phase === 'crashed';
  if (wasCrashed && !mission?.done) { crashT += dt; const r = racing(); if (mission instanceof FirstFlight) { if (crashT > 1.4) respawn(); } else if (r) { if (crashT > 1.1) comeBack(r); } else if (mission instanceof TagSolo) { if (crashT > 1.1) tagBack(mission); } else if (crashT > 1.2 && !menuOpen) { menuOpen = true; menuSel = 0; } } else crashT = 0;
  // Immersive 360 with a stabilised drone: it faces where you look. The yaw stick turns your frame of reference.
  const immersive = view === 'imm' && renderer.xr.isPresenting && imm.has;
  if (immersive && !fm.manual && fm.phase !== 'rth' && fm.phase !== 'crashed') {
    tmpE.setFromQuaternion(imm.headQ, 'YXZ');
    imm.yawOff -= s.yaw * THREE.MathUtils.degToRad(fm.mode.yawRate) * dt;
    fm.yaw = imm.yawOff + tmpE.y;
    s = { ...s, yaw: 0 };
  }
  lastSticks = s;

  acc += dt; let n = 0;
  while (acc >= STEP && n++ < 10) {
    acc -= STEP;
    const p = world.body.translation(); fm.pos.set(p.x, p.y, p.z); pp.copy(fm.pos); pq.copy(fm.quat); py = fm.yaw;
    rest = Math.max(0, rest - 1); fm.step(STEP, s, rest ? fm.pos.y - fm.drone.radius : ground, onGround || rest > 0);      // rest: standing on a car roof or a deck

    if (fm.armed) {
      const look = 0.6;
      if (Number.isNaN(world.groundAt(fm.pos.x + fm.vel.x * look, fm.pos.z))) { fm.vel.x *= -0.2; addWarn('BOUNDARY'); }
      if (Number.isNaN(world.groundAt(fm.pos.x, fm.pos.z + fm.vel.z * look))) { fm.vel.z *= -0.2; addWarn('BOUNDARY'); }
      if (fm.pos.y - fm.home.y >= (world.capital ? 350 : ALT_LIMIT) && fm.vel.y > 0) { fm.vel.y = 0; addWarn('ALTITUDE LIMIT'); }
      if (easy()) keepOff(fm, world, life);
      else if (fm.drone.avoidance && !fm.manual && fm.mode.id !== 'S') {
        const v = fm.vel.length();
        if (v > 0.5) {
          dir.copy(fm.vel).normalize(); const stop = v * v / (2 * fm.mode.accel) + 2;
          const d = Math.min(world.probe(fm.pos, dir, stop + 3), life?.ahead(fm.pos, dir, stop + 3) ?? Infinity);
          if (d < stop) { const allowed = Math.max(dir.y < -0.7 ? 1.2 : 0, Math.sqrt(Math.max(0, 2 * fm.mode.accel * (d - 2))));      /* going down it slows for the ground, it does not refuse to land */ fm.vel.multiplyScalar(Math.min(1, allowed / v)); if (dir.y > -0.7) addWarn('OBSTACLE · BRAKING'); }
        }
      }
    }

    before.copy(fm.vel);
    world.body.setLinvel(fm.vel, true);
    world.physics.step();
    const lv = world.body.linvel(); after.set(lv.x, lv.y, lv.z);
    const impact = tmp.subVectors(before, after).length();
    if (fm.armed && !easy() && fm.phase !== 'takeoff' && impact > (fm.manual ? 5 : 3.5)) { fm.crash(); hitBy = world.isTree(fm.pos, before, fm.drone.radius) ? 'HIT A TREE' : ''; }
    fm.vel.copy(after);
    const bp = world.body.translation(), hit = life?.touch(tmp.set(bp.x, bp.y, bp.z), fm.drone.radius);      // cars, people, boats, birds, aircraft
    if (hit) {
      const vn = (fm.vel.x - hit.vx) * hit.nx + (fm.vel.y - hit.vy) * hit.ny + (fm.vel.z - hit.vz) * hit.nz; world.body.setTranslation({ x: bp.x + hit.nx * hit.pen, y: bp.y + hit.ny * hit.pen, z: bp.z + hit.nz * hit.pen }, true);
      if (vn < 0) { fm.vel.x -= vn * 1.25 * hit.nx; fm.vel.y -= vn * 1.25 * hit.ny; fm.vel.z -= vn * 1.25 * hit.nz; } if (fm.armed && !easy() && (-vn > (fm.manual ? 5 : 3.5) || hit.what === 'rotor')) { fm.crash(); hitBy = `HIT A${hit.what === 'airship' ? 'N' : ''} ${hit.what.toUpperCase()}`; } else if (hit.ny > 0.7) rest = 3;
    }
  }
  const p1 = world.body.translation(); fm.pos.set(p1.x, p1.y, p1.z);
  { const k = Math.min(1, acc / STEP); rp.lerpVectors(pp, fm.pos, k); rq.slerpQuaternions(pq, fm.quat, k); ry = py + Math.atan2(Math.sin(fm.yaw - py), Math.cos(fm.yaw - py)) * k; }
  bank += ((fm.drone.immersive && !fm.manual ? fm.tiltR * 0.38 : 0) - bank) * (1 - Math.exp(-dt * 7)); const vk = Math.min(1, fm.vel.length() / Math.max(8, fm.mode.vmax)); fovK += (vk * vk * 6 - fovK) * (1 - Math.exp(-dt * 2.5)); shakeT = Math.max(0, shakeT - dt); if (fm.phase === 'flying' || fm.phase === 'takeoff') { flown = true; airT += dt; } else if (fm.phase === 'landed') airT = 0;
  if (immersive && fm.phase === 'rth') { tmpE.setFromQuaternion(imm.headQ, 'YXZ'); imm.yawOff = fm.yaw - tmpE.y; }   // the autopilot turns the drone: your view turns with it

  const eye = tmp.copy(pilot).add(new THREE.Vector3(0, 1.7, 0)), toD = fm.pos.clone().sub(eye); los.dist = toD.length();
  const blocked = world.probe(eye, toD.clone().normalize(), los.dist) < los.dist - fm.drone.radius * 2;
  const range = fm.drone.sight ?? 250;
  los.visible = !blocked && los.dist <= range; los.reason = blocked ? 'BLOCKED' : los.dist > range ? 'TOO FAR' : null;
  los.lostFor = los.visible ? 0 : los.lostFor + dt;
  if (view === 'los' && !los.visible && fm.armed) addWarn(los.lostFor > 3 ? 'VLOS RULE BROKEN' : 'CAN’T SEE DRONE');

  if (fm.armed) { const v = fm.vel.length(); trip.s += dt; trip.m += v * dt; trip.top = Math.max(trip.top, v); }
  const wasDone = !!mission?.done;
  if (rivals && (racing() || roaming())) { const h = fm.armed ? rivals.touch(dt, fm) : null; if (h) shoved(h); }
  if (mission && !mission.done) {
    if (!wasCrashed && fm.phase === 'crashed') mission.onCrash(env());
    else mission.update(dt, env());
  }
  if (fm.armed || fm.phase === 'crashed') film.record(dt, fm.pos, fm.quat, fm.throttleOut, fm.phase === 'crashed');
  if (!wasCrashed && fm.phase === 'crashed') { sound.crash(); input.buzz(1, 300); shakeT = 0.7; }
  if (mission) {
    for (const ev of mission.events.splice(0)) { if (ev === 'photo') sound.shutter(); else if (ev === 'tagged') sound.bump(0.6); else sound.chime(); input.buzz(0.5, 70); }
    if (mission.done && !wasDone) { const xp = bookTrip(); if (mission.result) mission.result.xp = xp; if (mission.result?.success) sound.success(); else sound.fail(); }
  }

  if (fm.battery < 0.2 && fm.armed) addWarn('LOW BATTERY');
  if (fm.battery < 0.15 && fm.armed && !fm.manual && !autoRthDone && fm.phase === 'flying') { fm.phase = 'rth'; autoRthDone = true; }
  if (fm.phase === 'rth') addWarn('RETURNING HOME');
  if (fm.phase === 'crashed') addWarn(hitBy || 'CRASHED');
  if (fm.armed && fm.cellV < 3.4) addWarn('LOW VOLTAGE');
  sound.lowBattery(fm.armed ? (fm.battery < 0.1 || fm.cellV < 3.3 ? 'critical' : fm.battery < 0.2 || fm.cellV < 3.5 ? 'low' : null) : null);

  const key = startKey(), hands = onDji() && input.source === 'gamepad' && !mission?.done && view !== 'desk';
  banner = hands && fm.phase === 'landed' ? `${words().arm}` : hands && fm.phase === 'landing' ? 'Landing · tap Pause or push the stick up to stop' : view === 'desk' && fm.phase === 'landed' && !fm.manual && !mission?.done ? 'Pull the lever up to take off' : mission?.done || touch && (fm.phase === 'crashed' || fm.phase === 'landing') ? null : touch && fm.phase === 'landed' ? (fm.flightTime < 1 ? innerHeight > innerWidth ? 'Left thumb up to take off. Sideways gives a wider view' : `${settings.v.stickMode === 1 ? 'Right' : 'Left'} thumb up to take off, down to land` : null) : fm.phase === 'landed' ? padLike() ? `Push the ${settings.v.stickMode === 1 ? 'right' : 'left'} stick up to take off` : 'Hold W to take off' : fm.phase === 'crashed' ? `Crashed · press ${key} to reset at home` : fm.phase === 'landing' ? `Landing · press ${key} to cancel` : null;
  if (mission instanceof FirstFlight && !mission.done) { const c = mission.coach(); banner = renderer.xr.isPresenting && fm.phase !== 'crashed' ? `${c.text}. ${c.why}` : null; }
  if (easy() && fm.phase === 'landed' && !mission?.done && !hands && view !== 'desk') banner = touch && !padLike() ? 'Slide a thumb up to fly' : padLike() ? 'Push a stick forward to fly' : 'Hold W to fly';
  if (roaming() && shoutT > 0) banner = shout;
  if (mission instanceof TagSolo && !mission.done && fm.phase !== 'landed') banner = fm.phase === 'crashed' ? 'Back in a moment' : mission.banner() ?? banner;
  { const r = racing(); if (r && !r.done) banner = raceBanner(r) ?? (fm.phase === 'crashed' || r.live && r.elapsed < 4 ? null : banner); }
  sound.update(fm.throttleOut, fm.armed, fm.drone.id, tmp.copy(fm.vel).sub(fm.wind).length(), fm.washing);
}
function addWarn(w: string) { if (!warnings.includes(w)) warnings.push(w); }

const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), X = new THREE.Vector3(1, 0, 0);
function updateDroneCam() {
  droneCam.position.copy(rp);
  if (fm.manual) droneCam.quaternion.copy(rq).multiply(tmpQ.setFromAxisAngle(X, THREE.MathUtils.degToRad(fm.camTilt)));
  else droneCam.quaternion.setFromEuler(tmpE.set(THREE.MathUtils.degToRad(gimbal), ry, bank, 'YXZ'));
  if (shakeT > 0 && !still) { const k = shakeT * shakeT * 0.07, t = performance.now() / 1000; droneCam.quaternion.multiply(tmpQ.setFromEuler(tmpE.set(Math.sin(t * 61) * k, Math.sin(t * 47 + 1) * k, Math.sin(t * 53 + 2) * k * 1.6))); }
  const f = fm.drone.vfov + (mission?.id === 'photo' || still ? 0 : fovK); if (Math.abs(droneCam.fov - f) > 0.02) { droneCam.fov = f; droneCam.updateProjectionMatrix(); }
}
/** The first second and a half: from just behind the drone into its camera. Any take-off skips it. */
const chaseP = new THREE.Vector3(), chaseQ = new THREE.Quaternion(), chaseD = new THREE.Vector3();
function intro(dt: number) {
  introT += fm.phase === 'landed' ? dt : dt * 5; const u = THREE.MathUtils.clamp(introT / 1.7, 0, 1), k = u * u * u * (u * (u * 6 - 15) + 10), size = Math.max(0.5, fm.drone.radius * 3.2); hudCanvas.style.opacity = String(THREE.MathUtils.clamp((u - 0.7) / 0.3, 0, 1));
  chaseD.set(Math.sin(ry) * 1.9 + Math.cos(ry) * 0.9, 1.05, Math.cos(ry) * 1.9 - Math.sin(ry) * 0.9).multiplyScalar(size * 1.5); const l = chaseD.length(), free = world.probe(fm.pos, tmpV.copy(chaseD).divideScalar(l), l); chaseP.copy(rp).addScaledVector(chaseD, Math.max(0.2, (free - 0.15) / l > 1 ? 1 : (free - 0.15) / l)); lookM.lookAt(chaseP, tmpV.copy(rp).addScaledVector(tmpD.set(-Math.sin(ry), 0, -Math.cos(ry)), size), THREE.Object3D.DEFAULT_UP); chaseQ.setFromRotationMatrix(lookM);
  droneCam.position.lerpVectors(chaseP, rp, k); droneCam.quaternion.copy(chaseQ.slerp(tmpQ.copy(droneCam.quaternion), k)); if (droneMesh) droneMesh.visible = droneCam.position.distanceTo(rp) > fm.drone.radius * 2.2; if (u >= 1) hudCanvas.style.opacity = '';
}
const tmpD = new THREE.Vector3();
function updateDroneMesh(dt: number) {
  if (!droneMesh) return;
  droneMesh.position.copy(rp); droneMesh.quaternion.copy(rq);
  spinProps(droneMesh, fm.throttleOut, fm.armed, dt);
  tmpE.setFromQuaternion(fm.quat, 'YXZ'); aimGimbal(droneMesh, fm.manual ? fm.camTilt : gimbal, fm.manual ? 0 : tmpE.x);
  const gnd = world.groundBelow(fm.pos), hgt = fm.pos.y - gnd;
  blob.position.set(rp.x, gnd + 0.03, rp.z); (blob.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(1 - hgt / 25, 0, 1);
}
const lookQ = new THREE.Quaternion(), lookM = new THREE.Matrix4();
function updateLosCam(dt: number) {
  lookM.lookAt(losCam.position, rp, THREE.Object3D.DEFAULT_UP); lookQ.setFromRotationMatrix(lookM);
  losCam.quaternion.slerp(lookQ, 1 - Math.exp(-dt * 5));
}

function extras(cam: THREE.Camera): Extras {
  const e = env(), t = mission?.target() ?? null;
  let target: Extras['target'] = null;
  if (t) {
    const v = t.clone().project(cam), behind = v.z > 1, x = behind ? -v.x : v.x, y = behind ? -v.y : v.y;
    const k = behind ? 3 / Math.max(Math.abs(x), Math.abs(y), 0.001) : 1;
    target = { x: x * k * 0.5 + 0.5, y: -y * k * 0.5 + 0.5, on: !behind && Math.abs(x) <= 1 && Math.abs(y) <= 1, dist: t.distanceTo(fm.pos) };
  }
  return { objective: mission && !(mission.id === 'free' && airT > 4 && !(mission instanceof Explore)) && !(mission instanceof Explore && mission.card) && !(mission instanceof FirstFlight && !renderer.xr.isPresenting) ? mission.objective(e) : null, target, flash: mission instanceof PhotoHunt ? mission.flashAmount : 0, result: mission?.result ?? null, card: mission instanceof Explore ? mission.card : null, resultKey: racing() ? `${party!.canStart ? `${startKey()}  ${tagging() ? 'play' : 'race'} again    ·    ` : ''}${exitKey()}  back to the room` : `${startKey()}  retry mission    ·    ${exitKey()}  back to hangar` };
}
function hudState(): HudState {
  const e = new THREE.Euler().setFromQuaternion(droneCam.quaternion, 'YXZ');
  const pxPerRad = 540 / Math.tan(THREE.MathUtils.degToRad(droneCam.fov / 2));
  const home = Math.hypot(fm.pos.x - fm.home.x, fm.pos.z - fm.home.z);
  return {
    hs: fm.speedH(), vs: fm.vel.y, alt: fm.pos.y - fm.home.y, agl: Math.max(0, fm.pos.y - world.groundBelow(fm.pos) - fm.drone.radius), home,
    heading: fm.heading(), battery: fm.battery, flightTime: fm.flightTime, mode: fm.mode.id, modeName: fm.mode.name, manual: fm.manual,
    phase: fm.phase, roll: fm.manual ? e.z : fm.tiltR, pitch: fm.manual ? e.x * pxPerRad / 600 : 0, drone: fm.drone.name,
    input: input.source === 'touch' ? 'Touch' : isQuest ? 'Quest controllers' : input.source === 'gamepad' ? 'Gamepad' : 'Keyboard',
    warnings, banner, wind: fm.wind.length(), signal: THREE.MathUtils.clamp(1 - home / 1500, 0.2, 1), camTilt: fm.manual ? fm.camTilt : gimbal,
    extras: extras(droneCam), menu: menuModel(), voltage: fm.voltage, cellV: fm.cellV, fps: settings.v.fps ? fpsAvg : null
  };
}

const gL = new THREE.Vector3(), gR = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3(), bm = new THREE.Matrix4();
function updateRemote() {
  const L = grips.find(g => g.hand === 'left')?.obj, R = grips.find(g => g.hand === 'right')?.obj;
  remote.visible = view === 'los' && !!L && !!R;
  if (!remote.visible || !L || !R) return;
  gL.copy(L.position); gR.copy(R.position);
  bx.subVectors(gR, gL).normalize(); by.set(0, 1, 0); bz.crossVectors(bx, by).normalize(); by.crossVectors(bz, bx);
  bm.makeBasis(bx, by, bz); remote.quaternion.setFromRotationMatrix(bm); remote.rotateX(0.35);
  remote.position.copy(gL).add(gR).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.02, 0));
  const [ls, rs] = remote.userData.sticks as THREE.Object3D[], s = input.sticks;
  ls.rotation.set(-s.throttle * 0.4, 0, -s.yaw * 0.4); rs.rotation.set(-s.pitch * 0.4, 0, -s.roll * 0.4);
}

/* ---------- frame ---------- */
let hudTick = 0;
let fpsAvg = 60, frames = 0;
const Y_AXIS = new THREE.Vector3(0, 1, 0), tmpV = new THREE.Vector3(), tmpQ2 = new THREE.Quaternion();
function frame(at?: number) {
  frames++;
  const now = at && at > 0 ? at : performance.now(), raw = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, raw); last = now;
  if (raw > 0) fpsAvg = fpsAvg * 0.95 + (1 / raw) * 0.05;
  const xr = renderer.xr.isPresenting;
  if (guns) { if (guns.live && !party?.inRoom) goHome(); else { if (!xr) input.update(); guns.frame(now); } return; }
  if (xr) {
    const session = renderer.xr.getSession()!; const pads: typeof input.xrGamepads = {};
    const xf = renderer.xr.getFrame(), ref = renderer.xr.getReferenceSpace();
    for (const src of session.inputSources) {
      const hand = src.handedness; if (!src.gamepad || (hand !== 'left' && hand !== 'right')) continue;
      pads[hand] = src.gamepad;
    }
    input.xrGamepads = pads;
    const vp = xf && ref ? xf.getViewerPose(ref) : null;                                                // your head, for immersive 360
    if (vp) { const o = vp.transform.orientation, p = vp.transform.position; imm.headQ.set(o.x, o.y, o.z, o.w); imm.headP.set(p.x, p.y, p.z); imm.has = true; }
  }
  const desk = state === 'flight' && view === 'desk' ? getDeck() : null;
  if (desk) { if (xr && imm.has) desk.body.worldToLocal(desk.head.copy(imm.headP)); if (xr) { desk.vr(dt, grips, input.xrGamepads); desk.thumbs(dt, rawSticks); } else desk.flat(dt, rawSticks); }
  dji.flying = state === 'flight' && !menuOpen && !mission?.done && !film.on && fm.phase !== 'crashed'; input.desk = desk ? desk.out : null; input.update(); rawSticks = input.raw;
  if (life && !(state === 'flight' && menuOpen)) { const c = world.bounds; life.update(dt, state === 'flight' ? rp : state === 'lobby' || state === 'briefing' && xr ? rig.position : tmpV.set((c.min.x + c.max.x) / 2, 30, (c.min.z + c.max.z) / 2), state === 'flight' ? rp : null, world.dark); }

  if (state === 'lobby' || (state === 'briefing' && xr)) { vrHome(dt); return; }
  if (state === 'boot' || state === 'hub') { if (state === 'hub') padHub(); if (!flat?.open) attract(dt); return; }
  if (state === 'briefing' && !xr) {                               // laptop: a short title card while shaders compile, then straight in
    briefT += dt; attract(dt); if (briefT > 1.4 && prepared) startFlight();
    return;
  }
  if ((film.on || !filmEl.hidden) && filmFrame(dt)) return;
  raceFrame(dt); simulate(dt); if (mission instanceof DailyDrill && mission.run && drillSeen !== mission) { drillSeen = mission; void daily?.landed(mission.result!.newBest); } coachUi(xr); afterUi(!!mission?.done && !xr && !touch && state === 'flight');
  if (state !== 'flight') return;          // simulate() may have sent us back to the hangar
  if (xr && mission?.done && view !== 'desk') view = 'fpv';   // results read best on the goggles screen
  if (droneMesh) droneMesh.visible = view === 'los'; updateDroneCam(); updateDroneMesh(dt); updateLosCam(dt); if (introT < 1.7 && view === 'fpv' && !xr) intro(dt); else if (hudCanvas.style.opacity) hudCanvas.style.opacity = ''; world.updateFence(fm.pos); world.followSun(rp); watchFps(raw, xr);

  pads.update(dt, !xr && !menuOpen && !mission?.done && view !== 'desk' && !anyDialog()); board.update(dt, xr ? renderer.xr.getSession() : null, !menuOpen && !mission?.done && view !== 'desk'); $('keys').hidden = xr || !!touch || pads.here || mission instanceof FirstFlight || menuOpen || !!mission?.done || view === 'los' || view === 'desk'; $('keys').classList.toggle('gone', flown); menuBtn.classList.toggle('calm', airT > 2);      // the key list leaves the moment you take off, and stays away
  qchat?.show(!!party?.inRoom && !xr && !roomUi!.open, state === 'flight' && (!!racing() || roaming())); if (touch) phoneUi(xr); menuBtn.hidden = !(state === 'flight' && !xr && (!touch || view === 'desk') && !mission?.done); hudEl.style.pointerEvents = menuOpen && !xr ? 'auto' : 'none';
  if (xr) {
    if (droneCam.aspect !== 16 / 9) { droneCam.aspect = 16 / 9; droneCam.updateProjectionMatrix(); }
    const hudOn = ++hudTick % 2 === 0;
    immHud.visible = view === 'imm';
    if (view === 'imm') {
      // your head is the drone's camera: the rig sits at the drone, turned so your head direction is the view direction
      if (needRecenter) { recenterImmersive(); needRecenter = false; }
      if (fm.manual) rig.quaternion.copy(rq).multiply(tmpQ.setFromAxisAngle(X, THREE.MathUtils.degToRad(fm.camTilt))).multiply(tmpQ2.copy(imm.neutralQ).invert());   // 360 camera on an acro drone
      else rig.quaternion.setFromAxisAngle(Y_AXIS, imm.yawOff);                                                                                                           // level, head-driven view
      rig.position.copy(rp).sub(tmpV.copy(imm.neutralP).applyQuaternion(rig.quaternion));
      rig.updateMatrixWorld(true); remote.visible = false; if (droneMesh) droneMesh.visible = false;
      immHud.scale.setScalar(settings.v.screen);
      if (hudOn) { drawHud(gogglesCtx, 1920, 1080, hudState(), true); goggles.hudTex.needsUpdate = true; }
      board.stand(world.scene, rig, imm.headP, imm.headQ); edges(qualityPreset(isQuest, isQuest3S).foveation); renderer.render(world.scene, xrCam);
    } else if (view === 'desk') {
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true); remote.visible = false; const D = getDeck();
      if (needRecenter && imm.has) { tmpE.setFromQuaternion(imm.headQ, 'YXZ'); D.recenter(imm.headP.x, imm.headP.y, imm.headP.z, tmpE.y); needRecenter = false; }
      renderFeed(goggles.rt); if (hudOn) { drawHud(gogglesCtx, 1920, 1080, hudState(), true); goggles.hudTex.needsUpdate = true; } D.update(dt, deskInfo());
      edges(Math.min(0.3, qualityPreset(isQuest, isQuest3S).foveation)); renderer.render(D.scene, xrCam);
    } else if (view === 'fpv') {
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true); remote.visible = false;
      if (needRecenter) { goggles.recenter(renderer.xr.getCamera()); needRecenter = false; }
      renderFeed(goggles.rt);
      if (hudOn) { drawHud(gogglesCtx, 1920, 1080, hudState(), true); goggles.hudTex.needsUpdate = true; }
      board.stand(goggles.scene, rig, imm.headP, imm.headQ); edges(0); renderer.render(goggles.scene, xrCam);
    } else {
      rig.position.copy(pilot); rig.rotation.set(0, pilotYaw, 0); rig.updateMatrixWorld(true); updateRemote();
      renderFeed(rcRt);
      if (hudOn) { drawRemoteHud(rcCtx, 960, 540, hudState()); rcTex.needsUpdate = true; }
      board.stand(world.scene, rig, imm.headP, imm.headQ);
      edges(qualityPreset(isQuest, isQuest3S).foveation); renderer.render(world.scene, xrCam);
    }
  } else {
    const W = innerWidth, H = innerHeight;
    if (view === 'desk') {
      const D = getDeck(); if (droneCam.aspect !== 16 / 9) { droneCam.aspect = 16 / 9; droneCam.updateProjectionMatrix(); } if (needRecenter) { D.recenter(0, 1.5, 0, 0); needRecenter = false; }
      renderFeed(goggles.rt); if (++hudTick % 2 === 0) { drawHud(gogglesCtx, 1920, 1080, hudState(), true); goggles.hudTex.needsUpdate = true; } D.update(dt, deskInfo()); hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
      D.cam.aspect = W / H; D.cam.fov = W / H < 1 ? 84 : 58; D.cam.updateProjectionMatrix(); renderer.render(D.scene, D.cam);
    } else if (view !== 'los') {
      if (droneCam.aspect !== W / H) { droneCam.aspect = W / H; droneCam.updateProjectionMatrix(); }
      if (droneMesh && introT >= 1.7) droneMesh.visible = false;
      draw(world.scene, droneCam, still ? 0 : THREE.MathUtils.clamp((fm.vel.length() - 9) / 16, 0, 1));
      if (touch) drawTouchHud(hudCtx, hudCanvas.width, hudCanvas.height, hudCanvas.width / W, hudState()); else drawHud(hudCtx, hudCanvas.width, hudCanvas.height, hudState());
    } else {
      if (losCam.aspect !== W / H) { losCam.aspect = W / H; losCam.updateProjectionMatrix(); }
      if (droneMesh) droneMesh.visible = true;
      renderer.render(world.scene, losCam);
      const rk = settings.v.remote / 1.3, tall = H > W, pw = touch ? tall ? W * 0.62 : Math.min(W * 0.3, H * 0.28 * 16 / 9) : Math.min(W * Math.min(0.62, 0.34 * rk * 0.8), 520 * rk), ph = pw * 9 / 16, px = (W - pw) / 2, py = touch ? tall ? H * 0.46 + 14 > H - ph - 190 ? 300 : H - ph - 190 : 72 : 28;   // Settings › Remote screen
      if (droneCam.aspect !== 16 / 9) { droneCam.aspect = 16 / 9; droneCam.updateProjectionMatrix(); }
      if (droneMesh) droneMesh.visible = false;
      renderer.setScissorTest(true); renderer.setScissor(px, py, pw, ph); renderer.setViewport(px, py, pw, ph);
      renderer.render(world.scene, droneCam);
      renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
      const dpr = hudCanvas.width / W, v = fm.pos.clone().project(losCam);
      const on = v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
      const sx = (v.z < 1 ? v.x : -v.x) * 0.5 + 0.5, sy = -(v.z < 1 ? v.y : -v.y) * 0.5 + 0.5;
      drawLosHud(hudCtx, hudCanvas.width, hudCanvas.height, {
        visible: los.visible, reason: los.reason, lostFor: los.lostFor, dist: los.dist, alt: fm.pos.y - fm.home.y, hs: fm.speedH(), battery: fm.battery,
        marker: { x: sx * W * dpr, y: sy * H * dpr, on }, pip: { x: px * dpr, y: (H - py - ph) * dpr, w: pw * dpr, h: ph * dpr },
        mode: `${fm.mode.id} · ${fm.mode.name.toUpperCase()}`, warnings: warnings.filter(w => !w.startsWith('CAN') && !w.startsWith('VLOS')), banner, range: fm.drone.sight ?? 250,
        extras: extras(losCam), menu: menuModel()
      }, touch ? hudCanvas.width / W : 0);
    }
  }
}
/* ---------- start screen: a slow orbit over the city with a drone in the foreground ---------- */
let heroDrone: DroneModel | null = null, heroT = 0, heroSize = 0.3, heroIn = 0, studio: THREE.Texture | null = null;
const heroCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 5000), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function studioTex() { return studio ??= new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture; }
/** The chosen drone, lit by studio reflections so it reads well at any hour of the day. */
function swapHero() {
  stopAttract();
  heroDrone = buildDrone(DRONES[pickState.droneIdx].id); const z = new THREE.Box3().setFromObject(heroDrone).getSize(new THREE.Vector3()); heroSize = Math.hypot(z.x, z.z);
  setReflections(heroDrone, studioTex(), 1.1); world.scene.add(heroDrone); heroIn = still ? 1 : 0;
}
function attract(dt: number) {
  if (!heroDrone) swapHero(); const drone = heroDrone!;
  if (!still) heroT += dt; heroIn = Math.min(1, heroIn + dt * 2.5); if (hub && !hub.dragging && !still) hub.spin += dt * 0.25;
  const c = world.bounds.getCenter(tmpV), W = innerWidth, H = innerHeight, a = 0.7 + heroT * 0.02, R = Math.min(300, (world.bounds.max.x - world.bounds.min.x) * 0.52), full = state !== 'boot';
  heroCam.aspect = W / H; heroCam.position.set(c.x + Math.sin(a) * R, 135 + Math.sin(heroT * 0.11) * 8, c.z + Math.cos(a) * R); heroCam.lookAt(c.x, 45, c.z); heroCam.updateProjectionMatrix(); heroCam.updateMatrixWorld(true);
  const e = 1 - (1 - heroIn) ** 3, wide = W > 900, dist = heroSize * Math.max(1.9, wide ? 3.2 / heroCam.aspect : 1.22 / heroCam.aspect) * (1.25 - 0.25 * e) * (full ? 1 : 1.3);
  const side = full && H < 500 && W > H;      // phone on its side: the buttons are on the right, the drone goes left
  drone.position.set(side ? -dist * Math.tan(THREE.MathUtils.degToRad(heroCam.fov / 2)) * heroCam.aspect * 0.5 : full || !wide ? 0 : heroSize * 0.55, heroSize * ((full ? wide ? 0.2 : 0.42 : 0.3) + Math.sin(heroT * 1.1) * 0.015), -dist).applyMatrix4(heroCam.matrixWorld);
  drone.quaternion.copy(heroCam.quaternion).multiply(tmpQ2.setFromEuler(tmpE.set(0.5, 0, Math.sin(heroT * 0.5) * 0.04, 'YXZ'))).multiply(tmpQ.setFromAxisAngle(Y_AXIS, 2.6 + (hub?.spin ?? 0)));
  spinProps(drone, 0.35, true, dt); world.followSun(heroCam.position);
  if (DESK_PAGE && state === 'boot') { deskPreview(dt); return; } draw(world.scene, heroCam, 0);
}
function stopAttract() { if (heroDrone) { freeModel(heroDrone); heroDrone = null; } }
/** High graphics on a screen goes through the camera look (glow, vignette, speed blur); everything else straight out. */
function draw(scene: THREE.Scene, cam: THREE.Camera, speed: number) { if (!isTouch && !isQuest && qualityPreset(isQuest, isQuest3S).name === 'high') (post ??= new Post(renderer)).render(scene, cam, world.dark, speed); else renderer.render(scene, cam); }
let rawSticks = input.sticks;
function deskInfo() { return { alt: fm.pos.y - fm.home.y, vs: fm.vel.y, speed: fm.speedH(), heading: fm.heading(), battery: fm.battery, phase: fm.phase, mode: fm.mode.name, pos: rp, yaw: fm.manual ? new THREE.Euler().setFromQuaternion(rq, 'YXZ').y : ry, home: fm.home, ground: world.base(rp.x, rp.z), target: mission?.target() ?? null, lift: 0, fly: flown }; }
/** vr.html before you start: the desk itself, with the lever moving, seen from the side. */
const lookCam = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 60);
function deskPreview(dt: number) {
  const D = getDeck(), W = innerWidth, H = innerHeight, wide = W > 860; D.demo(still ? 0 : dt); if (heroDrone) heroDrone.visible = false; const keep = [droneCam.position.clone(), droneCam.quaternion.clone()] as const; droneCam.position.copy(heroCam.position); droneCam.quaternion.copy(heroCam.quaternion); if (frames % 2) renderFeed(goggles.rt); droneCam.position.copy(keep[0]); droneCam.quaternion.copy(keep[1]);
  if (frames < 4) goggles.hudCanvas.getContext('2d')!.clearRect(0, 0, 1920, 1080); D.recenter(0, 1.5, 0, 0); const h = world.home; D.update(dt, { alt: 38 + D.lever * 22, vs: D.lever * 5, speed: 0, heading: 0, battery: 0.86, phase: 'flying', mode: 'Normal', pos: rp.set(h.x + Math.sin(heroT * 0.05) * 90, h.y + 60 + D.lever * 40, h.z - Math.cos(heroT * 0.05) * 90), yaw: heroT * 0.05, home: h, ground: world.base(h.x, h.z), target: null, lift: 0, fly: true });
  const a = Math.sin(heroT * 0.16) * 0.16; lookCam.aspect = W / H; lookCam.position.set(wide ? -0.62 + a : a, 1.72, wide ? 0.66 : 1.0); lookCam.lookAt(wide ? -0.42 : 0, 0.98, -0.62); if (wide) lookCam.setViewOffset(W, H, -W * 0.2, 0, W, H); else lookCam.setViewOffset(W, H, 0, H * 0.24, W, H); lookCam.fov = wide ? 46 : 62; lookCam.updateProjectionMatrix(); renderer.render(D.scene, lookCam);
}
// the desk with a mouse or a finger
canvas.addEventListener('pointerdown', e => { if (state === 'flight' && view === 'desk' && !menuOpen && deck?.pointer('down', e.pointerId, e.clientX, e.clientY)) { sound.start(); canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; } });
canvas.addEventListener('pointermove', e => { if (state !== 'flight' || view !== 'desk' || !deck) { if (canvas.style.cursor) canvas.style.cursor = ''; return; } if (!deck.pointer('move', e.pointerId, e.clientX, e.clientY) && e.pointerType === 'mouse') canvas.style.cursor = deck.hover(e.clientX, e.clientY) ? 'grab' : ''; });
for (const n of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(n, e => { deck?.pointer('up', e.pointerId, e.clientX, e.clientY); canvas.style.cursor = ''; });
canvas.style.touchAction = 'none';
/** Gamepad on the hangar screen: stick = mission, shoulder buttons = drone, A = launch. */
function padHub() {
  if (input.source !== 'gamepad' || !hub?.open) return;
  if (hub.listing) { if (input.nav) hub.step(input.nav); if (input.justPressed('arm')) hub.press(); else if (input.justPressed('rth')) hub.act('close'); return; }
  if (hub.dialogOpen) return;
  if (input.nav) hub.step(input.nav); if (input.justPressed('tiltDown')) hub.act('prev'); if (input.justPressed('tiltUp')) hub.act('next'); if (input.justPressed('arm')) hub.act('launch');
}

/* ---------- frame-rate guard (Graphics on Auto): 3 s below target = one preset down ---------- */
let slowT = 0;
function watchFps(raw: number, xr: boolean) {
  if (settings.v.quality !== 'auto' || raw > 0.5 || document.hidden) return;
  const rate = xr ? (renderer.xr.getSession() as (XRSession & { frameRate?: number }) | null)?.frameRate ?? 72 : 53;
  slowT = 1 / raw < rate * 0.85 ? slowT + raw : Math.max(0, slowT - raw * 2);
  if (slowT > 3 && qualityPreset(isQuest, isQuest3S).name !== 'low') { guard.drop++; slowT = -4; applyQuality(); resize(); }
}
/** VR home and pre-flight: standing at the launch point in the city, panel in front. */
function vrHome(dt: number) {
  edges(0.25);
  const h = world.home, g = world.groundAt(h.x, h.z); rig.position.set(h.x, Number.isNaN(g) ? h.y : g, h.z); rig.rotation.set(0, world.homeYaw, 0); rig.updateMatrixWorld(true); remote.visible = false;
  if (input.justPressed('recenter')) vr!.recenter();
  const s = input.sticks; vr!.update(dt, { p: imm.headP, q: imm.headQ, has: imm.has }); vr!.keys({ nav: input.nav, side: Math.abs(s.yaw) > Math.abs(s.roll) ? s.yaw : s.roll, a: input.justPressed('arm'), b: input.justPressed('rth') });
  if (state === 'briefing' && prepared && launchQueued) { launchQueued = false; startFlight(); return; }
  tmpV.copy(rig.position); tmpV.y += 1.6; world.updateWeather(dt, tmpV); world.followSun(rig.position);
  renderer.render(world.scene, xrCam);
}
function renderFeed(rt: THREE.WebGLRenderTarget) {
  if (droneMesh) droneMesh.visible = false;
  const prev = renderer.getRenderTarget();            // in VR this is the headset's framebuffer: put it back afterwards
  renderer.xr.enabled = false;
  renderer.setRenderTarget(rt); renderer.render(world.scene, droneCam); renderer.setRenderTarget(prev);
  renderer.xr.enabled = true;
  if (droneMesh) droneMesh.visible = view === 'los';
}

function resize() {
  if (renderer.xr.isPresenting) return;
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); droneCam.aspect = w / h; droneCam.updateProjectionMatrix(); losCam.aspect = w / h; losCam.updateProjectionMatrix();
  const dpr = Math.min(devicePixelRatio, 2); hudCanvas.width = Math.round(w * dpr); hudCanvas.height = Math.round(h * dpr);
}
addEventListener('resize', resize);

/* ---------- phone: buttons and sheets follow the flight ---------- */
function phoneUi(xr: boolean) {
  const T = touch!, r = mission?.result ?? null, done = !!mission?.done, crashed = fm.phase === 'crashed', pad = input.source === 'gamepad';
  T.show(!xr && !menuOpen && !done && !pad && view !== 'desk'); keepAwake(!xr && !menuOpen && !done);
  if (xr) { T.sheet(null); return; } queueMicrotask(() => T.choose(pad && (menuOpen || done) ? done ? 0 : menuSel : -1));
  if (done && r) T.sheet({ title: r.title, sub: [racing() ? party!.canStart ? '' : party!.state.phase === 'race' ? 'Others are still flying' : party!.isHost ? '' : 'The host starts the next round' : r.success ? 'Mission complete' : 'Mission over', r.medal ? `${r.medal} medal` : '', r.newBest ? 'new best' : '', r.xp ? `+${r.xp} XP` : ''].filter(Boolean).join(' · '), bad: !r.success, rows: r.rows, tip: r.tip, items: [...(racing() ? party!.canStart ? [{ label: tagging() ? 'Play again' : 'Race again', act: raceAgain }] : [] : [{ label: 'Fly again', act: retryMission }]), ...extrasNow(), { label: racing() ? 'Back to the room' : 'Back to hangar', act: goHome }] });
  else if (menuOpen) T.sheet({ title: racing() ? tagging() ? 'The game goes on' : 'The race goes on' : crashed ? 'You crashed' : 'Paused', bad: crashed && !racing(), items: menuItems() });
  else T.sheet(null);
  const auto = fm.phase === 'landing' || fm.phase === 'rth', land = fm.phase === 'landed';
  T.btn('arm', racing() && (!racing()!.live || crashed) ? null : land ? 'Take off' : crashed || fm.manual ? null : fm.phase === 'landing' ? 'Stop landing' : 'Land'); T.btn('rth', land || crashed || fm.manual || mission?.id === 'last10' || racing() ? null : fm.phase === 'rth' ? 'Stop' : 'Home', auto);
  const m1 = settings.v.stickMode === 1; T.hint('left', m1 ? 'Forward, turn' : easy() ? 'Up, sideways' : 'Up, down, turn'); T.hint('right', m1 ? 'Up, sideways' : easy() ? 'Fly, turn' : 'Move');
  T.btn('mode', fm.drone.modes.length > 1 ? fm.mode.name : null, fm.manual); T.btn('view', mission?.forceView ? null : view === 'los' ? 'Camera' : 'Outside'); T.el.classList.toggle('calm', fm.flightTime > 12);
}

// test hook: lets automated checks read and drive the sim
(window as unknown as { __sim: unknown }).__sim = { THREE, drones: DRONES, pilot, fm, world, los, input, renderer, droneCam, guard, log, qualityName: () => qualityPreset(isQuest, isQuest3S).name, get state() { return state; }, get menu() { return { open: menuOpen, sel: menuSel }; }, get frames() { return frames; }, perf, get mission() { return mission; }, get party() { return party; }, get rivals() { return rivals; }, get view() { return view; }, remote, get sticks() { return lastSticks; }, get warn() { return warnings; }, imm, settings, rig, launch: (c: LaunchConfig) => onLaunch(c), vr: () => vr, hub: () => hub, flat: () => flat, get route() { return route; }, get life() { return life; }, desk: () => deck, rp, grips, draw: () => post, setView: (v: View) => { view = v; needRecenter = true; if (v === 'desk') getDeck().live(); } };
