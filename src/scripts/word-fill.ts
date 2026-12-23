/**
 * Текст проявляется по словам при прокрутке: бледный → полный цвет (секция «Обо мне» и «Услуги»).
 * Двигаем только opacity слов, один requestAnimationFrame на скролл, слушаем скролл только пока
 * текст на экране. Без JS и при prefers-reduced-motion текст сразу полного цвета: бледным его
 * делает CSS только под атрибутом data-ready, который ставится здесь.
 *
 * root — секция (получает data-ready), textEl — абзац, внутри него слова .w
 */
export function startWordFill(root: HTMLElement, textEl: HTMLElement, wordSelector: string): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const words = [...textEl.querySelectorAll<HTMLElement>(wordSelector)];
  const n = words.length;
  const SOFT = 4; // сколько слов одновременно «проявляются» — мягкий край
  const MIN = 0.28; // бледный = полный цвет с прозрачностью
  const last = new Float32Array(n).fill(-1);
  root.toggleAttribute('data-ready', true);

  let ticking = false;
  const update = () => {
    ticking = false;
    const r = textEl.getBoundingClientRect();
    const vh = innerHeight;
    // старт: верх текста на 85% экрана; финиш: низ текста на 55% экрана,
    // но не позже конца страницы — иначе у последней секции текст не дойдёт до полного цвета
    const y = scrollY;
    const start = y + r.top - vh * 0.85;
    const maxScroll = document.documentElement.scrollHeight - vh;
    const end = Math.max(start + 1, Math.min(y + r.bottom - vh * 0.55, maxScroll));
    const p = Math.min(1, Math.max(0, (y - start) / (end - start)));
    const head = p * (n + SOFT);
    for (let i = 0; i < n; i++) {
      const v = Math.min(1, Math.max(0, (head - i) / SOFT));
      const o = Math.round((MIN + (1 - MIN) * v) * 100) / 100;
      if (o !== last[i]) {
        last[i] = o;
        words[i].style.opacity = String(o);
      }
    }
  };
  const request = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };

  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) {
      addEventListener('scroll', request, { passive: true });
      addEventListener('resize', request);
      request();
    } else {
      removeEventListener('scroll', request);
      removeEventListener('resize', request);
    }
  }).observe(textEl);
}
