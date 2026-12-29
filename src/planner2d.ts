import { isTouch } from './touch';
import qrcode from 'qrcode-generator';
import { planLink, planToFile, planFromText, type Plan, type PlanWp } from './plan';

export interface PlannerHost {
  heightGrid(): { x0: number; z0: number; w: number; h: number; cell: number; data: Float32Array };
  groundAt(x: number, z: number): number;
  home: { x: number; z: number };
  getPlan(): PlanWp[];
  setPlan(w: PlanWp[]): void;
  defaultSpeed(): number;
  worldId(): string;
  extra(): { drone: number; mission: number };
}
export const ACTIONS = ['Fly through', 'Hover 3 s', 'Photo', 'Start video', 'Gate'];
export const ALT_MAX = 120;

const CSS = `
#fp{position:fixed;inset:0;z-index:30;display:none;background:#05090d;color:#e8f0f6;font:500 15px "Space Grotesk",system-ui,sans-serif}
#fp.on{display:flex}
#fp .map{flex:1;position:relative;min-width:0}
#fp canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none}
#fp aside{width:400px;max-width:46vw;background:#0a1219;border-left:1px solid #17303f;display:flex;flex-direction:column;min-height:0}
#fp h2{margin:0;padding:16px 18px 4px;font:700 18px "JetBrains Mono",monospace;color:#3fd0ff;letter-spacing:1px}
#fp .sub{padding:0 18px 12px;color:#8fa3b5;font-size:13px}
#fp .list{flex:1;overflow:auto;padding:0 12px}
#fp .row{display:grid;grid-template-columns:30px 1fr 1fr 1.5fr 30px;gap:6px;align-items:center;padding:8px 6px;border-radius:10px;border:1px solid transparent}
#fp .row.sel{background:#0e2433;border-color:#3fd0ff}
#fp .row b{width:26px;height:26px;border-radius:50%;background:#ffb020;color:#04121a;display:grid;place-items:center;font:700 13px "JetBrains Mono",monospace}
#fp .row.sel b{background:#3fd0ff}
#fp input,#fp select{width:100%;box-sizing:border-box;background:#0d1b26;border:1px solid #1d3a4c;color:#e8f0f6;border-radius:8px;padding:7px 6px;font:inherit}
#fp .row small{display:block;color:#6e8496;font-size:11px;margin-bottom:2px}
#fp .row button{background:none;border:0;color:#ff7a70;font-size:18px;cursor:pointer}
#fp .btns{padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;border-top:1px solid #17303f}
#fp .btns button,#fp .btns label{padding:11px 8px;border-radius:10px;border:1px solid #1d3a4c;background:#0d1b26;color:#e8f0f6;font:600 14px "Space Grotesk",system-ui,sans-serif;cursor:pointer;text-align:center}
#fp .btns .go{grid-column:1/3;background:#3fd0ff;color:#04131c;border-color:#3fd0ff;font-size:16px}
#fp .btns .danger{color:#ff7a70}
#fp .hint{position:absolute;left:14px;bottom:12px;padding:8px 12px;border-radius:10px;background:rgba(5,9,13,.8);border:1px solid #17303f;color:#9fb2c2;font-size:13px;max-width:70%}
#fp .stat{position:absolute;right:12px;top:12px;padding:8px 12px;border-radius:10px;background:rgba(5,9,13,.8);border:1px solid #17303f;font:600 13px "JetBrains Mono",monospace;color:#ffb020}
#fp .link{padding:0 12px 10px;display:none}
#fp .link.on{display:block}
#fp .link input{font-size:12px}
#fp .qr{margin-top:8px;text-align:center;font-size:12px}#fp .qr canvas{width:100%;max-width:260px;image-rendering:pixelated;background:#fff;border-radius:6px}
#fp .toast{position:absolute;left:50%;top:14px;transform:translateX(-50%);background:#0e2433;border:1px solid #3fd0ff;padding:9px 16px;border-radius:10px;opacity:0;transition:opacity .25s;pointer-events:none}
#fp .toast.on{opacity:1}
@media(max-width:800px){#fp{flex-direction:column}#fp aside{width:auto;max-width:none;height:46%;border-left:0;border-top:1px solid #17303f}}
`;

