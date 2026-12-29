// DJI RC-N1 / N2 / N3 (the remotes without a screen) over a USB cable.
// They are not joysticks: they answer on a serial port in DJI's own framing ("DUML"). We ask for the stick positions
// and hand them to the game as one more gamepad, so flying, menus and calibration need nothing special.
// Two roads lead in. Bottom socket: a plain serial line, the browser can open it. Top socket (the short phone cable): there the
// remote is the USB host and the phone an "Android accessory". Only an app can open that, so our Android app (android/) does,
// and hands the bytes to this file. The top socket wraps every message, and also tells us about the buttons.
// The protocol is not published by DJI; the numbers below follow community work (mDjiController and RCSimBridge;
// on Android arise-1, dji-rcn1c-flight-deck and dji-sim; the top socket: measured on an RC-N1 by the DMC100-Doom project
// and on an RC-N3 by AStoker's ios-dji-rc-n3-inputs: the same messages, sticks and buttons on both).
import { saveStore, store, type AxisCal, type PadProfile } from './academy/controls';
import { settings } from './settings';

export const DJI_ID = 'DJI RC-N (USB)';
const KEY = 'skyline.dji', POLL_MS = 25;       // the remote measures its sticks every 25 ms

function crc(bytes: ArrayLike<number>, n: number, poly: number, seed: number) {
  let c = seed;
  for (let i = 0; i < n; i++) { c ^= bytes[i]; for (let b = 0; b < 8; b++) c = c & 1 ? (c >>> 1) ^ poly : c >>> 1; }
  return c;
}
/** One request to the remote (0x06), command set 0x06, from a computer (0x0A) or a phone app (0x02). */
export function frame(cmd: number, payload: number[] = [], from = 0x0a) {
  const n = 13 + payload.length, f = new Uint8Array(n);
  f.set([0x55, n & 255, (n >> 8) | 4]); f[3] = crc(f, 3, 0x8c, 0x77);
  f.set([from, 0x06, 0xeb, 0x34, 0x40, 0x06, cmd, ...payload], 4);
  const c = crc(f, n - 2, 0x8408, 0x3692); f[n - 2] = c & 255; f[n - 1] = c >> 8;
  return f;
}
/** The top socket ignores a message without this envelope: a magic word, then the length. */
export function wrap(f: Uint8Array) { const o = new Uint8Array(8 + f.length); o.set([0x55, 0xcc, 0x49, 0x57, f.length & 255, f.length >> 8]); o.set(f, 8); return o; }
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
const axis = (f: number[], i: number) => Math.max(-1, Math.min(1, ((f[i] | (f[i + 1] << 8)) - 1024) / 660));      // raw 364..1684
/** Stick reply to axes in the order roll, pitch, throttle, yaw, camera dial; each -1..1, up and right positive. */
export function sticks(f: number[]): number[] | null {
  return f[9] !== 0x06 || f[10] !== 0x01 || f.length < 29 ? null : [13, 16, 19, 22, 25].map(i => axis(f, i));
}
/** What the top socket sends by itself about 8 times a second: the same sticks, the buttons shutter, photo/video, Fn, pause (return to home), and the switch: 0 Sport, 1 Normal, 2 Cine. */
export function push(f: number[]): { axes: number[]; buttons: boolean[]; sw: number } | null {
  if (f[9] !== 0x06 || f[10] !== 0x05 || f.length < 26) return null;
  return { axes: [11, 13, 15, 17, 19].map(i => axis(f, i)), buttons: [f[23] & 0x40, f[23] & 0x01, f[23] & 0x10, f[22] & 0x08].map(Boolean), sw: (f[22] >> 4) & 3 };
}

