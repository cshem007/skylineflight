import { Panel, C, MONO } from './panel';
import type { Bounds, Manifest } from '../building/manifest';
import type { Building } from '../building/loader';
import type { Profile } from '../profile';
import { keyName, padName, readAxis, type PadProfile, type KeyBinds, type Wizard } from '../controls';
import type { Sticks } from '../../input';

// The main screen: on the home room's whiteboard, and on a tablet you can open anywhere (M / Y).
// Time and date top left, the building map (click a room to go there), your profile,
// controller calibration and the building model page.

export type Page = 'home' | 'controllers' | 'building';
export interface BoardModel {
  page: Page; floorTab: number;
  m: Manifest; building: Building;
  you: { x: number; z: number; yaw: number; floor: number; space: string | null };
  profile: Profile; droneName: string; startMode: string; bestRings: number | null;
  pad: Gamepad | null; padProfile: PadProfile | null; keys: KeyBinds | null; stickMode: 1 | 2;
  wizard: Wizard; sticks: Sticks; source: string; vr: boolean; canPickFile: boolean;
}

export const W = 2048, H = 1152;
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export function drawBoard(p: Panel, b: BoardModel) {
  const g = p.g; p.begin();
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#2a4a5e'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);

  // time and date, top left
  const now = new Date();
  p.text(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 48, 118, 104, C.ink, 'left', 700, MONO);
  p.text(now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 52, 162, 34, C.muted, 'left', 500);
  p.text('DRONE ACADEMY', W - 48, 70, 34, C.cyan, 'right', 700, MONO);
  const tabs: [Page, string][] = [['home', 'Map & profile'], ['controllers', 'Controllers'], ['building', 'Building']];
  let tx = W - 48 - 120;
  p.button('close', '✕', tx, 96, 120, 76, 'ghost', 40); tx -= 20;
  for (const [id, label] of [...tabs].reverse()) { const w = label.length * 20 + 70; tx -= w; p.button(`page:${id}`, label, tx, 96, w, 76, b.page === id ? 'on' : 'normal', 32); tx -= 16; }

  if (b.page === 'home') home(p, b); else if (b.page === 'controllers') controllers(p, b); else building(p, b);
  p.end();
}

