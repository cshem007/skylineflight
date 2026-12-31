import * as THREE from 'three';
/** Text on a panel in the headset: takes the sharper, larger copy of the picture. Without this the graphics chip picks a half-size copy and letters go soft. */
export function sharp<T extends THREE.MeshBasicMaterial>(m: T, bias = -0.7): T {
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP\n\tdiffuseColor *= texture2D( map, vMapUv, ${bias.toFixed(2)} );\n#endif`); };
  m.customProgramCacheKey = () => `sharp${bias}`; return m;
}
