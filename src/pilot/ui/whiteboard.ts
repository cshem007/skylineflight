import { Panel, PAPER as C, MONO } from './panel';
import { LOCALE } from '../lang/lang';
import type { Building } from '../building/loader';
import { drawLobby, LW, LH, type LobbyModel } from '../look/lobby';
import { keyName, padName, readAxis, type PadProfile, type KeyBinds, type Wizard } from '../controls';
import type { Sticks } from '../../input';

// The main screen: on the home room's whiteboard, and on a tablet you can open anywhere (M / Y).
// The first page is the lobby (look/lobby.ts: time, map, pilot, bag, missions). Here: controller calibration and the building model.

export type Page = 'home' | 'controllers' | 'building';
export interface BoardModel {
  page: Page; lobby: LobbyModel; building: Building;
  pad: Gamepad | null; padProfile: PadProfile | null; keys: KeyBinds | null; stickMode: 1 | 2;
  wizard: Wizard; sticks: Sticks; source: string; vr: boolean; canPickFile: boolean;
}

export const W = LW, H = LH;

export function drawBoard(p: Panel, b: BoardModel) {
  if (b.page === 'home') { drawLobby(p, b.lobby); return; }
  const g = p.g; p.begin();
  g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
  p.text(new Date().toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false }), 44, 118, 104, C.ink, 'left', 700);
  const tabs: [Page, string][] = [['home', 'Map and missions'], ['controllers', 'Controls'], ['building', 'Building']];
  let tx = W - 40 - 92; p.button('close', '✕', tx, 48, 92, 84, 'ghost', 40);
  for (const [id, label] of [...tabs].reverse()) { const w = label.length * 17 + 70; tx -= w + 14; p.button(`page:${id}`, label, tx, 48, w, 84, b.page === id ? 'on' : 'ghost', 32); }
  if (b.page === 'controllers') controllers(p, b); else building(p, b);
  p.end();
}

/* ---------------- controllers ---------------- */
function controllers(p: Panel, b: BoardModel) {
  const wz = b.wizard;
  if (wz.step >= 0) { wizard(p, b); return; }
  const x = 40, y = 200, w = 1200, h = 912; p.card(x, y, w, h, 'Controls');
  let yy = y + 136;
  // keyboard
  p.text('Keyboard', x + 32, yy, 36, C.ink, 'left', 700);
  p.text(b.keys ? 'custom keys' : 'default keys', x + w - 40, yy, 28, b.keys ? C.amber : C.muted, 'right', 600); yy += 46;
  const k = b.keys ?? { throttleUp: 'KeyW', throttleDown: 'KeyS', yawLeft: 'KeyA', yawRight: 'KeyD', pitchFwd: 'ArrowUp', pitchBack: 'ArrowDown', rollLeft: 'ArrowLeft', rollRight: 'ArrowRight' };
  p.text(`Throttle ${keyName(k.throttleUp)} ${keyName(k.throttleDown)} · Yaw ${keyName(k.yawLeft)} ${keyName(k.yawRight)} · Pitch ${keyName(k.pitchFwd)} ${keyName(k.pitchBack)} · Roll ${keyName(k.rollLeft)} ${keyName(k.rollRight)}`, x + 48, yy, 28, C.muted, 'left', 500); yy += 30;
  p.text('Walking: W A S D + mouse · Shift run · E use · M tablet · Esc back', x + 48, yy + 14, 28, C.muted, 'left', 500); yy += 50;
  p.button('cal:keys', 'Change the flying keys', x + 32, yy, 440, 80); if (b.keys) p.button('cal:keysreset', 'Default keys', x + 492, yy, 300, 80); yy += 140;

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
  yy += 40; p.text('Stick mode', x + 32, yy, 36, C.ink, 'left', 700);
  p.button('stick', b.stickMode === 2 ? 'Mode 2 · throttle on the left' : 'Mode 1 · throttle on the right', x + 260, yy - 50, 640, 76, 'normal', 30); yy += 50;
  p.para('Stick mode applies to the keyboard and to standard gamepads. A calibrated controller uses the sticks you moved in the wizard.', x + 48, yy, w - 100, 26, C.muted);
  sticksCard(p, b);
}

function sticksCard(p: Panel, b: BoardModel) {
  const x = 1270, y = 200, w = 738, h = 912; p.card(x, y, w, h, 'Live test');
  p.text(`Input: ${b.source}`, x + 32, y + 110, 30, C.muted, 'left', 500);
  const s = b.sticks, box = (cx: number, cy: number, sx: number, sy: number, l1: string, l2: string) => {
    const g = p.g, r = 150; g.strokeStyle = C.line; g.lineWidth = 4; g.strokeRect(cx - r, cy - r, r * 2, r * 2);
    g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
    g.fillStyle = C.amber; g.beginPath(); g.arc(cx + sx * r, cy - sy * r, 22, 0, 7); g.fill();
    p.text(l1, cx, cy + r + 50, 26, C.ink, 'center', 600); p.text(l2, cx, cy + r + 84, 24, C.muted, 'center', 500);
  };
  const m2 = b.stickMode === 2 || (b.padProfile && b.padProfile.layout === 'custom');
  p.straight(x, w, () => {
  box(x + 190, y + 360, s.yaw, m2 ? s.throttle : s.pitch, 'Left stick', m2 ? 'yaw · throttle' : 'yaw · pitch');
  box(x + w - 190, y + 360, s.roll, m2 ? s.pitch : s.throttle, 'Right stick', m2 ? 'roll · pitch' : 'roll · throttle');
  });
  const bars: [string, number][] = [['Throttle', s.throttle], ['Yaw', s.yaw], ['Pitch', s.pitch], ['Roll', s.roll]];
  bars.forEach(([n, v], i) => {
    const by = y + 680 + i * 52, g = p.g; p.text(n, x + 40, by + 26, 26, C.muted, 'left', 500);
    p.straight(x + 200, w - 260, () => { g.fillStyle = C.line; g.fillRect(x + 200, by, w - 260, 34); g.fillStyle = C.cyan;
    const c = x + 200 + (w - 260) / 2; g.fillRect(Math.min(c, c + v * (w - 260) / 2), by, Math.abs(v) * (w - 260) / 2, 34); g.fillStyle = C.ink; g.fillRect(c - 1, by, 2, 34); });
  });
}

