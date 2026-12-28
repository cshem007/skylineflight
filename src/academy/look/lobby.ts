import type { Panel } from '../ui/panel';
import type { Manifest, Space } from '../building/manifest';
import { T, UI } from './theme';

// The lobby on the home room's whiteboard: the school as a glass model you can click, who you are, what is in your bag, and the 11 missions.
// Drawn on the same Panel as the current whiteboard (2048 x 1152), so clicks work the same with a mouse and with a VR controller.
// Click ids: go:<space>, floor:<n>, mission:<n>, start, drone:-1 / drone:1, page:controllers, close.

export const LW = 2048, LH = 1152;
export interface MissionCard { n: number; name: string; what: string; icon: IconName; space: string | null; state: 'ready' | 'done' | 'soon'; best?: string | null }
export interface LobbyModel {
  m: Manifest; floor: number; you: { x: number; z: number; yaw: number; floor: number };
  pilot: { name: string; place: string; picture: HTMLCanvasElement | null; flights: number; minutes: number; crashes: number };
  drone: { name: string; cls: string; picture: HTMLCanvasElement | null; checks: [string, boolean, string][] };
  missions: MissionCard[]; sel: number; vr?: boolean;
}
type IconName = keyof typeof ICONS;
/** One set of line icons, 48 x 48, one stroke. */
const ICONS = {
  learn: 'M6 18 24 10l18 8-18 8zM13 22v10c6 5 16 5 22 0V22M42 18v12',
  rings: 'M24 8a16 16 0 1 0 0 32 16 16 0 0 0 0-32M24 16a8 8 0 1 0 0 16 8 8 0 0 0 0-16M4 24h12M32 24h12',
  laser: 'M8 6v36M40 6v36M8 14l32 6M8 26l32-4M8 34l32 4',
  arm: 'M10 42h14M17 42V26L30 12M30 12l8 4M30 12l2-7M38 16l4 6M38 16l-2 7',
  build: 'M6 30h14v12H6zM28 30h14v12H28zM17 14h14v12H17zM24 4v6',
  fast: 'M20 14h20v20H20zM20 21h20M30 14v7M4 18h10M8 25h6M4 32h10',
  photo: 'M6 14h9l4-6h10l4 6h9v26H6zM24 19a7.500 7.500 0 1 0 0 15 7.500 7.500 0 0 0 0-15',
  quiz: 'M8 8h32v24H22l-8 8v-8H8zM20 16c1-4 9-4 9 1 0 3-5 3-5 6M24 27v.5',
  wrench: 'M30 7a10 10 0 0 0-9 14L7 35l6 6 14-14a10 10 0 0 0 13-13l-6 6-6-2-2-6z',
  code: 'M16 13 5 24l11 11M32 13l11 11-11 11M27 8l-6 32',
  rescue: 'M8 22a16 12 0 0 1 32 0zM24 22v4M18 30l-6 12M30 30l6 12M24 32v10'
};
/** Numbers and order as in Carmel's first plan. */
export const MISSIONS: Omit<MissionCard, 'space' | 'state'>[] = [
  { n: 1, name: 'Lasers', what: 'Cross the room without touching a beam.', icon: 'laser' },
  { n: 2, name: 'Drone arm', what: 'Pick things up and put each one in its place.', icon: 'arm' },
  { n: 3, name: 'Build it', what: 'Stack the parts until they match the drawing.', icon: 'build' },
  { n: 4, name: 'Fast delivery', what: 'Take it from one room to another before time runs out.', icon: 'fast' },
  { n: 5, name: 'The shot', what: 'Film the object. Steady hands and a good frame win.', icon: 'photo' },
  { n: 6, name: 'Learn to fly', what: 'Hover, turn, land. Each step opens the next.', icon: 'learn' },
  { n: 7, name: 'Trivia', what: 'Read the question and fly to the right answer.', icon: 'quiz' },
  { n: 8, name: 'Rings', what: 'Fly through every ring, in order, against the clock.', icon: 'rings' },
  { n: 9, name: 'Drone builder', what: 'No flying: put a drone together from real parts.', icon: 'wrench' },
  { n: 10, name: 'Drone coder', what: 'No flying: write the program, watch it fly.', icon: 'code' },
  { n: 11, name: 'Rescue', what: 'A dark room, your drone’s light, someone to find.', icon: 'rescue' }
];

