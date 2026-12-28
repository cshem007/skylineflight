import * as THREE from 'three';

// Lights out. The school's light is baked into its colours, so switching lamps off does nothing. Instead every
// material asks here how dark it is and whether the drone's lamp shines on it.

const U = { uDark: { value: 0 }, uLampPos: { value: new THREE.Vector3() }, uLampDir: { value: new THREE.Vector3(0, 0, -1) } };
export const dark = {
  /** Teach a material about the dark. Call before it is first drawn. */
  patch(m: THREE.Material) {
    if (m.userData.dark) return m; m.userData.dark = true;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDarkPos;').replace('#include <project_vertex>', '#include <project_vertex>\nvDarkPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDarkPos; uniform float uDark; uniform vec3 uLampPos; uniform vec3 uLampDir;')
        .replace('#include <opaque_fragment>', 'if (uDark > 0.0) { vec3 q = vDarkPos - uLampPos; float r = length(q), c = dot(q / max(r, 0.001), uLampDir); float lit = 0.012 + 1.15 * smoothstep(0.78, 0.96, c) / (1.0 + 0.16 * r * r); outgoingLight *= mix(1.0, lit, uDark); }\n#include <opaque_fragment>');
    };
    return m;
  },
  set(on: boolean) { U.uDark.value = on ? 1 : 0; },
  get on() { return U.uDark.value > 0; },
  /** The lamp sits on the drone's camera. */
  lamp(cam: THREE.Camera) { cam.getWorldDirection(U.uLampDir.value); U.uLampPos.value.copy(cam.position); }
};