/* ---------------- map & profile ---------------- */
function home(p: Panel, b: BoardModel) {
  const mx = 40, my = 200, mw = 1200, mh = 912; p.card(mx, my, mw, mh, 'MAP');
  if (!b.building.mapped) {
    p.para(`This model (${b.building.name}) has no room map yet. Walk and fly around it freely. Room names, doors and teleports come when building.json is written for it (Stage 2).`, mx + 32, my + 120, mw - 64, 34);
    mapOutline(p, b, mx + 40, my + 260, mw - 80, mh - 300); profile(p, b); return;
  }
  // floor tabs
  let fx = mx + 220;
  for (const f of b.m.floors) { const w = 64 + f.name.length * 18; p.button(`floor:${f.id}`, `${f.id} · ${f.name}`, fx, my + 18, w + 40, 64, b.floorTab === f.id ? 'on' : 'normal', 28); fx += w + 56; }
  const [x0, z0, x1, z1] = floorBounds(b.m, b.floorTab), ax = mx + 40, ay = my + 110, aw = mw - 80, ah = mh - 190;
  const k = Math.min(aw / (x1 - x0), ah / (z1 - z0)), ox = ax + (aw - (x1 - x0) * k) / 2, oy = ay + (ah - (z1 - z0) * k) / 2;
  const X = (x: number) => ox + (x - x0) * k, Z = (z: number) => oy + (z - z0) * k, g = p.g;
  g.fillStyle = '#0a141c'; g.fillRect(X(x0), Z(z0), (x1 - x0) * k, (z1 - z0) * k); g.strokeStyle = '#3a5568'; g.lineWidth = 4; g.strokeRect(X(x0), Z(z0), (x1 - x0) * k, (z1 - z0) * k);
  const spaces = b.m.spaces.filter(s => s.floor === b.floorTab).sort((a, c) => (a.kind === 'hall' ? 0 : 1) - (c.kind === 'hall' ? 0 : 1));
  for (const s of spaces) {
    const [a, c, d, e] = s.bounds, hov = p.hover === `go:${s.id}`, here = b.you.space === s.id;
    g.fillStyle = s.kind === 'hall' ? (hov ? '#1d3646' : '#13232f') : (hov ? '#245069' : s.mission ? '#2c2a16' : '#183448');
    // a space with a real outline (not a rectangle) is drawn in its true shape
    if (s.outline) { g.beginPath(); s.outline.forEach(([px, pz], i) => i ? g.lineTo(X(px), Z(pz)) : g.moveTo(X(px), Z(pz))); g.closePath(); g.fill(); }
    else g.fillRect(X(a) + 2, Z(c) + 2, (d - a) * k - 4, (e - c) * k - 4);
    g.strokeStyle = hov ? C.cyan : s.kind === 'hall' ? '#2a4658' : '#3d6a86'; g.lineWidth = hov ? 6 : 3; if (s.outline) g.stroke(); else g.strokeRect(X(a) + 2, Z(c) + 2, (d - a) * k - 4, (e - c) * k - 4);
    const cx = X(s.label ? s.label[0] : (a + d) / 2), cz = Z(s.label ? s.label[1] : (c + e) / 2);
    p.text(s.name, cx, cz - 6, s.kind === 'hall' ? 34 : Math.max(24, Math.min(40, (d - a) * k / 5.5)), here ? C.amber : C.ink, 'center', 700);
    const sub = s.mission === 'rings' ? 'Mission: fly through rings' : s.freeFly ? 'Free fly zone' : s.id === b.m.home ? 'Whiteboard' : '';
    if (sub) p.text(sub, cx, cz + 34, 26, C.muted, 'center', 500);
    if (s.door && s.outline) { g.fillStyle = C.cyan; g.beginPath(); g.arc(X(s.door.x), Z(s.door.z), 9, 0, 7); g.fill(); } else if (s.door) { g.fillStyle = C.cyan; g.fillRect(X(s.door.x - (s.door.width ?? 1.2) / 2), Z(s.door.z) - 6, (s.door.width ?? 1.2) * k, 12); }
    p.region(`go:${s.id}`, X(a), Z(c), (d - a) * k, (e - c) * k, s.outline?.map(([px, pz]) => [X(px), Z(pz)]));
  }
  for (const st of b.m.stairs) if (st.from === b.floorTab || st.to === b.floorTab) {
    const [a, c, d, e] = st.bounds; g.fillStyle = '#26323b'; g.fillRect(X(a), Z(c), (d - a) * k, (e - c) * k);
    g.strokeStyle = '#5b6f7e'; g.lineWidth = 2; const n = 12;
    for (let i = 1; i < n; i++) { const t = i / n; if (st.up === 'north' || st.up === 'south') { g.beginPath(); g.moveTo(X(a), Z(c + (e - c) * t)); g.lineTo(X(d), Z(c + (e - c) * t)); g.stroke(); } else { g.beginPath(); g.moveTo(X(a + (d - a) * t), Z(c)); g.lineTo(X(a + (d - a) * t), Z(e)); g.stroke(); } }
    p.text(`${st.name} ${st.from}↔${st.to}`, X((a + d) / 2), Z((c + e) / 2), 26, C.ink, 'center', 700);
  }
  for (const s of b.m.spaces) if (s.pad && s.floor === b.floorTab) { g.strokeStyle = C.amber; g.lineWidth = 4; g.beginPath(); g.arc(X(s.pad.x), Z(s.pad.z), 14, 0, 7); g.stroke(); }
  if (b.you.floor === b.floorTab) youDot(p, X(b.you.x), Z(b.you.z), b.you.yaw);
  p.text('Click a room to go to its door. Halls take you to their middle.', mx + 40, my + mh - 32, 28, C.muted, 'left', 500);
  profile(p, b);
}

