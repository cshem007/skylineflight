import { slim } from './slim';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { draco } from './draco';
import { Sky } from './sky';
import { buildCity, carHulls } from './citygen';
import { freeSurfaces, loadSurfaces } from './surface';
import { buildCapital, loadCapital, type BuiltCity, type CapitalInfo } from './capital';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** A world the player imported: a .glb file and the scale from the model's units to metres. */
export interface CustomWorld { name: string; buffer: ArrayBuffer; scale: number; }

/** Metres per model unit. Estimated from storey heights (~3.5 m); tune after test flights. */
export const MPU = 20;
const CLEAR = 11;      // no trees this close to the launch point, metres
/** Street-circuit altitude limit (above take-off), metres. */
export const ALT_LIMIT = 120;   // the real legal ceiling for drones (the old street-circuit limit of 32 m is gone: the city is solid now)
const CELL = 2.5; // geofence grid cell, metres

export class World {
  scene = new THREE.Scene();
  physics!: RAPIER.World;
  body!: RAPIER.RigidBody;
  collider!: RAPIER.Collider;
  bounds = new THREE.Box3();
  home = new THREE.Vector3();
  homeYaw = 0;
  private grid!: Float32Array; // ground height per cell, NaN = void (no-fly)
  private gw = 0; private gh = 0; private gx0 = 0; private gz0 = 0;
  city!: THREE.Object3D;   // the loaded city (world scale)
  sun = new THREE.DirectionalLight(0xffffff, 2);
  hemi = new THREE.HemisphereLight(0xbfd8ff, 0x2a241c, 0.8);
  private sky: Sky | null = null; private skyKey = '';
  /** Reflections and sun shadows on the city (High graphics). The drone always gets reflections. */
  private rich = false; envTex: THREE.Texture | null = null; envLevel = 1;
  /** Called when the reflection texture was re-baked. */
  onEnv: () => void = () => {};
  private groundMat!: THREE.MeshStandardMaterial;
  private night: THREE.MeshStandardMaterial[] = [];   // materials with lit windows

  custom = false;
  capital: BuiltCity | null = null;   // a real city from map data (src/capital.ts)
  /** Bare ground height: 0 in Meridian, hills in the real cities. */
  base(x: number, z: number) { return this.capital ? this.capital.base(x, z) : 0; }
  original = false;          // Meridian, the city generated in code (src/citygen.ts)
  lite = false;              // phones and Quest: fewer trees and things on the street
  groundLevel = 0;           // street / floor height of this world, metres
  private lowLimit = 1.5;    // cells below this count as open ground

