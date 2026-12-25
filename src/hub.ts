import { mode, modeName } from './modes';
import { isTouch } from './touch';
import { DRONES } from './drones';
import { OPTIONS, settings, type SettingsValues } from './settings';
import { log, rank, MEDAL_COLOR } from './logbook';
import { bestOf } from './missions';
import './hub.css';
import { anyDialog } from './controllerui';

/** The laptop home screen: everything the VR panel does, as a normal flat interface over the live city. */
export interface HubState { droneIdx: number; missionIdx: number }
export interface HubHost {
  state: HubState;
  onChange(): void;                 // drone or mission changed (swap the 3D model, save)
  launch(): void;
  openMap(): void;
  drawMap(cv: HTMLCanvasElement): string;   // paints the small route map, returns its summary text
  enterVR(): void;
  mountWorlds(el: HTMLElement): void;
  controller(): void;
  city(): void;
  cityName(): string;
  race?: { open(): void; label(): string };
}
interface M { id: string; name: string; text: string; manual?: boolean }
export const MISSIONS: M[] = [
  { id: 'free', name: 'Free ride', text: 'No rules. Explore the city and land when you are done.' },
  { id: 'gates', name: 'Gate run', text: 'Twelve rings against the clock. Race the ghost of your best run.' },
  { id: 'photo', name: 'Photo hunt', text: 'Find five rooftop beacons, frame each one and hold still.' },
  { id: 'los', name: 'Line of sight', text: 'Fly from the ground. Lose sight of the drone and you lose points.' },
  { id: 'last10', name: 'Last 10 %', text: 'Low battery, strong wind, far from home. Land on the pad.' },
  { id: 'route', name: 'My route', text: 'Fly the waypoints you placed on the map.' },
  { id: 'freestyle', name: 'Freestyle Skypark', text: 'A floating arena for flips, dives and combos.', manual: true }
];
export const LINE: Record<string, string> = { avata2: 'Ducted FPV. Built for gaps and dives.', mini4pro: 'Light camera drone with obstacle braking.', mavic3pro: 'Heavy, fast and steady.', neo: 'Tiny and fully guarded. Weak in wind.' };
const VIEWS: [SettingsValues['view'], string][] = [['fpv', 'FPV'], ['los', 'Line of sight']];
const seg = (key: string, items: [string, string, boolean, boolean][]) => `<div class="seg" role="group">${items.map(([v, n, on, off]) => `<button type="button" data-set="${key}" data-v="${v}" aria-pressed="${on}"${off ? ' disabled' : ''}>${n}</button>`).join('')}</div>`;
const time = (s: number) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h} h ` : ''}${m} min`; };

export function logbookHtml() {
  const r = rank(), n = Object.values(log.medals), c = (k: string) => n.filter(x => x === k).length;
  return `<div class="rank"><b>${r.name}</b><span>${log.xp} XP</span></div><div class="bar xp"><i style="width:${Math.round(r.progress * 100)}%"></i></div>
<div class="next">${log.flights ? (r.next ? `${r.left} XP to ${r.next}` : 'Top rank reached') : 'Your first flight starts the log'}</div>
<dl><div><dt>Air time</dt><dd>${time(log.seconds)}</dd></div><div><dt>Distance</dt><dd>${(log.metres / 1000).toFixed(1)} km</dd></div><div><dt>Flights</dt><dd>${log.flights}</dd></div><div><dt>Top speed</dt><dd>${Math.round(log.topSpeed * 3.6)} km/h</dd></div></dl>
<div class="medals"><span class="m g">${c('gold')}</span><span class="m s">${c('silver')}</span><span class="m b">${c('bronze')}</span><em>gold · silver · bronze</em></div>`;
}

export class Hub {
  el = document.createElement('div');
  private dlg = document.createElement('dialog');
  open = false; vr = false;
  /** Drag on the drone: extra turn in radians. */
  spin = 0; dragging = false;
  private $ = (s: string) => this.el.querySelector(s) as HTMLElement;

