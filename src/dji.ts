// DJI RC-N1 / N2 / N3 (the remotes without a screen) over a USB cable.
// They are not joysticks: they answer on a serial port in DJI's own framing ("DUML"). We ask for the stick positions
// and hand them to the game as one more gamepad, so flying, menus and calibration need nothing special.
// The protocol is not published by DJI; the numbers below follow community work (mDjiController and RCSimBridge).
import { saveStore, store } from './academy/controls';

export const DJI_ID = 'DJI RC-N (USB)';
const KEY = 'skyline.dji', POLL_MS = 25;       // the remote measures its sticks every 25 ms

function crc(bytes: ArrayLike<number>, n: number, poly: number, seed: number) {
  let c = seed;
  for (let i = 0; i < n; i++) { c ^= bytes[i]; for (let b = 0; b < 8; b++) c = c & 1 ? (c >>> 1) ^ poly : c >>> 1; }
  return c;
}
/** One request from "the app" (0x0A) to the remote (0x06), command set 0x06. */
export function frame(cmd: number, payload: number[] = []) {
  const n = 13 + payload.length, f = new Uint8Array(n);
  f.set([0x55, n & 255, (n >> 8) | 4]); f[3] = crc(f, 3, 0x8c, 0x77);
  f.set([0x0a, 0x06, 0xeb, 0x34, 0x40, 0x06, cmd, ...payload], 4);
  const c = crc(f, n - 2, 0x8408, 0x3692); f[n - 2] = c & 255; f[n - 1] = c >> 8;
  return f;
}
/** Cuts a byte stream into checked frames; returns what is left over. */
export function split(buf: number[], each: (f: number[]) => void): number[] {
  for (;;) {
    const at = buf.indexOf(0x55); if (at < 0) return [];
    if (at) buf = buf.slice(at);
    if (buf.length < 4) return buf;
    const n = (buf[1] | (buf[2] << 8)) & 0x3ff;
    if (n < 13 || crc(buf, 3, 0x8c, 0x77) !== buf[3]) { buf = buf.slice(1); continue; }
    if (buf.length < n) return buf;
    if (crc(buf, n - 2, 0x8408, 0x3692) !== (buf[n - 2] | (buf[n - 1] << 8))) { buf = buf.slice(1); continue; }
    each(buf.slice(0, n)); buf = buf.slice(n);
  }
}
/** Stick reply to axes in the order roll, pitch, throttle, yaw, camera dial; each -1..1, up and right positive. */
export function sticks(f: number[]): number[] | null {
  if (f[9] !== 0x06 || f[10] !== 0x01 || f.length < 29) return null;
  return [13, 16, 19, 22, 25].map(i => Math.max(-1, Math.min(1, ((f[i] | (f[i + 1] << 8)) - 1024) / 660)));      // raw 364..1684
}

interface Port { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null; }
interface Serial { requestPort(): Promise<Port>; getPorts(): Promise<Port[]>; }
const serial = (navigator as unknown as { serial?: Serial }).serial;

if (serial) document.documentElement.classList.add('serial');
export const dji = { supported: !!serial, state: 'off' as 'off' | 'connecting' | 'on', note: '' };
const pad = { id: DJI_ID, index: 0, connected: true, mapping: '', axes: [0, 0, 0, 0, 0], buttons: [] as GamepadButton[], timestamp: 0 };
let live = false, stop: (() => Promise<void>) | null = null;

const real = navigator.getGamepads?.bind(navigator);
Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => live ? [pad as unknown as Gamepad, ...(real?.() ?? [])] : real?.() ?? [] });
const announce = (type: 'gamepadconnected' | 'gamepaddisconnected') => { const e = new Event(type); Object.defineProperty(e, 'gamepad', { value: pad }); dispatchEvent(e); };

/** Sticks spring back to the middle; turning the camera dial right is "take off / OK", left is "come home / back". */
function firstTime() {
  if (store.pads[DJI_ID]) return;
  const ax = (i: number) => ({ i, center: 0, pos: 1, neg: -1 });
  store.pads[DJI_ID] = { id: DJI_ID, layout: 'custom', throttleSprings: true, axes: { roll: ax(0), pitch: ax(1), throttle: ax(2), yaw: ax(3) }, buttons: { arm: { kind: 'axis', i: 4, dir: 1 }, back: { kind: 'axis', i: 4, dir: -1 } } };
  saveStore();
}

export async function disconnect() { try { localStorage.removeItem(KEY); } catch { /* private window */ } await stop?.(); }

/** Ask for the port (needs a tap or click), or reuse one the browser already allowed. */
export async function connect(known?: Port) {
  if (!serial || dji.state !== 'off') return;
  dji.state = 'connecting'; dji.note = '';
  let port: Port;
  try { port = known ?? await serial.requestPort(); await port.open({ baudRate: 115200 }); }
  catch (e) { dji.state = 'off'; if (!known && (e as Error).name !== 'NotFoundError') dji.note = 'The port would not open. Close DJI apps and other tabs that use the remote, then try again.'; return; }
  const writer = port.writable!.getWriter(), reader = port.readable!.getReader();
  let buf: number[] = [], heard = 0, busy = false, closed = false; const began = performance.now();
  const send = (f: Uint8Array) => { if (busy || closed) return; busy = true; writer.write(f).then(() => { busy = false; }, () => void end('The remote was unplugged.')); };
  const end = async (note: string) => {
    if (closed) return; closed = true; clearInterval(poll); stop = null;
    try { await reader.cancel(); } catch { /* already gone */ }
    try { reader.releaseLock(); writer.releaseLock(); await port.close(); } catch { /* already gone */ }
    dji.state = 'off'; dji.note = note; if (live) { live = false; announce('gamepaddisconnected'); }
  };
  stop = () => end('');
  const poll = setInterval(() => {
    const now = performance.now();
    if (now - (heard || began) > 3000) return void end(heard ? 'The remote stopped answering.' : 'No answer on that port. Turn the remote on, use its bottom USB-C socket, and if two DJI entries are listed pick the other one.');
    if (heard && now - heard > 300) pad.axes.fill(0);      // never keep flying on an old stick position
    send(frame(0x01));
  }, POLL_MS);
  send(frame(0x24, [1]));      // "simulator mode": without it some remotes report centred sticks
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read(); if (done || closed) break;
        buf = split(buf.concat([...value]), f => {
          const a = sticks(f); if (!a) return;
          pad.axes = a; pad.timestamp = heard = performance.now();
          if (!live) { live = true; dji.state = 'on'; try { localStorage.setItem(KEY, '1'); } catch { /* private window */ } firstTime(); announce('gamepadconnected'); }
        });
      }
    } catch { /* unplugged */ }
    void end('The remote was unplugged.');
  })();
}

// used before and still allowed: connect by itself, also after moving between the drone and plane pages
try { if (serial && localStorage.getItem(KEY)) void serial.getPorts().then(p => { if (p[0]) void connect(p[0]); }); } catch { /* private window */ }