interface Port { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null; }
interface Serial { requestPort(): Promise<Port>; getPorts(): Promise<Port[]>; }
interface UsbEnd { direction: 'in' | 'out'; type: string; endpointNumber: number }
interface UsbFace { interfaceNumber: number; alternates: { interfaceClass: number; endpoints: UsbEnd[] }[] }
interface UsbDev {
  vendorId: number; productId: number; productName?: string; configuration: { interfaces: UsbFace[] } | null;
  open(): Promise<void>; close(): Promise<void>; selectConfiguration(n: number): Promise<void>; claimInterface(n: number): Promise<void>;
  controlTransferOut(o: { requestType: 'class'; recipient: 'interface'; request: number; value: number; index: number }, d?: Uint8Array): Promise<unknown>;
  transferOut(e: number, d: Uint8Array): Promise<unknown>; transferIn(e: number, n: number): Promise<{ data?: DataView }>;
}
interface Usb { requestDevice(o: { filters: { vendorId: number }[] }): Promise<UsbDev>; getDevices(): Promise<UsbDev[]>; }
/** Our Android app puts this on the page. ways(): what is plugged in, as JSON. Answers come back through __skylineUsb. */
interface AppUsb { ways(): string; open(id: string): void; write(b64: string): void; close(): void }
interface Way { id: string; top: boolean; name: string }
const app = (window as unknown as { SkylineUsb?: AppUsb }).SkylineUsb;
const nav = navigator as unknown as { serial?: Serial; usb?: Usb };
// Chrome on Android offers Web Serial, but its list of wired ports stays empty on nearly every phone. There we talk to the USB device itself.
// Computers need Web Serial: their own serial driver already holds the device.
const android = /Android/.test(navigator.userAgent), serial = android ? undefined : nav.serial, usb = android && !app ? nav.usb : undefined;

/** An open line to the remote, whichever way the browser gives it. */
interface Link { top?: boolean; name?: string; read(): Promise<Uint8Array | null>; write(f: Uint8Array): Promise<unknown>; close(): Promise<void>; }
async function serialLink(port: Port): Promise<Link> {
  await port.open({ baudRate: 115200 });
  const writer = port.writable!.getWriter(), reader = port.readable!.getReader();
  return {
    read: async () => { const r = await reader.read(); return r.done ? null : r.value; }, write: f => writer.write(f),
    close: async () => { try { await reader.cancel(); } catch { /* already gone */ } try { reader.releaseLock(); writer.releaseLock(); await port.close(); } catch { /* already gone */ } }
  };
}
/** Opens channel n of the remote: anything with a way in and a way out can carry the sticks. Serial data (class 10) first, then the maker's own.
 *  Android apps that read these remotes (arise-1, dji-rcn1c-flight-deck) try them one by one too, because only one answers. */
async function usbLink(d: UsbDev, n: number): Promise<Link> {
  await d.open();
  try {
    if (!d.configuration) await d.selectConfiguration(1);
    const all = d.configuration!.interfaces, end = (i: UsbFace, dir: string) => i.alternates[0].endpoints.find(e => e.direction === dir && e.type === 'bulk')?.endpointNumber, cls = (i: UsbFace) => i.alternates[0].interfaceClass;
    const ways = all.filter(i => end(i, 'in') && end(i, 'out')), data = [...ways.filter(i => cls(i) === 10), ...ways.filter(i => cls(i) !== 10)][n];
    if (!data) throw new Error(`"${(d.productName ?? 'This device').replace(/[<>&"]/g, '')}" (${[d.vendorId, d.productId].map(x => x.toString(16).padStart(4, '0')).join(':')}) has no stick connection`);
    await d.claimInterface(data.interfaceNumber);
    if (cls(data) === 10) {      // say it like a serial cable would: 115200 baud 8N1, and "a terminal is listening". The remote may ignore both.
      const ctl = all.slice(0, all.indexOf(data)).reverse().find(i => cls(i) === 2), index = (ctl ?? data).interfaceNumber;
      try {
        if (ctl) await d.claimInterface(index);
        await d.controlTransferOut({ requestType: 'class', recipient: 'interface', request: 0x20, value: 0, index }, new Uint8Array([0, 0xc2, 1, 0, 0, 0, 8]));
        await d.controlTransferOut({ requestType: 'class', recipient: 'interface', request: 0x22, value: 3, index });
      } catch { /* the sticks can work without it */ }
    }
    const i = end(data, 'in')!, o = end(data, 'out')!;
    return { read: async () => { const { data: v } = await d.transferIn(i, 4096); return v ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : new Uint8Array(); }, write: f => d.transferOut(o, f), close: () => d.close().catch(() => {}) };
  } catch (e) { await d.close().catch(() => {}); throw e; }
}
/** The same line through our Android app, which has already asked the player for permission. */
let fromApp: ((kind: string, data: string) => void) | null = null;
function appLink(w: Way): Promise<Link> {
  return new Promise((ok, no) => {
    const queue: Uint8Array[] = []; let wake: ((v: Uint8Array | null) => void) | null = null, over = false;
    fromApp = (kind, data) => {
      if (kind === 'open') ok({
        top: w.top, name: w.name, read: () => queue.length ? Promise.resolve(queue.shift()!) : over ? Promise.resolve(null) : new Promise(r => { wake = r; }),
        write: async f => { if (over) throw new Error('closed'); app!.write(btoa(String.fromCharCode(...f))); }, close: async () => { over = true; app!.close(); wake?.(null); wake = null; }
      });
      else if (kind === 'data') { const v = Uint8Array.from(atob(data), c => c.charCodeAt(0)); if (wake) { const f = wake; wake = null; f(v); } else queue.push(v); }
      else if (kind === 'closed') { over = true; no(new Error(data)); wake?.(null); wake = null; }
    };
    app!.open(w.id);
  });
}
type Opener = () => Promise<Link>;
const viaSerial = (p: Port): Opener => () => serialLink(p), viaUsb = (d: UsbDev): Opener[] => [0, 1, 2, 3].map(n => () => usbLink(d, n));
/** What the browser may already use without asking. */
const viaApp = () => (JSON.parse(app!.ways()) as Way[]).map(w => () => appLink(w));
async function allowed(): Promise<Opener[]> { return app ? viaApp() : serial ? (await serial.getPorts()).map(viaSerial) : usb ? (await usb.getDevices()).flatMap(viaUsb) : []; }
/** Ask first; other allowed ports follow, because the remote shows up as two and only one of them answers. */
async function choose(): Promise<Opener[]> {
  if (app) return viaApp();
  if (usb) return viaUsb(await usb.requestDevice({ filters: [] }));      // no filter: the list then shows everything the phone sees, so an empty list means cable or phone, not us
  const p = await serial!.requestPort(); return [viaSerial(p), ...(await serial!.getPorts()).filter(o => o !== p).map(viaSerial)];
}

