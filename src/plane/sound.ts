import type { CraftId } from './craft';
import type { Fighter } from './fighter';
import type { Heli } from './heli';
import { KT, type Airplane } from './physics';

/** Four-cylinder engine and propeller, jet, afterburner, rotor and turbine, wind, stall horn, tyres. All synthesised. */
export class PlaneSound {
  volume = 0.8; private c: AudioContext | null = null; private out!: GainNode; private eng: OscillatorNode[] = []; private eg!: GainNode; private lp!: BiquadFilterNode; private wind!: GainNode; private wf!: BiquadFilterNode; private horn!: GainNode; private tyre!: GainNode; private star!: GainNode; private noise!: AudioBuffer; private al!: OscillatorNode; private ag!: GainNode; private roar!: GainNode; private grind!: GainNode;
  private thump!: GainNode; private chop!: OscillatorNode; private whine!: OscillatorNode; private wg!: GainNode; private burn!: GainNode; private bf!: BiquadFilterNode;
  constructor(public kind: CraftId = 'sky') {}
  /** You sit in another aircraft now: what only the last one had goes quiet. */
  become(k: CraftId) { this.kind = k; const c = this.c; if (c) for (const g of [this.thump, this.wg, this.burn, this.roar, this.grind, this.horn, this.star, this.eg]) g.gain.setTargetAtTime(0, c.currentTime, 0.05); }
  start() {
    if (this.c) { void this.c.resume(); return; } let c: AudioContext; try { c = new AudioContext(); } catch { return; } this.c = c; this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination); this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const G = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; }, N = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(to); s.start(); return b; };
    this.eg = G(0, this.out); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.connect(this.eg); for (const [k, t, v] of [[1, 'sawtooth', 0.5], [0.5, 'triangle', 0.5], [2, 'sawtooth', 0.16], [0.25, 'sine', 0.4]] as const) { const o = c.createOscillator(); o.type = t; o.connect(G(v, this.lp)); o.start(); (o as unknown as { k: number }).k = k; this.eng.push(o); } N('bandpass', 260, 0.7, G(0.5, this.lp));
    this.wind = G(0, this.out); this.wf = N('lowpass', 500, 0.4, this.wind); this.tyre = G(0, this.out); N('bandpass', 1100, 3, this.tyre); this.star = G(0, this.out); N('bandpass', 420, 4, this.star); this.horn = G(0, this.out); for (const f of [742, 1120]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(G(0.3, this.horn)); o.start(); }
    this.ag = G(0, this.out); this.al = c.createOscillator(); this.al.type = 'square'; this.al.connect(this.ag); this.al.start(); this.roar = G(0, this.out); N('lowpass', 420, 0.3, this.roar); { this.whine = c.createOscillator(); this.whine.type = 'triangle'; this.wg = G(0, this.out); this.whine.connect(this.wg); this.whine.start(); }
    { /* each blade pushes air past you: noise and a low tone, opened and closed by the rotor */ this.thump = G(0, this.out); const gate = G(0.35, this.thump); N('lowpass', 190, 1.2, gate); const low = c.createOscillator(); low.type = 'sine'; low.frequency.value = 62; low.connect(G(0.55, gate)); low.start(); this.chop = c.createOscillator(); this.chop.type = 'sawtooth'; const d = c.createGain(); d.gain.value = 0.42; this.chop.connect(d).connect(gate.gain); this.chop.start(); }
    { this.burn = G(0, this.out); this.bf = N('lowpass', 150, 0.8, this.burn); N('bandpass', 62, 1.6, G(1.6, this.burn)); }
    this.grind = G(0, this.out); N('bandpass', 700, 1.2, this.grind);
  }
  update(a: Airplane, on: boolean, inside: boolean, alarm: 'fire' | 'warn' | null = null, scrape = false) {
    const c = this.c; if (!c) return; const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.06) => p.setTargetAtTime(v, t, k), jet = this.kind === 'jet' || this.kind === 'viper', f = jet ? 90 + a.rpm / 2700 * 330 : a.rpm / 60 * 2, v = a.ias / KT; set(this.out.gain, on ? this.volume : 0, 0.1); for (const o of this.eng) set(o.frequency, Math.max(4, f * (o as unknown as { k: number }).k)); const run = a.running ? 1 : a.rpm > 40 ? 0.25 : 0;
    if (this.kind === 'heli' || this.kind === 'viper') {
      if (this.kind === 'heli') { const h = a as Heli, w = Math.max(0.02, h.rotor); set(this.chop.frequency, w * 13.2); set(this.thump.gain, Math.min(1.1, w * w * (0.35 + Math.min(1.2, h.thrust / 12700) * 0.5 + h.ring * 0.5)) * (inside ? 0.8 : 1.25)); set(this.whine.frequency, a.running ? 1150 + h.torque * 130 : 1150 * Math.max(0.05, w * 0.3), 0.5); set(this.wg.gain, a.running ? (inside ? 0.012 : 0.03) : 0, 0.5); }
      else { const h = a as Fighter; set(this.roar.gain, (0.05 + 0.5 * h.n1 ** 2) * (inside ? 0.45 : 1.2)); set(this.burn.gain, h.burn * (inside ? 0.8 : 1.5), 0.12); set(this.bf.frequency, 130 + h.burn * 120); set(this.whine.frequency, 420 + h.n1 * 1500, 0.2); set(this.wg.gain, (h.dead ? 0.003 : 0.014) * (inside ? 1 : 1.4) * (0.3 + h.n1), 0.2); set(this.grind.gain, scrape ? 0.8 : 0, 0.03); }
      this.common(a, t, on, alarm, set, v); return;
    }
    const q = t % 1; set(this.al.frequency, alarm === 'fire' ? (t % 0.24 < 0.12 ? 820 : 640) : 520, 0.004); set(this.ag.gain, on && (alarm === 'fire' ? q < 0.75 : alarm === 'warn' && t % 0.5 < 0.22) ? 0.05 : 0, 0.01); set(this.roar.gain, jet ? (0.05 + 0.75 * (a.rpm / 2700) ** 2) * (inside ? 0.5 : 1.3) : 0); set(this.grind.gain, scrape ? 0.8 : 0, 0.03);
    set(this.eg.gain, (jet ? 0.16 : 1) * run * (0.12 + 0.3 * a.ctl.throttle) * (inside ? 1 : 1.3)); set(this.lp.frequency, (inside ? 320 : 900) + a.ctl.throttle * (inside ? 700 : 1800)); set(this.wind.gain, Math.min(0.5, (v / 130) ** 2 * 0.32 + a.flap / 30 * v / 900), 0.2); set(this.wf.frequency, 260 + v * 7, 0.2); set(this.tyre.gain, a.squeal * 0.35, 0.02); set(this.star.gain, a.ctl.starter && a.ctl.master && !a.running ? 0.5 : 0, 0.02);
    set(this.horn.gain, !a.onGround && v > 25 && a.alpha > a.hornAt ? 0.16 : 0, 0.02);
  }
  /** Alarm, wind, tyres: the same in every aircraft. */
  private common(a: Airplane, t: number, on: boolean, alarm: 'fire' | 'warn' | null, set: (p: AudioParam, v: number, k?: number) => void, v: number) { set(this.eg.gain, 0); set(this.al.frequency, 520, 0.004); set(this.ag.gain, on && alarm && t % 0.5 < 0.22 ? 0.05 : 0, 0.01); set(this.wind.gain, this.kind === 'heli' ? Math.min(0.3, (v / 120) ** 2 * 0.2) : Math.min(0.5, (v / 420) ** 2 * 0.4 + (a as Fighter).spoil * v / 2500), 0.2); set(this.wf.frequency, 260 + v * (this.kind === 'heli' ? 6 : 3.2), 0.2); set(this.tyre.gain, a.squeal * 0.35, 0.02); }
  private blip(f: number, d: number, v: number, type: OscillatorType = 'triangle') { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + d); o.connect(g).connect(this.out); o.start(); o.stop(c.currentTime + d); }
  click() { this.blip(1800, 0.03, 0.2, 'square'); } ding() { this.blip(880, 0.25, 0.14); } 
  /** Three short beeps and a long one. */ count(go: boolean) { this.blip(go ? 1320 : 660, go ? 0.5 : 0.16, 0.22); }
  /** A friend's aircraft going past. */
  flyby(kind: CraftId): Passing | null { return this.c ? new Passing(this.c, this.noise, this.out, kind) : null; }
  /** The voice of the aircraft. Silent where the browser has no voices; the same words are on the screen. */
  say(s: string) { try { const u = new SpeechSynthesisUtterance(s); u.lang = 'en-US'; u.rate = 1.15; u.volume = this.volume; if (s.length < 4) speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no voice here */ } }
  crash(k = 1) { const c = this.c; if (!c) return; const s = c.createBufferSource(), g = c.createGain(), b = c.createBiquadFilter(); s.buffer = this.noise; b.frequency.value = 600; g.gain.setValueAtTime(this.volume * k, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.9); s.connect(b).connect(g).connect(c.destination); s.start(); s.stop(c.currentTime + 1); }
}

