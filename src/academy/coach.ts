import type { Sticks, InputSource } from '../input';
import type { KeyBinds } from './controls';
import { keyName } from './controls';

// Which keys fly the drone, in the picture, until you have used each of them. Then it goes and stays away.

export interface CoachView { /** 0..1, for the fade. */ k: number; pad: boolean; mode1: boolean; groups: { label: string; keys: [string, string]; on: number; done: boolean }[]; stick: Sticks }
const AXES = ['throttle', 'yaw', 'pitch', 'roll'] as const, LABELS = ['Up · down', 'Turn', 'Forward · back', 'Sideways'];
const ENOUGH = 0.6, MIN = 0.25;

export class Coach {
  private used = [0, 0, 0, 0]; private k = 0; private rest = 1.2; private source: InputSource | null = null; private now: Sticks = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  /** known: the kinds of controller you can already fly with. */
  constructor(private known: () => string[], private learnt: (source: string) => void) { }
  /** A new flight: what you did not use yet is shown again. */
  begin() { this.used = [0, 0, 0, 0]; this.k = 0; this.rest = 1.2; }
  update(dt: number, s: Sticks, source: InputSource, flying: boolean) {
    if (source !== this.source) { this.source = source; this.begin(); } this.now = s;
    const all = this.used.every(u => u >= ENOUGH), known = this.known().includes(source);
    if (flying && !all && !known) { AXES.forEach((a, i) => { if (Math.abs(s[a]) > MIN) this.used[i] += dt; }); if (this.used.every(u => u >= ENOUGH)) this.learnt(source); }
    if (all) this.rest -= dt;
    const want = flying && (all ? this.rest > 0 : !known); this.k = Math.min(1, Math.max(0, this.k + (want ? dt * 3 : -dt * 2)));
  }
  view(keys: KeyBinds, stickMode: number): CoachView | null {
    if (this.k <= 0) return null; const n = (a: keyof KeyBinds, b: keyof KeyBinds): [string, string] => [keyName(keys[a]), keyName(keys[b])], pairs = [n('throttleUp', 'throttleDown'), n('yawLeft', 'yawRight'), n('pitchFwd', 'pitchBack'), n('rollLeft', 'rollRight')], sign = [1, -1, 1, -1];
    return { k: this.k, pad: this.source !== 'keyboard', mode1: stickMode === 1, stick: this.now, groups: AXES.map((a, i) => ({ label: LABELS[i], keys: pairs[i], on: Math.abs(this.now[a]) > MIN ? Math.sign(this.now[a]) * sign[i] : 0, done: this.used[i] >= ENOUGH })) };
  }
}