/** What the map shows of a floor: the whole footprint, or, in a building of irregular shape, just that floor's rooms and stairs. */
function floorBounds(m: Manifest, floor: number): Bounds {
  const on = m.spaces.filter(s => s.floor === floor); if (!on.some(s => s.outline)) return m.footprint;
  const all = [...on.map(s => s.bounds), ...m.stairs.filter(s => s.from === floor || s.to === floor).map(s => s.bounds)], e = 1.2;
  return [Math.min(...all.map(v => v[0])) - e, Math.min(...all.map(v => v[1])) - e, Math.max(...all.map(v => v[2])) + e, Math.max(...all.map(v => v[3])) + e];
}

function mapOutline(p: Panel, b: BoardModel, ax: number, ay: number, aw: number, ah: number) {
  const bb = b.building.bounds, w = bb.max.x - bb.min.x || 1, d = bb.max.z - bb.min.z || 1, k = Math.min(aw / w, ah / d);
  const ox = ax + (aw - w * k) / 2, oy = ay + (ah - d * k) / 2, g = p.g;
  g.strokeStyle = '#3a5568'; g.lineWidth = 4; g.strokeRect(ox, oy, w * k, d * k);
  youDot(p, ox + (b.you.x - bb.min.x) * k, oy + (b.you.z - bb.min.z) * k, b.you.yaw);
  p.text(`${w.toFixed(0)} m × ${d.toFixed(0)} m`, ox + 8, oy - 12, 26, C.muted, 'left', 500);
}

function youDot(p: Panel, x: number, y: number, yaw: number) {
  const g = p.g, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  g.fillStyle = 'rgba(255,176,32,.25)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 60, Math.atan2(dz, dx) - 0.5, Math.atan2(dz, dx) + 0.5); g.closePath(); g.fill();
  g.fillStyle = C.amber; g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); g.strokeStyle = '#04131c'; g.lineWidth = 4; g.stroke();
  p.text('YOU', x, y - 24, 24, C.amber, 'center', 700, MONO);
}

function profile(p: Panel, b: BoardModel) {
  const x = 1270, y = 200, w = 738, h = 912, pr = b.profile; p.card(x, y, w, h, 'PROFILE');
  let yy = y + 120;
  p.text('Missions', x + 32, yy, 32, C.ink, 'left', 700); yy += 52;
  p.text('Fly through rings', x + 48, yy, 30, C.ink, 'left', 600);
  p.text(pr.rings.completed ? `best ${fmt(pr.rings.best ?? 0)}` : pr.rings.runs ? 'not finished yet' : 'not tried', x + w - 40, yy, 30, pr.rings.completed ? C.green : C.muted, 'right', 600, MONO); yy += 40;
  p.text(`${pr.rings.runs} runs · ${pr.rings.completed} finished${pr.rings.last ? ` · last ${fmt(pr.rings.last)}` : ''}`, x + 48, yy, 26, C.muted, 'left', 500); yy += 44;
  p.text(b.m.missionNote ?? '10 more rooms come with the real building', x + 48, yy, 26, '#5f7384', 'left', 500); yy += 66;

  p.text('Current task', x + 32, yy, 32, C.ink, 'left', 700); yy += 46;
  const task = !pr.rings.runs ? b.m.task ?? 'Go to the Rings room on floor 1 and fly the course. The stairs are on the east side of the lobby.'
    : !pr.rings.completed ? 'Finish the rings course without crashing. Normal mode is gentler; switch with M.'
      : `Beat your best time (${fmt(pr.rings.best ?? 0)}). Try Sport mode, or Manual if you are brave.`;
  yy = p.para(task, x + 48, yy, w - 90, 28, '#c8d6e2') + 30;

  p.text('In your bag', x + 32, yy, 32, C.ink, 'left', 700); yy += 20;
  p.button('drone:-1', '‹', x + 32, yy, 76, 76, 'normal', 44); p.button('drone:1', '›', x + w - 108, yy, 76, 76, 'normal', 44);
  p.text(b.droneName, x + w / 2, yy + 50, 34, C.amber, 'center', 700); yy += 100;
  p.text('Start mode', x + 32, yy, 32, C.ink, 'left', 700); yy += 20;
  p.button('mode:-1', '‹', x + 32, yy, 76, 76, 'normal', 44); p.button('mode:1', '›', x + w - 108, yy, 76, 76, 'normal', 44);
  p.text(b.startMode, x + w / 2, yy + 50, 34, C.ink, 'center', 700); yy += 112;

  p.text('Notes', x + 32, yy, 32, C.ink, 'left', 700); yy += 44;
  const notes: string[] = [];
  if (pr.lastCrash) notes.push(`Drone needs a check: crashed ${new Date(pr.lastCrash).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}. (Repairs come in a later stage.)`);
  if (b.pad && !b.padProfile) notes.push(`${padName(b.pad)} is not set up. Open Controllers.`);
  notes.push(`${pr.flights} flights · ${Math.round(pr.secondsFlown / 60)} min flown · ${pr.crashes} crashes`);
  for (const n of notes) yy = p.para(`• ${n}`, x + 48, yy, w - 90, 26, C.muted) + 8;
}

