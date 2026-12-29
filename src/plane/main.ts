import * as THREE from 'three';
import './plane.css';
import { Airplane, FT, KT, LIMITS } from './physics';
import { FLAP, JET, REST, setCraft, vfe, wanted } from './craft';
import { buildSkylark, LEVER_TRAVEL, type Control, type ControlId, type Skylark } from './model';
import { Jet, JV } from './jet';
import { JetFly } from './jetfly';
import { buildJet, type JetShip } from './jetmodel';
import { JET_STARTS, Mission, type JetStart } from './emergency';
import { onBar, PilotArm, UPRIGHT, type Hold, type Side } from '../hands';
import { mode, modeName, openModes } from '../modes';
import { icon, mark } from '../icons';
import { inApp, onBack } from '../app';
import { chosenCapital, setCapital } from '../capital';
import { CityPicker } from '../citypicker';
import { CITY, FIELD, RWY, Scenery, SIZE, landAt, type Time } from './scenery';
import { PlaneSound } from './sound';
import { qualityPreset, settings } from '../settings';
import { Tilt } from '../tilt';
import { goFullscreen, isTouch, keepAwake, TouchControls } from '../touch';
import { shape } from '../input';
import { firstPad, looksLikeGamepad, padSticks, readAxis, readBinding } from '../academy/controls';
import { activeProfile, anyDialog, ControllerUI, onDji, PadNav } from '../controllerui';
import { dji, take } from '../dji';

