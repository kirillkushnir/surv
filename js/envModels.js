import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';

/**
 * Конфигурация 3D-моделей окружения (удобная ручная подгонка масштаба, посадки и теней).
 * Все пути строго относительные (./assets/...) для GitHub Pages и Capacitor.
 *
 * После загрузки каждая .glb автоматически нормируется по реальному Box3
 * к targetSize (по оси height / maxXZ / maxDim), после чего умножается на scale
 * и смещается по вертикали на yOffset.
 * Для деревьев (tree) дополнительно автоматически замеряется реальный центр и радиус
 * ствола на высоте 0.75–1.25 м, чтобы ствол стоял строго в (0, 0), а зарубки, пеньки
 * и снятая кора плотно совпадали со стволом.
 */
export const ENV_CONFIG = {
  tree: {
    variants: [
      { key: 'Tree1', url: './assets/Tree1.glb' },
      { key: 'Tree2', url: './assets/Tree2.glb' },
      { key: 'Tree3', url: './assets/Tree3.glb' },
      { key: 'Tree4', url: './assets/Tree4.glb' },
    ],
    normalizeAxis: 'height',
    targetSize: 8.6, // с разбросом scale чанка (0.82..1.28) даёт ~7–11 м
    scale: 1.0,
    yOffset: -0.28, // в паре с min-высотой по пятну 0.48 м даёт гарантированное заглубление -0.40..-0.55 м на склонах
    trunkRadius: 0.13, // фоллбэк-радиус ствола, уточняется замером геометрии при загрузке
    castShadow: true, // ствол отбрасывает тень; alpha-cutout листва без теней на мобильных
    receiveShadow: true,
    isFoliageAsset: true,
    maxInstancesPerVariant: 320,
  },
  spruce: {
    url: './assets/Spruce.glb', // автопроверка: если появится в ./assets/, грузится через InstancedMesh
    normalizeAxis: 'height',
    targetSize: 9.2,
    scale: 1.0,
    yOffset: -0.32,
    trunkRadius: 0.145,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: true,
    maxInstancesPerVariant: 340,
  },
  bush: {
    variants: [
      { key: 'Bush1', url: './assets/Bush1.glb' },
      { key: 'Bush2', url: './assets/Bush2.glb' },
    ],
    normalizeAxis: 'height',
    targetSize: 1.25, // с разбросом даёт ~1.0–1.6 м
    scale: 1.0,
    yOffset: -0.15,
    castShadow: false,
    receiveShadow: false,
    castShadowHighOnly: true,
    isFoliageAsset: true,
    maxInstancesPerVariant: 200,
  },
  rock: {
    variants: [
      { key: 'Rock1', url: './assets/Rock1.glb' },
      { key: 'Rock2', url: './assets/Rock2.glb' },
      { key: 'Rock3', url: './assets/Rock3.glb' },
      { key: 'Rock4', url: './assets/Rock4.glb' },
    ],
    normalizeAxis: 'maxXZ',
    targetSize: 0.82, // уменьшено на ~40%: декоративные камни 0.40–0.85 м, добываемые валуны 0.95–1.35 м
    scale: 1.0,
    yOffset: -0.16,
    castShadow: true, // камни отбрасывают чёткую тень (всего 4 глобальных InstancedMesh)
    castShadowHighOnly: false,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 220,
  },
  snag: {
    variants: [{ key: 'Snag', url: './assets/Snag.glb' }],
    normalizeAxis: 'maxDim',
    targetSize: 2.3,
    scale: 1.0,
    yOffset: -0.18,
    castShadow: false,
    castShadowHighOnly: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 160,
  },
  trunk: {
    variants: [{ key: 'Trunk', url: './assets/Trunk.glb' }],
    normalizeAxis: 'maxDim',
    targetSize: 2.9,
    scale: 1.0,
    yOffset: -0.22,
    castShadow: false,
    castShadowHighOnly: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 160,
  },
  campfire: {
    variants: [{ key: 'Campfire', url: './assets/Campfire.glb' }],
    normalizeAxis: 'maxXZ',
    targetSize: 1.18, // ~1.1 м в диаметре (совпадает с кольцом камней и коллайдером)
    scale: 1.0,
    yOffset: -0.06,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 32,
  },
};

const WHITE_COLOR = new THREE.Color(0xffffff);
const TMP_COLOR = new THREE.Color();

