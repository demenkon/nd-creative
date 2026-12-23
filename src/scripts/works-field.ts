/**
 * Бесконечное поле работ (страница «Работы»): одинаковые карточки 3:2 (размер — как центральная
 * карточка у reframehk.com: ~48% ширины экрана), ровная сетка, поле повторяется во все стороны.
 * Тянуть мышью / пальцем, листать колесом или тачпадом (по обеим осям), стрелками клавиатуры;
 * после броска поле едет по инерции. Без действий поле стоит на месте.
 * Пока поле движется — «рыбий глаз»: центр увеличивается, края сжимаются и выгибаются, как глобус,
 * размываются и расслаиваются по цветам. Чем быстрее, тем сильнее; в покое — плоско и чётко.
 *
 * Всё рисует один фрагментный шейдер на весь экран: для каждого пикселя считаем, в какую
 * карточку он попадает (сетка с периодом), и рисуем скруглённый прямоугольник. Ни three.js,
 * ни геометрии — 1 треугольник, поэтому быстро и на телефоне.
 * Пока работ нет — карточки серые, как заглушки на главной (те же три тона и градиенты).
 */

export type FieldOptions = {
  /** Колонок и рядов до повтора поля */
  period?: [number, number];
};

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes;      // размер холста, физические px
uniform float uDpr;
uniform vec2 uCam;      // камера, CSS px (центр экрана в координатах поля)
uniform vec2 uCell;     // карточка + зазор
uniform vec2 uTile;     // карточка
uniform float uRadius;
uniform vec2 uPeriod;
uniform float uBend;    // сила изгиба (0 — плоско)
uniform float uZoom;    // увеличение центра на ходу (0 — без увеличения)
uniform float uBlur;    // размытие у краёв на ходу, CSS px
uniform vec2 uSplit;    // сдвиг каналов RGB у краёв, CSS px
uniform float uIntro;   // появление: карточки проявляются от центра к краям
uniform vec2 uHover;    // колонка/ряд карточки под курсором
uniform float uHoverAmt;
uniform vec3 uBg;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec3 field(vec2 s, float aa, float halfDiag) {
  vec2 w = s + uCam;
  vec2 cell = floor(w / uCell);
  float col = cell.x;
  float row = cell.y;
  vec2 p = w - cell * uCell - uCell * 0.5;              // от центра ячейки

  // появление: от центра экрана к краям, карточка чуть растёт и проявляется
  vec2 centre = cell * uCell + uCell * 0.5 - uCam;
  float k = clamp((uIntro - length(centre) / halfDiag) / 0.45, 0.0, 1.0);
  k = 1.0 - pow(1.0 - k, 3.0);
  vec2 tile = uTile * (0.94 + 0.06 * k);

  vec2 q = abs(p) - tile * 0.5 + uRadius;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;

  // три серых тона заглушек с главной: radial-gradient(120% 90% at X Y, a, b)
  vec2 id = mod(vec2(col, row), uPeriod);
  float t = floor(hash(id) * 3.0);
  vec3 a; vec3 b; vec2 c;
  if (t < 0.5)      { a = vec3(0.863, 0.859, 0.843); b = vec3(0.788, 0.784, 0.769); c = vec2(0.3, 0.2); }
  else if (t < 1.5) { a = vec3(0.824, 0.820, 0.804); b = vec3(0.741, 0.737, 0.722); c = vec2(0.7, 0.3); }
  else              { a = vec3(0.886, 0.882, 0.867); b = vec3(0.812, 0.808, 0.796); c = vec2(0.5, 0.8); }
  vec2 tuv = vec2(p.x, -p.y) / tile + 0.5;
  vec3 tc = mix(a, b, clamp(length((tuv - c) / vec2(1.2, 0.9)), 0.0, 1.0));

  float hov = (abs(col - uHover.x) + abs(row - uHover.y) < 0.5) ? uHoverAmt : 0.0;
  tc = mix(tc, tc * 1.06 + 0.015, hov);

  float alpha = (1.0 - smoothstep(-aa, aa, d)) * k;
  return mix(uBg, tc, alpha);
}

