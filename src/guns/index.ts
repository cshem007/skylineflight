import { firstPad } from '../academy/controls';
import { gunLabels, GuideBoard, kindOf, nameOf, PadGuide, paintGuide } from '../padguide';
import * as THREE from 'three';
import './guns.css';
import { device } from '../device';
import { step } from '../safe';
import { Arena } from './arena';
import { Bot, LEVELS, type Level } from './bots';
import { Controls } from './controls';
import { Fx } from './fx';
import { Fighter, Game, SPEED, TIME } from './game';
import { Hud, place } from './hud';
import { Link, SEATS, type Wire } from './link';
import { Sound } from './sound';
import { Cockpit } from './vr';

// Gunns and Roses: a game inside the simulator, like Tag and the Race. It borrows the picture (renderer) from main.ts while it is open,
// draws its own place, and takes everything away again when it closes. Alone you play against five computer pilots. With a room
// (race/party.ts) friends take their seats, and nobody can stop the clock.

export interface Borrowed {
  renderer: THREE.WebGLRenderer; canvas: HTMLCanvasElement; /** The room you are in, or null = alone. */ wire: Wire | null; /** With friends: you start the fight, the others wait for you. */ first: boolean; /** You may end it for everybody. */ host(): boolean;
  /** Back to where you came from. */ leave(): void; /** Host: everybody back to the room. */ endAll(): void; /** From the menu: play with friends instead. */ friends(): void;
}
export interface Guns { readonly live: boolean; frame(now: number): void; /** The back button of a phone. */ back(): void; close(): void }

const V = THREE.Vector3, { damp, clamp } = THREE.MathUtils, esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** Each seat has its own colour and drone, the same on every device. The name is the computer pilot's. The last two are only for people: computer pilots fill up to six. */
const SEAT = [['Ziggy', '#FFB020', 0], ['Robo', '#3FD0FF', 2], ['Rusty', '#FF5E78', 1], ['Moss', '#5BE38C', 0], ['Nova', '#B48CFF', 1], ['Chalk', '#EEF3F6', 2], ['', '#FF7AD9', 0], ['', '#C6E84A', 1]] as const, CROWD = 6, NEXT = 9, BACKW = 6.6, UPW = 2.05;
const HOW: Record<string, [string, string][]> = {
  computer: [['Mouse', 'aim, left button shoots'], ['W A S D', 'fly. Forward is where you look'], ['Space, C', 'up, down'], ['Shift', 'dash, also shakes off rockets'], ['E', 'rocket'], ['Xbox pad', 'works too']],
  phone: [['Left thumb', 'fly. Forward is where you look'], ['Right thumb', 'aim. It shoots by itself'], ['Dash', 'dodge, also shakes off rockets'], ['Rocket', 'follows whoever is in front of you']],
  quest: [['Right hand', 'aim, trigger shoots'], ['Left stick', 'fly where you look'], ['Right stick', 'turn, up, down'], ['A or X', 'dash, also shakes off rockets'], ['Left trigger', 'rocket']]
};
const PAGE = `<canvas id="ghud"></canvas>
<div id="gmenu" hidden><div class="top"><button type="button" class="home" data-a="leave">‹ Home</button><h1>Gunns and Roses</h1><p class="lead">Six drones, one container port. First to 12 wins.</p>
<div class="levels" role="group" aria-label="How good the others are"><button type="button" data-l="easy">Easy</button><button type="button" data-l="normal">Normal</button><button type="button" data-l="hard">Hard</button></div>
<div class="go"><button type="button" class="main" data-a="start">Play</button><button type="button" class="second" data-a="friends">Play with friends</button></div></div><dl id="gkeys"></dl><canvas id="gpad" class="guide" hidden></canvas></div>
<section id="gpause" hidden><h2></h2><button type="button" class="main" data-a="resume">Keep playing</button><button type="button" data-solo data-a="again">Start over</button><button type="button" data-solo data-a="menu">Back to the menu</button><button type="button" data-host data-a="all">Pick another game</button><button type="button" data-room data-a="leave">Leave the fight</button>
<label>Aim speed <input class="sens" type="range" min="0.3" max="3" step="0.1"></label><label>Sound <input class="vol" type="range" min="0" max="1" step="0.05"></label><canvas id="gpad2" class="guide" hidden></canvas></section>
<section id="gend" hidden><h2></h2><p class="how"></p><p class="wait" aria-live="polite"></p><table><thead><tr><th>Pilot</th><th>Got</th><th>Lost</th></tr></thead><tbody></tbody></table>
<div class="next"><button type="button" class="main" data-solo data-a="again">Play again</button><button type="button" data-solo data-a="menu">Back to the menu</button><button type="button" data-host data-a="all">Pick another game</button><button type="button" data-room data-a="leave">Leave the fight</button></div></section>
<div id="gwait">Getting the drones ready</div>`;

