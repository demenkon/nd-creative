/**
 * Живой фон первого экрана: жидкий чёрный «хром» — чёрная гладь с серебристыми бликами,
 * медленно переливается. Без цвета: только чёрный, серый и белый.
 * Один WebGL-шейдер на всю карточку, всегда позади текста и букв.
 *
 * Как устроено: шум с двойным искажением даёт «рельеф» жидкости, из него считаем наклон
 * поверхности и отражаем в ней мягкую студию — получаются блики как на жидком металле.
 * Курсор ведёт по глади, как палец по воде: волны плавно расходятся кругами, складываются
 * и затухают. Это настоящая маленькая симуляция воды (уравнение волны на видеокарте,
 * сетка 384 точки, волна гаснет в небольшом радиусе вокруг курсора) — только для мыши; на телефоне — просто течение.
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
// Высота воды от курсора (симуляция) и шаг её сетки; uWaterOn = 0 — воды нет
uniform sampler2D uWater;
uniform vec2 uWaterPx;
uniform float uWaterOn;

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

  // Вода: наклон глади от волн курсора сдвигает картинку, как преломление в воде
  vec2 wuv = gl_FragCoord.xy / uRes;
  vec2 wg = vec2(
    texture2D(uWater, wuv + vec2(uWaterPx.x, 0.0)).r - texture2D(uWater, wuv - vec2(uWaterPx.x, 0.0)).r,
    texture2D(uWater, wuv + vec2(0.0, uWaterPx.y)).r - texture2D(uWater, wuv - vec2(0.0, uWaterPx.y)).r
  ) * uWaterOn;
  uv += wg * 0.5;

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
  vec3 n = normalize(vec3((h - hx) / e * 1.6 - wg.x * 9.0, (h - hy) / e * 1.6 - wg.y * 9.0, 1.0));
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

// Один шаг волны: среднее соседей × 2 − прошлое значение, с затуханием.
// В R — высота сейчас, в G — высота шаг назад. Курсор «вдавливает» воду вдоль отрезка своего пути.
const SIM = `
precision highp float;
uniform sampler2D uState;
uniform vec2 uPx;
uniform float uAspect;
uniform vec2 uA;
uniform vec2 uB;
uniform float uForce;
void main() {
  vec2 uv = gl_FragCoord.xy * uPx;
  vec4 s = texture2D(uState, uv);
  float n = texture2D(uState, uv + vec2(uPx.x, 0.0)).r + texture2D(uState, uv - vec2(uPx.x, 0.0)).r
          + texture2D(uState, uv + vec2(0.0, uPx.y)).r + texture2D(uState, uv - vec2(0.0, uPx.y)).r;
  float h = (n * 0.5 - s.g) * 0.955;
  vec2 k = vec2(uAspect, 1.0);
  vec2 pa = uv * k - uA * k;
  vec2 ba = (uB - uA) * k;
  float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float d = length(pa - ba * t);
  h -= uForce * exp(-d * d * 6000.0);
  gl_FragColor = vec4(h, s.r, 0.0, 1.0);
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
  const uWaterPx = u('uWaterPx');
  const uWaterOn = u('uWaterOn');
  gl.useProgram(program);
  gl.uniform1i(u('uWater'), 0);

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

  /* ---------- Вода от курсора (только мышь) ---------- */
  const water = !coarse && !reduced ? createWater(gl, build) : null;
  let ax = -1, ay = -1, bx = -1, by = -1; // путь курсора за кадр, 0..1
  let tx = -1, ty = -1; // где курсор сейчас
  canvas.toggleAttribute('data-water', !!water);
  if (water) {
    area.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width;
      ty = (r.bottom - e.clientY) / r.height;
      if (bx < 0) {
        bx = tx;
        by = ty;
      }
    });
    area.addEventListener('pointerleave', () => (tx = -1));
  } else {
    // Пустая «вода», чтобы шейдеру было что читать
    const blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  let p = 0;
  const draw = (time: number) => {
    if (water) {
      // Курсор сглаживаем — линия по воде ровная, без рывков
      ax = bx;
      ay = by;
      let force = 0;
      if (tx >= 0) {
        bx += (tx - bx) * 0.35;
        by += (ty - by) * 0.35;
        const move = Math.hypot((bx - ax) * (w / h), by - ay);
        force = Math.min(0.25, move * 14);
      }
      water.step(ax, ay, bx, by, force, w / h);
      water.step(bx, by, bx, by, 0, w / h);
      gl.bindTexture(gl.TEXTURE_2D, water.texture());
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.uniform2f(uRes, w, h);
    gl.uniform2f(uWaterPx, water ? 1 / water.w : 0, water ? 1 / water.h : 0);
    gl.uniform1f(uWaterOn, water ? 1 : 0);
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


/** Сетка воды: две текстуры по очереди (было → стало). Нужны текстуры с дробными числами. */
function createWater(gl: WebGLRenderingContext, build: (frag: string) => WebGLProgram | null) {
  const half = gl.getExtension('OES_texture_half_float');
  const full = gl.getExtension('OES_texture_float');
  const linear = gl.getExtension('OES_texture_half_float_linear') || gl.getExtension('OES_texture_float_linear');
  const prog = build(SIM);
  if (!prog || (!half && !full)) return null;
  const W = 384;
  const H = 240;

  const make = (type: number) => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, type, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return ok ? { tex, fb } : null;
  };
  let bufs: ({ tex: WebGLTexture; fb: WebGLFramebuffer } | null)[] = [];
  for (const type of [half?.HALF_FLOAT_OES, full ? gl.FLOAT : undefined]) {
    if (type === undefined) continue;
    bufs = [make(type), make(type)];
    if (bufs[0] && bufs[1]) break;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!bufs[0] || !bufs[1]) return null;
  const [A, B] = bufs as { tex: WebGLTexture; fb: WebGLFramebuffer }[];

  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uPx = u('uPx'), uAspect = u('uAspect'), uA = u('uA'), uB = u('uB'), uForce = u('uForce');
  gl.useProgram(prog);
  gl.uniform1i(u('uState'), 0);
  gl.uniform2f(uPx, 1 / W, 1 / H);
  let cur = A, nxt = B;

  return {
    w: W,
    h: H,
    step(ax: number, ay: number, bx: number, by: number, force: number, aspect: number) {
      gl.useProgram(prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, nxt.fb);
      gl.viewport(0, 0, W, H);
      gl.bindTexture(gl.TEXTURE_2D, cur.tex);
      gl.uniform1f(uAspect, aspect);
      gl.uniform2f(uA, ax, ay);
      gl.uniform2f(uB, bx, by);
      gl.uniform1f(uForce, force);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [cur, nxt] = [nxt, cur];
    },
    texture: () => cur.tex,
  };
}
