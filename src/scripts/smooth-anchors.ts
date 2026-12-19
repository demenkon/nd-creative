/**
 * Плавная прокрутка к якорям (#work, #contact, #top): страница мягко разгоняется и мягко
 * тормозит, а не перелетает. Длительность зависит от расстояния (0.9–1.6 с).
 * Если человек сам крутит колесо или касается экрана — анимация сразу отдаёт управление.
 * prefers-reduced-motion — обычный мгновенный переход.
 */
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Плавный старт и плавное торможение (как cubic-bezier(.77,0,.175,1))
const ease = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

let raf = 0;
const stop = () => {
  cancelAnimationFrame(raf);
  raf = 0;
};
for (const type of ['wheel', 'touchstart', 'keydown'] as const) {
  addEventListener(type, stop, { passive: true });
}

/** Плавно прокрутить страницу к позиции y (используют и другие блоки, например «Подход»). */
export function smoothScrollTo(target: number) {
  stop();
  if (reduced) {
    scrollTo(0, target);
    return;
  }
  const from = scrollY;
  const dist = target - from;
  if (Math.abs(dist) < 2) return;
  const duration = Math.min(1600, Math.max(900, Math.abs(dist) * 0.6));
  const start = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    scrollTo(0, from + dist * ease(t));
    raf = t < 1 ? requestAnimationFrame(tick) : 0;
  };
  raf = requestAnimationFrame(tick);
}

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const link = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[href*="#"]');
  if (!link) return;
  // и «#work», и «/nd-creative/#work» — если это эта же страница
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
  const id = decodeURIComponent(url.hash.slice(1));
  const el = id ? document.getElementById(id) : null;
  if (!el) return;
  e.preventDefault();
  const y = id === 'top' ? 0 : el.getBoundingClientRect().top + scrollY;
  history.replaceState(null, '', `#${id}`);
  smoothScrollTo(y);
});
