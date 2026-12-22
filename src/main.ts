import * as THREE from 'three';
import { World, ALT_LIMIT } from './world';
import { DRONES } from './drones';
import { FlightModel } from './flight';
import { Input } from './input';
import { drawHud, drawRemoteHud, drawLosHud, menuRects, type HudState, type Extras, type Menu } from './hud';
import { Goggles } from './goggles';
import { FlatPlanner } from './planner2d';
import { customActive, loadCustomWorld, clearCustomWorld, mountWorldImport, worldId, worldKind, setKind } from './worldimport';
import { log, book, rank } from './logbook';
import type { CustomWorld } from './world';
import { planFromHash, loadPlanLocal, savePlanLocal, type Plan } from './plan';
import { MotorSound } from './audio';
import { aimGimbal, buildDrone, buildRemote, setReflections, spinProps, type DroneModel } from './models';
import { createLobby } from './lobby';
import { Briefing } from './briefing';
import { createMission, setMissionWorld, PhotoHunt, type Mission, type MissionEnv, type Waypoint } from './missions';
import { settings, qualityPreset, guard } from './settings';
import './style.css';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type View = 'fpv' | 'los' | 'imm';   // goggles screen · controller line of sight · immersive 360 (head tracked)
type AppState = 'boot' | 'lobby' | 'briefing' | 'flight';
interface LaunchConfig { droneIdx: number; missionIdx: number; view: View; waypoints: Waypoint[]; }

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
const immHud = new THREE.Mesh(visorGeo, new THREE.MeshBasicMaterial({ map: goggles.hudTex, transparent: true, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false }));
immHud.renderOrder = 999; immHud.visible = false; xrCam.add(immHud);

const world = new World();
const input = new Input();
const sound = new MotorSound();
let lobby: Awaited<ReturnType<typeof createLobby>> | null = null;
let briefing: Briefing | null = null;
let state: AppState = 'boot';
let WORLD_ID = 'city';
let planReady = false, flat: FlatPlanner | null = null;
const flatBtn = document.createElement('button');
flatBtn.textContent = '🗺  Flat planner (laptop)'; flatBtn.hidden = true;
flatBtn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:6;padding:12px 18px;border-radius:12px;border:1px solid #3fd0ff;background:rgba(8,20,30,.88);color:#9fe6ff;font:600 15px "Space Grotesk",system-ui,sans-serif;cursor:pointer';
document.body.appendChild(flatBtn);
flatBtn.onclick = () => { flatBtn.blur(); flat?.show(); flatBtn.hidden = true; };
let cfg: LaunchConfig = { droneIdx: 0, missionIdx: 0, view: 'fpv', waypoints: [] };
let view: View = 'fpv';
const fm = new FlightModel(DRONES[0]);
let mission: Mission | null = null;
let droneMesh: DroneModel | null = null;
let gimbal = 0;
let autoRthDone = false;
const pilot = new THREE.Vector3();
const VISUAL_RANGE: Record<string, number> = { avata2: 300, mini4pro: 220, mavic3pro: 400, neo: 140 };
const los = { visible: true, reason: null as string | null, lostFor: 0, dist: 0 };

const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2;

/* ---------- device detection ---------- */
const isQuest = /OculusBrowser|Quest/i.test(navigator.userAgent), isQuest3S = /Quest 3S/i.test(navigator.userAgent);
const deviceName = isQuest ? (/Quest 3S/i.test(navigator.userAgent) ? 'Meta Quest 3S' : 'Meta Quest 3') : 'PC';
let vrSupported = false;
const startKey = () => isQuest || input.source === 'quest' || input.source === 'gamepad' ? 'A' : 'Enter';
const padLike = () => isQuest || input.source === 'quest' || input.source === 'gamepad';
const exitKey = () => padLike() ? 'B' : 'Esc';

