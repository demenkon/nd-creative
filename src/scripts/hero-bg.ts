/**
 * Живой фон первого экрана: жидкий чёрный «хром» — чёрная гладь с серебристыми бликами,
 * медленно переливается. Без цвета: только чёрный, серый и белый.
 * Один WebGL-шейдер на всю карточку, всегда позади текста и букв.
 *
 * Как устроено: шум с двойным искажением даёт «рельеф» жидкости, из него считаем наклон
 * поверхности и отражаем в ней мягкую студию — получаются блики как на жидком металле.
 * Курсор влияет на сам металл: рядом с ним переливы мягко расходятся и тянутся следом
 * за движением, потом плавно возвращаются. Отдельного слоя «воды» поверх нет.
 * Только для мыши; на телефоне — просто течение.
 * Когда играет музыка, блики чуть вспыхивают в такт бочке.
 *
 * Чтобы не тормозить:
 *  — рисуем в половинном разрешении (фон мягкий, разница не видна);
 *  — на телефонах 30 кадров в секунду вместо 60;
 *  — когда первый экран не виден или вкладка скрыта — не рисуем вообще;
 *  — prefers-reduced-motion — один статичный кадр.
 */
import { pulse } from './sound';


const VERT = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform float uPulse;
// Курсор (в единицах высоты), его сглаженная скорость и «сила» (1 — двигают мышью, 0 — покой)
uniform vec2 uMouse;
uniform vec2 uMouseV;
uniform float uMouseA;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p);
// Рельеф жидкости: складки как у шёлка — синус от искажённого шума
float height(vec2 b) { return fbm(b) * 0.5 + fbm(b * 2.3 + 4.0) * 0.12; }

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

// «Студия», которая отражается в жидкости: мягкие светлые полосы сверху и сбоку
float studio(vec3 r) {
  float top = smoothstep(0.6, 0.9, r.y);
  float side = smoothstep(0.66, 0.9, r.x) * 0.7 + smoothstep(0.7, 0.94, -r.x) * 0.35;
  float low = smoothstep(0.75, 0.98, -r.y) * 0.15;
  return top + side + low;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  float t = uTime * 0.05;

  // Курсор раздвигает переливы и тянет их за собой — до того, как из них строится рельеф,
  // поэтому сгибается сам металл, а не картинка поверх
  vec2 dm = uv - uMouse;
  float near = exp(-dot(dm, dm) * 16.0) * uMouseA;
  uv -= uMouseV * near * 0.12;
  uv += dm * near * 0.35;

  vec2 p = uv * 0.9;
  // Двойное искажение шумом — плавные «складки» жидкости
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, -t)));
  vec2 r = vec2(fbm(p + 1.8 * q + vec2(1.7, 9.2) + t * 1.2), fbm(p + 1.8 * q + vec2(8.3, 2.8) - t));
  vec2 base = p + 1.6 * r;
  float e = 0.004;
  float h = height(base);
  float hx = height(base + vec2(e, 0.0));
  float hy = height(base + vec2(0.0, e));

  // Наклон поверхности → отражение студии → блики жидкого металла
  vec3 n = normalize(vec3((h - hx) / e * 1.6, (h - hy) / e * 1.6, 1.0));
  // Два источника: узкие блики ложатся вдоль гребней, как на жидком металле
  vec3 v = vec3(0.0, 0.0, 1.0);
  float s1 = pow(max(dot(n, normalize(normalize(vec3(-0.5, 0.7, 0.6)) + v)), 0.0), 70.0);
  float s2 = pow(max(dot(n, normalize(normalize(vec3(0.7, -0.2, 0.7)) + v)), 0.0), 40.0);
  float sheen = studio(reflect(-v, n));
  float fres = pow(1.0 - n.z, 3.0);

  float shade = 0.01 + s1 * 0.75 + s2 * 0.3 + sheen * 0.12 + fres * 0.1;
  shade *= 1.0 + uPulse * 0.35;

  // Края темнее
  vec2 c = gl_FragCoord.xy / uRes - 0.5;
  shade *= 1.0 - dot(c, c) * 1.1;

  gl_FragColor = vec4(vec3(shade), 1.0);
}
`;

export function startHeroBackground(canvas: HTMLCanvasElement, area: HTMLElement): boolean {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return false;

  const build = (frag: string) => {
    const prog = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
      gl.attachShader(prog, sh);
    }
    gl.bindAttribLocation(prog, 0, 'p');
    gl.linkProgram(prog);
    return gl.getProgramParameter(prog, gl.LINK_STATUS) ? prog : null;
  };
  const program = build(FRAG);
  if (!program) return false;

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const u = (name: string) => gl.getUniformLocation(program, name);
  const uRes = u('uRes');
  const uTime = u('uTime');
  const uPulse = u('uPulse');
  const uMouse = u('uMouse');
  const uMouseV = u('uMouseV');
  const uMouseA = u('uMouseA');
  gl.useProgram(program);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const SCALE = 0.5; // половинное разрешение
  const FRAME_MS = coarse ? 1000 / 30 : 0;

  let w = 0, h = 0;
  const resize = () => {
    w = Math.max(1, Math.round(canvas.clientWidth * SCALE));
    h = Math.max(1, Math.round(canvas.clientHeight * SCALE));
    canvas.width = w;
    canvas.height = h;
  };
  resize();
  new ResizeObserver(resize).observe(canvas);

  /* ---------- Курсор (только мышь): всё сглажено, чтобы движение было плавным ---------- */
  let tx = 0, ty = 0; // где курсор сейчас (единицы высоты)
  let mx = 0, my = 0, vx = 0, vy = 0, act = 0, seen = false, moved = 0;
  if (!coarse && !reduced) {
    area.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.height;
      ty = (r.bottom - e.clientY) / r.height;
      if (!seen) {
        mx = tx;
        my = ty;
        seen = true;
      }
      moved = performance.now();
    });
  }

  let p = 0;
  let prev = 0;
  const draw = (time: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (time - prev) / 1000));
    prev = time;
    if (seen) {
      const k = 1 - Math.exp(-dt * 6); // плавное догоняние курсора
      const nx = mx + (tx - mx) * k;
      const ny = my + (ty - my) * k;
      const kv = 1 - Math.exp(-dt * 4);
      vx += ((nx - mx) / dt - vx) * kv;
      vy += ((ny - my) / dt - vy) * kv;
      mx = nx;
      my = ny;
      // Сила растёт, пока мышь двигается, и медленно уходит в покое
      const active = time - moved < 120;
      act += ((active ? 1 : 0) - act) * (1 - Math.exp(-dt * (active ? 3 : 1.2)));
    }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uRes, w, h);
    gl.uniform2f(uMouse, mx, my);
    gl.uniform2f(uMouseV, Math.max(-2, Math.min(2, vx)), Math.max(-2, Math.min(2, vy)));
    gl.uniform1f(uMouseA, act);
    // Вспышка быстро нарастает и плавно гаснет
    const target = pulse();
    p = target > p ? p + (target - p) * 0.6 : p * 0.9;
    gl.uniform1f(uTime, time / 1000);
    gl.uniform1f(uPulse, p);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  if (reduced) {
    draw(20000);
    return true;
  }

  let raf = 0;
  let last = 0;
  let onScreen = true;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (FRAME_MS && now - last < FRAME_MS) return;
    last = now;
    draw(now);
  };
  const update = () => {
    const run = onScreen && !document.hidden;
    if (run && !raf) raf = requestAnimationFrame(loop);
    if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  }).observe(area);
  document.addEventListener('visibilitychange', update);
  update();
  return true;
}