/* ---------------- controllers ---------------- */
function controllers(p: Panel, b: BoardModel) {
  const wz = b.wizard;
  if (wz.step >= 0) { wizard(p, b); return; }
  const x = 40, y = 200, w = 1200, h = 912; p.card(x, y, w, h, 'CONTROLLERS');
  let yy = y + 120;
  // keyboard
  p.text('Keyboard', x + 32, yy, 36, C.ink, 'left', 700);
  p.text(b.keys ? 'custom keys' : 'default keys', x + w - 40, yy, 28, b.keys ? C.amber : C.muted, 'right', 600, MONO); yy += 46;
  const k = b.keys ?? { throttleUp: 'KeyW', throttleDown: 'KeyS', yawLeft: 'KeyA', yawRight: 'KeyD', pitchFwd: 'ArrowUp', pitchBack: 'ArrowDown', rollLeft: 'ArrowLeft', rollRight: 'ArrowRight' };
  p.text(`Throttle ${keyName(k.throttleUp)} ${keyName(k.throttleDown)} · Yaw ${keyName(k.yawLeft)} ${keyName(k.yawRight)} · Pitch ${keyName(k.pitchFwd)} ${keyName(k.pitchBack)} · Roll ${keyName(k.rollLeft)} ${keyName(k.rollRight)}`, x + 48, yy, 28, C.muted, 'left', 500); yy += 30;
  p.text('Walking: W A S D + mouse · Shift run · E use · M tablet · Esc back', x + 48, yy + 14, 28, C.muted, 'left', 500); yy += 50;
  p.button('cal:keys', 'Re-bind flying keys', x + 32, yy, 400, 80); if (b.keys) p.button('cal:keysreset', 'Default keys', x + 452, yy, 300, 80); yy += 140;

  // gamepad / RC
  p.text('Gamepad or RC radio', x + 32, yy, 36, C.ink, 'left', 700); yy += 50;
  if (!b.pad) {
    yy = p.para('None connected. Plug in an Xbox or PlayStation controller, or an RC radio in USB joystick mode, then press any button on it.', x + 48, yy, w - 100, 30, C.muted) + 10;
  } else {
    p.text(padName(b.pad), x + 48, yy, 32, C.amber, 'left', 700); yy += 44;
    const st = b.padProfile ? (b.padProfile.layout === 'standard' ? 'Standard layout (Xbox / PlayStation)' : 'Calibrated') : b.pad.mapping === 'standard' ? 'Not set up · looks like a standard gamepad' : 'Not set up · calibrate it before flying';
    p.text(`${b.pad.axes.length} axes · ${b.pad.buttons.length} buttons · ${st}`, x + 48, yy, 28, b.padProfile ? C.green : C.muted, 'left', 500); yy += 40;
    let bx = x + 32;
    if (b.pad.mapping === 'standard') { p.button('cal:std', 'Use standard layout', bx, yy, 400, 80, b.padProfile?.layout === 'standard' ? 'on' : 'normal'); bx += 420; }
    p.button('cal:pad', 'Calibrate (step by step)', bx, yy, 460, 80, b.padProfile || b.pad.mapping === 'standard' ? 'normal' : 'primary'); bx += 480;
    if (b.padProfile) p.button('cal:forget', 'Forget', bx, yy, 200, 80, 'ghost');
    yy += 130;
  }
  p.text('Stick mode', x + 32, yy, 36, C.ink, 'left', 700);
  p.button('stick', b.stickMode === 2 ? 'Mode 2 · throttle on the left' : 'Mode 1 · throttle on the right', x + 260, yy - 54, 640, 76, 'normal', 30); yy += 50;
  p.para('Stick mode applies to the keyboard and to standard gamepads. A calibrated controller uses the sticks you moved in the wizard.', x + 48, yy, w - 100, 26, C.muted);
  sticksCard(p, b);
}