/* ---------- graphics preset (Settings › Graphics) ---------- */
function applyQuality() {
  const q = qualityPreset(isQuest, isQuest3S);
  if (!renderer.xr.isPresenting) renderer.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));
  goggles.setQuality(q.feed[0], q.feed[1], q.samples);
  renderer.shadowMap.enabled = q.shadows;
  if (world.city) world.setRich(q.name === 'high');
  renderer.xr.setFoveation(q.foveation);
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
  const src = isQuest || input.source === 'quest' ? 'quest' : input.source === 'gamepad' || [...(navigator.getGamepads?.() ?? [])].some(Boolean) ? 'gamepad' : 'keyboard';
  return ({
    keyboard: [['W / S', 'throttle (climb / descend)'], ['A / D', 'yaw'], ['↑ ↓ ← →', 'pitch / roll'], ['Enter', 'take off · land · reset'], ['H', 'return to home'], ['M', 'flight mode'], ['V', 'FPV ↔ line of sight'], ['R / F', 'camera tilt'], ['Esc', 'back to cockpit']],
    gamepad: [['Left stick', 'throttle · yaw (Mode 2)'], ['Right stick', 'pitch · roll'], ['A', 'take off · land · reset'], ['B', 'return to home'], ['X', 'flight mode'], ['Y', 'FPV ↔ line of sight'], ['LB / RB', 'camera tilt'], ['Esc', 'back to cockpit']],
    quest: [['Left stick', 'throttle · yaw (Mode 2)'], ['Right stick', 'pitch · roll'], ['A', 'take off · land · reset'], ['B', 'return to home'], ['X', 'flight mode'], ['Y', 'FPV ↔ line of sight'], ['Grip L / R', 'camera tilt · both = recenter']]
  } as Record<string, [string, string][]>)[src];
}
function controlsHelp() {
  const rows = controlRows(), name = isQuest ? 'Quest controllers' : rows[0][0] === 'Left stick' ? 'Gamepad' : 'Keyboard';
  $('controls').innerHTML = `<div class="ctitle">Controls · ${name}</div>` + rows.map(([k, v]) => `<div class="row"><kbd>${k}</kbd><span>${v}</span></div>`).join('');
}
function tickClock() {
  const n = new Date();
  $('clock').textContent = n.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('date').textContent = n.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
setInterval(tickClock, 1000); tickClock();
addEventListener('gamepadconnected', () => { controlsHelp(); lobby?.setDeviceLabel(isQuest ? deviceName.toUpperCase() : 'PC · GAMEPAD'); });
addEventListener('gamepaddisconnected', controlsHelp);

/* ---------- state changes ---------- */
function goLobby() {
  endFlight(); stopAttract();
  state = 'lobby'; $('menu').hidden = true; $('chip').hidden = renderer.xr.isPresenting; $('vr2').hidden = !vrSupported || renderer.xr.isPresenting;
  hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  menuOpen = false; menuBtn.hidden = true; hudEl.style.pointerEvents = 'none'; flatBtn.hidden = renderer.xr.isPresenting;
  lobby!.enter();
}
function onLaunch(c: LaunchConfig) {
  cfg = c; lobby!.leave(); flatBtn.hidden = true; state = 'briefing'; $('chip').hidden = true; $('vr2').hidden = true;
  const m = createMission(c.missionIdx, c.waypoints);
  briefing!.show({ drone: DRONES[c.droneIdx], mission: m.name, objectives: m.objectives, view: m.forceView ?? c.view, controls: controlRows().slice(0, 7), startKey: startKey() });
  mission = m; launchQueued = false;
  prepareFlight();
}
/** Runs during the 3 s briefing: builds the drone model, compiles shaders, builds the mission course. */
let prepared = false;
function prepareFlight() {
  prepared = false;
  const d = DRONES[cfg.droneIdx], t0 = performance.now();
  fm.setDrone(d); world.setDroneRadius(d.radius);
  const si = d.modes.findIndex(m => m.id === settings.v.startMode); if (si >= 0) fm.modeIdx = si;
  if (mission?.id === 'freestyle') { const mi = d.modes.findIndex(m => m.id === 'M'); if (mi >= 0) fm.modeIdx = mi; }      // Settings: start in Normal / Sport / Manual
  resetToHome(); gimbal = 0; fm.battery = 1;
  droneCam.fov = d.vfov; droneCam.updateProjectionMatrix();
  if (droneMesh) world.scene.remove(droneMesh);
  droneMesh = buildDrone(d.id); setReflections(droneMesh, world.envTex, world.envLevel); droneMesh.visible = false; world.scene.add(droneMesh);
  if (!blob.parent) world.scene.add(blob);
  blob.scale.setScalar(d.radius * 4.5);
  placePilot();
  try { world.scene.add(mission!.group); mission!.setup(env()); }
  catch (e) { console.error('mission setup failed, falling back to free ride', e); mission!.dispose(); mission = createMission(0, []); world.scene.add(mission.group); mission.setup(env()); }
  perf.setupMs = Math.round(performance.now() - t0);
  const done = () => { prepared = true; };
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
  if (fm.drone.id !== d.id) { fm.setDrone(d); }
  if (droneMesh) droneMesh.visible = true;
  autoRthDone = mission!.id === 'last10';
  state = 'flight'; needRecenter = true; sound.start();
}
function endFlight() {
  bookTrip();
  if (mission) { mission.dispose(); mission = null; }
  sound.update(0, false, 0);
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
  fm.reset(world.home, world.homeYaw); fm.home.copy(world.home);
  los.lostFor = 0;
}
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
function env(): MissionEnv { return { world, fm, los, pilotEye: pilot.clone().add(new THREE.Vector3(0, 1.7, 0)), droneCam, view }; }

$('fly').onclick = e => { (e.currentTarget as HTMLElement).blur(); if (state !== 'boot') return; sound.start(); goLobby(); };
async function enterVR() {
  try {
    const session = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    const qn = qualityPreset(isQuest, isQuest3S).name; renderer.xr.setFramebufferScaleFactor(qn === 'low' ? 0.8 : qn === 'medium' ? 0.9 : 1);
    await renderer.xr.setSession(session); sound.start(); applyQuality();
    if (state === 'boot') goLobby(); else { $('chip').hidden = true; $('vr2').hidden = true; }
    session.addEventListener('end', () => { input.xrGamepads = {}; remote.visible = false; if (state !== 'boot') goLobby(); });
  } catch (e) { $('vr').textContent = 'VR could not start'; console.warn(e); }
}
$('vr').onclick = e => { (e.currentTarget as HTMLElement).blur(); void enterVR(); };
$('vr2').onclick = e => { (e.currentTarget as HTMLElement).blur(); void enterVR(); };
addEventListener('keydown', e => { if (e.code === 'Escape' && state === 'briefing') goLobby(); });
canvas.addEventListener('click', () => { if (state === 'briefing') launchQueued = true; });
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
  controlsHelp(); renderLog();
  $('device').textContent = deviceName;
  try { vrSupported = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr'); } catch { vrSupported = false; }
  $('vr').hidden = !vrSupported; if (isQuest && vrSupported) { $('vr').classList.add('primary'); $('fly').classList.remove('primary'); }
  await Promise.all(['700 30px "JetBrains Mono"', '600 28px "Space Grotesk"'].map(f => document.fonts.load(f).catch(() => null)));
  const bar = (p: number, m: string) => { $<HTMLElement>('bar').style.width = `${Math.round(p * 100)}%`; $('loadmsg').textContent = m; };
  let customW: CustomWorld | null = customActive() ? await loadCustomWorld() : null;
  const linked = planFromHash()?.world, kindOf = { city: 'city', meridian: 'original' } as const;      // a shared route opens the city it was planned in
  if (!customW && (linked === 'city' || linked === 'meridian')) setKind(kindOf[linked]);
  const original = !customW && worldKind() === 'original';
  world.initSky(renderer, isQuest);
  try { await world.load((p, m) => bar(p * 0.85, m), customW ?? undefined, original); }
  catch (e) {
    if (!customW) throw e;
    console.error('custom world failed', e); await clearCustomWorld(); alert('Your world could not be loaded (' + (e as Error).message + '). Back to the built-in city.'); location.reload(); return;
  }
  WORLD_ID = worldId(customW); setMissionWorld(WORLD_ID);
  world.onEnv = () => { if (droneMesh) setReflections(droneMesh, world.envTex, world.envLevel); if (heroDrone) setReflections(heroDrone, world.envTex, 2.6); };
  bar(0.9, 'Building the cockpit');
  // a default 4-point route along the streets (never inside a building)
  const walk = world.streetWalk(world.home, 0); let far = -1, fd = 0; walk.dist.forEach((d, k) => { if (d > fd && d < 340) { fd = d; far = k; } });
  const path = far >= 0 ? walk.pathTo(far) : [world.home.clone()];
  const defaultRoute = [0.25, 0.5, 0.75, 1].map(f => path[Math.min(path.length - 1, Math.floor(path.length * f))]).map(p => ({ x: p.x, z: p.z }));
  const savedPlan = planFromHash() ?? loadPlanLocal();      // a plan from a shared link wins over the one saved in this browser
  lobby = await createLobby(renderer, { defaultRoute, city: world.city, home: world.home, deviceLabel: deviceName.toUpperCase(), onLaunch, groundAt: (x, z) => world.groundAt(x, z), lite: isQuest,
    ...(customW || original ? { center: { x: (world.bounds.min.x + world.bounds.max.x) / 2, z: (world.bounds.min.z + world.bounds.max.z) / 2 }, extent: Math.max(world.bounds.max.x - world.bounds.min.x, world.bounds.max.z - world.bounds.min.z) * 1.03 } : {}),
    onPlanChange: wps => { if (planReady) savePlanLocal({ v: 1, world: WORLD_ID, wps }); } });
  planReady = true;
  if (savedPlan?.wps.length && savedPlan.world === WORLD_ID) lobby.setPlan(savedPlan.wps);
  if (planFromHash()) history.replaceState(null, '', location.pathname + location.search);   // keep the address bar clean after loading
  const applyPlan = (p: Plan) => { lobby!.setPlan(p.wps); flat?.close(); };
  addEventListener('hashchange', () => { const p = planFromHash(); if (p) { applyPlan(p); history.replaceState(null, '', location.pathname + location.search); } });
  flat = new FlatPlanner({
    heightGrid: () => world.heightGrid(), groundAt: (x, z) => world.groundAt(x, z), home: world.home,
    getPlan: () => lobby!.getConfig().waypoints, setPlan: w => lobby!.setPlan(w.map(p => ({ ...p, action: '' }))),
    defaultSpeed: () => 8, worldId: () => WORLD_ID, extra: () => ({ drone: lobby!.getConfig().droneIdx, mission: lobby!.getConfig().missionIdx })
  });
  flat.onClose = () => { flatBtn.hidden = state !== 'lobby' || renderer.xr.isPresenting; };
  briefing = new Briefing(renderer);
  applyQuality();
  world.setWeather(settings.v.weather as 'clear');
  setInterval(() => world.updateSky(), 60000);
  bar(1, 'Ready');
  $('loading').hidden = true; $('start').hidden = false;
  mountWorldImport(document.querySelector('#menu .panel') as HTMLElement, customW);
  resize();
  renderer.setAnimationLoop(frame);
})();