const $ = (id: string) => document.getElementById(id)!, clamp = THREE.MathUtils.clamp, R2D = 57.29578;
const isQuest = /OculusBrowser|Quest/i.test(navigator.userAgent), q3s = /Quest 3S/i.test(navigator.userAgent), Q = qualityPreset(isQuest, q3s), lite = isQuest || isTouch || Q.name === 'low'; document.body.classList.add('plane'); if (JET) document.body.classList.add('jet');
const renderer = new THREE.WebGLRenderer({ canvas: $('gl') as HTMLCanvasElement, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pixelRatio)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9; renderer.shadowMap.enabled = Q.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
const cam = new THREE.PerspectiveCamera(68, 1, 0.06, 60000), rig = new THREE.Group(), S = new Scenery(renderer, lite), a: Airplane = JET ? new Jet() : new Airplane(), jet = JET ? a as Jet : null, snd = new PlaneSound(JET);
rig.add(cam); let ship: Skylark; const jf = new JetFly(), ms = jet ? new Mission(jet, s => snd.say(s), () => snd.crash(0.35)) : null;

const capital = chosenCapital(), CNAME = capital?.name ?? 'Meridian', picker = new CityPicker(capital?.id ?? '', id => { setCapital(id); location.reload(); });
/* ---------- options and starts ---------- */
type StartId = 'cold' | 'quit' | JetStart;
const STARTS: { id: StartId; name: string; text: string; em?: boolean }[] = JET ? JET_STARTS : [
  { id: 'runway', name: 'First take-off', text: 'Engine running, lined up on runway 36. The coach talks you through it.' }, { id: 'final', name: 'Land it', text: 'Two miles out, runway ahead. Every landing gets a score.' },
  { id: 'air', name: 'Over the city', text: `Already flying at 2,000 ft beside ${CNAME}. Just enjoy it.` }, { id: 'cold', name: 'Cold and dark', text: 'Everything is off. Start the aircraft yourself, step by step.' }, { id: 'quit', name: 'Engine quits', text: 'At 1,500 ft the engine stops. Glide to the runway.', em: true }];
interface Opt { start: StartId; time: Time; wind: number; help: 'easy' | 'real' | 'pedals'; up: 'down' | 'up'; steer: 'thumb' | 'tilt' }
const opt: Opt = { start: 'runway', time: 'day', wind: 0, help: 'easy', up: 'down', steer: 'thumb' }; try { Object.assign(opt, JSON.parse(localStorage.getItem('skyline.plane') ?? '{}')); } catch { /* defaults */ } opt.start = (wanted ?? 'runway') as StartId; if (!STARTS.some(s => s.id === opt.start)) opt.start = 'runway';
const save = () => { try { localStorage.setItem('skyline.plane', JSON.stringify(opt)); } catch { /* private window */ } };
const wind = new THREE.Vector3(), world = { ground: S.solidAt, paved: S.paved, wind, turb: 0 }, inst = { qnh: 1013, bug: 0 };
const BEST = JET ? 'skyline.jet.best' : 'skyline.plane.best'; let state: 'load' | 'menu' | 'fly' | 'end' = 'load', view = 0, t = 0, endText = '', step = 0, stepT = 0, landed = 0, coachMsg = '', best = 0; try { best = +(localStorage.getItem(BEST) ?? 0); } catch { /* none */ }

function begin(id: StartId) {
  opt.start = id; save(); const c = a.ctl; Object.assign(c, { el: 0, ai: 0, ru: 0, throttle: 0, mixture: 1, flaps: 0, trim: 0, brake: 0, park: false, master: true, mags: true, starter: false }); a.running = true; a.rpm = 750; a.fuel = 160; a.oilT = 75; a.oilP = 60; Object.assign(ship.lights, { beacon: true, landing: true, strobe: true, panel: true });
  wind.set(opt.wind * 0.55, 0, opt.wind * 0.83).multiplyScalar(KT); world.turb = opt.wind ? 0.35 + opt.wind / 30 : 0;                             // from the north-west, a little across the runway
  const Y = FIELD + REST, high = () => { let hi = 0; for (let d = 0; d < 5000; d += 100) hi = Math.max(hi, landAt(CITY.x - 1500 + Math.sin(0.35) * d, CITY.z + 2300 - Math.cos(0.35) * d)); return hi; };
  if (ms) { ms.begin(id as JetStart, CITY, high()); (ship as JetShip).evac = -1; (ship as JetShip).alerts = []; jf.reset(jet!); S.rescue(ms.emergency); }
  else if (id === 'quit') { a.reset(-900, FIELD + 455, RWY.half - 300 + 4350, 0, 85 * KT, 0.02); c.throttle = 0.6; a.rpm = 2300; c.trim = 0.12; }
  else if (id === 'runway') { a.reset(0, Y, RWY.half - 30, 0); c.park = true; c.trim = 0.12; }
  else if (id === 'cold') { a.reset(0, Y, RWY.half - 30, 0); Object.assign(c, { park: true, master: false, mags: false, mixture: 0, trim: 0.12 }); a.running = false; a.rpm = 0; a.oilT = 18; a.oilP = 0; Object.assign(ship.lights, { landing: false, strobe: false, beacon: false }); }
  else if (id === 'final') { a.reset(-25, FIELD + 200, RWY.half - 300 + 3780, 0, 68 * KT, 0.0); a.vel.y = -1.8; c.flaps = 20; a.flap = 20; c.throttle = 0.36; a.rpm = 2000; c.trim = 0.30; }
  else { const hi = high(); a.reset(CITY.x - 1500, Math.max(610 + CITY.y, hi + 320), CITY.z + 2300, 0.35, 105 * KT, 0.01); c.throttle = 0.66; a.rpm = 2350; c.trim = 0.05; }
  tilt.level(); coachAge = 0; quitT = 0; fly.pitch = a.euler.pitch; fly.i = 0; fly.hdg = a.euler.hdg; fly.air = !a.onGround && a.ias > 20; fly.thr = NaN; fly.land = false; fly.idle = 9; yk.el = yk.ai = yk.ru = 0; intro = false; wipe(); state = 'fly'; step = 0; stepT = 0; landed = 0; endText = ''; view = 0; look.x = look.y = 0; inst.bug = 0; hold = null; needCenter = true; snd.start(); $('hub').hidden = true; delete $('hub').dataset.was; vrMenu = -1;
}
let intro = true; const ctlUi = new ControllerUI('plane'), nav = new PadNav(), wipe = () => { const f = $('fade'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); };
function finish(s: string, score = 0) { state = 'end'; endText = s; if (score > best) { best = score; try { localStorage.setItem(BEST, String(best)); } catch { /* ignore */ } } if (renderer.xr.isPresenting) vrMenu = 0; else { view = 1; look.x = a.euler.hdg * 0 + 0.9; look.y = 0.02; intro = true; drawMenu(false); } }

/* ---------- coach: one plain instruction at a time ---------- */
function coach(dt: number) {
  const kt = a.ias / KT, agl = (a.pos.y - REST - landAt(a.pos.x, a.pos.z)) / FT, c = a.ctl, xr = renderer.xr.isPresenting, PAD: Record<string, string> = { W: 'RT', S: 'LT', G: 'B', E: 'D-pad right', F: 'RB', V: 'LB',  '↓': 'pull the right stick back', '↑': 'pull the right stick back', Space: 'A', B: 'B', 'A / D': 'left stick' }, DJ: Record<string, string> = { ...PAD, W: 'left stick up', S: 'left stick down', G: 'hold Pause', E: 'Fn', F: 'Photo/Video', V: 'Photo/Video', Space: 'Shutter', B: 'hold Pause', 'A / D': 'left stick sideways', 'T nose up, G nose down': 'turn the dial' }, FIN: Record<string, string> = { W: 'left slider up', S: 'left slider down', G: 'Wheels', E: 'top button', F: 'Flaps ▼', V: 'Flaps up',  '↓': 'right thumb down', '↑': 'right thumb up', Space: 'Brake', B: 'Release parking brake', 'A / D': opt.help === 'pedals' ? '◀ ▶' : 'right thumb left / right', '← →': 'right thumb left / right', 'T nose up, G nose down': 'drag the trim wheel', 'click it': 'tap it', 'hold the key': 'keep a finger on the key' }, ez = opt.help === 'easy', pull = opt.up === 'up' ? '↑' : '↓', K = (pc: string, vr: string) => `<b>${xr ? vr : device === 'touch' ? FIN[pc] ?? pc : device === 'pad' ? (onDji() ? DJ : PAD)[pc] ?? pc : device === 'radio' ? (pc === 'W' || pc === 'S' ? 'throttle stick' : pc === '↓' || pc === '↑' ? 'pull the pitch stick back' : pc) : pc}</b>`; stepT += dt; const next = () => { step++; stepT = 0; snd.ding(); }; let m = '';
  if (ms) return ms.coach(K, ez, jf.land, jf.ready, device === 'touch' && !xr);
  if (landed) return landed < 90 ? 'Hold the centre line and brake gently. ' + K('Space', 'Left trigger') : '';
  if (a.stalled > 0.5 && !a.onGround) return 'Stall! Push the nose down, full power, wings level.'; if (kt > LIMITS.vno && !a.onGround) return 'Too fast for rough air. Raise the nose or reduce power.';
  if (opt.start === 'quit') {
    if (a.running) return 'A quiet flight home. Nothing to do. Yet.'; const d = Math.hypot(a.pos.x, a.pos.z - (RWY.half - 300)), need = d / Math.max(1, agl * FT), side = a.pos.z > RWY.half && Math.abs(a.pos.x) > 60 + a.pos.z * 0.05 ? ` The runway is to your <b>${a.pos.x > 0 ? 'left' : 'right'}</b>.` : ''; if (agl < 25) return 'Raise the nose slowly and let it settle.';
    return `<em>ENGINE OUT</em> ${kt < 60 ? `Slow: ${kt.toFixed(0)} knots. Nose down!` : need > 8.5 ? `Low: no flaps, hold 68 knots, now ${kt.toFixed(0)}.` : need < 5.5 ? `High: flaps down ${K('F', 'A button')}, or make an S-turn.` : `You can make it. Hold 68 knots, now ${kt.toFixed(0)}.`}${side}`;
  }
  if (opt.start === 'cold' && step < 5) {
    const s: [string, boolean][] = [[`Switch on the red master switch. ${K('click it', 'point and pull the trigger')}`, c.master], [`Push the red mixture lever fully forward. ${K('drag it', 'grab it')}`, c.mixture > 0.9], [`Open the throttle a tiny bit. ${K('W', 'POWER lever forward a little')}`, c.throttle > 0.03 || a.running], [`Turn the ignition key and hold it. ${K('hold the key', 'hold the trigger on the key')}`, a.running], ['Engine running. Oil pressure is coming up into the green.', a.oilP > 32]]; if (s[step][1]) next(); return s[Math.min(4, step)][0];
  }
  const k = step - (opt.start === 'cold' ? 5 : 0);
  if (opt.start === 'runway' || opt.start === 'cold') {
    if (k === 0) { m = ez ? xr ? 'Push the big <b>POWER</b> lever between the seats all the way forward. It steers straight by itself.' : `${device === 'touch' ? 'Push the' : 'Hold'} ${K('W', 'left stick up')} for full power. It steers straight by itself.` : `Release the parking brake. ${K('B', 'X button')}`; if (!c.park) next(); } else if (k === 1) { m = ez ? `Full power${xr ? ': leave the lever forward' : device === 'touch' ? '' : `: keep holding ${K('W', 'left stick up')}`}. Lift off at 55 knots, now ${kt.toFixed(0)}.` : `Full throttle. Keep straight with the pedals: ${K('A / D', 'left stick left / right')}`; if (kt > 50) next(); }
    else if (k === 2) { m = ez ? `Now hold ${K(pull, 'the yoke towards you')} until you leave the ground, then let go.` : `55 knots: pull back gently. ${K(pull, 'yoke towards you')}`; if (agl > 40) next(); } else if (k === 3) { m = ez ? `You are flying! Let go: it holds the nose where you leave it. ${device === 'touch' && !xr ? 'Slide the <b>right thumb</b> left or right' : K('← →', 'yoke left / right')} to turn. ${kt < 62 ? 'Nose down a little: slow.' : ''}` : `Hold 75 knots in the climb: now ${kt.toFixed(0)}. ${kt > 85 ? 'Raise the nose a little.' : kt < 66 ? 'Lower the nose.' : 'Good.'}`; if (agl > 900) next(); }
    else if (k === 4) { m = `900 feet. Lower the nose to the horizon and set about 2,300 rpm. ${K('S', 'POWER lever back')}`; if (Math.abs(a.vel.y) < 1.5 && a.rpm < 2450) next(); } else if (k === 5) { if (ez) next(); m = `Now trim until it flies itself. ${K('T nose up, G nose down', 'grip the trim wheel')}`; if (stepT > 14) next(); } else if (k === 6) { m = 'You are flying. The city is ahead on the right, mountains to the east, sea to the west.'; if (stepT > 9) next(); }
  } else if (ez && fly.land && !a.onGround) {
    m = agl < 30 ? 'Settling onto the runway. Keep it straight.' : kt < 56 ? `Slow: ${kt.toFixed(0)} knots. Let go, or add power: ${K('W', 'lever forward')}.` : `Landing help: hands off and it follows the lights to the runway. Take over any time. ${kt.toFixed(0)} knots.`;
  } else if (opt.start === 'final') {
    const past = a.pos.z < RWY.half - 80, d = Math.hypot(a.pos.x, a.pos.z - (RWY.half - 300)), g = Math.atan2(a.pos.y - FIELD - 1, d) * R2D;
    if (agl < 22 && Math.abs(a.pos.x) < 60) m = 'Throttle closed. Look far down the runway and slowly raise the nose.'; else if (kt < 57) m = `Too slow: ${kt.toFixed(0)} knots. Lower the nose and add power.`; else if (kt > 78) m = `${kt.toFixed(0)} knots is fast. Raise the nose a little, less power.`;
    else if (!past && Math.abs(a.pos.x) > 45 + d * 0.03) m = `The runway is to your ${a.pos.x > 0 ? 'left' : 'right'}. Small turns.`; else if (!past && g < 2.5) m = 'Too low: more red than white lights. Add power.'; else if (!past && g > 3.6) m = 'Too high: more white than red lights. Reduce power.'; else m = `On the glide path. Hold 65 knots: now ${kt.toFixed(0)}.`;
  } else if (step === 0) { m = CNAME + ' is on your right. Keep above 1,000 ft over the towers.'; if (stepT > 9) next(); }
  return m;
}
function judge(dt: number) {
  if (ms && jet) { if (jet.touchdown && jet.onGround) landed += dt * 10; else if (!jet.onGround) landed = 0; if (!jet.crashed && !(jet.touchdown && jet.onGround && jet.vel.length() < 1.5)) return; if (jet.crashed) snd.crash(); const R = ms.result(opt.help === 'easy'); if (R.safe && (ms.emergency || jet.hurt > 1)) (ship as JetShip).evac = 0; finish(R.html, R.score); return; }
  if (a.crashed) { snd.crash(); const tk = (() => { const fx = Math.sin(a.euler.hdg), fz = -Math.cos(a.euler.hdg); for (const [f, s] of [[0, 0], [5, 0], [9, 0], [0, 5], [0, -5], [0, 11], [0, -11], [-5, 0]]) { const k = S.thingAt(a.pos.x + fx * f - fz * s, a.pos.z + fz * f + fx * s); if (k) return k; } return 0; })(); finish(tk && /hit something|hit the ground|flew into|propeller hit/.test(a.crashed) ? `You flew into ${['', 'a tree', 'a house', 'a fire engine'][tk]}.` : S.solidAt(a.pos.x, a.pos.z) > landAt(a.pos.x, a.pos.z) + 3 ? 'You flew into a building.' : a.crashed); return; } const Tn = a.touchdown; if (!Tn || !a.onGround) return; landed += dt * 10; if (a.vel.length() > 2.5) return;
  const on = Math.abs(Tn.pos.x) < 17 && Math.abs(Tn.pos.z) < RWY.half + 60; if (!on) { finish(`Down in one piece, but not on the runway. Touchdown at ${Tn.fpm.toFixed(0)} ft/min.`); return; }
  const off = Math.abs(Tn.pos.x), past = Math.abs((RWY.half - 300) - Math.abs(Tn.pos.z)), s = Math.round(clamp(100 - Math.max(0, Tn.fpm - 90) * 0.14 - off * 2.2 - Math.max(0, past - 60) * 0.06 - Math.max(0, Tn.ias / KT - 62) * 1.2, 0, 100));
  finish(`<b>${s} / 100</b>  ${s > 85 ? 'A real greaser.' : s > 65 ? 'Good landing.' : s > 40 ? 'Safe. The passengers noticed it.' : 'Any landing you walk away from…'}<br>Touchdown <b>${Tn.fpm.toFixed(0)} ft/min</b>, ${off.toFixed(1)} m from the centre line, at ${(Tn.ias / KT).toFixed(0)} knots.${opt.help === 'easy' ? '<br>Flown with help. Ready for Realistic?' : ''}`, s);
}

/* ---------- laptop controls ---------- */
const keys = new Set<string>(), look = { x: 0, y: 0 }; let zoom = isTouch ? 58 : 64, hold: { c: Control; y: number; x: number; v: number; moved: boolean } | null = null, drag: { x: number; y: number } | null = null, mouseYoke = false; const ndc = new THREE.Vector2(), ray = new THREE.Raycaster(), mouse = { x: 0, y: 0 };
addEventListener('keydown', e => {
  if (state === 'load' || anyDialog()) return; device = 'keys'; if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'fly') pause(); else if (paused) resume(); return; } if (state !== 'fly') { if (e.code === 'Enter' && !(e.target as HTMLElement).closest?.('button, a')) press('main'); return; }
  keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.repeat) return; const c = a.ctl;
  if (e.code === 'KeyF') setFlaps(1); if (e.code === 'KeyV') setFlaps(-1); if (e.code === 'KeyB') act('park'); if (e.code === 'KeyC') nextView(); if (JET && e.code === 'KeyG') act('gear'); if (JET && e.code === 'KeyE') emg(); if (e.code === 'KeyR') begin(opt.start); if (e.code === 'KeyY') { mouseYoke = !mouseYoke; flash(mouseYoke ? 'Mouse flies the yoke. Press Y to stop.' : 'Mouse yoke off.'); } if (e.code === 'KeyL') act('landing'); if (e.code === 'KeyH') helpOn = !helpOn; if (e.code === 'KeyX') look.x = look.y = 0; void c;
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (hold) up(); });
const nextView = () => { view = (view + 1) % (JET ? 4 : 3); look.x = look.y = 0; }, emg = () => { if (ms) { snd.click(); flash(ms.act()); } };
const setFlaps = (d: number) => { const i = FLAP.indexOf(a.ctl.flaps), n = FLAP[clamp(i + d, 0, 3)]; if (n === a.ctl.flaps) return; if (d > 0 && a.ias / KT > vfe(n)) { flash(`Too fast for flaps ${n}°. Slow below ${vfe(n)} knots.`); return; } a.ctl.flaps = n; snd.click(); flash(`Flaps ${n}°`); };
let flashT = 0, flashS = ''; const flash = (s: string) => { flashS = s; flashT = 2.5; };
const value = (id: ControlId) => id === 'throttle' ? a.ctl.throttle : id === 'mixture' ? a.ctl.mixture : id === 'trim' ? a.ctl.trim : id === 'qnh' ? inst.qnh : id === 'bug' ? inst.bug : FLAP.indexOf(a.ctl.flaps);
function setValue(id: ControlId, v: number) { const c = a.ctl; if (id === 'throttle') c.throttle = clamp(v, 0, 1); else if (id === 'mixture') c.mixture = clamp(v, 0, 1); else if (id === 'trim') c.trim = clamp(v, -1, 1); else if (id === 'qnh') inst.qnh = Math.round(clamp(v, 960, 1050)); else if (id === 'bug') inst.bug = (v + 62.83) % 6.28319; else if (id === 'flaps') { const n = FLAP[Math.round(clamp(v, 0, 3))]; if (n !== c.flaps) setFlaps(Math.sign(n - c.flaps)); } }
const SPAN: Partial<Record<ControlId, number>> = { throttle: 1, mixture: 1, trim: 1, qnh: 60, bug: 4, flaps: 5 };
function act(id: ControlId, down = true) { const c = a.ctl, l = ship.lights; if (id === 'mags') { if (down) { if (a.running) { c.mags = false; } else { c.mags = true; c.starter = true; if (!c.master) flash('No power: switch the master on first.'); } } else c.starter = false; snd.click(); return; } if (!down) return; snd.click(); if (jet && ms && id === 'gear') { if (a.onGround) { flash('Not on the ground.'); return; } if (!jet.gearDown && a.ias / KT > JV.gear) { flash(`Too fast for the wheels. Slow below ${JV.gear} knots.`); return; } jet.gearDown = !jet.gearDown; flash(jet.gearDown ? 'Wheels coming down' : 'Wheels coming up'); } else if (ms && (id === 'fire1' || id === 'fire2')) flash(ms.handle(id === 'fire1' ? 0 : 1)); else if (id === 'park') { c.park = !c.park; flash(c.park ? 'Parking brake set' : 'Parking brake released'); } else if (id === 'master') c.master = !c.master; else if (id === 'beacon' || id === 'landing' || id === 'strobe' || id === 'panel') l[id] = !l[id]; }
/* phone: throttle under the left thumb, yoke under the right one */
const T = isTouch ? new TouchControls({ left: 'throttle', leftHint: 'Throttle', rightHint: 'Nose and bank', top: [...(JET ? [{ id: 'emg', label: 'Fire handle' }, { id: 'gear', label: 'Wheels' }] : []), { id: 'fu', label: 'Flaps up' }, { id: 'fd', label: 'Flaps down' }, { id: 'view', label: 'View', aria: 'Cockpit or outside' }], mid: [{ id: 'level', label: 'Level', aria: 'The way you hold the phone now flies straight' }, { id: 'rl', label: '◀', aria: 'Left pedal' }, { id: 'brake', label: 'Brake' }, { id: 'park', label: 'Parking brake' }, { id: 'rr', label: '▶', aria: 'Right pedal' }] }) : null; let touchSeen = -1, slowT = 0;
if (T) {
  T.onSlide = v => { a.ctl.throttle = v; fly.idle = 0; }; T.onTap = id => { snd.start(); if (id === 'menu') pause(); else if (id === 'level') { tilt.level(); flash('Level set'); } else if (id === 'view') nextView(); else if (id === 'gear') act('gear'); else if (id === 'emg') emg(); else if (id === 'fu') setFlaps(-1); else if (id === 'fd') setFlaps(1); else if (id === 'park') act('park'); };
  T.through = e => { if (a.running || !pick(e)) return false; $('gl').dispatchEvent(new PointerEvent('pointerdown', e)); return true; };      // engine off: fingers reach the switches, also under the stick
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'fly') pause(); });
}
function phoneUi(raw: number) {
  if (!T) return; const c = a.ctl, on = state === 'fly' && !renderer.xr.isPresenting, slow = a.vel.length() < 40 * KT, ped = opt.help === 'pedals'; T.show(on && device !== 'pad' && device !== 'radio'); keepAwake(on); if (!on) return;
  T.btn('level', tilt.on ? 'Level' : null); T.hint('right', tilt.on ? 'Tilt the phone, or use a thumb' : 'Nose and bank'); T.setSlider(c.throttle); T.btn('brake', a.onGround && a.vel.length() > 1 && c.throttle < 0.9 ? 'Brake' : JET && !a.onGround ? 'Speed brake' : null); if (jet && ms) { T.btn('gear', a.onGround ? null : jet.gearDown ? 'Wheels up' : 'Wheels down'); T.btn('emg', jet.fire.some((f, i) => f && !jet.cut[i]) ? 'Fire handle' : ms.alerts.includes('WHEELS NOT DOWN') ? 'Emergency release' : null, true); } T.btn('park', a.onGround && slow && opt.help !== 'easy' ? (c.park ? 'Release parking brake' : 'Parking brake') : null, c.park); T.btn('rl', ped ? '◀' : null); T.btn('rr', ped ? '▶' : null);
  T.btn('fu', c.flaps ? 'Flaps up' : null); T.btn('fd', c.flaps < FLAP[3] ? (c.flaps ? `Flaps ${c.flaps}° ▼` : 'Flaps ▼') : null); T.btn('view', view === 0 ? 'Outside' : view === 1 ? 'Fly-by' : view === 2 && JET ? 'Cabin' : 'Cockpit'); T.el.classList.toggle('calm', !a.onGround && fly.air && T.right.x + T.right.y !== 0);
  // slow phone: fewer pixels instead of fewer frames
  slowT = raw > 0.024 && raw < 0.3 ? slowT + raw : Math.max(0, slowT - raw); if (slowT > 3 && renderer.getPixelRatio() > 0.8) { slowT = 0; renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() * 0.8)); size(); }
}
const text = (c: Control) => { const v = value(c.id); return c.id === 'yoke' ? 'Yoke' : c.kind === 'switch' ? c.name : `${c.name}: ${c.id === 'qnh' ? `${v} hPa` : c.id === 'bug' ? `${Math.round(v * R2D)}°` : c.id === 'flaps' ? `${FLAP[v]}°` : c.id === 'trim' ? `${v > 0 ? 'nose up' : 'nose down'} ${Math.abs(v * 100).toFixed(0)} %` : `${(v * 100).toFixed(0)} %`}`; };
function pick(e: { clientX: number; clientY: number }): Control | null { if (!isTouch) return pick1(e.clientX, e.clientY); for (const r of [0, 12, 24]) for (let i = 0; i < (r ? 8 : 1); i++) { const c = pick1(e.clientX + Math.cos(i * 0.785) * r, e.clientY + Math.sin(i * 0.785) * r); if (c) return c; } return null; }
function pick1(x: number, y: number) { if (view || state !== 'fly') return null; ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(ndc, cam); const h = ray.intersectObjects(ship.controls.map(c => c.hit), false).filter(q => q.object.userData.id !== 'yoke')[0]; return h ? ship.controls.find(c => c.hit === h.object)! : null; }
const gl = $('gl'); gl.addEventListener('contextmenu', e => e.preventDefault());
gl.addEventListener('pointerdown', e => { if (state !== 'fly') return; snd.start(); gl.setPointerCapture(e.pointerId); const c = e.button === 0 ? pick(e) : null; if (c) { hold = { c, y: e.clientY, x: e.clientX, v: value(c.id), moved: false }; if (c.kind === 'switch') act(c.id); document.body.classList.add('grab'); } else drag = { x: e.clientX, y: e.clientY }; });
gl.addEventListener('pointermove', e => {
  mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; if (hold) { if (hold.c.kind === 'drag') { const d = (hold.y - e.clientY) + (hold.c.id === 'qnh' || hold.c.id === 'bug' ? e.clientX - hold.x : 0); if (Math.abs(d) > 3) hold.moved = true; setValue(hold.c.id, hold.v + d / 260 * (hold.c.id === 'flaps' || hold.c.id === 'trim' ? -1 : 1) * SPAN[hold.c.id]!); } }
  else if (drag) { look.x = clamp(look.x - (e.clientX - drag.x) * 0.0042, -2.9, 2.9); look.y = clamp(look.y - (e.clientY - drag.y) * 0.0036, -1.1, 0.9); drag = { x: e.clientX, y: e.clientY }; }
  const c = hold?.c ?? (drag || isTouch ? null : pick(e)), tip = $('tip'); tip.hidden = !c; document.body.classList.toggle('hot', !!c); if (c) { tip.textContent = text(c); tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; } });