/** What you hear of another aircraft: its note, its roar, where it is, and the drop in pitch as it goes by. */
export class Passing {
  private g: GainNode; private pan: StereoPannerNode | null; private osc: OscillatorNode; private src: AudioBufferSourceNode; private f: BiquadFilterNode; private note: number; private loud: number;
  constructor(private c: AudioContext, noise: AudioBuffer, out: AudioNode, kind: CraftId) {
    const [note, tone, band, wide, loud] = ({ sky: [78, 0.5, 300, 0.25, 1], heli: [13.2, 0.9, 170, 0.6, 1.1], viper: [210, 0.06, 260, 1.5, 2.4], jet: [330, 0.05, 380, 0.9, 1.9] } as const)[kind]; this.note = note; this.loud = loud; this.g = c.createGain(); this.g.gain.value = 0; this.pan = c.createStereoPanner?.() ?? null; if (this.pan) this.g.connect(this.pan).connect(out); else this.g.connect(out);
    this.osc = c.createOscillator(); this.osc.type = 'sawtooth'; this.osc.frequency.value = note; const t = c.createGain(); t.gain.value = tone; this.osc.connect(t).connect(this.g); this.src = c.createBufferSource(); this.src.buffer = noise; this.src.loop = true; this.f = c.createBiquadFilter(); this.f.type = 'bandpass'; this.f.Q.value = 0.6; this.f.frequency.value = band; const n = c.createGain(); n.gain.value = wide; this.src.connect(this.f).connect(n).connect(this.g); this.osc.start(); this.src.start();
  }
  /** d metres away, side -1 … 1, away = m/s of distance growing, power 0 … 1. */
  set(on: boolean, d: number, side: number, away: number, power: number) { const t = this.c.currentTime, k = 343 / Math.max(120, 343 + away); this.g.gain.setTargetAtTime(on ? Math.min(0.5, 14 * this.loud * (0.35 + 0.65 * power) / (d + 25)) * Math.exp(-d / 1800) : 0, t, 0.08); this.osc.frequency.setTargetAtTime(this.note * k, t, 0.06); this.src.playbackRate.setTargetAtTime(k, t, 0.06); this.pan?.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, side)), t, 0.06); }
  stop() { const t = this.c.currentTime; this.g.gain.setTargetAtTime(0, t, 0.05); this.osc.stop(t + 0.4); this.src.stop(t + 0.4); setTimeout(() => { this.g.disconnect(); this.pan?.disconnect(); }, 600); }
}
