import type * as THREE from 'three';

// All sounds are made here, no files. Far and off to one side sounds far and off to one side.
type At = { gain: number; pan: number };
export class Sound {
  private c: AudioContext | null = null; private out!: GainNode; private noise!: AudioBuffer; private hum: { o: OscillatorNode[]; g: GainNode; f: BiquadFilterNode } | null = null; private ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 }; private last = 0;
  volume = 0.7;
  start() {
    if (this.c) { void this.c.resume(); return; } const c = this.c = new AudioContext(), lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; this.out = c.createGain(); this.out.gain.value = this.volume; this.out.connect(lim).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 500; const o = [82, 123.5, 165.6].map((hz, i) => { const q = c.createOscillator(); q.type = i === 2 ? 'square' : 'sawtooth'; q.frequency.value = hz; q.connect(f); q.start(); return q; }); f.connect(g).connect(this.out); this.hum = { o, g, f };
  }
  set(v: number) { this.volume = v; if (this.c) this.out.gain.setTargetAtTime(v, this.c.currentTime, 0.03); }
  close() { void this.c?.close().catch(() => null); this.c = null; this.hum = null; }
  hush(on: boolean) { if (this.c) void (on ? this.c.suspend() : this.c.resume()); }
  listen(p: THREE.Vector3, yaw: number) { this.ear = { x: p.x, y: p.y, z: p.z, rx: Math.cos(yaw), rz: -Math.sin(yaw) }; }
  private at(p?: THREE.Vector3): At { if (!p) return { gain: 1, pan: 0 }; const e = this.ear, x = p.x - e.x, y = p.y - e.y, z = p.z - e.z, d = Math.hypot(x, y, z); return { gain: 1 / (1 + (d / 13) ** 1.6), pan: d < 0.5 ? 0 : Math.max(-0.9, Math.min(0.9, (x * e.rx + z * e.rz) / d)) }; }
  private chain(a: At, k: number) { const c = this.c!, g = c.createGain(), p = c.createStereoPanner(); g.gain.value = a.gain * k; p.pan.value = a.pan; g.connect(p).connect(this.out); return g; }
  private hiss(into: AudioNode, t: number, type: BiquadFilterType, f0: number, f1: number, k: number, len: number, q = 0.8) { const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(k, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f).connect(g).connect(into); s.start(t, Math.random() * 0.8); s.stop(t + len + 0.02); }
  private tone(into: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, k: number, len: number) { const c = this.c!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(k, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(into); o.start(t); o.stop(t + len + 0.02); }
  private go(p: THREE.Vector3 | undefined, k: number, f: (into: AudioNode, t: number) => void, least = 0.02) { if (!this.c || this.c.state !== 'running') return; const a = this.at(p); if (a.gain * k < least) return; f(this.chain(a, k), this.c.currentTime); }
  gun(p?: THREE.Vector3, hot = false) { const k = 0.94 + Math.random() * 0.12; this.go(p, p ? 0.5 : 0.34, (i, t) => { this.hiss(i, t, 'bandpass', 2600 * k, 700, 0.9, 0.07); this.tone(i, t, 'triangle', (hot ? 330 : 210) * k, 55, 1, 0.09); this.hiss(i, t, 'highpass', 5000, 3000, 0.25, 0.03); }); }
  hit(n: number) { this.go(undefined, 0.3, (i, t) => { this.tone(i, t, 'square', 1150 + Math.min(10, n) * 70, 900, 0.5, 0.045); this.tone(i, t, 'sine', 2300, 1900, 0.5, 0.05); }); }
  hurt() { this.go(undefined, 0.6, (i, t) => { this.tone(i, t, 'triangle', 190, 70, 1, 0.12); this.hiss(i, t, 'lowpass', 1400, 300, 0.8, 0.1); }); }
  kill() { this.go(undefined, 0.4, (i, t) => { [660, 880, 1320].forEach((f, k) => this.tone(i, t + k * 0.07, 'triangle', f, f, 0.8, 0.22)); }); }
  boom(p: THREE.Vector3, big = true) { this.go(p, big ? 1.5 : 1, (i, t) => { this.hiss(i, t, 'lowpass', 2400, 90, 1, big ? 0.9 : 0.55); this.tone(i, t, 'sine', 120, 32, 1.2, big ? 0.6 : 0.35); }); }
  rocket(p?: THREE.Vector3) { this.go(p, 0.6, (i, t) => { this.hiss(i, t, 'bandpass', 500, 2200, 1, 0.45, 1.2); this.tone(i, t, 'sawtooth', 130, 60, 0.5, 0.25); }); }
  dash(p?: THREE.Vector3) { this.go(p, 0.5, (i, t) => { this.hiss(i, t, 'bandpass', 700, 3800, 1, 0.24, 1.4); this.tone(i, t, 'sine', 160, 420, 0.5, 0.18); }); }
  pick(kind: string) { this.go(undefined, 0.38, (i, t) => { (kind === 'over' ? [392, 523, 659, 1047] : [523, 784]).forEach((f, k) => this.tone(i, t + k * 0.06, 'triangle', f, f * 1.01, 0.8, 0.25)); }); }
  warn() { if (!this.c || this.c.currentTime - this.last < 0.16) return; this.last = this.c.currentTime; this.go(undefined, 0.3, (i, t) => this.tone(i, t, 'square', 1480, 1480, 0.6, 0.07)); }
  tick(go = false) { this.go(undefined, 0.35, (i, t) => this.tone(i, t, 'triangle', go ? 1046 : 523, go ? 1046 : 523, 1, go ? 0.4 : 0.12)); }
  end(won: boolean) { this.go(undefined, 0.45, (i, t) => { (won ? [523, 659, 784, 1047] : [440, 392, 330]).forEach((f, k) => this.tone(i, t + k * 0.13, 'triangle', f, f, 1, 0.45)); }); }
  motor(speed: number, on: boolean) { const h = this.hum, c = this.c; if (!h || !c) return; const t = c.currentTime; h.g.gain.setTargetAtTime(on ? 0.035 + speed * 0.0012 : 0, t, 0.08); h.f.frequency.setTargetAtTime(420 + speed * 34, t, 0.08); h.o.forEach((o, i) => o.frequency.setTargetAtTime([82, 123.5, 165.6][i] * (1 + speed * 0.017), t, 0.1)); }
}