  async load(onProgress: (p: number, msg: string) => void, custom?: CustomWorld, cap?: CapitalInfo | null, lite = false) {
    this.lite = lite; if (custom) cap = null; this.custom = !!custom; this.original = !custom && !cap;
    onProgress(0.05, 'Starting physics');
    await Promise.all([RAPIER.init(), loadSurfaces(lite)]);
    this.physics = new RAPIER.World({ x: 0, y: 0, z: 0 }); // gravity handled by the flight model
    this.physics.timestep = 1 / 120;

    this.buildSky();
    this.scene.add(this.sun, this.sun.target, this.hemi);

    let gltf: { scene: THREE.Object3D };
    if (cap) {
      onProgress(0.1, `Downloading ${cap.name}`); const d = await loadCapital(cap); onProgress(0.2, `Building ${cap.name}`);
      this.capital = await buildCapital(d, lite, async p => { onProgress(0.2 + p * 0.5, `Building ${cap!.name}`); await new Promise(r => setTimeout(r, 0)); }); gltf = { scene: this.capital.group };
    } else
    if (custom) {
      onProgress(0.1, `Loading ${custom.name}`);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      loader.setDRACOLoader(draco());
      gltf = await loader.parseAsync(custom.buffer.slice(0), '');
    } else { onProgress(0.3, 'Building Meridian'); await new Promise(r => setTimeout(r, 30)); gltf = { scene: buildCity(lite) }; }
    const city = gltf.scene;
    if (custom) {
      // imported model: scale to metres, then drop it so its lowest ground (2nd percentile of vertex heights) sits at y = 0
      city.scale.setScalar(custom.scale); city.updateMatrixWorld(true);
      const ys: number[] = [], v = new THREE.Vector3();
      city.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const p = m.geometry.getAttribute('position'), st = Math.max(1, Math.floor(p.count / 4000)); for (let i = 0; i < p.count; i += st) ys.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).y); });
      ys.sort((a, b) => a - b); city.position.y = -(ys[Math.floor(ys.length * 0.02)] ?? 0);
    }
    city.updateMatrixWorld(true);
    this.scene.add(city); this.city = city;

    onProgress(0.72, 'Building collision mesh');
    const v = new THREE.Vector3();
    const chunks: { verts: Float32Array; ind: Uint32Array }[] = [];
    const solidSet = this.capital ? new Set<THREE.Object3D>(this.capital.near) : null;
    if (this.capital) for (const m of this.capital.lit) this.night.push(m as THREE.MeshStandardMaterial);
    city.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh || solidSet && !solidSet.has(o)) return;     // real cities: only the inner 1.4 km is solid
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach(mt => {
        if (this.custom) mt.side = THREE.DoubleSide; const ms = mt as THREE.MeshStandardMaterial; if (ms.map) ms.map.anisotropy = 8;
        if (ms.emissiveMap && !this.night.includes(ms)) this.night.push(ms);                  // lit windows: strength follows the real time of day
        if (ms.name === 'road_strip' || ms.name === 'asphalt') { ms.polygonOffset = true; ms.polygonOffsetFactor = -2; ms.polygonOffsetUnits = -2; }   // road paint sits on the ground without flicker
      });
      if ((mats[0] as THREE.Material).name === 'leaves') { m.castShadow = m.receiveShadow = true; return; }      // leaves: you brush through them, the core of the crown is solid
      if ((mats[0] as THREE.Material).name === 'pool') return;                                // lamp light on the ground: not solid, no shadow
      if (!solidSet) { m.receiveShadow = true; m.castShadow = true; }
      if (this.original && (mats[0] as THREE.Material).name === 'car') return;                  // solid too, but as boxes: see below
      const pos = m.geometry.getAttribute('position'), idx = m.geometry.getIndex();
      const verts = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); verts.set([v.x, v.y, v.z], i * 3); this.bounds.expandByPoint(v); }
      const ind = idx ? new Uint32Array(idx.array) : Uint32Array.from({ length: pos.count }, (_, i) => i);
      if (ind.length >= 3) chunks.push({ verts, ind });
    });
    if (this.capital?.hard.idx.length) chunks.push({ verts: this.capital.hard.pos.take(), ind: this.capital.hard.idx.take() });
    if (this.original) chunks.push(carHulls());
    // one collision mesh for the whole city: one spatial index, much faster to build and to query than 100 of them
    let nv = 0, ni = 0; for (const c of chunks) { nv += c.verts.length; ni += c.ind.length; }
    const allV = new Float32Array(nv), allI = new Uint32Array(ni); let ov = 0, oi = 0;
    for (const c of chunks) { allV.set(c.verts, ov); for (let i = 0; i < c.ind.length; i++) allI[oi + i] = c.ind[i] + ov / 3; ov += c.verts.length; oi += c.ind.length; }
    const solid = this.physics.createCollider(RAPIER.ColliderDesc.trimesh(allV, allI).setFriction(0.6).setRestitution(0.15)); (solid as unknown as { _shape: unknown })._shape = null;      // Rapier has its own copy, this was a second one

    if (this.capital) { const h = this.capital.half; this.bounds.min.set(-h, this.bounds.min.y, -h); this.bounds.max.set(h, this.bounds.max.y, h); this.scene.traverse(o => { if (o.name === 'plain') o.position.y = -400; }); }
    onProgress(0.85, 'Mapping no-fly zones');
    this.physics.step(); // build the broad phase before ray queries
    this.buildGrid();
    if (this.original) { this.home.set(0, 0.35, 12); this.homeYaw = 0; } else this.pickHome();   // Meridian: the central plaza, facing the gate monument
    if (this.original) this.buildFarCity();
    if (this.capital) { this.treeBlobs(this.capital); this.clearHome(this.capital); }
    this.buildFence();
    this.updateSky();                                  // apply lit windows now that the city is loaded

    // the drone: a dynamic sphere whose velocity we drive each step
    this.body = this.physics.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(this.home.x, this.home.y, this.home.z).lockRotations().setCcdEnabled(true).setGravityScale(0));
    this.collider = this.physics.createCollider(RAPIER.ColliderDesc.ball(0.13).setRestitution(0.2).setFriction(0.4), this.body);
    if (lite) { slim(city, this.scene); freeSurfaces(); }
    onProgress(1, 'Ready');
  }

  /** Real cities: tree crowns are solid too. Added after the ground map, so streets under trees still count as open. */
  /** You never start with your head in a tree. */
  private clearHome(c: BuiltCity) { const done = new Set<THREE.BufferAttribute>(); c.group.traverse(o => { const m = o as THREE.InstancedMesh; if (o.name !== 'trees' || !m.isInstancedMesh || done.has(m.instanceMatrix)) return; done.add(m.instanceMatrix); const a = m.instanceMatrix.array; for (let i = 0; i < a.length; i += 16) if (Math.hypot(a[i + 12] - this.home.x, a[i + 14] - this.home.z) < CLEAR) for (let k = 0; k < 11; k++) a[i + k] = 0; m.instanceMatrix.needsUpdate = true; }); }
  private woods: RAPIER.Collider | null = null;
  /** Was it a tree that the drone just flew into? */
  isTree(from: THREE.Vector3, vel: THREE.Vector3, r: number) { const l = vel.length(); if (!this.woods || l < 0.1) return false; const h = this.physics.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, { x: vel.x / l, y: vel.y / l, z: vel.z / l }, new RAPIER.Ball(r), 0.05, 0.6, true, undefined, undefined, undefined, this.body); return h?.collider.handle === this.woods.handle; }
  private treeBlobs(c: BuiltCity) {
    // exactly the trees on the screen, as big as they look: Quest and phones draw fewer of them, and a tree nobody sees must not stop a drone
    const v: number[] = [], ix: number[] = [], t = c.crowns;
    for (let i = 0; i < t.length; i += 5) {
      const x = t[i], z = t[i + 2], w = 2.2 * t[i + 3], y = t[i + 1] + 5.6 * t[i + 4], h = 2.8 * t[i + 4], o = v.length / 3; if (Math.max(Math.abs(x), Math.abs(z)) > c.half || Math.hypot(x - this.home.x, z - this.home.z) < CLEAR) continue;
      v.push(x, y - h, z, x + w, y, z, x, y, z + w, x - w, y, z, x, y, z - w, x, y + h, z); for (const [a, b] of [[1, 2], [2, 3], [3, 4], [4, 1]]) ix.push(o, o + a, o + b, o + 5, o + b, o + a);
    }
    if (ix.length) this.woods = this.physics.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(ix)).setFriction(0.8).setRestitution(0.05));
  }
  /** The skyline beyond the playable city: a ring of distant towers so the world does not end in a black void. Visual only. */
  private buildFarCity() {
    const T = this.original ? 32 : 16, cc = this.bounds.getCenter(new THREE.Vector3()), wall: THREE.MeshStandardMaterial[] = [], seen = new Set<string>();
    this.city.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if ((o as THREE.Mesh).isMesh && m && m.name.startsWith('bld_') && !seen.has(m.name)) { seen.add(m.name); wall.push(m); } });
    if (!wall.length) return;
    let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const b = this.bounds, per = wall.map(() => ({ pos: [] as number[], nor: [] as number[], uv: [] as number[], idx: [] as number[] }));
    const quad = (a: typeof per[0], p: number[][], uv: number[][], n: number[]) => { const o = a.pos.length / 3; p.forEach((q, i) => { a.pos.push(...q); a.nor.push(...n); a.uv.push(...uv[i]); }); a.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    let made = 0;
    for (let tries = 0; made < 1500 && tries < 9000; tries++) {
      const x = -2300 + rnd() * 4800, z = -2400 + rnd() * 4600;
      if (x > b.min.x - 40 && x < b.max.x + 40 && z > b.min.z - 40 && z < b.max.z + 40) continue;
      const dist = Math.hypot(x - cc.x, z - cc.z), w = 24 + rnd() * 46, d = 24 + rnd() * 46;
      const h = THREE.MathUtils.clamp(34 * Math.exp((rnd() - 0.5) * 1.5) * (1 + dist / 1300), 26, 260), a = per[Math.floor(rnd() * wall.length)];
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y0 = -3, v = h / T, uw = w / T, ud = d / T, o = rnd();
      quad(a, [[x0, y0, z1], [x1, y0, z1], [x1, h, z1], [x0, h, z1]], [[o, 0], [o + uw, 0], [o + uw, v], [o, v]], [0, 0, 1]);
      quad(a, [[x1, y0, z0], [x0, y0, z0], [x0, h, z0], [x1, h, z0]], [[o, 0], [o + uw, 0], [o + uw, v], [o, v]], [0, 0, -1]);
      quad(a, [[x1, y0, z1], [x1, y0, z0], [x1, h, z0], [x1, h, z1]], [[o, 0], [o + ud, 0], [o + ud, v], [o, v]], [1, 0, 0]);
      quad(a, [[x0, y0, z0], [x0, y0, z1], [x0, h, z1], [x0, h, z0]], [[o, 0], [o + ud, 0], [o + ud, v], [o, v]], [-1, 0, 0]);
      quad(a, [[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
      made++;
    }
    per.forEach((a, i) => {
      if (!a.pos.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2)); g.setIndex(a.idx);
      if (wall[i].vertexColors) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(a.pos.length).fill(0.85), 3));
      const m = new THREE.Mesh(g, wall[i]); m.frustumCulled = false; this.scene.add(m);
    });
  }

  /** A glowing red grid wall at the edge of the flight area (like a no-fly zone). It fades in as you get close. */
  private fence!: THREE.Mesh; private fenceMat!: THREE.MeshBasicMaterial;
  private buildFence() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    g.fillStyle = 'rgba(255,60,50,.10)'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(255,90,70,.9)'; g.lineWidth = 3; g.strokeRect(1, 1, 126, 126);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    this.fenceMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false });
    const b = this.bounds, H = ALT_LIMIT + 30, W = b.max.x - b.min.x, D = b.max.z - b.min.z, grp = new THREE.Group();
    const wall = (w: number, x: number, z: number, ry: number) => { const mt = this.fenceMat.clone(); mt.map = t.clone(); mt.map.repeat.set(w / 12, H / 12); mt.map.needsUpdate = true; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mt); m.position.set(x, H / 2, z); m.rotation.y = ry; grp.add(m); };
    wall(W, (b.min.x + b.max.x) / 2, b.min.z, 0); wall(W, (b.min.x + b.max.x) / 2, b.max.z, 0); wall(D, b.min.x, (b.min.z + b.max.z) / 2, Math.PI / 2); wall(D, b.max.x, (b.min.z + b.max.z) / 2, Math.PI / 2);
    this.scene.add(grp); this.fence = grp as unknown as THREE.Mesh;
  }
  updateFence(p: THREE.Vector3) {
    const b = this.bounds, d = Math.min(p.x - b.min.x, b.max.x - p.x, p.z - b.min.z, b.max.z - p.z), a = THREE.MathUtils.clamp((110 - d) / 110, 0, 1) * 0.55;
    (this.fence as unknown as THREE.Group).children.forEach(m => ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = a);
    (this.fence as unknown as THREE.Group).visible = a > 0.01;
  }

  setDroneRadius(r: number) { this.physics.removeCollider(this.collider, false); this.collider = this.physics.createCollider(RAPIER.ColliderDesc.ball(r).setRestitution(0.2).setFriction(0.4), this.body); }

  /** Needs the renderer (the sky is baked on the GPU). Call before load(). */
  initSky(renderer: THREE.WebGLRenderer, lite: boolean) { this.sky = new Sky(renderer, lite); this.scene.add(this.sky.mesh); }
  /** High graphics: city reflections + sun shadows. Low / Medium: neither, to protect the Quest frame rate. */
  setRich(on: boolean) {
    this.rich = on; this.sun.castShadow = on; const s = this.sun.shadow;
    if (on) { s.mapSize.set(2048, 2048); const c = s.camera; c.left = c.bottom = -95; c.right = c.top = 95; c.near = 10; c.far = 900; c.updateProjectionMatrix(); s.bias = -0.0006; s.normalBias = 0.12; s.intensity = 0.9; }
    this.scene.environment = on ? this.envTex : null; this.updateSky();
  }
  private sunDir = new THREE.Vector3(0, 1, 0);
  /** Keep the shadow area around the drone, moved in whole-texel steps so shadows do not shimmer. */
  followSun(p: THREE.Vector3) {
    if (!this.rich) return; const q = 190 / 2048 * 8, x = Math.round(p.x / q) * q, y = Math.round(p.y / q) * q, z = Math.round(p.z / q) * q;
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(this.sunDir, 450); this.sun.target.updateMatrixWorld();
  }

  private buildSky() {
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(3500, 48), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.position.y = -3; ground.name = 'plain'; this.scene.add(ground);
    this.updateSky();
  }

  /** Real local time drives sun and sky. */
  weather: 'clear' | 'overcast' | 'fog' | 'rain' = 'clear';
  dark = 0;                  // 0 day .. 1 night
  private rain?: THREE.LineSegments;
  setWeather(w: 'clear' | 'overcast' | 'fog' | 'rain') {
    this.weather = w; this.updateSky();
    if (w === 'rain' && !this.rain) {
      const n = 1800, a = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60; a.set([x, y, z, x, y - 0.9, z], i * 6); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
      this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8c4d0, transparent: true, opacity: 0.45, fog: false, depthWrite: false }));
      this.rain.frustumCulled = false; this.scene.add(this.rain);
    }
    if (this.rain) this.rain.visible = w === 'rain';
  }
  /** Rain streaks fall around the given point (camera). */
  updateWeather(dt: number, at: THREE.Vector3) {
    if (!this.rain || !this.rain.visible) return;
    const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array, fall = 9 * dt;
    for (let i = 0; i < a.length; i += 6) { a[i + 1] -= fall; a[i + 4] -= fall; if (a[i + 4] < -15) { a[i + 1] += 30; a[i + 4] += 30; } }
    pos.needsUpdate = true; this.rain.position.set(at.x, at.y - 5, at.z);
  }
  /** The home screen shows the city by day, whatever the clock says. */ daylight = false;
  updateSky(d = new Date()) {
    let h = d.getHours() + d.getMinutes() / 60; if (this.daylight && (h < 9 || h > 15)) h = 10; const elev = Math.sin(((h - 6) / 12) * Math.PI);
    const day = THREE.MathUtils.clamp((elev + 0.12) / 0.45, 0, 1), dusk = Math.max(0, 1 - Math.abs(elev - 0.02) / 0.22);
    const top = new THREE.Color(0x0a1428).lerp(new THREE.Color(0x2c6bb6), day);
    const hor = new THREE.Color(0x2b3142).lerp(new THREE.Color(0xc4d9ec), day).lerp(new THREE.Color(0xf0a070), dusk * 0.7);
    const w = this.weather, grey = new THREE.Color(0x8a9097).multiplyScalar(0.25 + 0.75 * day);
    if (w !== 'clear') { const k = w === 'overcast' ? 0.55 : 0.8; top.lerp(grey, k); hor.lerp(grey, k); }
    const fogR = w === 'fog' ? [8, 220] : w === 'rain' ? [30, 650] : w === 'overcast' ? [150, 1600] : [250, 2500];
    if (this.capital && w !== 'fog') { fogR[0] *= 2; fogR[1] *= 1.9; }
    this.scene.fog = new THREE.Fog(hor.getHex(), fogR[0], fogR[1]);
    const az = ((h - 6) / 12) * Math.PI - Math.PI / 2, el = Math.max(0.08, elev) * 1.1;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el) - 0.5).normalize();
    if (!this.rich) this.sun.position.copy(this.sunDir).multiplyScalar(500); else this.followSun(this.sun.target.position);
    const key = `${w}:${Math.round(h * 12)}`;       // re-bake every 5 minutes of real time, or when the weather changes
    if (this.sky && key !== this.skyKey) {
      this.skyKey = key;
      this.envTex = this.sky.bake({ sun: this.sunDir, top, hor, day, dusk, cloud: w === 'clear' ? 0.42 : w === 'overcast' ? 0.93 : 1, seed: d.getDate() * 3.7 + h * 0.04 });
      this.envLevel = 0.35 + 0.65 * day; this.onEnv();
    }
    if (this.rich) this.scene.environment = this.envTex; this.scene.environmentIntensity = 0.8 + 0.45 * day;
    this.sun.intensity = (0.5 + 1.95 * day) * (w === 'clear' ? 1 : w === 'overcast' ? 0.45 : 0.3); this.sun.color.set(0xfff1dc).lerp(new THREE.Color(0xffb27a), dusk);
    this.hemi.intensity = (1.25 + 0.52 * day) * (this.rich ? 0.8 : 1); this.hemi.color.set(0x8ea6d8).lerp(new THREE.Color(0xdde6f0), day); this.hemi.groundColor.set(0x4a3d30).lerp(new THREE.Color(0x8d8576), day);      // streets throw light back up: walls in shade are not black by day
    this.groundMat.color.setHex(0x2b2f34).lerp(new THREE.Color(0x70757a), day);
    for (const m of this.night) m.emissiveIntensity = 1.15 * (1 - day) + 0.03; this.dark = 1 - day;
  }

  private ray(x: number, z: number, fromY = 400): number | null {
    const hit = this.physics.castRay(new RAPIER.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 }), fromY + 50, true, undefined, undefined, undefined, this.body);
    return hit ? fromY - hit.timeOfImpact : null;
  }

  private buildGrid() {
    const b = this.bounds; this.gx0 = b.min.x; this.gz0 = b.min.z;
    this.gw = Math.ceil((b.max.x - b.min.x) / CELL); this.gh = Math.ceil((b.max.z - b.min.z) / CELL);
    this.grid = new Float32Array(this.gw * this.gh);
    for (let j = 0; j < this.gh; j++) for (let i = 0; i < this.gw; i++) {
      const h = this.ray(this.gx0 + (i + 0.5) * CELL, this.gz0 + (j + 0.5) * CELL);
      this.grid[j * this.gw + i] = h === null ? NaN : h;
    }
    const hs = Array.from(this.grid).filter(v => !Number.isNaN(v)).sort((a, b) => a - b);
    this.groundLevel = this.custom ? Math.max(0, hs[Math.floor(hs.length * 0.1)] ?? 0) : 0; this.lowLimit = this.groundLevel + 1.5;
  }

  /** Extra solid shapes (mission props). Remove them with removeFixed. */
  addFixed(desc: RAPIER.ColliderDesc) { return this.physics.createCollider(desc.setFriction(0.8).setRestitution(0.1)); }
  removeFixed(c: RAPIER.Collider) { this.physics.removeCollider(c, false); }
  /** Highest rooftop within r metres of (x,z), or NaN if any of that area is void / outside the map. */
  roofAround(x: number, z: number, r: number) {
    let m = 0; for (let dx = -r; dx <= r; dx += 5) for (let dz = -r; dz <= r; dz += 5) { if (dx * dx + dz * dz > r * r) continue; const h = this.groundAt(x + dx, z + dz); if (Number.isNaN(h)) return NaN; if (h > m) m = h; }
    return m;
  }

  /** Height map for 2D views (planner): metres, row-major, NaN = void. */
  heightGrid() { return { x0: this.gx0, z0: this.gz0, w: this.gw, h: this.gh, cell: CELL, data: this.grid }; }

  /** Ground height under (x,z), or NaN if that spot is a void / outside the map. */
  groundAt(x: number, z: number) {
    const i = Math.floor((x - this.gx0) / CELL), j = Math.floor((z - this.gz0) / CELL);
    if (i < 0 || j < 0 || i >= this.gw || j >= this.gh) return NaN;
    return this.grid[j * this.gw + i];
  }
  /** Distance to the first obstacle along a direction (excluding the drone), or Infinity. */
  probe(from: THREE.Vector3, dir: THREE.Vector3, max: number) {
    const hit = this.physics.castRay(new RAPIER.Ray(from, dir), max, true, undefined, undefined, undefined, this.body);
    return hit ? hit.timeOfImpact : Infinity;
  }
  /** The same, with the way the surface faces. */
  wall(from: THREE.Vector3, dir: THREE.Vector3, max: number) {
    const h = this.physics.castRayAndGetNormal(new RAPIER.Ray(from, dir), max, true, undefined, undefined, undefined, this.body);
    return h ? { d: h.timeOfImpact, n: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z) } : null;
  }
  /** Exact ground under a point (ray), used for AGL and landing. */
  groundBelow(p: THREE.Vector3) { const h = this.ray(p.x, p.z, p.y + 0.5); return h ?? -3; }

  /** Open street cells (low ground, nothing tall within 2 cells): where gates and checkpoints can go. */
  isOpenStreet(x: number, z: number, clear = 2) {
    for (let dj = -clear; dj <= clear; dj++) for (let di = -clear; di <= clear; di++) { const n = this.groundAt(x + di * CELL, z + dj * CELL); if (!(n - this.base(x + di * CELL, z + dj * CELL) < this.lowLimit)) return false; }
    return !this.capital?.wet(x, z);
  }
  /** Breadth-first walk along open streets from a point. Returns cells with their street distance (m) and parent links. */
  streetWalk(from: THREE.Vector3, clear = 2) {
    const idx = (x: number, z: number) => Math.floor((z - this.gz0) / CELL) * this.gw + Math.floor((x - this.gx0) / CELL);
    const pos = (k: number) => { const x = this.gx0 + ((k % this.gw) + 0.5) * CELL, z = this.gz0 + (Math.floor(k / this.gw) + 0.5) * CELL; return new THREE.Vector3(x, this.base(x, z), z); };
    const dist = new Map<number, number>(), parent = new Map<number, number>(), start = idx(from.x, from.z), q = [start];
    dist.set(start, 0);
    while (q.length) {
      const k = q.shift()!, p = pos(k);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = p.x + di * CELL, nz = p.z + dj * CELL, nk = idx(nx, nz);
        if (dist.has(nk) || !this.isOpenStreet(nx, nz, clear)) continue;
        dist.set(nk, dist.get(k)! + CELL); parent.set(nk, k); q.push(nk);
      }
    }
    const pathTo = (k: number) => { const out: THREE.Vector3[] = []; let c: number | undefined = k; while (c !== undefined) { out.push(pos(c)); c = parent.get(c); } return out.reverse(); };
    return { dist, pos, pathTo };
  }
  /** Highest real rooftops (solid roofs, not facades): landmarks for the photo mission. */
  rooftops(min = 10) {
    const out: THREE.Vector3[] = [];
    for (let j = 0; j < this.gh; j++) for (let i = 0; i < this.gw; i++) { const h = this.grid[j * this.gw + i]; const x = this.gx0 + (i + 0.5) * CELL, z = this.gz0 + (j + 0.5) * CELL, a = h - this.base(x, z); if (a > min && a < 70) out.push(new THREE.Vector3(x, h, z)); }
    return out;
  }

  /** Spawn on the widest open street or plaza near the middle of the district: lots of room on every side so
   *  you can take off and fly away. Score = open radius (up to 35 m) minus a small penalty for distance to the centre. */
  private pickHome() {
    const DIRS = 16, MAXR = 35, step = CELL; let best = -Infinity, bx = 0, bz = 0, bh = 0, byaw = 0;
    for (const minR of this.custom ? [7.5, 4, 2] : [7.5]) {
    for (let j = 0; j < this.gh; j += 2) for (let i = 0; i < this.gw; i += 2) {
      const h = this.grid[j * this.gw + i], X = this.gx0 + (i + 0.5) * CELL, Z = this.gz0 + (j + 0.5) * CELL; if (!(h - this.base(X, Z) < this.lowLimit + (this.capital ? -0.9 : 6)) || this.capital?.wet(X, Z)) continue;
      const free = (x: number, z: number) => Math.abs(this.groundAt(x, z) - this.base(x, z) - (h - this.base(X, Z))) < 1.5 && !this.capital?.wet(x, z);
      const x = this.gx0 + (i + 0.5) * CELL, z = this.gz0 + (j + 0.5) * CELL;
      const dc = this.custom ? Math.hypot(x - (this.bounds.min.x + this.bounds.max.x) / 2, z - (this.bounds.min.z + this.bounds.max.z) / 2) : Math.hypot(x, z); if (dc > (this.custom ? 1e9 : 260)) continue;
      let rmin = MAXR, longest = 0, lyaw = 0, open = 0;
      for (let k = 0; k < DIRS; k++) {
        const a = k / DIRS * Math.PI * 2, dx = Math.sin(a), dz = -Math.cos(a); let r = 0;
        while (r < MAXR && free(x + dx * (r + step), z + dz * (r + step))) r += step;
        if (r < rmin) rmin = r; if (r > longest) { longest = r; lyaw = Math.atan2(-dx, -dz); } open += r;
        if (rmin < minR) break;
      }
      if (rmin < minR) continue;
      const score = rmin * 1.5 + open / DIRS * 0.5 - dc * 0.05;
      if (score > best) { best = score; bx = x; bz = z; bh = h; byaw = lyaw; }
    }
    if (best > -Infinity) break;
    }
    if (best === -Infinity) { // fallback: old rule, nearest street cell with 2 free cells around
      const want = new THREE.Vector3(5.8 * MPU, 0, -6.4 * MPU); let bd = Infinity;
      for (let j = 0; j < this.gh; j++) for (let i = 0; i < this.gw; i++) {
        const h = this.grid[j * this.gw + i]; if (!(h < this.lowLimit + 6)) continue;
        const x = this.gx0 + (i + 0.5) * CELL, z = this.gz0 + (j + 0.5) * CELL;
        let ok = true; for (let dj = -2; dj <= 2 && ok; dj++) for (let di = -2; di <= 2; di++) if (!(Math.abs(this.groundAt(x + di * CELL, z + dj * CELL) - h) < 1.5)) { ok = false; break; }
        const d = Math.hypot(x - want.x, z - want.z); if (ok && d < bd) { bd = d; bx = x; bz = z; bh = h; }
      }
      if (bd === Infinity) { for (let j = 0; j < this.gh && bd === Infinity; j++) for (let i = 0; i < this.gw; i++) { const h = this.grid[j * this.gw + i]; if (!Number.isNaN(h)) { bx = this.gx0 + (i + 0.5) * CELL; bz = this.gz0 + (j + 0.5) * CELL; bh = h; bd = 0; break; } } }
    }
    this.home.set(bx, bh + 0.2, bz); this.homeYaw = byaw;
  }
}
