import * as THREE from 'three';

/** A name that floats over a drone or an airplane. */
export function nameTag(name: string, color: string) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 96; const g = c.getContext('2d')!; g.font = '700 44px "Space Grotesk", system-ui, sans-serif'; g.textAlign = 'center'; const w = Math.min(372, g.measureText(name).width + 48);
  g.fillStyle = 'rgba(4,10,16,.8)'; g.beginPath(); g.roundRect(192 - w / 2, 4, w, 62, 16); g.fill(); g.strokeStyle = g.fillStyle = color; g.lineWidth = 4; g.stroke(); g.beginPath(); g.moveTo(176, 70); g.lineTo(208, 70); g.lineTo(192, 92); g.fill(); g.fillStyle = '#fff'; g.fillText(name, 192, 51, 350);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, toneMapped: false })); tag.center.set(0.5, 0); tag.renderOrder = 11; tag.visible = false; return tag;
}
