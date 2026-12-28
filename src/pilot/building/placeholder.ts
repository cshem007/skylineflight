import * as THREE from 'three';
import { floorY, type Manifest, type Space, type Bounds } from './manifest';

// A stand-in school building generated from building.json: slabs, an outer shell with windows,
// room walls with door openings, stairs, railings, signs and ceiling lights. Boxes only, so it is
// light enough for Quest. Every mesh with userData.collide = true goes into the physics mesh.

const SHELL = 0.3, WALL = 0.2, SLAB = 0.3;

/* ---------- procedural textures (1 texture unit = 1 metre, see uvBox) ---------- */
function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeatM: number) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; t.repeat.set(1 / repeatM, 1 / repeatM); return t;
}
function noise(g: CanvasRenderingContext2D, s: number, amount: number, seed = 1) {
  let r = seed; const rnd = () => (r = (r * 1664525 + 1013904223) >>> 0) / 4294967296;
  const img = g.getImageData(0, 0, s, s), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * amount; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
}
const tiles = (base: string, line: string, n: number) => (g: CanvasRenderingContext2D, s: number) => {
  g.fillStyle = base; g.fillRect(0, 0, s, s); noise(g, s, 14, 7);
  g.strokeStyle = line; g.lineWidth = 2; const k = s / n;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * k, 0); g.lineTo(i * k, s); g.stroke(); g.beginPath(); g.moveTo(0, i * k); g.lineTo(s, i * k); g.stroke(); }
};
const plaster = (base: string) => (g: CanvasRenderingContext2D, s: number) => { g.fillStyle = base; g.fillRect(0, 0, s, s); noise(g, s, 10, 3); };
const carpet = (base: string) => (g: CanvasRenderingContext2D, s: number) => {
  g.fillStyle = base; g.fillRect(0, 0, s, s); noise(g, s, 26, 11);
  g.globalAlpha = 0.08; g.fillStyle = '#fff'; for (let i = 0; i < s; i += 16) g.fillRect(0, i, s, 2); g.globalAlpha = 1;
};

const mats = () => {
  const std = (map: THREE.Texture | null, color = 0xffffff, rough = 0.85) => new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: 0 });
  return {
    lobbyFloor: std(canvasTex(512, tiles('#c9c4b8', 'rgba(70,60,50,.35)', 4), 2.4), 0xffffff, 0.55),
    hallFloor: std(canvasTex(512, tiles('#b9c0c6', 'rgba(40,50,60,.35)', 4), 2), 0xffffff, 0.6),
    roomFloor: std(canvasTex(512, carpet('#3d5a7a'), 2)),
    ringsFloor: std(canvasTex(512, tiles('#2f3a44', 'rgba(255,176,32,.35)', 2), 2), 0xffffff, 0.7),
    wall: std(canvasTex(256, plaster('#e9e6df'), 3)),
    roomWall: std(canvasTex(256, plaster('#dfe7ee'), 3)),
    shell: std(canvasTex(256, plaster('#d4d0c8'), 3)),
    ceiling: std(canvasTex(256, tiles('#f2f2f0', 'rgba(0,0,0,.12)', 2), 1.2), 0xffffff, 0.95),
    stair: std(canvasTex(256, plaster('#a7a29a'), 1), 0xffffff, 0.7),
    rail: new THREE.MeshStandardMaterial({ color: 0x55606a, metalness: 0.7, roughness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0, depthWrite: false }),
    window: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfe4ff).multiplyScalar(1.1), toneMapped: false }),
    frame: new THREE.MeshStandardMaterial({ color: 0x2d3640, roughness: 0.5, metalness: 0.4 }),
    light: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    doorFrame: new THREE.MeshStandardMaterial({ color: 0x3fd0ff, roughness: 0.4, emissive: 0x0b3a4c }),
    grass: std(canvasTex(512, (g, s) => { g.fillStyle = '#4f7a3a'; g.fillRect(0, 0, s, s); noise(g, s, 40, 5); }, 4)),
    pad: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb020).multiplyScalar(1.3), toneMapped: false })
  };
};
export type PlaceholderMats = ReturnType<typeof mats>;

