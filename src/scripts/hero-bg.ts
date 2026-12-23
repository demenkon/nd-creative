/**
 * Живой фон первого экрана: жидкий чёрный «хром» — чёрная гладь с серебристыми бликами,
 * медленно переливается. Без цвета: только чёрный, серый и белый.
 * Один WebGL-шейдер на всю карточку, всегда позади текста и букв.
 *
 * Как устроено: шум с двойным искажением даёт «рельеф» жидкости, из него считаем наклон
 * поверхности и отражаем в ней мягкую студию — получаются блики как на жидком металле.
 * Курсор режет сам металл: за ним остаётся узкий «разрез» — жидкость сдвигается по ходу
 * движения, след уносится течением, расплывается и затягивается примерно за секунду.
 * Как устроено: маленькое поле скоростей на видеокарте (256×160). Курсор записывает в него
 * свою скорость узкой кистью, поле само себя переносит, размывается и гаснет; основной
 * шейдер сдвигает по нему рельеф жидкости ещё до расчёта бликов — поэтому режется металл,
 * а не картинка поверх. Только для мыши; на телефоне — просто течение.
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
uniform float uZoom;
uniform float uGain;
// След курсора: поле скоростей (RG), uTrailOn = 0 — следа нет (телефон)
uniform sampler2D uTrail;
uniform float uTrailOn;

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

  // Разрез от курсора: жидкость сдвигается по ходу движения — до расчёта рельефа,
  // поэтому режется сам металл
  vec2 tv = texture2D(uTrail, gl_FragCoord.xy / uRes).rg * uTrailOn;
  uv -= tv * 0.11;

  vec2 p = uv * 0.9 * uZoom;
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
  shade *= uGain * (1.0 + uPulse * 0.35);

  // Края темнее
  vec2 c = gl_FragCoord.xy / uRes - 0.5;
  shade *= 1.0 - dot(c, c) * 1.1;

  // усиленные блики мягко упираются в светло-серый, без плоских пятен
  if (uGain > 1.0) shade = 0.8 * (1.0 - exp(-shade));

  gl_FragColor = vec4(vec3(shade), 1.0);
}
`;

// Шаг поля скоростей следа. RG — скорость (единицы высоты экрана в секунду).
const TRAIL = `
precision highp float;
uniform sampler2D uState;
uniform vec2 uPx;
uniform float uAspect;
uniform vec2 uA;
uniform vec2 uB;
uniform vec2 uVel;
uniform float uDt;
uniform float uDecay;
void main() {
  vec2 uv = gl_FragCoord.xy * uPx;
  vec2 v = texture2D(uState, uv).rg;
  // Жидкость уносит след по ходу движения
  vec2 back = uv - v * uDt * vec2(1.0 / uAspect, 1.0) * 0.5;
  vec2 c = texture2D(uState, back).rg;
  vec2 nb = texture2D(uState, back + vec2(uPx.x, 0.0)).rg + texture2D(uState, back - vec2(uPx.x, 0.0)).rg
          + texture2D(uState, back + vec2(0.0, uPx.y)).rg + texture2D(uState, back - vec2(0.0, uPx.y)).rg;
  // Немного размываем — разрез расплывается
  vec2 nv = mix(c, nb * 0.25, 0.3) * uDecay;
  // Узкая кисть вдоль пути курсора за кадр
  vec2 k = vec2(uAspect, 1.0);
  vec2 pa = uv * k - uA * k;
  vec2 ba = (uB - uA) * k;
  float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  float d = length(pa - ba * t);
  float m = exp(-d * d / 0.0007);
  nv = mix(nv, uVel, m);
  gl_FragColor = vec4(nv, 0.0, 1.0);
}
`;

function createTrail(gl: WebGLRenderingContext, build: (f: string) => WebGLProgram | null) {
  const half = gl.getExtension('OES_texture_half_float');
  const full = half ? null : gl.getExtension('OES_texture_float');
  if (!half && !full) return null;
  const type = half ? half.HALF_FLOAT_OES : gl.FLOAT;
  const linear = !!gl.getExtension(half ? 'OES_texture_half_float_linear' : 'OES_texture_float_linear');
  const prog = build(TRAIL);
  if (!prog) return null;
  const W = 256, H = 160;
  const tex: WebGLTexture[] = [];
  const fbo: WebGLFramebuffer[] = [];
  for (let i = 0; i < 2; i++) {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, type, null);
    const f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return null;
    }
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    tex.push(t);
    fbo.push(f);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const u = (n: string) => gl.getUniformLocation(prog, n);
  const uPx = u('uPx'), uAspect = u('uAspect'), uA = u('uA'), uB = u('uB');
  const uVel = u('uVel'), uDt = u('uDt'), uDecay = u('uDecay');
  gl.useProgram(prog);
  gl.uniform1i(u('uState'), 0);
  let cur = 0;
  return {
    step(ax: number, ay: number, bx: number, by: number, vx: number, vy: number, dt: number, aspect: number) {
      gl.useProgram(prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1 - cur]);
      gl.viewport(0, 0, W, H);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex[cur]);
      gl.uniform2f(uPx, 1 / W, 1 / H);
      gl.uniform1f(uAspect, aspect);
      gl.uniform2f(uA, ax, ay);
      gl.uniform2f(uB, bx, by);
      gl.uniform2f(uVel, vx, vy);
      gl.uniform1f(uDt, dt);
      gl.uniform1f(uDecay, Math.pow(0.975, dt * 60)); // след затягивается примерно за секунду
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      cur = 1 - cur;
    },
    texture: () => tex[cur],
  };
}

/**
 * cover — секция, которая наезжает на прилипший экран: когда она закрыла его целиком, не рисуем.
 * look — zoom: во сколько раз складки мельче, gain: во сколько раз блики ярче (для цифр на «Услугах»).
 */
