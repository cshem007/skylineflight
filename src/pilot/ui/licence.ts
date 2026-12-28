import { LESSONS, TOTAL, sum, type Stars } from '../course';
import { star } from '../look/flyHud';
import { T, UI } from '../look/theme';
import { LOCALE, mirrored, tr } from '../lang/lang';

// The simulator licence: one page to print, or a picture to keep. PC only.

const W = 1754, H = 1240;      // A4 on its side
export function drawLicence(name: string, stars: Stars, date = new Date()) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; mirrored(g, W / 2, () => paint(g, name, stars, date)); return c;
}
function paint(g: CanvasRenderingContext2D, name: string, stars: Stars, date: Date) {
  const t = (s: string, x: number, y: number, size: number, color: string = T.ink, weight = 500, max = 0) => { do g.font = `${weight} ${size}px ${UI}`; while (max && g.measureText(s).width > max && --size > 20); g.fillStyle = color; g.fillText(s, x, y); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = T.hot; g.fillRect(0, 0, W, 470); t('Drone Academy', 100, 130, 44, T.ink, 700); t('Simulator licence', 100, 290, 128, T.ink, 700); t(name || 'Pilot', 100, 410, 76, '#fff', 700, 1100);
  g.textAlign = 'right'; t(date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }), W - 100, 130, 40); t(`${sum(stars)} of ${TOTAL} stars`, W - 100, 410, 56, T.ink, 700); g.textAlign = 'left';
  LESSONS.forEach((l, i) => { const x = 100 + Math.floor(i / 6) * 800, y = 562 + (i % 6) * 92; t(String(l.n), x, y, 36, T.muted, 600); t(l.title, x + 64, y, 38, T.ink, 700); t(l.skill, x + 64, y + 36, 25, T.muted, 500, 500); for (let k = 0; k < 3; k++) star(g, x + 600 + k * 48, y - 4, 19, k < (stars[i] ?? 0) ? T.hot : T.line); });
  t('All 12 lessons passed in the simulator. This is not a permit to fly a real drone.', 100, H - 64, 27, T.muted);
}
export function showLicence(name: string, stars: Stars) {
  document.getElementById('paper')?.remove(); const d = document.createElement('dialog'), c = drawLicence(name, stars), row = document.createElement('div'), back = document.activeElement as HTMLElement | null; d.id = 'paper'; d.setAttribute('aria-label', tr('Your licence'));
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', tr(`Simulator licence of ${name || 'Pilot'}, ${sum(stars)} of ${TOTAL} stars`));
  const b = (text: string, run: () => void) => { const e = document.createElement('button'); e.type = 'button'; e.textContent = tr(text); e.onclick = run; row.append(e); return e; };
  b('Print', () => print()).className = 'primary'; b('Save as a picture', () => { const a = document.createElement('a'); a.download = 'drone-academy-licence.png'; a.href = c.toDataURL('image/png'); a.click(); }); b('Close', () => d.close());
  for (const e of ['keydown', 'keyup', 'click', 'mousedown'] as const) d.addEventListener(e, q => q.stopPropagation()); d.onclose = () => { d.remove(); back?.focus?.({ preventScroll: true }); }; d.append(c, row); document.body.append(d); d.showModal();
}