/** A box whose UVs are in metres, so textures tile at the same size on every wall. */
function uvBox(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // face order: +x, -x, +y, -y, +z, -z; 4 vertices each
  const size: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * size[f][0], uv.getY(i) * size[f][1]); }
  return g;
}

export function buildPlaceholder(m: Manifest) {
  const M = mats(), root = new THREE.Group(); root.name = 'placeholder-building';
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, collide = true, parent: THREE.Object3D = root) => {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.userData.collide = collide; o.matrixAutoUpdate = false; o.updateMatrix(); parent.add(o); return o;
  };
  /** Axis-aligned solid from min to max corner. */
  const solid = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material, collide = true) =>
    add(uvBox(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, collide);

  const [fx0, fz0, fx1, fz1] = m.footprint, top = m.roofY;
  const floors = [...m.floors].sort((a, b) => a.y - b.y);
  const ceilOf = (floorId: number) => { const y = floorY(m, floorId), up = floors.find(f => f.y > y + 0.01); return up ? up.y - SLAB : top; };

  /* outside: grass, sky colour comes from the scene */
  const grass = add(new THREE.PlaneGeometry(400, 400), M.grass, 0, -0.02, 0, false); grass.rotation.x = -Math.PI / 2; grass.updateMatrix();
  { const uv = grass.geometry.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 400, uv.getY(i) * 400); }

  /* slabs: ground, roof, and the floor of every space above ground */
  solid(fx0 - SHELL, -SLAB, fz0 - SHELL, fx1 + SHELL, 0, fz1 + SHELL, M.lobbyFloor);
  solid(fx0 - SHELL, top, fz0 - SHELL, fx1 + SHELL, top + SLAB, fz1 + SHELL, M.shell);
  const ceilingUnder = add(uvBox(fx1 - fx0, 0.02, fz1 - fz0), M.ceiling, (fx0 + fx1) / 2, top - 0.01, (fz0 + fz1) / 2, false); void ceilingUnder;
  for (const s of m.spaces) {
    const y = floorY(m, s.floor); if (y <= 0.01) continue;
    const [x0, z0, x1, z1] = s.bounds;
    const mat = s.kind === 'hall' ? M.hallFloor : s.mission === 'rings' ? M.ringsFloor : M.roomFloor;
    solid(x0, y - SLAB, z0, x1, y, z1, mat);
    add(uvBox(x1 - x0, 0.02, z1 - z0), M.ceiling, (x0 + x1) / 2, y - SLAB - 0.01, (z0 + z1) / 2, false);   // ceiling of the space below
  }
  // ground-floor spaces get their own floor finish over the base slab
  for (const s of m.spaces) if (floorY(m, s.floor) <= 0.01 && s.kind === 'room') { const [x0, z0, x1, z1] = s.bounds; solid(x0, 0, z0, x1, 0.01, z1, M.roomFloor, false); }

  /* outer shell with windows */
  const sideWindows = (axis: 'x' | 'z', at: number, from: number, to: number, out: number) => {
    for (const f of floors) {
      const y0 = f.y + 1.0, y1 = Math.min(ceilOf(f.id), f.y + 3.6) - 0.3; if (y1 - y0 < 0.6) continue;
      for (let p = from + 2.5; p + 2 < to - 1.5; p += 4) {
        const w = 2.4, c = p + w / 2;
        if (m.stairs.some(st => axis === 'x' ? (at === st.bounds[0] || at === st.bounds[2]) && c > st.bounds[1] - 1.5 && c < st.bounds[3] + 1.5 : false)) continue;
        const inset = out * 0.012;   // just inside the shell's inner face
        const geo = new THREE.PlaneGeometry(w, y1 - y0);
        const win = axis === 'z' ? add(geo, M.window, c, (y0 + y1) / 2, at - inset, false) : add(geo, M.window, at - inset, (y0 + y1) / 2, c, false);
        win.rotation.y = axis === 'z' ? (out > 0 ? Math.PI : 0) : (out > 0 ? -Math.PI / 2 : Math.PI / 2); win.updateMatrix();
        const fr = 0.06;
        if (axis === 'z') { solid(c - w / 2 - fr, y0 - fr, at - inset - out * 0.04 - 0.02, c + w / 2 + fr, y0, at - inset - out * 0.04 + 0.02, M.frame, false); }
        else { solid(at - inset - out * 0.04 - 0.02, y0 - fr, c - w / 2 - fr, at - inset - out * 0.04 + 0.02, y0, c + w / 2 + fr, M.frame, false); }
      }
    }
  };
  solid(fx0 - SHELL, 0, fz0 - SHELL, fx1 + SHELL, top, fz0, M.shell);            // north
  solid(fx0 - SHELL, 0, fz1, fx1 + SHELL, top, fz1 + SHELL, M.shell);            // south
  solid(fx0 - SHELL, 0, fz0, fx0, top, fz1, M.shell);                            // west
  solid(fx1, 0, fz0, fx1 + SHELL, top, fz1, M.shell);                            // east
  sideWindows('z', fz0, fx0, fx1, -1); sideWindows('z', fz1, fx0, fx1, 1);
  sideWindows('x', fx0, fz0, fz1, -1); sideWindows('x', fx1, fz0, fz1, 1);
  // main entrance on the south facade (closed glass doors, for looks)
  { const cx = (fx0 + fx1) / 2; solid(cx - 2.2, 0, fz1 - 0.05, cx + 2.2, 2.8, fz1 - 0.02, M.glass, false); solid(cx - 2.3, 2.8, fz1 - 0.1, cx + 2.3, 3.0, fz1, M.frame, false); solid(cx - 0.03, 0, fz1 - 0.1, cx + 0.03, 2.8, fz1, M.frame, false); }

  /* room walls: every room edge that is not on the outer shell; shared walls built once, door gaps cut */
  interface Seg { axis: 'x' | 'z'; at: number; a: number; b: number; y0: number; y1: number; doors: { c: number; w: number; h: number }[]; mat: THREE.Material; }
  const segs = new Map<string, Seg>();
  const onShell = (axis: 'x' | 'z', at: number) => axis === 'x' ? Math.abs(at - fx0) < 0.05 || Math.abs(at - fx1) < 0.05 : Math.abs(at - fz0) < 0.05 || Math.abs(at - fz1) < 0.05;
  for (const s of m.spaces) {
    if (s.kind !== 'room') continue;
    const [x0, z0, x1, z1] = s.bounds, y0 = floorY(m, s.floor), y1 = ceilOf(s.floor);
    const edges: [('x' | 'z'), number, number, number][] = [['z', z0, x0, x1], ['z', z1, x0, x1], ['x', x0, z0, z1], ['x', x1, z0, z1]];
    for (const [axis, at, a, b] of edges) {
      if (onShell(axis, at)) continue;
      const key = `${axis}:${at.toFixed(2)}:${a.toFixed(2)}:${b.toFixed(2)}:${y0}`;
      const seg = segs.get(key) ?? { axis, at, a, b, y0, y1, doors: [], mat: M.roomWall }; segs.set(key, seg);
      const d = s.door;
      if (d && (axis === 'z' ? Math.abs(d.z - at) < 0.3 : Math.abs(d.x - at) < 0.3)) seg.doors.push({ c: axis === 'z' ? d.x : d.z, w: d.width ?? 1.2, h: d.height ?? 2.3 });
    }
  }
  for (const s of segs.values()) {
    const cuts = [...s.doors].sort((p, q) => p.c - q.c); let p = s.a;
    const piece = (a: number, b: number, y0: number, y1: number, mat = s.mat) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      if (s.axis === 'z') solid(a, y0, s.at - WALL / 2, b, y1, s.at + WALL / 2, mat); else solid(s.at - WALL / 2, y0, a, s.at + WALL / 2, y1, b, mat);
    };
    for (const d of cuts) {
      piece(p, d.c - d.w / 2, s.y0, s.y1); piece(d.c - d.w / 2, d.c + d.w / 2, s.y0 + d.h, s.y1); p = d.c + d.w / 2;
      // glowing door frame so doors are easy to find (visual only)
      const f = 0.06, fr = (a: number, b: number, y0: number, y1: number) => s.axis === 'z' ? solid(a, y0, s.at - WALL / 2 - 0.02, b, y1, s.at + WALL / 2 + 0.02, M.doorFrame, false) : solid(s.at - WALL / 2 - 0.02, y0, a, s.at + WALL / 2 + 0.02, y1, b, M.doorFrame, false);
      fr(d.c - d.w / 2 - f, d.c - d.w / 2, s.y0, s.y0 + d.h); fr(d.c + d.w / 2, d.c + d.w / 2 + f, s.y0, s.y0 + d.h); fr(d.c - d.w / 2 - f, d.c + d.w / 2 + f, s.y0 + d.h, s.y0 + d.h + f);
    }
    piece(p, s.b, s.y0, s.y1);
  }

  /* stairs: solid steps down to the floor below (so the walker steps up them), a sloped parapet on the open side */
  for (const st of m.stairs) {
    const [x0, z0, x1, z1] = st.bounds, ya = floorY(m, st.from), yb = floorY(m, st.to), rise = yb - ya;
    const alongZ = st.up === 'north' || st.up === 'south', run = alongZ ? z1 - z0 : x1 - x0;
    const n = Math.max(2, Math.round(rise / 0.18)), riser = rise / n, tread = run / n;
    for (let i = 0; i < n; i++) {
      const yTop = ya + riser * (i + 1);
      if (st.up === 'north') solid(x0, ya, z1 - tread * (i + 1), x1, yTop, z1 - tread * i, M.stair);
      else if (st.up === 'south') solid(x0, ya, z0 + tread * i, x1, yTop, z0 + tread * (i + 1), M.stair);
      else if (st.up === 'west') solid(x1 - tread * (i + 1), ya, z0, x1 - tread * i, yTop, z1, M.stair);
      else solid(x0 + tread * i, ya, z0, x0 + tread * (i + 1), yTop, z1, M.stair);
    }
    // parapet on whichever long side is not against the shell
    const len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    const sides = alongZ ? [x0, x1] : [z0, z1];
    for (const at of sides) {
      if (onShell(alongZ ? 'x' : 'z', at)) continue;
      const geo = uvBox(0.12, 1.0, len), mid = alongZ ? (z0 + z1) / 2 : (x0 + x1) / 2;
      const o = alongZ ? add(geo, M.wall, at - Math.sign(at - (x0 + x1) / 2) * 0.06, ya + rise / 2 + 0.5, mid) : add(geo, M.wall, mid, ya + rise / 2 + 0.5, at - Math.sign(at - (z0 + z1) / 2) * 0.06);
      if (alongZ) o.rotation.x = st.up === 'north' ? ang : -ang; else { o.rotation.y = Math.PI / 2; o.rotation.x = st.up === 'west' ? ang : -ang; }
      o.updateMatrix();
    }
  }

  /* railings along open edges: posts, top rail, glass (all solid, so drones and walkers stop at them) */
  for (const r of m.railings) {
    const y = floorY(m, r.floor), [ax, az] = r.from, [bx, bz] = r.to, len = Math.hypot(bx - ax, bz - az), along = new THREE.Vector2(bx - ax, bz - az).normalize();
    const g = new THREE.Group(); g.position.set((ax + bx) / 2, y, (az + bz) / 2); g.rotation.y = -Math.atan2(along.y, along.x); root.add(g);
    add(uvBox(len, 0.06, 0.08), M.rail, 0, 1.1, 0, true, g);
    add(uvBox(len, 0.9, 0.02), M.glass, 0, 0.55, 0, true, g);
    for (let t = -len / 2; t <= len / 2 + 0.01; t += Math.min(2, len)) add(uvBox(0.06, 1.1, 0.06), M.rail, t, 0.55, 0, true, g);
    g.updateMatrixWorld(true);
  }

  /* ceiling light panels (visual) + a few real lights */
  const lights = new THREE.Group(); root.add(lights);
  for (const s of m.spaces) {
    const [x0, z0, x1, z1] = s.bounds, y = s.kind === 'hall' && floorY(m, s.floor) <= 0.01 ? null : ceilOf(s.floor) - 0.03;
    const panel = (cx: number, cz: number, py: number) => { const p = add(new THREE.PlaneGeometry(1.2, 0.6), M.light, cx, py, cz, false); p.rotation.x = Math.PI / 2; p.updateMatrix(); };
    if (y !== null) for (let x = x0 + 2; x < x1 - 1; x += 3.5) for (let z = z0 + 2; z < z1 - 1; z += 3.5) panel(x, z, y);
  }
  // lobby: lights on the high atrium ceiling and under the floor-1 slab
  for (let x = fx0 + 3; x < fx1 - 2; x += 5) for (let z = fz0 + 3; z < fz1 - 2; z += 5) {
    const underSlab = m.spaces.some(s => floorY(m, s.floor) > 0.01 && x > s.bounds[0] && x < s.bounds[2] && z > s.bounds[1] && z < s.bounds[3]);
    const p = add(new THREE.PlaneGeometry(1.2, 1.2), M.light, x, (underSlab ? floors[1]?.y ?? top : top) - SLAB - 0.03 + (underSlab ? 0 : SLAB), z, false); p.rotation.x = Math.PI / 2; p.updateMatrix();
  }

  /* signs */
  for (const s of m.signs) root.add(sign(s.text, s.x, s.y, s.z, s.yaw));
  for (const s of m.spaces) if (s.door) {
    const out = entranceDir(s), y = floorY(m, s.floor) + (s.door.height ?? 2.3) + 0.35;
    root.add(sign(s.name, s.door.x + out.x * (WALL / 2 + 0.02), y, s.door.z + out.z * (WALL / 2 + 0.02), Math.atan2(-out.x, -out.z), 0.34));
  }

  /* launch pads (visual) */
  for (const s of m.spaces) if (s.pad) {
    const ring = add(new THREE.RingGeometry(0.42, 0.5, 48), M.pad, s.pad.x, floorY(m, s.floor) + 0.012, s.pad.z, false); ring.rotation.x = -Math.PI / 2; ring.updateMatrix();
    const h = add(new THREE.PlaneGeometry(0.5, 0.5), padLabel(), s.pad.x, floorY(m, s.floor) + 0.013, s.pad.z, false); h.rotation.x = -Math.PI / 2; h.updateMatrix();
  }

  root.updateMatrixWorld(true);
  return root;
}

