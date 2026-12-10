/**
 * Живой фон первого экрана: медленно текущий почти чёрный «шёлк».
 * Один WebGL-шейдер на всю карточку.
 *
 * Чтобы не тормозить:
 *  — рисуем в половинном разрешении (фон размытый, разница не видна);
 *  — на телефонах 30 кадров в секунду вместо 60;
 *  — когда первый экран не виден или вкладка скрыта — не рисуем вообще;
 *  — prefers-reduced-motion — один статичный кадр.
 * Курсор не подсвечивает фон, а расталкивает его волнами, как палец воду (только мышь;
 * на телефоне — просто течение). Когда играет музыка, складки чуть вспыхивают в такт бочке.
 */
import { pulse } from './sound';

const VERT = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uPulse;
// Волны от курсора: x, y (в единицах высоты), возраст в секундах; возраст < 0 — волны нет
uniform vec3 uRip[8];

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  float t = uTime * 0.06;

  // Кольца расходятся от курсора и сдвигают ткань — она «разгоняется» волнами
  for (int i = 0; i < 8; i++) {
    vec3 w = uRip[i];
    if (w.z < 0.0) continue;
    vec2 dir = uv - w.xy;
    float d = length(dir) + 1e-4;
    float front = d - w.z * 0.55;
    float wave = sin(front * 38.0) * exp(-front * front * 90.0) * exp(-w.z * 1.6);
    uv += dir / d * wave * 0.07;
  }

  // Искажаем пространство шумом дважды — получаются мягкие складки, как у ткани или дыма
  vec2 q = vec2(fbm(uv * 1.4 + vec2(0.0, t)), fbm(uv * 1.4 + vec2(5.2, -t)));
  vec2 r = vec2(fbm(uv * 1.4 + 3.5 * q + vec2(1.7, 9.2) + t * 1.3),
                fbm(uv * 1.4 + 3.5 * q + vec2(8.3, 2.8) - t));
  float f = fbm(uv * 1.4 + 3.0 * r);

  // Светлые гребни складок
  float folds = smoothstep(0.35, 0.95, f) * (0.55 + 0.45 * sin(f * 9.0 + t * 4.0));
  float shade = 0.008 + folds * 0.075 + length(q) * 0.012;

  // Удар бочки — короткая вспышка по гребням
  shade += uPulse * folds * 0.06;

  // Края темнее
  vec2 c = gl_FragCoord.xy / uRes - 0.5;
  shade *= 1.0 - dot(c, c) * 0.9;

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
  const uRip = gl.getUniformLocation(program, 'uRip');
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

  // Волны: новая — когда курсор сдвинулся достаточно далеко; живут ~2.5 с, максимум 8
  const RIPPLES = 8;
  const rip = new Float32Array(RIPPLES * 3).fill(-1);
  const born = new Float64Array(RIPPLES).fill(-1e9);
  let next = 0, lastX = -1, lastY = -1, lastT = 0;
  if (!coarse && !reduced) {
    area.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.height;
      const y = (r.bottom - e.clientY) / r.height; // в WebGL ось Y снизу вверх
      const now = performance.now();
      if (Math.hypot(x - lastX, y - lastY) < 0.06 || now - lastT < 90) return;
      lastX = x;
      lastY = y;
      lastT = now;
      rip[next * 3] = x;
      rip[next * 3 + 1] = y;
      born[next] = now;
      next = (next + 1) % RIPPLES;
    });
  }

  let p = 0;
  const draw = (time: number) => {
    for (let i = 0; i < RIPPLES; i++) {
      const age = (time - born[i]) / 1000;
      rip[i * 3 + 2] = age < 2.5 ? age : -1;
    }
    gl.uniform3fv(uRip, rip);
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
