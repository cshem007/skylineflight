import type { Cue } from './takeoff';

/** Sounds of the gear, all made here (no files): cloth, zip, props, the goggles' clunk, video static. */
export class GearSound {
  private c: AudioContext | null = null; private out!: GainNode; private n!: AudioBuffer;
  constructor(public volume = 0.5) { }
  /** Call from a click or a key press. */
  start() { if (this.c) { void this.c.resume(); return; } const c = this.c = new AudioContext(); this.out = c.createGain(); this.out.gain.value = this.volume; this.out.connect(c.destination); this.n = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  private hiss(at: number, dur: number, f0: number, f1: number, vol: number, q = 0.8, type: BiquadFilterType = 'bandpass') { const c = this.c!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.n; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02); }
  private tone(at: number, dur: number, f0: number, f1: number, vol: number, type: OscillatorType = 'sine') { const c = this.c!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.02); }
  play(k: Cue | 'step' | 'tap' | 'off') {
    if (!this.c) return;
    if (k === 'shrug') this.hiss(0, 0.45, 500, 1100, 0.22); else if (k === 'bag') { this.tone(0, 0.18, 120, 55, 0.6); this.hiss(0, 0.2, 700, 250, 0.35); }
    else if (k === 'zip') { for (let i = 0; i < 16; i++) this.hiss(i * 0.018, 0.02, 2200 + i * 170, 2600 + i * 170, 0.32, 3); } else if (k === 'spin') { this.tone(0, 0.55, 180, 620, 0.12, 'sawtooth'); this.tone(0.02, 0.5, 270, 930, 0.05, 'square'); this.hiss(0, 0.6, 900, 2600, 0.12); }
    else if (k === 'floor') { this.tone(0, 0.05, 900, 500, 0.25, 'triangle'); this.hiss(0, 0.05, 3000, 1500, 0.3); } else if (k === 'click') { this.hiss(0, 0.03, 4000, 2500, 0.4, 2); this.tone(0.02, 0.09, 1500, 1500, 0.08); this.tone(0.12, 0.12, 2000, 2000, 0.08); }
    else if (k === 'goggles') { this.tone(0, 0.12, 210, 110, 0.5); this.hiss(0, 0.09, 1200, 400, 0.4); } else if (k === 'dive') this.hiss(0, 0.5, 300, 3200, 0.3, 1.2);
    else if (k === 'link') { this.hiss(0, 0.6, 5000, 2500, 0.3, 0.3); for (let i = 0; i < 4; i++) this.tone(0.7 + i * 0.22, 0.05, 1760, 1760, 0.07, 'square'); } else if (k === 'step') this.hiss(0, 0.07, 380, 160, 0.16, 0.9); else if (k === 'tap') this.hiss(0, 0.03, 3000, 1800, 0.2, 1.5); else if (k === 'off') { this.hiss(0, 0.3, 1500, 300, 0.25); this.tone(0.05, 0.1, 130, 190, 0.35); }
  }
}
