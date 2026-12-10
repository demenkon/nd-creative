/**
 * Делает из идеально ровной буквы колотый камень.
 *
 * 1. Дробим поверхность на мелкие треугольники (иначе гнуть нечего: у ровной грани всего пара вершин).
 * 2. Сдвигаем каждую вершину шумом: крупные волны (неровный скол), мелкая зернистость
 *    и редкие вмятины-сколы. Сдвиг зависит только от положения точки, поэтому соседние
 *    грани остаются состыкованными — без щелей.
 * 3. Пересчитываем освещение граней: рядом лежащие грани сглаживаются, а острые углы букв
 *    остаются острыми.
 *
 * Считается один раз при загрузке, дальше это обычная геометрия.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

/** Плавный шум −1..1 */
function noise(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const plane = (k: number) =>
    lerp(lerp(hash(ix, iy, k), hash(ix + 1, iy, k), ux), lerp(hash(ix, iy + 1, k), hash(ix + 1, iy + 1, k), ux), uy);
  return lerp(plane(iz), plane(iz + 1), uz);
}

const fbm = (x: number, y: number, z: number) =>
  noise(x, y, z) * 0.6 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.28 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.12;

/** Сдвиг точки камня (всё в em шрифта) */
function displace(p: Vector3, s: number, out: Vector3) {
  const { x, y, z } = p;
  const fine = noise(x * 34 + s, y * 34, z * 34) * 0.004;
  // Края букв «гуляют» — силуэт неровный, как у отколотого куска
  out.x = noise(x * 8 + s + 11, y * 8, z * 8) * 0.014 + fine;
  out.y = noise(x * 8 + s + 23, y * 8, z * 8) * 0.014 + fine;
  // Лицевая сторона — волнистая, с редкими сколами-вмятинами
  const chip = Math.max(0, noise(x * 3.2 + s + 50, y * 3.2, 0) - 0.3) * 0.09;
  out.z = fbm(x * 4 + s, y * 4, z * 4) * 0.035 + noise(x * 13 + s, y * 13, z * 13) * 0.01 + fine - chip;
  return out;
}

/** Выделяем треугольники одной группы (лицевые стороны или боковые) в отдельную геометрию */
function pickGroup(geo: BufferGeometry, g: { start: number; count: number }) {
  const part = new BufferGeometry();
  for (const name of ['position', 'uv'] as const) {
    const a = geo.getAttribute(name);
    part.setAttribute(name, new BufferAttribute((a.array as Float32Array).slice(g.start * a.itemSize, (g.start + g.count) * a.itemSize), a.itemSize));
  }
  return part;
}

/** Нормали с учётом соседей: сглаживаем только грани, которые сходятся под углом меньше ~50° */
function smoothNormals(geo: BufferGeometry) {
  const pos = geo.getAttribute('position');
  const n = pos.count;
  const faceN: Vector3[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const byPoint = new Map<string, number[]>();
  const key = (i: number) => `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`;
  for (let f = 0; f < n / 3; f++) {
    a.fromBufferAttribute(pos, f * 3);
    b.fromBufferAttribute(pos, f * 3 + 1);
    c.fromBufferAttribute(pos, f * 3 + 2);
    const fn = new Vector3().subVectors(c, b).cross(new Vector3().subVectors(a, b)); // длина ~ площадь
    faceN.push(fn);
    for (let k = 0; k < 3; k++) {
      const id = key(f * 3 + k);
      const list = byPoint.get(id);
      if (list) list.push(f);
      else byPoint.set(id, [f]);
    }
  }
  const normals = new Float32Array(n * 3);
  const sum = new Vector3(), own = new Vector3();
  for (let i = 0; i < n; i++) {
    const f = Math.floor(i / 3);
    own.copy(faceN[f]).normalize();
    sum.set(0, 0, 0);
    for (const g of byPoint.get(key(i))!) {
      const fn = faceN[g];
      const len = fn.length();
      if (len > 0 && fn.dot(own) / len > 0.64) sum.add(fn);
    }
    if (sum.lengthSq() === 0) sum.copy(own);
    sum.normalize();
    normals.set([sum.x, sum.y, sum.z], i * 3);
  }
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
}

export function roughen(geo: BufferGeometry, seed: number): BufferGeometry {
  const tess = new TessellateModifier(0.03, 7);
  const s = seed * 17.3;
  const p = new Vector3(), d = new Vector3();
  const parts = geo.groups.map((g) => {
    let part = pickGroup(geo, g);
    part.computeVertexNormals();
    part = tess.modify(part);
    part.deleteAttribute('normal');
    const pos = part.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      displace(p, s, d);
      pos.setXYZ(i, p.x + d.x, p.y + d.y, p.z + d.z);
    }
    smoothNormals(part);
    return part;
  });
  geo.dispose();
  return mergeGeometries(parts, true)!;
}