/** Flat top-down route planner for the laptop. Edits the same route the VR panel uses. */
export class FlatPlanner {
  private el = document.createElement('div');
  private cv!: HTMLCanvasElement; private g!: CanvasRenderingContext2D;
  private bg = document.createElement('canvas');
  private list!: HTMLElement; private linkBox!: HTMLElement; private linkIn!: HTMLInputElement; private stat!: HTMLElement; private toastEl!: HTMLElement;
  private wps: PlanWp[] = []; private sel = -1;
  private k = 1; private ox = 0; private oz = 0;            // px per metre, view centre (metres)
  private drag: { mode: 'pan' | 'pin'; i: number; sx: number; sy: number; ox: number; oz: number; moved: boolean } | null = null;
  private undo: string[] = [];
  open = false;
  onClose: () => void = () => {};

  constructor(private host: PlannerHost) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el.id = 'fp';
    this.el.innerHTML = `<div class="map"><canvas></canvas><div class="stat"></div><div class="hint">${isTouch ? '<b>Tap</b> to add a point · <b>drag</b> a pin to move it · <b>two fingers</b> zoom' : '<b>Click</b> the map to add a waypoint · <b>drag</b> a pin to move it · <b>drag</b> empty ground to pan · <b>scroll</b> to zoom · <b>Del</b> removes · <b>Ctrl Z</b> undo'}</div><div class="toast"></div></div>
<aside><h2>Route map</h2><div class="sub">Pick the mission My route to fly it. To fly it on the Quest, open the link or QR code there.</div>
<div class="list"></div><div class="link"><input readonly><div class="qr"></div></div>
<div class="btns"><button data-a="link">Share link</button><button data-a="save">Save file</button><label>Load file<input type="file" accept=".json,.skyplan,application/json" hidden></label><button data-a="undo">Undo</button><button data-a="clear" class="danger">Clear</button><button data-a="paste">Paste link</button><button data-a="done" class="go">Done</button></div></aside>`;
    document.body.appendChild(this.el);
    this.cv = this.el.querySelector('canvas')!; this.g = this.cv.getContext('2d')!;
    this.list = this.el.querySelector('.list')!; this.linkBox = this.el.querySelector('.link')!; this.linkIn = this.linkBox.querySelector('input')!;
    this.stat = this.el.querySelector('.stat')!; this.toastEl = this.el.querySelector('.toast')!;
    this.buildBackdrop();
    this.el.querySelector('.btns')!.addEventListener('click', e => { const a = (e.target as HTMLElement).closest('button')?.dataset.a; if (a) this.action(a); });
    this.el.querySelector<HTMLInputElement>('input[type=file]')!.addEventListener('change', async e => {
      const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; const p = planFromText(await f.text()); (e.target as HTMLInputElement).value = '';
      p ? this.load(p) : this.toast('That file is not an Upsyfly flight plan');
    });
    const c = this.cv;
    c.addEventListener('pointerdown', e => this.down(e)); c.addEventListener('pointermove', e => this.move(e)); c.addEventListener('pointerup', e => this.up(e)); c.addEventListener('pointercancel', e => { this.fingers.delete(e.pointerId); this.drag = null; });
    c.addEventListener('wheel', e => { e.preventDefault(); const f = Math.exp(-e.deltaY * 0.0015), [mx, mz] = this.toWorld(e.offsetX, e.offsetY); this.k = Math.min(8, Math.max(0.2, this.k * f)); const [nx, nz] = this.toWorld(e.offsetX, e.offsetY); this.ox += mx - nx; this.oz += mz - nz; this.draw(); }, { passive: false });
    addEventListener('keydown', e => {
      if (!this.open) return; const t = e.target as HTMLElement;
      if (e.key === 'Escape') { this.close(); return; }
      if (t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel >= 0) { this.push(); this.wps.splice(this.sel, 1); this.sel = Math.min(this.sel, this.wps.length - 1); this.changed(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.doUndo(); }
    });
    addEventListener('resize', () => { if (this.open) this.fit(); });
  }

