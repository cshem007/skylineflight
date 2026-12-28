import { settings } from '../settings';

/** One motor sound for the whole fleet, with a small accent per drone: small propellers a little higher, big ones a little lower.
 *  pitch = idle note in Hz (all within about half an octave), beat = how far the two tones rub against each other (cents), bright = tone, air = propeller hiss. */
interface Voice { pitch: number; beat: number; bright: number; air: number }
const v = (pitch: number, beat: number, bright: number, air: number): Voice => ({ pitch, beat, bright, air });
const VOICE: Record<string, Voice> = {
  pip: v(194, 10, 1.1, 0.26), pebble: v(187, 18, 0.88, 0.42), gnat: v(181, 8, 1.18, 0.28), drift: v(175, 24, 0.9, 0.46), bolt: v(169, 6, 1.22, 0.34), comet: v(163, 15, 1.15, 0.3),
  razor: v(158, 20, 1.08, 0.33), wren: v(152, 7, 0.86, 0.3), magpie: v(147, 12, 0.9, 0.36), nomad: v(142, 17, 1, 0.38), goliath: v(137, 28, 0.96, 0.44), beetle: v(132, 22, 0.84, 0.4)
};
VOICE.whoop = VOICE.pip;      // the Academy's trainer

/** Somebody else's drone: the same motor sound, placed left or right of you, louder when close, with the pitch drop of something flying past. */
export class Flyby {
  private o1: OscillatorNode; private o2: OscillatorNode; private n: AudioBufferSourceNode; private filt: BiquadFilterNode; private g: GainNode; private pan: StereoPannerNode; private V: Voice;
  constructor(private ctx: AudioContext, noise: AudioBuffer, out: AudioNode, drone: string) {
    const V = this.V = VOICE[drone] ?? VOICE.drift, c = ctx, og = c.createGain(), ng = c.createGain(), nf = c.createBiquadFilter();
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = c.createOscillator(); this.o2.type = 'square'; this.o2.detune.value = V.beat; og.gain.value = 0.18;
    this.n = c.createBufferSource(); this.n.buffer = noise; this.n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.6; ng.gain.value = V.air;
    this.filt = c.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.Q.value = 2; this.g = c.createGain(); this.g.gain.value = 0; this.pan = c.createStereoPanner();
    this.o1.connect(og); this.o2.connect(og); og.connect(this.filt); this.n.connect(nf).connect(ng).connect(this.filt); this.filt.connect(this.g).connect(this.pan).connect(out); this.o1.start(); this.o2.start(); this.n.start(0, Math.random() * 1.9);
  }
  /** dist m, side -1 (left) .. 1 (right), ahead -1 (behind) .. 1, away = how fast the distance grows, m/s */
  set(on: boolean, throttle: number, dist: number, side: number, ahead: number, away: number) {
    const t = this.ctx.currentTime, V = this.V, doppler = 343 / (343 + Math.max(-90, Math.min(90, away * 1.5))), f = V.pitch * (1 + throttle * 2.2) * doppler;      // a touch more than real, so you notice it
    this.o1.frequency.setTargetAtTime(f, t, 0.04); this.o2.frequency.setTargetAtTime(f * 1.5, t, 0.04);
    this.filt.frequency.setTargetAtTime((700 + throttle * 2200) * V.bright * (ahead < 0 ? 1 + ahead * 0.4 : 1) / (1 + dist / 60), t, 0.06);      // duller from behind and from far away
    this.g.gain.setTargetAtTime(on ? (0.28 + throttle * 0.18) / (1 + dist / 7) * Math.max(0, 1 - dist / HEAR) : 0, t, 0.05); this.pan.pan.setTargetAtTime(side * 0.9, t, 0.05);
  }
  stop() { const t = this.ctx.currentTime; this.g.gain.setTargetAtTime(0, t, 0.05); for (const s of [this.o1, this.o2, this.n]) s.stop(t + 0.4); this.o1.onended = () => this.pan.disconnect(); }
}
/** Further than this (m) you do not hear them. */
const HEAR = 60;

