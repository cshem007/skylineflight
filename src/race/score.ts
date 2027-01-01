import type { Objective } from '../missions';
import { RaceRun } from './race';

const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
/** A game with your room that runs on the clock and counts points. It uses the rails of a race: one start for everybody, results at the end. */
export abstract class ScoreRun extends RaceRun {
  protected abstract readonly head: string; protected abstract readonly time: number; protected abstract unit(n: number): string;
  abstract banner(): string | null;
  course() { /* no rings */ }
  protected get points() { return this.party.scores.get(this.party.me) ?? 0; }
  /** True when the game is over (and the result is on the screen). */
  protected over(c: number) {
    const left = this.party.state.grid.filter(id => this.party.players.has(id)).length; if (c < this.time && left > 1) return false;
    this.party.finish(this.time); this.finish(true, 0, [], left < 2 ? 'Everybody else left' : '', true); this.refresh(); return true;
  }
  /** What to show in the middle near the end. */
  protected countdown() { const l = this.time - this.elapsed; return l < 10 ? clock(l) : null; }
  protected standing() { const l = this.party.ranking(), a = l[0]; return l.length < 2 || !a.n ? '' : a.id !== this.party.me ? `${a.name} leads with ${this.unit(a.n)}` : l[1].n === a.n ? `Level with ${l[1].name}` : 'You lead'; }
  protected line(detail: string, progress?: number): Objective { const c = this.party.clock(); return c === null || c < 0 ? { title: this.head, detail: c === null ? 'Waiting for everybody to be ready' : 'Get ready' } : { title: `${this.head}  ${clock(this.time - c)}`, detail, progress }; }
  refresh() {
    const r = this.result; if (!r) return; const l = this.party.ranking(), me = this.party.me, top = l.filter(x => x.n === l[0]?.n);
    r.head = this.head; r.best = null; r.newBest = false; if (l.length > 1) r.title = !l[0].n ? 'Nobody scored' : top.length > 1 ? 'A draw' : l[0].id === me ? 'You won!' : `${l[0].name} won`; r.rows = l.map(x => [`${l.findIndex(y => y.n === x.n) + 1}  ${x.name}${x.id === me ? ' (you)' : ''}`, this.unit(x.n)]);
  }
}
