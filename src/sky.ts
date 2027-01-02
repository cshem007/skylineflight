import * as THREE from 'three';

// The sky is baked into one panorama (sun, clouds, stars, haze) and only re-baked when the light changes,
// so it costs one texture read per pixel in flight, on Quest too. The same bake gives reflections.
export interface SkyState { sun: THREE.Vector3; top: THREE.Color; hor: THREE.Color; day: number; dusk: number; cloud: number; seed: number; }

export class Sky {
  mesh: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget; private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private bakeScene = new THREE.Scene(); private bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private envScene = new THREE.Scene(); private pmrem: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null;

  constructor(private renderer: THREE.WebGLRenderer, lite: boolean) {
    const W = lite ? 2048 : 4096;
    this.rt = new THREE.WebGLRenderTarget(W, W / 2, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter });
    this.rt.texture.wrapS = THREE.RepeatWrapping;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { sun: { value: new THREE.Vector3() }, top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, day: { value: 1 }, dusk: { value: 0 }, cloud: { value: 0.4 }, seed: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        varying vec2 vUv; uniform vec3 sun, top, hor; uniform float day, dusk, cloud, seed;
        float h2(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++){ s += a * vn(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= .5; } return s; }
        void main(){
          float phi = vUv.x * 6.2831853, th = (1. - vUv.y) * 3.14159265;            // same layout as SphereGeometry
          vec3 d = vec3(-cos(phi) * sin(th), cos(th), sin(phi) * sin(th));
          float up = max(d.y, 0.), mu = max(dot(d, sun), 0.);
          vec3 c = mix(hor, top, 1. - exp(-up * 3.6));
          c = mix(c, hor * 1.08, exp(-up * 14.) * .7);                               // haze along the horizon
          vec3 sc = mix(vec3(1., .93, .82), vec3(1., .5, .22), dusk);
          float vis = 1. - smoothstep(.62, 1., cloud);
          c += sc * (pow(mu, 6.) * .10 + pow(mu, 60.) * .22 + pow(mu, 700.) * .7) * (.2 + .8 * day) * vis * smoothstep(-.1, .05, sun.y);
          c += sc * smoothstep(.99975, .99988, mu) * 14. * vis * day;                // the disc
          float night = 1. - day;                                                    // stars
          if (night > .3 && d.y > 0.){ vec2 g = vec2(phi * 90. * max(sin(th), .15), th * 90.); vec2 id = floor(g); float r = h2(id + 7.); if (r > .985) c += vec3(.8,.9,1.) * smoothstep(.12, .0, length(fract(g) - .5)) * (night - .3) * (r - .985) * 70. * vis; }
          if (d.y > .015){                                                            // two cloud layers on a flat ceiling
            vec2 p = d.xz / (d.y + .09);
            float n = fbm(p * 1.15 + seed), n2 = fbm(p * 1.15 + seed + sun.xz * .11), w = fbm(p * .45 - seed * .7);
            float dens = smoothstep(1. - cloud * .92, 1.32 - cloud * .75, n + w * .42);
            float lit = clamp(.62 + (n - n2) * 3.2, .25, 1.15);
            vec3 cc = mix(hor * .55 + .02, mix(vec3(1.02), sc * 1.05, dusk * .75), lit) * (.05 + .95 * day);
            cc += sc * pow(mu, 9.) * .35 * day * (1. - dens * .6);
            float ci = smoothstep(.52, .95, fbm(p * vec2(.55, 2.2) * .8 + 9.)) * .28 * (1. - cloud * .6);    // thin cirrus
            c = mix(c, mix(hor, vec3(1.), .6) * (.06 + .94 * day), ci * smoothstep(.05, .3, d.y));
            c = mix(c, cc, dens * smoothstep(.015, .14, d.y) * .94);
          }
          if (d.y < 0.) c = mix(hor, vec3(.10, .105, .11) * (.15 + .85 * day), smoothstep(-.045, -.13, d.y));
          gl_FragColor = vec4(c, 1.);
        }` }));
    this.quad.frustumCulled = false; this.bakeScene.add(this.quad);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), new THREE.MeshBasicMaterial({ map: this.rt.texture, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.mesh.renderOrder = -1;
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ map: this.rt.texture, side: THREE.BackSide, toneMapped: false })));
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  /** Gives the graphics memory back. */
  free() { this.rt.dispose(); this.env?.dispose(); this.pmrem.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); }
  /** Re-bake for a new light state; returns the reflection texture. */
  bake(s: SkyState) {
    const u = this.quad.material.uniforms, r = this.renderer, prev = r.getRenderTarget(), xr = r.xr.enabled;
    u.sun.value.copy(s.sun).normalize(); u.top.value.copy(s.top); u.hor.value.copy(s.hor); u.day.value = s.day; u.dusk.value = s.dusk; u.cloud.value = s.cloud; u.seed.value = s.seed;
    r.xr.enabled = false; r.setRenderTarget(this.rt); r.render(this.bakeScene, this.bakeCam);
    const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0.01, 0.1, 100); old?.dispose();
    r.setRenderTarget(prev); r.xr.enabled = xr;
    return this.env.texture;
  }
}