function wizard(p: Panel, b: BoardModel) {
  const wz = b.wizard, x = 40, y = 200, w = 1200, h = 912; p.card(x, y, w, h, wz.device === 'pad' ? 'Set up your controller' : 'Change the keys');
  let yy = y + 130;
  if (!wz.reviewing) {
    const s = wz.current!;
    p.text(`Step ${wz.step + 1} of ${wz.steps.length}`, x + 32, yy, 28, C.muted, 'left', 500); yy += 90;
    p.text(s.title, x + 32, yy, 72, C.amber, 'left', 700); yy += 60;
    yy = p.para(s.detail, x + 32, yy, w - 80, 36, C.ink) + 30;
    if (s.fn || s.btn) { const g = p.g; g.fillStyle = C.line; g.fillRect(x + 32, yy, w - 64, 26); g.fillStyle = wz.captured ? C.green : C.cyan; g.fillRect(x + 32, yy, (w - 64) * Math.min(1, wz.captured ? 1 : wz.hold / 0.45), 26); yy += 80; }
    if (wz.msg) { p.text(wz.msg, x + 32, yy, 34, wz.captured ? C.green : C.ink, 'left', 600); yy += 56; }
    if (wz.warn) p.para(wz.warn, x + 32, yy, w - 80, 30, C.red);
    const by = y + h - 120;
    if (wz.device === 'pad' && wz.step === 0) p.button('wiz:next', 'Next', x + w - 332, by, 300, 88, 'primary');
    if (s.btn) p.button('wiz:next', 'Skip', x + w - 332, by, 300, 88);
    if (wz.step > 0) p.button('wiz:back', 'Back', x + 32, by, 240, 88);
    p.button('wiz:cancel', 'Cancel', x + (wz.step > 0 ? 292 : 32), by, 240, 88, 'ghost');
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
    const x2 = 1270; p.card(x2, y, 738, h, 'Raw axes');
    b.pad.axes.forEach((v, i) => { if (i > 11) return; const by = y + 110 + i * 62, g = p.g; p.text(`axis ${i}`, x2 + 32, by + 30, 26, C.muted, 'left', 500, MONO); g.fillStyle = C.line; g.fillRect(x2 + 180, by, 520, 36); g.fillStyle = C.cyan; const c = x2 + 180 + 260; g.fillRect(Math.min(c, c + v * 260), by, Math.abs(v) * 260, 36); });
  } else sticksCard(p, b);
}

/* ---------------- building model ---------------- */
function building(p: Panel, b: BoardModel) {
  const x = 40, y = 200, w = 1968, h = 912, bd = b.building; p.card(x, y, w, h, 'Building model');
  let yy = y + 130;
  const src = bd.source === 'placeholder' ? 'Placeholder (generated from building.json)' : bd.source === 'config' ? 'Real model, set in building.json' : 'Model loaded in this browser (not saved to the project)';
  p.text(bd.name, x + 32, yy, 56, C.ink, 'left', 700); yy += 56;
  p.text(src, x + 32, yy, 32, C.ink, 'left', 500); yy += 52;
  const sz = bd.bounds.getSize(bd.bounds.min.clone());
  p.text(`${bd.stats.meshes} meshes · ${bd.stats.tris.toLocaleString()} triangles · collision ${bd.stats.collisionTris.toLocaleString()} triangles${bd.stats.separateCollision ? ' (from COL_ meshes)' : ''}${bd.source === 'placeholder' ? '' : ` · ${sz.x.toFixed(0)} × ${sz.z.toFixed(0)} m, ${sz.y.toFixed(0)} m tall`}`, x + 32, yy, 28, C.muted, 'left', 500); yy += 80;

  p.text('Using another model', x + 32, yy, 38, C.ink, 'left', 700); yy += 56;
  const steps = [
    '1. Export it as .glb (best) or .gltf. FBX, OBJ or .blend files get converted first.',
    '2. Put it in public/academy/models/ and set "model": { "url": "academy/models/<file>.glb", "scale": 1 } in public/academy/building.json.',
    '3. Optional: add simple boxes named COL_... for walls and floors. Then only those are used for collisions, which is much faster than the full model.',
    '4. Rooms, doors and teleports in building.json are then written to match the model.'
  ];
  for (const s of steps) yy = p.para(s, x + 48, yy, w - 120, 30, C.ink) + 10;
  yy += 30;
  p.text('Try a model right now (only in this browser)', x + 32, yy, 38, C.ink, 'left', 700); yy += 30;
  if (b.canPickFile && !b.vr) p.button('model:load', 'Load a .glb from this computer…', x + 32, yy, 620, 88, 'primary');
  else yy = p.para(b.vr ? 'Take the headset off and use the PC page to load a file.' : 'File loading is not available here.', x + 48, yy + 40, w - 120, 28, C.muted);
  if (bd.source === 'dropped') p.button('model:clear', 'Back to the school', x + 680, yy, 520, 88);
}

