import { mode, modeName } from './modes';
import { icon, mark } from './icons';
import { DRONES } from './drones';
import { OPTIONS, settings, type SettingsValues } from './settings';
import { log, rank, MEDAL_COLOR } from './logbook';
import { bestOf } from './missions';
import './hub.css';
import { SKILLS } from './daily/skills';
import { anyDialog } from './controllerui';
import { EASY } from './easy';
import { EXPLORE_CITY, places, progress, stamps } from './explore';
import { appRow, getApp, inApp } from './app';

/** The laptop home screen: everything the VR panel does, as a normal flat interface over the live city. */
export interface HubState { droneIdx: number; missionIdx: number }
export interface HubHost {
  state: HubState;
  /** In a race room every drone flies only once: is this one free? */ free?(i: number): boolean;
  /** Tag: against the computer, or with your room. */ tag?(): void;
  /** Fly to the places of this city. */ findPlaces?(): void;
  /** To the city with places to find: true = you are there, false = on the way (the page loads again). */ explore?(): boolean;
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
  /** The one-minute lesson. */ learn?(): void;
  /** Today's drill. */ daily?: { open(): void; line(): { skill: string; text: string; medal: string | null } };
}
interface M { id: string; name: string; text: string; manual?: boolean }
export const MISSIONS: M[] = [
  { id: 'free', name: 'Free ride', text: 'No rules. Go where you like.' },
  { id: 'gates', name: 'Gate run', text: 'Twelve rings against the clock. Race the ghost of your best run.' },
  { id: 'photo', name: 'Photo hunt', text: 'Find five rooftop beacons, frame each one and hold still.' },
  { id: 'los', name: 'Line of sight', text: 'Fly from the ground. Lose sight of the drone and you lose points.' },
  { id: 'last10', name: 'Last 10 %', text: 'Low battery, strong wind, far from home. Land on the pad.' },
  { id: 'route', name: 'My route', text: 'Fly the waypoints you placed on the map.' },
  { id: 'freestyle', name: 'Freestyle Skypark', text: 'A floating arena for flips, dives and combos.', manual: true }
];
export const drillName = (id: string) => id.startsWith('daily.') ? SKILLS.find(s => s.id === id.slice(6))?.name ?? '' : '';
/** What a line in the logbook is called. */
export const tripName = (id: string) => MISSIONS.find(m => m.id === id)?.name ?? (drillName(id) ? `Drill: ${drillName(id)}` : ({ race: 'With friends', first: 'First flight', tag: 'Tag' } as Record<string, string>)[id] ?? id);
const LEARNED = 'skyline.learned';
export const learned = () => { try { localStorage.setItem(LEARNED, '1'); } catch { /* private window */ } };
export const isNew = () => { try { return !log.flights && !localStorage.getItem(LEARNED); } catch { return !log.flights; } };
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

const hasManual = (i: number) => DRONES[i].modes.some(m => m.id === 'M');
/** Freestyle needs a drone with Manual mode: take the first one that has it. */
export function chooseMission(s: HubState, i: number, free: (k: number) => boolean = () => true) { if (MISSIONS[i].manual && !hasManual(s.droneIdx)) s.droneIdx = Math.max(0, DRONES.findIndex((_, k) => hasManual(k) && free(k))); s.missionIdx = i; }
export const MODE_HELP: Record<string, string> = { E: 'One thumb flies and you cannot crash. Not like a real remote.', N: 'Normal is calm and stops when you let go.', S: 'Sport is fast and brakes late.', M: 'Manual does nothing for you. For flips and dives.' };
/** The next drone nobody else in your room flies. */
export function nextDrone(i: number, d: number, free: (k: number) => boolean = () => true) { const n = DRONES.length; let k = i; do k = (k + d + n) % n; while (k !== i && !free(k)); return k; }
export const startModeOf = (droneIdx: number) => { const d = DRONES[droneIdx]; if (settings.v.easy) return EASY; return d.modes.find(m => m.id === settings.v.startMode) ?? d.modes.find(m => m.id === 'N')!; };
/** The modes you can start in, Easy first. */
export const startModes = (droneIdx: number) => [EASY, ...DRONES[droneIdx].modes.filter(m => m.id !== 'C')];
export function setStartMode(id: string) { settings.set('easy', id === 'E'); if (id !== 'E') settings.set('startMode', id as 'N'); }
/** What the big button will do, in small print. */
export const flyLine = (droneIdx: number) => { const w = OPTIONS.find(o => o.key === 'weather')!; return `${startModeOf(droneIdx).name} mode, ${settings.v.weather === 'clear' ? 'clear sky' : w.names[(w.choices as unknown[]).indexOf(settings.v.weather)].toLowerCase()}`; };