const up = () => { if (hold) { if (hold.c.kind === 'switch') act(hold.c.id, false); else if (!hold.moved && hold.c.id === 'flaps') setFlaps(a.ctl.flaps < FLAP[3] ? 1 : -3); } hold = drag = null; if (isTouch) $('tip').hidden = true; document.body.classList.remove('grab'); }; gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up);
gl.addEventListener('wheel', e => { e.preventDefault(); const c = pick(e), d = -Math.sign(e.deltaY); if (c && c.kind === 'drag') { setValue(c.id, value(c.id) + d * (c.id === 'flaps' ? -1 : c.id === 'qnh' ? 1 : c.id === 'bug' ? 0.0175 : 0.03)); $('tip').textContent = text(c); } else zoom = clamp(zoom - d * 4, 22, 85); }, { passive: false });

let auto: ((a: Airplane) => void) | null = null;      // test pilot
const yk = { el: 0, ai: 0, ru: 0 }; let padPrev: boolean[] = [];
/** Easy flying: the stick points the nose and the bank, and the aircraft holds what you leave. */
const fly = { pitch: 0, i: 0, hdg: 0, air: false, thr: NaN, land: false, idle: 9 }; let device: 'keys' | 'pad' | 'radio' | 'touch' = isTouch ? 'touch' : 'keys';
function easy(dt: number, el: number, ai: number, ru: number) {
  const c = a.ctl, e = a.euler, kt = a.ias / KT, h = a.pos.y - REST - landAt(a.pos.x, a.pos.z); if (c.park && c.throttle > 0.3 && a.running) { c.park = false; flash('Parking brake released'); }
  const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x)), steer = (t: number) => { const d = t - e.pitch; fly.i = clamp(fly.i + d * dt * 1.6, -0.6, 0.6); c.el = clamp(d * 4 - a.q * 1.3 + fly.i, -1, 0.9); };
  if (a.onGround) {
    if (landed && c.throttle < 0.05) c.brake = Math.max(c.brake, 0.35);      /* easy: it slows down by itself after a landing */
    if (!landed) fly.land = false;      /* a wheel hop at the start must not arm the landing help for the take-off */
    if (Math.abs(ru) + Math.abs(ai) > 0.05 || a.vel.length() < 1) fly.hdg = e.hdg; const line = Math.abs(a.pos.x) < 17 && Math.abs(wrap(fly.hdg)) < 0.2 && !ru && !ai ? clamp(a.pos.x * 0.012, -0.12, 0.12) : 0;
    c.ru = clamp(ru + ai * 0.5 + (ru || ai ? 0 : clamp(wrap((line ? 0 : fly.hdg) - e.hdg - line) * 4 - a.r * 1.6, -0.7, 0.7)), -1, 1); c.ai = clamp(-e.roll * 2 - a.p * 0.5, -1, 1); fly.air = false;
    if (kt > 45 && (el > 0.05 || kt > 72) && !landed) steer(Math.max(el, 0.7) * 0.19 * clamp((kt - 45) / 10, 0.3, 1)); else { fly.i = 0; c.el = landed ? 0.12 : 0.05; } fly.pitch = Math.max(0.09, e.pitch); return;
  }
  if (!fly.air) { fly.air = true; fly.pitch = clamp(e.pitch, 0.1, 0.15); }
  const top = Math.max(THREE.MathUtils.lerp(-0.09, 0.24, clamp((kt - (a.flap > 15 ? 46 : 51)) / 16, 0, 1)), h < 9 ? 0.14 : -1); fly.pitch = clamp(fly.pitch + el * dt * 0.17, -0.24, 0.24); if (fly.pitch > top) fly.pitch += (top - fly.pitch) * Math.min(1, dt * 3);     // never lets you pull into a stall
  // landing help: near the runway, slow and pointing at it, the aircraft lines itself up, follows the lights and softens the touchdown. It also holds 65 knots while you leave the throttle alone. Any input overrides it.
  const dir = Math.cos(e.hdg) > 0 ? 1 : -1, d = (a.pos.z - dir * (RWY.half - 300)) * dir, trk = Math.atan2(a.vel.x * dir, -a.vel.z * dir), over = Math.abs(a.pos.x) < 40 && Math.abs(a.pos.z) < RWY.half + 80; let help = 0;
  const dead = !a.running; if (dead && !el && h > 14) fly.pitch = clamp(fly.pitch + clamp((kt - 68) * 0.006, -0.07, 0.05) * dt, -0.2, 0.12);
  fly.land = (dead || c.throttle < 0.72 || fly.land && (c.throttle < 0.93 || fly.idle > 0.6)) && d > -700 && d < 5200 && h < Math.max(12, d * (dead ? 0.2 : 0.0524) + (fly.land ? 200 : 90)) && Math.abs(a.pos.x) < 60 + Math.max(0, d) * 0.15 && Math.abs(trk) < 0.6;
  if (fly.land) {
    help = clamp((clamp(-a.pos.x * dir * 0.007, -0.35, 0.35) - trk) * 1.5, -0.3, 0.3); if (h < 3) help *= 0.3;
    if (fly.idle > 1) { const want = h < 6 && over ? 0 : clamp(0.42 + (65 - kt) * 0.035 - (a.vel.y + 1.8) * 0.03, 0.08, 0.85); c.throttle += clamp(want - c.throttle, -0.5 * dt, 0.4 * dt); }
    if (h < Math.max(9, -a.vel.y * 3) && over) { const sink = -(0.45 + h * 0.3); fly.pitch = clamp(e.pitch + (sink - a.vel.y) * 0.08 + el * 0.05, -0.05, 0.17); fly.i = clamp(fly.i, -0.3, 0.6); }
    else if (!el && !dead) { const want = Math.max(0, d) * 0.0524 + 1, vy = -a.vel.length() * 0.0524 + clamp((want - h) * 0.08, -2.2, 2.2); fly.pitch = clamp(fly.pitch + clamp((vy - a.vel.y) * 0.05, -0.08, 0.08) * dt, -0.16, 0.16); }
  }
  if (dead && !(fly.land && over) && h < Math.max(9, -a.vel.y * 3)) fly.pitch = clamp(e.pitch + (-(0.45 + h * 0.3) - a.vel.y) * 0.08 + el * 0.05, -0.05, 0.17);      // no engine: soft wherever it comes down
  if (h < 45) fly.pitch = Math.max(fly.pitch, -0.05 - h * 0.002);
  if (help || Math.abs(ai) > 0.04 || Math.abs(ru) > 0.04 || Math.abs(e.roll) > 0.12) fly.hdg = e.hdg; const bank = ai * (h < 15 ? 0.25 : 0.6) + (help && !ai ? help : ai ? 0 : clamp(wrap(fly.hdg - e.hdg) * 1.5, -0.1, 0.1)); steer(Math.min(fly.pitch, top)); c.ai = clamp((bank - e.roll) * 2 - a.p * 0.6, -1, 1); c.ru = clamp(ru * 0.5 + a.beta * 4 - a.r * 0.1, -1, 1);
}
function controls(dt: number) {
  const c = a.ctl, xr = renderer.xr.isPresenting, k = (x: string) => (keys.has(x) ? 1 : 0), kt = a.ias / KT, flip = opt.up === 'up' ? -1 : 1; let el = (k('ArrowDown') - k('ArrowUp')) * flip, ai = k('ArrowRight') - k('ArrowLeft'), ru = k('KeyD') - k('KeyA'), br = k('Space'), direct = false; const soft = JET ? 0.6 : clamp((62 / Math.max(kt, 1)) ** 2, 0.16, 1) * 0.5;
  const thr0 = c.throttle; c.throttle = clamp(c.throttle + (k('KeyW') - k('KeyS')) * dt * 0.55, 0, 1); if (!JET) c.trim = clamp(c.trim + (k('KeyT') - k('KeyG')) * dt * 0.16, -1, 1);
  const pad = xr ? null : firstPad();
  if (pad) {
    const f = activeProfile(pad), s = padSticks(pad, f), std = looksLikeGamepad(pad), b = (i: number) => std && !!pad.buttons[i]?.pressed, dj = onDji(), now = dj ? [false, take('hold'), take('tap'), pad.buttons[2].pressed && !ms, false, pad.buttons[1].pressed, pad.buttons[2].pressed && !!ms] : [readBinding(pad, f.buttons.arm), readBinding(pad, f.buttons.back), readBinding(pad, f.buttons.menu), b(3), b(4), b(5), b(15) || b(14)], ed = (i: number) => now[i] && !padPrev[i], trig = std ? (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0) : 0;
    if (Math.abs(s.pitch) + Math.abs(s.roll) + Math.abs(s.yaw) + Math.abs(trig) > 0.05 || now.some(Boolean)) device = f.throttleSprings ? 'pad' : 'radio'; if (s.pitch || s.roll || s.yaw) { el = s.pitch ? -s.pitch * flip : el; ai = s.roll || ai; ru = s.yaw || ru; direct = true; }
    if (f.throttleSprings) c.throttle = clamp(c.throttle + (trig + s.throttle) * dt * 0.7, 0, 1); else { const v = readAxis(pad, f.axes.throttle) * 0.5 + 0.5; if (Number.isNaN(fly.thr)) fly.thr = v; if (Math.abs(v - fly.thr) > 0.015) { c.throttle = v; fly.thr = v; device = 'radio'; } }
    c.trim = clamp(c.trim + ((b(13) ? 1 : 0) - (b(12) ? 1 : 0)) * dt * 0.16, -1, 1); if (dj && !JET && Math.abs(pad.axes[4]) > 0.08) c.trim = clamp(c.trim + pad.axes[4] * dt * 0.16, -1, 1); if (std ? now[0] : dj && dji.keys && pad.buttons[0].pressed) br = 1; if (!std && ed(0)) act('park'); if (ed(1)) { if (std || dj) act(JET && !a.onGround ? 'gear' : 'park'); else nextView(); } if (ed(6)) emg(); if (ed(2)) { padPrev = now; pause(); return; } if (ed(3)) nextView(); if (ed(4)) setFlaps(-1); if (ed(5)) setFlaps(dj && a.ctl.flaps >= FLAP[3] ? -3 : 1); padPrev = now;
  }
  if (mouseYoke && !drag && !hold && !xr && !el && !ai) { el = clamp(mouse.y * 1.4, -1, 1); ai = clamp(mouse.x * 1.4, -1, 1); direct = true; }
  if (T && !xr) {
    const r = T.right; if (T.last > touchSeen || !pad && (device === 'pad' || device === 'radio')) { touchSeen = T.last; device = 'touch'; } if (r.x || r.y) { el = -shape(r.y, 0.3) * flip; ai = shape(r.x, 0.3); direct = true; } else if (tilt.on && device === 'touch' && (tilt.bank || tilt.pitch)) { ai = tilt.bank; el = tilt.pitch; direct = true; }
    if (opt.help === 'pedals' || a.onGround) ru = ru || (T.held.has('rl') ? -1 : 0) + (T.held.has('rr') ? 1 : 0); if (T.held.has('brake')) br = 1;
  }
  if (vrStick) { el = vrStick.el; ai = vrStick.ai; ru = vrStick.ru; br = Math.max(br, vrStick.br); direct = true; } if (vrYoke) { el = vrYoke.el; ai = vrYoke.ai; }
  const g = direct ? 14 : 2.6, to = (o: number, n: number, b: number) => { const v = o + (n - o) * (1 - Math.exp(-dt * (n ? g : b))); return Math.abs(v) < 0.002 ? 0 : v; }, isEasy = opt.help === 'easy'; yk.el = to(yk.el, isEasy || vrYoke ? el : el * (direct ? soft * 1.7 : soft), 7); yk.ai = to(yk.ai, ai * (direct ? 1 : isEasy ? 0.8 : 0.6), 7); yk.ru = to(yk.ru, ru, 6); c.brake = br;
  fly.idle = c.throttle !== thr0 || k('KeyW') || k('KeyS') || device === 'radio' || T && performance.now() - T.last < 200 && T.el.querySelector('.thr.on') || hold?.c.id === 'throttle' || hands.some(q => q.hold?.id === 'throttle') ? 0 : fly.idle + dt; if (auto) { auto(a); return; } if (jet) { jf.update(dt, jet, { el: yk.el, ai: yk.ai, ru: yk.ru, brake: br, help: opt.help, idle: fly.idle, landed: !!a.touchdown }, RWY.half, S.solidAt(a.pos.x, a.pos.z)); return; } if (isEasy) { easy(dt, yk.el, yk.ai, yk.ru); return; }
  c.el = clamp(yk.el, -1, 1); c.ai = yk.ai; let r = yk.ru; if (opt.help === 'real') r += a.onGround ? clamp(-a.r * 2.6, -0.5, 0.5) : clamp(a.beta * 3.5, -0.45, 0.45); c.ru = clamp(r, -1, 1);
}

