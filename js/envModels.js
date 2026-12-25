import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';

/**
 * Конфигурация 3D-моделей окружения (удобная ручная подгонка масштаба, посадки и теней).
 * Все пути строго относительные (./assets/...) для GitHub Pages и Capacitor.
 *
 * После загрузки каждая .glb автоматически нормируется по реальному Box3
 * к targetSize (по оси height / maxXZ / maxDim), после чего умножается на scale
 * и смещается по вертикали на yOffset.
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
    yOffset: -0.06,
    castShadow: true,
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
    yOffset: -0.05,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: true,
    maxInstancesPerVariant: 220,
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
    yOffset: -0.08,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 220,
  },
  snag: {
    variants: [{ key: 'Snag', url: './assets/Snag.glb' }],
    normalizeAxis: 'maxDim',
    targetSize: 2.4, // ~2.0–3.5 м
    scale: 1.0,
    yOffset: -0.06,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 160,
  },
  trunk: {
    variants: [{ key: 'Trunk', url: './assets/Trunk.glb' }],
    normalizeAxis: 'maxDim',
    targetSize: 3.0, // ~2.0–3.5 м
    scale: 1.0,
    yOffset: -0.08,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 160,
  },
  campfire: {
    variants: [{ key: 'Campfire', url: './assets/Campfire.glb' }],
    normalizeAxis: 'maxXZ',
    targetSize: 1.18, // ~1.1 м в диаметре (совпадает с кольцом камней и коллайдером)
    scale: 1.0,
    yOffset: -0.02,
    castShadow: true,
    receiveShadow: true,
    isFoliageAsset: false,
    maxInstancesPerVariant: 32,
  },
};

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);
const WHITE_COLOR = new THREE.Color(0xffffff);
const TMP_COLOR = new THREE.Color();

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
  if (!mat) return mat;

  if (mat.map) mat.map.anisotropy = 4;
  if (mat.normalMap) mat.normalMap.anisotropy = 4;

  // Критично для мобильного WebGL: чистый alpha-cutout без чёрных квадратов и сортировки blend
  const nameLower = (mat.name || '').toLowerCase();
  const isFoliageMat =
    isFoliageAsset &&
    (mat.transparent ||
      !!mat.alphaMap ||
      /branch|leaf|leaves|foliage|shrub|bush|crown|needle/.test(nameLower));

  if (isFoliageMat) {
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
  return mat;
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

    const mat = Array.isArray(obj.material)
      ? obj.material.map((m) =>
          optimizeMaterial(m, { isFoliageAsset: cfg.isFoliageAsset, category, rockFallbackMat })
        )
      : optimizeMaterial(obj.material, {
          isFoliageAsset: cfg.isFoliageAsset,
          category,
          rockFallbackMat,
        });

    rawParts.push({ geometry: geo, material: mat });
  });

  if (!rawParts.length || exactBox.isEmpty()) return rawParts;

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
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  return rawParts;
}

export function createEnvModelsManager({
  scene,
  gfx = null,
  worldMaterials = null,
  config = ENV_CONFIG,
} = {}) {
  const loader = new GLTFLoader();
  registerSafeTexturePlugin(loader);

  const instancedRoot = new THREE.Group();
  instancedRoot.name = 'env_instanced_root';
  if (scene) scene.add(instancedRoot);

  const loadPromises = new Map(); // url -> Promise<boolean>
  const variantsByKey = new Map(); // variantKey -> { key, category, cfg, parts, pool }
  const loadedKeysByCategory = new Map(); // category -> string[]
  const trackedClones = new Set(); // { root, category, cfg }

  let shadowsEnabled = gfx ? !!gfx.getPreset().shadows : true;

  function resolveShadowFlags(cfg) {
    return {
      cast: shadowsEnabled && !!cfg.castShadow,
      receive: shadowsEnabled && !!cfg.receiveShadow,
    };
  }

  function createVariantPool(entry) {
    const cap = entry.cfg.maxInstancesPerVariant || 160;
    const sh = resolveShadowFlags(entry.cfg);
    const meshes = entry.parts.map((part) => {
      const im = new THREE.InstancedMesh(part.geometry, part.material, cap);
      im.count = 0;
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
      highWater: 0,
      freeSlots: [],
      dirtyMatrix: false,
      dirtyColor: false,
    };
  }

  function applyGraphicsPreset(preset) {
    shadowsEnabled = preset ? !!preset.shadows : true;

    for (const entry of variantsByKey.values()) {
      if (!entry.pool) continue;
      const sh = resolveShadowFlags(entry.cfg);
      for (let i = 0; i < entry.pool.meshes.length; i++) {
        entry.pool.meshes[i].castShadow = sh.cast;
        entry.pool.meshes[i].receiveShadow = sh.receive;
      }
    }

    for (const rec of trackedClones) {
      if (!rec.root.parent) {
        trackedClones.delete(rec);
        continue;
      }
      const sh = resolveShadowFlags(rec.cfg);
      rec.root.traverse((o) => {
        if (!o.isMesh) return;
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
            const parts = extractNormalizedParts(gltf.scene, category, cfg, null);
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
              pool: null,
            };
            variantsByKey.set(variant.key, entry);

            if (!loadedKeysByCategory.has(category)) loadedKeysByCategory.set(category, []);
            loadedKeysByCategory.get(category).push(variant.key);

            console.info(
              `[EnvModels] ✓ ${variant.key} (${variant.url}): ${parts.length} саб-меш(а)`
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
    let slot = -1;
    if (pool.freeSlots.length > 0) {
      slot = pool.freeSlots.pop();
    } else if (pool.highWater < pool.capacity) {
      slot = pool.highWater++;
    } else {
      return null;
    }

    const storedMat = matrix.clone();
    const useColor = tintHex !== null && entry.category === 'rock';
    if (useColor) TMP_COLOR.setHex(tintHex);

    for (let i = 0; i < pool.meshes.length; i++) {
      const im = pool.meshes[i];
      im.setMatrixAt(slot, storedMat);
      if (entry.category === 'rock') {
        im.setColorAt(slot, useColor ? TMP_COLOR : WHITE_COLOR);
      }
      if (pool.highWater > im.count) im.count = pool.highWater;
    }
    pool.dirtyMatrix = true;
    if (entry.category === 'rock') pool.dirtyColor = true;

    return {
      variantKey,
      category: entry.category,
      pool,
      slot,
      matrix: storedMat,
      visible: true,
      removed: false,
    };
  }

  function setInstanceVisible(handle, visible) {
    if (!handle || handle.removed || handle.visible === visible) return;
    handle.visible = visible;
    const mat = visible ? handle.matrix : ZERO_MATRIX;
    const meshes = handle.pool.meshes;
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].setMatrixAt(handle.slot, mat);
    }
    handle.pool.dirtyMatrix = true;
  }

  function removeInstance(handle) {
    if (!handle || handle.removed) return;
    handle.removed = true;
    handle.visible = false;
    const pool = handle.pool;
    for (let i = 0; i < pool.meshes.length; i++) {
      pool.meshes[i].setMatrixAt(handle.slot, ZERO_MATRIX);
    }
    pool.freeSlots.push(handle.slot);
    pool.dirtyMatrix = true;
  }

  function flush() {
    for (const entry of variantsByKey.values()) {
      const pool = entry.pool;
      if (!pool) continue;
      if (pool.dirtyMatrix) {
        for (let i = 0; i < pool.meshes.length; i++) {
          pool.meshes[i].count = pool.highWater;
          pool.meshes[i].instanceMatrix.needsUpdate = true;
        }
        pool.dirtyMatrix = false;
      }
      if (pool.dirtyColor) {
        for (let i = 0; i < pool.meshes.length; i++) {
          if (pool.meshes[i].instanceColor) {
            pool.meshes[i].instanceColor.needsUpdate = true;
          }
        }
        pool.dirtyColor = false;
      }
    }
  }

  // Для одиночных динамических объектов (костёр Campfire.glb, падающее при рубке дерево)
  function createClone(variantKey, { trackShadows = true } = {}) {
    const entry = variantsByKey.get(variantKey);
    if (!entry) return null;

    const sh = resolveShadowFlags(entry.cfg);
    const group = new THREE.Group();
    group.name = `EnvClone_${variantKey}`;

    for (let i = 0; i < entry.parts.length; i++) {
      const m = new THREE.Mesh(entry.parts[i].geometry, entry.parts[i].material);
      m.castShadow = sh.cast;
      m.receiveShadow = sh.receive;
      group.add(m);
    }

    if (trackShadows) {
      trackedClones.add({ root: group, category: entry.category, cfg: entry.cfg });
    }
    return group;
  }

  function getDrawCallCount() {
    let calls = 0;
    for (const entry of variantsByKey.values()) {
      if (entry.pool && entry.pool.highWater > 0) {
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
