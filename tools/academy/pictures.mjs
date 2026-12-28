// Photos of the missions for the screens of the game, taken in the game itself.
//   npx vite --port 5199 &   then   node tools/academy/pictures.mjs [id ...]
// Writes public/academy/look/<mission>.webp and rings-<room>.webp. Take them again when a room or a mission changes its look.
import { createRequire } from 'node:module'; import { mkdirSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright'), out = fileURLToPath(new URL('../../public/academy/look/', import.meta.url)), only = process.argv.slice(2); mkdirSync(out, { recursive: true });
// id: [room, mission, camera (right of the drone, up, behind it), what it looks at (ahead of the drone, up), field of view, where the drone hangs (ring or point 0 .. 1 along the course, or [x, y above floor, z])]
const V = {
  lasers: ['room2', 'lasers', [0.5, 0.35, 1.3], [1.6, 0.1], 62, 0.08], trivia: ['room3', 'trivia', [0.35, 0.3, 1.2], [2, 0.05], 62, 0.0], rescue: ['room4', 'rescue', [0.4, 0.3, 1.0], [2, -0.5], 60, 0.16],
  learn: ['room1', 'learn', [0.1, 0.12, 0.95], [2, -0.05], 58, 0.12], shot: ['art', 'shot', [0.5, 0.3, 1.1], [1.5, 0.0], 62, 0.0], delivery: ['glass', 'delivery', [0.6, 0.3, 1.2], [2, 0], 64, 0.1],
  sort: ['room6', 'sort', [0.5, 0.5, 1.0], [1, -0.4], 60, 0.1], build: ['room4', 'build', [0.6, 0.4, 1.1], [1, -0.4], 60, 0.1],
  ...Object.fromEntries(['room6', 'rings', 'room1', 'room2', 'room3', 'room4', 'art', 'glass'].map(r => [`rings-${r}`, [r, 'rings', [0.28, 0.28, 1.05], [2, 0.0], 66, 0.02]]))
};
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ids = Object.keys(V).concat('bench', 'code').filter(i => !only.length || only.includes(i));
await Promise.all([0, 1, 2].map(async w => { for (let i = w; i < ids.length; i += 3) {
  const id = ids[i], p = await b.newPage({ viewport: { width: 1040, height: 600 } }); p.on('pageerror', e => console.log(id, e.message));
  await p.addInitScript(() => { Math.random = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7); });
  await p.goto('http://localhost:5199/academy.html'); await p.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 110000 }); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  const seat = id === 'bench' ? [-7.35, 0, 4.45, 0] : id === 'code' ? [-13.6, 3.57, 0.35, 0] : null;
  if (seat) { await p.evaluate(q => { const a = __academy; a.walker.place(new a.THREE.Vector3(q[0], q[1], q[2]), q[3]); }, seat); await p.waitForTimeout(400); await p.keyboard.press('KeyE'); await p.waitForTimeout(3500); }
  else await p.evaluate(async v => { const a = __academy, pr = a.profile(); pr.pick[v[0]] = v[1]; await a.enterFly(v[0]); }, V[id]);
  await p.waitForTimeout(700);
  const url = await p.evaluate(([v, id]) => {
    { const a = __academy; a.scene.traverse(o => { if (o.userData.big || o === a.avatar?.root || o === a.avatar?.bag) o.visible = false; }); }
    const a = __academy, T = a.THREE, c = new T.PerspectiveCamera(60, 1040 / 600, 0.03, 300), up = new T.Vector3(0, 1, 0);
    if (id === 'bench') { let g = null; a.scene.traverse(o => { if (!g && o.userData.bench) g = o; }); const q = g; const at = q.localToWorld(new T.Vector3(0.32, 0.55, 0.5)), to = q.localToWorld(new T.Vector3(0, 0.02, -0.04)); c.position.copy(at); c.lookAt(to); c.fov = 46; }
    else if (id === 'code') { c.position.set(-13.25, 3.57 + 1.35, 0.62); c.lookAt(-13.62, 3.57 + 0.98, -0.5); c.fov = 52; }
    else {
      const s = a.manifest.spaces.find(s => s.id === v[0]), fy = a.manifest.floors.find(f => f.id === s.floor).y, yaw = a.fm.heading ? s.pad.yaw : 0, f = new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new T.Vector3(-f.z, 0, f.x), d = a.drone;
      const at = new T.Vector3(s.pad.x, fy + 1.15, s.pad.z).addScaledVector(f, v[5] * 6); const goal = a.mission?.target?.(); if (goal && v[1] === 'rings') at.y = goal.y - 0.12;
      d.visible = true; d.position.copy(at); d.rotation.set(-0.16, yaw, 0.08, 'YXZ'); d.scale.setScalar(1.6);
      c.position.copy(at).addScaledVector(r, v[2][0]).addScaledVector(up, v[2][1]).addScaledVector(f, -v[2][2] * 0.62); const to = at.clone().addScaledVector(f, v[3][0]); to.y += v[3][1]; c.lookAt(to); c.fov = v[4];
      if (v[1] === 'rescue') { const l = new T.Object3D(); l.position.copy(at); l.lookAt(to); a.dark.lamp({ position: at, getWorldDirection: q => q.copy(f).add(new T.Vector3(0, -0.18, 0)).normalize() }); }
    }
    c.updateProjectionMatrix(); c.updateMatrixWorld(true); a.renderer.render(a.scene, c); const o = document.createElement('canvas'), g = o.getContext('2d'); o.width = 1040; o.height = 600; if (id === 'rescue') g.filter = 'brightness(1.7)'; g.drawImage(a.renderer.domElement, 0, 0, 1040, 600); return o.toDataURL('image/webp', 0.82);
  }, [V[id], id]);
  writeFileSync(`${out}${id}.webp`, Buffer.from(url.split(',')[1], 'base64')); console.log(id, Math.round(url.length * 0.75 / 1024), 'KB'); await p.close();
} })); await b.close();