function sticksCard(p: Panel, b: BoardModel) {
  const x = 1270, y = 200, w = 738, h = 912; p.card(x, y, w, h, 'LIVE TEST');
  p.text(`Input: ${b.source}`, x + 32, y + 110, 30, C.muted, 'left', 500);
  const s = b.sticks, box = (cx: number, cy: number, sx: number, sy: number, l1: string, l2: string) => {
    const g = p.g, r = 150; g.strokeStyle = C.line; g.lineWidth = 4; g.strokeRect(cx - r, cy - r, r * 2, r * 2);
    g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
    g.fillStyle = C.amber; g.beginPath(); g.arc(cx + sx * r, cy - sy * r, 22, 0, 7); g.fill();
    p.text(l1, cx, cy + r + 50, 26, C.ink, 'center', 600); p.text(l2, cx, cy + r + 84, 24, C.muted, 'center', 500);
  };
  const m2 = b.stickMode === 2 || (b.padProfile && b.padProfile.layout === 'custom');
  box(x + 190, y + 360, s.yaw, m2 ? s.throttle : s.pitch, 'Left stick', m2 ? 'yaw · throttle' : 'yaw · pitch');
  box(x + w - 190, y + 360, s.roll, m2 ? s.pitch : s.throttle, 'Right stick', m2 ? 'roll · pitch' : 'roll · throttle');
  const bars: [string, number][] = [['Throttle', s.throttle], ['Yaw', s.yaw], ['Pitch', s.pitch], ['Roll', s.roll]];
  bars.forEach(([n, v], i) => {
    const by = y + 680 + i * 52, g = p.g; p.text(n, x + 40, by + 26, 26, C.muted, 'left', 500);
    g.fillStyle = '#10222f'; g.fillRect(x + 200, by, w - 260, 34); g.fillStyle = C.cyan;
    const c = x + 200 + (w - 260) / 2; g.fillRect(Math.min(c, c + v * (w - 260) / 2), by, Math.abs(v) * (w - 260) / 2, 34); g.fillStyle = '#fff'; g.fillRect(c - 1, by, 2, 34);
  });
}