// All sound is synthesised: motors (pitch follows throttle), wind past the airframe,
// and short cues (beeps, chime, shutter, crash). No audio files to download.
export class MotorSound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private gain!: GainNode; private o1!: OscillatorNode; private o2!: OscillatorNode; private filt!: BiquadFilterNode;
  private windGain!: GainNode; private windFilt!: BiquadFilterNode;
  private noiseBuf!: AudioBuffer;
  private air!: GainNode; private voice = '';
  private lastBeep = 0;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext(); this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = settings.v.volume; this.master.connect(ctx.destination);
    settings.onChange(() => this.master.gain.setTargetAtTime(settings.v.volume, ctx.currentTime, 0.05));
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // motors
    this.gain = ctx.createGain(); this.gain.gain.value = 0;
    this.filt = ctx.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.frequency.value = 1200; this.filt.Q.value = 2;
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square'; this.o2.detune.value = 14;
    const noise = ctx.createBufferSource(); noise.buffer = this.noiseBuf; noise.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 900; nf.Q.value = 0.6;
    const ng = this.air = ctx.createGain(); ng.gain.value = 0.35; this.voice = '';
    const og = ctx.createGain(); og.gain.value = 0.18;
    this.o1.connect(og); this.o2.connect(og); og.connect(this.filt); noise.connect(nf).connect(ng).connect(this.filt);
    this.filt.connect(this.gain).connect(this.master);
    this.o1.start(); this.o2.start(); noise.start();

    // wind rush
    const wn = ctx.createBufferSource(); wn.buffer = this.noiseBuf; wn.loop = true;
    this.windFilt = ctx.createBiquadFilter(); this.windFilt.type = 'lowpass'; this.windFilt.frequency.value = 400;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wn.connect(this.windFilt).connect(this.windGain).connect(this.master); wn.start();
  }

  /** throttle 0..1, drone id (which voice), airspeed m/s, wash 0..1 */
  update(throttle: number, running: boolean, drone = '', airspeed = 0, wash = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, V = VOICE[drone] ?? VOICE.drift, base = V.pitch;
    if (drone && drone !== this.voice) { this.voice = drone; this.o2.detune.setTargetAtTime(V.beat, t, 0.02); this.air.gain.setTargetAtTime(V.air, t, 0.02); }
    const f = base + throttle * (base * 2.2) + (wash ? (Math.random() - 0.5) * 60 * wash : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.05); this.o2.frequency.setTargetAtTime(f * 1.5, t, 0.05);
    this.filt.frequency.setTargetAtTime((700 + throttle * 2200) * V.bright, t, 0.08);
    this.gain.gain.setTargetAtTime(running ? 0.08 + throttle * 0.1 : 0, t, running ? 0.08 : 0.3);
    const w = running ? Math.min(1, airspeed / 25) : 0;
    this.windGain.gain.setTargetAtTime(w * w * 0.35, t, 0.2); this.windFilt.frequency.setTargetAtTime(300 + w * 1600, t, 0.2);
  }

  /** A voice for another drone (null until sound is running). */
  flyby(drone: string) { return this.ctx ? new Flyby(this.ctx, this.noiseBuf, this.master, drone) : null; }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.25, when = 0, slide = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  private burst(dur: number, freq: number, vol: number) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + dur);
  }

  /** Low-battery beeps like the real remote: faster when critical. Call every frame; it rate-limits itself. */
  lowBattery(level: 'low' | 'critical' | null) {
    if (!this.ctx || !level) return; const now = this.ctx.currentTime, gap = level === 'critical' ? 0.6 : 2.2;
    if (now - this.lastBeep < gap) return; this.lastBeep = now;
    this.tone(2400, 0.08, 'square', 0.08); if (level === 'critical') this.tone(2400, 0.08, 'square', 0.08, 0.15);
  }
  chat() { this.tone(740, 0.08, 'sine', 0.16); this.tone(988, 0.12, 'sine', 0.16, 0.08); }
  /** up: that many steps higher, so that a row of rings climbs a scale. */
  chime(up = 0) { const k = 2 ** ([0, 2, 4, 7, 9][up % 5] / 12 + Math.floor(up / 5)); this.tone(880 * k, 0.18, 'triangle', 0.22); this.tone(1320 * k, 0.28, 'triangle', 0.2, 0.09); }
  /** One star on the result screen, i = 0, 1, 2. */
  star(i: number) { this.tone([784, 988, 1319][i] ?? 1319, 0.35, 'triangle', 0.22); this.tone(([784, 988, 1319][i] ?? 1319) * 2, 0.2, 'sine', 0.08, 0.02); }
  /** Race start lights: three low, one high. */
  count(go: boolean) { this.tone(go ? 1046 : 523, go ? 0.5 : 0.16, 'square', 0.12); }
  /** Plastic on plastic. k = 0..1 how hard. */
  bump(k: number) { this.burst(0.09, 2600, 0.35 + k * 0.5); this.tone(150 + 60 * k, 0.12, 'triangle', 0.25 + k * 0.25); }
  shutter() { this.burst(0.05, 6000, 0.5); this.burst(0.07, 3000, 0.35); }
  crash() { this.burst(0.45, 500, 0.9); this.tone(90, 0.4, 'sine', 0.5, 0, 0.5); }
  success() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.18, i * 0.11)); }
  fail() { this.tone(330, 0.3, 'sawtooth', 0.12); this.tone(220, 0.45, 'sawtooth', 0.12, 0.25); }
  pause() { void this.ctx?.suspend(); }
}
