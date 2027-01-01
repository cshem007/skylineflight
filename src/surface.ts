import * as THREE from 'three';

// Real surfaces for the cities: photos of asphalt, paving, grass, brick and so on (Poly Haven, CC0, packed by tools/textures/pack.py).
// The photos hold only the *difference* from their own average, so every wall and road keeps the colour the city gives it.
// They are laid out in real metres from the position in the world: no seams, no texture coordinates needed.

export const SURF = { asphalt: 0, paving: 1, grass: 2, gravel: 3, plaster: 4, brick: 5, concrete: 6, stone: 7, clay: 8, slate: 9, roof: 10, bark: 11 } as const;
const N = 12;
let C: THREE.DataArrayTexture | null = null, R: THREE.DataArrayTexture | null = null, cheap = false, wait: Promise<void> | null = null;

async function stack(kind: 'c' | 'n', size: number) {
  const px = await Promise.all(Array.from({ length: N }, async (_, i) => {
    const r = await fetch(`./tex/${i}${kind}${size}.webp`); if (!r.ok) throw new Error(`surface ${i}: ${r.status}`);
    const b = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true })!; g.translate(0, size); g.scale(1, -1); g.drawImage(b, 0, 0, size, size); b.close(); return g.getImageData(0, 0, size, size).data;
  }));
  const all = new Uint8Array(size * size * 4 * N); px.forEach((p, i) => all.set(p, i * size * size * 4));
  const t = new THREE.DataArrayTexture(all, size, size, N); t.format = THREE.RGBAFormat; if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = cheap ? 2 : 8; t.needsUpdate = true; return t;
}
/** Download the photos. The city is still built without them (offline, slow line): then it has plain colours. */
export function loadSurfaces(lite: boolean) {
  return wait ??= (async () => {
    cheap = lite; const late = new Promise<never>((_, no) => setTimeout(() => no(new Error('too slow')), 15000));
    try { [C, R] = await Promise.race([Promise.all([stack('c', lite ? 512 : 1024), lite ? Promise.resolve(null) : stack('n', 512)]), late]) as [THREE.DataArrayTexture, THREE.DataArrayTexture | null]; } catch (e) { console.warn('surfaces:', e); C = R = null; wait = null; }
  })();
}

/** Forget the photos here once they are on the graphics chip (phones and Quest, see slim.ts). */
export function freeSurfaces() { for (const t of [C, R]) if (t) t.onUpdate = () => { (t.image as { data: unknown }).data = null; }; }

