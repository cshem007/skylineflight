import * as THREE from 'three';
import { Panel } from './panel';
import { phone } from '../headset';
import { cover, picture } from '../look/pictures';
import { T, UI } from '../look/theme';
import type { Kind } from '../missions/room';

// A slim standing screen: at a room's door (a photo of what you do in there), and by the elevator (which rooms are on which floor).
export type KioskText = { kind: Kind; room: string; title: string; name: string; goal: string; best: string | null } | { here: number; floors: { id: number; rooms: string[] }[] };

const W = 640, H = 860;
export class Kiosk {
  group = new THREE.Group(); private p = new Panel(W, H); private last = '';
  /** yaw: the way the screen looks. */
  constructor(x: number, y: number, z: number, yaw: number, readonly floor = 0) {
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e25, metalness: 0.5, roughness: 0.4 }), steel = new THREE.MeshStandardMaterial({ color: 0xc4c8ce, metalness: 0.8, roughness: 0.35 }), part = (g: THREE.BufferGeometry, m: THREE.Material, py: number, pz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(0, py, pz); this.group.add(o); return o; };
    part(new THREE.CylinderGeometry(0.17, 0.18, 0.018, 32), steel, 0.009); part(new THREE.CylinderGeometry(0.022, 0.022, 1.02, 16), steel, 0.52, -0.03);
    const head = new THREE.Group(); head.position.y = 1.27; head.rotation.x = -0.12; this.group.add(head);
    const s = new THREE.Shape(), a = 0.24, b = 0.315, r = 0.028; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2, false); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 6 }), dark); body.position.z = -0.0255; const face = this.p.mesh(0.45); face.position.z = 0.0005; head.add(body, face);
    this.group.position.set(x, y, z); this.group.rotation.y = yaw;
  }
  show(t: KioskText) {
    const img = 'kind' in t ? picture(t.kind, t.room) : null, k = JSON.stringify(t) + !!img; if (k === this.last) return; this.last = k;
    const p = this.p, g = p.g, X = (s: string, x: number, y: number, size: number, color = '#fff', weight = 700, max = W - 80, align: CanvasTextAlign = 'left') => { do g.font = `${weight} ${size}px ${UI}`; while (g.measureText(s).width > max && --size > 20); g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); }; p.begin(); g.fillStyle = T.ink; g.fillRect(0, 0, W, H);
    if ('kind' in t) {
      cover(g, img, 0, 0, W, 430); const f = g.createLinearGradient(0, 230, 0, 432); f.addColorStop(0, 'rgba(20,22,27,0)'); f.addColorStop(1, T.ink); g.fillStyle = f; g.fillRect(0, 230, W, 202);
      const w = (g.font = `700 52px ${UI}`, g.measureText(t.title).width) + 44; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(28, 28, w, 80, 14); g.fill(); X(t.title, 50, 86, 52, T.ink);
      X(t.name, 40, 474, 66); let y = p.para(t.goal, 40, 536, W - 80, 38, '#dfe3e9', 1.28);
      X(t.best ? `Your best: ${t.best}` : 'Not flown yet', 40, Math.max(y + 16, 690), 34, T.dim, 500);
      g.fillStyle = T.hot; g.fillRect(0, H - 128, W, 128); X(phone ? 'Go in and tap Start' : 'Go in and press', 40, H - 48, 44, T.ink, 700, phone ? 560 : 380); if (!phone) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(W - 164, H - 104, 124, 80, 14); g.fill(); X('F', W - 102, H - 46, 54, T.ink, 700, 90, 'center'); }
    } else {
      X('Elevator', 40, 100, 66); let y = 150;
      for (const f of t.floors) { const on = f.id === t.here, rows = Math.ceil(f.rooms.length / 2), h = 128 + rows * 56; g.fillStyle = on ? '#fff' : T.ink2; g.beginPath(); g.roundRect(28, y, W - 56, h, 20); g.fill(); X(String(f.id), 56, y + 88, 84, on ? T.hot : '#fff'); X(on ? 'You are here' : `Floor ${f.id}`, 130, y + 72, 40, on ? T.ink : '#fff'); f.rooms.forEach((r, i) => X(r, 58 + (i % 2) * 270, y + 144 + Math.floor(i / 2) * 56, 36, on ? T.ink : '#dfe3e9', 500, 256)); y += h + 18; }
      X('Stairs are next to the elevator', 40, H - 36, 32, T.dim, 500);
    }
    p.end();
  }
}
