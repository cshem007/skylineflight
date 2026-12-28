import * as THREE from 'three';
import { Panel, C, MONO } from './panel';

// A slim standing screen: at a room's door (what you do in there), and by the stairs and the elevator (what is on which floor).
export interface KioskText { head: string; title: string; lines: string[]; foot?: string; }

export class Kiosk {
  group = new THREE.Group(); private p = new Panel(640, 860); private last = '';
  /** yaw: the way the screen looks. */
  constructor(x: number, y: number, z: number, yaw: number) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x2a333d, metalness: 0.6, roughness: 0.45 }), box = (w: number, h: number, d: number, py: number, pz = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal); m.position.set(0, py, pz); this.group.add(m); return m; };
    box(0.34, 0.02, 0.26, 0.01); box(0.05, 0.95, 0.03, 0.48, -0.03);
    const head = new THREE.Group(); head.position.y = 1.25; head.rotation.x = -0.14; this.group.add(head);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.61, 0.025), metal); back.position.z = -0.015; head.add(back, this.p.mesh(0.43));
    this.group.position.set(x, y, z); this.group.rotation.y = yaw;
  }
  show(t: KioskText) {
    const k = JSON.stringify(t); if (k === this.last) return; this.last = k;
    const p = this.p, g = p.g; p.begin(); g.fillStyle = C.bg; g.fillRect(0, 0, 640, 860); g.strokeStyle = C.line; g.lineWidth = 8; g.strokeRect(4, 4, 632, 852);
    p.text(t.head, 44, 92, 40, C.cyan, 'left', 700, MONO); let y = p.para(t.title, 44, 176, 552, 62, C.ink, 1.15) + 26;
    for (const l of t.lines) y = p.para(l, 44, y, 552, 38, '#c8d6e2') + 14;
    if (t.foot) p.para(t.foot, 44, 800, 552, 34, C.amber); p.end();
  }
}
