import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';

// Манифест 3D-моделей (кладём файлы в assets/models/)
// Если скачанная модель смотрит спиной или боком — поправь rotY (Math.PI, Math.PI/2, -Math.PI/2)
export const MODEL_MANIFEST = {
  // Деревья
  pine: { url: './assets/models/pine.glb', targetHeight: 6.8, isFoliage: true, yOffset: -0.08, rotY: 0 },
  birch: { url: './assets/models/birch.glb', targetHeight: 6.2, isFoliage: true, yOffset: -0.08, rotY: 0 },
  apple: { url: './assets/models/apple.glb', targetHeight: 5.0, isFoliage: true, yOffset: -0.08, rotY: 0 },

  // Камни (можно положить один rock.glb — он автоматически окрасится под все 3 породы)
  rock: { url: './assets/models/rock.glb', targetHeight: 0.72, yOffset: -0.06, rotY: 0 },
  rock_flint: { url: './assets/models/rock_flint.glb', targetHeight: 0.65, yOffset: -0.06, rotY: 0 },
  rock_granite: { url: './assets/models/rock_granite.glb', targetHeight: 0.78, yOffset: -0.06, rotY: 0 },
  rock_limestone: { url: './assets/models/rock_limestone.glb', targetHeight: 0.72, yOffset: -0.06, rotY: 0 },

  // Персонаж (лицо должно смотреть вдоль +Z; если бежит спиной вперёд — поставь rotY: Math.PI)
  player: { url: './assets/models/player.glb', targetHeight: 1.78, yOffset: 0, rotY: 0 },

  // Фауна
  hare: { url: './assets/models/hare.glb', targetHeight: 0.45, yOffset: 0, rotY: 0 },
  deer: { url: './assets/models/deer.glb', targetHeight: 1.65, yOffset: 0, rotY: 0 },
  boar: { url: './assets/models/boar.glb', targetHeight: 0.88, yOffset: 0, rotY: 0 },
  wolf: { url: './assets/models/wolf.glb', targetHeight: 0.96, yOffset: 0, rotY: 0 },
};

function cloneSkinnedHierarchy(source) {
  const sourceLookup = new Map();
  const cloneLookup = new Map();
  const clone = source.clone(true);

  const pairWalk = (a, b) => {
    sourceLookup.set(b, a);
    cloneLookup.set(a, b);
    for (let i = 0; i < a.children.length; i++) {
      pairWalk(a.children[i], b.children[i]);
    }
  };
  pairWalk(source, clone);

  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const srcMesh = sourceLookup.get(node);
    if (!srcMesh || !srcMesh.skeleton) return;

    node.skeleton = srcMesh.skeleton.clone();
    node.bindMatrix.copy(srcMesh.bindMatrix);
    node.skeleton.bones = srcMesh.skeleton.bones.map((bone) => cloneLookup.get(bone) || bone);
    node.bind(node.skeleton, node.bindMatrix);
  });

  return clone;
}

function inspectAndOptimize(root, isFoliage = false) {
  let triangles = 0;
  let meshes = 0;
  let bones = 0;

  root.traverse((obj) => {
    if (obj.isBone) bones++;
    if (!obj.isMesh) return;
    meshes++;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const geo = obj.geometry;
    if (geo) {
      if (geo.index) triangles += Math.round(geo.index.count / 3);
      else if (geo.attributes.position) triangles += Math.round(geo.attributes.position.count / 3);
    }

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.map) m.map.anisotropy = 4;

      const matName = (m.name || obj.name || '').toLowerCase();
      const looksLikeLeaf =
        isFoliage && (m.transparent || m.alphaMap || /leaf|leaves|foliage|needle|branch|crown|pine|birch_l/.test(matName));

      if (looksLikeLeaf) {
        m.transparent = false;
        m.alphaTest = 0.42;
        m.side = THREE.DoubleSide;
        m.depthWrite = true;
        if (m.roughness !== undefined) m.roughness = Math.max(0.76, m.roughness);
      }
      m.needsUpdate = true;
    }
  });

  return { triangles, meshes, bones };
}

