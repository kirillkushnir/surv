import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { createPickupVisual } from './models.js';
import { createWorldMaterials } from './textures.js';
import { mergeGroupByMaterial, disposeOwnedGeometries } from './meshMerge.js';
import {
  WORLD_SIZE,
  HALF_WORLD,
  PLAYABLE_HALF_LIMIT,
  ANIMAL_HALF_LIMIT,
  clampToPlayable,
  clampToAnimalBounds,
  steerAwayFromWorldEdge,
  WATER_LEVEL,
  PONDS,
  BIG_LAKE,
  FORDS,
  POIS,
  getHeightAt,
  getNormalAt,
  getSoilAt,
  getBiomeAt,
  getPondFactor,
  getWaterFlowAt,
  getNearestPondCenter,
  isFordAt,
} from './biomes.js';
import { createChunkManager } from './chunks.js';
import { createFlameEffect } from './fireEffect.js';

export {
  WORLD_SIZE,
  HALF_WORLD,
  PLAYABLE_HALF_LIMIT,
  ANIMAL_HALF_LIMIT,
  clampToPlayable,
  clampToAnimalBounds,
  steerAwayFromWorldEdge,
  WATER_LEVEL,
  PONDS,
  BIG_LAKE,
  FORDS,
  POIS,
  getHeightAt,
  getSoilAt,
  getBiomeAt,
  getPondFactor,
  getNearestPondCenter,
  isFordAt,
};

function mergeParts(rawGeos) {
  const prepared = rawGeos.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    return nonIdx;
  });
  const merged = mergeGeometries(prepared, false);
  for (const p of prepared) p.dispose();
  return merged;
}

function buildSharedTemplates() {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3(1, 1, 1);
  const pos = new THREE.Vector3();

  function makeTrunkGeo(topR, botR, h) {
    const parts = [];
    const tr = new THREE.CylinderGeometry(topR, botR, h, 8);
    tr.translate(0, h * 0.5, 0);
    parts.push(tr);
    for (let r = 0; r < 3; r++) {
      const ra = (r / 3) * Math.PI * 2 + 0.3;
      const root = new THREE.ConeGeometry(botR * 0.45, 0.62, 5);
      pos.set(Math.cos(ra) * botR * 0.72, 0.16, Math.sin(ra) * botR * 0.72);
      e.set(Math.sin(ra) * 0.65, 0, -Math.cos(ra) * 0.65);
      q.setFromEuler(e);
      m.compose(pos, q, s);
      root.applyMatrix4(m);
      parts.push(root);
    }
    return mergeParts(parts);
  }

  // Сосна (5 ярусов -> 1 меш кроны)
  const pineLayers = [
    { r: 1.72, h: 1.85, y: 2.35 },
    { r: 1.48, h: 1.75, y: 3.3 },
    { r: 1.18, h: 1.65, y: 4.25 },
    { r: 0.84, h: 1.45, y: 5.12 },
    { r: 0.48, h: 1.15, y: 5.85 },
  ];
  const pineCrown = mergeParts(
    pineLayers.map((l, i) => {
      const c = new THREE.ConeGeometry(l.r, l.h, 8);
      c.rotateY(i * 0.65);
      c.translate(0, l.y, 0);
      return c;
    })
  );

  function makeClusterCrown(clusters) {
    return mergeParts(
      clusters.map((cl, i) => {
        const p = new THREE.IcosahedronGeometry(cl.r, 1);
        pos.set(cl.x, cl.y, cl.z);
        e.set(i * 0.7, i * 1.3, i * 0.5);
        q.setFromEuler(e);
        m.compose(pos, q, new THREE.Vector3(1.06, cl.sy, 1.04));
        p.applyMatrix4(m);
        return p;
      })
    );
  }

  const birchCrown = makeClusterCrown([
    { x: 0.0, y: 3.15, z: 0.0, r: 1.28, sy: 0.92 },
    { x: 0.78, y: 3.55, z: 0.35, r: 0.95, sy: 0.88 },
    { x: -0.72, y: 3.35, z: -0.42, r: 0.92, sy: 0.86 },
    { x: 0.12, y: 4.25, z: -0.18, r: 0.88, sy: 0.96 },
    { x: -0.32, y: 2.75, z: 0.68, r: 0.74, sy: 0.82 },
  ]);

  const appleCrown = makeClusterCrown([
    { x: 0.0, y: 3.05, z: 0.0, r: 1.38, sy: 0.84 },
    { x: 0.85, y: 3.15, z: 0.25, r: 0.96, sy: 0.82 },
    { x: -0.82, y: 3.0, z: -0.35, r: 0.98, sy: 0.8 },
    { x: 0.15, y: 3.9, z: 0.15, r: 0.92, sy: 0.86 },
  ]);

  const appleFruits = mergeParts(
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const f = new THREE.SphereGeometry(0.13, 6, 5);
      f.translate(Math.cos(a) * 1.25, 2.75 + (i % 3) * 0.36, Math.sin(a) * 1.25);
      return f;
    })
  );

  const bushLeaves = mergeParts([
    (() => {
      const b = new THREE.IcosahedronGeometry(0.55, 1);
      b.scale(1.25, 0.72, 1.15);
      b.translate(0, 0.32, 0);
      return b;
    })(),
    (() => {
      const sd = new THREE.IcosahedronGeometry(0.36, 1);
      sd.translate(0.35, 0.24, 0.2);
      return sd;
    })(),
  ]);

  const bushBerries = mergeParts(
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.SphereGeometry(0.075, 5, 4);
      b.translate(Math.cos(a) * 0.45, 0.42 + (i % 2) * 0.14, Math.sin(a) * 0.45);
      return b;
    })
  );

  const mushStems = mergeParts(
    [0, 1, 2].map((i) => {
      const sc = 0.75 + i * 0.22;
      const g = new THREE.CylinderGeometry(0.045 * sc, 0.06 * sc, 0.22 * sc, 5);
      g.translate((i - 1) * 0.28, 0.11 * sc, i % 2 ? 0.18 : -0.14);
      return g;
    })
  );
  const mushCaps = mergeParts(
    [0, 1, 2].map((i) => {
      const sc = 0.75 + i * 0.22;
      const g = new THREE.ConeGeometry(0.16 * sc, 0.13 * sc, 7);
      g.translate((i - 1) * 0.28, 0.24 * sc, i % 2 ? 0.18 : -0.14);
      return g;
    })
  );

  return {
    trunks: {
      pine: makeTrunkGeo(0.21, 0.37, 3.2),
      birch: makeTrunkGeo(0.16, 0.28, 2.65),
      apple: makeTrunkGeo(0.21, 0.37, 2.65),
    },
    crowns: { pine: pineCrown, birch: birchCrown, apple: appleCrown },
    appleFruits,
    bushLeaves,
    bushBerries,
    mushStems,
    mushCaps,
    rockGeo: new THREE.DodecahedronGeometry(1, 1),
  };
}

