import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { buildPlaceholder } from './placeholder';
import type { Manifest } from './manifest';
import { dark } from './dark';
import type { DroppedModel } from './store';
import { headset, shrink } from '../headset';

// Where the building comes from, in this order:
//   1. a model dropped in from the browser (whiteboard › Building model) — for trying a file quickly
//   2. building.json "model.url" — the real model, committed to public/academy/
//   3. the placeholder generated from building.json
// Collision: meshes named COL_..., collision... or collider... are used for physics only (and hidden).
// If the model has none, every visible mesh collides.

export type BuildingSource = 'placeholder' | 'config' | 'dropped';
export interface Building {
  root: THREE.Object3D;
  collision: THREE.Mesh[];
  source: BuildingSource;
  name: string;
  /** true when the rooms in building.json describe this geometry (placeholder or the configured model) */
  mapped: boolean;
  bounds: THREE.Box3;
  stats: { meshes: number; tris: number; collisionTris: number; separateCollision: boolean };
}

const COLLISION_NAME = /^(col|collision|collider)([_\-\s.]|$)/i;
const isCollisionNode = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (COLLISION_NAME.test(p.name)) return true; return false; };

function gltfLoader() {
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
  l.setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/'));
  return l;
}
/** The box around the building itself: meshes named FAR_... are the view outside the windows and do not count. */
function solidBounds(root: THREE.Object3D) {
  const b = new THREE.Box3(); root.traverse(o => { if ((o as THREE.Mesh).isMesh && !/^FAR_/.test(o.name)) b.expandByObject(o); }); return b;
}
const tris = (m: THREE.Mesh) => { const i = m.geometry.getIndex(); return (i ? i.count : m.geometry.getAttribute('position').count) / 3; };

export async function loadBuilding(m: Manifest, dropped: DroppedModel | null, onProgress: (p: number, msg: string) => void): Promise<Building> {
  if (!dropped && !m.model) {
    onProgress(0.5, 'Building the placeholder school');
    const root = buildPlaceholder(m), collision: THREE.Mesh[] = []; let t = 0, n = 0;
    root.traverse(o => { const mm = o as THREE.Mesh; if (!mm.isMesh) return; n++; t += tris(mm); if (mm.userData.collide) collision.push(mm); });
    return { root, collision, source: 'placeholder', name: m.name, mapped: true, bounds: new THREE.Box3().setFromObject(root), stats: { meshes: n, tris: Math.round(t), collisionTris: Math.round(collision.reduce((a, c) => a + tris(c), 0)), separateCollision: false } };
  }
  const loader = gltfLoader();
  let scene: THREE.Object3D, name: string, scale: number, source: BuildingSource, light: THREE.Texture | null = null, shine: THREE.Texture | null = null;
  if (dropped) {
    onProgress(0.3, `Reading ${dropped.name}`);
    scene = (await loader.parseAsync(dropped.buffer.slice(0), '')).scene; name = dropped.name; scale = dropped.scale; source = 'dropped';
  } else {
    const ref = m.model!, at = (u: string) => `${import.meta.env.BASE_URL}${u.replace(/^\//, '')}`, url = at(ref.url);
    onProgress(0.2, 'Loading the building'); const pictures = Promise.all([headset && ref.lightSmall || ref.light, headset ? null : ref.shine?.url].map(u => u ? new THREE.TextureLoader().loadAsync(at(u)) : null));
    const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
    if (!head || !head.ok || /text\/html/.test(head.headers.get('content-type') ?? '')) throw new Error(`${ref.url} was not found (check "model.url" in building.json)`);
    scene = (await loader.parseAsync(await download(url, (a, all) => onProgress(0.2 + 0.6 * a / all, `Loading the building · ${Math.round(a / all * 100)} %`)), url.replace(/[^/]*$/, ''))).scene;
    name = ref.url.split('?')[0].split('/').pop()!.replace(/\.(glb|gltf)(\.pack)?$/i, ''); scale = ref.scale ?? 1; source = 'config';
    [light, shine] = await pictures; if (light) { light.flipY = false; light.channel = 1; light.colorSpace = THREE.SRGBColorSpace; } if (shine) dark.shine(shine, ref.shine!.box, ref.shine!.floors, ref.shine!.ceiling);
    if (ref.rotationY) scene.rotation.y = ref.rotationY;
    if (ref.position) scene.position.set(...ref.position);
  }
  if (headset) await shrink(scene);
  scene.scale.multiplyScalar(scale); scene.updateMatrixWorld(true);
  if (source === 'dropped') {
    // a dropped file has no building.json: centre it and stand it on y = 0
    const b = new THREE.Box3().setFromObject(scene), c = b.getCenter(new THREE.Vector3());
    scene.position.x -= c.x; scene.position.z -= c.z; scene.position.y -= b.min.y; scene.updateMatrixWorld(true);
  }
  onProgress(0.85, 'Preparing collision');
  const marked: THREE.Mesh[] = [], visible: THREE.Mesh[] = []; let t = 0, n = 0;
  scene.traverse(o => {
    const mm = o as THREE.Mesh; if (!mm.isMesh) return;
    if (isCollisionNode(mm)) { marked.push(mm); mm.visible = false; return; }
    n++; t += tris(mm); visible.push(mm);
    for (const mat of (Array.isArray(mm.material) ? mm.material : [mm.material])) { mat.side = THREE.DoubleSide; dark.patch(mat, mat.name === 'pane'); if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) { mat.toneMapped = false; /* baked light is already display-ready */ if (light && mm.geometry.hasAttribute('uv1')) { const b = mat as THREE.MeshBasicMaterial; b.lightMap = light; b.lightMapIntensity = Math.PI; } } const ms = mat as THREE.MeshStandardMaterial; if (ms.map) ms.map.anisotropy = 8; }
  });
  const collision = marked.length ? marked : visible;
  return {
    root: scene, collision, source, name, mapped: source === 'config', bounds: solidBounds(scene),
    stats: { meshes: n, tris: Math.round(t), collisionTris: Math.round(collision.reduce((a, c) => a + tris(c), 0)), separateCollision: marked.length > 0 }
  };
}

