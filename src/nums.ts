/** A growing list of numbers that stays small: 4 bytes each, where a normal list takes 8 and leaves old copies behind. For building whole cities on a phone. */
export class Nums<T extends Float32Array | Uint32Array = Float32Array> {
  a: T; length = 0;
  constructor(private K: new (n: number | ArrayLike<number>) => T) { this.a = new K(192); }
  push(...v: number[]) { const n = this.length + v.length; if (n > this.a.length) { const b = new this.K(Math.max(n, Math.ceil(this.a.length * 1.6))); b.set(this.a); this.a = b; } for (let i = 0; i < v.length; i++) this.a[this.length + i] = v[i]; this.length = n; }
  /** The finished numbers. The list is empty afterwards. */
  take() { const r = this.a.slice(0, this.length) as T; this.a = new this.K(0); this.length = 0; return r; }
}
export const floats = () => new Nums(Float32Array as new (n: number | ArrayLike<number>) => Float32Array), ints = () => new Nums<Uint32Array>(Uint32Array as new (n: number | ArrayLike<number>) => Uint32Array);
/** Smallest list of corners that can count to `n`. */
export const small = (i: Uint32Array, n: number) => n > 65535 ? i : new Uint16Array(i);
