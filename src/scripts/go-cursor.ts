/**
 * Большая круглая кнопка со стрелкой, которая едет за курсором над карточками работ.
 * Один элемент на всю страницу; любые секции подключают свои карточки через attachGoCursor.
 * Только для мыши. Двигаем transform (translate), один requestAnimationFrame, пока догоняет.
 */
const ARROW = `<svg viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 11 11 3M4.5 3H11v6.5" stroke="currentColor" stroke-width="1.6"/></svg>`;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

let el: HTMLElement | null = null;
let tx = 0, ty = 0, x = 0, y = 0, raf = 0, last = 0;

/* Пока круг на экране, у <html> стоит data-go: системная рука и квадрат-курсор прячутся */
const setOn = (on: boolean) => {
  el?.toggleAttribute('data-on', on);
  document.documentElement.toggleAttribute('data-go', on);
};
const hide = () => setOn(false);

function ensure() {
  if (el) return el;
  el = document.createElement('span');
  el.className = 'go-cursor';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<span>${ARROW}</span>`;
  document.body.append(el);
  addEventListener('scroll', hide, { passive: true });
  return el;
}

function tick(now: number) {
  const dt = Math.min(0.05, (now - (last || now - 16)) / 1000);
  last = now;
  const k = 1 - Math.exp(-dt * 10);
  x += (tx - x) * k;
  y += (ty - y) * k;
  el!.style.translate = `${x}px ${y}px`;
  if (Math.abs(tx - x) + Math.abs(ty - y) > 0.1) raf = requestAnimationFrame(tick);
  else raf = last = 0;
}

/** Показывать кнопку над элементами `selector` внутри `area`. */
export function attachGoCursor(area: HTMLElement, selector: string) {
  if (!fine) return;
  const go = ensure();
  area.addEventListener('pointermove', (e) => {
    tx = e.clientX;
    ty = e.clientY;
    const over = !!(e.target as Element).closest(selector);
    if (over && !go.hasAttribute('data-on')) {
      // Появляется прямо под курсором, без догоняния с прошлого места
      x = tx;
      y = ty;
      go.style.translate = `${x}px ${y}px`;
    }
    setOn(over);
    if (!raf) raf = requestAnimationFrame(tick);
  });
  area.addEventListener('pointerleave', hide);
}
