/**
 * Досчёт цифр [data-count], когда блок появился на экране. Один раз.
 * Если блок уже на экране при загрузке (переход по якорю) — цифры не обнуляем.
 */
export function startCountUp(block: HTMLElement): void {
  const nums = [...block.querySelectorAll<HTMLElement>('[data-count]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!nums.length || reduced || !('IntersectionObserver' in window)) return;
  if (block.getBoundingClientRect().top <= innerHeight) return;

  const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/\s/g, ' ');
  nums.forEach((el) => (el.textContent = fmt(0)));
  const io = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const dur = 1400;
      const tick = (now: number) => {
        const t = Math.max(0, Math.min(1, (now - start) / dur));
        const k = 1 - Math.pow(1 - t, 4); // быстрый старт, мягкая остановка
        nums.forEach((el) => (el.textContent = fmt(Math.round(Number(el.dataset.count) * k))));
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { threshold: 0.35 },
  );
  io.observe(block);
}
