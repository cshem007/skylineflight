import * as THREE from 'three';

/** A small picture of a 3D object with a clear background, for the screens. Rendered once. */
export function portrait(r: THREE.WebGLRenderer, o: THREE.Object3D, size: number, from: THREE.Vector3, at: THREE.Vector3, fov: number) {
  const s = new THREE.Scene(), p = o.parent, c = new THREE.PerspectiveCamera(fov, 1, 0.01, 20), rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace }), buf = new Uint8Array(size * size * 4);
  s.add(new THREE.HemisphereLight(0xffffff, 0x8a8f9c, 2.4)); const l = new THREE.DirectionalLight(0xffffff, 2); l.position.set(-1, 2, -2); s.add(l, o); c.position.copy(from); c.lookAt(at);
  const was = r.getClearAlpha(), col = r.getClearColor(new THREE.Color()), xr = r.xr.enabled; r.xr.enabled = false; r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); r.render(s, c); r.readRenderTargetPixels(rt, 0, 0, size, size, buf); r.setRenderTarget(null); r.setClearColor(col, was); r.xr.enabled = xr; rt.dispose(); s.remove(o); p?.add(o);
  const out = document.createElement('canvas'); out.width = out.height = size; const g = out.getContext('2d')!, d = g.createImageData(size, size), srgb = (v: number) => v;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = ((size - 1 - y) * size + x) * 4, b = (y * size + x) * 4, k = buf[a + 3] / 255 || 1; for (let i = 0; i < 3; i++) d.data[b + i] = srgb(Math.min(255, buf[a + i] / k)); d.data[b + 3] = buf[a + 3]; }
  g.putImageData(d, 0, 0); return out;
}