/** World-space triangles of the collision meshes, merged into one buffer for a Rapier trimesh. */
export function collisionBuffers(meshes: THREE.Mesh[]) {
  const v = new THREE.Vector3(), parts: { verts: Float32Array; ind: Uint32Array }[] = [];
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.getAttribute('position'), idx = m.geometry.getIndex(), verts = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); verts[i * 3] = v.x; verts[i * 3 + 1] = v.y; verts[i * 3 + 2] = v.z; }
    const ind = idx ? new Uint32Array(idx.array) : Uint32Array.from({ length: pos.count }, (_, i) => i);
    if (ind.length >= 3) parts.push({ verts, ind });
  }
  let nv = 0, ni = 0; for (const p of parts) { nv += p.verts.length; ni += p.ind.length; }
  const verts = new Float32Array(nv), ind = new Uint32Array(ni); let ov = 0, oi = 0;
  for (const p of parts) { verts.set(p.verts, ov); for (let i = 0; i < p.ind.length; i++) ind[oi + i] = p.ind[i] + ov / 3; ov += p.verts.length; oi += p.ind.length; }
  return { verts, ind };
}
/** Get a model file. A ".pack" file is a .glb with gzip around it (less than half the download); a plain .glb works as well. */
async function download(url: string, on: (got: number, all: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`); const all = +(r.headers.get('content-length') ?? 0), parts: Uint8Array[] = [], read = r.body.getReader(); let got = 0;
  for (;;) { const { done, value } = await read.read(); if (done) break; parts.push(value); got += value.length; if (all) on(Math.min(got, all), all); }
  const file = new Blob(parts as BlobPart[]), head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  return head[0] === 0x1f && head[1] === 0x8b ? new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : file.arrayBuffer();
}