const APPLESS = 'The phone does not see the remote. Switch the remote on, close DJI Fly completely (Settings, Apps, DJI Fly, Force stop), then plug the cable in again. The normal short cable in the top socket is right. If the phone asks which app to use, choose Upsyfly.';
const windows = /Windows/.test(navigator.userAgent), mac = /Macintosh/.test(navigator.userAgent);
const BASICS = 'Switch the remote on, use the USB-C socket at its bottom, and a cable that carries data (many only charge).';
const MISSING = 'Nothing was connected. ' + (android ? 'If the list was empty, the phone does not see the remote. ' + BASICS + ' Some phones need "OTG" switched on in Settings. Still empty? Use a USB-C OTG adapter with a USB-A to USB-C cable. The short phone cable of the remote cannot work here.' : 'Was the remote missing from the list? ') + (android ? '' : windows ? 'Windows needs DJI\'s driver: install DJI Assistant 2 (Consumer Drones Series) once, close it, and plug the remote in again. Then pick "DJI USB VCOM For Protocol".' : mac ? BASICS + ' Press Allow if the Mac asks about the accessory.' : BASICS);
const SILENT = app ? 'The remote is plugged in but does not answer. Close DJI Fly completely (Force stop), switch the remote off and on, then plug it in again.' : 'The port opened, but the remote did not answer. ' + (android ? BASICS + ' Close the DJI Fly app.' : `If the list shows two DJI entries, connect again and pick the other one${windows ? ' ("For Protocol")' : ''}. Otherwise: ${BASICS}`);

if (app || serial || usb) document.documentElement.classList.add('serial');
export const dji = { supported: !!(app || serial || usb), app: !!app, windows, android, state: 'off' as 'off' | 'connecting' | 'on', note: '',
  /** The page says whether the player is flying right now: then the buttons fly, otherwise they work the menus. */ flying: false,
  /** The remote tells us its buttons (always on the top socket). */ keys: false,
  /** Flight mode switch, by mode letter; empty when the remote does not tell. */ sw: '' as '' | 'S' | 'N' | 'C' };
/** The pause button: a tap pauses, holding it brings the drone home, as on the real thing. A press that began in a menu does nothing in the air. */
const pauseKey = { down: false, live: false, at: 0 }, did = { tap: false, hold: false };
function pausing(down: boolean) {
  const now = performance.now(), k = pauseKey;
  if (down && !k.down) { k.live = dji.flying; k.at = now; } else if (down && k.live && now - k.at > 800) { k.live = false; did.hold = true; } else if (!down && k.down && k.live) { k.live = false; did.tap = true; }
  k.down = down;
}
export const take = (what: 'tap' | 'hold') => { const v = did[what]; did[what] = false; return v && dji.flying; };
const pad = { id: DJI_ID, index: 0, connected: true, mapping: '', axes: [0, 0, 0, 0, 0], buttons: [0, 1, 2, 3].map(() => ({ pressed: false, touched: false, value: 0 })) as GamepadButton[], timestamp: 0 };
let live = false, stop: (() => Promise<void>) | null = null;

