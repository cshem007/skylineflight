import '../app';
import './stories.css';

// Mark the story you are reading in the list at the side.
const links = new Map([...document.querySelectorAll<HTMLAnchorElement>('.index a')].map(a => [a.hash.slice(1), a]));
const seen = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { links.forEach(a => a.removeAttribute('aria-current')); links.get(e.target.id)?.setAttribute('aria-current', 'true'); } }, { rootMargin: '-20% 0px -70% 0px' });
document.querySelectorAll('article').forEach(a => seen.observe(a));