  constructor(private host: HubHost) {
    this.el.id = 'hub'; this.el.hidden = true;
    this.el.innerHTML = `
<header><div class="logo"><svg width="24" height="24" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="7" cy="7" r="4"/><circle cx="21" cy="7" r="4"/><circle cx="7" cy="21" r="4"/><circle cx="21" cy="21" r="4"/><path d="M10 10l8 8M18 10l-8 8"/></svg><b>Skyline FPV</b></div><button type="button" class="citychip" data-a="city"></button>
<nav><button type="button" data-a="modes" class="modebtn">Mode: ${modeName}</button><a href="./plane.html${mode === 'screen' ? '?mode=screen' : ''}">Fly a plane</a><button type="button" data-a="log" class="rankbtn"></button><button type="button" data-a="ctl">Controller</button><button type="button" data-a="settings">Settings</button><button type="button" data-a="full">Full screen</button><button type="button" data-a="vr" hidden>Enter VR</button></nav>
<time><b></b><span></span></time></header>
<section class="missions" aria-label="Missions"></section>
<div class="stage" title="Drag to turn the drone"></div>
<section class="drone"><button type="button" data-a="prev" aria-label="Previous drone">‹</button><div class="who" aria-live="polite"></div><button type="button" data-a="next" aria-label="Next drone">›</button></section>
<section class="setup"><button type="button" class="map" data-a="map" aria-label="Edit route on the map"><canvas width="560" height="320"></canvas><span><b class="route"></b><i>Edit route</i></span></button><div class="opts"></div>
<button type="button" class="launch" data-a="launch">Launch<kbd>Enter</kbd></button></section>
<footer></footer>`;
    document.body.append(this.el, this.dlg); this.dlg.id = 'hubdlg';
    this.dlg.innerHTML = '<div class="dh"><h2></h2><button type="button" data-a="close" aria-label="Close">✕</button></div><div class="db"></div>';
    const click = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === this.dlg) this.dlg.close(); return; }
      if (e.detail > 0) b.blur();                    // mouse click: give Enter back to Launch
      if (b.dataset.m) this.pick('missionIdx', +b.dataset.m);
      else if (b.dataset.set) this.set(b.dataset.set, b.dataset.v!);
      else if (b.dataset.a) this.act(b.dataset.a);
    };
    this.el.addEventListener('click', click); this.dlg.addEventListener('click', click);
    this.dlg.addEventListener('close', () => { if (this.open) this.render(); });
    const st = this.$('.stage'); let x = 0;
    st.addEventListener('pointerdown', e => { this.dragging = true; x = e.clientX; st.setPointerCapture(e.pointerId); });
    st.addEventListener('pointermove', e => { if (this.dragging) { this.spin += (e.clientX - x) * 0.01; x = e.clientX; } });
    for (const n of ['pointerup', 'pointercancel']) st.addEventListener(n, () => { this.dragging = false; });
    addEventListener('keydown', e => {
      if (!this.open || anyDialog() || e.repeat && e.code === 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      const c = e.code, t = e.target as HTMLElement;
      if (c === 'ArrowLeft') this.act('prev'); else if (c === 'ArrowRight') this.act('next');
      else if (c === 'ArrowUp') this.move(-1); else if (c === 'ArrowDown') this.move(1);
      else if (c === 'Enter' && !t.closest('button')) this.act('launch'); else if (c === 'KeyM') this.act('map'); else return;
      e.preventDefault();
    });
    { const c = this.$('.citychip'), i = document.createElement('i'); c.textContent = host.cityName(); i.textContent = 'Change city'; c.append(i); }
    setInterval(() => this.clock(), 1000); this.clock();
    document.addEventListener('fullscreenchange', () => { this.$('[data-a=full]').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });
  }
  show() { const was = this.open; this.open = true; this.el.hidden = false; this.render(); if (!was) { this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter'); } }
  hide() { this.open = false; this.el.hidden = true; if (this.dlg.open) this.dlg.close(); }
  get dialogOpen() { return anyDialog(); }
  move(d: number) { this.pick('missionIdx', (this.host.state.missionIdx + d + MISSIONS.length) % MISSIONS.length); }

  act(a: string) {
    const s = this.host.state;
    if (a === 'prev' || a === 'next') this.pick('droneIdx', (s.droneIdx + (a === 'next' ? 1 : -1) + DRONES.length) % DRONES.length);
    else if (a === 'launch') this.host.launch();
    else if (a === 'map') this.host.openMap(); else if (a === 'race') this.host.race?.open();
    else if (a === 'vr') this.host.enterVR(); else if (a === 'ctl') this.host.controller(); else if (a === 'city') this.host.city();
    else if (a === 'close') this.dlg.close();
    else if (a === 'full') {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen().then(() => (navigator as Navigator & { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard?.lock?.(['Escape'])).catch(() => null);   // Esc then opens the menu instead of leaving full screen
    }
    else if (a === 'log') this.dialog('Pilot logbook', b => { b.innerHTML = logbookHtml() + (log.recent.length ? `<h3>Last flights</h3><ul>${log.recent.slice(0, 8).map(r => `<li><span>${MISSIONS.find(m => m.id === r.m)?.name ?? (r.m === 'race' ? 'Race' : r.m)}</span><span>${r.d}</span><span>${Math.floor(r.s / 60)}:${String(r.s % 60).padStart(2, '0')}</span><span>${r.medal ?? ''}</span></li>`).join('')}</ul>` : ''); });
    else if (a === 'settings') this.dialog('Settings', b => { b.innerHTML = '<div class="opt"></div><div class="worlds"></div>'; this.options(); this.host.mountWorlds(b.querySelector('.worlds')!); });
  }
  private dialog(title: string, fill: (b: HTMLElement) => void) { this.dlg.querySelector('h2')!.textContent = title; fill(this.dlg.querySelector('.db')!); this.dlg.showModal(); }
  private options() {
    const skip = ['view', 'startMode', 'screen', 'remote'];       // goggles sizes only matter in VR
    this.dlg.querySelector('.opt')!.innerHTML = OPTIONS.filter(o => !skip.includes(o.key)).map(o => `<div class="or"><div><b>${o.label}</b><p>${o.help}</p></div>${seg(o.key, o.choices.map((c, i) => [String(i), o.names[i], settings.v[o.key] === c, false]))}</div>`).join('');
  }
  private set(key: string, v: string) {
    const o = OPTIONS.find(o => o.key === key), val = key === 'view' || key === 'startMode' ? v : o!.choices[+v];
    settings.set(key as 'view', val as 'fpv'); if (this.dlg.open) this.options(); else this.setup();
  }
  private pick(k: keyof HubState, v: number) { if (this.host.state[k] === v) return; const d = v - this.host.state[k]; this.host.state[k] = v; this.host.onChange(); this.render(); this.el.classList.remove('enter'); const e = k === 'droneIdx' ? this.$('.who') : this.$('.missions [aria-pressed=true] .mt'); e.classList.remove('swap', 'swapl'); void e.offsetWidth; e.classList.add(d > 0 ? 'swap' : 'swapl'); }
  private clock() { const n = new Date(); this.$('time b').textContent = n.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); this.$('time span').textContent = n.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); }

  render() {
    const s = this.host.state, d = DRONES[s.droneIdx];
    this.$('[data-a=vr]').hidden = !this.vr; this.$('.rankbtn').innerHTML = `${rank().name} <span>${log.xp} XP</span>`;
    const race = this.host.race ? `<button type="button" class="racebtn" data-a="race"><span class="mn">${this.host.race.label()}</span></button>` : '';
    this.$('.missions').innerHTML = (isTouch ? race : '') + MISSIONS.map((m, i) => {
      const on = i === s.missionIdx, md = log.medals[m.id], best = bestOf(m.id, d.id);
      return `<button type="button" data-m="${i}" aria-pressed="${on}"><span class="mn">${m.name}${md ? `<i class="dot" style="background:${MEDAL_COLOR[md]}" title="${md} medal"></i>` : ''}</span>${best ? `<span class="best">${best}</span>` : ''}${on ? `<span class="mt">${m.text}</span>` : ''}</button>`;
    }).join('') + (isTouch ? '' : race);
    if (isTouch) { const l = this.$('.missions'), b = l.querySelector<HTMLElement>('[aria-pressed=true]'); if (b && l.scrollHeight > l.clientHeight) l.scrollTop = b.offsetTop - l.offsetTop - l.clientHeight / 2 + b.offsetHeight / 2; }
    const top = Math.max(...d.modes.map(m => m.vmax));
    this.$('.who').innerHTML = `<h1>${d.name}</h1><p>${LINE[d.id] ?? d.cls}</p><ul><li><b>${Math.round(top * 3.6)}</b> km/h</li><li><b>${d.flightTimeMin}</b> min</li><li><b>${Math.round(d.mass * 1000)}</b> g</li></ul>`;
    this.setup();
    this.$('.route').textContent = this.host.drawMap(this.el.querySelector('canvas')!);
  }
  private setup() {
    const s = this.host.state, d = DRONES[s.droneIdx], m = MISSIONS[s.missionIdx], los = m.id === 'los', view = los ? 'los' : settings.v.view === 'los' ? 'los' : 'fpv';
    const has = (id: string) => d.modes.some(x => x.id === id), man = m.manual && has('M'), start = man ? 'M' : has(settings.v.startMode) ? settings.v.startMode : 'N';
    this.$('.opts').innerHTML = `<label>View</label>${seg('view', VIEWS.map(([v, n]) => [v, n, view === v, los && v !== 'los']))}<label>Start in</label>${seg('startMode', d.modes.filter(x => x.id !== 'C').map(x => [x.id, x.name, start === x.id, !!man && x.id !== 'M']))}<label>Weather</label>${seg('weather', (OPTIONS.find(o => o.key === 'weather')!.names).map((n, i) => { const v = OPTIONS.find(o => o.key === 'weather')!.choices[i]; return [String(i), n, settings.v.weather === v, false]; }))}`;
    this.$('footer').innerHTML = m.manual && !has('M') ? '<span class="warn">Skypark tricks need Manual mode: pick Avata 2 or Neo.</span>' : '<span><kbd>←</kbd> <kbd>→</kbd> drone</span><span><kbd>↑</kbd> <kbd>↓</kbd> mission</span><span><kbd>M</kbd> route map</span>';
  }
}