/* ---------- simulation ---------- */
const STEP = 1 / 120;
let acc = 0, last = performance.now(), windT = 0, warnings: string[] = [], banner: string | null = null;
const before = new THREE.Vector3(), after = new THREE.Vector3(), dir = new THREE.Vector3(), tmp = new THREE.Vector3();
const WIND_DIR = new THREE.Vector3(1, 0, -1).normalize(); // from SW, blowing to NE
const turb = new THREE.Vector3();

let lastSticks = input.sticks;   // what the flight model last received (test hook)
function cycleView() {
  const order: View[] = fm.drone.immersive && renderer.xr.isPresenting ? ['fpv', 'imm', 'los'] : ['fpv', 'los'];
  view = order[(order.indexOf(view) + 1) % order.length]; if (view !== 'los') needRecenter = true;
}
function recenterImmersive() {
  imm.neutralQ.copy(imm.headQ); imm.neutralP.copy(imm.headP);
  tmpE.setFromQuaternion(imm.headQ, 'YXZ'); imm.yawOff = fm.yaw - tmpE.y;   // looking straight ahead = the way the drone faces
}

/* ---------- pause / crash menu: resume · respawn (same drone and mode) · restart mission · exit ---------- */
let menuOpen = false, menuSel = 0, crashT = 0;
interface MenuItem { label: string; act: () => void }
function menuItems(): MenuItem[] {
  const it: MenuItem[] = [];
  if (fm.phase !== 'crashed') it.push({ label: 'Resume', act: () => { menuOpen = false; } });
  it.push({ label: fm.phase === 'crashed' ? 'Respawn at home' : 'Respawn at home (same mode)', act: respawn });
  it.push({ label: 'Restart mission', act: retryMission });
  it.push({ label: 'Exit to cockpit', act: goLobby });
  return it;
}
function menuModel(): Menu | null {
  if (!menuOpen || state !== 'flight') return null;
  const it = menuItems(); menuSel = Math.min(menuSel, it.length - 1);
  return { title: fm.phase === 'crashed' ? 'CRASHED' : 'PAUSED', items: it.map(i => i.label), sel: menuSel, hint: padLike() ? 'stick: choose   ·   A: select   ·   B: close' : '↑ ↓ choose   ·   Enter select   ·   Esc close' };
}
function respawn() { bookTrip(); resetToHome(); fm.battery = 1; gimbal = 0; menuOpen = false; crashT = 0; }
function retryMission() {
  bookTrip();
  if (mission) mission.dispose();
  mission = createMission(cfg.missionIdx, cfg.waypoints); world.scene.add(mission.group);
  resetToHome(); fm.battery = 1; gimbal = 0; los.lostFor = 0; menuOpen = false; crashT = 0;
  try { mission.setup(env()); }
  catch (e) { console.error('mission setup failed, falling back to free ride', e); mission.dispose(); mission = createMission(0, []); world.scene.add(mission.group); mission.setup(env()); }
  autoRthDone = mission.id === 'last10'; if (mission.forceView) view = mission.forceView;
}
const menuBtn = document.createElement('button');
menuBtn.textContent = '☰  Menu · Esc'; menuBtn.hidden = true;
menuBtn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:5;padding:12px 18px;border-radius:12px;border:1px solid #3fd0ff;background:rgba(8,20,30,.85);color:#9fe6ff;font:600 15px "Space Grotesk",system-ui,sans-serif;cursor:pointer';
document.body.appendChild(menuBtn);
menuBtn.onclick = () => { menuBtn.blur(); if (state === 'flight' && !mission?.done) { menuOpen = !menuOpen; menuSel = 0; } };
const hudEl = document.getElementById('hud') as HTMLCanvasElement;
const menuAt = (e: MouseEvent) => { const r = hudEl.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height; return menuRects.findIndex(m => fx >= m.x && fx <= m.x + m.w && fy >= m.y && fy <= m.y + m.h); };
hudEl.addEventListener('mousemove', e => { if (menuOpen) { const i = menuAt(e); if (i >= 0) menuSel = i; } });
hudEl.addEventListener('click', e => { if (!menuOpen) return; const i = menuAt(e); if (i >= 0) menuItems()[i]?.act(); });

