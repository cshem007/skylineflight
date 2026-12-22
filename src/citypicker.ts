import { CAPITALS } from './capital';
import './citypicker.css';

/** Choose where to fly: Meridian or one of the real cities. */
export class CityPicker {
  private d = document.createElement('dialog');
  constructor(private current: string, private pick: (id: string) => void, base = 'Meridian', baseNote = 'Our own city, made for missions') {
    this.d.id = 'cities'; const card = (id: string, name: string, sub: string, note: string) => `<button type="button" data-id="${id}" aria-pressed="${id === current}"><img src="./cities/${id || 'meridian'}.webp" alt="" loading="lazy" width="480" height="270"><span><b>${name}</b><i>${sub}</i></span><small>${note}</small></button>`;
    this.d.innerHTML = `<header><h2>Where do you want to fly?</h2><button type="button" data-x aria-label="Close">✕</button></header><div class="grid">${card('', base, 'Built in', baseNote)}${CAPITALS.map(c => card(c.id, c.name, c.country, c.note)).join('')}</div>
<p>Streets, buildings, water and trees come from real maps. Many building heights are estimated, so this is not an exact copy. For the game only: not for navigation, and real drone flights are forbidden over many of these places.</p>
<p>Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noopener">Overture Maps Foundation</a> (ODbL). <a href="./cities/CREDITS.txt" target="_blank" rel="noopener">All credits</a></p>`;
    this.d.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (e.target === this.d || b?.dataset.x !== undefined) this.d.close(); else if (b?.dataset.id !== undefined) { if (b.dataset.id === this.current) this.d.close(); else { b.classList.add('busy'); this.pick(b.dataset.id); } } });
    this.d.addEventListener('keydown', e => e.stopPropagation()); document.body.append(this.d);
    if (CAPITALS.some(c => c.id === current)) { const c = document.createElement('div'); c.id = 'mapcredit'; c.textContent = 'Map data © OpenStreetMap contributors, Overture Maps Foundation'; document.body.append(c); }
  }
  open() { this.d.showModal(); this.d.querySelector<HTMLElement>('[aria-pressed=true]')?.focus(); }
  /** Quest page: a plain button that opens the picker. */
  mountButton(host: HTMLElement) { const b = document.createElement('button'); b.type = 'button'; b.id = 'citybtn'; b.textContent = `City: ${CAPITALS.find(c => c.id === this.current)?.name ?? 'Meridian'}. Change`; b.onclick = () => this.open(); b.className = 'secondary'; host.append(b); const c = document.getElementById('mapcredit'); if (c) { c.classList.add('flow'); b.after(c); } }
}