void main() {
  vec2 css = uRes / uDpr;
  vec2 s = (vUv - 0.5) * css;
  s.y = -s.y;                                           // ось Y вниз, как в DOM
  float halfDiag = 0.5 * length(css);
  vec2 n = s / halfDiag;
  float r2 = dot(n, n);
  // рыбий глаз: центр увеличен (1 - zoom), к краям поле сжимается и выгибается (1 + bend·r²)
  vec2 sb = s * (1.0 - uZoom) * (1.0 + uBend * r2);
  // размытие: края карточек мягче к углам экрана
  float aa = (0.75 / uDpr) * (1.0 + 3.0 * uBend * r2) + uBlur * r2;
  vec2 sp = uSplit * r2;
  vec3 col;
  col.r = field(sb + sp, aa, halfDiag).r;
  col.g = field(sb, aa, halfDiag).g;
  col.b = field(sb - sp, aa, halfDiag).b;
  gl_FragColor = vec4(col, 1.0);
}
`;

const CONFIG = {
  friction: 0.925, // доля скорости, которая остаётся за кадр (60 к/с) после броска
  wheel: 7, // единица колеса → px/с
  keySpeed: 1500, // px/с — максимум со стрелок
  bendMax: 0.34, // максимальный изгиб краёв
  zoomMax: 0.09, // увеличение центра на полной скорости (0.09 → ×1.1)
  blurMax: 9, // px — размытие в углах на полной скорости
  bendSpeed: 2400, // px/с, при которой эффект максимальный
  splitMax: 10, // px — расслоение цветов у краёв на полной скорости
  tileFill: 0.48, // ширина карточки от ширины экрана (как центральная у reframehk.com)
  tileFillPhone: 0.86, // телефон: карточка почти на ширину, соседи выглядывают
  ratio: 3 / 2, // ширина : высота
  introDur: 1.2, // с — появление карточек
};

export function startWorksField(canvas: HTMLCanvasElement, opts: FieldOptions = {}): (() => void) | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
    return sh;
  };
  let prog: WebGLProgram;
  try {
    prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  } catch {
    return null;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  const U = {
    res: u('uRes'), dpr: u('uDpr'), cam: u('uCam'), cell: u('uCell'), tile: u('uTile'), radius: u('uRadius'),
    period: u('uPeriod'), bend: u('uBend'), zoom: u('uZoom'), blur: u('uBlur'), split: u('uSplit'), intro: u('uIntro'), hover: u('uHover'),
    hoverAmt: u('uHoverAmt'), bg: u('uBg'),
  };

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [pCols, pRows] = opts.period ?? [8, 6];
  gl.uniform2f(U.period, pCols, pRows);

  // размеры из токенов сайта: --radius, --card-gap, фон --black (читаем с холста, см. raboty.astro)
  let tileW = 0, tileH = 0, cellW = 0, cellH = 0, dpr = 1, W = 0, H = 0;
  const layout = () => {
    const cs = getComputedStyle(canvas);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    tileW = W * (W < 600 ? CONFIG.tileFillPhone : CONFIG.tileFill);
    tileH = tileW / CONFIG.ratio;
    // токены приходят через CSS холста: column-gap = --card-gap, scroll-margin-top = --radius (уже в px)
    const gap = parseFloat(cs.columnGap) || 20;
    const prevW = cellW, prevH = cellH;
    cellW = tileW + gap;
    cellH = tileH + gap;
    // окно поменяло размер — камера остаётся на той же карточке (позиция в долях ячейки)
    if (prevW && prevH) {
      camX *= cellW / prevW;
      camY *= cellH / prevH;
    }
    const radius = parseFloat(cs.scrollMarginTop) || 20;
    gl.uniform2f(U.res, canvas.width, canvas.height);
    gl.uniform1f(U.dpr, dpr);
    gl.uniform2f(U.cell, cellW, cellH);
    gl.uniform2f(U.tile, tileW, tileH);
    gl.uniform1f(U.radius, radius);
    const bg = cs.backgroundColor.match(/\d+(\.\d+)?/g)?.map(Number) ?? [10, 11, 12];
    gl.uniform3f(U.bg, bg[0] / 255, bg[1] / 255, bg[2] / 255);
    dirty = true;
  };

  // камера: в центре экрана — центр карточки
  let camX = 0, camY = 0;
  let vx = 0, vy = 0;
  let bend = 0, zoom = 0, blur = 0, splitX = 0, splitY = 0;
  let intro = reduced ? 9 : 0;
  let dirty = true;

  /* ---------- Ввод ---------- */
  let dragging = false, pid = -1, px = 0, py = 0, pt = 0, dvx = 0, dvy = 0, moved = 0;
  const touched = () => {
    canvas.dispatchEvent(new CustomEvent('field:input', { bubbles: true }));
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (dragging) return; // второй палец не перехватывает
    dragging = true;
    pid = e.pointerId;
    try {
      canvas.setPointerCapture(pid);
    } catch {
      /* указатель уже отпущен */
    }
    px = e.clientX;
    py = e.clientY;
    pt = performance.now();
    vx = vy = dvx = dvy = 0;
    moved = 0;
    canvas.dataset.grabbing = '';
    touched();
  });
  canvas.addEventListener('pointermove', (e) => {
    pointerX = e.clientX;
    pointerY = e.clientY;
    if (!dragging || e.pointerId !== pid) {
      dirty = true; // пересчитать карточку под курсором
      return;
    }
    const now = performance.now();
    const dx = e.clientX - px, dy = e.clientY - py;
    const dt = Math.max(1, now - pt) / 1000;
    camX -= dx;
    camY -= dy;
    moved += Math.abs(dx) + Math.abs(dy);
    // скорость пальца — сглаженная, из неё бросок
    const k = Math.min(1, dt * 20);
    dvx += (-dx / dt - dvx) * k;
    dvy += (-dy / dt - dvy) * k;
    px = e.clientX;
    py = e.clientY;
    pt = now;
    dirty = true;
    touched();
  });
  const release = (e: PointerEvent) => {
    if (!dragging || e.pointerId !== pid) return;
    dragging = false;
    delete canvas.dataset.grabbing;
    // если палец замер перед отпусканием — без броска
    if (performance.now() - pt < 80) {
      vx = dvx;
      vy = dvy;
    }
    touched();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const m = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1;
      let dx = e.deltaX * m, dy = e.deltaY * m;
      if (e.shiftKey && !dx) [dx, dy] = [dy, 0]; // Shift + колесо — по горизонтали
      vx += dx * CONFIG.wheel;
      vy += dy * CONFIG.wheel;
      touched();
    },
    { passive: false },
  );

  const keys = new Set<string>();
  const onKey = (e: KeyboardEvent) => {
    if (!/^Arrow/.test(e.key)) return;
    const t = e.target as HTMLElement;
    if (t && t !== document.body && t !== canvas) return; // не мешаем полям и меню
    e.preventDefault();
    if (e.type === 'keydown') keys.add(e.key);
    else keys.delete(e.key);
    touched();
  };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  addEventListener('blur', () => keys.clear());

  /* ---------- Карточка под курсором (тот же расчёт, что в шейдере) ---------- */
  let pointerX = -1, pointerY = -1, hoverCol = 1e5, hoverRow = 1e5, hoverAmt = 0;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const pick = () => {
    if (!fine || pointerX < 0 || dragging) return [1e5, 1e5];
    const sx = pointerX - W / 2, sy = pointerY - H / 2;
    const halfDiag = 0.5 * Math.hypot(W, H);
    const r2 = (sx * sx + sy * sy) / (halfDiag * halfDiag);
    const m = (1 - zoom) * (1 + bend * r2);
    const wx = sx * m + camX, wy = sy * m + camY;
    const col = Math.floor(wx / cellW);
    const row = Math.floor(wy / cellH);
    const lx = wx - col * cellW - cellW / 2, lyy = wy - row * cellH - cellH / 2;
    const inside = Math.abs(lx) < tileW / 2 && Math.abs(lyy) < tileH / 2;
    return inside ? [col, row] : [1e5, 1e5];
  };
  canvas.addEventListener('pointerleave', () => {
    pointerX = pointerY = -1;
    dirty = true;
  });

  /* ---------- Кадр ---------- */
  let raf = 0, last = 0, running = true;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;

    // стрелки
    if (keys.size) {
      const tx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
      const ty = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
      const k = Math.min(1, dt * 6);
      vx += (tx * CONFIG.keySpeed - vx) * k;
      vy += (ty * CONFIG.keySpeed - vy) * k;
    }

    // инерция
    if (!dragging) {
      const prevX = camX, prevY = camY;
      camX += vx * dt;
      camY += vy * dt;
      if (!keys.size) {
        const f = Math.pow(CONFIG.friction, dt * 60);
        vx *= f;
        vy *= f;
        if (Math.abs(vx) < 0.5) vx = 0;
        if (Math.abs(vy) < 0.5) vy = 0;
      }
      if (camX !== prevX || camY !== prevY) dirty = true;
    }

    // изгиб и расслоение — от реальной скорости камеры
    const sx = dragging ? dvx : vx, sy = dragging ? dvy : vy;
    const speed = Math.hypot(sx, sy);
    const amt = reduced ? 0 : Math.min(1, speed / CONFIG.bendSpeed);
    const kb = Math.min(1, dt * 8);
    bend += (CONFIG.bendMax * amt - bend) * kb;
    zoom += (CONFIG.zoomMax * amt - zoom) * kb;
    blur += (CONFIG.blurMax * amt - blur) * kb;
    const sxN = speed ? -sx / speed : 0, syN = speed ? -sy / speed : 0;
    splitX += (sxN * CONFIG.splitMax * amt - splitX) * kb;
    splitY += (syN * CONFIG.splitMax * amt - splitY) * kb;
    if (dragging) {
      // палец стоит — скорость гаснет
      const f = Math.pow(0.85, dt * 60);
      dvx *= f;
      dvy *= f;
    }
    if (bend > 0.0005 || zoom > 0.0005 || Math.abs(splitX) + Math.abs(splitY) > 0.01) dirty = true;

    // пока закрыто загрузочным экраном, появление карточек ждёт
    const cl = document.documentElement.classList;
    if (intro < 2 && (!cl.contains('is-loading') || cl.contains('is-leaving'))) {
      intro = Math.min(2, intro + dt * (1.45 / CONFIG.introDur));
      dirty = true;
    }

    // наведение
    const [hc, hr] = pick();
    if (hc !== hoverCol || hr !== hoverRow) {
      hoverCol = hc;
      hoverRow = hr;
      hoverAmt = 0;
      canvas.toggleAttribute('data-over', hc < 1e5);
    }
    if (hoverCol < 1e5 && hoverAmt < 1) {
      hoverAmt = Math.min(1, hoverAmt + dt / 0.2);
      dirty = true;
    }

    if (!dirty) return;
    dirty = false;
    gl.uniform2f(U.cam, camX, camY);
    gl.uniform1f(U.bend, bend);
    gl.uniform1f(U.zoom, zoom);
    gl.uniform1f(U.blur, blur);
    gl.uniform2f(U.split, splitX, splitY);
    gl.uniform1f(U.intro, intro);
    gl.uniform2f(U.hover, hoverCol, hoverRow);
    gl.uniform1f(U.hoverAmt, hoverAmt);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const ro = new ResizeObserver(layout);
  ro.observe(canvas);
  layout();
  // центр экрана — в центре первой карточки
  camX = cellW / 2;
  camY = cellH / 2;
  raf = requestAnimationFrame(frame);

  // вкладка скрыта — не рисуем
  const vis = () => {
    if (document.hidden && running) {
      cancelAnimationFrame(raf);
      running = false;
    } else if (!document.hidden && !running) {
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', vis);

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    removeEventListener('keydown', onKey);
    removeEventListener('keyup', onKey);
    document.removeEventListener('visibilitychange', vis);
  };
}