function detectIsMobile() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS в режиме десктопного Safari шлёт Macintosh, но имеет touch
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    try {
      if (window.matchMedia('(pointer: coarse)').matches) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

// Плагин для GLTFLoader: безопасно пропускает пустые слоты текстур без source (UDIM-артефакты Blender)
function registerSafeTexturePlugin(loader) {
  loader.register((parser) => ({
    name: 'WILD_safe_empty_texture',
    loadTexture(textureIndex) {
      const texDef = parser.json.textures && parser.json.textures[textureIndex];
      if (!texDef) return Promise.resolve(null);
      const hasExtSource =
        texDef.extensions &&
        Object.values(texDef.extensions).some((ext) => ext && ext.source !== undefined);
      if (texDef.source === undefined && !hasExtSource) {
        return Promise.resolve(null);
      }
      return null;
    },
  }));
}

function optimizeMaterial(mat, { isFoliageAsset, category, rockFallbackMat }) {
  if (!mat) return { material: mat, isFoliage: false };

  if (mat.map) mat.map.anisotropy = 4;
  if (mat.normalMap) mat.normalMap.anisotropy = 4;

  // Критично для мобильного WebGL: чистый alpha-cutout без чёрных квадратов и сортировки blend
  const nameLower = (mat.name || '').toLowerCase();
  const isFoliage =
    isFoliageAsset &&
    (mat.transparent ||
      !!mat.alphaMap ||
      /branch|leaf|leaves|foliage|shrub|bush|crown|needle/.test(nameLower));

  if (isFoliage) {
    mat.transparent = false;
    mat.alphaTest = 0.45;
    mat.side = THREE.DoubleSide;
    mat.depthWrite = true;
    if (mat.roughness !== undefined) mat.roughness = Math.max(0.75, mat.roughness);
  }

  // Если у камня (например, Rock1/Rock3/Rock4) при экспорте UDIM потерялся BaseColor —
  // подхватываем общую PBR-текстуру камня и осветляем тон, чтобы камни не выглядели как уголь.
  if (category === 'rock') {
    if (!mat.map && rockFallbackMat) {
      if (rockFallbackMat.map) mat.map = rockFallbackMat.map;
      if (!mat.normalMap && rockFallbackMat.normalMap) mat.normalMap = rockFallbackMat.normalMap;
    }
    if (mat.color) mat.color.setHex(0xe2e6de);
    if (mat.emissive) mat.emissive.setHex(0x0c0e0c);
    if (mat.roughness !== undefined) mat.roughness = Math.max(0.84, mat.roughness);
    if (mat.metalness !== undefined) mat.metalness = Math.min(0.04, mat.metalness);
  }

  mat.needsUpdate = true;
  return { material: mat, isFoliage };
}

// Точный замер центра (cx, cz) и радиуса сечения ствола пересечением рёбер треугольников плоскостью Y = yPlane
function sliceGeometryAtY(geo, yPlane) {
  const pos = geo && geo.attributes ? geo.attributes.position : null;
  if (!pos) return null;
  const idx = geo.index;
  const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
  const pts = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const xs = [pos.getX(i0), pos.getX(i1), pos.getX(i2)];
    const ys = [pos.getY(i0), pos.getY(i1), pos.getY(i2)];
    const zs = [pos.getZ(i0), pos.getZ(i1), pos.getZ(i2)];

    for (let e = 0; e < 3; e++) {
      const n = (e + 1) % 3;
      const ya = ys[e];
      const yb = ys[n];
      if ((ya <= yPlane && yb >= yPlane) || (yb <= yPlane && ya >= yPlane)) {
        const dy = yb - ya;
        if (Math.abs(dy) < 1e-6) continue;
        const frac = (yPlane - ya) / dy;
        pts.push(xs[e] + (xs[n] - xs[e]) * frac, zs[e] + (zs[n] - zs[e]) * frac);
      }
    }
  }

  const count = pts.length / 2;
  if (count < 4) return null;
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < pts.length; i += 2) {
    sx += pts[i];
    sz += pts[i + 1];
  }
  const cx = sx / count;
  const cz = sz / count;
  let sumR = 0;
  let maxR = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const r = Math.hypot(pts[i] - cx, pts[i + 1] - cz);
    sumR += r;
    if (r > maxR) maxR = r;
  }
  return { cx, cz, avgR: sumR / count, maxR };
}

function measureTreeTrunk(parts, fallbackRadius = 0.13) {
  const trunkPart = parts.find((p) => !p.isFoliage) || parts[0];
  if (!trunkPart) return { cx: 0, cz: 0, radius: fallbackRadius };

  const heights = [0.75, 1.0, 1.25];
  let sumCx = 0;
  let sumCz = 0;
  let sumR = 0;
  let samples = 0;

  for (let i = 0; i < heights.length; i++) {
    const sl = sliceGeometryAtY(trunkPart.geometry, heights[i]);
    if (!sl) continue;
    sumCx += sl.cx;
    sumCz += sl.cz;
    // Берём чуть выше среднего (ближе к maxR), чтобы открытое кольцо не резало кору ствола
    sumR += sl.avgR * 0.35 + sl.maxR * 0.65;
    samples++;
  }

  if (!samples) return { cx: 0, cz: 0, radius: fallbackRadius };
  return {
    cx: sumCx / samples,
    cz: sumCz / samples,
    radius: THREE.MathUtils.clamp(sumR / samples, 0.08, 0.22),
  };
}

