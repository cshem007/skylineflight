import { LESSONS, TOTAL, passed, sum } from '../course';
import { pilots, removePilot } from '../profile';
import { ClassHost, classes, keep, newClass, type Klass, type Student } from './host';
import { snapshot, unpack, clean } from './results';
import { HE, LANG, LOCALE, plain, setLang, tr } from '../lang/lang';
import './teacher.css';

// The teacher's page: open a class, show the code, see who learned what. No account; everything stays in this browser.

/** A student needs you after this many failed runs in a row. */
const STUCK = 3;
const app = document.getElementById('app')!, said = document.createElement('div'); said.id = 'said'; said.setAttribute('role', 'status'); document.body.append(said); let hush = 0;
const say = (t: string) => { said.textContent = tr(t); clearTimeout(hush); hush = window.setTimeout(() => { said.textContent = ''; }, 5000); };
/** An element with text and children. Text is always text, never HTML: names come from outside. A string is translated; put a name in with as(). */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string | null)[]) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...(kids.filter(k => k !== null) as (Node | string)[]).map(k => typeof k === 'string' ? tr(k) : k)); return e; }
const as = (name: string) => document.createTextNode(name);
const button = (text: string, run: () => void, cls = '') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = run; return b; };

let list = classes(), at = 0, host: ClassHost | null = null, demo: Klass | null = null;
const kl = () => demo ?? list[at] ?? null;
let full = false; const save = () => { if (!keep(list) && !full) { full = true; say('This browser does not let the page save anything. Results will be gone when you close it.'); } };
function openClass(i: number) { void host?.close(); host = null; at = Math.max(0, Math.min(i, list.length - 1)); if (list[at] && !demo) host = new ClassHost(list[at], soon, save); draw(); }
let due = 0; /** Many results can arrive at once: draw them together. */ const soon = () => { if (!due) due = window.setTimeout(() => { due = 0; draw(); }, 150); };