export interface Surface {
  /** GLSL that may change `sfL` (layer), `sfS` (size of the photo in metres) and `sfK` (strength). vColor is the wall colour. */
  pick?: string; layer?: number; size?: number; strength?: number; bump?: number;
  /** Windows sit where the roughness map is dark: no brick there, a real recess around them and a room behind the glass. Value = bays per texture. */
  windows?: number | [number, number]; room?: boolean;
  /** The red of the roughness map marks frames and stone with their own colour, whatever the wall colour is. */
  own?: boolean;
  /** Ground of the real cities: r grass, g asphalt, b paving, rest gravel. */
  splat?: THREE.Texture; splatHalf?: number;
}
const COMMON = /* glsl */`
varying vec3 vSfP; varying vec3 vSfN; uniform highp sampler2DArray uSfC;
#ifdef SF_N
uniform highp sampler2DArray uSfN;
#endif
#ifdef SF_SPLAT
uniform sampler2D uSplat; uniform float uSplatH;
#endif
vec3 sfT, sfB; vec3 sfNr = vec3(0.); float sfWall = 1.; vec2 sfEdge = vec2(0.);
vec3 sfTap(float l, vec2 u) { return texture(uSfC, vec3(u, l)).rgb * 2.5; }
/** One photo, plus the same photo much larger and turned, so that you do not see it repeat. */
vec3 sfPhoto(float l, vec2 u) { vec3 c = sfTap(l, u);
#ifdef SF_N
  float m = dot(texture(uSfC, vec3(mat2(.83, .56, -.56, .83) * u * .173, l), 3.5).rgb * 2.5, vec3(.333)); c *= mix(1., m, 1.1);
#endif
  return c; }
float sfHash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
`;
const COLOR = /* glsl */`
{
  vec3 N = normalize(vSfN); if (!gl_FrontFacing) N = -N; float hz = length(N.xz);
  sfT = hz < .2 ? vec3(1., 0., 0.) : vec3(N.z, 0., -N.x) / hz; sfB = cross(N, sfT);
  float sfL = SF_LAYER, sfS = SF_SIZE, sfK = SF_K;
#ifdef SF_SPLAT
  { vec2 q = vSfP.xz; vec3 w = texture2D(uSplat, vec2(q.x, -q.y) / (2. * uSplatH) + .5).rgb; float g = max(0., 1. - w.r - w.g - w.b), s = w.r + w.g + w.b + g; w /= s; g /= s; vec2 u = vec2(q.x, -q.y);
    vec3 c = sfPhoto(2., u / 2.6) * w.r + sfPhoto(0., u / 3.2) * w.g + sfPhoto(1., u / 2.4) * w.b; if (g > .02) c += sfPhoto(3., u / 2.2) * g; diffuseColor.rgb *= mix(vec3(1.), c, .95);
  #ifdef SF_N
    sfNr = ((texture(uSfN, vec3(u / 2.6, 2.)).rgb * w.r * 1.5 + texture(uSfN, vec3(u / 3.2, 0.)).rgb * w.g + texture(uSfN, vec3(u / 2.4, 1.)).rgb * w.b + texture(uSfN, vec3(u / 2.2, 3.)).rgb * g) - .5 * (w.r * 1.5 + w.g + w.b + g)) * 2.; sfT = vec3(1., 0., 0.); sfB = vec3(0., 0., -1.);
  #endif
  }
#else
  #ifdef SF_WIN
    sfWall = smoothstep(.35, .7, texture2D(roughnessMap, vRoughnessMapUv).g);
    #ifdef SF_N
    { float e = 1.6 / 512., near = 1. - smoothstep(.0015, .008, length(fwidth(vRoughnessMapUv)));       // the wall steps back around every window
      if (near > 0.) sfEdge = vec2(texture2D(roughnessMap, vRoughnessMapUv + vec2(e, 0.)).g - texture2D(roughnessMap, vRoughnessMapUv - vec2(e, 0.)).g, texture2D(roughnessMap, vRoughnessMapUv + vec2(0., e)).g - texture2D(roughnessMap, vRoughnessMapUv - vec2(0., e)).g) * near; }
    #endif
    #ifdef SF_ROOM
    { float near = (1. - smoothstep(.002, .012, length(fwidth(vRoughnessMapUv)))) * (1. - sfWall);
      if (near > .01) {                                                            // look into the room: where does the view ray meet the walls of a box behind the window?
        vec3 V = normalize(vSfP - cameraPosition), d = vec3(dot(V, sfT), dot(V, sfB), max(.05, -dot(V, N))); vec2 cell = vRoughnessMapUv * SF_WIN, id = floor(cell), f = fract(cell);
        vec3 p = vec3(f, 0.), t = (step(vec3(0.), d) - p) / (d + vec3(1e-5)); float h = min(min(t.x, t.y), t.z), r = sfHash(id + floor(vSfP.xz / 40.) * 7.); vec3 q = p + d * h;
        vec3 wall = mix(vec3(.5, .44, .36), vec3(.36, .42, .48), r); float back = step(t.z, min(t.x, t.y)); vec3 c = wall * (back > .5 ? .62 : t.y < t.x ? (d.y > 0. ? .9 : .34) : .5) * (1. - .62 * q.z);
        if (back > .5) { float b = step(.18 + r * .3, q.x) * step(q.x, .5 + r * .35) * step(q.y, .34 + fract(r * 7.) * .3); c = mix(c, c * vec3(.45, .4, .36) + vec3(.02), b); }
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .35 + c * .42, near * .85); } }
    #endif
  #endif
  SF_PICK
  vec2 u = vec2(dot(vSfP, sfT), dot(vSfP, sfB)) / sfS; float k = sfK * sfWall;
  #ifdef SF_OWN
    k *= 1. - .8 * texture2D(roughnessMap, vRoughnessMapUv).r;
  #endif
  diffuseColor.rgb *= mix(vec3(1.), sfPhoto(sfL, u), k);
  #ifdef SF_N
    sfNr = (texture(uSfN, vec3(u, sfL)).rgb * 2. - 1.) * k;
  #endif
#endif
}`;
/** Give a material a photographed surface. Does nothing when the photos are missing. */
export function surface<T extends THREE.Material>(m: T, o: Surface): T {
  if (!C) return m; const n = !!R && (m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial, f = (v: number) => v.toFixed(4), was = m.onBeforeCompile, key = m.customProgramCacheKey();
  const def = [`#define SF_LAYER ${f(o.layer ?? 6)}`, `#define SF_SIZE ${f(o.size ?? 3)}`, `#define SF_K ${f(o.strength ?? 0.9)}`, `#define SF_PICK ${(o.pick ?? '').replace(/\s*\n\s*/g, ' ')}`, n ? '#define SF_N' : '', o.windows ? `#define SF_WIN vec2(${(typeof o.windows === 'number' ? [o.windows, o.windows] : o.windows).map(f)})` : '', o.own ? '#define SF_OWN' : '', o.windows && o.room && n ? '#define SF_ROOM' : '', o.splat ? '#define SF_SPLAT' : ''].join('\n');
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r); s.uniforms.uSfC = { value: C }; if (n) s.uniforms.uSfN = { value: R }; if (o.splat) { s.uniforms.uSplat = { value: o.splat }; s.uniforms.uSplatH = { value: o.splatHalf }; }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSfP; varying vec3 vSfN;').replace('#include <project_vertex>', '#include <project_vertex>\nvSfP = (modelMatrix * vec4(transformed, 1.)).xyz; vSfN = mat3(modelMatrix) * objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${def}`).replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${COMMON}`).replace('#include <color_fragment>', `#include <color_fragment>\n${COLOR}`);
    if (n) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sfNr.z * .45, .06, 1.);').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * (sfT * (sfNr.x * ${f(o.bump ?? 1)} - sfEdge.x * 1.1) + sfB * (sfNr.y * ${f(o.bump ?? 1)} - sfEdge.y * 1.1)));`);
  };
  m.customProgramCacheKey = () => key + def; return m;
}
/** Bark on tree trunks: those have negative texture coordinates (see foliage.ts). */
export function barkOn(m: THREE.Material) {
  if (!C) return; const was = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { was.call(m, s, r); s.uniforms.uSfC = { value: C }; s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\nuniform highp sampler2DArray uSfC;').replace('#include <map_fragment>', `vec3 sfBark = texture(uSfC, vec3(vMapUv, ${SURF.bark}.)).rgb * 2.5; if (vMapUv.x < 0.) diffuseColor.rgb *= sfBark * 1.25; else {\n#include <map_fragment>\n}`); }; m.customProgramCacheKey = () => key + 'bark';
}
