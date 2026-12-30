import type { Panel } from '../ui/panel';
import type { Manifest, Space } from '../building/manifest';
import { T, UI } from './theme';
import { cover, picture } from './pictures';
import { phone } from '../headset';
import type { Kind } from '../missions/room';

// The lobby on the home room's whiteboard: the school as a glass model you can click, who you are, what is in your bag, and the 11 missions with your best results.
// Drawn on the same Panel as the other pages (2048 x 1152), so clicks work the same with a mouse and with a VR controller.
// Click ids: go:<space>, floor:<n>, mission:<n>, room:<space>, start, way, drone:-1 / drone:1, mode:-1 / mode:1, page:<id>, close.

export const LW = 2048, LH = 1152;
/** A room where a mission can be flown. best: how your best run reads. */
export interface MissionRoom { id: string; name: string; floor: number; best: string | null; done: boolean; here: boolean }
export interface MissionCard { n: number; name: string; what: string; kind: Kind; rooms: MissionRoom[] }
export interface LobbyModel {
  m: Manifest; mapped: { name: string; w: number; d: number } | null; floor: number; you: { x: number; z: number; yaw: number; floor: number };
  pilot: { name: string; place: string; picture: HTMLCanvasElement | null; flights: number; minutes: number; crashes: number };
  drone: { name: string; cls: string; picture: HTMLCanvasElement | null; mode?: string; note: { text: string; kind: 'ok' | 'info' | 'todo'; id?: string } };
  missions: MissionCard[]; sel: number; room: string | null; way: boolean; pages: boolean; vr?: boolean;
}
/** Numbers and order as in the first plan. */
export const MISSIONS: Omit<MissionCard, 'rooms'>[] = [
  { n: 1, name: 'Lasers', what: 'Cross the room without touching a beam.', kind: 'lasers' },
  { n: 2, name: 'Drone arm', what: 'Pick things up and put each one in its place.', kind: 'sort' },
  { n: 3, name: 'Build it', what: 'Stack the parts until they match the drawing.', kind: 'build' },
  { n: 4, name: 'Fast delivery', what: 'Take it from one room to another before time runs out.', kind: 'delivery' },
  { n: 5, name: 'The shot', what: 'Film the object. Steady hands and a good frame win.', kind: 'shot' },
  { n: 6, name: 'Learn to fly', what: 'Hover, turn, land. Each step opens the next.', kind: 'learn' },
  { n: 7, name: 'Trivia', what: 'Read the question and fly to the right answer.', kind: 'trivia' },
  { n: 8, name: 'Rings', what: 'Fly through every ring, in order, against the clock.', kind: 'rings' },
  { n: 9, name: 'Drone builder', what: 'No flying: put a drone together from real parts.', kind: 'bench' },
  { n: 10, name: 'Drone coder', what: 'No flying: write the program, watch it fly.', kind: 'code' },
  { n: 11, name: 'Rescue', what: 'A dark room, your drone’s light, someone to find.', kind: 'rescue' }
];

