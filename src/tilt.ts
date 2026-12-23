// Steering by tilting the phone. Gravity tells which way is up, so it works in any screen position and has no drift.
// Neutral is however you hold the phone when you start, or when you tap Level.

const clamp = (v: number) => Math.max(-1, Math.min(1, v)), D = Math.PI / 180;

export class Tilt {
  on = false; bank = 0; pitch = 0;          // -1..1. bank: right side down = +1. pitch: top towards you (screen up) = +1, nose up
  private roll = 0; private lean = 0; private r0 = 0; private p0 = 0; private seen = 0; private want = true;
  /** Must run inside a tap: iPhones ask for permission. Returns a problem in plain words, or null. */
  async start(): Promise<string | null> {
    const E = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined; if (!E) return 'This phone has no motion sensor.';
    if (E.requestPermission) try { if (await E.requestPermission() !== 'granted') return 'Motion access was refused. Allow it in Settings, Safari, or use your thumb.'; } catch { return 'Tap the switch once more to allow motion.'; }
    if (!this.on) addEventListener('deviceorientation', this.read); this.on = true; this.level(); await new Promise(r => setTimeout(r, 700)); if (this.seen) return null; this.stop(); return 'No motion sensor answered. Use your thumb.';
  }
  stop() { removeEventListener('deviceorientation', this.read); this.on = false; this.bank = this.pitch = 0; this.seen = 0; }
  /** The way you hold it now flies straight. */
  level() { this.want = true; this.bank = this.pitch = 0; }
  private read = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return; this.seen++; const b = e.beta * D, g = e.gamma * D, ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);       // "up" as the phone feels it
    const a = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * D, sx = ux * Math.cos(a) - uy * Math.sin(a), sy = ux * Math.sin(a) + uy * Math.cos(a);                  // turned to the way the screen stands
    this.roll = -Math.asin(clamp(sx)); this.lean = Math.atan2(uz, Math.max(0.02, sy)); if (this.want) { this.want = false; this.r0 = Math.max(-0.2, Math.min(0.2, this.roll)); this.p0 = this.lean; }
    const dead = (v: number) => Math.abs(v) < 0.07 ? 0 : Math.sign(v) * (Math.abs(v) - 0.07) / 0.93, k = 0.45; this.bank += (dead(clamp((this.roll - this.r0) / (30 * D))) - this.bank) * k; this.pitch += (dead(clamp((this.lean - this.p0) / (22 * D))) - this.pitch) * k; if (Math.abs(this.bank) < 0.004) this.bank = 0; if (Math.abs(this.pitch) < 0.004) this.pitch = 0;
  };
}
