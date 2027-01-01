import { ready, steady, step } from '../safe';
import * as THREE from 'three';
import './guns.css';
import { device } from '../device';
import { esc } from './room';
import { Arena } from './arena';
import { Bot, LEVELS, type Level } from './bots';
import { Controls } from './controls';
import { Fx } from './fx';
import { Fighter, Game, SPEED, TIME } from './game';
import { codeFromLink } from '../race/code';
import { Hud, place } from './hud';
import { Link } from './link';
import { RoomPanel } from './room';
import { Sound } from './sound';
import { Cockpit } from './vr';

// Gunns and Roses, in beta: a page of its own (guns.html), linked from Missions, Friends and the menu in the headset.
// Alone you play against five computer pilots. In a room (link.ts) friends take their seats, and nobody can stop the clock.

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, lite = device !== 'computer', phone = device === 'phone', V = THREE.Vector3, { damp, clamp } = THREE.MathUtils;
document.body.classList.toggle('phone', phone);
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' }); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; renderer.shadowMap.enabled = true; renderer.shadowMap.type = lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xcdb49c, 0.0021); const cam = new THREE.PerspectiveCamera(68, 1, 0.1, 1400), seat = new THREE.Group(); seat.add(cam); scene.add(seat);
await Promise.race([Promise.all([document.fonts.load('700 40px "Space Grotesk"'), document.fonts.load('700 40px "JetBrains Mono"')]), new Promise(r => setTimeout(r, 2500))]).catch(() => null);

const arena = new Arena(renderer, lite), fx = new Fx(), sound = new Sound(), hud = new Hud($<HTMLCanvasElement>('hud')), controls = new Controls($('gl')); scene.add(arena.group, fx.group);
let level: Level = 'normal', state: 'menu' | 'play' | 'pause' | 'end' = 'menu', shake = 0, fov = 68, endT = 0, warn = false, warnT = 0, ratio = Math.min(devicePixelRatio || 1, lite ? 1.5 : 2), slowT = 0, lastN = 0; const inVR = () => renderer.xr.isPresenting;
try { const l = localStorage.getItem('guns.level'); if (l && l in LEVELS) level = l as Level; } catch { /* private window */ }

const game: Game = new Game(arena, fx, {
  shot: f => { sound.gun(f === me ? undefined : f.pos, f.over > 0); if (f === me) { shake = Math.max(shake, 0.1); if (inVR()) cockpit.buzz(0.35, 25, 'right'); } },
  hit: (by, to, n, from) => { if (by === me && to !== me) sound.hit(hud.hit(to)); if (to === me) { hud.hurt(from, n); sound.hurt(); shake = Math.max(shake, 0.25 + n * 0.008); if (inVR()) cockpit.hurt(from); else if (phone) navigator.vibrate?.(25); } pilot(to)?.alarm(n > 30); },
  down: (by, to) => { hud.down(by, to, me); if (by === me) sound.kill(); if (to === me) { shake = 1; if (phone) navigator.vibrate?.(140); } }, pick: (f, k) => { if (f === me) { hud.pick(k); sound.pick(k); } }, boom: (p, big) => { sound.boom(p, big); shake = Math.max(shake, 0.9 - p.distanceTo(me.pos) * 0.05); }, rocket: f => sound.rocket(f === me ? undefined : f.pos), dash: f => sound.dash(f === me ? undefined : f.pos),
  back: f => { if (f === me) { controls.face(f.yaw); cockpit.yaw = f.yaw; } else pilot(f)?.reset(); }, match: () => begin(), over: () => { nextT = NEXT; if (state === 'play' || state === 'pause') { slowT = inVR() || live() ? 0 : 1.3; endT = 1.6; sound.end(game.winner === me); hud.say(game.winner === me ? 'You won!' : `${game.winner!.name} won`, '', '#FFB020', 3); } }
}, arena.env); scene.add(game.group);
/** Six seats, each with its own colour and drone, the same on every device. The name is the computer pilot's, when nobody sits there. */
const SEAT = [['Ziggy', '#FFB020', 0], ['Robo', '#3FD0FF', 2], ['Rusty', '#FF5E78', 1], ['Moss', '#5BE38C', 0], ['Nova', '#B48CFF', 1], ['Chalk', '#EEF3F6', 2]] as const; SEAT.forEach(([n, c, l], i) => game.add(new Fighter(i, n, c, l, false, arena.env)));
let me = game.fighters[0]; const NEXT = 9; let nextT = 0, poseT = 0, worldT = 0;
/** All computer pilots, and the one in this seat if it flies on this device. */
const all = game.fighters.map(f => new Bot(f, game, arena, level)); let bots: Bot[] = []; const pilot = (f: Fighter | null) => bots.find(b => b.f === f);
const net = new Link(game), live = () => net.playing;
const cockpit = new Cockpit(renderer, scene, cam, hud, arena.env); cockpit.onTrigger = () => { if (state === 'end' && endT < -0.8 && !live()) start(); };
if (lite) for (const f of game.fighters) f.body.root.traverse(o => { o.castShadow = false; });