  private buildBackdrop() {
    const { w, h, data } = this.host.heightGrid(); this.bg.width = w; this.bg.height = h;
    const gx = this.bg.getContext('2d')!, im = gx.createImageData(w, h);
    let low = Infinity; for (const v of data) if (!Number.isNaN(v) && v < low) low = v; if (!isFinite(low)) low = 0;
    for (let i = 0; i < data.length; i++) {
      const v = data[i], o = i * 4; let r = 0, g = 0, b = 0;
      if (Number.isNaN(v)) { r = g = b = 4; }
      else { const t = Math.min(1, Math.max(0, (v - low) / 90)); if (v - low < 1.5) { r = 38; g = 46; b = 54; } else { r = 58 + 150 * t; g = 76 + 140 * t; b = 92 + 130 * t; } }
      im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = b; im.data[o + 3] = 255;
    }
    gx.putImageData(im, 0, 0);
  }

  private fit() {
    const r = this.cv.parentElement!.getBoundingClientRect(); this.cv.width = r.width * devicePixelRatio; this.cv.height = r.height * devicePixelRatio;
    this.draw();
  }
  private toWorld(px: number, py: number): [number, number] { const d = devicePixelRatio, W = this.cv.width / d, H = this.cv.height / d; return [this.ox + (px - W / 2) / this.k, this.oz + (py - H / 2) / this.k]; }
  private toScreen(x: number, z: number): [number, number] { const d = devicePixelRatio, W = this.cv.width / d, H = this.cv.height / d; return [(x - this.ox) * this.k + W / 2, (z - this.oz) * this.k + H / 2]; }