function normalizeRoot(gltfScene, cfg) {
  const wrapper = new THREE.Group();
  const inner = new THREE.Group();
  inner.add(gltfScene);
  wrapper.add(inner);

  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = new THREE.Vector3();
  box.getSize(size);

  const height = size.y > 0.001 ? size.y : 1;
  const s = (cfg.targetHeight || 1) / height;
  inner.scale.setScalar(s);
  if (cfg.rotY) inner.rotation.y = cfg.rotY;

  wrapper.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(inner);
  const center = new THREE.Vector3();
  box2.getCenter(center);

  inner.position.x -= center.x;
  inner.position.z -= center.z;
  inner.position.y -= box2.min.y - (cfg.yOffset || 0);

  return wrapper;
}

export function pickAnimationClip(animations, patterns) {
  if (!animations || !animations.length) return null;
  for (const rx of patterns) {
    const found = animations.find((c) => rx.test(c.name));
    if (found) return found;
  }
  return null;
}

export function createAssetLoader() {
  const loader = new GLTFLoader();
  const cache = new Map();
  const tintedMatCache = new Map();

  function loadOne(key, cfg) {
    return new Promise((resolve) => {
      loader.load(
        cfg.url,
        (gltf) => {
          const stats = inspectAndOptimize(gltf.scene, !!cfg.isFoliage);
          const normalized = normalizeRoot(gltf.scene, cfg);
          const animNames = (gltf.animations || []).map((a) => a.name);

          cache.set(key, {
            key,
            scene: normalized,
            animations: gltf.animations || [],
            cfg,
            stats,
          });

          const warn = stats.triangles > 18000 ? ' ⚠️ ТЯЖЁЛАЯ ДЛЯ ANDROID!' : '';
          const animInfo = animNames.length ? ` | анимации: [${animNames.join(', ')}]` : '';
          const boneInfo = stats.bones ? ` | костей: ${stats.bones}` : '';
          console.info(
            `[WILD Assets] ✓ ${key}: ${stats.triangles} треуг., ${stats.meshes} меш(ей)${boneInfo}${animInfo}${warn}`
          );
          resolve(true);
        },
        undefined,
        () => resolve(false)
      );
    });
  }

  async function preloadAll(onProgress = null) {
    const entries = Object.entries(MODEL_MANIFEST);
    let done = 0;
    const loadedKeys = [];

    await Promise.all(
      entries.map(async ([key, cfg]) => {
        const ok = await loadOne(key, cfg);
        if (ok) loadedKeys.push(key);
        done++;
        if (onProgress) onProgress(done / entries.length, key);
      })
    );

    if (!loadedKeys.length) {
      console.info('[WILD Assets] Папка assets/models/ пуста — используются встроенные модели');
    }
    return loadedKeys;
  }

  function has(key) {
    return cache.has(key);
  }

  function getTintedMaterial(origMat, tintHex) {
    const mk = `${origMat.uuid}_${tintHex}`;
    if (tintedMatCache.has(mk)) return tintedMatCache.get(mk);
    const cloned = origMat.clone();
    if (cloned.color) cloned.color.multiply(new THREE.Color(tintHex));
    tintedMatCache.set(mk, cloned);
    return cloned;
  }

  function instantiate(key, { tintHex = null } = {}) {
    const entry = cache.get(key);
    if (!entry) return null;
    const scene = cloneSkinnedHierarchy(entry.scene);

    if (tintHex !== null) {
      scene.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        obj.material = Array.isArray(obj.material)
          ? obj.material.map((m) => getTintedMaterial(m, tintHex))
          : getTintedMaterial(obj.material, tintHex);
      });
    }

    return {
      scene,
      animations: entry.animations,
    };
  }

  return {
    preloadAll,
    has,
    instantiate,
  };
}