export function drawLobby(p: Panel, b: LobbyModel) {
  const g = p.g; p.begin(); g.fillStyle = T.paper; g.fillRect(0, 0, LW, LH);
  const X = (t: string, x: number, y: number, size: number, color = T.ink, align: CanvasTextAlign = 'left', weight = 600, max = 9999) => { let z = size; g.textAlign = align; g.textBaseline = 'alphabetic'; do g.font = `${weight} ${z}px ${UI}`; while (g.measureText(t).width > max && --z > 16); g.fillStyle = color; g.fillText(t, x, y); };
  const hov = (id: string) => p.hover === id, box = (x: number, y: number, w: number, h: number, c: string, r = 14) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const btn = (id: string, t: string, x: number, y: number, w: number, h: number, on = false, size = 28) => { box(x, y, w, h, on ? T.ink : hov(id) ? T.line : T.wash, 12); X(t, x + w / 2, y + h / 2 + size * 0.35, size, on ? '#fff' : T.ink, 'center'); p.region(id, x, y, w, h); };
  const dones = (c: MissionCard) => c.rooms.filter(r => r.done).length, M = 40;

  /* top: the time, the pilot, controls */
  const now = new Date(); X(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), M, 112, 104, T.ink, 'left', 700); const tw0 = g.measureText('00:00').width;
  X(now.toLocaleDateString([], { weekday: 'long' }), M + tw0 + 34, 76, 34, T.ink, 'left', 600); X(now.toLocaleDateString([], { day: 'numeric', month: 'long' }), M + tw0 + 34, 114, 30, T.muted, 'left', 500);
  const px = 792, pw = 802; box(px, 24, pw, 104, T.school, 18); g.save(); g.beginPath(); g.roundRect(px, 24, 116, 104, [18, 0, 0, 18]); g.clip(); if (b.pilot.picture) g.drawImage(b.pilot.picture, px - 4, 18, 122, 122); g.restore();
  X(b.pilot.name, px + 134, 70, 38, '#fff', 'left', 700, 210); X(b.pilot.place, px + 134, 104, 25, '#fff', 'left', 500, 236);
  const all = b.missions.filter(c => c.rooms.length), stat: [string, string][] = [[`${all.filter(c => dones(c) > 0).length}/${all.length}`, 'missions'], [String(b.pilot.flights), 'flights'], [String(b.pilot.minutes), 'minutes'], [String(b.pilot.crashes), 'crashes']];
  stat.forEach(([a, c], i) => { X(a, px + 424 + i * 104, 74, 38, '#fff', 'center', 700, 98); X(c, px + 424 + i * 104, 104, 22, '#fff', 'center', 500); });
  if (b.pages) btn('page:controllers', 'Controls', 1614, 24, 266, 104, false, 34);
  box(1900, 24, 108, 104, hov('close') ? T.line : T.wash, 12); g.strokeStyle = T.ink; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(1938, 60); g.lineTo(1970, 92); g.moveTo(1970, 60); g.lineTo(1938, 92); g.stroke(); p.region('close', 1900, 24, 108, 104);

  /* the mission you picked: its picture, and the way in */
  const s = b.missions.find(c => c.n === b.sel) ?? b.missions[0], at = s.rooms.find(r => r.id === b.room) ?? s.rooms[0], hx = M, hy = 152, hw = 1270, hh = 596;
  cover(g, picture(s.kind, at?.id), hx, hy, hw, hh, 24); g.save(); g.beginPath(); g.roundRect(hx, hy, hw, hh, 24); g.clip(); let sh = g.createLinearGradient(hx, 0, hx + hw * 0.72, 0); sh.addColorStop(0, 'rgba(14,16,21,.94)'); sh.addColorStop(0.5, 'rgba(14,16,21,.72)'); sh.addColorStop(1, 'rgba(14,16,21,0)'); g.fillStyle = sh; g.fillRect(hx, hy, hw, hh);
  if (s.rooms.length > 1) { sh = g.createLinearGradient(0, hy + hh - 190, 0, hy + hh); sh.addColorStop(0, 'rgba(14,16,21,0)'); sh.addColorStop(1, 'rgba(14,16,21,.9)'); g.fillStyle = sh; g.fillRect(hx, hy + hh - 190, hw, 190); } g.restore();
  const ix = hx + 48; X(s.name, ix, hy + 124, 100, '#fff', 'left', 700, 760); let ty = para(g, s.what, ix, hy + 186, 600, 36, '#fff');
  if (at) {
    X(at.best ? `Your best: ${at.best}` : at.done ? 'Done' : `${at.name}, floor ${at.floor}. Not flown yet`, ix, ty + 14, 28, T.dim, 'left', 500, 600);
    const y = hy + 322, go = at.here ? 'Start' : 'Go there'; box(ix, y, 300, 104, hov('start') ? '#ff6a44' : T.hot, 16); X(go, ix + 150, y + 70, 48, T.ink, 'center', 700, 270); p.region('start', ix, y, 300, 104);
    if (b.way && !at.here) { box(ix + 318, y, 296, 104, hov('way') ? '#5a6474' : '#3a414e', 16); X('Walk, with arrows', ix + 466, y + 64, 32, '#fff', 'center', 600, 270); p.region('way', ix + 318, y, 296, 104); }
    if (s.rooms.length > 1) { const l = s.rooms.slice(0, 8), cg = 10, cw = Math.min(190, (hw - 96 - cg * (l.length - 1)) / l.length), cy = hy + hh - 110; l.forEach((r, i) => { const cx = ix + i * (cw + cg), on = r === at, id = `room:${r.id}`; box(cx, cy, cw, 78, on ? '#fff' : hov(id) ? '#5a6474' : '#3a414e', 12); X(r.name, cx + 14, cy + 34, 25, on ? T.ink : '#fff', 'left', 600, cw - 26); X(r.best ?? (r.done ? 'done' : 'not yet'), cx + 14, cy + 63, 23, on ? T.muted : '#d5dae2', 'left', 500, cw - 26); p.region(id, cx, cy, cw, 78); }); }
  } else X('Not open yet', ix, ty + 24, 34, '#fff', 'left', 600);

  /* the school: this floor, every room a door */
  const mx = 1330, mw = LW - M - mx, mh = 400; g.save(); g.beginPath(); g.roundRect(mx, hy, mw, mh, 24); g.fillStyle = T.schoolWash; g.fill(); g.clip();
  if (b.mapped) { const q = b.mapped, k = Math.min((mw - 120) / (q.w || 1), 220 / (q.d || 1)), w = q.w * k, h = q.d * k, y = hy + 130; g.fillStyle = '#fff'; g.fillRect(mx + (mw - w) / 2, y, w, h); g.strokeStyle = T.school; g.lineWidth = 4; g.strokeRect(mx + (mw - w) / 2, y, w, h); X(`${q.name}: no room map yet`, mx + mw / 2, y + h / 2, 28, T.ink, 'center', 600, mw - 60); }
  else school(p, b, mx + 30, hy + 96, mw - 60, mh - 124);
  g.restore(); X(b.mapped ? 'Walk and fly around it freely' : 'Click a room to go there', mx + 26, hy + 52, 27, T.ink, 'left', 600, 330);
  const floors = b.mapped ? [] : b.m.floors; let fx = mx + mw - 18; if (floors.length > 1) [...floors].reverse().forEach(f => { const t = /\d/.test(f.name) ? `Floor ${f.id}` : f.name; g.font = `600 26px ${UI}`; const w = g.measureText(t).width + 40; fx -= w; const id = `floor:${f.id}`; box(fx, hy + 16, w, 58, b.floor === f.id ? T.school : hov(id) ? '#b9caf7' : '#ffffff', 12); X(t, fx + w / 2, hy + 54, 26, b.floor === f.id ? '#fff' : T.ink, 'center'); p.region(id, fx, hy + 16, w, 58); fx -= 8; });

  /* the bag: which drone, how it starts, what it needs */
  const by = hy + mh + 16, bh = hh - mh - 16, dx = mx + 200; box(mx, by, mw, bh, T.wash, 24); if (b.drone.picture) g.drawImage(b.drone.picture, mx + 14, by + 6, 170, 170);
  const arrows = (id: string, y: number) => { for (const [d, t, x] of [[-1, '‹', LW - M - 140], [1, '›', LW - M - 74]] as [number, string, number][]) { const k = `${id}:${d}`; box(x, y, 58, 54, hov(k) ? T.line : '#ffffff', 12); X(t, x + 29, y + 41, 42, T.ink, 'center'); p.region(k, x, y, 58, 54); } };
  X(b.drone.name, dx, by + 50, 36, T.ink, 'left', 700, mw - 360); X(b.drone.cls, dx, by + 80, 23, T.muted, 'left', 500, mw - 360); arrows('drone', by + 22);
  if (b.drone.mode) { X('Starts in ', dx, by + 122, 26, T.muted, 'left', 500); const q = g.measureText('Starts in ').width; X(b.drone.mode, dx + q, by + 122, 26, T.ink, 'left', 600, mw - 360 - q); arrows('mode', by + 88); }
  const nt = b.drone.note, ny = by + 158; if (nt.kind === 'ok') { g.strokeStyle = T.ok; g.lineWidth = 5; g.beginPath(); g.moveTo(dx, ny - 9); g.lineTo(dx + 8, ny); g.lineTo(dx + 22, ny - 19); g.stroke(); }
  X(nt.text, dx + (nt.kind === 'ok' ? 34 : 0), ny, 25, nt.kind === 'todo' ? T.hotDeep : T.ink, 'left', nt.kind === 'todo' ? 600 : 500, mw - 226); if (nt.id) { const q = Math.min(g.measureText(nt.text).width, mw - 226); if (hov(nt.id)) { g.fillStyle = T.hotDeep; g.fillRect(dx, ny + 6, q, 3); } p.region(nt.id, dx - 8, ny - 30, q + 16, 44); }

  /* all eleven, as a strip of pictures */
  const n = b.missions.length, gap = 12, tw = (LW - 2 * M - gap * (n - 1)) / n, y0 = 780, th = LH - y0 - 32, ph = 212;
  b.missions.forEach((c, i) => {
    const tx = M + i * (tw + gap), on = c.n === s.n, soon = !c.rooms.length, d = dones(c), id = `mission:${c.n}`, up = on ? 10 : 0, y = y0 - up; if (on) { box(tx - 7, y - 7, tw + 14, th + up + 14, T.hot, 22); }
    box(tx, y, tw, th + up, on ? T.ink : hov(id) ? T.line : T.wash, 16); cover(g, picture(c.kind, c.rooms[0]?.id), tx, y, tw, ph + up, [16, 16, 0, 0], hov(id) && !on ? 1.06 : 1); if (soon) { g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.roundRect(tx, y, tw, ph, [16, 16, 0, 0]); g.fill(); }
    box(tx + 10, y + 10, 46, 42, on ? T.hot : 'rgba(20,22,27,.88)', 10); X(String(c.n), tx + 33, y + 41, 28, on ? T.ink : '#fff', 'center', 700); if (d) { box(tx + tw - 54, y + 10, 44, 42, T.ok, 10); g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(tx + tw - 43, y + 32); g.lineTo(tx + tw - 35, y + 40); g.lineTo(tx + tw - 21, y + 22); g.stroke(); }
    X(c.name, tx + 14, y0 + ph + 48, 28, on ? '#fff' : T.ink, 'left', 700, tw - 24); X(soon ? phone ? 'whole version only' : 'not open yet' : c.rooms.length > 1 ? `${d} of ${c.rooms.length} rooms` : d ? c.rooms[0].best ?? 'done' : c.rooms[0].name, tx + 14, y0 + ph + 84, 25, on ? T.dim : T.muted, 'left', 500, tw - 24); p.region(id, tx, y, tw, th + up);
  });
  p.end();
}
function para(g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, size: number, color: string) { g.font = `500 ${size}px ${UI}`; g.fillStyle = color; g.textAlign = 'left'; let line = ''; for (const word of t.split(' ')) { const k = line ? `${line} ${word}` : word; if (g.measureText(k).width > w && line) { g.fillText(line, x, y); y += size * 1.35; line = word; } else line = k; } if (line) { g.fillText(line, x, y); y += size * 1.35; } return y; }
/* ---------- the school, seen from above at an angle ---------- */
const TURN = 0.42, FLAT = 0.62, WALL = 1.3;
function school(p: Panel, b: LobbyModel, bx: number, by: number, bw: number, bh: number) {
  const g = p.g, co = Math.cos(TURN), si = Math.sin(TURN), list = b.m.spaces.filter(s => s.floor === b.floor).sort((s, t) => (s.kind === 'hall' ? 0 : 1) - (t.kind === 'hall' ? 0 : 1)); if (!list.length) return;
  const shape = (s: Space): [number, number][] => s.outline ?? [[s.bounds[0], s.bounds[1]], [s.bounds[2], s.bounds[1]], [s.bounds[2], s.bounds[3]], [s.bounds[0], s.bounds[3]]];
  const raw = (x: number, z: number, y: number): [number, number] => [x * co - z * si, (x * si + z * co) * FLAT - y];
  let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; for (const s of list) for (const [x, z] of shape(s)) for (const e of [0, WALL]) { const [u, v] = raw(x, z, e); a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
  const k = Math.min(bw / (a1 - a0), bh / (b1 - b0)), ox = bx + (bw - (a1 - a0) * k) / 2 - a0 * k, oy = by + (bh - (b1 - b0) * k) / 2 - b0 * k, P = (x: number, z: number, y: number): [number, number] => { const [u, v] = raw(x, z, y); return [ox + u * k, oy + v * k]; };
  const poly = (o: [number, number][]) => { g.beginPath(); o.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  const picked = b.missions.find(c => c.n === b.sel)?.rooms ?? [], goal = (picked.find(r => r.id === b.room) ?? picked[0])?.id, drawn = list.some(s => s.outline); g.lineJoin = 'round';
  for (const s of list) { poly(shape(s).map(([x, z]) => P(x, z, 0))); g.save(); g.translate(0, 0.45 * k); g.fillStyle = '#8ea6de'; g.fill(); g.restore(); }
  for (const s of list) {
    if (drawn && s.kind === 'hall' && !s.outline) continue;       // a course inside a hall is not a room of its own
    const o = shape(s), hover = p.hover === `go:${s.id}`, target = s.id === goal, floor = o.map(([x, z]) => P(x, z, 0)); poly(floor); g.fillStyle = target ? T.hot : hover ? '#c3d1f8' : '#ffffff'; g.fill();
    if (s.kind === 'room') for (const [[x0, z0], [x1, z1]] of o.map((q, i) => [q, o[(i + 1) % o.length]] as [[number, number], [number, number]]).sort((a, c) => (a[0][0] + a[1][0]) * si + (a[0][1] + a[1][1]) * co - (c[0][0] + c[1][0]) * si - (c[0][1] + c[1][1]) * co)) { const front = ((x0 + x1) / 2 - (s.bounds[0] + s.bounds[2]) / 2) * si + ((z0 + z1) / 2 - (s.bounds[1] + s.bounds[3]) / 2) * co > 0; poly([P(x0, z0, 0), P(x1, z1, 0), P(x1, z1, WALL), P(x0, z0, WALL)]); g.fillStyle = front ? 'rgba(23,70,196,.16)' : target ? '#d93a10' : '#a9bdf0'; g.fill(); g.beginPath(); g.moveTo(...P(x0, z0, WALL)); g.lineTo(...P(x1, z1, WALL)); g.strokeStyle = target ? T.hotDeep : T.school; g.lineWidth = 4; g.lineCap = 'round'; g.stroke(); }
    else { poly(floor); g.strokeStyle = '#7f9be0'; g.lineWidth = 2.5; g.stroke(); }
    const u = floor.map(q => q[0]), v = floor.map(q => q[1]); p.region(`go:${s.id}`, Math.min(...u), Math.min(...v), Math.max(...u) - Math.min(...u), Math.max(...v) - Math.min(...v), floor);
  }
  for (const s of list) {
    if (s.kind === 'hall') continue; const [cx, cz] = s.label ?? [(s.bounds[0] + s.bounds[2]) / 2, (s.bounds[1] + s.bounds[3]) / 2], [lx, ly] = P(cx, cz, WALL * 0.5), t = s.name.replace(/ \(home\)/, ''); g.font = `700 24px ${UI}`; const lw = g.measureText(t).width; g.textAlign = 'center';
    g.fillStyle = T.ink; g.beginPath(); g.roundRect(lx - lw / 2 - 11, ly - 22, lw + 22, 38, 9); g.fill(); g.fillStyle = '#fff'; g.fillText(t, lx, ly + 6);
  }
  // the start of the mission you picked, when it is not a room of its own
  const gs = list.find(s => s.id === goal);
  if (gs?.pad && gs.kind === 'hall') { const [x, y] = P(gs.pad.x, gs.pad.z, 0); g.strokeStyle = T.hot; g.lineWidth = 7; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y, 17, 11, 0, 0, 7); g.fill(); g.stroke(); }
  // you
  if (b.you.floor !== b.floor) return; const [x, y] = P(b.you.x, b.you.z, 0), hop = Math.abs(Math.sin(performance.now() / 420)) * 8; g.fillStyle = 'rgba(20,22,27,.28)'; g.beginPath(); g.ellipse(x, y, 13, 7, 0, 0, 7); g.fill();
  g.save(); g.translate(x, y - hop); g.scale(0.9, 0.9); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-8, -22, -26, -28, -26, -50); g.arc(0, -50, 26, Math.PI, 0); g.bezierCurveTo(26, -28, 8, -22, 0, 0); g.fillStyle = T.hot; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = T.ink; g.font = `700 18px ${UI}`; g.textAlign = 'center'; g.fillText('you', 0, -44); g.restore();
}