function extractNormalizedParts(gltfScene, category, cfg, rockFallbackMat) {
  const rawParts = [];
  const exactBox = new THREE.Box3();

  gltfScene.updateMatrixWorld(true);
  gltfScene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;

    const geo = obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);
    geo.computeBoundingBox();
    if (geo.boundingBox) exactBox.union(geo.boundingBox);

    let mat;
    let isFoliage = false;
    if (Array.isArray(obj.material)) {
      mat = obj.material.map((m) => {
        const res = optimizeMaterial(m, {
          isFoliageAsset: cfg.isFoliageAsset,
          category,
          rockFallbackMat,
        });
        if (res.isFoliage) isFoliage = true;
        return res.material;
      });
    } else {
      const res = optimizeMaterial(obj.material, {
        isFoliageAsset: cfg.isFoliageAsset,
        category,
        rockFallbackMat,
      });
      mat = res.material;
      isFoliage = res.isFoliage;
    }

    rawParts.push({ geometry: geo, material: mat, isFoliage });
  });

  if (!rawParts.length || exactBox.isEmpty()) {
    return { parts: rawParts, trunkRadius: cfg.trunkRadius || 0.13 };
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  exactBox.getSize(size);
  exactBox.getCenter(center);

  let basis = size.y;
  if (cfg.normalizeAxis === 'maxXZ') basis = Math.max(size.x, size.z);
  else if (cfg.normalizeAxis === 'maxDim') basis = Math.max(size.x, size.y, size.z);

  const safeBasis = basis > 0.001 ? basis : 1;
  const normScale = ((cfg.targetSize || 1) / safeBasis) * (cfg.scale || 1);

  const mShift = new THREE.Matrix4().makeTranslation(-center.x, -exactBox.min.y, -center.z);
  const mScale = new THREE.Matrix4().makeScale(normScale, normScale, normScale);
  const mGround = new THREE.Matrix4().makeTranslation(0, cfg.yOffset || 0, 0);
  const normMatrix = new THREE.Matrix4().multiplyMatrices(mGround, mScale).multiply(mShift);

  for (const part of rawParts) {
    part.geometry.applyMatrix4(normMatrix);
  }

  // Для деревьев центрируем X/Z по реальному центру ствола (а не асимметричной кроны),
  // чтобы коллайдер, пень, зарубка и снятая кора точно совпадали со стволом.
  let trunkRadius = cfg.trunkRadius || 0.13;
  if (category === 'tree') {
    const trunkInfo = measureTreeTrunk(rawParts, trunkRadius);
    trunkRadius = trunkInfo.radius;
    if (Math.abs(trunkInfo.cx) > 0.001 || Math.abs(trunkInfo.cz) > 0.001) {
      const recenter = new THREE.Matrix4().makeTranslation(-trunkInfo.cx, 0, -trunkInfo.cz);
      for (const part of rawParts) {
        part.geometry.applyMatrix4(recenter);
      }
    }
  }

  for (const part of rawParts) {
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  let bushMetrics = null;
  if (category === 'bush') {
    const bBox = new THREE.Box3();
    for (const part of rawParts) {
      if (part.geometry.boundingBox) bBox.union(part.geometry.boundingBox);
    }
    const bSize = new THREE.Vector3();
    bBox.getSize(bSize);
    const minY = bBox.min.y;
    const height = Math.max(0.4, bSize.y);
    const yLo = minY + height * 0.35;
    const yHi = minY + height * 0.85;
    const rList = [];
    for (const part of rawParts) {
      const pos = part.geometry.attributes && part.geometry.attributes.position;
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        const py = pos.getY(i);
        if (py >= yLo && py <= yHi) {
          rList.push(Math.hypot(pos.getX(i), pos.getZ(i)));
        }
      }
    }
    rList.sort((a, b) => a - b);
    const p80 = rList.length ? rList[Math.floor(rList.length * 0.8)] : Math.max(bSize.x, bSize.z) * 0.42;
    const halfX = Math.max(0.25, bSize.x * 0.5);
    const halfZ = Math.max(0.25, bSize.z * 0.5);
    const scaleBias = Math.min(1.0, p80 / Math.max(halfX, halfZ));
    bushMetrics = {
      minY,
      maxY: bBox.max.y,
      height,
      rx: halfX * scaleBias,
      rz: halfZ * scaleBias,
      crownR: p80,
    };
  }

  return { parts: rawParts, trunkRadius, bushMetrics };
}

