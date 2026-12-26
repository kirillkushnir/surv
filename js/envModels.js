import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';

/**
 * Конфигурация 3D-моделей окружения (удобная ручная подгонка масштаба, посадки и теней).
 * Все пути строго относительные (./assets/...) для GitHub Pages и Capacitor.
 *
 * После загрузки каждая .glb автоматически нормируется по реальному Box3
 * к targetSize (по оси height / maxXZ / maxDim), после чего умножается на scale
 * и смещается по вертикали на yOffset.
 * Для деревьев (tree) дополнительно автоматически замеряется реальный центр и радиус
 * ствола на высоте 0.75–1.25 м, чтобы ствол стоял строго в (0, 0), а зарубки и снятая кора
 * плотно облегали ствол.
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
    targetSize: 1.35, // с разбросом даёт ~0.8–2.2 м
    scale: 1.0,
    yOffset: -0.2,
    castShadow: true,
    castShadowHighOnly: true, // без shadow-pass на мобильных и low/medium
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 220,
  },
  snag: {
    variants: [{ key: 'Snag', url: './assets/Snag.glb' }],
    normalizeAxis: 'maxDim',
    targetSize: 2.4, // ~2.0–3.5 м
    scale: 1.0,
    yOffset: -0.18,
    castShadow: true,
    castShadowHighOnly: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 160,
  },
  trunk: {
    variants: [{ key: 'Trunk', url: './assets/Trunk.glb' }],
    normalizeAxis: 'maxDim',
    targetSize: 3.0, // ~2.0–3.5 м
    scale: 1.0,
    yOffset: -0.22,
    castShadow: true,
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
  // подхватываем общую PBR-текстуру камня, чтобы валун не был плоским серым.
  if (category === 'rock' && !mat.map && rockFallbackMat) {
    if (rockFallbackMat.map) mat.map = rockFallbackMat.map;
    if (!mat.normalMap && rockFallbackMat.normalMap) mat.normalMap = rockFallbackMat.normalMap;
    if (mat.roughness !== undefined) mat.roughness = Math.max(0.82, mat.roughness);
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

  async function preloadAll(onProgress = null) {
    const items = [];
    for (const [category, cfg] of Object.entries(config)) {
      for (const variant of cfg.variants || []) {
        items.push({ category, variant, cfg });
      }
    }
    let done = 0;
    const total = Math.max(1, items.length);
    await Promise.all(
      items.map(async ({ category, variant, cfg }) => {
        await loadVariant(category, variant, cfg);
        done++;
        if (typeof onProgress === 'function') {
          onProgress(done / total, variant.key);
        }
      })
    );

    // Делимся родной WebP PBR-текстурой Rock2 (или worldMaterials.rocks.granite как фоллбэк)
    // с камнями Rock1/Rock3/Rock4, у которых при экспорте UDIM отсутствовал BaseColor-слот
    const rock2 = variantsByKey.get('Rock2');
    const rock2Mat =
      rock2 && rock2.parts[0] && rock2.parts[0].material && rock2.parts[0].material.map
        ? rock2.parts[0].material
        : null;
    const donorMat =
      rock2Mat || (worldMaterials && worldMaterials.rocks ? worldMaterials.rocks.granite : null);
    if (donorMat) {
      for (const key of loadedKeysByCategory.get('rock') || []) {
        const entry = variantsByKey.get(key);
        if (!entry) continue;
        for (const p of entry.parts) {
          const m = p.material;
          if (m && !m.map) {
            if (donorMat.map) m.map = donorMat.map;
            if (!m.normalMap && donorMat.normalMap) m.normalMap = donorMat.normalMap;
            if (m.roughness !== undefined) m.roughness = Math.max(0.82, m.roughness);
            m.needsUpdate = true;
          }
        }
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