  show() {
    this.wps = this.host.getPlan().map(w => ({ ...w })); this.sel = this.wps.length ? 0 : -1; this.undo = [];
    const { x0, z0, w, h, cell } = this.host.heightGrid(); this.ox = x0 + w * cell / 2; this.oz = z0 + h * cell / 2;
    this.el.classList.add('on'); this.open = true; this.linkBox.classList.remove('on');
    this.fit(); const r = this.cv.getBoundingClientRect(); this.k = Math.min(r.width / (w * cell), r.height / (h * cell)) * 0.95; this.renderList(); this.draw();
  }
  /** The city map and its bounds, for the VR panel. */
  get homePoint() { return this.host.home; }
  extent() { const g = this.host.heightGrid(); return { x: g.x0, z: g.z0, w: g.w * g.cell, h: g.h * g.cell }; }
  paint(g: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number) { const e = this.extent(); g.drawImage(this.bg, X(e.x), Z(e.z), X(e.x + e.w) - X(e.x), Z(e.z + e.h) - Z(e.z)); }
  /** Small picture of the city and route for the home screen; returns a one-line summary. */
  thumb(cv: HTMLCanvasElement, wps: PlanWp[]) {
    const g = cv.getContext('2d')!, W = cv.width, H = cv.height, hg = this.host.heightGrid(), pts = [this.host.home, ...wps, this.host.home];
    const xs = pts.map(p => p.x), zs = pts.map(p => p.z), k = Math.min(2.2, W / (Math.max(...xs) - Math.min(...xs) + 160), H / (Math.max(...zs) - Math.min(...zs) + 160));
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cz = (Math.max(...zs) + Math.min(...zs)) / 2, X = (x: number) => (x - cx) * k + W / 2, Z = (z: number) => (z - cz) * k + H / 2;
    g.fillStyle = '#05090d'; g.fillRect(0, 0, W, H); g.drawImage(this.bg, X(hg.x0), Z(hg.z0), hg.w * hg.cell * k, hg.h * hg.cell * k);
    if (wps.length) { g.strokeStyle = '#ffb020'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z))); g.stroke(); }
    pts.slice(0, -1).forEach((p, i) => { g.fillStyle = i ? '#ffb020' : '#5be38c'; g.beginPath(); g.arc(X(p.x), Z(p.z), 11, 0, 7); g.fill(); });
    let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return wps.length ? `${wps.length} waypoint${wps.length > 1 ? 's' : ''}, ${Math.round(d)} m` : 'No route yet';
  }
  close() { if (!this.open) return; this.open = false; this.el.classList.remove('on'); this.onClose(); }

  private push() { this.undo.push(JSON.stringify(this.wps)); if (this.undo.length > 60) this.undo.shift(); }
  private doUndo() { const s = this.undo.pop(); if (!s) return; this.wps = JSON.parse(s); this.sel = Math.min(this.sel, this.wps.length - 1); this.changed(); }
  private changed(commit = true) { if (commit) this.host.setPlan(this.wps); this.renderList(); this.draw(); }
  private drawQr(text: string) {
    const box = this.linkBox.querySelector('.qr') as HTMLElement; box.textContent = '';
    try {
      const q = qrcode(0, 'L'); q.addData(text); q.make();
      const n = q.getModuleCount(), px = 6, m = 4, c = document.createElement('canvas'); c.width = c.height = (n + 2 * m) * px;
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + m) * px, (y + m) * px, px, px);
      box.appendChild(c); box.appendChild(document.createElement('div')).textContent = 'Scan with the Quest camera (passthrough) or your phone, then open the link';
    } catch { box.textContent = 'Route too long for a QR code. Use Save file or the link.'; }
  }
  private toast(t: string) { this.toastEl.textContent = t; this.toastEl.classList.add('on'); setTimeout(() => this.toastEl.classList.remove('on'), 2400); }
  private plan(): Plan { const e = this.host.extra(); return { v: 1, world: this.host.worldId(), drone: e.drone, mission: e.mission, wps: this.wps }; }
  private load(p: Plan) {
    if (p.world !== this.host.worldId()) this.toast(`This plan was made for world “${p.world}”`);
    this.push(); this.wps = p.wps.map(w => ({ ...w })); this.sel = this.wps.length ? 0 : -1; this.changed(); if (p.wps.length) this.toast(`${p.wps.length} waypoints loaded`);
  }
  private async action(a: string) {
    if (a === 'done') this.close();
    else if (a === 'undo') this.doUndo();
    else if (a === 'clear') { if (this.wps.length) { this.push(); this.wps = []; this.sel = -1; this.changed(); } }
    else if (a === 'link') {
      const l = planLink(this.plan()); this.linkIn.value = l; this.linkBox.classList.add('on'); this.linkIn.select(); this.drawQr(l);
      try { await navigator.clipboard.writeText(l); this.toast('Link copied · send it to the Quest and open it there'); } catch { this.toast('Select the link below and copy it'); }
    } else if (a === 'save') {
      const url = URL.createObjectURL(planToFile(this.plan())), an = document.createElement('a'); an.href = url; an.download = 'route.skyplan.json'; an.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } else if (a === 'paste') {
      let t = ''; try { t = await navigator.clipboard.readText(); } catch { t = prompt('Paste a plan link or code') ?? ''; }
      const p = planFromText(t); p ? this.load(p) : this.toast('No flight plan found in the clipboard');
    }
  }

  private newWp(x: number, z: number): PlanWp {
    const g = this.host.groundAt(x, z), gnd = Number.isNaN(g) ? 0 : Math.max(0, g), prev = this.wps[this.sel] ?? this.wps[this.wps.length - 1];
    return { x: Math.round(x), z: Math.round(z), alt: Math.min(ALT_MAX, Math.max(15, Math.ceil((gnd + 10) / 5) * 5)), spd: prev?.spd ?? this.host.defaultSpeed(), act: 0 };
  }
  private pinAt(px: number, py: number) {
    for (let i = this.wps.length - 1; i >= 0; i--) { const [sx, sy] = this.toScreen(this.wps[i].x, this.wps[i].z); if (Math.hypot(sx - px, sy - py) < (isTouch ? 24 : 16)) return i; }
    return -1;
  }
  private fingers = new Map<number, [number, number]>();
  private down(e: PointerEvent) {
    this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (this.fingers.size > 1) { if (this.drag?.mode === 'pin') { const d = this.drag; if (d.moved) this.changed(); else this.undo.pop(); } this.drag = null; this.cv.setPointerCapture(e.pointerId); return; }      // second finger: zoom, not a new point
    this.cv.setPointerCapture(e.pointerId); const i = this.pinAt(e.offsetX, e.offsetY);
    if (i >= 0) { this.sel = i; this.drag = { mode: 'pin', i, sx: e.offsetX, sy: e.offsetY, ox: 0, oz: 0, moved: false }; this.push(); this.renderList(); this.draw(); }
    else this.drag = { mode: 'pan', i: -1, sx: e.offsetX, sy: e.offsetY, ox: this.ox, oz: this.oz, moved: false };
  }
  private move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (f && this.fingers.size === 2) {
      const o = [...this.fingers].find(([id]) => id !== e.pointerId)![1], c0 = [(f[0] + o[0]) / 2, (f[1] + o[1]) / 2], [wx, wz] = this.toWorld(c0[0], c0[1]), d0 = Math.hypot(f[0] - o[0], f[1] - o[1]), d1 = Math.hypot(e.offsetX - o[0], e.offsetY - o[1]);
      this.k = Math.min(8, Math.max(0.2, this.k * d1 / Math.max(20, d0))); const [nx, nz] = this.toWorld((e.offsetX + o[0]) / 2, (e.offsetY + o[1]) / 2); this.ox += wx - nx; this.oz += wz - nz; this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]); this.draw(); return;
    }
    if (f) this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
    const d = this.drag; if (!d) return;
    if (Math.hypot(e.offsetX - d.sx, e.offsetY - d.sy) > (isTouch ? 9 : 4)) d.moved = true; if (!d.moved) return;
    if (d.mode === 'pan') { this.ox = d.ox - (e.offsetX - d.sx) / this.k; this.oz = d.oz - (e.offsetY - d.sy) / this.k; }
    else { const [x, z] = this.toWorld(e.offsetX, e.offsetY), w = this.wps[d.i]; w.x = Math.round(x); w.z = Math.round(z); }
    this.draw();
  }
  private up(e: PointerEvent) {
    this.fingers.delete(e.pointerId);
    const d = this.drag; this.drag = null; if (!d) return;
    if (d.mode === 'pin') { if (d.moved) this.changed(); else this.undo.pop(); return; }
    if (!d.moved) {   // a click on empty ground adds a waypoint (after the selected one)
      const [x, z] = this.toWorld(e.offsetX, e.offsetY), g = this.host.groundAt(x, z);
      if (Number.isNaN(g)) { this.toast('Outside the flight area'); return; }
      this.push(); const nw = this.newWp(x, z), at = this.sel >= 0 && this.sel < this.wps.length - 1 ? this.sel + 1 : this.wps.length;
      this.wps.splice(at, 0, nw); this.sel = at; this.changed();
    }
  }

  private renderList() {
    this.list.innerHTML = this.wps.map((w, i) => `<div class="row${i === this.sel ? ' sel' : ''}" data-i="${i}"><b>${i + 1}</b>
<div><small>height m</small><input type="number" min="5" max="${ALT_MAX}" value="${Math.round(w.alt)}" data-f="alt"></div>
<div><small>speed m/s</small><input type="number" min="1" max="30" step="0.5" value="${w.spd}" data-f="spd"></div>
<div><small>action</small><select data-f="act">${ACTIONS.map((a, k) => `<option value="${k}"${k === w.act ? ' selected' : ''}>${a}</option>`).join('')}</select></div>
<button data-del title="Delete">✕</button></div>`).join('') || '<div style="padding:18px;color:#8fa3b5">No waypoints yet. ' + (isTouch ? 'Tap' : 'Click') + ' the map to add one.</div>';
    this.list.querySelectorAll<HTMLElement>('.row').forEach(r => {
      const i = +r.dataset.i!;
      r.addEventListener('click', ev => { const t = ev.target as HTMLElement; if (t.closest('[data-del]')) { this.push(); this.wps.splice(i, 1); this.sel = Math.min(this.sel, this.wps.length - 1); this.changed(); return; } if (this.sel !== i) { this.sel = i; this.list.querySelectorAll('.row').forEach((x, k) => x.classList.toggle('sel', k === i)); this.draw(); } });
      r.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-f]').forEach(inp => inp.addEventListener('change', () => {
        this.push(); const f = inp.dataset.f as 'alt' | 'spd' | 'act', w = this.wps[i]; let v = +inp.value; if (!Number.isFinite(v)) return;
        if (f === 'alt') v = Math.min(ALT_MAX, Math.max(5, Math.round(v))); if (f === 'spd') v = Math.min(30, Math.max(1, v)); (w as unknown as Record<string, number>)[f] = v; this.changed();
      }));
    });
    this.list.querySelector('.row.sel')?.scrollIntoView({ block: 'nearest' });
  }

  private draw() {
    const g = this.g, d = devicePixelRatio, W = this.cv.width / d, H = this.cv.height / d, hg = this.host.heightGrid();
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#05090d'; g.fillRect(0, 0, W, H);
    const [x0, y0] = this.toScreen(hg.x0, hg.z0); g.imageSmoothingEnabled = this.k < 2; g.drawImage(this.bg, x0, y0, hg.w * hg.cell * this.k, hg.h * hg.cell * this.k);
    g.strokeStyle = 'rgba(255,90,70,.7)'; g.lineWidth = 2; g.strokeRect(x0, y0, hg.w * hg.cell * this.k, hg.h * hg.cell * this.k);
    // route
    const hm = this.toScreen(this.host.home.x, this.host.home.z), pts = [hm, ...this.wps.map(w => this.toScreen(w.x, w.z)), hm];
    if (this.wps.length) {
      g.strokeStyle = '#ffb020'; g.lineWidth = 3; g.setLineDash([10, 6]); g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); g.setLineDash([]);
      for (let i = 0; i < pts.length - 1; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1], a = Math.atan2(by - ay, bx - ax), mx = (ax + bx) / 2, my = (ay + by) / 2; g.save(); g.translate(mx, my); g.rotate(a); g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(7, 0); g.lineTo(-5, 6); g.lineTo(-5, -6); g.fill(); g.restore(); }
    }
    // home
    g.fillStyle = '#5be38c'; g.beginPath(); g.arc(hm[0], hm[1], 9, 0, 7); g.fill(); g.fillStyle = '#04121a'; g.font = '700 11px "JetBrains Mono",monospace'; g.textAlign = 'center'; g.fillText('H', hm[0], hm[1] + 4);
    this.wps.forEach((w, i) => {
      const [x, y] = this.toScreen(w.x, w.z), sel = i === this.sel, gnd = Math.max(0, this.host.groundAt(w.x, w.z) || 0), low = w.alt - gnd < 8;
      g.fillStyle = low ? '#ff5a4e' : sel ? '#3fd0ff' : '#ffb020'; g.beginPath(); g.arc(x, y, sel ? 15 : 13, 0, 7); g.fill();
      g.strokeStyle = '#04121a'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#04121a'; g.font = '700 14px "JetBrains Mono",monospace'; g.fillText(String(i + 1), x, y + 5);
      if (sel || this.k > 1.5) { g.fillStyle = '#e8f0f6'; g.font = '600 12px "JetBrains Mono",monospace'; g.fillText(`${Math.round(w.alt)} m`, x, y - 20); }
    });
    // stats
    let dist = 0, prev = { x: this.host.home.x, z: this.host.home.z, alt: 0 }, time = 0;
    this.wps.forEach(w => { const s = Math.hypot(w.x - prev.x, w.z - prev.z, w.alt - prev.alt); dist += s; time += s / Math.max(1, w.spd) + [0, 3, 2, 1, 0][w.act]; prev = w; });
    if (this.wps.length) dist += Math.hypot(prev.x - this.host.home.x, prev.z - this.host.home.z, prev.alt);
    this.stat.textContent = this.wps.length ? `${this.wps.length} WP · ${Math.round(dist)} m · ~${Math.floor(time / 60)}:${String(Math.round(time % 60)).padStart(2, '0')}` : 'No route';
  }
}