/* ---------- start, pause, end ---------- */
/** Who sits where. Alone: you in the first seat. In a room: what the boss says. */
function seats() {
  const on = live(), old = me, boss = !on || net.isBoss, mine = on ? net.seatOf(net.me) : 0; game.boss = boss; game.tell = on ? m => net.tell(m) : null;
  game.fighters.forEach((f, i) => { const id = on ? net.seats[i] : i === 0 ? 'me' : ''; f.human = !!id; f.remote = on && (id ? i !== mine : !boss); f.name = i === mine ? 'You' : id ? net.friends.get(id)?.name ?? 'Pilot' : SEAT[i][0]; });
  if (mine >= 0) me = game.fighters[mine]; if (me !== old) { old.hand = null; old.body.guns.visible = true; old.body.root.scale.setScalar(1); controls.face(me.yaw); cockpit.yaw = me.yaw; }
  const was = bots; bots = all.filter(b => !b.f.human && !b.f.remote); for (const b of bots) { b.level = level; if (!was.includes(b)) b.reset(); } game.slow = LEVELS[level].slow;
}
function match() { seats(); game.reset(); for (const b of bots) b.reset(); begin(); }
/** From the menu (or the trigger in the headset): alone it starts at once, in a room you drop in or open the fight. */
function start() { sound.start(); if (net.status === 'in') { if (!inVR()) controls.grab(); if (!net.playing) { game.enter(); net.play(); } panel.hide(); } else match(); }
net.onBoss = fresh => { if (fresh) match(); else { seats(); hud.say('You keep the score now', '', '#F5F8FA', 1.6); } };
net.onSeats = () => { const had = state !== 'menu'; seats(); if (!had && net.seatOf(net.me) >= 0) { game.enter(); begin(); } };
/** The computer pilot with the fewest points makes room. */
net.free = () => game.rank().reverse().find(f => !net.seats[f.id])?.id ?? -1;
net.onSit = i => { const f = game.fighters[i]; game.seat(f); if (!game.done && game.time > TIME - 30) { match(); hud.say(`${f.name} is here`, 'New match', f.color, 2); } else hud.say(`${f.name} is here`, '', f.color, 1.6); };
net.onChange = () => { if (net.status === 'in' && level !== net.level) { level = net.level; levels(); } panel.draw(); words(); };
function begin() { step(`playing, ${live() ? 'with friends' : 'alone'}, ${level}`); hud.reset(); controls.face(me.yaw); cockpit.yaw = me.yaw; state = 'play'; warn = false; lastN = 0; slowT = 0; screens(); controls.show(!inVR()); if (!inVR() && !controls.locked) controls.grab(); }
function screens() { $('menu').hidden = state !== 'menu' || inVR(); $('pause').hidden = state !== 'pause'; $('end').hidden = !(state === 'end' && endT <= 0) || inVR(); document.querySelectorAll<HTMLElement>('#pause [data-a=again], #end [data-a=again]').forEach(b => { b.hidden = live(); }); document.querySelector('#pause h2')!.textContent = live() ? 'The fight goes on' : 'Paused'; $('hud').hidden = inVR() || state === 'menu' || state === 'pause' || state === 'end' && endT <= 0; }
function pause() { if (state !== 'play' || inVR() || game.done) return; state = 'pause'; controls.show(false); controls.drop(); if (!live()) sound.hush(true); screens(); document.querySelector<HTMLElement>('#pause .main')!.focus(); }
function resume() { state = 'play'; sound.hush(false); controls.show(true); controls.grab(); screens(); }
function menu() { net.stop(); state = 'menu'; sound.hush(false); controls.show(false); controls.drop(); demo(); screens(); }
/** Behind the menu the others fight among themselves. */
function demo() { seats(); for (const b of bots) b.level = 'normal'; game.slow = 0.9; game.reset(); game.wait = 0; for (const b of bots) b.reset(); me.alive = false; me.out = 1e9; me.body.root.visible = false; }
function table() { const r = game.rank(), i = r.indexOf(me), acc = me.shots ? Math.round(me.hits / me.shots * 100) : 0; document.querySelector('#end h2')!.textContent = i === 0 ? 'You won!' : `${place(i + 1)} of ${r.length}`; document.querySelector('#end p')!.textContent = `${acc}% of your shots hit.${me.best > 1 ? ` Best streak ${me.best}.` : ''}`; document.querySelector('#end .wait')!.textContent = ''; document.querySelector('#end tbody')!.innerHTML = r.map(f => `<tr style="color:${f.color}"><td>${esc(f.name)}</td><td>${f.kills}</td><td>${f.deaths}</td></tr>`).join(''); }
/** In a room the next match comes by itself. */
function next() { const t = nextT > 0 ? `Next match in ${Math.ceil(nextT)}.${controls.locked ? ' Esc frees the mouse.' : ''}` : 'Starting the next match.', p = document.querySelector('#end .wait')!; if (p.textContent !== t) p.textContent = t; }
controls.onPause = pause; controls.onLost = pause; document.addEventListener('visibilitychange', () => { if (!document.hidden) return; if (live() && !inVR()) menu(); else pause(); });
document.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-l]'); if (!b) return; if (b.dataset.l) { level = b.dataset.l as Level; try { localStorage.setItem('guns.level', level); } catch { /* private window */ } levels(); if (net.status === 'in') net.setLevel(level); } else if (b.dataset.a === 'resume') resume(); else if (b.dataset.a === 'again') { sound.hush(false); start(); } else if (b.dataset.a === 'quit') menu(); });
const levels = () => document.querySelectorAll<HTMLElement>('[data-l]').forEach(b => { const on = b.dataset.l === level; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); levels();
const sens = $<HTMLInputElement>('sens'), vol = $<HTMLInputElement>('vol'); sens.value = String(controls.sens); sens.oninput = () => controls.save(+sens.value); vol.value = String(sound.volume); vol.oninput = () => sound.set(+vol.value);
const HOW: Record<string, [string, string][]> = {
  computer: [['Mouse', 'aim, left button shoots'], ['W A S D', 'fly. Forward is where you look'], ['Space, C', 'up, down'], ['Shift', 'dash, also shakes off rockets'], ['E', 'rocket'], ['Xbox pad', 'works too']],
  phone: [['Left thumb', 'fly. Forward is where you look'], ['Right thumb', 'aim. It shoots by itself'], ['Dash', 'dodge, also shakes off rockets'], ['Rocket', 'follows whoever is in front of you']],
  quest: [['Right hand', 'aim, trigger shoots'], ['Left stick', 'fly where you look'], ['Right stick', 'turn, up, down'], ['A or X', 'dash, also shakes off rockets'], ['Left trigger', 'rocket']]
}; $('keys').innerHTML = HOW[device].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
const play = $<HTMLButtonElement>('play'), vr = $<HTMLButtonElement>('vr'); play.onclick = start;
/** What the buttons on the menu say. */
function words() { const on = net.status === 'in'; $('friends').textContent = net.status === 'joining' ? 'Opening the room' : on ? `Room ${net.code} (${net.friends.size + 1})` : 'Play with friends'; if (!play.disabled) play.textContent = device === 'quest' && !vr.hidden ? 'Play on this screen' : on && net.busy ? 'Jump in' : 'Play'; }
const panel = new RoomPanel(net, { play: start, busy: () => state !== 'menu' }); $('friends').onclick = () => panel.show();
navigator.xr?.isSessionSupported('immersive-vr').then(ok => { if (!ok) return; vr.hidden = false; if (device === 'quest') { vr.classList.add('main'); play.before(vr); play.style.background = 'rgba(10,16,22,.5)'; play.style.color = '#f5f8fa'; play.textContent = 'Play on this screen'; } }).catch(() => null);
vr.onclick = async () => { try { sound.start(); await renderer.xr.setSession(await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] })); } catch { vr.textContent = 'The headset said no'; } };
renderer.xr.addEventListener('sessionstart', () => { renderer.xr.setFoveation(1); cockpit.show(true); cockpit.rig.add(cam); start(); });      // (in a room, too: you drop in)
renderer.xr.addEventListener('sessionend', () => { cockpit.show(false); me.hand = null; me.body.guns.visible = true; me.body.root.scale.setScalar(1); seat.add(cam); cam.quaternion.identity(); cam.position.set(0, 0, 0); size(); menu(); });