/* ---------- headset ---------- */
let vrYoke: { el: number; ai: number } | null = null, vrStick: { el: number; ai: number; ru: number; br: number } | null = null, needCenter = true, vrMenu = -1, navHeld = false;
const hands = [0, 1].map(i => { const ray3 = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i); const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0006, 1, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0.55, toneMapped: false })); ray3.add(line); rig.add(ray3, grip); return { ray3, grip, line, pad: null as Gamepad | null, hand: '', hold: null as Control | null, p0: new THREE.Vector3(), v0: 0, a0: 0, trig: false, sq: false, hover: null as Control | null, prev: [] as boolean[], tick: -1 }; });
hands.forEach(h => { h.ray3.addEventListener('connected' as never, (e: { data: XRInputSource }) => { h.pad = e.data.gamepad ?? null; h.hand = e.data.handedness; }); h.ray3.addEventListener('disconnected' as never, () => { h.pad = null; h.hold = null; }); });
/* the pilot's arms: with the controllers in a headset, and on the yoke and the power lever on a computer screen */
let arms: Record<Side, PilotArm> | null = null; const holdT: Record<Side, Hold> = { left: { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }, right: { pos: new THREE.Vector3(), quat: new THREE.Quaternion() } }, shoulder = new THREE.Vector3(), aPos = new THREE.Vector3(), aQ = new THREE.Quaternion(), aM = new THREE.Matrix4(), aS = new THREE.Vector3(), aE = new THREE.Euler();
/** The spot on a control where this hand closes. Knobs and switches are pointed at, not held. */
function holdOn(c: Control | null, side: Side, px = 0): Hold | null {
  if (!c?.grip) return null; const o = c.hit.parent!, h = holdT[side], [x, y, z] = c.grip.at, yoke = c.id === 'yoke', sx = yoke ? (px < 0 ? -1 : 1) : 1; aM.copy(ship.root.matrixWorld).invert().multiply(o.matrixWorld); aM.decompose(aPos, aQ, aS); h.pos.set(x * sx, y, z).applyMatrix4(aM);
  if (c.grip.bar) { h.quat.copy(onBar(side)).premultiply(qz.setFromAxisAngle(aS.set(1, 0, 0), 0.35)); h.pos.y += 0.012; h.pos.z += 0.008; } else { h.quat.copy(aQ).multiply(qz.setFromEuler(aE.set(0, 0, sx * 0.12))).multiply(UPRIGHT); h.pos.x += (side === 'right' ? 1 : -1) * 0.006; } return h;
}
function drawArms(dt: number) {
  if (!arms) { if (isTouch) return; arms = { left: new PilotArm('left', ship.root), right: new PilotArm('right', ship.root) }; } const xr = renderer.xr.isPresenting, flat = !xr && view === 0 && state !== 'load' && state !== 'end' && a.running, inv = aM.copy(ship.root.matrixWorld).invert().clone();
  if (xr) { cam.getWorldPosition(aS); aS.applyMatrix4(inv); } else aS.copy(ship.eye); const head = { x: aS.x, y: aS.y, z: aS.z };
  for (const side of ['left', 'right'] as Side[]) {
    const s = side === 'left' ? -1 : 1, arm = arms[side], h = hands.find(q => q.pad && q.hand === side); shoulder.set(head.x + s * 0.19, head.y - 0.25, head.z + 0.06);
    if (xr) { if (!h) { arm.hide(); continue; } new THREE.Matrix4().multiplyMatrices(inv, h.grip.matrixWorld).decompose(aPos, aQ, aS); const pos = aPos.clone(), quat = aQ.clone(), hold = holdOn(h.hold, side, pos.x - ship.wheel.x); arm.update(dt, { pos, quat, trig: h.pad!.buttons[0]?.value ?? 0, grip: h.pad!.buttons[1]?.value ?? 0, near: !!h.hover?.grip, point: !!(h.hold ?? h.hover) && !(h.hold ?? h.hover)!.grip, hold, shoulder }); }
    else if (flat) { const c = ship.controls.find(q => q.id === (side === 'left' ? 'yoke' : 'throttle'))!, hold = holdOn(c, side, s)!; arm.update(dt, { pos: hold.pos, quat: hold.quat, trig: 0, grip: 1, hold, shoulder }); } else arm.hide();
  }
}
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), qz = new THREE.Quaternion(), MENU = ['Continue', 'Start again', 'Other flights', 'Fly a drone', 'Leave VR'], FLIGHTS = [...STARTS.map(s => s.name), 'Back']; let vrSub = false; const vrList = () => vrSub ? FLIGHTS : MENU;
function buzz(h: (typeof hands)[0], s: number) { try { (h.pad as unknown as { hapticActuators?: { pulse(a: number, b: number): void }[] })?.hapticActuators?.[0]?.pulse(s, 14); } catch { /* none */ } }
function vrInput(dt: number) {
  vrYoke = null; if (!renderer.xr.isPresenting) { vrStick = null; return; } const st = { el: 0, ai: 0, ru: 0, br: 0 }; let nav = 0, ok = false;
  for (const h of hands) {
    const p = h.pad; h.line.visible = !!p && !h.hold && !!h.hover && !h.hover.grip; if (!p) continue; const trig = !!p.buttons[0]?.pressed, sq = !!p.buttons[1]?.pressed, down = trig && !h.trig, gd = sq && !h.sq, x = shape(p.axes[2] ?? 0, 0.35), y = shape(p.axes[3] ?? 0, 0.35), A = !!p.buttons[4]?.pressed, B = !!p.buttons[5]?.pressed, ea = A && !h.prev[4], eb = B && !h.prev[5]; h.prev[4] = A; h.prev[5] = B; h.trig = trig; h.sq = sq;
    if (Math.abs(p.axes[3] ?? 0) > 0.6) nav = Math.sign(p.axes[3]); if (vrMenu >= 0 && (ea || down)) ok = true; if (h.hand === 'left' && eb) { vrMenu = vrMenu < 0 || vrSub || state === 'end' ? 0 : -1; vrSub = false; continue; } if (p.buttons[3]?.pressed && !h.prev[3]) needCenter = true; h.prev[3] = !!p.buttons[3]?.pressed; if (vrMenu >= 0) { h.hold = null; continue; }
    if (h.hand === 'left') { st.ru = x; if (!h.hold && Math.abs(y) > 0) a.ctl.throttle = clamp(a.ctl.throttle - y * dt * 0.7, 0, 1); if (trig && !h.hover) st.br = p.buttons[0].value; if (ea) { if (JET && !a.onGround) { if (ms!.alerts.includes('WHEELS NOT DOWN')) emg(); else act('gear'); } else act('park'); } } else { st.el = y; st.ai = x; if (ea) setFlaps(1); if (eb) setFlaps(-1); }
    // hand near a control, or pointing at it
    h.grip.getWorldPosition(v1); let near: Control | null = null, bd = 0.12; if (!h.hold) { for (const c of ship.controls) { const d = c.hit.getWorldPosition(v2).distanceTo(v1) - (c.id === 'yoke' ? 0.11 : 0); if (d < bd) { bd = d; near = c; } } if (!near) { h.ray3.getWorldPosition(v2); ray.set(v2, new THREE.Vector3(0, 0, -1).applyQuaternion(h.ray3.getWorldQuaternion(qz))); ray.far = 1.4; const o = ray.intersectObjects(ship.controls.map(c => c.hit), false)[0]; ray.far = Infinity; near = o ? ship.controls.find(c => c.hit === o.object)! : null; } if (near !== h.hover) { h.hover = near; if (near) { buzz(h, 0.15); flash(text(near)); } } }
    const loc = ship.root.worldToLocal(v1); if (!h.hold && h.hover && (down || gd)) { h.hold = h.hover; h.p0.copy(loc); h.v0 = h.hold.id === 'yoke' ? yk.el : value(h.hold.id); h.a0 = h.hold.id === 'yoke' ? Math.atan2(loc.y - ship.wheel.y, loc.x - ship.wheel.x) + yk.ai * 1.1 : 0; buzz(h, 0.5); if (h.hold.kind === 'switch') act(h.hold.id); }
    if (h.hold) { if (!trig && !sq) { if (h.hold.kind === 'switch') act(h.hold.id, false); h.hold = null; } else if (h.hold.id === 'yoke') { const an = Math.atan2(loc.y - ship.wheel.y, loc.x - ship.wheel.x); let d = h.a0 - an; d = Math.atan2(Math.sin(d), Math.cos(d)); vrYoke = { el: clamp(h.v0 + (loc.z - h.p0.z) / 0.11, -1, 1), ai: clamp(d / 1.1, -1, 1) }; } else if (h.hold.kind === 'drag') { const id = h.hold.id, was = a.ctl.throttle, dz = loc.z - h.p0.z, dy = loc.y - h.p0.y, dx = loc.x - h.p0.x; setValue(id, h.v0 + (id === 'throttle' || id === 'mixture' ? -dz / LEVER_TRAVEL : id === 'flaps' ? -dy / 0.026 : id === 'trim' ? -dy / 0.2 : id === 'qnh' ? dx * 200 : dx * 12)); if (id === 'throttle') { /* Easy: the lever also lifts and lowers the nose a little, as more or less power does. Push = climb, pull = come down */ if (opt.help === 'easy' && !a.onGround && !fly.land) fly.pitch = clamp(fly.pitch + (a.ctl.throttle - was) * 0.22, -0.2, 0.2); const n = Math.round(a.ctl.throttle * 10); if (n !== h.tick) { h.tick = n; buzz(h, n === 0 || n === 10 ? 0.7 : 0.18); } } flash(text(h.hold)); } }
  }
  vrStick = st;
  if (vrMenu >= 0) {
    const n = vrList().length; if (nav && !navHeld) vrMenu = (vrMenu + nav + n) % n;
    if (ok) { const i = vrMenu; if (vrSub) { vrSub = false; if (i === n - 1) vrMenu = 2; else begin(STARTS[i].id); } else if (i === 2) { vrSub = true; vrMenu = 0; } else { vrMenu = -1; if (i === 3) location.href = './?mode=quest'; else if (i === 4) void renderer.xr.getSession()?.end(); else if (i === 1 || state === 'end') begin(opt.start); } }
  } navHeld = !!nav;
}
function center() { const f = renderer.xr.getFrame(), r = renderer.xr.getReferenceSpace(), p = f && r ? f.getViewerPose(r) : null; if (!p) return; const o = p.transform.orientation, y = new THREE.Euler().setFromQuaternion(qz.set(o.x, o.y, o.z, o.w), 'YXZ').y; rig.rotation.set(0, -y, 0); v1.set(p.transform.position.x, p.transform.position.y, p.transform.position.z).applyEuler(rig.rotation); rig.position.copy(ship.eye).sub(v1); needCenter = false; }
async function enterVR(quiet = false) { try { const s = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }); renderer.xr.setFramebufferScaleFactor(Q.name === 'low' ? 0.85 : 1); await renderer.xr.setSession(s); renderer.xr.setFoveation(Q.foveation); begin(opt.start); s.addEventListener('end', () => { hands.forEach(h => { h.pad = null; h.hold = null; }); vrMenu = -1; vrStick = vrYoke = null; if (state === 'end') { view = 1; look.x = 0.9; look.y = 0.02; intro = true; drawMenu(false); } else pause(); }); } catch (e) { console.warn(e); if (quiet) return; const b = document.querySelector('.vrbtn') ?? document.querySelector('.launch b'); if (b) b.textContent = 'VR could not start'; } }