function simulate(dt: number) {
  let s = input.sticks;
  input.manualMode = fm.manual;
  if (mission?.done) {
    menuOpen = false;
    if (input.justPressed('arm')) { retryMission(); return; }
    if (input.justPressed('rth') || input.justPressed('menu')) { goLobby(); return; }
  } else if (menuOpen || input.justPressed('menu')) {
    if (input.justPressed('menu') && !menuOpen) { menuOpen = true; menuSel = 0; }
    else if (input.justPressed('menu') || (input.justPressed('rth') && fm.phase !== 'crashed')) menuOpen = false;
    else {
      const it = menuItems(); if (input.nav) menuSel = (menuSel + input.nav + it.length) % it.length;
      if (input.justPressed('arm')) it[Math.min(menuSel, it.length - 1)].act();
    }
    sound.update(0, false, 0); return;
  } else if (input.justPressed('arm')) {
    if (fm.phase === 'crashed') { bookTrip(); resetToHome(); }
    else if (fm.phase === 'landed') fm.arm();
    else if (!fm.manual) fm.phase = fm.phase === 'landing' ? 'flying' : 'landing';
  }
  if (input.justPressed('rth') && !fm.manual && fm.armed && mission?.id !== 'last10') fm.phase = fm.phase === 'rth' ? 'flying' : 'rth';
  if (input.justPressed('mode')) fm.cycleMode();
  if (input.justPressed('view') && !mission?.forceView) cycleView();
  if (input.justPressed('recenter')) { needRecenter = true; }
  const tiltDir = (input.isHeld('tiltUp') ? 1 : 0) - (input.isHeld('tiltDown') ? 1 : 0);
  if (fm.manual) fm.camTilt = THREE.MathUtils.clamp(fm.camTilt + tiltDir * 30 * dt, 0, 50);
  else gimbal = THREE.MathUtils.clamp(gimbal + tiltDir * 30 * dt, -90, 20);


  const p0 = world.body.translation(); fm.pos.set(p0.x, p0.y, p0.z);
  const ground = world.groundBelow(fm.pos), onGround = fm.pos.y - ground < fm.drone.radius + 0.08;
  // wind: slow gusts + turbulence; calmer down between buildings, stronger above the rooftops
  windT += dt;
  const gust = 4.2 + 1.6 * Math.sin(windT * 0.21) + 0.9 * Math.sin(windT * 0.83 + 1.3) + 0.6 * Math.sin(windT * 2.3 + 0.7);
  const shelter = THREE.MathUtils.clamp((fm.pos.y - ground) / 18, 0.3, 1) * (fm.pos.y - fm.home.y > 26 ? 1.25 : 1);
  const wk = gust * shelter * settings.v.wind * (mission?.windScale ?? 1) * (world.weather === 'rain' ? 1.3 : 1);
  world.updateWeather(dt, fm.pos);
  fm.wind.copy(WIND_DIR).multiplyScalar(wk).add(turb.set(Math.sin(windT * 1.7) * 0.6, Math.sin(windT * 1.3 + 2) * 0.35, Math.sin(windT * 2.1 + 4) * 0.6).multiplyScalar(wk * 0.25));
  warnings = [];
  const wasCrashed = fm.phase === 'crashed';
  if (wasCrashed && !mission?.done) { crashT += dt; if (crashT > 1.2 && !menuOpen) { menuOpen = true; menuSel = 0; } } else crashT = 0;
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
    const p = world.body.translation(); fm.pos.set(p.x, p.y, p.z);
    fm.step(STEP, s, ground, onGround);

    if (fm.armed) {
      const look = 0.6;
      if (Number.isNaN(world.groundAt(fm.pos.x + fm.vel.x * look, fm.pos.z))) { fm.vel.x *= -0.2; addWarn('BOUNDARY'); }
      if (Number.isNaN(world.groundAt(fm.pos.x, fm.pos.z + fm.vel.z * look))) { fm.vel.z *= -0.2; addWarn('BOUNDARY'); }
      if (fm.pos.y - fm.home.y >= ALT_LIMIT && fm.vel.y > 0) { fm.vel.y = 0; addWarn('ALTITUDE LIMIT'); }
      if (fm.drone.avoidance && !fm.manual && fm.mode.id !== 'S') {
        const v = fm.vel.length();
        if (v > 0.5) {
          dir.copy(fm.vel).normalize(); const stop = v * v / (2 * fm.mode.accel) + 2;
          const d = world.probe(fm.pos, dir, stop + 3);
          if (d < stop) { const allowed = Math.sqrt(Math.max(0, 2 * fm.mode.accel * (d - 2))); fm.vel.multiplyScalar(Math.min(1, allowed / v)); addWarn('OBSTACLE · BRAKING'); }
        }
      }
    }

    before.copy(fm.vel);
    world.body.setLinvel(fm.vel, true);
    world.physics.step();
    const lv = world.body.linvel(); after.set(lv.x, lv.y, lv.z);
    const impact = tmp.subVectors(before, after).length();
    if (fm.armed && fm.phase !== 'takeoff' && impact > (fm.manual ? 5 : 3.5)) fm.crash();
    fm.vel.copy(after);
  }
  const p1 = world.body.translation(); fm.pos.set(p1.x, p1.y, p1.z);
  if (immersive && fm.phase === 'rth') { tmpE.setFromQuaternion(imm.headQ, 'YXZ'); imm.yawOff = fm.yaw - tmpE.y; }   // the autopilot turns the drone: your view turns with it

  const eye = tmp.copy(pilot).add(new THREE.Vector3(0, 1.7, 0)), toD = fm.pos.clone().sub(eye); los.dist = toD.length();
  const blocked = world.probe(eye, toD.clone().normalize(), los.dist) < los.dist - fm.drone.radius * 2;
  const range = VISUAL_RANGE[fm.drone.id] ?? 250;
  los.visible = !blocked && los.dist <= range; los.reason = blocked ? 'BLOCKED' : los.dist > range ? 'TOO FAR' : null;
  los.lostFor = los.visible ? 0 : los.lostFor + dt;
  if (view === 'los' && !los.visible && fm.armed) addWarn(los.lostFor > 3 ? 'VLOS RULE BROKEN' : 'CAN’T SEE DRONE');

  if (fm.armed) { const v = fm.vel.length(); trip.s += dt; trip.m += v * dt; trip.top = Math.max(trip.top, v); }
  const wasDone = !!mission?.done;
  if (mission && !mission.done) {
    if (!wasCrashed && fm.phase === 'crashed') mission.onCrash(env());
    else mission.update(dt, env());
  }
  if (!wasCrashed && fm.phase === 'crashed') { sound.crash(); input.buzz(1, 300); }
  if (mission) {
    for (const ev of mission.events.splice(0)) { if (ev === 'photo') sound.shutter(); else sound.chime(); input.buzz(0.5, 70); }
    if (mission.done && !wasDone) { const xp = bookTrip(); if (mission.result) mission.result.xp = xp; if (mission.result?.success) sound.success(); else sound.fail(); }
  }

  if (fm.battery < 0.2 && fm.armed) addWarn('LOW BATTERY');
  if (fm.battery < 0.15 && fm.armed && !fm.manual && !autoRthDone && fm.phase === 'flying') { fm.phase = 'rth'; autoRthDone = true; }
  if (fm.phase === 'rth') addWarn('RETURNING HOME');
  if (fm.phase === 'crashed') addWarn('CRASHED');
  if (fm.armed && fm.cellV < 3.4) addWarn('LOW VOLTAGE');
  sound.lowBattery(fm.armed ? (fm.battery < 0.1 || fm.cellV < 3.3 ? 'critical' : fm.battery < 0.2 || fm.cellV < 3.5 ? 'low' : null) : null);

  const key = startKey();
  banner = mission?.done ? null : fm.phase === 'landed' ? `Press ${key} to ${fm.manual ? 'arm' : 'take off'}` : fm.phase === 'crashed' ? `Crashed · press ${key} to reset at home` : fm.phase === 'landing' ? `Landing · press ${key} to cancel` : null;
  sound.update(fm.throttleOut, fm.armed, Math.min(1, fm.drone.mass / 1), tmp.copy(fm.vel).sub(fm.wind).length(), fm.washing);
}
function addWarn(w: string) { if (!warnings.includes(w)) warnings.push(w); }

