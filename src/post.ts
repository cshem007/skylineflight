import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

// The camera look on High graphics, screens only (never in a headset): lights bloom, corners darken a little, dither instead of banding,
// and a touch of blur towards the edges when you fly fast. One pass for the picture, a small one for the glow, one to finish.
export class Post {
  private c: EffectComposer; private rp: RenderPass; private bloom: UnrealBloomPass; private fin: ShaderPass; private w = 0; private h = 0; private pr = 0;
  constructor(private r: THREE.WebGLRenderer) {
    this.c = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); this.rp = new RenderPass(new THREE.Scene(), new THREE.Camera()); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.28, 0.55, 0.95);
    this.fin = new ShaderPass(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, uSpeed: { value: 0 }, uT: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uSpeed, uT; varying vec2 vUv;
      void main() { vec2 d = vUv - .5; float r = dot(d, d); vec3 c = texture2D(tDiffuse, vUv).rgb; float k = uSpeed * smoothstep(.07, .5, r); if (k > .02) { for (int i = 1; i < 6; i++) c += texture2D(tDiffuse, vUv - d * float(i) * .0085 * k).rgb; c /= 6.; }
        c *= 1. - r * .42; float l = dot(c, vec3(.21, .72, .07)); c = mix(vec3(l), c, 1.07); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + uT, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; }` }));
    this.c.addPass(this.rp); this.c.addPass(this.bloom); this.c.addPass(this.fin);
  }
  render(scene: THREE.Scene, cam: THREE.Camera, night: number, speed: number) {
    const pr = this.r.getPixelRatio(); if (this.w !== innerWidth || this.h !== innerHeight || this.pr !== pr) { this.w = innerWidth; this.h = innerHeight; this.pr = pr; this.c.setPixelRatio(pr); this.c.setSize(this.w, this.h); this.bloom.setSize(this.w * pr / 2, this.h * pr / 2); }
    this.rp.scene = scene; this.rp.camera = cam; this.bloom.strength = 0.16 + night * 0.34; const u = (this.fin.material as THREE.ShaderMaterial).uniforms; u.uSpeed.value = speed; u.uT.value = (u.uT.value + 1.7) % 97; this.c.render();
  }
}