export function createEnvModelsManager({
  scene,
  gfx = null,
  worldMaterials = null,
  config = ENV_CONFIG,
} = {}) {
  const loader = new GLTFLoader();
  registerSafeTexturePlugin(loader);

  const isMobile = detectIsMobile();

  const instancedRoot = new THREE.Group();
  instancedRoot.name = 'env_instanced_root';
  if (scene) scene.add(instancedRoot);

  const loadPromises = new Map(); // url -> Promise<boolean>
  const variantsByKey = new Map(); // variantKey -> { key, category, cfg, parts, trunkRadius, bushMetrics, pool }
  const loadedKeysByCategory = new Map(); // category -> string[]
  const trackedClones = new Set(); // { root, category, cfg, parts }

  let currentPreset = gfx ? gfx.getPreset() : { id: 'medium', shadows: true };

  function resolvePartShadowFlags(cfg, isFoliage) {
    const shadowsEnabled = currentPreset ? !!currentPreset.shadows : true;
    const presetId = currentPreset && currentPreset.id ? currentPreset.id : 'medium';

    if (!shadowsEnabled) {
      return { cast: false, receive: false };
    }

    // Даже на пресете «Ультра» не включаем castShadow/receiveShadow для alphaTest-листвы
    // деревьев и кустов — shadow-pass рендерит только стволы, крупные камни, костры, персонажа и фауну.
    if (isFoliage) {
      return {
        cast: false,
        receive: false,
      };
    }

    const castAllowed = cfg.castShadowHighOnly
      ? !isMobile && (presetId === 'high' || presetId === 'ultra')
      : !!cfg.castShadow;

    return {
      cast: castAllowed,
      receive: !!cfg.receiveShadow,
    };
  }

  function createVariantPool(entry) {
    const cap = entry.cfg.maxInstancesPerVariant || 160;
    const meshes = entry.parts.map((part) => {
      const sh = resolvePartShadowFlags(entry.cfg, part.isFoliage);
      const im = new THREE.InstancedMesh(part.geometry, part.material, cap);
      im.count = 0;
      im.visible = false;
      im.frustumCulled = false;
      im.castShadow = sh.cast;
      im.receiveShadow = sh.receive;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Инициализируем instanceColor белым для поддержки опциональной тонировки камней
      if (entry.category === 'rock') {
        for (let i = 0; i < cap; i++) im.setColorAt(i, WHITE_COLOR);
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      instancedRoot.add(im);
      return im;
    });

    return {
      entry,
      capacity: cap,
      meshes,
      handles: [],
      visibleCount: 0,
      dirty: false,
    };
  }

  function applyGraphicsPreset(preset) {
    currentPreset = preset || { id: 'medium', shadows: true };

    for (const entry of variantsByKey.values()) {
      if (!entry.pool) continue;
      for (let i = 0; i < entry.pool.meshes.length; i++) {
        const part = entry.parts[i];
        const sh = resolvePartShadowFlags(entry.cfg, !!(part && part.isFoliage));
        entry.pool.meshes[i].castShadow = sh.cast;
        entry.pool.meshes[i].receiveShadow = sh.receive;
      }
    }

    for (const rec of trackedClones) {
      if (!rec.root.parent) {
        trackedClones.delete(rec);
        continue;
      }
      let idx = 0;
      rec.root.traverse((o) => {
        if (!o.isMesh) return;
        const part = rec.parts && rec.parts[idx++];
        const sh = resolvePartShadowFlags(rec.cfg, !!(part && part.isFoliage));
        o.castShadow = sh.cast;
        o.receiveShadow = sh.receive;
      });
    }
  }

  if (gfx && typeof gfx.onChange === 'function') {
    gfx.onChange(applyGraphicsPreset);
  }

  function loadVariant(category, variant, cfg) {
    if (loadPromises.has(variant.url)) return loadPromises.get(variant.url);

    const promise = new Promise((resolve) => {
      loader.load(
        variant.url,
        (gltf) => {
          try {
            const { parts, trunkRadius, bushMetrics } = extractNormalizedParts(gltf.scene, category, cfg, null);
            if (!parts.length) {
              console.warn(`[EnvModels] Модель ${variant.url} не содержит мешей — фоллбэк`);
              resolve(false);
              return;
            }

            const entry = {
              key: variant.key,
              url: variant.url,
              category,
              cfg,
              parts,
              trunkRadius,
              bushMetrics,
              pool: null,
            };
            variantsByKey.set(variant.key, entry);

            if (!loadedKeysByCategory.has(category)) loadedKeysByCategory.set(category, []);
            loadedKeysByCategory.get(category).push(variant.key);

            const extraInfo =
              category === 'tree'
                ? `, r_ствола=${trunkRadius.toFixed(3)}м`
                : category === 'bush' && bushMetrics
                  ? `, крона=(${bushMetrics.rx.toFixed(2)}×${bushMetrics.rz.toFixed(2)}×${bushMetrics.height.toFixed(2)}м)`
                  : '';
            console.info(
              `[EnvModels] ✓ ${variant.key} (${variant.url}): ${parts.length} саб-меш(а)${extraInfo}`
            );
            resolve(true);
          } catch (err) {
            console.warn(
              `[EnvModels] Ошибка обработки ${variant.url} — используется процедурная модель:`,
              err
            );
            resolve(false);
          }
        },
        undefined,
        (err) => {
          console.warn(
            `[EnvModels] Не удалось загрузить ${variant.url} — используется процедурная модель:`,
            err
          );
          resolve(false);
        }
      );
    });

    loadPromises.set(variant.url, promise);
    return promise;
  }

  // Высококонтрастная процедурная текстура белой берёзовой коры с чечевичками и тёмным основанием
  function createHighContrastBirchBarkTex() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const w = 256;
    const h = 512;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    // Кремово-белая береста
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#f3f1ea');
    bg.addColorStop(0.74, '#ece8dc');
    bg.addColorStop(0.88, '#9b9485');
    bg.addColorStop(1.0, '#2c2722');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Лёгкие бумажные слои
    let seed = 4219;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 45; i++) {
      const y = rnd() * h * 0.85;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(218, 210, 192, 0.32)' : 'rgba(255, 254, 250, 0.28)';
      ctx.fillRect(0, y, w, 2 + rnd() * 6);
    }

    // Контрастные чёрные горизонтальные чечевички и сучки
    for (let i = 0; i < 190; i++) {
      const x = rnd() * w;
      const y = rnd() * h * 0.86;
      const lw = 10 + rnd() * 34;
      const lh = 1.6 + rnd() * 3.4;
      ctx.fillStyle = `rgba(26, 24, 22, ${(0.62 + rnd() * 0.34).toFixed(2)})`;
      ctx.fillRect(x, y, lw, lh);
      if (x + lw > w) ctx.fillRect(x - w, y, lw, lh);
    }
    // Более крупные тёмные «глазки» и трещины коры
    for (let i = 0; i < 22; i++) {
      const x = rnd() * w;
      const y = rnd() * h * 0.84;
      const rw = 16 + rnd() * 26;
      const rh = 4 + rnd() * 6;
      ctx.fillStyle = 'rgba(22, 20, 18, 0.88)';
      ctx.beginPath();
      ctx.ellipse(x, y, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Тёмная трещиноватая кора у самого основания
    for (let i = 0; i < 55; i++) {
      const x = rnd() * w;
      const y = h * 0.82 + rnd() * h * 0.18;
      ctx.fillStyle = `rgba(24, 21, 18, ${(0.55 + rnd() * 0.4).toFixed(2)})`;
      ctx.fillRect(x, y, 4 + rnd() * 10, 14 + rnd() * 36);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function registerBirchVariant() {
    if (variantsByKey.has('TreeBirch')) return;
    const base = variantsByKey.get('Tree2') || variantsByKey.get('Tree3') || variantsByKey.get('Tree1');
    if (!base || !base.parts.length) return;

    const birchTex = createHighContrastBirchBarkTex();
    const birchParts = base.parts.map((part) => {
      if (!part.isFoliage) {
        const cloned = Array.isArray(part.material)
          ? part.material.map((m) => m.clone())
          : part.material.clone();
        const matsArr = Array.isArray(cloned) ? cloned : [cloned];
        for (const m of matsArr) {
          if (birchTex) m.map = birchTex;
          if (m.color) m.color.setHex(0xffffff);
          if (m.roughness !== undefined) m.roughness = 0.82;
          m.needsUpdate = true;
        }
        return { geometry: part.geometry, material: cloned, isFoliage: false };
      } else {
        const cloned = Array.isArray(part.material)
          ? part.material.map((m) => m.clone())
          : part.material.clone();
        const matsArr = Array.isArray(cloned) ? cloned : [cloned];
        for (const m of matsArr) {
          if (m.color) m.color.setHex(0xdcf4bc); // свежая светлая берёзовая листва
          m.needsUpdate = true;
        }
        return { geometry: part.geometry, material: cloned, isFoliage: true };
      }
    });

    variantsByKey.set('TreeBirch', {
      key: 'TreeBirch',
      url: base.url,
      category: 'tree',
      cfg: base.cfg,
      parts: birchParts,
      trunkRadius: base.trunkRadius,
      bushMetrics: null,
      pool: null,
    });
    if (!loadedKeysByCategory.has('tree')) loadedKeysByCategory.set('tree', []);
    loadedKeysByCategory.get('tree').push('TreeBirch');
  }

  // Текстура хвойных лап ели с тёмной сердцевиной и картой нормалей (фоллбэк до появления ./assets/Spruce.glb)
  function createSpruceNeedleMaps() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return { map: null, normalMap: null };
    }
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    if (!ctx) return { map: null, normalMap: null };

    // Глубокий градиент от тёмной сердцевины кроны (верх UV) к освещённым лапам (низ UV)
    const bg = ctx.createLinearGradient(0, 0, 0, s);
    bg.addColorStop(0.0, '#102216');
    bg.addColorStop(0.45, '#1c3a22');
    bg.addColorStop(1.0, '#2a4d2c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);

    // Карта высот для рельефной карты нормалей хвои
    const hCanvas = document.createElement('canvas');
    hCanvas.width = s;
    hCanvas.height = s;
    const hCtx = hCanvas.getContext('2d');
    if (hCtx) {
      hCtx.fillStyle = '#484848';
      hCtx.fillRect(0, 0, s, s);
    }

    let seed = 9187;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Тёмные межветвенные тени (убирают «бумажный» плоский вид конусов)
    for (let i = 0; i < 65; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const rx = 10 + rnd() * 20;
      const ry = 6 + rnd() * 14;
      ctx.fillStyle = 'rgba(8, 18, 12, 0.36)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (rnd() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
      if (hCtx) {
        hCtx.fillStyle = 'rgba(20, 20, 20, 0.45)';
        hCtx.beginPath();
        hCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        hCtx.fill();
      }
    }

    // Пучки свисающих еловых лап и хвоинок
    for (let i = 0; i < 720; i++) {
      const x = rnd() * s;
      const y = rnd() * s;
      const depth = y / s; // ближе к низу лапы — светлее и крупнее хвоя
      const len = 10 + rnd() * 18;
      const ang = (rnd() - 0.5) * 1.15 + Math.PI * 0.5;
      const ex = x + Math.cos(ang) * len;
      const ey = y + Math.sin(ang) * len;
      const shade = 0.72 + depth * 0.45 + rnd() * 0.25;
      const r = Math.min(255, Math.round(28 * shade));
      const g = Math.min(255, Math.round(64 * shade));
      const b = Math.min(255, Math.round(32 * shade));
      ctx.strokeStyle = `rgb(${r},${g},${b})`;
      ctx.lineWidth = 1.4 + rnd() * 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      if (hCtx) {
        const hv = Math.min(255, Math.round(115 + depth * 70 + rnd() * 55));
        hCtx.strokeStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.lineWidth = 1.6;
        hCtx.beginPath();
        hCtx.moveTo(x, y);
        hCtx.lineTo(ex, ey);
        hCtx.stroke();
      }
    }

    // Яркие молодые кончики побегов у кромки веток
    for (let i = 0; i < 140; i++) {
      const x = rnd() * s;
      const y = s * 0.42 + rnd() * s * 0.56;
      const len = 5 + rnd() * 9;
      const ang = (rnd() - 0.5) * 0.8 + Math.PI * 0.5;
      ctx.strokeStyle = 'rgba(86, 134, 68, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(c);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 2);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;

    let normalMap = null;
    if (hCtx) {
      const src = hCtx.getImageData(0, 0, s, s).data;
      const nCanvas = document.createElement('canvas');
      nCanvas.width = s;
      nCanvas.height = s;
      const nCtx = nCanvas.getContext('2d');
      if (nCtx) {
        const out = nCtx.createImageData(s, s);
        const dst = out.data;
        const mask = s - 1;
        const str = 3.2;
        for (let y = 0; y < s; y++) {
          const ym = (y - 1) & mask;
          const yp = (y + 1) & mask;
          for (let x = 0; x < s; x++) {
            const xm = (x - 1) & mask;
            const xp = (x + 1) & mask;
            const hL = src[(y * s + xm) * 4] / 255;
            const hR = src[(y * s + xp) * 4] / 255;
            const hD = src[(ym * s + x) * 4] / 255;
            const hU = src[(yp * s + x) * 4] / 255;
            let nx = (hL - hR) * str;
            let ny = (hD - hU) * str;
            let nz = 1.0;
            const inv = 1 / Math.hypot(nx, ny, nz);
            const idx = (y * s + x) * 4;
            dst[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
            dst[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
            dst[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
            dst[idx + 3] = 255;
          }
        }
        nCtx.putImageData(out, 0, 0);
        normalMap = new THREE.CanvasTexture(nCanvas);
        normalMap.wrapS = THREE.RepeatWrapping;
        normalMap.wrapT = THREE.RepeatWrapping;
        normalMap.repeat.set(3, 2);
        normalMap.colorSpace = THREE.NoColorSpace;
        normalMap.needsUpdate = true;
      }
    }

    return { map, normalMap };
  }

  // Многоярусная ель (6 неровных нависающих ярусов лап + красновато-бурый ствол + шишки = 3 InstancedMesh на всю карту)
  function registerProceduralSpruce() {
    if (variantsByKey.has('Spruce')) return;
    const spCfg = config.spruce || config.tree;

    const mergeNonIndexed = (geos) => {
      const list = geos.map((g) => {
        const ni = g.index ? g.toNonIndexed() : g.clone();
        if (!ni.attributes.normal) ni.computeVertexNormals();
        if (!ni.attributes.uv) {
          const cnt = ni.attributes.position.count;
          ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
        }
        g.dispose();
        return ni;
      });
      const merged = mergeGeometries(list, false);
      for (const l of list) l.dispose();
      return merged;
    };

    // 1. Красновато-бурый ствол с расширением к корням и заглублением -0.35 м
    const trunkBase = new THREE.CylinderGeometry(0.04, 0.175, 8.6, 8, 1);
    trunkBase.translate(0, 8.6 * 0.5 - 0.35, 0);
    const rootFlare = new THREE.CylinderGeometry(0.16, 0.25, 0.85, 8, 1);
    rootFlare.translate(0, 0.08, 0);
    const trunkGeo = mergeNonIndexed([trunkBase, rootFlare]);
    trunkGeo.computeBoundingBox();
    trunkGeo.computeBoundingSphere();

    const baseBarkMat =
      worldMaterials && worldMaterials.bark && worldMaterials.bark.pine
        ? worldMaterials.bark.pine.clone()
        : new THREE.MeshStandardMaterial({ color: 0x5c3a28, roughness: 0.94 });
    if (baseBarkMat.color) baseBarkMat.color.setHex(0x6e432c);
    baseBarkMat.needsUpdate = true;

    // 2. 6 неровных нависающих ярусов тёмно-хвойных лап с глубокой тёмной сердцевиной и зубчатым краем
    const tiers = [
      { y: 2.35, h: 2.05, r: 2.08, segs: 12, rot: 0.1 },
      { y: 3.55, h: 1.95, r: 1.80, segs: 12, rot: 0.72 },
      { y: 4.70, h: 1.85, r: 1.48, segs: 11, rot: 1.38 },
      { y: 5.80, h: 1.72, r: 1.16, segs: 10, rot: 2.05 },
      { y: 6.82, h: 1.56, r: 0.84, segs: 9, rot: 2.75 },
      { y: 7.75, h: 1.50, r: 0.52, segs: 8, rot: 0.45 },
    ];
    const boughGeos = [];
    for (let ti = 0; ti < tiers.length; ti++) {
      const t = tiers[ti];
      const cone = new THREE.ConeGeometry(t.r, t.h, t.segs, 3, false);
      const pos = cone.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      const col = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        let vx = pos.getX(i);
        let vy = pos.getY(i);
        let vz = pos.getZ(i);
        const rad = Math.hypot(vx, vz);
        const ang = Math.atan2(vz, vx);
        // Неровные нависающие хвойные лапы по нижнему краю яруса
        if (rad > 0.05) {
          const lobe =
            Math.sin(ang * 6 + ti * 1.9) * 0.16 +
            Math.cos(ang * 3 - ti * 1.1) * 0.10 +
            Math.sin(ang * 9 + ti * 0.7) * 0.05;
          const droop = vy < 0 ? -Math.abs(lobe) * 0.62 - 0.16 : Math.sin(ang * 5 + ti) * 0.04;
          const rScale = 1.0 + lobe;
          vx *= rScale;
          vz *= rScale;
          vy += droop;
          pos.setXYZ(i, vx, vy, vz);
        }
        // Глубокий объёмный градиент: тёмная сердцевина у ствола/снизу -> насыщенная хвоя на кончиках
        const tipFactor = Math.min(1, rad / Math.max(0.1, t.r));
        const heightFactor = (ti / (tiers.length - 1)) * 0.24;
        const underDark = vy < -t.h * 0.35 ? 0.52 : 1.0;
        const bright = (0.34 + tipFactor * 0.58 + heightFactor + (vy > 0 ? 0.12 : -0.06)) * underDark;
        col.setRGB(0.42 * bright, 0.74 * bright, 0.44 * bright);
        cols[i * 3] = col.r;
        cols[i * 3 + 1] = col.g;
        cols[i * 3 + 2] = col.b;
      }
      cone.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      cone.rotateY(t.rot);
      cone.translate(0, t.y, 0);
      cone.computeVertexNormals();
      boughGeos.push(cone);
    }
    const foliageGeo = mergeNonIndexed(boughGeos);
    foliageGeo.computeBoundingBox();
    foliageGeo.computeBoundingSphere();

    const needleMaps = createSpruceNeedleMaps();
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: needleMaps.map,
      normalMap: needleMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.90,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // 3. Тёмно-коричневые шишки, свисающие с нижних и средних веток
    const coneGeos = [];
    const coneRings = [
      { y: 1.62, r: 1.48, n: 6, phase: 0.3 },
      { y: 2.86, r: 1.24, n: 5, phase: 1.1 },
      { y: 4.02, r: 0.96, n: 4, phase: 0.7 },
    ];
    for (const cr of coneRings) {
      for (let i = 0; i < cr.n; i++) {
        const a = (i / cr.n) * Math.PI * 2 + cr.phase;
        const sc = new THREE.ConeGeometry(0.055, 0.16, 5);
        sc.rotateX(Math.PI); // острым концом вниз
        sc.translate(Math.cos(a) * cr.r, cr.y - (i % 2) * 0.1, Math.sin(a) * cr.r);
        coneGeos.push(sc);
      }
    }
    const conesGeo = mergeNonIndexed(coneGeos);
    conesGeo.computeBoundingBox();
    conesGeo.computeBoundingSphere();
    const conesMat = new THREE.MeshStandardMaterial({
      color: 0x4f301b,
      roughness: 0.85,
    });

    variantsByKey.set('Spruce', {
      key: 'Spruce',
      url: 'procedural:spruce',
      category: 'tree',
      cfg: spCfg,
      parts: [
        { geometry: trunkGeo, material: baseBarkMat, isFoliage: false },
        // Непрозрачная (без alphaTest) хвойная крона — всего 1 InstancedMesh, даёт настоящую хвойную тень на земле
        { geometry: foliageGeo, material: foliageMat, isFoliage: false },
        { geometry: conesGeo, material: conesMat, isFoliage: true },
      ],
      trunkRadius: spCfg.trunkRadius || 0.145,
      bushMetrics: null,
      pool: null,
    });
    if (!loadedKeysByCategory.has('tree')) loadedKeysByCategory.set('tree', []);
    loadedKeysByCategory.get('tree').push('Spruce');
  }

  async function tryLoadOptionalSpruce() {
    const spCfg = config.spruce;
    if (spCfg && spCfg.url && typeof fetch === 'function') {
      try {
        const res = await fetch(spCfg.url, { method: 'HEAD' });
        if (res && res.ok) {
          const ok = await loadVariant('tree', { key: 'Spruce', url: spCfg.url }, spCfg);
          if (ok) return;
        }
      } catch {
        // Нет ./assets/Spruce.glb — используем многоярусную процедурную ель без шума в консоли
      }
    }
    registerProceduralSpruce();
  }

  async function preloadAll(onProgress = null) {
    const items = [];
    for (const [category, cfg] of Object.entries(config)) {
      if (!Array.isArray(cfg.variants)) continue;
      for (const variant of cfg.variants) {
        items.push({ category, variant, cfg });
      }
    }
    let done = 0;
    const total = Math.max(1, items.length + 1);
    await Promise.all([
      ...items.map(async ({ category, variant, cfg }) => {
        await loadVariant(category, variant, cfg);
        done++;
        if (typeof onProgress === 'function') {
          onProgress(done / total, variant.key);
        }
      }),
      tryLoadOptionalSpruce().then(() => {
        done++;
        if (typeof onProgress === 'function') onProgress(done / total, 'Spruce');
      }),
    ]);

    // Регистрируем выделенную белую берёзу (клон материала ствола Tree2/Tree3 с белой берестой)
    registerBirchVariant();

    // Делимся родной WebP PBR-текстурой Rock2 (или worldMaterials.rocks.granite как фоллбэк)
    // с камнями Rock1/Rock3/Rock4 — без плоского emissive, с выразительным рельефом нормалей
    const rock2 = variantsByKey.get('Rock2');
    const rock2Mat =
      rock2 && rock2.parts[0] && rock2.parts[0].material && rock2.parts[0].material.map
        ? rock2.parts[0].material
        : null;
    const donorMat =
      rock2Mat || (worldMaterials && worldMaterials.rocks ? worldMaterials.rocks.granite : null);
    for (const key of loadedKeysByCategory.get('rock') || []) {
      const entry = variantsByKey.get(key);
      if (!entry) continue;
      for (const p of entry.parts) {
        const m = p.material;
        if (!m) continue;
        if (!m.map && donorMat) {
          if (donorMat.map) m.map = donorMat.map;
          if (!m.normalMap && donorMat.normalMap) m.normalMap = donorMat.normalMap;
        }
        if (m.color) m.color.setHex(0xd8ddd6);
        if (m.emissive) m.emissive.setHex(0x000000);
        if (m.normalScale) m.normalScale.set(1.18, 1.18);
        if (m.roughness !== undefined) m.roughness = Math.max(0.86, m.roughness);
        m.needsUpdate = true;
      }
    }

    return getLoadedSummary();
  }

  function getLoadedSummary() {
    const out = {};
    for (const [cat, keys] of loadedKeysByCategory.entries()) {
      out[cat] = [...keys];
    }
    return out;
  }

  function hasCategory(category) {
    const keys = loadedKeysByCategory.get(category);
    return !!(keys && keys.length > 0);
  }

  function hasVariant(variantKey) {
    return variantsByKey.has(variantKey);
  }

  function getTrunkMetrics(variantKey) {
    const entry = variantKey ? variantsByKey.get(variantKey) : null;
    const radius =
      entry && entry.trunkRadius ? entry.trunkRadius : (config.tree && config.tree.trunkRadius) || 0.13;
    return {
      radius,
      barkY: 1.02,
      notchY: 1.24,
    };
  }

  function getBushMetrics(variantKey) {
    const entry = variantKey ? variantsByKey.get(variantKey) : null;
    if (entry && entry.bushMetrics) return entry.bushMetrics;
    return {
      minY: -0.05,
      maxY: 1.2,
      height: 1.25,
      rx: 0.68,
      rz: 0.68,
      crownR: 0.68,
    };
  }

  function pickVariantKey(category, preferredKeys, seedFloat = 0) {
    const available = loadedKeysByCategory.get(category);
    if (!available || !available.length) return null;

    if (preferredKeys && preferredKeys.length) {
      const filtered = preferredKeys.filter((k) => variantsByKey.has(k));
      if (filtered.length) {
        const idx = Math.floor(Math.abs(seedFloat) * filtered.length) % filtered.length;
        return filtered[idx];
      }
    }
    const idx = Math.floor(Math.abs(seedFloat) * available.length) % available.length;
    return available[idx];
  }

  function addInstance(variantKey, matrix, { tintHex = null } = {}) {
    const entry = variantsByKey.get(variantKey);
    if (!entry) return null;
    if (!entry.pool) entry.pool = createVariantPool(entry);

    const pool = entry.pool;
    if (pool.handles.length >= pool.capacity) return null;

    const handle = {
      variantKey,
      category: entry.category,
      pool,
      listIndex: pool.handles.length,
      matrix: matrix.clone(),
      tintHex,
      visible: true,
      removed: false,
    };

    pool.handles.push(handle);
    pool.dirty = true;
    return handle;
  }

  function setInstanceVisible(handle, visible) {
    if (!handle || handle.removed || handle.visible === visible) return;
    handle.visible = visible;
    handle.pool.dirty = true;
  }

  function removeInstance(handle) {
    if (!handle || handle.removed) return;
    handle.removed = true;
    handle.visible = false;

    const pool = handle.pool;
    const idx = handle.listIndex;
    const lastIdx = pool.handles.length - 1;
    if (idx >= 0 && idx <= lastIdx) {
      if (idx !== lastIdx) {
        const swapped = pool.handles[lastIdx];
        pool.handles[idx] = swapped;
        swapped.listIndex = idx;
      }
      pool.handles.pop();
    }
    handle.listIndex = -1;
    pool.dirty = true;
  }

  // Компактная пересборка видимых матриц в глобальные InstancedMesh только при реальных изменениях:
  // нет нулевых/вырожденных инстансов и нет draw calls у пустых пулов.
  function flush() {
    for (const entry of variantsByKey.values()) {
      const pool = entry.pool;
      if (!pool || !pool.dirty) continue;

      const isRock = entry.category === 'rock';
      const handles = pool.handles;
      const meshes = pool.meshes;
      const meshCount = meshes.length;
      let writeIdx = 0;

      for (let i = 0; i < handles.length && writeIdx < pool.capacity; i++) {
        const h = handles[i];
        if (!h.visible) continue;

        if (isRock) {
          if (h.tintHex !== null) TMP_COLOR.setHex(h.tintHex);
          else TMP_COLOR.copy(WHITE_COLOR);
        }

        for (let m = 0; m < meshCount; m++) {
          meshes[m].setMatrixAt(writeIdx, h.matrix);
          if (isRock) meshes[m].setColorAt(writeIdx, TMP_COLOR);
        }
        writeIdx++;
      }

      pool.visibleCount = writeIdx;
      for (let m = 0; m < meshCount; m++) {
        const im = meshes[m];
        im.count = writeIdx;
        im.visible = writeIdx > 0;
        if (writeIdx > 0) {
          im.instanceMatrix.needsUpdate = true;
          if (isRock && im.instanceColor) im.instanceColor.needsUpdate = true;
        }
      }
      pool.dirty = false;
    }
  }

  // Для одиночных динамических объектов (костёр Campfire.glb, падающее при рубке дерево)
  function createClone(variantKey, { trackShadows = true } = {}) {
    const entry = variantsByKey.get(variantKey);
    if (!entry) return null;

    const group = new THREE.Group();
    group.name = `EnvClone_${variantKey}`;

    for (let i = 0; i < entry.parts.length; i++) {
      const part = entry.parts[i];
      const sh = resolvePartShadowFlags(entry.cfg, part.isFoliage);
      const m = new THREE.Mesh(part.geometry, part.material);
      m.castShadow = sh.cast;
      m.receiveShadow = sh.receive;
      group.add(m);
    }

    if (trackShadows) {
      trackedClones.add({ root: group, category: entry.category, cfg: entry.cfg, parts: entry.parts });
    }
    return group;
  }

  function getDrawCallCount() {
    let calls = 0;
    for (const entry of variantsByKey.values()) {
      if (entry.pool && entry.pool.visibleCount > 0) {
        calls += entry.pool.meshes.length;
      }
    }
    return calls;
  }

  return {
    config,
    instancedRoot,
    preloadAll,
    hasCategory,
    hasVariant,
    getTrunkMetrics,
    getBushMetrics,
    pickVariantKey,
    addInstance,
    setInstanceVisible,
    removeInstance,
    flush,
    createClone,
    applyGraphicsPreset,
    getLoadedSummary,
    getDrawCallCount,
  };
}
