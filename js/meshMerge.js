import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';

/**
 * Объединяет все статические THREE.Mesh внутри группы по общему материалу,
 * запекая их локальные матрицы в геометрию.
 * Снижает draw calls для построек лагеря, шалашей и лута на земле в 3–6 раз.
 */
export function mergeGroupByMaterial(
  root,
  { skipSet = null, forceCastShadow = null, forceReceiveShadow = null } = {}
) {
  if (!root) return root;
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const isSkipped = (obj) => {
    if (!skipSet) return false;
    let cur = obj;
    while (cur && cur !== root) {
      if (skipSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const buckets = new Map();
  const toRemove = [];

  root.traverse((obj) => {
    if (obj === root || !obj.isMesh || obj.isSkinnedMesh || obj.isInstancedMesh) return;
    if (!obj.geometry || !obj.material || Array.isArray(obj.material)) return;
    if (obj.material.visible === false || !obj.visible) return;
    if (isSkipped(obj)) return;

    let bucket = buckets.get(obj.material);
    if (!bucket) {
      bucket = {
        material: obj.material,
        geos: [],
        castShadow: false,
        receiveShadow: false,
      };
      buckets.set(obj.material, bucket);
    }

    let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(relMat);
    if (!g.attributes.normal) g.computeVertexNormals();

    bucket.geos.push(g);
    if (obj.castShadow) bucket.castShadow = true;
    if (obj.receiveShadow) bucket.receiveShadow = true;
    toRemove.push(obj);
  });

  if (toRemove.length <= buckets.size) {
    // Уже минимальное число мешей — освобождаем временные копии и выходим
    for (const bucket of buckets.values()) {
      for (const g of bucket.geos) g.dispose();
      if (forceCastShadow !== null || forceReceiveShadow !== null) {
        for (const m of toRemove) {
          if (forceCastShadow !== null) m.castShadow = forceCastShadow;
          if (forceReceiveShadow !== null) m.receiveShadow = forceReceiveShadow;
        }
      }
    }
    return root;
  }

  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }

  for (const bucket of buckets.values()) {
    const allHaveUv = bucket.geos.every((g) => !!g.attributes.uv);
    for (const g of bucket.geos) {
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName === 'position' || attrName === 'normal') continue;
        if (attrName === 'uv' && allHaveUv) continue;
        g.deleteAttribute(attrName);
      }
    }
    const mergedGeo = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!mergedGeo) continue;
    mergedGeo.userData = { ...(mergedGeo.userData || {}), owned: true };

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = forceCastShadow !== null ? forceCastShadow : bucket.castShadow;
    mergedMesh.receiveShadow = forceReceiveShadow !== null ? forceReceiveShadow : bucket.receiveShadow;
    root.add(mergedMesh);
  }

  return root;
}

/**
 * Безопасно освобождает GPU-буферы геометрий внутри удаляемого поддерева.
 * По умолчанию удаляет только уникально созданные/смерженные геометрии (userData.owned === true),
 * не трогая общие переиспользуемые шаблоны. При all = true освобождает все геометрии внутри группы.
 */
export function disposeOwnedGeometries(root, { all = false } = {}) {
  if (!root) return;
  const seen = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    const g = obj.geometry;
    if (seen.has(g)) return;
    if (all || (g.userData && g.userData.owned)) {
      seen.add(g);
      g.dispose();
    }
  });
}