const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), X = new THREE.Vector3(1, 0, 0);
function updateDroneCam() {
  droneCam.position.copy(fm.pos);
  if (fm.manual) droneCam.quaternion.copy(fm.quat).multiply(tmpQ.setFromAxisAngle(X, THREE.MathUtils.degToRad(fm.camTilt)));
  else droneCam.quaternion.setFromEuler(tmpE.set(THREE.MathUtils.degToRad(gimbal), fm.yaw, 0, 'YXZ'));
}
function updateDroneMesh(dt: number) {
  if (!droneMesh) return;
  droneMesh.position.copy(fm.pos); droneMesh.quaternion.copy(fm.quat);
  spinProps(droneMesh, fm.throttleOut, fm.armed, dt);
  tmpE.setFromQuaternion(fm.quat, 'YXZ'); aimGimbal(droneMesh, fm.manual ? fm.camTilt : gimbal, fm.manual ? 0 : tmpE.x);
  const gnd = world.groundBelow(fm.pos), hgt = fm.pos.y - gnd;
  blob.position.set(fm.pos.x, gnd + 0.03, fm.pos.z); (blob.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(1 - hgt / 25, 0, 1);
}
const lookQ = new THREE.Quaternion(), lookM = new THREE.Matrix4();
function updateLosCam(dt: number) {
  lookM.lookAt(losCam.position, fm.pos, THREE.Object3D.DEFAULT_UP); lookQ.setFromRotationMatrix(lookM);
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
  return { objective: mission ? mission.objective(e) : null, target, flash: mission instanceof PhotoHunt ? mission.flashAmount : 0, result: mission?.result ?? null, resultKey: `${startKey()}  retry mission    ·    ${exitKey()}  back to cockpit` };
}
function hudState(): HudState {
  const e = new THREE.Euler().setFromQuaternion(droneCam.quaternion, 'YXZ');
  const pxPerRad = 540 / Math.tan(THREE.MathUtils.degToRad(droneCam.fov / 2));
  const home = Math.hypot(fm.pos.x - fm.home.x, fm.pos.z - fm.home.z);
  return {
    hs: fm.speedH(), vs: fm.vel.y, alt: fm.pos.y - fm.home.y, agl: Math.max(0, fm.pos.y - world.groundBelow(fm.pos) - fm.drone.radius), home,
    heading: fm.heading(), battery: fm.battery, flightTime: fm.flightTime, mode: fm.mode.id, modeName: fm.mode.name, manual: fm.manual,
    phase: fm.phase, roll: fm.manual ? e.z : fm.tiltR, pitch: fm.manual ? e.x * pxPerRad / 600 : 0, drone: fm.drone.name,
    input: isQuest ? 'Quest controllers' : input.source === 'gamepad' ? 'Gamepad' : 'Keyboard',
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
function frame() {
  frames++;
  const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
  if (raw > 0) fpsAvg = fpsAvg * 0.95 + (1 / raw) * 0.05;
  const xr = renderer.xr.isPresenting;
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
  input.update();

  if (state === 'boot' || state === 'lobby') { if (lobby && state === 'lobby') lobby.update(); else attract(dt); return; }
  if (state === 'briefing') {
    briefing!.update(dt, innerWidth / innerHeight);
    if (input.justPressed('arm')) launchQueued = true;              // pressed early: launch as soon as checks finish
    if (briefing!.ready && prepared && launchQueued) { launchQueued = false; startFlight(); }
    renderer.render(briefing!.scene, briefing!.camera);
    hudCtx.clearRect(0, 0, hudCanvas.width, hudCanvas.height);
    return;
  }

  simulate(dt);
  if (state !== 'flight') return;          // simulate() may have sent us back to the lobby
  if (xr && mission?.done) view = 'fpv';   // results read best on the goggles screen
  updateDroneCam(); updateDroneMesh(dt); updateLosCam(dt); world.updateFence(fm.pos); world.followSun(fm.pos); watchFps(raw, xr);

  menuBtn.hidden = !(state === 'flight' && !xr && !mission?.done); hudEl.style.pointerEvents = menuOpen && !xr ? 'auto' : 'none';
  if (xr) {
    if (droneCam.aspect !== 16 / 9) { droneCam.aspect = 16 / 9; droneCam.updateProjectionMatrix(); }
    const hudOn = ++hudTick % 2 === 0;
    immHud.visible = view === 'imm';
    if (view === 'imm') {
      // your head is the drone's camera: the rig sits at the drone, turned so your head direction is the view direction
      if (needRecenter) { recenterImmersive(); needRecenter = false; }
      if (fm.manual) rig.quaternion.copy(fm.quat).multiply(tmpQ.setFromAxisAngle(X, THREE.MathUtils.degToRad(fm.camTilt))).multiply(tmpQ2.copy(imm.neutralQ).invert());   // 360 camera on an acro drone
      else rig.quaternion.setFromAxisAngle(Y_AXIS, imm.yawOff);                                                                                                           // level, head-driven view
      rig.position.copy(fm.pos).sub(tmpV.copy(imm.neutralP).applyQuaternion(rig.quaternion));
      rig.updateMatrixWorld(true); remote.visible = false; if (droneMesh) droneMesh.visible = false;
      immHud.scale.setScalar(settings.v.screen);
      if (hudOn) { drawHud(gogglesCtx, 1920, 1080, hudState()); goggles.hudTex.needsUpdate = true; }
      renderer.render(world.scene, xrCam);
    } else if (view === 'fpv') {
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true); remote.visible = false;
      if (needRecenter) { goggles.recenter(renderer.xr.getCamera()); needRecenter = false; }
      renderFeed(goggles.rt);
      if (hudOn) { drawHud(gogglesCtx, 1920, 1080, hudState()); goggles.hudTex.needsUpdate = true; }
      renderer.render(goggles.scene, xrCam);
    } else {
      rig.position.copy(pilot); rig.rotation.set(0, pilotYaw, 0); rig.updateMatrixWorld(true); updateRemote();
      renderFeed(rcRt);
      if (hudOn) { drawRemoteHud(rcCtx, 960, 540, hudState()); rcTex.needsUpdate = true; }
      renderer.render(world.scene, xrCam);
    }
  } else {
    const W = innerWidth, H = innerHeight;
    if (view !== 'los') {
      if (droneCam.aspect !== W / H) { droneCam.aspect = W / H; droneCam.updateProjectionMatrix(); }
      if (droneMesh) droneMesh.visible = false;
      renderer.render(world.scene, droneCam);
      drawHud(hudCtx, hudCanvas.width, hudCanvas.height, hudState());
    } else {
      if (losCam.aspect !== W / H) { losCam.aspect = W / H; losCam.updateProjectionMatrix(); }
      if (droneMesh) droneMesh.visible = true;
      renderer.render(world.scene, losCam);
      const rk = settings.v.remote / 1.3, pw = Math.min(W * Math.min(0.62, 0.34 * rk * 0.8), 520 * rk), ph = pw * 9 / 16, px = (W - pw) / 2, py = 28;   // Settings › Remote screen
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
        mode: `${fm.mode.id} · ${fm.mode.name.toUpperCase()}`, warnings: warnings.filter(w => !w.startsWith('CAN') && !w.startsWith('VLOS')), banner, range: VISUAL_RANGE[fm.drone.id] ?? 250,
        extras: extras(losCam), menu: menuModel()
      });
    }
  }
}
/* ---------- start screen: a slow orbit over the city with a drone in the foreground ---------- */
let heroDrone: DroneModel | null = null, heroT = 0;
const heroCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.05, 5000), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function attract(dt: number) {
  if (!heroDrone) { heroDrone = buildDrone('avata2'); setReflections(heroDrone, world.envTex, 2.6); world.scene.add(heroDrone); }
  heroT += still ? 0 : dt; const c = world.bounds.getCenter(tmpV), W = innerWidth, H = innerHeight, a = 0.7 + heroT * 0.035, wide = W > 860;
  const R = Math.min(300, (world.bounds.max.x - world.bounds.min.x) * 0.52);
  heroCam.aspect = W / H; heroCam.position.set(c.x + Math.sin(a) * R, 135 + Math.sin(heroT * 0.11) * 8, c.z + Math.cos(a) * R); heroCam.lookAt(c.x, 45, c.z); heroCam.updateProjectionMatrix(); heroCam.updateMatrixWorld(true);
  heroDrone.position.set(wide ? 0.17 : 0, (wide ? 0.1 : 0.2) + Math.sin(heroT * 1.1) * 0.008, -1.05).applyMatrix4(heroCam.matrixWorld);
  heroDrone.quaternion.copy(heroCam.quaternion).multiply(tmpQ2.setFromEuler(tmpE.set(0.45 + Math.sin(heroT * 0.7) * 0.03, 2.5 + Math.sin(heroT * 0.23) * 0.25, Math.sin(heroT * 0.5) * 0.07, 'YXZ')));
  spinProps(heroDrone, 0.5, true, dt); world.followSun(heroCam.position);
  renderer.render(world.scene, heroCam);
}
function stopAttract() { if (heroDrone) { world.scene.remove(heroDrone); heroDrone = null; } }