/* ---------- menu ---------- */
const tilt = new Tilt(); let tiltNote = '', coachAge = 0, coachWas = '';
/** The switch in the menu. If the phone says no, it goes back to thumb and tells you why. */
async function setTilt() { tiltNote = ''; if (opt.steer !== 'tilt') { tilt.stop(); return; } const no = await tilt.start(); if (opt.steer !== 'tilt') { tilt.stop(); return; } if (no) { opt.steer = 'thumb'; save(); tiltNote = no; if (state === 'fly') flash(no); } else tiltNote = 'Hold the phone like a wheel. Tap Level in flight to reset the middle.'; if (state !== 'fly') drawMenu(); }
/** Once you fly, an instruction stays a few seconds and leaves. Warnings stay. */
function settle(line: string, dt: number) { const k = line.replace(/<[^>]+>|[\d.,]+/g, ''); if (k !== coachWas) { coachWas = k; coachAge = 0; } if (!a.onGround) coachAge += dt; return coachAge > 7 && !/^(Stall|Too|Slow|Edge|Throttle closed|Settling|Wheels|[A-Z]{4})/.test(k) ? '' : line; }
let vrOk = false; const pause = () => { state = 'menu'; keys.clear(); drawMenu(true); }, resume = () => { state = 'fly'; $('hub').hidden = true; delete $('hub').dataset.was; snd.start(); };
/* One big button, three choices, the rest behind Options and Menu: the same home screen as the drones. */
const dlg = document.createElement('dialog'), cabin = () => vrOk && mode === 'main'; dlg.id = 'hubdlg'; document.body.appendChild(dlg);
const CRAFTS = [['sky', 'Skylark 180', 'Light aircraft. Up to 126 knots.'], ['jet', 'Skyliner 70', 'Passenger jet, 72 people. Up to 330 knots.']] as const;
const CHOICES: Record<string, [string, unknown][]> = { time: [['Day', 'day'], ['Evening', 'evening'], ['Night', 'night']], wind: [['Calm', 0], ['8 knots', 8], ['16 knots', 16]], help: [['Easy', 'easy'], ['Realistic', 'real'], ['With pedals', 'pedals']], up: [['Nose down', 'down'], ['Nose up', 'up']], steer: [['Thumb', 'thumb'], ['Tilt the phone', 'tilt']] };
const HELP = { easy: 'The aircraft helps you stay level.', real: 'You do everything, but the rudder follows by itself.', pedals: 'You do everything, rudder too.' };
const nameOf = (k: string) => CHOICES[k].find(c => c[1] === opt[k as keyof Opt])![0].toLowerCase(), startOf = () => STARTS.find(q => q.id === opt.start)!;
onBack(() => { if (state !== 'fly') return false; pause(); return true; });      // Android's back button
let paused = false, page = '';
function openDlg(p: string, title: string, body: string) { page = p; dlg.dataset.page = p; const top = dlg.open ? dlg.scrollTop : 0; dlg.innerHTML = `<div class="dh"><h2>${title}</h2><button type="button" data-a="close" aria-label="Close">${icon('close', 20)}</button></div><div class="db">${body}</div>`; if (!dlg.open) dlg.showModal(); dlg.scrollTop = top; }
function flights(only: boolean) {
  const cards = (em: boolean) => `<div class="mgrid">${STARTS.filter(q => !!q.em === em).map(q => `<button type="button" data-s="${q.id}">${icon(em ? 'alert' : 'plane', 30)}<b>${q.name}</b><span>${q.text}</span></button>`).join('')}</div>`;
  openDlg('missions', only ? 'Emergencies' : 'Flights', only ? cards(true) : cards(false) + (paused ? `<h3>Emergencies</h3>${cards(true)}` : ''));
}
function options() {
  const row = (k: keyof Opt, name: string, help: string) => `<div class="or"><div><b>${name}</b><p>${help}</p></div><div class="seg">${CHOICES[k].map(([n, v], i) => `<button type="button" data-o="${k}" data-i="${i}" aria-pressed="${opt[k] === v}">${n}</button>`).join('')}</div></div>`;
  openDlg('options', 'Flight options', row('help', 'Flying', HELP[opt.help]) + row('time', 'Light', 'Day, evening or night.') + row('wind', 'Wind', paused ? 'Counts from the next flight.' : 'More wind, harder landing.') + row('up', isTouch ? 'Thumb up' : 'Up arrow, stick forward', 'Real pilots push forward for nose down.') + (isTouch ? row('steer', 'Steering', tiltNote || 'Your thumb, or turn the phone like a wheel.') : '') + `<div class="done"><button type="button" data-a="ctl">Controller</button><button type="button" class="launch" data-a="main"><b>${paused ? 'Continue' : 'Fly'}</b></button></div>`);
}
function menuList() {
  const row = (a: string, ic: string, name: string, text: string) => `<button type="button" data-a="${a}">${icon(ic)}<b>${name}</b><span>${text}</span></button>`;
  openDlg('menu', 'Menu', `<div class="mlist">${row('ctl', 'pad', 'Controller', 'Xbox, radio or DJI remote')}${row('modes', 'headset', 'Screen or headset', `Now: ${modeName}`)}<a href="./stories.html">${icon('book')}<b>Flight stories</b><span>Fifteen flights worth reading about</span></a><a href="./">${icon('drone')}<b>Fly a drone</b><span>Back to the drones</span></a>${document.fullscreenEnabled && !inApp ? row('full', 'full', document.fullscreenElement ? 'Exit full screen' : 'Full screen', 'Hide the browser around the game') : ''}</div>`);
}
/** Start a flight, in the headset if this is the cabin page and there is one. */
function go(id: StartId, screen = false) { dlg.close(); opt.start = id; save(); if (cabin() && !screen) { void enterVR(); return; } goFullscreen(); if (isTouch && opt.steer === 'tilt' && !tilt.on) void setTilt(); begin(id); }
function press(a: string) {
  if (a === 'main') { if (paused) { dlg.close(); goFullscreen(); tilt.level(); resume(); } else go(opt.start); } else if (a === 'again') go(opt.start); else if (a === 'screen') go(opt.start, true); else if (a === 'vr') void enterVR();
  else if (a === 'flights') flights(false); else if (a === 'emergency') { if (JET) flights(true); else go('quit'); } else if (a === 'options') options(); else if (a === 'menu') menuList(); else if (a === 'home') title('runway');
  else if (a === 'craft') setCraft(JET ? 'sky' : 'jet'); else if (a === 'city') picker.open(); else if (a === 'close') dlg.close(); else if (a === 'ctl') { dlg.close(); ctlUi.open(); } else if (a === 'modes') { dlg.close(); openModes(); }
  else if (a === 'full') { dlg.close(); if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => null); }
}
function drawMenu(p = paused) {
  paused = p; const el = $('hub'), end = state === 'end', first = !paused && !end, c = CRAFTS[JET ? 1 : 0], st = startOf(), had = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#hub [data-a]')?.dataset.a;
  const tile = (a: string, ic: string, name: string, text: string) => `<button type="button" class="tile" data-a="${a}">${icon(ic, 28)}<b>${name}</b><span>${text}</span></button>`, arrow = (n: string, s: string) => first ? `<button type="button" data-a="craft" aria-label="${s} aircraft">${icon(n, 26)}</button>` : '';
  const em = JET ? tile('emergency', 'alert', 'Emergencies', 'Something breaks') : tile('emergency', 'alert', 'Engine quits', 'Glide to the runway'), fl = tile('flights', 'plane', end ? 'Other flights' : 'Flights', 'Take off or land'), home = tile('home', 'home', 'Main screen', 'Change aircraft');
  el.innerHTML = `<header><div class="logo">${mark(34)}<b>Upsyfly Pilot</b></div><nav>${vrOk && first ? cabin() ? '<button type="button" data-a="screen">Fly on this screen</button>' : `<button type="button" class="vrbtn" data-a="vr">${icon('headset', 20)}Enter VR</button>` : ''}<button type="button" class="citychip" data-a="city">${icon('pin', 20)}<span>${CNAME}</span></button><button type="button" data-a="menu" aria-label="Menu">${icon('menu', 20)}<span>Menu</span></button></nav></header>
<section class="drone">${arrow('left', 'Previous')}<div class="who${end ? ' res' : ''}">${end ? `<h1>${a.crashed ? 'That was the end' : 'Landed'}</h1><p>${endText}${best ? `<br>Your best landing: <b>${best}</b>` : ''}</p>` : paused ? `<h1>Paused</h1><p>${st.name}</p>` : `<h1>${c[1]}</h1><p>${c[2]}</p>`}</div>${arrow('right', 'Next')}</section>
<section class="go"><div class="fly"><button type="button" class="launch" data-a="main"><b>${paused ? 'Continue' : end ? 'Fly again' : cabin() ? 'Enter the cabin in VR' : 'Fly'}</b><span>${paused ? 'Back to where you were' : `${st.name}, ${nameOf('time')}, ${opt.wind ? `${opt.wind} knots of wind` : 'no wind'}`}</span></button><button type="button" class="optbtn" data-a="options">${icon('options')}<span>Options</span></button></div>
<p class="first">${!first ? '' : mode === 'main' && !vrOk ? 'No headset here. Open this page in the browser of your Quest, or look around the cabin on this screen.' : best ? '' : 'First time? Press Fly. A coach helps you.'}</p>
<div class="tiles">${paused ? tile('again', 'again', 'Start again', 'Same flight') + fl + home : end ? fl + em + home : `${fl}${em}<a class="tile" href="./">${icon('drone', 28)}<b>Fly a drone</b><span>Back to the drones</span></a>`}</div></section>`;
  el.hidden = false; if (dlg.open && page === 'options') options();
  if (el.dataset.was !== state + paused) { el.dataset.was = state + paused; el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); const n = el.querySelector('.res b'), top = parseInt(n?.textContent ?? ''); if (n && /\/ 100/.test(n.textContent!) && !matchMedia('(prefers-reduced-motion: reduce)').matches) { const t0 = performance.now(), up = () => { const q = Math.min(1, (performance.now() - t0) / 900); n.textContent = `${Math.round(top * (1 - (1 - q) ** 3))} / 100`; if (q < 1) requestAnimationFrame(up); }; up(); } }
  if (had) el.querySelector<HTMLElement>(`[data-a=${had}]`)?.focus();
}
const click = (e: MouseEvent) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === dlg) dlg.close(); return; } const d = b.dataset; if (e.detail > 0) b.blur();          // mouse click: give Enter back to Fly
  if (d.s) go(d.s as StartId); else if (d.a) press(d.a);
  else if (d.o) { (opt as unknown as Record<string, unknown>)[d.o] = CHOICES[d.o][+d.i!][1]; save(); if (d.o === 'time') light(); if (d.o === 'steer') void setTilt(); drawMenu(); if (!e.detail) dlg.querySelector<HTMLElement>(`[data-o=${d.o}][data-i="${d.i}"]`)?.focus(); }
};
$('hub').addEventListener('click', click); dlg.addEventListener('click', click);
/** The main screen: the aircraft on the runway (or wherever a linked flight starts), seen from outside, or from the seat in the cabin mode. */
function title(id: StartId) { begin(id); state = 'menu'; intro = true; if (mode === 'main') { view = 0; look.x = 0.3; look.y = -0.02; } else { view = 1; look.x = 0.5; look.y = 0.02; } drawMenu(false); }
const light = () => { S.setTime(opt.time); renderer.toneMappingExposure = opt.time === 'night' ? 1.15 : 0.9; ship.day.k = opt.time === 'day' ? 0.08 : opt.time === 'evening' ? 0.35 : 1; };
$('menubtn').onclick = () => { if (state === 'fly') pause(); };
$('help').innerHTML = [['↑ ↓ ← →', 'nose and bank'], ['W S', 'throttle'], ['A D', 'pedals'], ['Space', JET ? 'brakes, speed brakes in the air' : 'brakes'], ['F V', 'flaps down, up'], ...(JET ? [['G', 'wheels up, down'], ['E', 'emergency handle']] : [['T G', 'trim nose up, down']]), ['B', 'parking brake'], ['Mouse', 'drag to look, use any knob'], ['Wheel', 'zoom'], ['Y', 'mouse flies the yoke'], ['C', JET ? 'outside, fly-by, cabin' : 'outside view'], ['R', 'start again'], ['H', 'show or hide this list']].map(([k, s]) => `<div class="row"><kbd>${k}</kbd><span>${s}</span></div>`).join('');