/* ---------- camera ---------- */
const dir = new V(), eye = new V(), goal = new V(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), BACKW = 6.6, UPW = 2.05; let drift = 0; const lag = new V();
function aimCam(dt: number) {
  if (!me.alive) { if (me.killer?.alive) { q.setFromRotationMatrix(new THREE.Matrix4().lookAt(cam.position, me.killer.pos, cam.up)); cam.quaternion.slerp(q, 1 - Math.exp(-5 * dt)); } return; }
  cam.quaternion.setFromEuler(e.set(controls.pitch, controls.yaw, 0)); cam.getWorldDirection(dir); lag.lerp(me.vel, 1 - Math.exp(-9 * dt)); eye.copy(me.pos); eye.y += UPW; goal.copy(dir).multiplyScalar(-1); const r = arena.ray(eye, goal, BACKW + 0.5), l = r ? Math.max(1.2, r.t - 0.5) : BACKW; cam.position.copy(eye).addScaledVector(goal, l).addScaledVector(lag, -0.022); if (cam.position.y < 0.5) cam.position.y = 0.5;
}
function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); hud.size(w, h); fx.tall(h * ratio); } addEventListener('resize', size); size();

/* ---------- every frame ---------- */
let last = performance.now(), slowFrames = 0, okFrames = 0;
function frame(now: number) {
  const raw = Math.min(0.05, Math.max(0.0005, (now - last) / 1000)); last = now; const xr = inVR(); if (!xr) pace(raw); const away = xr && renderer.xr.getSession()?.visibilityState !== 'visible'; if ((state === 'pause' || away) && !live()) { renderer.render(scene, cam); return; }
  if (slowT > 0) slowT -= raw; const dt = raw * (slowT > 0 ? 0.25 : 1); let on: Fighter | null = null;
  if (state === 'pause' || away) { const w = me.wish; w.move.set(0, 0, 0); w.fire = w.rocket = w.dash = false; if (!xr) aimCam(raw); }      // with friends the fight does not wait for you
  else if (state !== 'menu') { if (xr) on = cockpit.read(dt, me, game, arena); else { aimCam(raw); on = controls.read(raw, me, game, arena, cam, BACKW + 1); } if (state === 'end') me.wish.fire = false; }
  for (const b of bots) b.update(dt, bots); game.update(dt); if (game.wait > 0 && state === 'play') { const n = Math.ceil(game.wait - 0.2); if (n !== lastN && n <= 3) { lastN = n; sound.tick(n <= 0); if (n <= 0) hud.say('Go!', '', '#FFB020', 0.7); } }
  if (live()) { if (net.seatOf(net.me) >= 0) { if ((poseT -= raw) <= 0) { poseT = 0.05; net.sendPoses(); } if (net.isBoss && (worldT -= raw) <= 0) { worldT = 0.2; net.tell(game.world()); } } if (game.done && (nextT -= raw) <= 0 && net.isBoss) match(); }
  const after = game.rockets.some(r => r.to === me); if (after && !warn) warnT = 0; warn = after; if (after && (warnT -= raw) < 0) { warnT = 0.2; sound.warn(); } if (after) for (const r of game.rockets) { const b = pilot(r.to); if (b && r.p.distanceTo(b.f.pos) < 12 && Math.random() < dt * 4) b.alarm(true); }
  if (!after) for (const r of game.rockets) if (r.to && r.to !== me && r.p.distanceTo(r.to.pos) < 12 && Math.random() < dt * 4) pilot(r.to)?.alarm(true);
  hud.step(raw); if ((state === 'play' || state === 'pause') && game.done) { if ((endT -= raw) <= 0) { state = 'end'; if (!xr) { controls.show(false); if (!live()) controls.drop(); table(); } screens(); } } else if (state === 'end') { endT -= raw; if (live() && !xr) next(); } if (state === 'menu' && game.done) demo();
  if (xr) { const r = game.rank(), i = r.indexOf(me); cockpit.place(raw, me, game, warn, state === 'end' ? [i === 0 ? 'You won!' : `${place(i + 1)} of ${r.length}`, live() ? `Next match in ${Math.max(1, Math.ceil(nextT))}` : 'Pull the trigger to play again'] : null); sound.listen(me.pos, cockpit.yaw); cam.getWorldPosition(eye); }
  else if (state === 'menu') { drift += raw * 0.05; cam.position.set(Math.sin(drift) * 52, 21 + Math.sin(drift * 1.7) * 5, Math.cos(drift) * 41); cam.lookAt(Math.sin(drift + 1.3) * 12, 7, Math.cos(drift + 1.3) * 10); sound.listen(cam.position, 0); eye.copy(cam.position); }
  else { aimCam(raw); const k = shake * shake * 0.05; if (me.alive) { cam.rotateX((Math.random() - 0.5) * k); cam.rotateY((Math.random() - 0.5) * k); cam.rotateZ((Math.random() - 0.5) * k); } const f = 68 + clamp(me.vel.length() - SPEED * 0.6, 0, 30) * 0.5; fov = damp(fov, f, 9, raw); cam.fov = fov; cam.updateProjectionMatrix(); sound.listen(me.pos, controls.yaw); eye.copy(cam.position); cam.updateMatrixWorld(); hud.hint = device === 'computer' && controls.hands === 'mouse' && !controls.locked && state === 'play' ? 'Click to aim with the mouse' : ''; hud.draw(raw, me, game, arena, cam, me.alive ? on : null, warn, controls.hands === 'touch'); controls.state(me); }
  shake = Math.max(0, shake - raw * 2.6); sound.motor(me.vel.length(), me.alive && state !== 'menu'); fx.update(dt, eye); arena.update(now / 1000, me.pos); renderer.render(scene, cam); if (lite) renderer.shadowMap.autoUpdate = false;
}
/** A slow computer gets a softer picture instead of a stutter. */
function pace(dt: number) { if (dt > 1 / 42) { if (++slowFrames > 45 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.85); slowFrames = okFrames = 0; size(); } } else { slowFrames = Math.max(0, slowFrames - 1); okFrames++; } }
demo(); menu(); play.disabled = false; words(); { const c = codeFromLink(); if (c) { void net.enter(c); panel.show(); } } addEventListener('pagehide', () => net.stop()); addEventListener('gate', e => { if ((e as CustomEvent<boolean>).detail) pause(); }); renderer.setAnimationLoop(steady(renderer, frame)); ready();
if ((window as { __vrGranted?: boolean }).__vrGranted && !vr.hidden) vr.click();      // came from the drones, still wearing the headset
Object.assign(window, { __g: { game, arena, get me() { return me; }, get bots() { return bots; }, net, panel, controls, cockpit, renderer, scene, cam, hud, sound, fx, start, frame, get state() { return state; }, set level(l: Level) { level = l; } } });
