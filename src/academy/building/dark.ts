import * as THREE from 'three';

// Two things every material of the school asks here.
// 1. Lights out: the light is baked into the model, so switching lamps off does nothing. Instead each material looks up how dark it is
//    and whether the drone's lamp shines on it.
// 2. Shine: tiles, boards and screens mirror the lamps above them. The ceiling is flat and the lamps never move, so no second drawing is
//    needed: follow the mirrored line of sight up to the ceiling and look in a small map whether a lamp hangs there. How shiny a surface
//    is, the model says in the fourth value of its vertex colour (1 = matt, 0 = mirror).

const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); none.needsUpdate = true;
const U = { uDark: { value: 0 }, uLampPos: { value: new THREE.Vector3() }, uLampDir: { value: new THREE.Vector3(0, 0, -1) }, uShine: { value: none as THREE.Texture }, uBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uLevels: { value: new THREE.Vector3(0, 100, 2.62) } };
let shineWidth = 1;
const SHINE = `
#if defined(USE_COLOR_ALPHA) || defined(GLASS)
{
  #ifdef GLASS
  float shine = 0.7;
  #else
  float shine = 1.0 - vColor.a;
  #endif
  if (shine > 0.02 && uBox.z > 1.5) {
    vec3 V = normalize(vDarkPos - cameraPosition), N = normalize(cross(dFdx(vDarkPos), dFdy(vDarkPos))); if (dot(N, V) > 0.0) N = -N;
    vec3 M = N; if (N.y > 0.9) M = normalize(N + vec3(sin(vDarkPos.x * 5.1 + sin(vDarkPos.z * 3.3)), 0.0, sin(vDarkPos.z * 4.7 + sin(vDarkPos.x * 2.9))) * 0.004);
    vec3 R = reflect(V, M); float edge = pow(1.0 - max(dot(-V, N), 0.0), 5.0), upper = step(uLevels.y - 0.3, vDarkPos.y), top = uLevels.z + mix(uLevels.x, uLevels.y, upper), lamp = 0.0;
    if (R.y > 0.03 && vDarkPos.y < top) {
      float far = (top - vDarkPos.y) / R.y; vec2 q = (vDarkPos.xz + R.xz * far - uBox.xy) / uBox.zw, here = (vDarkPos.xz + N.xz * 0.06 - uBox.xy) / uBox.zw; ivec2 s = textureSize(uShine, 0);
      int a = int(texelFetch(uShine, ivec2(q * vec2(s)), 0).b * 255.0 + 0.5), b = int(texelFetch(uShine, ivec2(here * vec2(s)), 0).b * 255.0 + 0.5); if (upper > 0.5) { a = a & 15; b = b & 15; } else { a = a >> 4; b = b >> 4; }
      if (a == b && a > 0) { vec2 l = textureLod(uShine, q, clamp(log2(1.0 + far * 0.55), 0.0, 4.0)).rg; lamp = mix(l.x, l.y, upper) * smoothstep(16.0, 5.0, far); }
    }
    outgoingLight = mix(outgoingLight, vec3(0.80, 0.80, 0.78), shine * edge * 0.75) + vec3(1.0, 0.98, 0.94) * lamp * shine * (0.34 + 0.9 * edge);
  }
}
#endif`;
export const dark = {
  /** Set before the first patch: leave the reflections out of the shaders altogether (headsets). */
  plain: false,
  /** Teach a material about the dark and the shine. Call before it is first drawn. glass: a window pane, which has no vertex colours to ask. */
  patch(m: THREE.Material, glass = false) {
    if (m.userData.dark) return m; m.userData.dark = true;
    if (glass) { (m as THREE.MeshBasicMaterial).defines = { GLASS: '' }; m.customProgramCacheKey = () => 'glass'; }
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDarkPos;').replace('#include <project_vertex>', '#include <project_vertex>\nvDarkPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDarkPos; uniform float uDark; uniform vec3 uLampPos; uniform vec3 uLampDir; uniform sampler2D uShine; uniform vec4 uBox; uniform vec3 uLevels;')
        .replace('#include <opaque_fragment>', (dark.plain ? '' : SHINE) + '\nif (uDark > 0.0) { vec3 q = vDarkPos - uLampPos; float r = length(q), c = dot(q / max(r, 0.001), uLampDir); float lit = 0.012 + 1.15 * smoothstep(0.78, 0.96, c) / (1.0 + 0.16 * r * r); outgoingLight *= mix(1.0, lit, uDark); }\n#include <opaque_fragment>');
    };
    return m;
  },
  /** The map of the lamps: box = [x0, z0, x1, z1] in metres, floors = the two floor heights, ceiling = metres above them. */
  shine(map: THREE.Texture, box: number[], floors: number[], ceiling: number) { map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.flipY = false; U.uShine.value = map; U.uBox.value.set(box[0], box[1], shineWidth = box[2] - box[0], box[3] - box[1]); U.uLevels.value.set(floors[0], floors[1] ?? 100, ceiling); },
  /** Slow graphics: no reflections (they cost about a seventh of the time). */
  fancy(on: boolean) { U.uBox.value.z = on ? shineWidth : 0; },
  set(on: boolean) { U.uDark.value = on ? 1 : 0; },
  get on() { return U.uDark.value > 0; },
  /** The lamp sits on the drone's camera. */
  lamp(cam: THREE.Camera) { cam.getWorldDirection(U.uLampDir.value); U.uLampPos.value.copy(cam.position); }
};