export function drawLobby(p: Panel, b: LobbyModel) {
  const g = p.g; p.begin(); g.fillStyle = T.paper; g.fillRect(0, 0, LW, LH);
  const X = (t: string, x: number, y: number, size: number, color = T.ink, align: CanvasTextAlign = 'left', weight = 600, max = 9999) => { let z = size; g.textAlign = align; g.textBaseline = 'alphabetic'; do g.font = `${weight} ${z}px ${UI}`; while (g.measureText(t).width > max && --z > 16); g.fillStyle = color; g.fillText(t, x, y); };
  const hov = (id: string) => p.hover === id, box = (x: number, y: number, w: number, h: number, c: string, r = 14) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const btn = (id: string, t: string, x: number, y: number, w: number, h: number, on = false, size = 28) => { box(x, y, w, h, on ? T.ink : hov(id) ? T.line : T.wash, 12); X(t, x + w / 2, y + h / 2 + size * 0.35, size, on ? '#fff' : T.ink, 'center'); p.region(id, x, y, w, h); };

  /* the school: a full blue field, edge to edge on the left */
  const mw = 1330, mh = 830; g.fillStyle = T.schoolWash; g.fillRect(0, 0, mw, mh); g.save(); g.beginPath(); g.rect(0, 0, mw, mh); g.clip(); school(p, b, 40, 196, mw - 80, mh - 226); g.restore();
  const now = new Date(); X(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), 44, 118, 104, T.ink, 'left', 700); X(now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }), 48, 162, 32, T.ink, 'left', 500);
  let fx = mw - 40; for (const f of [...b.m.floors]) { fx -= 158; btn(`floor:${f.id}`, `Floor ${f.id}`, fx, 40, 146, 64, b.floor === f.id); }
  X('Click a room to go to its door', 48, mh - 34, 26, T.ink, 'left', 500);

  /* the pilot */
  const x = mw, w = LW - mw; g.fillStyle = T.school; g.fillRect(x, 0, w, 270); if (b.pilot.picture) g.drawImage(b.pilot.picture, x + 6, 0, 270, 270);
  X(b.pilot.name, x + 290, 92, 48, '#fff', 'left', 700, 290); X(b.pilot.place, x + 292, 132, 28, '#fff', 'left', 500);
  [[String(b.pilot.flights), 'flights'], [String(b.pilot.minutes), 'min in the air'], [String(b.pilot.crashes), 'crashes']].reduce((sx, [a, c]) => { X(a, sx, 206, 46, '#fff', 'left', 700); X(c, sx, 238, 22, '#fff', 'left', 500); g.font = `500 22px ${UI}`; return sx + Math.max(100, g.measureText(c).width + 32); }, x + 290);
  box(LW - 88, 28, 60, 60, hov('close') ? '#3a63d2' : 'rgba(255,255,255,.16)', 12); g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(LW - 70, 46); g.lineTo(LW - 46, 70); g.moveTo(LW - 46, 46); g.lineTo(LW - 70, 70); g.stroke(); p.region('close', LW - 92, 24, 68, 68);

  /* the bag */
  const by = 296; X('In your bag', x + 36, by + 32, 28, T.muted, 'left', 500); box(x + 36, by + 50, 190, 170, T.wash); if (b.drone.picture) g.drawImage(b.drone.picture, x + 46, by + 50, 170, 170);
  X(b.drone.name, x + 250, by + 82, 36, T.ink, 'left', 700, w - 420); X(b.drone.cls, x + 250, by + 114, 24, T.muted, 'left', 500, w - 290); btn('drone:-1', '‹', LW - 164, by + 44, 60, 56, false, 40); btn('drone:1', '›', LW - 96, by + 44, 60, 56, false, 40);
  b.drone.checks.forEach(([n, ok, v], i) => { const cx = x + 250 + (i % 2) * 215, cy = by + 162 + (i >> 1) * 44; g.strokeStyle = ok ? T.ok : T.bad; g.lineWidth = 5; g.beginPath(); if (ok) { g.moveTo(cx, cy - 8); g.lineTo(cx + 7, cy); g.lineTo(cx + 20, cy - 17); } else { g.moveTo(cx + 2, cy - 16); g.lineTo(cx + 18, cy); g.moveTo(cx + 18, cy - 16); g.lineTo(cx + 2, cy); } g.stroke(); X(`${n} `, cx + 32, cy, 26, T.ink, 'left', 500); const nw = g.measureText(`${n} `).width; X(v, cx + 32 + nw, cy, 26, ok ? T.muted : T.bad, 'left', 600, 175 - nw); });

  /* the mission you picked */
  const s = b.missions.find(c => c.n === b.sel) ?? b.missions[0], sy = 544; g.fillStyle = T.ink; g.fillRect(x, sy, w, mh - sy);
  X(s.name, x + 36, sy + 72, 56, '#fff', 'left', 700, w - 200); icon(g, s.icon, LW - 122, sy + 24, 84, '#fff'); para(g, s.what, x + 36, sy + 112, w - 190, 30, T.dim);
  const at = s.space ? b.m.spaces.find(q => q.id === s.space) : null; X(at ? `${at.name}, floor ${at.floor}${s.best ? ` · best ${s.best}` : ''}` : 'Its room is not open yet', x + 36, sy + 236, 26, '#fff', 'left', 500, w - 330);
  if (s.state !== 'soon') { const o = hov('start'); box(LW - 266, sy + 168, 230, 90, o ? '#ff6a44' : T.hot); X('Go there', LW - 151, sy + 225, 36, T.ink, 'center', 700); p.region('start', LW - 266, sy + 168, 230, 90); }

  /* all eleven, one strip */
  const n = b.missions.length, gap = 10, tw = (LW - 80 - gap * (n - 1)) / n, ty = mh + 78, th = LH - ty - 34; X('Missions', 40, mh + 54, 36, T.ink, 'left', 700); const open = b.missions.filter(c => c.state !== 'soon').length; X(`${b.missions.filter(c => c.state === 'done').length} done, ${open} open, ${n} in all`, LW - 40, mh + 52, 26, T.muted, 'right', 500);
  b.missions.forEach((c, i) => {
    const tx = 40 + i * (tw + gap), on = c.n === s.n, soon = c.state === 'soon', id = `mission:${c.n}`; box(tx, ty, tw, th, on ? T.ink : hov(id) ? T.line : c.state === 'done' ? T.schoolWash : T.wash);
    const col = on ? '#fff' : soon ? '#68717d' : T.ink; icon(g, c.icon, tx + 16, ty + 18, 56, c.state === 'ready' && !on ? T.hotDeep : col); X(String(c.n), tx + tw - 16, ty + 50, 30, col, 'right', 700);
    X(c.name, tx + 16, ty + th - 58, 26, col, 'left', 600, tw - 28); X(c.state === 'done' ? c.best ?? 'done' : soon ? 'not open yet' : 'open', tx + 16, ty + th - 24, 22, on ? '#fff' : c.state === 'ready' ? T.hotDeep : '#68717d', 'left', 500, tw - 28); p.region(id, tx, ty, tw, th);
  });
  p.end();
}
function para(g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, size: number, color: string) { g.font = `500 ${size}px ${UI}`; g.fillStyle = color; g.textAlign = 'left'; let line = ''; for (const word of t.split(' ')) { const k = line ? `${line} ${word}` : word; if (g.measureText(k).width > w && line) { g.fillText(line, x, y); y += size * 1.35; line = word; } else line = k; } if (line) g.fillText(line, x, y); }
export function icon(g: CanvasRenderingContext2D, n: IconName, x: number, y: number, size: number, color: string) { g.save(); g.translate(x, y); g.scale(size / 48, size / 48); g.strokeStyle = color; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(ICONS[n])); g.restore(); }