export async function openGuns(B: Borrowed): Promise<Guns> {
  const { renderer, wire } = B, live = !!wire, xr = renderer.xr.isPresenting, lite = device !== 'computer', phone = device === 'phone', off = new AbortController(), on = { signal: off.signal }, html = document.documentElement;
  const root = document.createElement('div'); root.id = 'guns'; root.classList.toggle('phone', phone); root.innerHTML = PAGE; document.body.append(root); const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector(s) as T, all$ = (s: string) => root.querySelectorAll<HTMLElement>(s);
  await Promise.race([Promise.all([document.fonts.load('700 40px "Space Grotesk"'), document.fonts.load('700 40px "JetBrains Mono"')]), new Promise(r => setTimeout(r, 2500))]).catch(() => null); await new Promise(r => setTimeout(r, 30));      // (the waiting line is on the screen before the building starts)
  const was = { exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, kind: renderer.shadowMap.type, auto: renderer.shadowMap.autoUpdate, sideways: html.hasAttribute('data-sideways') };
  renderer.toneMappingExposure = 0.92; renderer.shadowMap.enabled = renderer.shadowMap.autoUpdate = true; renderer.shadowMap.type = lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; if (phone) { html.setAttribute('data-sideways', ''); dispatchEvent(new Event('resize')); }      // two thumbs need the wide side

  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xcdb49c, 0.0021); const cam = new THREE.PerspectiveCamera(68, 1, 0.1, 1400);
  const arena = new Arena(renderer, lite), fx = new Fx(), sound = new Sound(), hud = new Hud($<HTMLCanvasElement>('#ghud')), controls = new Controls(B.canvas, root, off.signal); scene.add(arena.group, fx.group);
  let level: Level = 'normal', state: 'menu' | 'play' | 'pause' | 'end' = 'menu', shake = 0, fov = 68, endT = 0, warn = false, warnT = 0, ratio = Math.min(renderer.getPixelRatio(), lite ? 1.5 : 2), slowT = 0, lastN = 0, closed = false;
  try { const l = localStorage.getItem('guns.level'); if (l && l in LEVELS) level = l as Level; } catch { /* private window */ }

  const game: Game = new Game(arena, fx, {
    shot: f => { sound.gun(f === me ? undefined : f.pos, f.over > 0); if (f === me) { shake = Math.max(shake, 0.1); if (xr) cockpit.buzz(0.35, 25, 'right'); } },
    hit: (by, to, n, from) => { if (by === me && to !== me) sound.hit(hud.hit(to)); if (to === me) { hud.hurt(from, n); sound.hurt(); shake = Math.max(shake, 0.25 + n * 0.008); if (xr) cockpit.hurt(from); else if (phone) navigator.vibrate?.(25); } pilot(to)?.alarm(n > 30); },
    down: (by, to) => { hud.down(by, to, me); if (by === me) sound.kill(); if (to === me) { shake = 1; if (phone) navigator.vibrate?.(140); } }, pick: (f, k) => { if (f === me) { hud.pick(k); sound.pick(k); } }, boom: (p, big) => { sound.boom(p, big); shake = Math.max(shake, 0.9 - p.distanceTo(me.pos) * 0.05); }, rocket: f => sound.rocket(f === me ? undefined : f.pos), dash: f => sound.dash(f === me ? undefined : f.pos),
    back: f => { if (f === me) { controls.face(f.yaw); cockpit.yaw = f.yaw; } else pilot(f)?.reset(); }, match: () => begin(), over: () => { nextT = NEXT; if (state === 'play' || state === 'pause') { slowT = xr || live ? 0 : 1.3; endT = 1.6; sound.end(game.winner === me); hud.say(game.winner === me ? 'You won!' : `${game.winner!.name} won`, '', '#FFB020', 3); } }
  }, arena.env); scene.add(game.group);
  SEAT.slice(0, live ? SEATS : CROWD).forEach(([n, c, l], i) => { const f = new Fighter(i, n, c, l, false, arena.env); f.off = i >= CROWD; game.add(f); });
  let me = game.fighters[0], nextT = 0, poseT = 0, worldT = 0;
  /** All computer pilots, and the one in this seat if it flies on this device. */
  const all = game.fighters.map(f => new Bot(f, game, arena, level)); let bots: Bot[] = []; const pilot = (f: Fighter | null) => bots.find(b => b.f === f);
  const net = new Link(game, wire, level), playing = () => net.playing;
  const cockpit = new Cockpit(renderer, scene, cam, hud, arena.env); cockpit.onTrigger = () => { if (state === 'end' && endT < -0.8 && !live) start(); }; cockpit.onExit = B.leave; if (xr) { cockpit.show(true); cockpit.base.add(cam); renderer.xr.setFoveation(1); } else scene.add(cam);
  /* which button does what */ const pads = new PadGuide(gunLabels), board = new GuideBoard(gunLabels); let taught = false; cockpit.base.add(board.mesh); board.mesh.position.set(0, -0.1, -1.35); cockpit.onHelp = () => { if (board.on) board.hide(); else board.show(30); };
  const standard = () => firstPad()?.mapping === 'standard', menuPad = () => { const on = standard(); $('#gkeys').hidden = on && device !== 'quest'; for (const q of ['#gpad', '#gpad2']) { const c = $<HTMLCanvasElement>(q); c.hidden = !on; if (on && c.clientWidth) paintGuide(c, gunLabels); } };
  if (lite) for (const f of game.fighters) f.body.root.traverse(o => { o.castShadow = false; });

  /* ---------- start, pause, end ---------- */
  /** Who sits where. Alone: you in the first seat. In a room: what the boss says. */
  function seats() {
    const on = playing(), old = me, boss = !on || net.isBoss, mine = on ? net.seatOf(net.me) : 0; game.boss = boss; game.tell = on ? m => net.tell(m) : null;
    game.fighters.forEach((f, i) => { const id = on ? net.seats[i] : i === 0 ? 'me' : ''; f.human = !!id; f.remote = on && (id ? i !== mine : !boss); f.name = i === mine ? 'You' : id ? net.friends.get(id)?.name ?? 'Pilot' : SEAT[i][0]; if (i >= CROWD) { f.off = !id; if (!id) { f.alive = false; f.body.root.visible = false; } } });
    if (mine >= 0) me = game.fighters[mine]; if (me !== old) { old.hand = null; old.body.guns.visible = true; old.body.root.scale.setScalar(1); controls.face(me.yaw); cockpit.yaw = me.yaw; }
    const was = bots; bots = all.filter(b => !b.f.human && !b.f.remote && !b.f.off); for (const b of bots) { b.level = level; if (!was.includes(b)) b.reset(); } game.slow = LEVELS[level].slow;
  }
  function match() { seats(); game.reset(); for (const b of bots) b.reset(); begin(); }
  /** Alone it starts at once, in a room you drop in or open the fight. */
  function start() { sound.start(); if (!live) { match(); return; } if (!xr) controls.grab(); if (!net.playing) { game.enter(); net.play(B.first); } }
  net.onBoss = fresh => { if (fresh) match(); else { seats(); hud.say('You keep the score now', '', '#F5F8FA', 1.6); if (state === 'menu') begin(); } };
  net.onSeats = () => { const had = state !== 'menu'; seats(); if (!had && net.seatOf(net.me) >= 0) { game.enter(); begin(); } };
  /** The computer pilot with the fewest points makes room, then the two spare seats. */
  net.free = () => game.rank().reverse().find(f => !net.seats[f.id])?.id ?? game.fighters.findIndex(f => f.off && !net.seats[f.id]);
  net.onSit = i => { const f = game.fighters[i]; game.seat(f); if (!game.done && game.time > TIME - 30) { match(); hud.say(`${f.name} is here`, 'New match', f.color, 2); } else hud.say(`${f.name} is here`, '', f.color, 1.6); };
  function begin() { step(`guns, ${live ? 'with friends' : 'alone'}, ${level}`); hud.reset(); if (!taught) { taught = true; pads.show(8); if (xr) board.show(12); } controls.face(me.yaw); cockpit.yaw = me.yaw; if (state === 'menu') cockpit.fresh = true; state = 'play'; warn = false; lastN = 0; slowT = 0; screens(); controls.show(!xr); if (!xr && !controls.locked) controls.grab(); }
  function screens() {
    $('#gwait').hidden = state !== 'menu' || !live; $('#gmenu').hidden = state !== 'menu' || live || xr; $('#gpause').hidden = state !== 'pause'; $('#gend').hidden = !(state === 'end' && endT <= 0) || xr; $('#ghud').hidden = xr || state === 'menu' || state === 'pause' || state === 'end' && endT <= 0;
    all$('[data-solo]').forEach(b => { b.hidden = live; }); all$('[data-room]').forEach(b => { b.hidden = !live; }); all$('[data-host]').forEach(b => { b.hidden = !live || !B.host(); }); $('#gpause h2').textContent = live ? 'The fight goes on' : 'Paused';
  }
  function pause() { if (state !== 'play' || xr || game.done) return; state = 'pause'; pads.update(0, false); controls.show(false); controls.drop(); if (!live) sound.hush(true); screens(); $('#gpause .main').focus(); }
  function resume() { state = 'play'; sound.hush(false); controls.show(true); controls.grab(); screens(); }
  function menu() { state = 'menu'; sound.hush(false); controls.show(false); controls.drop(); demo(); screens(); }
  /** Behind the menu the others fight among themselves. */
  function demo() { seats(); for (const b of bots) b.level = 'normal'; game.slow = 0.9; game.reset(); game.wait = 0; for (const b of bots) b.reset(); me.alive = false; me.out = 1e9; me.body.root.visible = false; }
  function table() { const r = game.rank(), i = r.indexOf(me), acc = me.shots ? Math.round(me.hits / me.shots * 100) : 0; $('#gend h2').textContent = i === 0 ? 'You won!' : `${place(i + 1)} of ${r.length}`; $('#gend .how').textContent = `${acc}% of your shots hit.${me.best > 1 ? ` Best streak ${me.best}.` : ''}`; $('#gend .wait').textContent = ''; $('#gend tbody').innerHTML = r.map(f => `<tr style="color:${f.color}"><td>${esc(f.name)}</td><td>${f.kills}</td><td>${f.deaths}</td></tr>`).join(''); }
  /** In a room the next match comes by itself. */
  function next() { const t = nextT > 0 ? `Next match in ${Math.ceil(nextT)}.${controls.locked ? ' Esc frees the mouse.' : ''}` : 'Starting the next match.', p = $('#gend .wait'); if (p.textContent !== t) p.textContent = t; }
  controls.onPause = pause; controls.onLost = pause; document.addEventListener('visibilitychange', () => { if (!document.hidden || xr) return; if (live) B.leave(); else pause(); }, on); addEventListener('gate', e => { if ((e as CustomEvent<boolean>).detail) pause(); }, on);
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-l]'); if (!b) return; const a = b.dataset.a; if (b.dataset.l) { level = b.dataset.l as Level; try { localStorage.setItem('guns.level', level); } catch { /* private window */ } levels(); }
    else if (a === 'resume') resume(); else if (a === 'start' || a === 'again') { sound.hush(false); start(); } else if (a === 'menu') menu(); else if (a === 'leave') B.leave(); else if (a === 'all') B.endAll(); else if (a === 'friends') B.friends();
  });
  const levels = () => all$('[data-l]').forEach(b => { const on = b.dataset.l === level; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); levels();
  const sens = $<HTMLInputElement>('.sens'), vol = $<HTMLInputElement>('.vol'); sens.value = String(controls.sens); sens.oninput = () => controls.save(+sens.value); vol.value = String(sound.volume); vol.oninput = () => sound.set(+vol.value); $('#gkeys').innerHTML = HOW[device].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (state === 'play') sound.start(); }, { ...on, capture: true });      // when the host started it, no tap of yours has allowed sound yet

  /* ---------- camera ---------- */
  const dir = new V(), eye = new V(), goal = new V(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'); let drift = 0; const lag = new V();
  function aimCam(dt: number) {
    if (!me.alive) { if (me.killer?.alive) { q.setFromRotationMatrix(new THREE.Matrix4().lookAt(cam.position, me.killer.pos, cam.up)); cam.quaternion.slerp(q, 1 - Math.exp(-5 * dt)); } return; }
    cam.quaternion.setFromEuler(e.set(controls.pitch, controls.yaw, 0)); cam.getWorldDirection(dir); lag.lerp(me.vel, 1 - Math.exp(-9 * dt)); eye.copy(me.pos); eye.y += UPW; goal.copy(dir).multiplyScalar(-1); const r = arena.ray(eye, goal, BACKW + 0.5), l = r ? Math.max(1.2, r.t - 0.5) : BACKW; cam.position.copy(eye).addScaledVector(goal, l).addScaledVector(lag, -0.022); if (cam.position.y < 0.5) cam.position.y = 0.5;
  }
  function size() { if (xr) { fx.tall(1800); return; } const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); hud.size(w, h); fx.tall(h * ratio); } addEventListener('resize', size, on); size();

  /* ---------- every frame ---------- */
  let last = performance.now(), slowFrames = 0;
  function frame(now: number) {
    if (closed) return; const raw = Math.min(0.05, Math.max(0.0005, (now - last) / 1000)); last = now; if (xr) cockpit.track(); else pace(raw); if (!xr && state === 'pause') menuPad(); const away = xr && renderer.xr.getSession()?.visibilityState !== 'visible'; if ((state === 'pause' || away) && !live) { renderer.render(scene, cam); return; }
    pads.update(raw, !xr && state === 'play' && standard()); board.update(raw, xr ? renderer.xr.getSession() : null, state === 'play'); if (!xr && state === 'menu') menuPad();
    if (slowT > 0) slowT -= raw; const dt = raw * (slowT > 0 ? 0.25 : 1); let on: Fighter | null = null;
    if (state === 'pause' || away) { const w = me.wish; w.move.set(0, 0, 0); w.fire = w.rocket = w.dash = false; if (!xr) aimCam(raw); }      // with friends the fight does not wait for you
    else if (state !== 'menu') { if (xr) { on = cockpit.read(dt, me, game, arena); if (closed) return; } else { aimCam(raw); on = controls.read(raw, me, game, arena, cam, BACKW + 1); } if (state === 'end') me.wish.fire = false; }
    for (const b of bots) b.update(dt, bots); game.update(dt); if (game.wait > 0 && state === 'play') { const n = Math.ceil(game.wait - 0.2); if (n !== lastN && n <= 3) { lastN = n; sound.tick(n <= 0); if (n <= 0) hud.say('Go!', '', '#FFB020', 0.7); } }
    if (playing()) { if (net.seatOf(net.me) >= 0) { if ((poseT -= raw) <= 0) { poseT = 0.05; net.sendPoses(); } if (net.isBoss && (worldT -= raw) <= 0) { worldT = 0.2; net.tell(game.world()); } } if (game.done && (nextT -= raw) <= 0 && net.isBoss) match(); }
    const after = game.rockets.some(r => r.to === me); if (after && !warn) warnT = 0; warn = after; if (after && (warnT -= raw) < 0) { warnT = 0.2; sound.warn(); } if (after) for (const r of game.rockets) { const b = pilot(r.to); if (b && r.p.distanceTo(b.f.pos) < 12 && Math.random() < dt * 4) b.alarm(true); }
    if (!after) for (const r of game.rockets) if (r.to && r.to !== me && r.p.distanceTo(r.to.pos) < 12 && Math.random() < dt * 4) pilot(r.to)?.alarm(true);
    hud.step(raw); if ((state === 'play' || state === 'pause') && game.done) { if ((endT -= raw) <= 0) { state = 'end'; if (!xr) { controls.show(false); if (!live) controls.drop(); table(); } screens(); } } else if (state === 'end') { endT -= raw; if (live && !xr) next(); } if (state === 'menu' && game.done) demo();
    if (xr) { const r = game.rank(), i = r.indexOf(me); cockpit.place(raw, me, game, warn, state === 'end' ? [i === 0 ? 'You won!' : `${place(i + 1)} of ${r.length}`, live ? `Next match in ${Math.max(1, Math.ceil(nextT))}. Hold B to leave` : 'Trigger: play again. Hold B: leave'] : null); sound.listen(me.pos, cockpit.yaw); cam.getWorldPosition(eye); }
    else if (state === 'menu') { drift += raw * 0.05; cam.position.set(Math.sin(drift) * 52, 21 + Math.sin(drift * 1.7) * 5, Math.cos(drift) * 41); cam.lookAt(Math.sin(drift + 1.3) * 12, 7, Math.cos(drift + 1.3) * 10); sound.listen(cam.position, 0); eye.copy(cam.position); }
    else { aimCam(raw); const k = shake * shake * 0.05; if (me.alive) { cam.rotateX((Math.random() - 0.5) * k); cam.rotateY((Math.random() - 0.5) * k); cam.rotateZ((Math.random() - 0.5) * k); } const f = 68 + clamp(me.vel.length() - SPEED * 0.6, 0, 30) * 0.5; fov = damp(fov, f, 9, raw); cam.fov = fov; cam.updateProjectionMatrix(); sound.listen(me.pos, controls.yaw); eye.copy(cam.position); cam.updateMatrixWorld(); { const q = controls.hands === 'pad' ? firstPad() : null; hud.keys = q ? [nameOf(kindOf(q), 'x'), nameOf(kindOf(q), 'lt')] : ['Shift', 'E']; } hud.hint = device === 'computer' && controls.hands === 'mouse' && !controls.locked && state === 'play' ? 'Click to aim with the mouse' : ''; hud.draw(raw, me, game, arena, cam, me.alive ? on : null, warn, controls.hands === 'touch'); controls.state(me); }
    shake = Math.max(0, shake - raw * 2.6); sound.motor(me.vel.length(), me.alive && state !== 'menu'); fx.update(dt, eye); arena.update(now / 1000, me.pos); renderer.render(scene, cam); if (lite) renderer.shadowMap.autoUpdate = false;
  }
  /** A slow computer gets a softer picture instead of a stutter. */
  function pace(dt: number) { if (dt > 1 / 42) { if (++slowFrames > 45 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.85); slowFrames = 0; size(); } } else slowFrames = Math.max(0, slowFrames - 1); }

  /* ---------- the end of it ---------- */
  /** Gives everything back: graphics memory, sound, buttons, and the picture as it was. */
  function close() {
    if (closed) return; closed = true; pads.drop(); controls.show(false); controls.drop(); net.close(); off.abort(); sound.close(); root.remove(); const done = new Set<object>(), rid = (x: { dispose(): void } | null | undefined) => { if (x && !done.has(x)) { done.add(x); x.dispose(); } };
    scene.traverse(o => { const m = o as THREE.Mesh, l = o as THREE.DirectionalLight; if (m.geometry) rid(m.geometry); if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) { for (const t of Object.values(x)) if ((t as THREE.Texture)?.isTexture) rid(t as THREE.Texture); for (const u of Object.values((x as THREE.ShaderMaterial).uniforms ?? {})) if ((u.value as THREE.Texture)?.isTexture) rid(u.value as THREE.Texture); rid(x); } if (l.isLight) l.dispose(); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); });
    arena.drop(); renderer.toneMappingExposure = was.exposure; renderer.shadowMap.enabled = was.shadows; renderer.shadowMap.type = was.kind; renderer.shadowMap.autoUpdate = was.auto; if (phone && !was.sideways) { html.removeAttribute('data-sideways'); dispatchEvent(new Event('resize')); } delete (window as { __g?: unknown }).__g;
  }
  demo(); screens(); if (live || xr) start();
  Object.assign(window, { __g: { game, arena, get me() { return me; }, get bots() { return bots; }, net, controls, cockpit, renderer, scene, cam, hud, sound, fx, start, frame, get state() { return state; }, set level(l: Level) { level = l; } } });
  return { live, frame, back: () => { if (state === 'play') pause(); else if (state === 'pause' && !live) menu(); else B.leave(); }, close };
}