/* ---------- screens inside the cockpit ---------- */
const F = '"Space Grotesk", system-ui, sans-serif', M = '"JetBrains Mono", ui-monospace, monospace'; let scrT = 0, coachKey = '';
function drawScreen() {
  const { cv, tex } = ship.screen, g = cv.getContext('2d')!, e = a.euler, W = 640, H = 560, range = JET ? 9000 : 6000, k = W / 2 / range; g.fillStyle = '#05080b'; g.fillRect(0, 0, 640, 840); if (!a.ctl.master) { tex.needsUpdate = true; return; }
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.translate(W / 2, H * 0.62); g.rotate(-e.hdg); g.scale(k, k); g.translate(-a.pos.x, -a.pos.z); g.drawImage(S.mapCv, -SIZE / 2, -SIZE / 2, SIZE, SIZE); g.strokeStyle = '#fff'; g.lineWidth = 120; g.beginPath(); g.moveTo(0, -RWY.half); g.lineTo(0, RWY.half); g.stroke(); g.strokeStyle = 'rgba(255,176,32,.8)'; g.lineWidth = 22; g.setLineDash([180, 120]); g.beginPath(); g.moveTo(0, RWY.half); g.lineTo(0, 6500); g.moveTo(0, -RWY.half); g.lineTo(0, -6500); g.stroke(); g.restore();
  if (ms?.target) { const dx = (ms.target.x - a.pos.x) * k, dz = (ms.target.z - a.pos.z) * k, c = Math.cos(-e.hdg), n = Math.sin(-e.hdg); g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.strokeStyle = '#ff4fe0'; g.lineWidth = 7; g.beginPath(); g.moveTo(W / 2, H * 0.62); g.lineTo(W / 2 + dx * c - dz * n, H * 0.62 + dx * n + dz * c); g.stroke(); g.restore(); }
  const lab = (s: string, x: number, z: number) => { const dx = (x - a.pos.x) * k, dz = (z - a.pos.z) * k, c = Math.cos(-e.hdg), n = Math.sin(-e.hdg), px = W / 2 + dx * c - dz * n, py = H * 0.62 + dx * n + dz * c; if (px < 60 || px > W - 60 || py < 30 || py > H - 16) return; g.font = `700 30px ${F}`; g.textAlign = 'center'; g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(s, px, py); g.fillStyle = '#fff'; g.fillText(s, px, py); }; if (Math.hypot(a.pos.x, a.pos.z) > 900) lab('Airfield', 0, 900); lab(CNAME, CITY.x, CITY.z);
  g.fillStyle = '#ffb020'; g.strokeStyle = '#1a1000'; g.lineWidth = 4; g.beginPath(); g.moveTo(320, 320); g.lineTo(342, 374); g.lineTo(320, 362); g.lineTo(298, 374); g.closePath(); g.fill(); g.stroke();
  const d = Math.hypot(a.pos.x, a.pos.z), br = (Math.atan2(-a.pos.x, a.pos.z) * R2D + 360) % 360, gs = Math.hypot(a.vel.x, a.vel.z) / KT, rows: [string, string][] = [['GROUND SPEED', `${gs.toFixed(0)} kt`], ['WIND', opt.wind ? `${opt.wind} kt` : 'calm'], ['AIRFIELD', `${(d / 1852).toFixed(1)} nm`], ['BEARING', `${br.toFixed(0).padStart(3, '0')}°`], ['HEIGHT', `${Math.max(0, (a.pos.y - REST - landAt(a.pos.x, a.pos.z)) / FT).toFixed(0)} ft`], ['FUEL', `${a.fuel.toFixed(0)} ${JET ? 'kg' : 'l'}`]];
  g.fillStyle = '#0a1016'; g.fillRect(0, H, 640, 280); rows.forEach(([n, v], i) => { const x = 24 + (i % 2) * 316, y = H + 38 + Math.floor(i / 2) * 90; g.textAlign = 'left'; g.font = `600 24px ${F}`; g.fillStyle = '#9fb4c4'; g.fillText(n, x, y); g.font = `700 44px ${M}`; g.fillStyle = '#fff'; g.fillText(v, x, y + 44); }); tex.needsUpdate = true;
}
function drawCoach(html: string) {
  const vr = renderer.xr.isPresenting, el = $('coach'); el.hidden = vr || !html || state !== 'fly'; if (!vr) { if (html !== coachMsg) { const same = html.replace(/[\d.,]+/g, '') === coachMsg.replace(/[\d.,]+/g, ''); el.innerHTML = coachMsg = html; if (!same) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } } ship.coach.mesh.visible = false; return; }
  const key = vrMenu >= 0 ? `m${vrMenu}${vrSub}${state}` : html; ship.coach.mesh.visible = !!key; if (key === coachKey) return; coachKey = key; const { cv, tex } = ship.coach, g = cv.getContext('2d')!; g.clearRect(0, 0, 1024, 512); g.textBaseline = 'alphabetic';
  const plain = (s: string) => s.replace(/<a .*?<\/a>/g, '').replace(/<br>/g, ' ').replace(/<[^>]+>/g, ''), wrap = (s: string, y: number, z: number) => { g.font = `600 ${z}px ${F}`; let l = ''; const L: string[] = []; for (const w of s.split(' ')) { if (g.measureText(l + w).width > 940) { L.push(l); l = ''; } l += w + ' '; } L.push(l); L.forEach((q, i) => g.fillText(q.trim(), 42, y - (L.length - 1 - i) * z * 1.3)); return L.length; };
  if (vrMenu >= 0) { g.fillStyle = 'rgba(6,12,18,.94)'; g.beginPath(); g.roundRect(0, 0, 1024, 512, 30); g.fill(); g.textAlign = 'left'; let y = 60; if (state === 'end') { g.fillStyle = '#ffb020'; wrap(plain(endText).slice(0, 150), 90, 34); y = 140; } const L = vrList(), sz = Math.min(84, (state === 'end' ? 350 : 440) / L.length); if (state !== 'end') y = 20 + sz * 0.72; L.forEach((s, i) => { if (i === vrMenu) { g.fillStyle = '#14506a'; g.fillRect(20, y - sz * 0.72 + i * sz, 984, sz); } g.fillStyle = '#fff'; g.font = `${i === vrMenu ? 700 : 500} ${Math.min(48, sz * 0.78)}px ${F}`; g.fillText(i === 0 && state === 'end' ? 'Fly again' : s, 42, y + i * sz); }); }
  else if (html) { g.font = `600 44px ${F}`; g.textAlign = 'left'; const s = plain(html); let n = 1, w = 0; for (const q of s.split(' ')) { const m = g.measureText(q + ' ').width; if (w + m > 940) { n++; w = 0; } w += m; } const h = n * 57 + 40; g.fillStyle = 'rgba(6,12,18,.88)'; g.beginPath(); g.roundRect(0, 512 - h, 1024, h, 26); g.fill(); g.fillStyle = '#fff'; wrap(s, 482, 44); } tex.needsUpdate = true;
}

