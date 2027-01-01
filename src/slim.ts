import * as THREE from 'three';

// Phones close a page that takes too much memory. Everything three.js has sent to the graphics chip stays in normal memory as well, in case it must be sent again.
// A city never changes after it is built, so there that second copy can go. (If the graphics are lost, safe.ts reloads the whole page.)

function empty(this: THREE.BufferAttribute) { this.array = new (this.array.constructor as new (n: number) => THREE.TypedArray)(0); }

/** Forget the shapes and pictures of `root` as soon as they are on the graphics chip. Call it when nothing will read or change them any more. `scene`: everything that may share its pictures. */
export function slim(root: THREE.Object3D, scene: THREE.Object3D = root) {
  const users = new Map<THREE.Source, Set<THREE.Texture>>(), mine = new Set<THREE.Texture>();
  const look = (o: THREE.Object3D, own: boolean) => { const mt = (o as THREE.Mesh).material; for (const m of Array.isArray(mt) ? mt : mt ? [mt] : []) for (const t of Object.values(m)) if (t instanceof THREE.Texture) { let s = users.get(t.source); if (!s) users.set(t.source, s = new Set()); s.add(t); if (own) mine.add(t); } };
  scene.traverse(o => look(o, false)); const seen = new Set<THREE.BufferGeometry>();
  root.traverse(o => {
    look(o, true); const g = (o as THREE.Mesh).geometry; if (!(o as THREE.Mesh).isMesh || seen.has(g)) return; seen.add(g); g.computeBoundingSphere(); g.computeBoundingBox();      // needed later, and no longer possible then
    for (const a of [...Object.values(g.attributes), g.index]) if (a instanceof THREE.BufferAttribute && !(a instanceof THREE.InstancedBufferAttribute) && a.usage === THREE.StaticDrawUsage) a.onUpload(empty);
  });
  for (const t of mine) if (t.image instanceof HTMLCanvasElement && users.get(t.source)!.size === 1) t.onUpdate = () => { const c = t.image as HTMLCanvasElement; c.width = c.height = 0; };      // a picture used in two ways is sent twice: leave it
}