function wizard(p: Panel, b: BoardModel) {
  const wz = b.wizard, x = 40, y = 200, w = 1200, h = 912; p.card(x, y, w, h, wz.device === 'pad' ? 'CALIBRATE CONTROLLER' : 'RE-BIND KEYS');
  let yy = y + 130;
  if (!wz.reviewing) {
    const s = wz.current!;
    p.text(`Step ${wz.step + 1} of ${wz.steps.length}`, x + 32, yy, 28, C.muted, 'left', 500, MONO); yy += 90;
    p.text(s.title, x + 32, yy, 72, C.amber, 'left', 700); yy += 60;
    yy = p.para(s.detail, x + 32, yy, w - 80, 36, '#c8d6e2') + 30;
    if (s.fn || s.btn) { const g = p.g; g.fillStyle = '#10222f'; g.fillRect(x + 32, yy, w - 64, 26); g.fillStyle = wz.captured ? C.green : C.cyan; g.fillRect(x + 32, yy, (w - 64) * Math.min(1, wz.captured ? 1 : wz.hold / 0.45), 26); yy += 80; }
    if (wz.msg) { p.text(wz.msg, x + 32, yy, 34, wz.captured ? C.green : C.ink, 'left', 600); yy += 56; }
    if (wz.warn) p.para(wz.warn, x + 32, yy, w - 80, 30, C.red);
    const by = y + h - 120;
    if (wz.device === 'pad' && wz.step === 0) p.button('wiz:next', 'Next', x + w - 332, by, 300, 88, 'primary');
    if (s.btn) p.button('wiz:next', 'Skip', x + w - 332, by, 300, 88);
    if (wz.step > 0) p.button('wiz:back', 'Back', x + 32, by, 240, 88);
    p.button('wiz:cancel', 'Cancel', x + 292, by, 240, 88, 'ghost');
  } else {
    p.text('Check it, then save', x + 32, yy, 56, C.amber, 'left', 700); yy += 70;
    if (wz.device === 'pad' && wz.draft) {
      for (const f of ['throttle', 'yaw', 'pitch', 'roll'] as const) { const a = wz.draft.axes[f]; p.text(`${f.padEnd(9)} axis ${a.i}   centre ${a.center.toFixed(2)}   + ${a.pos.toFixed(2)}   − ${a.neg.toFixed(2)}`, x + 48, yy, 30, C.ink, 'left', 500, MONO); yy += 44; }
      for (const f of ['arm', 'back', 'menu'] as const) { const bd = wz.draft.buttons[f]; p.text(`${f.padEnd(9)} ${bd ? bd.kind === 'button' ? `button ${bd.i}` : `switch axis ${bd.i}` : 'not set (keyboard only)'}`, x + 48, yy, 30, bd ? C.ink : C.muted, 'left', 500, MONO); yy += 44; }
      yy += 20;
      p.button('wiz:springs', wz.springs ? 'Throttle springs back to the middle: YES' : 'Throttle stays where I leave it (RC): YES', x + 32, yy, w - 64, 80, 'normal', 30); yy += 100;
      p.para('Move the sticks: the live test on the right should follow them. Throttle up = up, yaw right = right, pitch forward = up, roll right = right.', x + 32, yy, w - 80, 28, C.muted);
    } else if (wz.device === 'keyboard' && wz.keyDraft) {
      const k = wz.keyDraft; for (const [n, a, c] of [['Throttle', k.throttleUp, k.throttleDown], ['Yaw', k.yawLeft, k.yawRight], ['Pitch', k.pitchFwd, k.pitchBack], ['Roll', k.rollLeft, k.rollRight]]) { p.text(`${n.padEnd(9)} ${keyName(a)} / ${keyName(c)}`, x + 48, yy, 34, C.ink, 'left', 500, MONO); yy += 52; }
    } else p.para(wz.warn || 'Nothing recorded.', x + 32, yy, w - 80, 32, C.red);
    const by = y + h - 120;
    if (wz.draft || wz.keyDraft) p.button('wiz:save', 'Save', x + w - 332, by, 300, 88, 'primary');
    p.button('wiz:redo', 'Redo', x + 32, by, 240, 88); p.button('wiz:cancel', 'Cancel', x + 292, by, 240, 88, 'ghost');
  }
  // live view of the draft (pad) or the current sticks
  if (wz.device === 'pad' && wz.reviewing && wz.draft && b.pad) {
    const d = wz.draft, s = { throttle: readAxis(b.pad, d.axes.throttle), yaw: readAxis(b.pad, d.axes.yaw), pitch: readAxis(b.pad, d.axes.pitch), roll: readAxis(b.pad, d.axes.roll) };
    sticksCard(p, { ...b, sticks: s, padProfile: d });
  } else if (wz.device === 'pad' && b.pad) {
    const x2 = 1270; p.card(x2, y, 738, h, 'RAW AXES');
    b.pad.axes.forEach((v, i) => { if (i > 11) return; const by = y + 110 + i * 62, g = p.g; p.text(`axis ${i}`, x2 + 32, by + 30, 26, C.muted, 'left', 500, MONO); g.fillStyle = '#10222f'; g.fillRect(x2 + 180, by, 520, 36); g.fillStyle = C.cyan; const c = x2 + 180 + 260; g.fillRect(Math.min(c, c + v * 260), by, Math.abs(v) * 260, 36); });
  } else sticksCard(p, b);
}

