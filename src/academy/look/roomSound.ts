import { settings } from '../../settings';

/** What the school sounds like when you walk in it: air conditioning, birds behind the windows, your steps with the echo of the place, doors, the elevator's bell.
 *  All made here, no files. Quiet on purpose, and quieter still while you fly. */
export class RoomSound {
  private c: AudioContext | null = null; private out!: GainNode; private bed!: GainNode; private airTone!: BiquadFilterNode; private n!: AudioBuffer; private room!: GainNode; private hall!: GainNode; private dry!: GainNode;
  private at: [number, number, number] | null = null; private gone = 0; private foot = 1; private bird = 3; private where = '';
  /** Call from a click or a key press. */
  start() {
    if (this.c) { void this.c.resume(); return; } const c = this.c = new AudioContext(), R = c.sampleRate;
    this.out = c.createGain(); this.out.gain.value = settings.v.volume; this.out.connect(c.destination); settings.onChange(() => this.out.gain.setTargetAtTime(settings.v.volume, c.currentTime, 0.05));
    this.n = c.createBuffer(1, R * 4, R); const d = this.n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the echo: short and dull in a room full of furniture, long in a tiled hall
    const echo = (len: number, soft: number) => { const b = c.createBuffer(2, R * len, R); for (let k = 0; k < 2; k++) { const e = b.getChannelData(k); let l = 0; for (let i = 0; i < e.length; i++) { const t = i / e.length; l += ((Math.random() * 2 - 1) - l) * (1 - soft * t); e[i] = i < R * 0.008 ? 0 : l * Math.pow(1 - t, 3.2); } } const v = c.createConvolver(), g = c.createGain(); v.buffer = b; g.gain.value = 0; this.dry.connect(v).connect(g).connect(this.out); return g; };
    this.dry = c.createGain(); this.dry.connect(this.out); this.room = echo(0.45, 0.85); this.hall = echo(1.5, 0.7);
    // the air: a soft rush and a very low hum
    this.bed = c.createGain(); this.bed.gain.value = 0; this.bed.connect(this.out); const s = c.createBufferSource(), g = c.createGain(); this.airTone = c.createBiquadFilter(); s.buffer = this.n; s.loop = true; this.airTone.type = 'lowpass'; this.airTone.frequency.value = 420; this.airTone.Q.value = 0.2; g.gain.value = 0.11; s.connect(this.airTone).connect(g).connect(this.bed); s.start();
    const o = c.createOscillator(), h = c.createGain(); o.frequency.value = 98; h.gain.value = 0.006; o.connect(h).connect(this.bed); o.start();
    document.addEventListener('visibilitychange', () => { void (document.hidden ? c.suspend() : c.resume()); });
  }
  private hiss(at: number, dur: number, f0: number, f1: number, vol: number, q: number, to: AudioNode, type: BiquadFilterType = 'bandpass') { const c = this.c!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.n; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 3, dur + 0.05); s.onended = () => g.disconnect(); }
  private tone(at: number, dur: number, f0: number, f1: number, vol: number, to: AudioNode, type: OscillatorType = 'sine') { const c = this.c!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.05); o.onended = () => g.disconnect(); }
  /** One bird outside: two to five short notes, from the left or the right. */
  private sing(vol: number) {
    const c = this.c!, p = c.createStereoPanner(), f = 2300 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4), up = Math.random() < 0.5 ? 1.22 : 0.8; p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.out);
    for (let i = 0; i < n; i++) this.tone(i * (0.11 + Math.random() * 0.06), 0.09, f * (1 + (i % 2) * 0.12), f * up, vol * (0.6 + Math.random() * 0.4), p); setTimeout(() => p.disconnect(), 2500);
  }
  step(run: boolean) { if (!this.c) return; const v = run ? 0.3 : 0.2, k = this.foot = -this.foot; this.hiss(0, 0.07, 260 + k * 25, 110, v * 1.6, 0.7, this.dry); this.hiss(0.012, 0.05, 1500 + k * 180, 900, v * 0.22, 0.8, this.dry); if (Math.random() < 0.12) this.tone(0.02, 0.05, 1900, 2300, 0.012, this.dry, 'triangle'); }
  /** far: how far the door is, in metres. */
  door(open: boolean, far = 0) { if (!this.c) return; const v = 1 / (1 + far / 2.5); if (open) { this.hiss(0, 0.03, 2600, 1500, 0.35 * v, 2, this.dry); this.tone(0.015, 0.05, 420, 260, 0.12 * v, this.dry, 'triangle'); this.hiss(0.06, 0.6, 300, 520, 0.1 * v, 0.8, this.dry); } else { this.hiss(0.6, 0.14, 240, 70, 0.9 * v, 0.6, this.dry); this.hiss(0.62, 0.03, 2200, 1300, 0.25 * v, 2, this.dry); } }
  /** The elevator arrives. */
  bell() { if (!this.c) return; for (const [t, f] of [[0, 1047], [0.24, 784]]) { this.tone(t, 0.9, f, f, 0.12, this.dry); this.tone(t, 0.5, f * 2.01, f * 2, 0.03, this.dry); } }
  /** The school bell: four notes, twice, through every hall. */
  schoolBell() { if (!this.c) return; [659, 523, 587, 392, 392, 587, 659, 523].forEach((f, i) => { const t = i * 0.42 + (i > 3 ? 0.35 : 0), v = 0.075; this.tone(t, 1.1, f, f, v, this.out, 'triangle'); this.tone(t, 0.6, f * 2, f * 2, v * 0.3, this.out); this.tone(t, 0.8, f, f, v * 0.5, this.dry); }); }
  update(dt: number, s: { x: number; y: number; z: number; place: 'room' | 'hall' | 'out'; walking: boolean; flying: boolean }) {
    const c = this.c; if (!c) return; const t = c.currentTime, w = s.place + s.flying;
    if (w !== this.where) { this.where = w; this.bed.gain.setTargetAtTime((s.place === 'room' ? 0.5 : s.place === 'hall' ? 0.3 : 0.12) * (s.flying ? 0.35 : 1), t, 0.5); this.airTone.frequency.setTargetAtTime(s.place === 'room' ? 460 : 300, t, 0.5); this.room.gain.setTargetAtTime(s.place === 'room' ? 0.5 : 0, t, 0.15); this.hall.gain.setTargetAtTime(s.place === 'hall' ? 0.55 : 0, t, 0.15); }
    const d = this.at ? Math.hypot(s.x - this.at[0], s.z - this.at[2]) : 0, run = d > dt * 2.8; this.at = [s.x, s.y, s.z];
    if (s.walking && d > 0.0005 && d < 0.5) { this.gone += d; if (this.gone > (run ? 1.15 : 0.76)) { this.gone = 0; this.step(run); } } else if (d >= 0.5) { this.gone = 0; if (s.walking) this.step(false); } else this.gone = Math.min(this.gone, 0.5);      // a teleport is one step
    if ((this.bird -= dt) < 0) { this.bird = 3 + Math.random() * 9; if (!s.flying) this.sing(s.place === 'out' ? 0.03 : s.place === 'room' ? 0.011 : 0.006); }
  }
}