/* ---------- frame ---------- */
let quitT = 0; const camW = new THREE.Vector3(), chase = new THREE.Vector3(); let last = performance.now(), helpT = 0, helpOn = true, frames = 0, fpsAvg = 60, shake = 0;
function placeCam(dt: number) {
  const xr = renderer.xr.isPresenting; if (xr) { if (rig.parent !== ship.root) ship.root.add(rig); if (needCenter) center(); cam.near = 0.08; return; }
  if (view === 3) { if (rig.parent !== ship.root) ship.root.add(rig); rig.rotation.set(0, 0, 0); rig.position.copy((ship as JetShip).cabinEye); cam.position.set(0, (Math.random() - 0.5) * (a.onGround ? Math.min(0.012, a.vel.length() * 0.0002) : 0.001) - clamp(a.nz - 1, -0.6, 2) * 0.02, 0); cam.rotation.set(look.y - 0.06, look.x, 0, 'YXZ'); cam.fov = zoom; cam.near = 0.06; cam.updateProjectionMatrix(); return; }
  if (view === 0 && state !== 'menu' && state !== 'load' || state === 'menu' && view === 0) { if (rig.parent !== ship.root) ship.root.add(rig); rig.rotation.set(0, 0, 0); rig.position.copy(ship.eye); shake = a.running && state === 'fly' ? (JET ? 0.0002 : 0.0007) * (a.rpm / 2700) + (a.onGround ? Math.min(0.004, a.vel.length() * 0.00012) : 0) + a.stalled * 0.003 : 0; rig.position.y += (Math.random() - 0.5) * shake - clamp(a.nz - 1, -0.6, 2) * 0.012; cam.position.set(Math.abs(look.x) > 1.3 ? -Math.sign(look.x) * 0.04 : 0, 0, 0); cam.rotation.set(look.y - (JET ? 0.24 : 0.30), look.x, 0, 'YXZ'); cam.fov = cam.aspect < 1 ? Math.min(95, zoom + 32) : zoom; }
  else { if (rig.parent !== S.scene) S.scene.add(rig); rig.rotation.set(0, 0, 0); rig.position.set(0, 0, 0); const h = a.euler.hdg; if (view === 2) { const d = chase.distanceTo(a.pos); if (d > (JET ? 620 : 420) || chase.y === 0) { chase.copy(a.pos).addScaledVector(a.vel, JET ? 3.4 : 4.5); chase.x += Math.cos(h) * (JET ? 60 : 28); chase.z += Math.sin(h) * (JET ? 60 : 28); chase.y = Math.max(landAt(chase.x, chase.z) + 3, a.pos.y - 4); } cam.position.copy(chase); cam.fov = clamp((JET ? 5600 : 2600) / Math.max(30, d), 8, 60); } else { const y = -h + look.x * 1.5 + (state === 'load' || !view ? 2.4 : 0), p = clamp(0.2 - look.y, -0.15, 1.3), r = (JET ? 38 : 13) * (state !== 'fly' ? clamp(1.05 / cam.aspect, 1, 1.7) : 1); v1.set(Math.sin(y) * Math.cos(p) * r, Math.sin(p) * r, Math.cos(y) * Math.cos(p) * r).add(a.pos); v1.y = Math.max(v1.y, landAt(v1.x, v1.z) + 0.8); cam.position.lerp(v1, camW.distanceTo(a.pos) > (JET ? 160 : 60) ? 1 : 1 - Math.exp(-dt * (JET ? 30 : 9))); cam.fov = 55; } cam.lookAt(a.pos); }
  const w = innerWidth, h = innerHeight, side = w > h && h < 500; if (state !== 'fly' && view === 1) cam.setViewOffset(w, h, side ? w * 0.24 : 0, h * (side ? 0.04 : 0.2), w, h); else if (cam.view?.enabled) cam.clearViewOffset();      // menus: the aircraft sits clear of the buttons
  cam.near = view === 0 ? 0.06 : 0.5; cam.updateProjectionMatrix();
}
function tick(dt: number) { controls(dt); a.update(dt, world); if (!a.crashed && S.thingAt(a.pos.x, a.pos.z) && a.pos.y < S.thingTop + 1) a.crashed = 'You flew into something.'; if (ms) { ms.tick(dt, S.solidAt(a.pos.x, a.pos.z)); (ship as JetShip).alerts = ms.alerts; } else if (opt.start === 'quit' && a.fuel && (quitT += dt) > 7) { a.fuel = 0; snd.crash(0.25); } const lim = SIZE / 2 - 1200; if (Math.abs(a.pos.x) > lim || Math.abs(a.pos.z) > lim) flash('Edge of the map: turn back.'); judge(dt); }
function frame() {
  const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; frames++; t += dt; if (raw > 0) fpsAvg += (1 / raw - fpsAvg) * 0.05; if (state === 'load') return; const xr = renderer.xr.isPresenting;
  dji.flying = state === 'fly' && !anyDialog();
  if (state !== 'fly' && !xr) { if (dlg.open) nav.update(dlg, () => dlg.close()); else if (!anyDialog()) nav.update($('hub'), () => { if (paused) resume(); }); if (intro && view === 1) look.x += dt * 0.07; }
  vrInput(dt); if (state === 'fly' && vrMenu < 0) { tick(dt); }
  ship.root.position.copy(a.pos); ship.root.quaternion.copy(a.quat); ship.update(a, dt, inst); const nk = S.night, pl = ship.lights.panel && a.ctl.master; ship.panel.light(nk > 0.6 ? (pl ? 0.8 : 0.1) : nk > 0.2 ? 0.85 : 0.95); ship.root.updateMatrixWorld(true); ship.outside(!xr && view !== 0 && view !== 3); placeCam(dt); rig.updateMatrixWorld(true); drawArms(dt); cam.getWorldPosition(camW); S.update(a.pos, camW, wind, t);
  if (state === 'fly' && helpOn && helpT < 90 && (!a.onGround || a.vel.length() > 4) && (helpT += dt) > (opt.start === 'runway' || opt.start === 'cold' ? 0.4 : 5)) { helpOn = false; helpT = 99; } $('help').hidden = state !== 'fly' || xr; $('help').classList.toggle('gone', !helpOn);      /* gone as soon as you roll; H brings it back */ if ((scrT -= dt) < 0) { scrT = 0.2; drawScreen(); } flashT -= dt; const line = state === 'fly' ? (flashT > 0 ? flashS : settle(coach(dt), dt)) : ''; drawCoach(line);
  snd.update(a, state === 'fly' && vrMenu < 0, view === 0 || view === 3 || xr, ms?.alarm ?? null, jet?.scrape ?? false); $('menubtn').hidden = $('read').hidden = xr || state !== 'fly'; if (state !== 'fly' || xr) $('tip').hidden = true; phoneUi(raw); if (view === 0 && !isTouch) $('read').hidden = true; else if (!$('read').hidden) $('read').innerHTML = `<div>${(a.ias / KT).toFixed(0)} <span>knots</span></div><div>${((a.pos.y - REST) / FT).toFixed(0)} <span>ft</span></div><div>${(a.euler.hdg * R2D).toFixed(0).padStart(3, '0')}° <span>heading</span></div>`;
  renderer.render(S.scene, cam);
}
const size = () => { if (renderer.xr.isPresenting) return; renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', size); size();

async function boot() {
  const p = (k: number, s: string) => { $('bar').style.width = k * 100 + '%'; $('loadmsg').textContent = s; }; await Promise.race([document.fonts.load('600 20px "Space Grotesk"'), new Promise(r => setTimeout(r, 2500))]).catch(() => null);
  await S.build(p, capital).catch(e => { if (!capital) throw e; console.error('city failed', e); setCapital(''); alert(`${CNAME} could not be loaded. Back to Meridian.`); location.reload(); return new Promise<void>(() => {}); }); p(0.9, 'Assembling the aircraft'); await new Promise(r => setTimeout(r, 20)); ship = JET ? buildJet(lite) : buildSkylark(); if (JET) S.big();  S.scene.add(ship.root); light(); vrOk = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false) ?? false;
  title(opt.start); $('load').hidden = true; renderer.setAnimationLoop(frame); snd.volume = settings.v.volume;
  if (vrOk && (window as { __vrGranted?: boolean }).__vrGranted) void enterVR(true);      // from the drones, still wearing the headset
}
boot().catch(e => { console.error(e); $('loadmsg').textContent = 'Something went wrong while loading. Reload the page to try again.'; });
(window as unknown as { __plane: unknown }).__plane = { a, S, opt, inst, look, THREE, renderer, hands, rig, cam, begin, act, setFlaps, get ship() { return ship; }, get state() { return state; }, get frames() { return frames; }, get fps() { return fpsAvg; }, get line() { return coachMsg; }, get step() { return step; }, value, tick, get vrMenu() { return vrMenu; }, set view(v: number) { view = v; }, get end() { return endText; }, ms, jf, jet, emg, set zoom(v: number) { zoom = v; }, set auto(f: typeof auto) { auto = f; }, yk, wind, get device() { return device; }, run(sec: number) { const L: string[] = []; for (let i = 0; i < sec * 60 && state === 'fly'; i++) { tick(1 / 60); flashT -= 1 / 60; const m = coach(1 / 60).replace(/<[^>]+>/g, '').replace(/[\d,.]+/g, '#'); if (m && !L.includes(m)) L.push(m); } return L; }, center() { needCenter = true; } };