export class Hub {
  el = document.createElement('div');
  private dlg = document.createElement('dialog');
  open = false; vr = false;
  /** Drag on the drone: extra turn in radians. */
  spin = 0; dragging = false;
  private $ = (s: string) => this.el.querySelector(s) as HTMLElement;

  constructor(private host: HubHost) {
    this.el.id = 'hub'; this.el.hidden = true;
    const tile = (a: string, ic: string, name: string) => `<button type="button" class="tile ${a}btn" data-a="${a}">${icon(ic, 26)}<b>${name}</b></button>`;
    this.el.innerHTML = `
<header><div class="logo">${mark(34)}<b>Upsyfly</b></div><nav><button type="button" class="vrbtn" data-a="vr" hidden>${icon('headset', 20)}Enter VR</button><button type="button" class="citychip" data-a="city">${icon('pin', 20)}<span></span></button><button type="button" data-a="menu" aria-label="Menu">${icon('menu', 20)}<span>Menu</span></button></nav></header>
<div class="stage" title="Drag to turn the drone"></div>
<section class="drone"><button type="button" data-a="prev" aria-label="Previous drone">${icon('left', 26)}</button><div class="who" aria-live="polite"></div><button type="button" data-a="next" aria-label="Next drone">${icon('right', 26)}</button></section>
<section class="go"><button type="button" class="launch" data-a="launch"><b>Fly</b><span></span></button><button type="button" class="optline" data-a="options" aria-label="Flight options">${icon('options', 20)}<span></span><b>Change</b></button><p class="first"></p>
<div class="tiles">${tile('learn-page', 'drone', 'Learn')}${host.race ? tile('race', 'race', 'Friends') : ''}${tile('missions', 'missions', 'Missions')}</div></section>`;
    document.body.append(this.el, this.dlg); this.dlg.id = 'hubdlg';
    this.dlg.innerHTML = '<div class="dh"><h2></h2><button type="button" data-a="close" aria-label="Close">' + icon('close', 20) + '</button></div><div class="db"></div>';
    const click = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) { if (e.target === this.dlg) this.dlg.close(); return; }
      if (e.detail > 0) b.blur();                    // mouse click: give Enter back to Launch
      if (b.dataset.m) this.play(+b.dataset.m);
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
      else if (c === 'ArrowUp' || c === 'ArrowDown') this.act('missions');
      else if (c === 'Enter' && !t.closest('button')) this.act('launch'); else if (c === 'KeyM') this.act('map'); else return;
      e.preventDefault();
    });
    this.$('.citychip span').textContent = host.cityName();
    this.dlg.addEventListener('keydown', e => { const d = e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 0; if (d && this.page === 'missions') { this.step(d); e.preventDefault(); } });
  }
  show() { const was = this.open; this.open = true; this.el.hidden = false; this.render(); if (!was) { this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter'); } }
  hide() { this.open = false; this.el.hidden = true; if (this.dlg.open) this.dlg.close(); }
  get dialogOpen() { return anyDialog(); }
  private page = '';
  /** Gamepad and arrow keys: walk through the missions. From the home screen, up or down opens the list. */
  get listing() { return this.dlg.open && this.page === 'missions'; }
  step(d: number) { if (!this.listing) { this.act('missions'); return; } const l = [...this.dlg.querySelectorAll<HTMLElement>('.mgrid button')], i = l.indexOf(document.activeElement as HTMLElement); l[(i + d + l.length) % l.length].focus(); }
  press() { (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#hubdlg .mgrid button')?.click(); }
  /** Straight into a mission. */
  private play(i: number) {
    chooseMission(this.host.state, i, this.host.free); this.host.onChange(); this.dlg.close(); this.host.launch();
  }
  /** Never flown and the lesson not skipped: the big button starts the lesson. */
  private get fresh() { return isNew() && !!this.host.learn; }
  private learn() { learned(); this.dlg.close(); this.host.learn!(); }
  private canManual() { return hasManual(this.host.state.droneIdx); }

  act(a: string) {
    const s = this.host.state;
    if (a === 'prev' || a === 'next') this.pick('droneIdx', nextDrone(s.droneIdx, a === 'next' ? 1 : -1, this.host.free));
    else if (a === 'launch') { if (this.fresh && this.host.learn) this.learn(); else this.play(0); }
    else if (a === 'learn') this.learn(); else if (a === 'easy') { settings.set('easy', true); learned(); this.play(0); }
    else if (a === 'learn-page') this.dialog('Learn', 'learn', b => this.learnPage(b));
    else if (a === 'tag') { this.dlg.close(); this.host.tag?.(); } else if (a === 'places') { this.dlg.close(); this.host.findPlaces?.(); }
    else if (a === 'explore') { if (this.host.explore?.()) this.explore(); }
    else if (a === 'app') { const t = getApp(); if (t) this.dialog('Get the app', 'app', b => { b.innerHTML = t; }); }
    else if (a === 'daily') { this.dlg.close(); this.host.daily?.open(); }
    else if (a === 'map') { this.dlg.close(); this.host.openMap(); } else if (a === 'race') this.host.race?.open();
    else if (a === 'missions') { this.dialog('Missions', 'missions', b => this.missions(b)); (this.dlg.querySelector<HTMLElement>(`[data-m="${this.host.state.missionIdx || 1}"]`))?.focus(); }
    else if (a === 'options') this.dialog('Flight options', 'options', () => this.setup());
    else if (a === 'menu') this.dialog('Menu', 'menu', b => this.menu(b));
    else if (a === 'vr') this.host.enterVR(); else if (a === 'ctl') { this.dlg.close(); this.host.controller(); } else if (a === 'city') this.host.city();
    else if (a === 'close') this.dlg.close();
    else if (a === 'modes') this.dlg.close();          // modes.ts opens its own window
    else if (a === 'full') {
      this.dlg.close();
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen().then(() => (navigator as Navigator & { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard?.lock?.(['Escape'])).catch(() => null);   // Esc then opens the menu instead of leaving full screen
    }
    else if (a === 'log') this.dialog('Pilot logbook', 'log', b => { b.innerHTML = logbookHtml() + (log.recent.length ? `<h3>Last flights</h3><ul>${log.recent.slice(0, 8).map(r => `<li><span>${tripName(r.m)}</span><span>${r.d}</span><span>${Math.floor(r.s / 60)}:${String(r.s % 60).padStart(2, '0')}</span><span>${r.medal ?? ''}</span></li>`).join('')}</ul>` : ''); });
    else if (a === 'settings') this.dialog('Settings', 'settings', b => { b.innerHTML = '<div class="opt"></div><div class="worlds"></div>'; this.options(); this.host.mountWorlds(b.querySelector('.worlds')!); });
  }
  private dialog(title: string, page: string, fill: (b: HTMLElement) => void) { this.page = page; this.dlg.dataset.page = page; this.dlg.querySelector('h2')!.textContent = title; if (!this.dlg.open) this.dlg.showModal(); fill(this.dlg.querySelector('.db')!); this.dlg.scrollTop = 0; }
  /** What there is to find, with the facts you have collected. */
  private explore() {
    const mine = stamps(), l = places();
    this.dialog('Explore Paris', 'explore', b => { b.innerHTML = `<p class="lead">${mine.length === l.length ? 'You found every place. Fly around, or bring a friend.' : 'Fly to the amber light. Every place you find gives you a stamp.'}</p><button type="button" class="launch" data-a="places"><b>Fly</b></button><h3>${mine.length} of ${l.length} places found</h3><ol class="stamps">${l.map(p => mine.includes(p.id) ? `<li class="got">${icon('check', 22)}<div><b>${p.name}</b><p>${p.fact}</p></div></li>` : `<li>${icon('pin', 22)}<div><b>${p.name}</b></div></li>`).join('')}</ol>`; }); this.dlg.querySelector<HTMLElement>('.launch')?.focus();
  }
  private missions(b: HTMLElement) {
    const d = DRONES[this.host.state.droneIdx];
    b.innerHTML = `<div class="mgrid">${this.host.tag ? `<button type="button" data-a="tag">${icon('tag', 30)}<b>Tag</b><span>One drone is it. Get close and pass it on. Alone or with friends.</span></button>` : ''}${MISSIONS.map((m, i) => {
      if (!i) return ''; const md = log.medals[m.id], best = bestOf(m.id, d.id), sw = m.manual && !this.canManual();
      return `<button type="button" data-m="${i}">${icon(m.id, 30)}<b>${m.name}${md ? `<i class="dot" style="background:${MEDAL_COLOR[md]}" title="${md} medal"></i>` : ''}</b><span>${m.text}${sw ? ' <em>Switches you to an FPV drone.</em>' : ''}</span>${best ? `<small>Your best: ${best}</small>` : ''}</button>`;
    }).join('')}${this.host.explore ? `<button type="button" data-a="explore">${icon('pin', 30)}<b>Explore Paris</b><span>Ten real places, each with a story.</span><small>${progress(EXPLORE_CITY)}</small></button>` : ''}</div><button type="button" class="map" data-a="map"><canvas width="560" height="200"></canvas><span><b>Plan your route on the map</b><i class="route"></i></span></button>`;
    b.querySelector('.route')!.textContent = this.host.drawMap(b.querySelector('canvas')!);
  }
  private learnPage(b: HTMLElement) {
    const t = this.host.daily?.line() ?? null, row = (a: string, ic: string, name: string, sub: string) => `<button type="button" data-a="${a}">${icon(ic)}<b>${name}</b><span>${sub}</span></button>`;
    b.innerHTML = `<div class="mlist">${this.host.learn ? row('learn', 'drone', 'First flight', 'The one-minute lesson') : ''}${t ? row('daily', 'day', `Today's drill: ${t.skill}${t.medal ? `<i class="dot" style="background:${MEDAL_COLOR[t.medal as 'gold']}" title="${t.medal} medal"></i>` : ''}`, t.text) : ''}<a href="./stories.html">${icon('book')}<b>Flight stories</b><span>Fifteen flights worth reading about</span></a></div>`;
  }
  private menu(b: HTMLElement) {
    const row = (a: string, ic: string, name: string, sub: string) => `<button type="button" data-a="${a}">${icon(ic)}<b>${name}</b><span>${sub}</span></button>`;
    b.innerHTML = `<div class="mlist"><a href="./plane.html${mode === 'screen' ? '?mode=screen' : ''}">${icon('plane')}<b>Fly a plane</b><span>A small airplane with a real cockpit</span></a>${row('settings', 'gear', 'Settings', 'Graphics, sound, controls, your own world')}${row('ctl', 'pad', 'Controller', 'Xbox, radio or DJI remote')}${appRow() ? row('app', 'phone', 'Get the app', appRow()!.sub) : ''}${this.vr || mode !== 'screen' ? row('modes', 'headset', 'Screen or headset', `Now: ${modeName}`) : ''}${row('log', 'log', 'Pilot logbook', `${rank().name}, ${log.xp} XP`)}${document.fullscreenEnabled && !inApp ? row('full', 'full', document.fullscreenElement ? 'Exit full screen' : 'Full screen', 'Hide the browser around the game') : ''}<a href="./privacy.html">${icon('check')}<b>Privacy</b><span>What stays here, what leaves, delete it all</span></a></div>`;
  }
  private options() {
    const skip = ['view', 'startMode', 'screen', 'remote'];       // goggles sizes only matter in VR
    this.dlg.querySelector('.opt')!.innerHTML = OPTIONS.filter(o => !skip.includes(o.key)).map(o => `<div class="or"><div><b>${o.label}</b><p>${o.help}</p></div>${seg(o.key, o.choices.map((c, i) => [String(i), o.names[i], settings.v[o.key] === c, false]))}</div>`).join('');
  }
  private set(key: string, v: string) {
    const o = OPTIONS.find(o => o.key === key), val = key === 'view' ? v : key === 'startMode' ? '' : o!.choices[+v];
    if (key === 'startMode') setStartMode(v); else settings.set(key as 'view', val as 'fpv'); if (this.page === 'options') this.setup(); else this.options(); this.sub();
  }
  private pick(k: keyof HubState, v: number) { if (this.host.state[k] === v) return; const d = v - this.host.state[k]; this.host.state[k] = v; this.host.onChange(); this.render(); this.el.classList.remove('enter'); const e = this.$('.who'); e.classList.remove('swap', 'swapl'); void e.offsetWidth; e.classList.add(d > 0 ? 'swap' : 'swapl'); }

  render() {
    const d = DRONES[this.host.state.droneIdx];
    this.$('.vrbtn').hidden = !this.vr; const r = this.el.querySelector('.racebtn b'); if (r) r.textContent = this.host.race!.label();
    const top = Math.max(...d.modes.map(m => m.vmax));
    this.$('.who').innerHTML = `<h1>${d.name}</h1><p>${d.line ?? d.cls} Up to ${Math.round(top * 3.6)} km/h.</p>`;
    this.$('.first').innerHTML = this.fresh ? '<button type="button" data-a="easy">Skip the lesson, just fly</button>' : '';
    this.sub(); if (this.dlg.open && this.page === 'learn') this.learnPage(this.dlg.querySelector('.db')!); if (this.listing) this.missions(this.dlg.querySelector('.db')!);
  }
  private sub() { this.$('.launch span').textContent = this.fresh ? 'Learn it in one minute' : ''; this.$('.optline').hidden = this.fresh; this.$('.optline span').textContent = `${flyLine(this.host.state.droneIdx)}${settings.v.view === 'los' ? ', from the ground' : ''}`; this.$('.launch b').textContent = this.fresh ? 'First flight' : 'Fly'; }
  private setup() {
    const view = settings.v.view === 'los' ? 'los' : 'fpv', start = startModeOf(this.host.state.droneIdx), w = OPTIONS.find(o => o.key === 'weather')!;
    const row = (name: string, help: string, s: string) => `<div class="or"><div><b>${name}</b><p>${help}</p></div>${s}</div>`;
    this.dlg.querySelector('.db')!.innerHTML = row('View', view === 'los' ? 'You stand on the ground and watch the drone.' : 'You see what the drone camera sees.', seg('view', VIEWS.map(([v, n]) => [v, n, view === v, false])))
      + row('Flight mode', MODE_HELP[start.id] ?? '', seg('startMode', startModes(this.host.state.droneIdx).map(x => [x.id, x.name, start.id === x.id, false])))
      + row('Weather', 'Rain brings more wind.', seg('weather', w.names.map((n, i) => [String(i), n, settings.v.weather === w.choices[i], false])))
      + '<div class="done"><span></span><button type="button" class="launch" data-a="close"><b>Done</b></button></div>';
  }
}