export function createWorld(scene) {
  const mats = createWorldMaterials();
  const tpl = buildSharedTemplates();

  const pickupRingMat = new THREE.MeshBasicMaterial({
    color: 0xebd79b,
    side: THREE.DoubleSide,
  });
  const pickupHitGeo = new THREE.SphereGeometry(0.36, 6, 5);
  const pickupHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const campfireHitGeo = new THREE.CylinderGeometry(0.58, 0.62, 0.44, 8);

  // Единый глобальный InstancedMesh для всех маркеров лута на земле (1 draw call вместо N)
  const MAX_PICKUP_RINGS = 160;
  const pickupRingGeo = new THREE.RingGeometry(0.28, 0.36, 14);
  pickupRingGeo.rotateX(-Math.PI / 2);
  const pickupRingsInst = new THREE.InstancedMesh(pickupRingGeo, pickupRingMat, MAX_PICKUP_RINGS);
  pickupRingsInst.count = 0;
  pickupRingsInst.frustumCulled = false;
  pickupRingsInst.castShadow = false;
  pickupRingsInst.receiveShadow = false;
  scene.add(pickupRingsInst);
  const _ringMat4 = new THREE.Matrix4();

  function syncPickupRings() {
    let idx = 0;
    for (let i = 0; i < pickups.length && idx < MAX_PICKUP_RINGS; i++) {
      const p = pickups[i];
      if (!p || !p.mesh || !p.mesh.visible) continue;
      _ringMat4.makeTranslation(p.x, p.mesh.position.y - 0.08, p.z);
      pickupRingsInst.setMatrixAt(idx++, _ringMat4);
    }
    pickupRingsInst.count = idx;
    pickupRingsInst.instanceMatrix.needsUpdate = true;
  }
  const digGeo = new THREE.CylinderGeometry(0.45, 0.65, 0.16, 8);
  const MAX_DIG_SPOTS = 60;
  const digInstMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
  const digSpotsInst = new THREE.InstancedMesh(digGeo, digInstMat, MAX_DIG_SPOTS);
  digSpotsInst.count = 0;
  digSpotsInst.frustumCulled = false;
  digSpotsInst.castShadow = false;
  digSpotsInst.receiveShadow = true;
  scene.add(digSpotsInst);

  // Открытые тонкие кольца без крышек (единичный радиус; масштабируются под реальный ствол Tree1-4.glb)
  const notchGeo = new THREE.CylinderGeometry(1, 1, 0.14, 14, 1, true);
  const bareBarkGeo = new THREE.CylinderGeometry(1, 1, 0.32, 14, 1, true);
  // Пень единичного радиуса: верх 0.32 м, заглубление низа -0.18 м (масштабируется под реальный trunkRadius)
  const stumpBodyGeo = new THREE.CylinderGeometry(1.0, 1.34, 0.50, 10);
  stumpBodyGeo.translate(0, 0.07, 0); // от -0.18 до +0.32
  const stumpCapGeo = new THREE.CircleGeometry(0.99, 10);
  stumpCapGeo.rotateX(-Math.PI / 2);
  stumpCapGeo.translate(0, 0.322, 0);

  // Глобальные InstancedMesh-пулы для всех срубленных пней (3 draw calls на всю карту вместо 2×N)
  const MAX_STUMPS = 160;
  const stumpBarkInst = new THREE.InstancedMesh(stumpBodyGeo, mats.bark.pine, MAX_STUMPS);
  const stumpBirchInst = new THREE.InstancedMesh(stumpBodyGeo, mats.bark.birch || mats.bark.pine, MAX_STUMPS);
  const stumpCapInst = new THREE.InstancedMesh(stumpCapGeo, mats.woodCut, MAX_STUMPS);
  for (const inst of [stumpBarkInst, stumpBirchInst, stumpCapInst]) {
    inst.count = 0;
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = true;
    scene.add(inst);
  }
  const _stumpObj = new THREE.Object3D();
  const _digCol = new THREE.Color();

  const interactables = [];
  const colliders = [];
  const campfires = [];
  const pickups = [];
  const fallingTrees = [];
  const digSpots = []; // { x, y, z, colorHex }
  let envModelsMgr = null;

  function syncDigSpotsInst() {
    let idx = 0;
    for (let i = 0; i < digSpots.length && idx < MAX_DIG_SPOTS; i++) {
      const d = digSpots[i];
      _ringMat4.makeTranslation(d.x, d.y + 0.04, d.z);
      digSpotsInst.setMatrixAt(idx, _ringMat4);
      _digCol.setHex(d.colorHex);
      digSpotsInst.setColorAt(idx, _digCol);
      idx++;
    }
    digSpotsInst.count = idx;
    digSpotsInst.instanceMatrix.needsUpdate = true;
    if (digSpotsInst.instanceColor) digSpotsInst.instanceColor.needsUpdate = true;
  }

  function addInstancedStump(x, y, z, stumpR, stumpH, treeType) {
    _stumpObj.position.set(x, y, z);
    _stumpObj.rotation.set(0, 0, 0);
    _stumpObj.scale.set(stumpR, stumpH, stumpR);
    _stumpObj.updateMatrix();
    const barkInst = treeType === 'birch' ? stumpBirchInst : stumpBarkInst;
    if (barkInst.count < MAX_STUMPS) {
      barkInst.setMatrixAt(barkInst.count++, _stumpObj.matrix);
      barkInst.instanceMatrix.needsUpdate = true;
    }
    if (stumpCapInst.count < MAX_STUMPS) {
      stumpCapInst.setMatrixAt(stumpCapInst.count++, _stumpObj.matrix);
      stumpCapInst.instanceMatrix.needsUpdate = true;
    }
  }

  // Чанковый менеджер (640×640, чанки 40×40)
  const chunks = createChunkManager({
    scene,
    materials: mats,
    templates: tpl,
    interactables,
    colliders,
  });

  // Сразу прогружаем стартовую область 5×5 чанков (200×200 м вокруг старта)
  chunks.preloadAround(0, 0, 2);

  // === ВНЕШНИЙ ФАРТУК ГОРИЗОНТА (береговой склон + вода на +200 м за краем карты) ===
  function buildHorizonSkirt() {
    const H = HALF_WORLD; // 320 м
    const smoothstep = (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };

    const ringPoint = (side, t, R) => {
      if (side === 0) return { x: -R + 2 * R * t, z: -R }; // Север
      if (side === 1) return { x: R, z: -R + 2 * R * t };  // Восток
      if (side === 2) return { x: R - 2 * R * t, z: R };   // Юг
      return { x: -R, z: R - 2 * R * t };                  // Запад
    };

    const sampleOuterY = (wx, wz, d) => {
      if (d <= 0.001) return getHeightAt(wx, wz);
      const sx = THREE.MathUtils.clamp(wx, -H, H);
      const sz = THREE.MathUtils.clamp(wz, -H, H);
      const seamY = getHeightAt(sx, sz);
      const tShore = smoothstep(0, 42, d);
      const targetShallow = Math.min(seamY, WATER_LEVEL - 1.45);
      const midY = seamY + (targetShallow - seamY) * tShore;
      const tDeep = smoothstep(42, 200, d);
      return midY + (WATER_LEVEL - 2.4 - midY) * tDeep;
    };

    // 1. Внешний береговой склон (совпадает по шагу 2 м с краем чанков ±640, 1 draw call)
    const tSegs = Math.round((H * 2) / 2);
    const tRings = [0, 16, 48, 220];
    const tPerim = tSegs * 4;
    const tVerts = tPerim * tRings.length;
    const tPos = new Float32Array(tVerts * 3);
    const tNorm = new Float32Array(tVerts * 3);
    const tUv = new Float32Array(tVerts * 2);
    const tCol = new Float32Array(tVerts * 3);
    const tIdx = [];

    const colBirchLoam = new THREE.Color(0x5c7844);
    const colTaigaMoss = new THREE.Color(0x3f593b);
    const colRocky = new THREE.Color(0x6e7269);
    const colSwamp = new THREE.Color(0x4f5b3a);
    const colClay = new THREE.Color(0x886244);
    const colSand = new THREE.Color(0xbba676);
    const colBed = new THREE.Color(0x3d5148);
    const colFord = new THREE.Color(0x7d8075);
    const tmpCol = new THREE.Color();
    const tmpNorm = { x: 0, y: 1, z: 0 };

    for (let r = 0; r < tRings.length; r++) {
      const d = tRings[r];
      const R = H + d;
      for (let side = 0; side < 4; side++) {
        for (let s = 0; s < tSegs; s++) {
          const pIdx = side * tSegs + s;
          const vIdx = r * tPerim + pIdx;
          const pt = ringPoint(side, s / tSegs, R);
          const wx = pt.x;
          const wz = pt.z;
          const y = sampleOuterY(wx, wz, d);

          tPos[vIdx * 3] = wx;
          tPos[vIdx * 3 + 1] = y;
          tPos[vIdx * 3 + 2] = wz;
          tUv[vIdx * 2] = wx * 0.025;
          tUv[vIdx * 2 + 1] = wz * 0.025;

          const sx = THREE.MathUtils.clamp(wx, -H, H);
          const sz = THREE.MathUtils.clamp(wz, -H, H);
          if (d <= 0.001) {
            getNormalAt(wx, wz, tmpNorm);
            tNorm[vIdx * 3] = tmpNorm.x;
            tNorm[vIdx * 3 + 1] = tmpNorm.y;
            tNorm[vIdx * 3 + 2] = tmpNorm.z;
          } else {
            tNorm[vIdx * 3] = 0;
            tNorm[vIdx * 3 + 1] = 1;
            tNorm[vIdx * 3 + 2] = 0;
          }

          const soil = getSoilAt(sx, sz);
          const biome = getBiomeAt(sx, sz);
          const w = biome.weights;
          if (y < WATER_LEVEL - 0.18 || soil.id === 'water') {
            tmpCol.copy(colBed);
          } else if (y < WATER_LEVEL + 0.14 || soil.id === 'sand') {
            tmpCol.copy(colSand);
          } else if (soil.subId === 'ford') {
            tmpCol.copy(colFord);
          } else if (soil.id === 'clay' && biome.id !== 'swamp') {
            tmpCol.copy(colClay);
          } else if (soil.id === 'rocky') {
            tmpCol.copy(colRocky);
          } else {
            tmpCol.setRGB(
              colBirchLoam.r * w.birch_grove + colTaigaMoss.r * w.taiga + colRocky.r * w.rocky_hills + colSwamp.r * w.swamp,
              colBirchLoam.g * w.birch_grove + colTaigaMoss.g * w.taiga + colRocky.g * w.rocky_hills + colSwamp.g * w.swamp,
              colBirchLoam.b * w.birch_grove + colTaigaMoss.b * w.taiga + colRocky.b * w.rocky_hills + colSwamp.b * w.swamp
            );
          }
          if (d > 0) {
            tmpCol.lerp(colBed, smoothstep(8, 50, d));
          }
          const shade = 0.93 + Math.sin(wx * 0.45 + wz * 0.38) * 0.06;
          tCol[vIdx * 3] = tmpCol.r * shade;
          tCol[vIdx * 3 + 1] = tmpCol.g * shade;
          tCol[vIdx * 3 + 2] = tmpCol.b * shade;
        }
      }
    }

    for (let r = 0; r < tRings.length - 1; r++) {
      const rowA = r * tPerim;
      const rowB = (r + 1) * tPerim;
      for (let p = 0; p < tPerim; p++) {
        const pNext = (p + 1) % tPerim;
        const a = rowA + p;
        const b = rowA + pNext;
        const c = rowB + p;
        const e = rowB + pNext;
        tIdx.push(a, b, c, b, e, c);
      }
    }

    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tGeo.setAttribute('normal', new THREE.BufferAttribute(tNorm, 3));
    tGeo.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
    tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
    tGeo.setIndex(tIdx);
    tGeo.computeBoundingSphere();

    const terrainSkirt = new THREE.Mesh(tGeo, mats.ground);
    terrainSkirt.name = 'horizon_terrain_skirt';
    terrainSkirt.castShadow = false;
    terrainSkirt.receiveShadow = false;
    terrainSkirt.frustumCulled = false;
    scene.add(terrainSkirt);

    // 2. Внешний фартук воды (тот же шейдер воды с глубиной aDepth и затуханием течения, 1 draw call)
    const wSegs = 128;
    const wRings = [0, 16, 48, 220];
    const wPerim = wSegs * 4;
    const wVerts = wPerim * wRings.length;
    const wPos = new Float32Array(wVerts * 3);
    const wNorm = new Float32Array(wVerts * 3);
    const wUv = new Float32Array(wVerts * 2);
    const wDepth = new Float32Array(wVerts);
    const wFlow = new Float32Array(wVerts * 2);
    const wIdx = [];

    for (let r = 0; r < wRings.length; r++) {
      const d = wRings[r];
      const R = H + d;
      const flowFade = Math.max(0, 1 - d / 42);
      for (let side = 0; side < 4; side++) {
        for (let s = 0; s < wSegs; s++) {
          const pIdx = side * wSegs + s;
          const vIdx = r * wPerim + pIdx;
          const pt = ringPoint(side, s / wSegs, R);
          const wx = pt.x;
          const wz = pt.z;
          const groundY = sampleOuterY(wx, wz, d);

          wPos[vIdx * 3] = wx;
          wPos[vIdx * 3 + 1] = 0;
          wPos[vIdx * 3 + 2] = wz;
          wNorm[vIdx * 3] = 0;
          wNorm[vIdx * 3 + 1] = 1;
          wNorm[vIdx * 3 + 2] = 0;
          wUv[vIdx * 2] = wx * 0.025;
          wUv[vIdx * 2 + 1] = wz * 0.025;
          wDepth[vIdx] = WATER_LEVEL - groundY;

          const sx = THREE.MathUtils.clamp(wx, -H, H);
          const sz = THREE.MathUtils.clamp(wz, -H, H);
          const fl = getWaterFlowAt(sx, sz);
          wFlow[vIdx * 2] = fl.vx * flowFade;
          wFlow[vIdx * 2 + 1] = fl.vz * flowFade;
        }
      }
    }

    for (let r = 0; r < wRings.length - 1; r++) {
      const rowA = r * wPerim;
      const rowB = (r + 1) * wPerim;
      for (let p = 0; p < wPerim; p++) {
        const pNext = (p + 1) % wPerim;
        const a = rowA + p;
        const b = rowA + pNext;
        const c = rowB + p;
        const e = rowB + pNext;
        wIdx.push(a, b, c, b, e, c);
      }
    }

    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(wPos, 3));
    wGeo.setAttribute('normal', new THREE.BufferAttribute(wNorm, 3));
    wGeo.setAttribute('uv', new THREE.BufferAttribute(wUv, 2));
    wGeo.setAttribute('aDepth', new THREE.BufferAttribute(wDepth, 1));
    wGeo.setAttribute('aFlow', new THREE.BufferAttribute(wFlow, 2));
    wGeo.setIndex(wIdx);
    wGeo.computeBoundingSphere();

    const waterSkirt = new THREE.Mesh(wGeo, mats.water);
    waterSkirt.name = 'horizon_water_skirt';
    waterSkirt.position.y = WATER_LEVEL;
    waterSkirt.castShadow = false;
    waterSkirt.receiveShadow = false;
    waterSkirt.frustumCulled = false;
    scene.add(waterSkirt);

    return { terrainSkirt, waterSkirt };
  }

  const horizonSkirt = buildHorizonSkirt();

  const groundMesh = chunks.terrainGroup;
  const waterMesh = chunks.waterGroup;

  function fellTree(tree, instant = false) {
    const idx = interactables.indexOf(tree);
    if (idx !== -1) interactables.splice(idx, 1);
    const cIdx = colliders.findIndex((c) => c.ref === tree);
    if (cIdx !== -1) colliders.splice(cIdx, 1);

    const chunk = tree.chunkKey ? chunks.loadedChunks.get(tree.chunkKey) : null;
    if (chunk) {
      const ccIdx = chunk.colliders.findIndex((c) => c.ref === tree);
      if (ccIdx !== -1) chunk.colliders.splice(ccIdx, 1);
    }

    const variantKey = tree.envVariantKey || null;
    chunks.recordTreeFelled(tree);

    const treeScale = tree.scale || 1;
    const baseTrunkR =
      variantKey && envModelsMgr && typeof envModelsMgr.getTrunkMetrics === 'function'
        ? envModelsMgr.getTrunkMetrics(variantKey).radius
        : 0.14;
    const stumpR = THREE.MathUtils.clamp(baseTrunkR * treeScale, 0.11, 0.22);
    const stumpH = THREE.MathUtils.clamp(treeScale, 0.88, 1.18);
    const y = Math.min(
      getHeightAt(tree.x, tree.z),
      getHeightAt(tree.x + 0.35, tree.z),
      getHeightAt(tree.x - 0.35, tree.z),
      getHeightAt(tree.x, tree.z + 0.35),
      getHeightAt(tree.x, tree.z - 0.35)
    );
    addInstancedStump(tree.x, y, tree.z, stumpR, stumpH, tree.treeType);

    const stumpCol = { x: tree.x, z: tree.z, radius: Math.max(0.18, stumpR * 1.35), ref: tree };
    colliders.push(stumpCol);
    if (chunk) {
      chunk.colliders.push(stumpCol);
    }

    const fallDir = Math.random() < 0.5 ? 1 : -1;
    const fallAngle = (tree.rotY || 0) + (fallDir > 0 ? -Math.PI / 2 : Math.PI / 2);

    if (instant) {
      if (tree.mesh && tree.mesh.parent) tree.mesh.parent.remove(tree.mesh);
    } else if (variantKey && envModelsMgr) {
      if (tree.mesh && tree.mesh.parent) tree.mesh.parent.remove(tree.mesh);
      const fallMesh = envModelsMgr.createClone(variantKey, { trackShadows: false });
      if (fallMesh) {
        fallMesh.position.set(tree.x, y, tree.z);
        fallMesh.rotation.y = tree.rotY || 0;
        fallMesh.scale.setScalar(tree.scale || 1);
        scene.add(fallMesh);
        fallingTrees.push({
          mesh: fallMesh,
          baseY: y,
          timer: 0,
          fallDir,
        });
      }
    } else if (tree.mesh) {
      // Переносим падающее дерево в корень сцены, чтобы анимация не оборвалась при выгрузке чанка
      if (tree.mesh.parent && tree.mesh.parent !== scene) {
        tree.mesh.parent.remove(tree.mesh);
        scene.add(tree.mesh);
      }
      fallingTrees.push({
        mesh: tree.mesh,
        baseY: y,
        timer: 0,
        fallDir,
      });
    }

    return {
      x: tree.x,
      z: tree.z,
      logX: tree.x + Math.sin(fallAngle) * 2.35,
      logZ: tree.z + Math.cos(fallAngle) * 2.35,
      rotY: fallAngle,
      treeType: tree.treeType || 'pine',
      scale: treeScale,
    };
  }

  // 3D-шалаш из веток и коры
  function createShelter(x, z, rotY = 0) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;

    const poleMat = mats.shelterPole;
    const roofMat = mats.shelterRoof;
    const bedMat = mats.shelterBed;

    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.35, 6), poleMat);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, 1.38, 0);
    ridge.castShadow = true;
    group.add(ridge);

    for (const zOff of [-1.05, 1.05]) {
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.78, 6), poleMat);
        leg.position.set(side * 0.56, 0.7, zOff);
        leg.rotation.z = side * 0.58;
        leg.castShadow = true;
        group.add(leg);
      }
    }

    for (const side of [-1, 1]) {
      const slope = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.72, 2.2), roofMat);
      slope.position.set(side * 0.56, 0.76, 0);
      slope.rotation.z = side * 0.58;
      slope.castShadow = true;
      slope.receiveShadow = true;
      group.add(slope);
    }

    const backWall = new THREE.Mesh(new THREE.ConeGeometry(1.02, 1.35, 3), roofMat);
    backWall.position.set(0, 0.68, -1.04);
    backWall.rotation.y = Math.PI / 6;
    backWall.scale.set(1, 1, 0.12);
    group.add(backWall);

    const bedding = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 1.85), bedMat);
    bedding.position.set(0, 0.06, 0.05);
    bedding.receiveShadow = true;
    group.add(bedding);

    mergeGroupByMaterial(group);

    const data = {
      id: `shelter_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'shelter',
      name: 'Шалаш из веток',
      rotY,
      mesh: group,
      x,
      z,
      radius: 1.15,
    };

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
    colliders.push({ x, z, radius: 0.95, ref: data });
    return data;
  }

  // Предмет, выложенный на землю (строго внутри доступных границ, чтобы лут не падал за барьер)
  function createPickup(rawX, rawZ, payload) {
    const clamped = clampToAnimalBounds(rawX, rawZ);
    const x = clamped.x;
    const z = clamped.z;
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y + 0.12, z);

    const vis = createPickupVisual(payload);
    mergeGroupByMaterial(vis, { forceCastShadow: false, forceReceiveShadow: false });
    group.add(vis);

    const hit = new THREE.Mesh(pickupHitGeo, pickupHitMat);
    hit.position.y = 0.22;
    group.add(hit);

    const data = {
      id: `pickup_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'pickup',
      name: payload.itemType === 'tool' ? payload.tool.name : payload.itemName,
      itemType: payload.itemType,
      itemName: payload.itemName || null,
      qty: payload.qty || 1,
      tool: payload.tool || null,
      mesh: group,
      x,
      z,
      radius: 0.35,
    };

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
    pickups.push(data);
    syncPickupRings();
    return data;
  }

  function removePickup(p) {
    if (p.mesh) {
      if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
      disposeOwnedGeometries(p.mesh);
    }
    const i1 = interactables.indexOf(p);
    if (i1 !== -1) interactables.splice(i1, 1);
    const i2 = pickups.indexOf(p);
    if (i2 !== -1) pickups.splice(i2, 1);
    syncPickupRings();
  }

  function applyCampfireGlb(fireData) {
    if (!fireData || fireData.hasGlbCampfire || !envModelsMgr || !envModelsMgr.hasVariant('Campfire')) {
      return false;
    }
    const clone = envModelsMgr.createClone('Campfire');
    if (!clone) return false;
    if (fireData.proceduralBase) fireData.proceduralBase.visible = false;
    fireData.mesh.add(clone);
    fireData.hasGlbCampfire = true;
    return true;
  }

  // 3D-костёр (использует единый живой огонь createFlameEffect, общий с факелами)
  function createCampfire(x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const proceduralBase = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 1), mats.rocks.granite);
      st.position.set(Math.cos(a) * 0.58, 0.1, Math.sin(a) * 0.58);
      st.castShadow = false;
      proceduralBase.add(st);
    }

    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.9, 6), mats.campfireLog);
      log.position.y = 0.14;
      log.rotation.z = Math.PI / 2.4;
      log.rotation.y = (i / 3) * Math.PI;
      proceduralBase.add(log);
    }
    mergeGroupByMaterial(proceduralBase, { forceCastShadow: false, forceReceiveShadow: true });
    group.add(proceduralBase);

    const flameFx = createFlameEffect({
      scale: 1.0,
      intensity: 4.4,
      withSmoke: true,
      withEmbers: true,
      // Глобальные искры костров уже рендерятся единым THREE.Points в visuals.js — не плодим лишний draw call на каждый костёр
      withSparks: false,
      withLight: true,
      lightDistance: 16,
      lightDecay: 1.6,
      lightY: 0.90,
    });
    flameFx.group.position.y = 0.06;
    group.add(flameFx.group);

    const hit = new THREE.Mesh(campfireHitGeo, pickupHitMat);
    hit.position.y = 0.22;
    group.add(hit);

    const data = {
      id: `campfire_${Date.now()}_${campfires.length}`,
      kind: 'campfire',
      name: 'Костёр',
      mesh: group,
      proceduralBase,
      flameFx,
      emberBed: flameFx.emberBed,
      x,
      z,
      radius: 0.65,
      fuel: 100,
      coalReady: 2,
      flameOuter: flameFx.flameOuter,
      flameInner: flameFx.flameInner,
      smokePuffs: flameFx.smokePuffs,
      light: flameFx.light,
    };

    applyCampfireGlb(data);

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
    colliders.push({ x, z, radius: 0.55, ref: data });
    campfires.push(data);
    return data;
  }

  const isMobileWorldEnv =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
      (/Macintosh/i.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1));

  function updateCampfires(dt, now, px = null, pz = null) {
    const maxFireLights = isMobileWorldEnv ? 1 : 2;
    let litCandidates = campfires;
    if (px !== null && pz !== null && campfires.length > 1) {
      litCandidates = [...campfires].sort(
        (a, b) => (a.x - px) * (a.x - px) + (a.z - pz) * (a.z - pz) - ((b.x - px) * (b.x - px) + (b.z - pz) * (b.z - pz))
      );
    }
    let activeLights = 0;
    for (const f of litCandidates) {
      const wasAlive = f.fuel > 0;
      if (wasAlive) {
        f.fuel = Math.max(0, f.fuel - dt * 0.45);
        // Когда костёр полностью прогорает — оставляем 1–3 остывших угля в кострище
        if (f.fuel <= 0) {
          const burntCoal = 1 + Math.floor(Math.random() * 3);
          f.coalReady = Math.min(4, Math.max(f.coalReady || 0, burntCoal));
        }
      }
      const alive = f.fuel > 0;
      const nearEnough = px === null || pz === null || (f.x - px) * (f.x - px) + (f.z - pz) * (f.z - pz) <= 28 * 28;
      const allowLight = alive && nearEnough && activeLights < maxFireLights;
      if (allowLight) activeLights++;
      if (f.flameFx) {
        f.flameFx.update(dt, now, {
          active: alive,
          fuelRatio: f.fuel / 100,
          phaseOffset: f.x * 1.7 + f.z * 1.3,
          lightEnabled: allowLight,
        });
      }
    }

    for (let i = fallingTrees.length - 1; i >= 0; i--) {
      const ft = fallingTrees[i];
      ft.timer += dt;
      if (ft.timer <= 1.05) {
        const p = ft.timer / 1.05;
        ft.mesh.rotation.z = ft.fallDir * (p * p) * (Math.PI / 2);
      } else if (ft.timer <= 2.1) {
        const sink = (ft.timer - 1.05) / 1.05;
        ft.mesh.position.y = ft.baseY - sink * 1.4;
      } else {
        scene.remove(ft.mesh);
        fallingTrees.splice(i, 1);
      }
    }
  }

  function updateWater(dt) {
    if (mats.waterNormal) {
      mats.waterNormal.offset.x = (mats.waterNormal.offset.x + dt * 0.032) % 1;
      mats.waterNormal.offset.y = (mats.waterNormal.offset.y + dt * 0.021) % 1;
    }
  }

  function getTreeTrunkRingParams(tree) {
    if (tree && tree.envVariantKey && envModelsMgr && typeof envModelsMgr.getTrunkMetrics === 'function') {
      return envModelsMgr.getTrunkMetrics(tree.envVariantKey);
    }
    return { radius: 0.28, barkY: 0.88, notchY: 1.24 };
  }

  function addNotchToTree(tree) {
    if (tree.hasNotch) return;
    tree.hasNotch = true;
    const m = getTreeTrunkRingParams(tree);
    if (!tree.notchMesh) {
      const ring = new THREE.Mesh(notchGeo, mats.woodNotch);
      tree.mesh.add(ring);
      tree.notchMesh = ring;
    }
    tree.notchMesh.scale.set(m.radius * 1.05, 1, m.radius * 1.05);
    tree.notchMesh.position.y = m.notchY;
    tree.mesh.visible = true;
    chunks.recordTreeMod(tree);
  }

  function stripTreeBark(tree) {
    const m = getTreeTrunkRingParams(tree);
    if (!tree.bareBarkMesh) {
      const patch = new THREE.Mesh(bareBarkGeo, mats.woodBare);
      tree.mesh.add(patch);
      tree.bareBarkMesh = patch;
    }
    tree.bareBarkMesh.scale.set(m.radius * 1.04, 1, m.radius * 1.04);
    tree.bareBarkMesh.position.y = m.barkY;
    tree.mesh.visible = true;
    chunks.recordTreeMod(tree);
  }

  function addDigSpot(x, z, soilId) {
    const y = getHeightAt(x, z);
    const mat = mats.dig[soilId] || mats.dig.loam;
    const colorHex = mat && mat.color ? mat.color.getHex() : 0x5c4632;
    digSpots.push({ x, y, z, colorHex });
    if (digSpots.length > MAX_DIG_SPOTS) {
      digSpots.shift();
    }
    syncDigSpotsInst();
  }

  function removeInteractable(item) {
    if (item.mesh) {
      if (item.mesh.parent) item.mesh.parent.remove(item.mesh);
      disposeOwnedGeometries(item.mesh);
    }

    const idx = interactables.indexOf(item);
    if (idx !== -1) interactables.splice(idx, 1);

    const cIdx = colliders.findIndex((c) => c.ref === item);
    if (cIdx !== -1) colliders.splice(cIdx, 1);

    if (item.chunkKey) {
      const ch = chunks.loadedChunks.get(item.chunkKey);
      if (ch) {
        const ccIdx = ch.colliders.findIndex((c) => c.ref === item);
        if (ccIdx !== -1) ch.colliders.splice(ccIdx, 1);
      }
    }

    const fIdx = campfires.indexOf(item);
    if (fIdx !== -1) campfires.splice(fIdx, 1);

    chunks.recordRemoved(item);
  }

  function isSpotClear(x, z, radius, fireSafetyMargin = 0) {
    for (const c of colliders) {
      if (Math.hypot(c.x - x, c.z - z) < c.radius + radius) return false;
    }
    if (fireSafetyMargin > 0) {
      for (const f of campfires) {
        if (Math.hypot(f.x - x, f.z - z) < f.radius + radius + fireSafetyMargin) return false;
      }
    }
    return true;
  }

  function applyGlbModels(assets) {
    if (!assets) return;
    chunks.setAssets(assets);
  }

  function applyEnvModels(mgr) {
    if (!mgr) return;
    envModelsMgr = mgr;
    chunks.setEnvModels(mgr);
    for (let i = 0; i < campfires.length; i++) {
      applyCampfireGlb(campfires[i]);
    }
  }

  function setWaterMaterial(mat) {
    chunks.setWaterMaterial(mat);
    if (horizonSkirt && horizonSkirt.waterSkirt && mat) {
      horizonSkirt.waterSkirt.material = mat;
    }
  }

  function updateVisibility(px, pz, viewDist = 80, detailDist = 45) {
    // 1. Стриминг и отсечение чанковых объектов
    chunks.update(px, pz, viewDist, detailDist);

    // 2. Отсечение динамических нечанковых объектов (костры, шалаши, лут, фауна, ловушки)
    const vSq = viewDist * viewDist;
    const dSq = detailDist * detailDist;
    const pickupDist = Math.min(24, detailDist * 0.62);
    const pickupSq = pickupDist * pickupDist;
    const largeFaunaDist = Math.min(68, viewDist * 0.72);
    const largeFaunaSq = largeFaunaDist * largeFaunaDist;
    const smallFaunaDist = Math.min(38, detailDist * 0.85);
    const smallFaunaSq = smallFaunaDist * smallFaunaDist;
    let pickupVisChanged = false;
    for (let i = 0; i < interactables.length; i++) {
      const it = interactables[i];
      if (!it.mesh || it.chunkKey) continue;
      const dx = it.x - px;
      const dz = it.z - pz;
      const distSq = dx * dx + dz * dz;
      let nextVis;
      if (it.kind === 'animal') {
        const sp = it.species || it.animalType || '';
        const isSmall = sp === 'hare' || sp === 'snake' || sp === 'rabbit';
        nextVis = distSq <= (isSmall ? smallFaunaSq : largeFaunaSq);
      } else if (it.kind === 'pickup') {
        nextVis = distSq <= pickupSq;
      } else if (it.kind === 'campfire' && it.fuel > 0) {
        const smokeDist = Math.max(viewDist * 1.45, 130);
        nextVis = distSq <= smokeDist * smokeDist;
      } else {
        const isLarge =
          it.kind === 'shelter' ||
          it.kind === 'campfire' ||
          it.kind === 'camp_struct';
        nextVis = distSq <= (isLarge ? vSq : dSq);
      }
      if (it.mesh.visible !== nextVis) {
        it.mesh.visible = nextVis;
        if (it.kind === 'pickup') pickupVisChanged = true;
      }
    }
    if (pickupVisChanged) syncPickupRings();
  }

  return {
    WORLD_SIZE,
    HALF_WORLD,
    PLAYABLE_HALF_LIMIT,
    ANIMAL_HALF_LIMIT,
    groundMesh,
    waterMesh,
    chunks,
    materials: mats,
    interactables,
    colliders,
    campfires,
    pickups,
    getHeightAt,
    getSoilAt,
    getBiomeAt,
    getPondFactor,
    getNearestPondCenter,
    isFordAt,
    createCampfire,
    createShelter,
    createPickup,
    removePickup,
    fellTree,
    updateCampfires,
    updateWater,
    addNotchToTree,
    stripTreeBark,
    recordTreeMod: (t) => chunks.recordTreeMod(t),
    recordBushMod: (b) => chunks.recordBushMod(b),
    serializeChunkMods: () => chunks.serializeMods(),
    restoreChunkMods: (data, px = 0, pz = 0) => chunks.restoreMods(data, px, pz),
    addDigSpot,
    removeInteractable,
    isSpotClear,
    applyGlbModels,
    applyEnvModels,
    setWaterMaterial,
    updateVisibility,
  };
}