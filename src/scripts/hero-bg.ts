/**
 * Живой фон первого экрана: жидкий чёрный «хром» — чёрная гладь с серебристыми бликами,
 * медленно переливается. Без цвета: только чёрный, серый и белый.
 * Один WebGL-шейдер на всю карточку, всегда позади текста и букв.
 *
 * Как устроено: шум с двойным искажением даёт «рельеф» жидкости, из него считаем наклон
 * поверхности и отражаем в ней мягкую студию — получаются блики как на жидком металле.
 * Курсор протаскивает жидкость за собой и рассекает волны (только мышь; на телефоне — просто течение).
 * Когда играет музыка, блики чуть вспыхивают в такт бочке.
 *
 * Чтобы не тормозить:
 *  — рисуем в половинном разрешении (фон мягкий, разница не видна);
 *  — на телефонах 30 кадров в секунду вместо 60;
 *  — когда первый экран не виден или вкладка скрыта — не рисуем вообще;
 *  — prefers-reduced-motion — один статичный кадр.
 */
import { pulse } from './sound';

const TRAIL = 10;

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
// След курсора: x, y, скорость x, скорость y (в единицах высоты); возраст в секундах (< 0 — точки нет)
uniform vec4 uTrail[${TRAIL}];
uniform float uAge[${TRAIL}];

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

  // След курсора тащит жидкость за собой и пускает короткую волну
  for (int i = 0; i < ${TRAIL}; i++) {
    float age = uAge[i];
    if (age < 0.0) continue;
    vec4 w = uTrail[i];
    vec2 dir = uv - w.xy;
    float d2 = dot(dir, dir);
    float fade = exp(-age * 2.2);
    uv -= w.zw * exp(-d2 * 55.0) * fade * 0.09;
    float d = sqrt(d2) + 1e-4;
    float front = d - age * 0.35;
    uv += dir / d * sin(front * 45.0) * exp(-front * front * 160.0) * fade * 0.012;
  }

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

  const program = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return false;
    gl.attachShader(program, sh);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
  gl.useProgram(program);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(program, 'uRes');
  const uTime = gl.getUniformLocation(program, 'uTime');
  const uTrail = gl.getUniformLocation(program, 'uTrail');
  const uAge = gl.getUniformLocation(program, 'uAge');
  const uPulse = gl.getUniformLocation(program, 'uPulse');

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
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uRes, w, h);
  };
  resize();
  new ResizeObserver(resize).observe(canvas);

  // След курсора: точка каждые ~40 мс со скоростью движения; живёт ~1.6 с
  const trail = new Float32Array(TRAIL * 4);
  const ages = new Float32Array(TRAIL).fill(-1);
  const born = new Float64Array(TRAIL).fill(-1e9);
  let next = 0, lastX = -1, lastY = -1, lastT = 0;
  if (!coarse && !reduced) {
    area.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.height;
      const y = (r.bottom - e.clientY) / r.height; // в WebGL ось Y снизу вверх
      const now = performance.now();
      const dt = now - lastT;
      if (dt < 40) return;
      const k = lastX < 0 || dt > 200 ? 0 : 1000 / dt;
      const clamp = (v: number) => Math.max(-3, Math.min(3, v));
      trail.set([x, y, clamp((x - lastX) * k), clamp((y - lastY) * k)], next * 4);
      born[next] = now;
      next = (next + 1) % TRAIL;
      lastX = x;
      lastY = y;
      lastT = now;
    });
  }

  let p = 0;
  const draw = (time: number) => {
    for (let i = 0; i < TRAIL; i++) {
      const age = (time - born[i]) / 1000;
      ages[i] = age < 1.6 ? age : -1;
    }
    gl.uniform4fv(uTrail, trail);
    gl.uniform1fv(uAge, ages);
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