const real = navigator.getGamepads?.bind(navigator);
Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => live ? [pad as unknown as Gamepad, ...(real?.() ?? [])] : real?.() ?? [] });
const announce = (type: 'gamepadconnected' | 'gamepaddisconnected') => { const e = new Event(type); Object.defineProperty(e, 'gamepad', { value: pad }); dispatchEvent(e); };

/** Which stick is which is the same on every RC-N, so only the middle and the ends (cal, by axis) can differ. Mode 1 has throttle on the right.
 *  Sticks spring back to the middle. In menus the shutter is OK and the pause button is back. */
export function djiProfile(mode1: boolean, cal: Omit<AxisCal, 'i'>[] = []): PadProfile {
  const ax = (i: number): AxisCal => ({ ...(cal[i] ?? { center: 0, pos: 1, neg: -1 }), i });
  return { id: DJI_ID, layout: 'custom', throttleSprings: true, axes: { roll: ax(0), pitch: ax(mode1 ? 2 : 1), throttle: ax(mode1 ? 1 : 2), yaw: ax(3) }, buttons: { arm: { kind: 'button', i: 0 }, back: { kind: 'button', i: 3 } } };
}
/** The buttons of these remotes have fixed jobs, so only the sticks of an older calibration are kept. */
export function firstTime() { const f = djiProfile(settings.v.stickMode === 1), old = store.pads[DJI_ID]; store.pads[DJI_ID] = old ? { ...old, throttleSprings: true, buttons: f.buttons } : f; saveStore(); }

/** Watches for a moment in which nobody touches the sticks. Gives their resting place, or null while they move or are far from the middle. */
export class Rest {
  private n = 0; private t = 0; private lo: number[] = []; private hi: number[] = []; private sum = [0, 0, 0, 0];
  constructor(private limit: number, private ms: number) {}
  add(axes: readonly number[], now: number): number[] | null {
    const v = axes.slice(0, 4); if (this.n) { this.lo = v.map((x, i) => Math.min(x, this.lo[i])); this.hi = v.map((x, i) => Math.max(x, this.hi[i])); }
    if (!this.n || v.some((x, i) => Math.abs(x) > this.limit || this.hi[i] - this.lo[i] > 0.025)) { this.n = 0; this.t = now; this.lo = v; this.hi = v; this.sum = [0, 0, 0, 0]; if (v.some(x => Math.abs(x) > this.limit)) return null; }
    this.n++; this.sum = this.sum.map((s, i) => s + v[i]); return this.n > 5 && now - this.t >= this.ms ? this.sum.map(s => s / this.n) : null;
  }
}
/** Every time the remote connects: if the sticks rest a little beside the middle, that becomes the middle. */
function setCentre(c: number[]) {
  const f = store.pads[DJI_ID]; if (!f) return; let changed = false;
  for (const a of Object.values(f.axes)) if (a.i < 4 && Math.abs(a.center - c[a.i]) > 0.005) { a.center = c[a.i]; changed = true; }
  if (changed) saveStore();
}

export async function disconnect() { try { localStorage.removeItem(KEY); } catch { /* private window */ } await stop?.(); }

/** Ask for the remote (needs a tap or click), or reuse what the browser already allowed. */
export async function connect(known?: Opener[]) {
  if (!dji.supported || dji.state !== 'off') return;
  dji.state = 'connecting'; dji.note = '';
  let list: Opener[];
  try { list = known ?? await choose(); }
  catch (e) { dji.state = 'off'; dji.note = (e as Error).name === 'NotFoundError' ? MISSING : `The browser refused: ${(e as Error).name}.`; return; }
  if (app && !list.length) { dji.state = 'off'; dji.note = known ? '' : APPLESS; return; }
  let note = '';
  for (const open of list) {
    let link: Link;
    try { link = await open(); } catch (e) { note ||= `The remote would not open (${(e as Error).message}). Close DJI apps and other tabs that use the remote, unplug it, plug it in and try again.`; continue; }
    const r = await talk(link); if (r === null) return;      // it answered: from here on talk() looks after the state
    note = r;
  }
  dji.state = 'off'; dji.note = known && !app ? '' : note;      // a quiet try at page load stays quiet
}

