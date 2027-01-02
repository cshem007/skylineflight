import * as THREE from 'three';
import { BACK, FULL, GUN, TIME, WIN, WORD, type Fighter, type Game, type Kind } from './game';
import type { Arena } from './arena';

// What is drawn over the picture on a flat screen, and the words that both the screen and the headset show.

export const SANS = '"Space Grotesk", system-ui, sans-serif', MONO = '"JetBrains Mono", ui-monospace, monospace', RED = '#FF5A4D', AMBER = '#FFB020', INK = '#F5F8FA';
export const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
export const place = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;
const v = new THREE.Vector3(), STREAK = ['', '', 'Two in a row', 'Three in a row', 'On fire', 'Unstoppable'];

export class Hud {
  /** The newest big word. */ big = { text: '', sub: '', color: INK, t: 9, life: 1 }; feed: { by: string; c1: string; to: string; c2: string; t: number; mine: boolean }[] = []; private marks: { a: THREE.Vector3; t: number; n: number }[] = []; private hitT = 9; private killT = 9; private combo = 0; private hurtT = 9; private sight = new Map<Fighter, { on: boolean; hit: number }>(); private look = 0; private g: CanvasRenderingContext2D; private W = 1; private H = 1; private k = 1;
  constructor(private cv: HTMLCanvasElement) { this.g = cv.getContext('2d')!; }
  size(w: number, h: number) { const r = Math.min(2, devicePixelRatio || 1); this.cv.width = w * r; this.cv.height = h * r; this.g.setTransform(r, 0, 0, r, 0, 0); this.W = w; this.H = h; this.k = THREE.MathUtils.clamp(Math.min(w / 1280, h / 720), 0.62, 1.25); }
  say(text: string, sub = '', color = INK, life = 1.5) { this.big = { text, sub, color, t: 0, life }; }
  reset() { this.feed = []; this.marks = []; this.big.t = 9; this.hitT = this.killT = this.hurtT = 9; this.combo = 0; this.sight.clear(); }
  hit(to: Fighter) { this.combo = this.hitT < 0.5 ? this.combo + 1 : 0; this.hitT = 0; const s = this.sight.get(to); if (s) s.hit = 1.6; return this.combo; }
  hurt(from: THREE.Vector3, n: number) { this.hurtT = 0; const m = this.marks.find(m => m.a.distanceTo(from) < 4); if (m) { m.a.copy(from); m.t = 0; } else this.marks.push({ a: from.clone(), t: 0, n }); }
  down(by: Fighter | null, to: Fighter, me: Fighter) { this.feed.unshift({ by: by?.name ?? '', c1: by?.color ?? INK, to: to.name, c2: to.color, t: 0, mine: by === me || to === me }); this.feed.length = Math.min(4, this.feed.length); if (by === me) { this.killT = 0; this.say(`${to.name} is down`, STREAK[Math.min(5, me.streak)], AMBER, 1.3); } if (to === me) this.say('You are down', by ? `${by.name} got you` : 'That was your own rocket', RED, BACK); }
  pick(k: Kind) { this.say(WORD[k], k === 'over' ? 'Faster and stronger for 9 seconds' : '', INK, 1.1); }
  step(dt: number) { this.hitT += dt; this.killT += dt; this.hurtT += dt; this.big.t += dt; for (const f of this.feed) f.t += dt; for (const m of this.marks) m.t += dt; this.feed = this.feed.filter(f => f.t < 5); this.marks = this.marks.filter(m => m.t < 1); for (const s of this.sight.values()) s.hit -= dt; }
  /** A short instruction under the crosshair. */ /** What to press for a dash and a rocket. */ keys = ['Shift', 'E']; hint = '';
  private T(s: string, x: number, y: number, size: number, color = INK, align: CanvasTextAlign = 'left', weight = 700, font = SANS) { const g = this.g; g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = Math.max(3, size * 0.16); g.strokeStyle = 'rgba(6,10,14,.55)'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y); return g.measureText(s).width; }
  clear() { this.g.clearRect(0, 0, this.W, this.H); }
  draw(dt: number, me: Fighter, G: Game, A: Arena, cam: THREE.PerspectiveCamera, on: Fighter | null, warn: boolean, touch: boolean) {
    const { g, W, H, k } = this, cx = W / 2, cy = H / 2, pad = Math.max(16, 26 * k); this.clear();
    if ((this.look -= dt) < 0) { this.look = 0.12; for (const f of G.fighters) { if (f === me) continue; const s = this.sight.get(f) ?? { on: false, hit: 0 }; s.on = f.alive && f.pos.distanceTo(cam.position) < 90 && A.sees(cam.position, f.pos); this.sight.set(f, s); } }
    // red edges: hit, or nearly out
    const low = me.alive && me.hp < 35 ? 0.3 + Math.sin(performance.now() / 130) * 0.1 : 0, red = Math.max(low, 0.35 * Math.max(0, 1 - this.hurtT / 0.3), me.alive ? 0 : 0.35); if (red > 0.01) { const q = g.createRadialGradient(cx, cy, Math.min(W, H) * 0.42, cx, cy, Math.hypot(cx, cy)); q.addColorStop(0, 'rgba(220,30,20,0)'); q.addColorStop(1, `rgba(220,30,20,${red})`); g.fillStyle = q; g.fillRect(0, 0, W, H); }
    // names over the others
    for (const f of G.fighters) { const s = this.sight.get(f); if (f === me || !f.alive || !s || !s.on && s.hit <= 0) continue; v.copy(f.pos); v.y += 1.25; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue; const x = cx + v.x * cx, y = cy - v.y * cy - 8; g.globalAlpha = f === on || s.hit > 0 ? 1 : 0.75; const fs = Math.max(12, 13 * k); this.T(f.name, x, y - 7, fs, f.color, 'center', 700); const w = 44 * Math.max(0.8, k); g.fillStyle = 'rgba(6,10,14,.6)'; g.fillRect(x - w / 2 - 1, y - 3, w + 2, 6); g.fillStyle = f.hp < 35 ? RED : INK; g.fillRect(x - w / 2, y - 2, w * f.hp / FULL, 4); g.globalAlpha = 1; }
    const fix = me.hp < 45 ? G.picks.filter(p => p.kind === 'fix' && p.wait <= 0).sort((x, y) => x.p.distanceTo(me.pos) - y.p.distanceTo(me.pos))[0] : null;
    for (const p of G.picks) { if (p !== fix && p.kind !== 'over' || p.wait > 0) continue; v.copy(p.p); v.y += 1.8; const l = v.distanceTo(me.pos); if (l < 9) continue; v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue; this.T(`${p.kind === 'over' ? 'Overdrive' : 'Repair'} ${Math.round(l)} m`, cx + v.x * cx, cy - v.y * cy, Math.max(12, 13 * k), p.kind === 'over' ? '#E0A0FF' : '#6FF0A8', 'center', 600); }
    if (me.alive) {
      // crosshair
      const gap = (6 + me.bloom * 11) * k, len = 8 * k, col = on ? RED : INK; g.lineCap = 'round'; for (const [w, c] of [[4.5, 'rgba(6,10,14,.55)'], [2, col]] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(cx + x * gap, cy + y * gap); g.lineTo(cx + x * (gap + len), cy + y * (gap + len)); } g.stroke(); } g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 1.6, 0, 7); g.fill();
      const ht = this.killT < 0.45 ? 1 - this.killT / 0.45 : this.hitT < 0.16 ? 1 - this.hitT / 0.16 : 0; if (ht > 0) { const big = this.killT < 0.45, r0 = (big ? 11 : 8) * k, r1 = (big ? 24 : 15) * k; g.globalAlpha = ht; g.strokeStyle = big ? AMBER : '#fff'; g.lineWidth = big ? 4 : 2.6; g.beginPath(); for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(cx + x * r0, cy + y * r0); g.lineTo(cx + x * r1, cy + y * r1); } g.stroke(); g.globalAlpha = 1; }
      // where you are hit from
      for (const m of this.marks) { const a = Math.atan2(m.a.x - me.pos.x, -(m.a.z - me.pos.z)) + me.yaw, R = Math.min(W, H) * 0.23; g.globalAlpha = 1 - m.t; g.strokeStyle = RED; g.lineWidth = 7 * k; g.lineCap = 'butt'; g.beginPath(); g.arc(cx, cy, R, a - Math.PI / 2 - 0.24, a - Math.PI / 2 + 0.24); g.stroke(); g.globalAlpha = 1; }
      // hull, rockets, dash
      const bw = (touch ? 170 : 250) * Math.max(0.8, k), bh = 13 * Math.max(0.8, k), bx = touch ? cx - bw / 2 : pad, by = H - pad - bh; this.T(String(Math.ceil(me.hp)), bx, by - 9, (touch ? 24 : 38) * Math.max(0.8, k), me.hp < 35 ? RED : INK, 'left', 700, MONO); g.fillStyle = 'rgba(6,10,14,.6)'; g.beginPath(); g.roundRect(bx - 2, by - 2, bw + 4, bh + 4, 6); g.fill(); g.fillStyle = me.hp < 35 ? RED : me.over > 0 ? '#D06BFF' : AMBER; g.beginPath(); g.roundRect(bx, by, Math.max(4, bw * me.hp / FULL), bh, 4); g.fill(); if (me.over > 0) this.T(`Overdrive ${Math.ceil(me.over)}`, bx + bw, by - 10, 15 * Math.max(0.85, k), '#E0A0FF', 'right', 700);
      if (!touch) { const rx = W - pad, ry = H - pad; this.T(me.dashWait > 0 ? `Dash ${me.dashWait.toFixed(1)}` : 'Dash', rx, ry - 34 * k, 18 * k, me.dashWait > 0 ? 'rgba(245,248,250,.55)' : INK, 'right', 700); this.T(this.keys[0], rx, ry - 56 * k, 13 * k, 'rgba(245,248,250,.7)', 'right', 500); this.T(me.rockets ? `${me.rockets} ${me.rockets === 1 ? 'rocket' : 'rockets'}` : 'No rockets', rx - 120 * k, ry - 34 * k, 18 * k, me.rockets ? INK : 'rgba(245,248,250,.55)', 'right', 700); this.T(this.keys[1], rx - 120 * k, ry - 56 * k, 13 * k, 'rgba(245,248,250,.7)', 'right', 500); g.fillStyle = 'rgba(6,10,14,.6)'; g.fillRect(rx - 72 * k, ry - 20 * k, 72 * k, 6 * k); g.fillStyle = me.dashWait > 0 ? 'rgba(245,248,250,.6)' : AMBER; g.fillRect(rx - 72 * k, ry - 20 * k, 72 * k * (1 - Math.max(0, me.dashWait) / 2.4), 6 * k); }
      if (warn) this.T('Rocket! Dash!', cx, cy + Math.min(H * 0.2, 130 * k), 26 * Math.max(0.8, k), RED, 'center');
    }
    if (this.hint) this.T(this.hint, cx, cy + Math.min(H * 0.28, 180 * k), 22 * Math.max(0.8, k), AMBER, 'center');
    // time and the table
    this.T(clock(G.time), cx, pad + 24 * k, 32 * Math.max(0.75, k), G.time < 20 ? RED : INK, 'center', 700, MONO); this.T(`First to ${WIN}`, cx, pad + 44 * Math.max(0.85, k), Math.max(12, 13 * k), 'rgba(245,248,250,.75)', 'center', 500);
    const rank = G.rank(), mine = rank.indexOf(me), rows = touch ? [rank[0], rank[1], rank[2]] : rank; if (!rows.includes(me)) rows[2] = me; const fs = Math.max(13, 16 * k), tx = touch ? 74 : pad; rows.forEach((f, i) => { const y = pad + 14 * k + i * fs * 1.5; this.T(`${rank.indexOf(f) + 1}`, tx, y, fs, 'rgba(245,248,250,.7)', 'left', 600, MONO); this.T(f === me ? 'You' : f.name, tx + fs * 1.3, y, fs, f.color, 'left', 700); this.T(String(f.kills), tx + fs * 7, y, fs, INK, 'right', 700, MONO); }); void mine;
    this.feed.forEach((f, i) => { g.globalAlpha = Math.min(1, (5 - f.t) * 1.5) * (f.mine ? 1 : 0.7); const s = Math.max(12, 14 * k), y = pad + 14 * k + i * s * 1.6, r = W - pad - (touch ? 56 : 0), a = this.T(f.to, r, y, s, f.c2, 'right', 700), m = f.by ? ' got ' : ' crashed', b = this.T(m, r - a * (f.by ? 1 : 0), y, s, INK, 'right', 500); if (f.by) this.T(f.by, r - a - b, y, s, f.c1, 'right', 700); g.globalAlpha = 1; });
    const B = this.big; if (B.t < B.life) { const u = Math.min(1, B.t / 0.1); g.globalAlpha = Math.min(1, (B.life - B.t) * 5); g.save(); g.translate(cx, H * 0.27); g.scale(1.25 - 0.25 * u, 1.25 - 0.25 * u); this.T(B.text, 0, 0, 40 * Math.max(0.68, k), B.color, 'center'); if (B.sub) this.T(B.sub, 0, 28 * Math.max(0.75, k), 18 * Math.max(0.75, k), INK, 'center', 500); g.restore(); g.globalAlpha = 1; }
    if (G.wait > 0) { const n = Math.ceil(G.wait - 0.2); if (n > 0) this.T(String(Math.min(3, n)), cx, H * 0.36, 96 * k, AMBER, 'center'); }
    void TIME; void GUN;
  }
}