/* ---------------- building model ---------------- */
function building(p: Panel, b: BoardModel) {
  const x = 40, y = 200, w = 1968, h = 912, bd = b.building; p.card(x, y, w, h, 'BUILDING MODEL');
  let yy = y + 130;
  const src = bd.source === 'placeholder' ? 'Placeholder (generated from building.json)' : bd.source === 'config' ? 'Real model, set in building.json' : 'Model loaded in this browser (not saved to the project)';
  p.text(bd.name, x + 32, yy, 56, C.amber, 'left', 700); yy += 56;
  p.text(src, x + 32, yy, 32, C.ink, 'left', 500); yy += 52;
  const sz = bd.bounds.getSize(bd.bounds.min.clone());
  p.text(`${bd.stats.meshes} meshes · ${bd.stats.tris.toLocaleString()} triangles · collision ${bd.stats.collisionTris.toLocaleString()} triangles${bd.stats.separateCollision ? ' (from COL_ meshes)' : ''}${bd.source === 'placeholder' ? '' : ` · ${sz.x.toFixed(0)} × ${sz.z.toFixed(0)} m, ${sz.y.toFixed(0)} m tall`}`, x + 32, yy, 28, C.muted, 'left', 500); yy += 80;

  p.text('Adding the real model (apex g149)', x + 32, yy, 38, C.ink, 'left', 700); yy += 56;
  const steps = [
    '1. Export it as .glb (best) or .gltf. FBX, OBJ or .blend files get converted first.',
    '2. Put it in public/academy/models/ and set "model": { "url": "academy/models/<file>.glb", "scale": 1 } in public/academy/building.json.',
    '3. Optional: add simple boxes named COL_... for walls and floors. Then only those are used for collisions, which is much faster than the full model.',
    '4. Rooms, doors and teleports in building.json are then rewritten to match the model (Stage 2).'
  ];
  for (const s of steps) yy = p.para(s, x + 48, yy, w - 120, 30, '#c8d6e2') + 10;
  yy += 30;
  p.text('Try a model right now (only in this browser)', x + 32, yy, 38, C.ink, 'left', 700); yy += 30;
  if (b.canPickFile && !b.vr) p.button('model:load', 'Load a .glb from this computer…', x + 32, yy, 620, 88, 'primary');
  else yy = p.para(b.vr ? 'Take the headset off and use the PC page to load a file.' : 'File loading is not available here.', x + 48, yy + 40, w - 120, 28, C.muted);
  if (bd.source === 'dropped') p.button('model:clear', 'Back to the school', x + 680, yy, 520, 88);
}