/* ---------- pieces ---------- */
const other = () => { const b = button('', () => setLang(HE ? 'en' : 'he')); b.append(as(HE ? 'English' : 'עברית')); b.lang = HE ? 'en' : 'he'; return b; };
const STAR = 'M10 1l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L10 15.2l-5.6 3.1 1.2-6.3L1 7.6l6.3-.8z', NS = 'http://www.w3.org/2000/svg';
function stars(n: number) { const s = el('span', 'stars'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', tr(`${n} of 3 stars`)); for (let i = 0; i < 3; i++) { const v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); v.setAttribute('viewBox', '0 0 20 20'); p.setAttribute('d', STAR); if (i < n) v.setAttribute('class', 'on'); v.append(p); s.append(v); } return s; }
const link = (code: string) => `${location.origin}${location.pathname.replace(/teacher(\.html)?$/, '')}?lang=${LANG}#class=${code}`;
/** The address to type, always from left to right. */
const site = () => { const s = el('bdi', '', as(link('').replace(/[?#].*$/, '').replace(/^https?:\/\//, ''))); s.dir = 'ltr'; return s; };
const mins = (s: number) => s < 60 ? (s ? '1 min' : '0 min') : `${Math.round(s / 60)} min`;
const needs = (s: Student) => s.help || s.fails.some((f, i) => f >= STUCK && !s.stars[i]);
/** A dialog with its own buttons; the first field gets the cursor. */
function ask(title: string, ...kids: (Node | string)[]) { const d = el('dialog'), h = el('h2', '', title); d.setAttribute('aria-label', tr(title)); d.append(h, ...kids); d.style.cssText = 'display:grid;gap:16px'; d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return d; }
function sure(title: string, text: string, yes: string, run: () => void) { const d = ask(title, el('p', '', text), el('div', 'bar', button(yes, () => { d.close(); run(); }, 'bad'), button('Cancel', () => d.close()))); }

/* ---------- no class yet ---------- */
function welcome() {
  const name = el('input'); name.maxLength = 40; name.placeholder = tr('For example: Robotics, group 2'); name.autocomplete = 'off'; const f = el('form', 'stack', el('label', '', 'Name of the class', name), el('button', 'go', 'Open a class')); let busy = false;
  f.onsubmit = async e => { e.preventDefault(); if (busy) return; busy = true; try { list.push(await newClass(name.value)); save(); openClass(list.length - 1); } catch (x) { console.error(x); busy = false; say('Could not open a class in this browser. Try a current Chrome, Edge, Firefox or Safari.'); } };
  return el('section', 'two', el('div', 'stack', el('p', '', 'Your students get a code. They learn to fly on their own computers, in 12 short lessons. Here you see who is on which lesson, how well it goes, and who needs you.'), f, button('Look at an example class', () => { demo = example(); openClass(at); })), privacy());
}
const privacy = () => el('div', 'stack', el('h2', '', 'What happens with the data'), el('p', '', 'There is no account and no list of students on a server. Results go from the student\'s computer to yours, encrypted, and stay in this browser. Public meeting servers and, on strict networks, a relay help the two computers connect; they cannot read what is sent.'), el('p', '', 'A first name or a nickname is enough. Nothing else about a student is asked or sent. "Delete the class" removes it from this browser.'));

/* ---------- a class ---------- */
function codeBox(k: Klass) {
  const state = demo ? 'Example code' : host?.status === 'error' ? 'No connection. Check your internet and reload the page.' : host?.status === 'open' ? 'The class is open. Keep this page open while they fly.' : 'Opening the class…';
  const steps = el('ol', '', el('li', '', 'Open this page:', ' ', site()), el('li', '', 'Type your name'), el('li', '', 'Type the class code, and start lesson 1'));
  return el('section', 'code', el('div', '', el('strong', '', k.code), el('div', 'state', state)), el('div', 'stack', steps, el('div', 'bar noprint', button('Show it big', () => big(k), 'ink'), button('Copy the link', async () => { try { await navigator.clipboard.writeText(link(k.code)); say('Link copied. It has the code in it.'); } catch { prompt(tr('The link to your class:'), link(k.code)); } }))));
}
function big(k: Klass) { const d = el('dialog', '', el('strong', '', k.code), el('p', '', site())); d.id = 'big'; d.setAttribute('aria-label', tr('Class code')); d.append(button('Close', () => d.close(), 'ink')); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); }
const online = (s: Student) => demo ? s.now !== '' : !!host?.online(s.id);
function row(s: Student) {
  const on = online(s), where = s.help ? 'Asks for your help' : on ? s.now || 'Connected' : s.at ? `Last seen ${new Date(s.at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}` : 'Not here', t = el('small', on ? 'on' : '', where), h = el('th', '', as(s.name), t); h.scope = 'row';
  if (s.help) h.append(button('I\'m coming', () => { if (demo) { s.help = false; draw(); } else host?.coming(s.id); }, 'coming noprint'));
  const cells = LESSONS.map((l, i) => { const stuck = !s.stars[i] && s.fails[i] >= STUCK, c = el('td', stuck ? 'stuck' : !s.stars[i] ? 'none' : ''); if (s.stars[i]) c.append(stars(s.stars[i])); else if (stuck) c.append('', el('span', '', `failed ${s.fails[i]}×`)); else c.append(s.fails[i] ? tr('tried') : '–'); c.title = tr(`Lesson ${l.n}, ${l.title}: ${s.stars[i] ? `best ${s.best[i] || 'passed'}` : s.fails[i] ? `${s.fails[i]} failed` : 'not flown yet'}`); return c; });
  const del = button('✕', () => sure(`Remove ${s.name}?`, 'Their results are deleted from this page. They stay on the student\'s own computer.', 'Remove', () => { if (demo) { demo.students = demo.students.filter(q => q !== s); draw(); } else host?.remove(s.id); }), 'noprint'); del.setAttribute('aria-label', tr(`Remove ${s.name}`));
  return el('tr', s.help ? 'help' : '', h, ...cells, el('td', '', `${sum(s.stars)}`), el('td', '', mins(s.seconds)), el('td', '', String(s.crashes)), el('td', 'noprint', del));
}
function table(k: Klass) {
  if (!k.students.length) return el('div', 'wrap', el('div', 'empty', el('h2', '', 'Nobody here yet'), el('p', '', 'Students appear here by themselves a moment after they start with the code. Finding each other can take up to a minute.')));
  const l = [...k.students].sort((a, b) => +b.help - +a.help || a.name.localeCompare(b.name)), th = (t: string, big2 = '', cls = '') => { const h = el('th', cls); h.scope = 'col'; if (big2) h.append(el('span', '', big2)); h.append(tr(t)); return h; }, t = el('table', '', el('thead', '', el('tr', '', th('Student'), ...LESSONS.map(q => { const h = th(q.title, String(q.n)); h.title = tr(q.skill); return h; }), th(`Stars of ${TOTAL}`), th('In the air'), th('Crashes'), el('td', 'noprint'))), el('tbody', '', ...l.map(row))); return el('div', 'wrap', t);
}
function summary(k: Klass) {
  const l = k.students, on = l.filter(online).length, help = l.filter(needs), lic = l.filter(s => passed(s.stars) === LESSONS.length).length, hard = LESSONS.map((q, i) => ({ q, n: l.filter(s => !s.stars[i] && s.fails[i] >= STUCK).length })).sort((a, b) => b.n - a.n)[0];
  return el('div', 'sum', el('span', '', el('b', '', String(l.length)), l.length === 1 ? ' student' : ' students'), el('span', '', el('b', '', String(on)), ' here now'), el('span', '', el('b', '', String(lic)), lic === 1 ? ' licence' : ' licences'), help.length ? el('span', '', 'Needs you: ', el('b', '', as(help.map(s => s.name).join(', ')))) : null, hard.n > 1 ? el('span', '', 'Hardest now: ', el('b', '', `lesson ${hard.q.n}, ${hard.q.title.toLowerCase()}`)) : null);
}
/** A cell for a spreadsheet. A name like "=1+1" must stay a name there. */
export const cell = (v: string | number) => { let s = String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
export function csv(k: Klass) { return '\ufeff' + [['Student', ...LESSONS.flatMap(l => [`${l.n} ${l.title}, stars`, `${l.n} best`]), 'Stars', 'Minutes in the air', 'Flights', 'Crashes', 'Last seen'].map(t => plain(tr(t))), ...[...k.students].sort((a, b) => a.name.localeCompare(b.name)).map(s => [s.name, ...LESSONS.flatMap((_, i) => [s.stars[i], plain(tr(s.best[i]))]), sum(s.stars), Math.round(s.seconds / 60), s.flights, s.crashes, s.at ? new Date(s.at).toISOString().slice(0, 16).replace('T', ' ') : ''])].map(r => r.map(cell).join(',')).join('\r\n'); }
function download(k: Klass) { const a = el('a'); a.href = URL.createObjectURL(new Blob([csv(k)], { type: 'text/csv' })); a.download = `${k.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'class'}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
/** For a network that keeps computers apart, and for a class that shares one computer. */
function addResults() {
  const box = el('textarea'); box.placeholder = 'DRONE1-…'; box.spellcheck = false; const f = el('form', '', el('label', '', 'Paste what students copied with "Copy my results"', box), el('div', 'bar', el('button', 'go', 'Add'), button('Cancel', () => d.close()))), own = pilots(), here = el('div', 'stack');
  f.onsubmit = e => { e.preventDefault(); const l = unpack(box.value); if (!l.length) { say('No results in that text. A student\'s results start with DRONE1-'); return; } const n = l.filter(r => host?.paste(r)).length; d.close(); say(n === 1 ? `Added the results of ${l[0].name}` : `Added the results of ${n} students`); };
  if (own.length) here.append(el('h2', '', 'Pilots on this computer'), el('p', '', as(own.map(p => p.name).join(', '))), el('div', 'bar', button('Add them to the class', () => { const l = own.map(p => clean(snapshot(p))).filter(r => r !== null); l.forEach(r => host?.paste(r)); d.close(); say(`Added ${l.length === 1 ? l[0].name : `${l.length} pilots`}`); }), button('Delete them from this computer', () => sure('Delete these pilots?', 'Their stars, best times and programs on this computer are gone for good.', 'Delete', () => { own.forEach(p => removePilot(p.id)); d.close(); }), 'bad')));
  const d = ask('Add results by hand', f, here); box.focus();
}
function plan() { return el('details', '', el('summary', '', 'What the 12 lessons teach'), el('ol', 'plan', ...LESSONS.map(l => el('li', '', el('b', '', String(l.n)), el('div', '', el('strong', '', l.title), el('span', '', l.skill), el('span', '', `2 stars: ${l.two}. 3 stars: ${l.three}.`)))))); }

/* ---------- the page ---------- */
function draw() {
  const k = kl(), open2 = !!app.querySelector('details')?.open, sx = app.querySelector('.wrap')?.scrollLeft ?? 0, head = el('header', 'bar', el('h1', '', k ? demo ? 'Example class' : as(k.name) : 'Drone Academy for teachers'));
  if (!k) { const a = el('a', '', 'Open the simulator'); a.href = './'; head.append(el('div', 'end', a, other())); if (app.querySelector('form') && !app.querySelector('table')) return; app.replaceChildren(head, welcome(), plan()); return; }
  if (!demo) head.append(el('div', 'tabs noprint', ...(list.length > 1 ? list.map((q, i) => { const b = button('', () => openClass(i)); b.append(as(q.name)); b.setAttribute('aria-pressed', String(i === at)); return b; }) : [])));
  head.append(el('div', 'end noprint', ...(demo ? [] : [button('Add results by hand', addResults)]), ...(k.students.length ? [button('Download as a table', () => download(k)), button('Print', () => print())] : []), other()));
  const foot = el('div', 'bar noprint', button('New class', fresh), button('Rename', rename), button('Delete the class', () => sure(`Delete ${k.name}?`, `The class code ${k.code} stops working and the results of ${k.students.length} students are deleted from this browser.`, 'Delete', () => { void host?.close(); host = null; list = list.filter(q => q !== k); save(); openClass(0); }), 'bad'));
  const about = plan(); about.open = open2; about.classList.add('noprint'); const pr = privacy(); pr.classList.add('noprint'); const f = document.activeElement instanceof HTMLElement && app.contains(document.activeElement) ? document.activeElement.textContent : null;
  app.replaceChildren(...[demo ? el('div', 'demo noprint', 'This is an example. The students are invented and nothing is saved.', button('Close the example', () => { demo = null; openClass(at); })) : null, head, codeBox(k), summary(k), table(k), demo ? null : el('p', 'note noprint', 'Somebody missing after two minutes? Some school networks block or slow down the link. They can keep flying: "Copy my results" is on their start page, and "Add results by hand" is at the top of this one.'), about, demo ? null : pr, demo ? null : foot].filter(e => e !== null));
  app.querySelector('.wrap')!.scrollLeft = sx; if (f) [...app.querySelectorAll('button')].find(b => b.textContent === f)?.focus({ preventScroll: true });      // new results must not take the keyboard away from where you are
}
function named(title: string, value: string, yes: string, run: (n: string) => void) { const i = el('input'); i.maxLength = 40; i.value = value; i.autocomplete = 'off'; const f = el('form', '', el('label', '', 'Name of the class', i), el('div', 'bar', el('button', 'go', yes), button('Cancel', () => d.close()))); f.onsubmit = e => { e.preventDefault(); d.close(); run(i.value); }; const d = ask(title, f); i.select(); }
const fresh = () => named('New class', '', 'Open a class', n => void newClass(n).then(k => { list.push(k); save(); openClass(list.length - 1); }));
const rename = () => named('Rename the class', kl()!.name, 'Rename', n => { if (n.trim()) { list[at].name = n.trim(); save(); draw(); } });

/** Invented students, the same every time. */
function example(): Klass {
  const who: [string, number, string][] = [['Adam', 5, 'Lesson 6: The shot'], ['Dana', 12, 'Lesson 12: Licence flight'], ['Eli', 3, 'Lesson 4: Build a drone'], ['Gal', 7, ''], ['Hila', 4, 'Lesson 5: Laser gates'], ['Maya', 9, 'Lesson 10: Build a gate'], ['Omer', 1, 'Lesson 2: Rings'], ['Rami', 6, 'Lesson 7: Search and rescue'], ['Shira', 8, 'Lesson 9: Pick and place'], ['Tom', 4, 'Lesson 5: Laser gates']];
  const names = ['אדם', 'דנה', 'אלי', 'גל', 'הילה', 'מאיה', 'עומר', 'רמי', 'שירה', 'תום'], best = ['1:52.0', '0:41.2', '4 of 5', '3:10', '1:04.9', '78 points', '1:33.5', '2:21.0', '1:58.7', '2:10.3', '4 of 4 programs', '1:06.4'];
  return { code: 'FLY234', name: 'Example class', key: '', students: who.map(([name, n, now], k) => ({ id: `example-${k}`, name: HE ? names[k] : name, stars: LESSONS.map((_, i) => i < n ? 1 + (k * 5 + i * 7) % 3 : 0), best: LESSONS.map((_, i) => i < n ? best[i] : ''), fails: LESSONS.map((_, i) => i !== n ? 0 : name === 'Hila' ? 4 : name === 'Tom' ? 3 : k % 2), flights: 6 + n * 4, crashes: 3 + (k * 7) % 17, seconds: 240 + n * 310, now, help: name === 'Hila', at: Date.now() - (now ? 0 : 86400000) })) };
}
openClass(0);
if (import.meta.env.DEV) (window as unknown as { __teacher: unknown }).__teacher = { get list() { return list; }, get host() { return host; }, csv, cell, unpack };