/* ---------- the school, seen from above at an angle ---------- */
const TURN = 0.42, FLAT = 0.58, WALL = 1.5;
function school(p: Panel, b: LobbyModel, bx: number, by: number, bw: number, bh: number) {
  const g = p.g, co = Math.cos(TURN), si = Math.sin(TURN), floors = [...b.m.floors].sort((a, c) => a.y - c.y), lift = (f: number) => floors.findIndex(q => q.id === f) * 15;
  const shape = (s: Space): [number, number][] => s.outline ?? [[s.bounds[0], s.bounds[1]], [s.bounds[2], s.bounds[1]], [s.bounds[2], s.bounds[3]], [s.bounds[0], s.bounds[3]]];
  const raw = (x: number, z: number, y: number): [number, number] => [x * co - z * si, (x * si + z * co) * FLAT - y];
  let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; for (const s of b.m.spaces) for (const [x, z] of shape(s)) for (const e of [0, WALL]) { const [u, v] = raw(x, z, lift(s.floor) + e); a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
  const k = Math.min(bw / (a1 - a0), bh / (b1 - b0)), ox = bx + (bw - (a1 - a0) * k) / 2 - a0 * k, oy = by + (bh - (b1 - b0) * k) / 2 - b0 * k, P = (x: number, z: number, y: number): [number, number] => { const [u, v] = raw(x, z, y); return [ox + u * k, oy + v * k]; };
  const poly = (o: [number, number][]) => { g.beginPath(); o.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  const goal = b.missions.find(c => c.n === b.sel)?.space;
  for (const f of floors) {
    const on = f.id === b.floor, y = lift(f.id), list = b.m.spaces.filter(s => s.floor === f.id).sort((s, t) => (s.kind === 'hall' ? 0 : 1) - (t.kind === 'hall' ? 0 : 1)); g.globalAlpha = on ? 1 : 0.42; g.lineJoin = 'round';
    for (const s of list) { const o = shape(s).map(([x, z]) => P(x, z, y)); g.save(); g.translate(0, 0.5 * k); poly(o); g.fillStyle = '#93abdf'; g.fill(); g.restore(); }
    for (const s of list) {
      if (s.kind === 'hall' && !s.outline) continue;       // a course inside a hall is not a room of its own
      const o = shape(s), hover = on && p.hover === `go:${s.id}`, target = on && s.id === goal, floor = o.map(([x, z]) => P(x, z, y)); poly(floor); g.fillStyle = target ? T.hot : hover ? '#b9caf7' : s.kind === 'hall' ? '#f3f6fe' : '#ffffff'; g.fill();
      if (s.kind === 'room') for (const [[x0, z0], [x1, z1]] of o.map((q, i) => [q, o[(i + 1) % o.length]] as [[number, number], [number, number]]).sort((a, c) => (a[0][0] + a[1][0]) * si + (a[0][1] + a[1][1]) * co - (c[0][0] + c[1][0]) * si - (c[0][1] + c[1][1]) * co)) { poly([P(x0, z0, y), P(x1, z1, y), P(x1, z1, y + WALL), P(x0, z0, y + WALL)]); g.fillStyle = 'rgba(23,70,196,.13)'; g.fill(); g.beginPath(); g.moveTo(...P(x0, z0, y + WALL)); g.lineTo(...P(x1, z1, y + WALL)); g.strokeStyle = T.school; g.lineWidth = 3.5; g.stroke(); }
      else { poly(floor); g.strokeStyle = '#7f9be0'; g.lineWidth = 2.5; g.stroke(); }
      if (on) p.region(`go:${s.id}`, Math.min(...floor.map(q => q[0])), Math.min(...floor.map(q => q[1])), Math.max(...floor.map(q => q[0])) - Math.min(...floor.map(q => q[0])), Math.max(...floor.map(q => q[1])) - Math.min(...floor.map(q => q[1])), floor);
    }
    for (const st of b.m.stairs) if (st.from === f.id || st.to === f.id) { const [x0, z0, x1, z1] = st.bounds; g.strokeStyle = T.school; g.lineWidth = 2; for (let i = 0; i <= 9; i++) { const z = z0 + (z1 - z0) * i / 9; g.beginPath(); g.moveTo(...P(x0, z, y)); g.lineTo(...P(x1, z, y)); g.stroke(); } }
    if (on) for (const s of list) {
      if (s.kind === 'hall') continue; const [cx, cz] = s.label ?? [(s.bounds[0] + s.bounds[2]) / 2, (s.bounds[1] + s.bounds[3]) / 2], [lx, ly] = P(cx, cz, y), t = s.name.replace(/ \(home\)/, ''); g.font = `700 25px ${UI}`; const lw = g.measureText(t).width; g.textAlign = 'center';
      g.fillStyle = T.ink; g.beginPath(); g.roundRect(lx - lw / 2 - 14, ly - 24, lw + 28, 42, 10); g.fill(); g.fillStyle = '#fff'; g.fillText(t, lx, ly + 7);
    }
  }
  g.globalAlpha = 1;
  // the start of the mission you picked, when it is not a room of its own
  const gs = b.m.spaces.find(s => s.id === goal);
  if (gs?.pad && gs.kind === 'hall') { const [x, y] = P(gs.pad.x, gs.pad.z, lift(gs.floor)), t = b.missions.find(c => c.n === b.sel)!.name; g.strokeStyle = T.hot; g.lineWidth = 6; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y, 20, 12, 0, 0, 7); g.fill(); g.stroke(); g.font = `700 27px ${UI}`; const w = g.measureText(t).width; g.fillStyle = T.hot; g.beginPath(); g.roundRect(x - w / 2 - 14, y - 74, w + 28, 42, 10); g.fill(); g.fillStyle = T.ink; g.textAlign = 'center'; g.fillText(t, x, y - 43); p.region('start', x - w / 2 - 20, y - 80, w + 40, 100); }
  // you
  const [x, y] = P(b.you.x, b.you.z, lift(b.you.floor)), hop = Math.abs(Math.sin(performance.now() / 420)) * 8; g.fillStyle = 'rgba(20,22,27,.28)'; g.beginPath(); g.ellipse(x, y, 15, 8, 0, 0, 7); g.fill();
  g.save(); g.translate(x, y - hop); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-8, -22, -26, -28, -26, -50); g.arc(0, -50, 26, Math.PI, 0); g.bezierCurveTo(26, -28, 8, -22, 0, 0); g.fillStyle = T.hot; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = T.ink; g.font = `700 18px ${UI}`; g.textAlign = 'center'; g.fillText('you', 0, -44); g.restore();
}