/** Unit vector pointing out of a room through its door. */
function entranceDir(s: Space) {
  const [x0, z0, x1, z1] = s.bounds as Bounds, d = s.door!, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const onZ = Math.abs(d.z - z0) < 0.3 || Math.abs(d.z - z1) < 0.3;
  return onZ ? { x: 0, z: Math.sign(d.z - cz) } : { x: Math.sign(d.x - cx), z: 0 };
}

/** A wall sign: white text on a dark plate. yaw = the way the sign faces (0 = north). */
export function sign(text: string, x: number, y: number, z: number, yaw: number, height = 0.42) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, H = 96;
  g.font = `700 ${H * 0.52}px "Space Grotesk", system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(text).width + H * 0.9); c.width = w; c.height = H;
  g.fillStyle = '#0d1b26'; g.beginPath(); g.roundRect(0, 0, w, H, 14); g.fill();
  g.strokeStyle = '#3fd0ff'; g.lineWidth = 4; g.beginPath(); g.roundRect(2, 2, w - 4, H - 4, 12); g.stroke();
  g.font = `700 ${H * 0.52}px "Space Grotesk", system-ui, sans-serif`; g.fillStyle = '#e8f0f6'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, w / 2, H / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(height * w / H, height), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  // a plane faces +Z; yaw 0 should face -Z
  m.position.set(x, y, z); m.rotation.y = yaw + Math.PI; m.userData.collide = false; return m;
}

function padLabel() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#ffb020'; g.font = '700 92px "Space Grotesk", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false });
}
