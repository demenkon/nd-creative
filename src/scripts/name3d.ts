/**
 * NIKITA DEMENKO в настоящем 3D.
 *
 * Буквы — объёмные (выдавленные контуры шрифта Inter ExtraBold), обколотые как настоящий камень (rough-stone.ts),
 * материал — глянцевый чёрный камень: рельеф и блеск взяты из фото твоих N и D, сверху лак,
 * в котором отражается мягкая студия (сгенерированная, без файлов).
 *  — Буквы вырастают снизу по одной после загрузочного экрана.
 *  — Возле курсора буквы поворачиваются к нему «волной», за курсором ходит свет.
 *  — Когда играет музыка, свет бьёт в такт бочке.
 * Координаты: 1 единица сцены = 1 em шрифта имени, поэтому 3D точно совпадает с местом,
 * которое под имя выделено в вёрстке.
 *
 * Производительность: рисуем только пока первый экран виден и вкладка открыта;
 * плотность пикселей не выше 1.75; на телефонах — 30 кадров в секунду.
 */
import {
  AmbientLight,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PointLight,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShapePath,
  TextureLoader,
  Vector2,
  WebGLRenderer,
  ACESFilmicToneMapping,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import glyphs from '../assets/hero/name-glyphs.json';
import atlasAvif from '../assets/hero/stone-atlas.avif';
import atlasWebp from '../assets/hero/stone-atlas.webp';
import { pulse } from './sound';
import { roughen } from './rough-stone';

const DEPTH = 0.2; // толщина букв, em
const FOV = 18;
const WORD_GAP = 0.06; // между строками на телефоне, em
const LINE = 0.8; // высота строки, em (как в CSS)

// Камень на лицевой стороне: 3 полосы в атласе, высота полосы ≈ 0.75em
const V_PER_EM = 1 / 3 / 0.75;
const U_PER_EM = V_PER_EM * (624 / 1440);

interface Letter {
  mesh: Mesh;
  /** центр буквы в раскладке (без анимаций) */
  bx: number;
  by: number;
  delay: number;
}

export interface Name3D {
  intro(): void;
  layout(): void;
}

type Cmd = { t: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number };

function loadTexture(): Promise<Texture> {
  const loader = new TextureLoader();
  return new Promise((resolve, reject) => {
    loader.load(atlasAvif.src, resolve, undefined, () => loader.load(atlasWebp.src, resolve, undefined, reject));
  });
}

export async function startName3D(canvas: HTMLCanvasElement, nameEl: HTMLElement, area: HTMLElement): Promise<Name3D | null> {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  const coarse = matchMedia('(pointer: coarse)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const atlas = await loadTexture();
  // Атлас здесь — не цвет, а данные (рельеф и блеск), поэтому без sRGB-преобразования
  atlas.wrapS = atlas.wrapT = RepeatWrapping;
  atlas.anisotropy = renderer.capabilities.getMaxAnisotropy();

  // Глубокий чёрный камень: прожилки дают мелкий рельеф и разный блеск, лёгкий природный глянец
  const face = new MeshPhysicalMaterial({
    color: 0x050505,
    roughness: 0.75,
    roughnessMap: atlas,
    bumpMap: atlas,
    bumpScale: 0.4,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.3,
  });
  const side = face.clone();
  side.color.setHex(0x030303);
  const material = [face, side];

  const scene = new Scene();
  // Отражения: мягкая «студия» в памяти — глянец без неё выглядит плоским
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);

  /* ---------- Свет ---------- */
  scene.add(new AmbientLight(0xffffff, 0.15));
  const key = new DirectionalLight(0xffffff, 3); // основной, сверху слева
  const top = new DirectionalLight(0xffffff, 2.6); // скользящий сверху — проявляет рельеф камня
  const rim = new DirectionalLight(0xffffff, 2); // контровой справа — светлые грани
  scene.add(key, top, rim, key.target, top.target, rim.target);
  const torch = new PointLight(0xffffff, 0, 4, 1.4); // свет за курсором
  scene.add(torch);

  /* ---------- Буквы ---------- */
  const group = new Group();
  scene.add(group);
  const letters: Letter[][] = [];
  let index = 0;

  for (const word of glyphs.words) {
    const row: Letter[] = [];
    for (const g of word.letters) {
      const path = new ShapePath();
      for (const c of g.cmds as Cmd[]) {
        if (c.t === 'M') path.moveTo(c.x!, c.y!);
        else if (c.t === 'L') path.lineTo(c.x!, c.y!);
        else if (c.t === 'Q') path.quadraticCurveTo(c.x1!, c.y1!, c.x!, c.y!);
        else if (c.t === 'C') path.bezierCurveTo(c.x1!, c.y1!, c.x2!, c.y2!, c.x!, c.y!);
      }
      // У каждой буквы свой кусок камня
      const i = index++;
      const offU = (Math.floor(i / 3) % 4) * 0.25 + 0.02;
      const offV = (i % 3) / 3;
      const uv = (a: number, b: number) => new Vector2(a * U_PER_EM + offU, b * V_PER_EM + offV);

      const geo = new ExtrudeGeometry(path.toShapes(), {
        depth: DEPTH,
        curveSegments: 8,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.014,
        bevelSegments: 3,
        UVGenerator: {
          generateTopUV(_g, v, a, b, c) {
            return [a, b, c].map((k) => uv(v[k * 3], v[k * 3 + 1]));
          },
          generateSideWallUV(_g, v, a, b, c, d) {
            const horizontal = Math.abs(v[a * 3 + 1] - v[b * 3 + 1]) < Math.abs(v[a * 3] - v[b * 3]);
            return [a, b, c, d].map((k) => uv(horizontal ? v[k * 3] : v[k * 3 + 1], v[k * 3 + 2] * 2));
          },
        },
      });
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const cx = (bb.min.x + bb.max.x) / 2;
      const cy = (bb.min.y + bb.max.y) / 2;
      // Колотый камень вместо идеальной вырезки: сколы, волны, неровный край
      const stone = roughen(geo, i);
      // Центр буквы — в ноль (чтобы крутилась вокруг себя), лицевая сторона — в z=0
      stone.translate(-cx, -cy, -DEPTH - 0.03);
      const mesh = new Mesh(stone, material);
      mesh.userData = { cx, cy };
      group.add(mesh);
      row.push({ mesh, bx: 0, by: 0, delay: i * 0.045 });
    }
    letters.push(row);
  }

  /* ---------- Раскладка под размер вёрстки ---------- */
  let fs = 100; // px в 1 em
  let nameW = 1; // ширина имени, em
  const all = letters.flat();

  function layout() {
    fs = parseFloat(getComputedStyle(nameEl).fontSize);
    const nr = nameEl.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    nameW = nr.width / fs;
    const twoLines = nameEl.hasAttribute('data-two-lines');
    const [w1, w2] = glyphs.words;
    const layouts = twoLines
      ? [
          { x: 0, y: LINE + WORD_GAP },
          { x: 0, y: 0 },
        ]
      : [
          { x: 0, y: 0 },
          { x: nameW - w2.width, y: 0 },
        ];
    // Базовая линия — чуть выше низа блока имени
    const baseline = 0.04;
    letters.forEach((row, r) =>
      row.forEach((l, k) => {
        const g = (r === 0 ? w1 : w2).letters[k];
        l.bx = layouts[r].x + g.x + l.mesh.userData.cx;
        l.by = layouts[r].y + baseline + l.mesh.userData.cy;
      }),
    );

    // Камера: плоскость z=0 совпадает с пикселями вёрстки один к одному
    renderer.setSize(cr.width, cr.height, false);
    camera.aspect = cr.width / cr.height;
    const h = cr.height / fs;
    const d = h / 2 / Math.tan((FOV * Math.PI) / 360);
    const cx = (cr.left + cr.width / 2 - nr.left) / fs;
    const cy = (nr.bottom - (cr.top + cr.height / 2)) / fs;
    camera.position.set(cx, cy, d);
    camera.lookAt(cx, cy, 0);
    camera.near = d * 0.5;
    camera.far = d * 2;
    camera.updateProjectionMatrix();

    group.position.set(0, 0, 0);
    key.position.set(cx - 3, cy + 4, 5);
    key.target.position.set(cx, cy, 0);
    top.position.set(cx, cy + 6, 1.2);
    top.target.position.set(cx, cy, 0);
    rim.position.set(cx + 5, cy + 1, 1.5);
    rim.target.position.set(cx, cy, 0);
    if (!running) render(performance.now());
  }

  /* ---------- Курсор ---------- */
  let mx = -99, my = -99; // курсор в координатах сцены (em)
  let tmx = -99, tmy = -99;
  let power = 0, targetPower = 0;
  area.addEventListener('pointermove', (e) => {
    const nr = nameEl.getBoundingClientRect();
    tmx = (e.clientX - nr.left) / fs;
    tmy = (nr.bottom - e.clientY) / fs;
    if (mx < -90) {
      mx = tmx;
      my = tmy;
    }
    targetPower = 1;
  });
  area.addEventListener('pointerleave', () => (targetPower = 0));

  /* ---------- Анимация ---------- */
  let introStart = -1;
  const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);
  let p = 0;

  function render(now: number) {
    const t = now / 1000;
    if (coarse) {
      // На телефоне «курсор» сам гуляет по буквам
      tmx = nameW * (0.5 + 0.45 * Math.sin(t * 0.45));
      tmy = 0.4 + 0.25 * Math.sin(t * 0.8);
      targetPower = 1;
      if (mx < -90) {
        mx = tmx;
        my = tmy;
      }
    }
    mx += (tmx - mx) * 0.08;
    my += (tmy - my) * 0.08;
    power += (targetPower - power) * 0.06;
    const beat = pulse();
    p = beat > p ? p + (beat - p) * 0.6 : p * 0.88;

    torch.position.set(mx, my, 0.9);
    torch.intensity = power * (6 + p * 6);
    key.intensity = 3 + p * 1.8;

    for (const l of all) {
      const e = introStart < 0 ? 0 : ease((t - introStart - l.delay) / 1.3);
      // Волна у курсора: буквы рядом поворачиваются к нему и выходят вперёд
      const dx = mx - l.bx;
      const dy = my - l.by;
      const near = Math.exp(-(dx * dx) / 0.9) * power;
      const m = l.mesh;
      m.position.set(l.bx, l.by - (1 - e) * 1.1, near * 0.08);
      m.rotation.set(-(1 - e) * 1.2 - near * Math.max(-1, Math.min(1, dy)) * 0.25, near * Math.max(-1, Math.min(1, dx)) * 0.45, 0);
    }
    renderer.render(scene, camera);
  }

  /* ---------- Цикл: только когда видно ---------- */
  let running = false;
  let raf = 0;
  let onScreen = true;
  let last = 0;
  const FRAME_MS = coarse ? 1000 / 30 : 0;
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (FRAME_MS && now - last < FRAME_MS) return;
    last = now;
    render(now);
  };
  const update = () => {
    const run = onScreen && !document.hidden && !reduced;
    if (run && !raf) raf = requestAnimationFrame(loop);
    if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    running = run;
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  }).observe(area);
  document.addEventListener('visibilitychange', update);

  layout();
  update();

  return {
    intro() {
      if (introStart !== -1) return;
      introStart = reduced ? -10 : performance.now() / 1000;
      if (reduced) render(performance.now());
    },
    layout,
  };
}