/** Runs one line. Gives null as soon as the remote answers, or the reason why it never did. */
function talk(link: Link): Promise<string | null> {
  return new Promise(settle => {
    const top = !!link.top; let n = 0, got = 0; const kinds = new Set<string>(); let polled = -1e9, dial = 0, shut = false, home = false; const press = (i: number, on: boolean) => { (pad.buttons as { pressed: boolean; touched: boolean; value: number }[])[i] = { pressed: on, touched: on, value: +on }; }; const rest = new Rest(0.1, 1000); let looks = 0; let buf: number[] = [], heard = 0, busy = false, closed = false, quiet = 0, tick = performance.now();
    const end = async (note: string) => {
      if (closed) return; closed = true; clearInterval(poll); stop = null; if (live) { live = false; dji.keys = false; dji.sw = ''; pausing(false); did.tap = did.hold = false; for (let i = 0; i < 4; i++) pad.buttons[i] = { pressed: false, touched: false, value: 0 }; announce('gamepaddisconnected'); }
      await link.close(); if (heard) { dji.state = 'off'; dji.note = note; if (app && note) setTimeout(auto, 1500); } settle(note);      // still plugged in? then once more
    };
    const send = (f: Uint8Array) => { if (busy || closed) return; busy = true; link.write(f).then(() => { busy = false; }, () => void end('The remote was unplugged.')); };
    stop = () => end('');
    const poll = setInterval(() => {
      const now = performance.now();
      quiet += Math.min(100, now - tick); tick = now;      // silence counts only while the page is awake: loading a city can freeze it for seconds, and that is not the remote's fault
      if (quiet > (heard || !usb ? app && !heard ? 6000 : 3000 : 1500)) return void end(heard ? 'The remote stopped answering.' : SILENT + (app ? ` Still nothing? Send us a picture of this line: ${(link.name ?? '').replace(/[<>&"]/g, '')}, ${top ? 'top' : 'bottom'} socket, ${got} bytes, ${[...kinds].slice(0, 8).join(' ') || 'no messages'}.` : ''));
      if (heard && now - heard > 300) pad.axes.fill(0);      // never keep flying on an old stick position
      n++; const other = top && !heard && quiet > 1500 ? Math.floor(n / 10) % 3 : 0;      // N1 and N3 answer the first form at once; a remote that does not gets asked in the two other known ways as well
      send(!top || other === 2 ? frame(0x01) : wrap(frame(0x01, [], other ? 0x0a : 0x02)));
    }, top ? 20 : POLL_MS);
    if (!top) send(frame(0x24, [1]));      // "simulator mode": without it some remotes report centred sticks
    void (async () => {
      try {
        for (;;) {
          const v = await link.read(); if (!v || closed) break; got += v.length;
          buf = split(buf.concat([...v]), f => {
            const a = sticks(f), p = push(f), now = performance.now(); if (!heard) kinds.add([f[9], f[10]].map(x => x.toString(16).padStart(2, '0')).join('/')); if (!a && !p) return;
            if (a) polled = now;
            if (p) { press(1, p.buttons[1]); press(2, p.buttons[2]); shut = p.buttons[0]; home = p.buttons[3]; dji.keys = true; dji.sw = (['S', 'N', 'C', ''] as const)[p.sw]; }
            const v = a ?? (now - polled > 300 ? p!.axes : null);      // answers come faster than the push: use the push only when there are none
            if (v) { pad.axes = [...v]; dial = v[4]; if (looks < 300) { looks++; const c = rest.add(v, now); if (c) { looks = 300; setCentre(c); } } /* the first few seconds, counted in answers: loading a city can outlast any clock */ }
            press(0, shut || !dji.keys && dial > 0.5); press(3, home || !dji.keys && dial < -0.5); pausing(home);      // no buttons heard (bottom socket): then the dial is OK to the right and back to the left
            pad.timestamp = heard = now; quiet = 0;
            if (!live) { live = true; dji.state = 'on'; try { localStorage.setItem(KEY, '1'); } catch { /* private window */ } firstTime(); announce('gamepadconnected'); settle(null); }
          });
        }
      } catch { /* unplugged */ }
      void end('The remote was unplugged.');
    })();
  });
}

/** Plugged in is enough, nothing to press. */
const auto = () => { if (app && dji.state === 'off') { const l = viaApp(); if (l.length) void connect(l); } };
// used before and still allowed: connect by itself, also after moving between the drone and plane pages
if (app) {
  (window as unknown as { __skylineUsb: (k: string, d: string) => void }).__skylineUsb = (k, d) => { if (k === 'plug') auto(); else fromApp?.(k, d); };
  setTimeout(auto, 0);
} else try { if (dji.supported && localStorage.getItem(KEY)) void allowed().then(l => { if (l.length) void connect(l); }).catch(() => {}); } catch { /* private window */ }