/* ---------- frame-rate guard (Graphics on Auto): 3 s below target = one preset down ---------- */
let slowT = 0;
function watchFps(raw: number, xr: boolean) {
  if (settings.v.quality !== 'auto' || raw > 0.5 || document.hidden) return;
  const rate = xr ? (renderer.xr.getSession() as (XRSession & { frameRate?: number }) | null)?.frameRate ?? 72 : 53;
  slowT = 1 / raw < rate * 0.85 ? slowT + raw : Math.max(0, slowT - raw * 2);
  if (slowT > 3 && qualityPreset(isQuest, isQuest3S).name !== 'low') { guard.drop++; slowT = -4; applyQuality(); resize(); }
}
function renderLog() {
  const r = rank(), h = Math.floor(log.seconds / 3600), m = Math.floor(log.seconds / 60) % 60, n = Object.values(log.medals), c = (k: string) => n.filter(x => x === k).length;
  $('log').innerHTML = `<div class="ctitle">Pilot logbook</div><div class="rank"><b>${r.name}</b><span>${log.xp} XP</span></div><div class="bar xp"><i style="width:${Math.round(r.progress * 100)}%"></i></div>
<div class="next">${log.flights ? (r.next ? `${r.left} XP to ${r.next}` : 'Top rank reached') : 'Your first flight starts the log'}</div>
<dl><div><dt>Air time</dt><dd>${h ? `${h} h ` : ''}${m} min</dd></div><div><dt>Distance</dt><dd>${(log.metres / 1000).toFixed(1)} km</dd></div><div><dt>Flights</dt><dd>${log.flights}</dd></div><div><dt>Top speed</dt><dd>${Math.round(log.topSpeed * 3.6)} km/h</dd></div></dl>
<div class="medals"><span class="m g">${c('gold')}</span><span class="m s">${c('silver')}</span><span class="m b">${c('bronze')}</span><em>gold · silver · bronze</em></div>`;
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
  lobby?.resize();
}
addEventListener('resize', resize);

// test hook: lets automated checks read and drive the sim
(window as unknown as { __sim: unknown }).__sim = { THREE, pilot, fm, world, los, input, renderer, droneCam, guard, log, qualityName: () => qualityPreset(isQuest, isQuest3S).name, get state() { return state; }, get menu() { return { open: menuOpen, sel: menuSel }; }, get frames() { return frames; }, perf, get mission() { return mission; }, get view() { return view; }, remote, get sticks() { return lastSticks; }, get warn() { return warnings; }, imm, settings, rig, launch: (c: LaunchConfig) => onLaunch(c), lobby: () => lobby };
