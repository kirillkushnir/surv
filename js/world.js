import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { createPickupVisual } from './models.js';
import { createWorldMaterials } from './textures.js';
import {
  WORLD_SIZE,
  HALF_WORLD,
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

export {
  WORLD_SIZE,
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
  const pickupHitGeo = new THREE.SphereGeometry(0.68, 6, 5);
  const pickupHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const digGeo = new THREE.CylinderGeometry(0.45, 0.65, 0.16, 8);
  // Открытые тонкие кольца без крышек (единичный радиус; масштабируются под реальный ствол Tree1-4.glb)
  const notchGeo = new THREE.CylinderGeometry(1, 1, 0.14, 14, 1, true);
  const bareBarkGeo = new THREE.CylinderGeometry(1, 1, 0.32, 14, 1, true);
  // Пень единичного радиуса: верх 0.32 м, заглубление низа -0.18 м (масштабируется под реальный trunkRadius)
  const stumpBodyGeo = new THREE.CylinderGeometry(1.0, 1.34, 0.50, 10);
  stumpBodyGeo.translate(0, 0.07, 0); // от -0.18 до +0.32
  const stumpCapGeo = new THREE.CircleGeometry(0.99, 10);
  stumpCapGeo.rotateX(-Math.PI / 2);
  stumpCapGeo.translate(0, 0.322, 0);

  const interactables = [];
  const colliders = [];
  const campfires = [];
  const pickups = [];
  const fallingTrees = [];
  const digSpots = [];
  let envModelsMgr = null;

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

    // 1. Внешний береговой склон (совпадает по шагу 2 м с краем чанков ±320, 1 draw call)
    const tSegs = 320;
    const tRings = [0, 14, 42, 200];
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
    const wSegs = 80;
    const wRings = [0, 12, 42, 200];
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
    const stumpGroup = new THREE.Group();
    stumpGroup.position.set(tree.x, y, tree.z);
    stumpGroup.scale.set(stumpR, stumpH, stumpR);

    const stumpBody = new THREE.Mesh(
      stumpBodyGeo,
      mats.bark[tree.treeType] || mats.bark.pine
    );
    stumpBody.castShadow = false;
    stumpBody.receiveShadow = true;
    stumpGroup.add(stumpBody);

    const cutCap = new THREE.Mesh(stumpCapGeo, mats.woodCut);
    cutCap.receiveShadow = true;
    stumpGroup.add(cutCap);

    const stumpCol = { x: tree.x, z: tree.z, radius: Math.max(0.18, stumpR * 1.35), ref: stumpGroup };
    colliders.push(stumpCol);

    if (chunk) {
      chunk.group.add(stumpGroup);
      chunk.colliders.push(stumpCol);
    } else {
      scene.add(stumpGroup);
    }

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
          fallDir: Math.random() < 0.5 ? 1 : -1,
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
        fallDir: Math.random() < 0.5 ? 1 : -1,
      });
    }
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

  // Предмет, выложенный на землю
  function createPickup(x, z, payload) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y + 0.12, z);

    group.add(createPickupVisual(payload));

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 14), pickupRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.08;
    group.add(ring);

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
    return data;
  }

  function removePickup(p) {
    if (p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh);
    const i1 = interactables.indexOf(p);
    if (i1 !== -1) interactables.splice(i1, 1);
    const i2 = pickups.indexOf(p);
    if (i2 !== -1) pickups.splice(i2, 1);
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

  // === ПРОЦЕДУРНЫЕ МЯГКИЕ ТЕКСТУРЫ ДЛЯ ПЛАМЕНИ, УГЛЕЙ И ДЫМА КОСТРА ===
  function createSoftFlameTexture(size = 128) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;

    // Внешний мягкий оранжево-красный язык пламени
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.06);
    ctx.bezierCurveTo(size * 0.72, size * 0.30, size * 0.86, size * 0.66, cx, size * 0.96);
    ctx.bezierCurveTo(size * 0.14, size * 0.66, size * 0.28, size * 0.30, cx, size * 0.06);
    ctx.closePath();
    const outerGrad = ctx.createRadialGradient(cx, size * 0.70, size * 0.04, cx, size * 0.56, size * 0.46);
    outerGrad.addColorStop(0.0, 'rgba(255, 245, 200, 0.98)');
    outerGrad.addColorStop(0.28, 'rgba(255, 182, 62, 0.88)');
    outerGrad.addColorStop(0.62, 'rgba(240, 88, 18, 0.48)');
    outerGrad.addColorStop(0.88, 'rgba(180, 32, 6, 0.12)');
    outerGrad.addColorStop(1.0, 'rgba(120, 12, 0, 0.0)');
    ctx.fillStyle = outerGrad;
    ctx.fill();
    ctx.restore();

    // Внутреннее яркое бело-жёлтое ядро у основания
    ctx.save();
    const coreGrad = ctx.createRadialGradient(cx, size * 0.76, size * 0.01, cx, size * 0.72, size * 0.24);
    coreGrad.addColorStop(0.0, 'rgba(255, 255, 242, 1.0)');
    coreGrad.addColorStop(0.45, 'rgba(255, 234, 150, 0.82)');
    coreGrad.addColorStop(1.0, 'rgba(255, 160, 40, 0.0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.ellipse(cx, size * 0.73, size * 0.20, size * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Дополнительный мягкий боковой язычок для естественной формы
    ctx.save();
    const tongueGrad = ctx.createRadialGradient(cx - size * 0.08, size * 0.54, 1, cx - size * 0.05, size * 0.50, size * 0.22);
    tongueGrad.addColorStop(0.0, 'rgba(255, 210, 95, 0.65)');
    tongueGrad.addColorStop(0.55, 'rgba(245, 105, 22, 0.26)');
    tongueGrad.addColorStop(1.0, 'rgba(200, 40, 5, 0.0)');
    ctx.fillStyle = tongueGrad;
    ctx.beginPath();
    ctx.ellipse(cx - size * 0.04, size * 0.50, size * 0.14, size * 0.26, -0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Гарантируем мягкое затухание в 0 у всех краёв холста (никаких резких рамок)
    ctx.globalCompositeOperation = 'destination-in';
    const maskGrad = ctx.createRadialGradient(cx, size * 0.56, size * 0.10, cx, size * 0.52, size * 0.48);
    maskGrad.addColorStop(0.0, 'rgba(255,255,255,1)');
    maskGrad.addColorStop(0.72, 'rgba(255,255,255,0.85)');
    maskGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = maskGrad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createEmberBedTexture(size = 128) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const half = size * 0.5;
    const base = ctx.createRadialGradient(half, half, 2, half, half, half * 0.94);
    base.addColorStop(0.0, 'rgba(255, 196, 86, 0.95)');
    base.addColorStop(0.32, 'rgba(245, 96, 20, 0.78)');
    base.addColorStop(0.68, 'rgba(145, 28, 8, 0.36)');
    base.addColorStop(1.0, 'rgba(50, 8, 0, 0.0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // Несколько ярких тлеющих угольков в центре
    for (let i = 0; i < 14; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i / 14) * half * 0.56;
      const gx = half + Math.cos(a) * r;
      const gy = half + Math.sin(a) * r;
      const cr = 3 + (i % 4) * 1.6;
      const cg = ctx.createRadialGradient(gx, gy, 0.5, gx, gy, cr);
      cg.addColorStop(0.0, 'rgba(255, 240, 175, 0.85)');
      cg.addColorStop(0.6, 'rgba(255, 118, 28, 0.35)');
      cg.addColorStop(1.0, 'rgba(255, 60, 10, 0.0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(gx, gy, cr, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createSoftSmokeTexture(size = 128) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;

    const half = size * 0.5;
    const blobs = [
      [0, 0, 0.44, 0.55],
      [-0.14, 0.06, 0.30, 0.38],
      [0.15, -0.05, 0.28, 0.34],
      [0.04, 0.14, 0.26, 0.32],
    ];
    for (const [ox, oy, rad, alpha] of blobs) {
      const bx = half + ox * size;
      const by = half + oy * size;
      const br = rad * size;
      const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
      g.addColorStop(0.0, `rgba(195, 200, 198, ${alpha})`);
      g.addColorStop(0.55, `rgba(145, 152, 150, ${(alpha * 0.45).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(110, 118, 116, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const softFlameTex = createSoftFlameTexture(128);
  const emberBedTex = createEmberBedTexture(128);
  const softSmokeTex = createSoftSmokeTexture(128);

  function buildCrossedFlameGeo(width, height, yBase, planesCount, rotOffset = 0) {
    const parts = [];
    for (let i = 0; i < planesCount; i++) {
      const p = new THREE.PlaneGeometry(width, height);
      p.translate(0, yBase, 0);
      p.rotateY((i / planesCount) * Math.PI + rotOffset);
      parts.push(p);
    }
    return mergeParts(parts);
  }

  const flameOuterGeo = buildCrossedFlameGeo(0.64, 0.84, 0.40, 3, 0);
  const flameInnerGeo = buildCrossedFlameGeo(0.38, 0.54, 0.25, 2, Math.PI / 6);
  const emberBedGeo = new THREE.PlaneGeometry(0.76, 0.76);
  emberBedGeo.rotateX(-Math.PI / 2);

  const softFlameOuterMat = new THREE.MeshBasicMaterial({
    map: softFlameTex,
    color: 0xffb86c,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const softFlameInnerMat = new THREE.MeshBasicMaterial({
    map: softFlameTex,
    color: 0xfff5cc,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const emberBedMat = new THREE.MeshBasicMaterial({
    map: emberBedTex,
    color: 0xff9a3c,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 3D-костёр
  function createCampfire(x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const proceduralBase = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 1), mats.rocks.granite);
      st.position.set(Math.cos(a) * 0.58, 0.1, Math.sin(a) * 0.58);
      st.castShadow = true;
      proceduralBase.add(st);
    }

    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.9, 6), mats.campfireLog);
      log.position.y = 0.14;
      log.rotation.z = Math.PI / 2.4;
      log.rotation.y = (i / 3) * Math.PI;
      proceduralBase.add(log);
    }
    group.add(proceduralBase);

    // Мягкий светящийся круг тлеющих углей в центре кольца камней
    const emberBed = new THREE.Mesh(emberBedGeo, emberBedMat);
    emberBed.position.y = 0.065;
    group.add(emberBed);

    // Мягкое пламя из 3 пересекающихся плоскостей (объединено в 1 draw call, посажено в дрова)
    const flameOuter = new THREE.Mesh(flameOuterGeo, softFlameOuterMat);
    flameOuter.position.y = 0.08;
    group.add(flameOuter);

    // Яркое внутреннее ядро пламени из 2 пересекающихся плоскостей (1 draw call)
    const flameInner = new THREE.Mesh(flameInnerGeo, softFlameInnerMat);
    flameInner.position.y = 0.06;
    group.add(flameInner);

    // Редкие мягкие полупрозрачные клубы дыма выше пламени (спрайты вместо икосаэдров)
    const smokePuffs = [];
    for (let i = 0; i < 3; i++) {
      const smMat = new THREE.SpriteMaterial({
        map: softSmokeTex,
        color: 0xd0d6d4,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const puff = new THREE.Sprite(smMat);
      puff.position.set(0, 0.85 + i * 0.55, 0);
      puff.scale.setScalar(0.55);
      puff.userData.phase = i / 3;
      group.add(puff);
      smokePuffs.push(puff);
    }

    const light = new THREE.PointLight(0xff8c3b, 4.2, 16, 1.6);
    light.position.y = 0.95;
    group.add(light);

    const data = {
      id: `campfire_${Date.now()}_${campfires.length}`,
      kind: 'campfire',
      name: 'Костёр',
      mesh: group,
      proceduralBase,
      emberBed,
      x,
      z,
      radius: 0.65,
      fuel: 100,
      coalReady: 2,
      flameOuter,
      flameInner,
      smokePuffs,
      light,
    };

    applyCampfireGlb(data);

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
    colliders.push({ x, z, radius: 0.55, ref: data });
    campfires.push(data);
    return data;
  }

  function updateCampfires(dt, now) {
    const tSec = now * 0.001;
    for (const f of campfires) {
      if (f.fuel > 0) f.fuel = Math.max(0, f.fuel - dt * 0.45);
      const alive = f.fuel > 0;
      f.flameOuter.visible = alive;
      f.flameInner.visible = alive;
      if (f.emberBed) f.emberBed.visible = alive;

      if (alive) {
        const phase = f.x * 1.7 + f.z * 1.3;
        const flickA = 0.90 + Math.sin(tSec * 11.5 + phase) * 0.09 + Math.sin(tSec * 19.3 + phase * 1.4) * 0.05;
        const flickB = 0.92 + Math.cos(tSec * 14.2 + phase * 0.8) * 0.10;
        const sizeFactor = Math.max(0.38, Math.min(1.05, 0.42 + (f.fuel / 100) * 0.63));

        f.flameOuter.scale.set(
          sizeFactor * (0.94 + (flickB - 0.92) * 0.6),
          sizeFactor * flickA,
          sizeFactor * (0.94 - (flickB - 0.92) * 0.4)
        );
        f.flameOuter.rotation.z = Math.sin(tSec * 6.4 + phase) * 0.075;
        f.flameOuter.rotation.x = Math.cos(tSec * 5.2 + phase) * 0.055;

        f.flameInner.scale.set(
          sizeFactor * 0.96,
          sizeFactor * (0.96 + (flickB - 0.92) * 1.25),
          sizeFactor * 0.96
        );
        f.flameInner.rotation.z = Math.cos(tSec * 8.1 + phase) * 0.06;

        if (f.emberBed) {
          const emberPulse = 0.92 + Math.sin(tSec * 5.4 + phase) * 0.08;
          f.emberBed.scale.setScalar(sizeFactor * emberPulse);
        }

        f.light.intensity = (2.5 + sizeFactor * 2.3) * flickA;
      } else {
        f.light.intensity = 0;
      }

      for (const puff of f.smokePuffs) {
        puff.visible = alive;
        if (!alive) continue;
        puff.userData.phase = (puff.userData.phase + dt * 0.28) % 1;
        const p = puff.userData.phase;
        puff.position.y = 0.78 + p * 1.95;
        puff.position.x = Math.sin(p * 4.5 + f.z) * 0.16 + p * 0.18;
        puff.position.z = Math.cos(p * 3.8 + f.x) * 0.12;
        const s = 0.42 + p * 0.95;
        puff.scale.set(s, s * 0.88, 1);
        if (puff.material) {
          puff.material.opacity = Math.sin(p * Math.PI) * 0.24;
        }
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
    const mound = new THREE.Mesh(digGeo, mat);
    mound.position.set(x, y + 0.04, z);
    mound.receiveShadow = true;
    scene.add(mound);
    digSpots.push(mound);
    if (digSpots.length > 60) {
      const old = digSpots.shift();
      scene.remove(old);
    }
  }

  function removeInteractable(item) {
    if (item.mesh && item.mesh.parent) item.mesh.parent.remove(item.mesh);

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
    const largeFaunaDist = Math.min(68, viewDist * 0.72);
    const largeFaunaSq = largeFaunaDist * largeFaunaDist;
    const smallFaunaDist = Math.min(38, detailDist * 0.85);
    const smallFaunaSq = smallFaunaDist * smallFaunaDist;
    for (let i = 0; i < interactables.length; i++) {
      const it = interactables[i];
      if (!it.mesh || it.chunkKey) continue;
      const dx = it.x - px;
      const dz = it.z - pz;
      const distSq = dx * dx + dz * dz;
      if (it.kind === 'animal') {
        const sp = it.species || it.animalType || '';
        const isSmall = sp === 'hare' || sp === 'snake' || sp === 'rabbit';
        it.mesh.visible = distSq <= (isSmall ? smallFaunaSq : largeFaunaSq);
      } else {
        const isLarge =
          it.kind === 'shelter' ||
          it.kind === 'campfire' ||
          it.kind === 'camp_struct';
        it.mesh.visible = distSq <= (isLarge ? vSq : dSq);
      }
    }
  }

  return {
    WORLD_SIZE,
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