export function startHeroBackground(
  canvas: HTMLCanvasElement,
  area: HTMLElement,
  cover?: HTMLElement | null,
  look: { zoom?: number; gain?: number } = {},
): boolean {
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
  const uTrailOn = u('uTrailOn');
  gl.useProgram(program);
  gl.uniform1i(u('uTrail'), 0);
  gl.uniform1f(u('uZoom'), look.zoom ?? 1);
  gl.uniform1f(u('uGain'), look.gain ?? 1);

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

  /* ---------- След курсора (только мышь) ---------- */
  const trail = !coarse && !reduced ? createTrail(gl, build) : null;
  canvas.toggleAttribute('data-trail', !!trail);
  // Позиции в долях холста (0..1), y снизу вверх
  let tx = -1, ty = -1, ax = -1, ay = -1;
  if (trail) {
    area.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width;
      ty = (r.bottom - e.clientY) / r.height;
      if (ax < 0) {
        ax = tx;
        ay = ty;
      }
    });
    area.addEventListener('pointerleave', () => (ax = tx = -1));
  } else {
    // Пустой след, чтобы шейдеру было что читать
    const blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  let p = 0;
  let prev = 0;
  const draw = (time: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (time - prev) / 1000));
    prev = time;
    if (trail) {
      const aspect = w / h;
      let bx = ax, by = ay, vx = 0, vy = 0;
      if (tx >= 0) {
        // Лёгкое сглаживание — линия разреза ровная, без рывков
        bx = ax + (tx - ax) * 0.6;
        by = ay + (ty - ay) * 0.6;
        const cap = 3;
        vx = Math.max(-cap, Math.min(cap, ((bx - ax) * aspect) / dt));
        vy = Math.max(-cap, Math.min(cap, (by - ay) / dt));
      }
      // Без движения кисть не пишет: ставим её за пределы поля
      const still = Math.hypot(vx, vy) < 0.02;
      trail.step(still ? -9 : ax, still ? -9 : ay, still ? -9 : bx, still ? -9 : by, vx, vy, dt, aspect);
      ax = bx;
      ay = by;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(program);
      gl.bindTexture(gl.TEXTURE_2D, trail.texture());
    }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uRes, w, h);
    gl.uniform1f(uTrailOn, trail ? 1 : 0);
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
  let covered = false;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (FRAME_MS && now - last < FRAME_MS) return;
    last = now;
    draw(now);
  };
  const update = () => {
    const run = onScreen && !covered && !document.hidden;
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
  if (cover) {
    // зона — всё выше верхнего края окна: секция в ней, когда её верх дошёл до верха окна
    new IntersectionObserver(
      ([entry]) => {
        covered = entry.isIntersecting;
        update();
      },
      { rootMargin: '100000px 0px -100% 0px' },
    ).observe(cover);
  }
  document.addEventListener('visibilitychange', update);
  update();
  return true;
}


