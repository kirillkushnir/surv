import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { mergeGroupByMaterial, disposeOwnedGeometries } from './meshMerge.js';
import {
  HALF_WORLD,
  CHUNK_SIZE,
  MIN_CHUNK,
  MAX_CHUNK,
  WATER_LEVEL,
  getHeightAt,
  getNormalAt,
  getSoilAt,
  getBiomeAt,
  getPondFactor,
  getWaterFlowAt,
  getRiverCenterX,
  getRiverHalfWidth,
  getPoisInChunk,
  isNearPoi,
  chunkHasWater,
  hash2,
} from './biomes.js';

function createChunkRng(cx, cz) {
  let s = ((Math.imul(cx + 911, 73856093) ^ Math.imul(cz + 353, 19349663)) + 202614) >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(weights, r) {
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i][1];
    if (r <= acc) return weights[i][0];
  }
  return weights[weights.length - 1][0];
}

function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

function mergeColoredParts(entries) {
  const prepared = entries.map(({ geo, colorHex }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.attributes.uv) g.deleteAttribute('uv');
    const c = new THREE.Color(colorHex);
    const count = g.attributes.position.count;
    const cols = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  for (const p of prepared) p.dispose();
  return merged;
}

export function createChunkManager({
  scene,
  materials,
  templates,
  interactables,
  colliders,
}) {
  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'chunk_terrain_group';
  scene.add(terrainGroup);

  const waterGroup = new THREE.Group();
  waterGroup.name = 'chunk_water_group';
  scene.add(waterGroup);

  const propsGroup = new THREE.Group();
  propsGroup.name = 'chunk_props_group';
  scene.add(propsGroup);

  // Объединённые 1-mesh геометрии для лечебных трав и грибов (снижает draw calls в 2–6 раз)
  const buildPlantainGeo = () => {
    const parts = [];
    const base = new THREE.BoxGeometry(0.18, 0.025, 0.28);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.3;
      const g = base.clone();
      p.set(Math.cos(a) * 0.11, 0.06, Math.sin(a) * 0.11);
      e.set(0.32, a, 0.1);
      q.setFromEuler(e);
      m.compose(p, q, s);
      g.applyMatrix4(m);
      parts.push({ geo: g, colorHex: 0x458536 });
    }
    base.dispose();
    const merged = mergeColoredParts(parts);
    for (const pt of parts) pt.geo.dispose();
    return merged;
  };

  const buildYarrowGeo = () => {
    const parts = [];
    const stemBase = new THREE.CylinderGeometry(0.015, 0.02, 0.34, 4);
    const bloomBase = new THREE.SphereGeometry(0.055, 5, 4);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const ox = Math.cos(a) * 0.09;
      const oz = Math.sin(a) * 0.09;
      const st = stemBase.clone();
      st.translate(ox, 0.17, oz);
      parts.push({ geo: st, colorHex: 0x458536 });
      const fl = bloomBase.clone();
      fl.translate(ox, 0.36, oz);
      parts.push({ geo: fl, colorHex: 0xf2f0dc });
    }
    stemBase.dispose();
    bloomBase.dispose();
    const merged = mergeColoredParts(parts);
    for (const pt of parts) pt.geo.dispose();
    return merged;
  };

  const buildMergedMushroomGeo = (capColorHex) => {
    const stemGeo = templates.mushStems.clone();
    const capGeo = templates.mushCaps.clone();
    const merged = mergeColoredParts([
      { geo: stemGeo, colorHex: 0xe6dec8 },
      { geo: capGeo, colorHex: capColorHex },
    ]);
    stemGeo.dispose();
    capGeo.dispose();
    return merged;
  };

  const mushCapHex = {
    porcini: (materials.mushCap && materials.mushCap.porcini && materials.mushCap.porcini.color)
      ? materials.mushCap.porcini.color.getHex()
      : 0x8a5b35,
    russula: (materials.mushCap && materials.mushCap.russula && materials.mushCap.russula.color)
      ? materials.mushCap.russula.color.getHex()
      : 0xc28f48,
    amanita: (materials.mushCap && materials.mushCap.amanita && materials.mushCap.amanita.color)
      ? materials.mushCap.amanita.color.getHex()
      : 0xc4372d,
  };

  // Общие легковесные геометрии и материалы для пней, зарубок и POI (минимум аллокаций и draw calls)
  const shared = {
    stumpBody: new THREE.CylinderGeometry(0.28, 0.36, 0.42, 8),
    stumpCap: new THREE.CylinderGeometry(0.26, 0.26, 0.04, 8),
    treeStumpBody: (() => {
      const g = new THREE.CylinderGeometry(1.0, 1.34, 0.50, 10);
      g.translate(0, 0.07, 0);
      return g;
    })(),
    treeStumpCap: (() => {
      const g = new THREE.CircleGeometry(0.99, 10);
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.322, 0);
      return g;
    })(),
    // Открытые кольца без крышек (единичный радиус, масштабируются точно под реальный радиус ствола)
    notchRing: new THREE.CylinderGeometry(1, 1, 0.14, 14, 1, true),
    bareBark: new THREE.CylinderGeometry(1, 1, 0.32, 14, 1, true),
    poiRing: new THREE.RingGeometry(0.45, 0.58, 16),
    poiCrate: new THREE.BoxGeometry(0.68, 0.42, 0.48),
    poiWall: new THREE.BoxGeometry(1, 1, 1),
    poiPillar: new THREE.CylinderGeometry(0.32, 0.38, 2.4, 7),
    poiLog: new THREE.CylinderGeometry(0.22, 0.44, 6.2, 10),
    poiBranch: new THREE.ConeGeometry(0.085, 1.35, 6),
    poiRoot: new THREE.ConeGeometry(0.15, 0.85, 5),
    poiStepStone: new THREE.CylinderGeometry(0.55, 0.68, 0.26, 7),
    poiReed: new THREE.ConeGeometry(0.08, 1.05, 5),
    poiHitSphere: new THREE.SphereGeometry(0.95, 6, 5),
    matRuinStone: new THREE.MeshStandardMaterial({ color: 0x6c7369, roughness: 0.92, flatShading: true }),
    matGrottoRock: new THREE.MeshStandardMaterial({ color: 0x4c514f, roughness: 0.94, flatShading: true }),
    matGrottoDark: new THREE.MeshStandardMaterial({ color: 0x161a18, roughness: 1.0 }),
    matMossLog: new THREE.MeshStandardMaterial({ color: 0x4b422d, roughness: 0.92, flatShading: true }),
    matCampCrate: new THREE.MeshStandardMaterial({ color: 0x7a593b, roughness: 0.88, flatShading: true }),
    matRuinMoss: new THREE.MeshStandardMaterial({ color: 0x3f5c31, roughness: 0.95, flatShading: true }),
    matChestMetal: new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.55, metalness: 0.45 }),
    matReed: new THREE.MeshStandardMaterial({ color: 0x5c7538, roughness: 0.86, flatShading: true }),
    matPoiHint: new THREE.MeshBasicMaterial({ color: 0xebd79b, side: THREE.DoubleSide }),
    // visible: false => 0 draw calls в WebGLRenderer, при этом Raycaster по-прежнему попадает в хитбокс!
    matHit: new THREE.MeshBasicMaterial({ visible: false }),
    plantainGeo: buildPlantainGeo(),
    yarrowGeo: buildYarrowGeo(),
    matHerbMerged: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
    mushGeos: {
      porcini: buildMergedMushroomGeo(mushCapHex.porcini),
      russula: buildMergedMushroomGeo(mushCapHex.russula),
      amanita: buildMergedMushroomGeo(mushCapHex.amanita),
    },
    matMushMerged: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
    treeHitCyl: new THREE.CylinderGeometry(0.55, 0.68, 4.6, 6),
    bushHitSphere: new THREE.SphereGeometry(0.75, 6, 5),
    rockHitSphere: new THREE.SphereGeometry(0.95, 6, 5),
  };

  // === ГЛОБАЛЬНЫЕ ПУЛЫ INSTANCEDMESH ДЛЯ ЯГОД, ГРИБОВ И ЛЕЧЕБНЫХ ТРАВ (минимум draw calls) ===
  const smallPropsGroup = new THREE.Group();
  smallPropsGroup.name = 'chunk_small_instanced_group';
  scene.add(smallPropsGroup);

  const buildBerryClusterGeo = () => {
    // Компактная гроздь из 3 мелких лесных ягодок (радиус 0.023–0.027 м — в ~3.3× меньше старых шаров)
    const specs = [
      { x: 0.0, y: 0.0, z: 0.0, r: 0.027 },
      { x: 0.026, y: -0.012, z: 0.014, r: 0.024 },
      { x: -0.022, y: -0.015, z: 0.018, r: 0.023 },
    ];
    const geos = specs.map((sp) => {
      const g = new THREE.IcosahedronGeometry(sp.r, 1);
      g.translate(sp.x, sp.y, sp.z);
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();
      if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
      return nonIdx;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    return merged;
  };

  const BERRY_COLORS = {
    strawberry: 0xd92424,
    wolfberry: 0x5c2985,
  };
  const WHITE_COL = new THREE.Color(0xffffff);
  const POOL_TMP_COL = new THREE.Color();
  const allSmallPools = [];

  function createSmallInstancedPool(geometry, material, capacity, { useColor = false, receiveShadow = false } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = receiveShadow;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (useColor) {
      for (let i = 0; i < capacity; i++) mesh.setColorAt(i, WHITE_COL);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    smallPropsGroup.add(mesh);
    const pool = { mesh, capacity, useColor, handles: [], visibleCount: 0, dirty: false };
    allSmallPools.push(pool);
    return pool;
  }

  function addSmallInstance(pool, matrix, colorHex = null) {
    if (!pool || pool.handles.length >= pool.capacity) return null;
    const h = {
      pool,
      listIndex: pool.handles.length,
      matrix: matrix.clone(),
      colorHex,
      visible: true,
      removed: false,
    };
    pool.handles.push(h);
    pool.dirty = true;
    return h;
  }

  function setSmallInstanceVisible(h, visible) {
    if (!h || h.removed || h.visible === visible) return;
    h.visible = visible;
    h.pool.dirty = true;
  }

  function removeSmallInstance(h) {
    if (!h || h.removed) return;
    h.removed = true;
    h.visible = false;
    const pool = h.pool;
    const idx = h.listIndex;
    const lastIdx = pool.handles.length - 1;
    if (idx >= 0 && idx <= lastIdx) {
      if (idx !== lastIdx) {
        const swapped = pool.handles[lastIdx];
        pool.handles[idx] = swapped;
        swapped.listIndex = idx;
      }
      pool.handles.pop();
    }
    h.listIndex = -1;
    pool.dirty = true;
  }

  function flushSmallPools() {
    for (let p = 0; p < allSmallPools.length; p++) {
      const pool = allSmallPools[p];
      if (!pool.dirty) continue;
      const handles = pool.handles;
      const im = pool.mesh;
      let writeIdx = 0;
      for (let i = 0; i < handles.length && writeIdx < pool.capacity; i++) {
        const h = handles[i];
        if (!h.visible) continue;
        im.setMatrixAt(writeIdx, h.matrix);
        if (pool.useColor) {
          if (h.colorHex !== null) POOL_TMP_COL.setHex(h.colorHex);
          else POOL_TMP_COL.copy(WHITE_COL);
          im.setColorAt(writeIdx, POOL_TMP_COL);
        }
        writeIdx++;
      }
      pool.visibleCount = writeIdx;
      im.count = writeIdx;
      im.visible = writeIdx > 0;
      if (writeIdx > 0) {
        im.instanceMatrix.needsUpdate = true;
        if (pool.useColor && im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      pool.dirty = false;
    }
  }

  const berryClusterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.32,
    metalness: 0.04,
  });
  const berryPool = createSmallInstancedPool(buildBerryClusterGeo(), berryClusterMat, 2600, {
    useColor: true,
  });
  const mushPools = {
    porcini: createSmallInstancedPool(shared.mushGeos.porcini, shared.matMushMerged, 360),
    russula: createSmallInstancedPool(shared.mushGeos.russula, shared.matMushMerged, 360),
    amanita: createSmallInstancedPool(shared.mushGeos.amanita, shared.matMushMerged, 360),
  };
  const herbPools = {
    plantain: createSmallInstancedPool(shared.plantainGeo, shared.matHerbMerged, 360),
    yarrow: createSmallInstancedPool(shared.yarrowGeo, shared.matHerbMerged, 360),
  };
  const stumpDummy = new THREE.Object3D();
  const stumpPools = {
    bark: createSmallInstancedPool(shared.treeStumpBody, materials.bark.pine, 400, { receiveShadow: true }),
    birch: createSmallInstancedPool(shared.treeStumpBody, materials.bark.birch || materials.bark.pine, 400, {
      receiveShadow: true,
    }),
    cap: createSmallInstancedPool(shared.treeStumpCap, materials.woodCut, 400, { receiveShadow: true }),
  };

  function syncBushBerryVisibility(item, inRange) {
    if (!item || !item.berryHandles || !item.berryHandles.length) return;
    const handles = item.berryHandles;
    const left = Math.max(0, item.berriesLeft || 0);
    const activeCount =
      inRange && left > 0 ? Math.min(handles.length, Math.ceil((left / 3) * handles.length)) : 0;
    for (let i = 0; i < handles.length; i++) {
      setSmallInstanceVisible(handles[i], i < activeCount);
    }
  }

  // Палитра вершинного цвета земли по биомам и почвам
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
  const dummyObj = new THREE.Object3D();

  let waterMaterial = materials.water;
  let glbAssets = null;
  let envModels = null;

  const loadedChunks = new Map(); // key -> Chunk
  const loadQueue = [];
  const queuedKeys = new Set();

  // Постоянное хранилище изменений мира (переживает выгрузку чанков и сохранение)
  const mods = {
    felledTrees: new Set(),
    removedIds: new Set(),
    treeMods: new Map(), // id -> { hasNotch, checkedUnderBark, branchesLeft, woodLeft, barkLeft, fruitsLeft, leavesLeft }
    bushMods: new Map(), // id -> { berriesLeft, leavesLeft }
    poiLooted: new Set(),
  };

  // === СБОРКА ТЕРРЕЙНА ЧАНКА 40×40 (без швов!) ===
  function buildChunkTerrain(cx, cz) {
    const SEG = 20; // шаг 2 м, 441 вершина — быстро и плавно
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);

    const centerX = (cx + 0.5) * CHUNK_SIZE;
    const centerZ = (cz + 0.5) * CHUNK_SIZE;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = centerX + lx;
      const wz = centerZ + lz;
      const y = getHeightAt(wx, wz);
      pos.setY(i, y);

      getNormalAt(wx, wz, tmpNorm);
      norm.setXYZ(i, tmpNorm.x, tmpNorm.y, tmpNorm.z);

      const soil = getSoilAt(wx, wz);
      const biome = getBiomeAt(wx, wz);
      const w = biome.weights;

      if (soil.id === 'water') {
        tmpCol.copy(colBed);
      } else if (soil.subId === 'ford') {
        tmpCol.copy(colFord);
      } else if (soil.id === 'sand') {
        tmpCol.copy(colSand);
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

      const shade = 0.93 + Math.sin(wx * 0.45 + wz * 0.38) * 0.06;
      colors[i * 3] = tmpCol.r * shade;
      colors[i * 3 + 1] = tmpCol.g * shade;
      colors[i * 3 + 2] = tmpCol.b * shade;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, materials.ground);
    mesh.position.set(centerX, 0, centerZ);
    mesh.receiveShadow = true;
    mesh.userData.isGround = true;
    mesh.userData.chunkKey = chunkKey(cx, cz);
    return mesh;
  }

  // === СБОРКА ВОДНОЙ ПЛОСКОСТИ ЧАНКА (с предрасчитанной глубиной aDepth и течением aFlow) ===
  function buildChunkWater(cx, cz) {
    const SEG = 14;
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);

    const centerX = (cx + 0.5) * CHUNK_SIZE;
    const centerZ = (cz + 0.5) * CHUNK_SIZE;
    const pos = geo.attributes.position;
    const depths = new Float32Array(pos.count);
    const flows = new Float32Array(pos.count * 2);

    for (let i = 0; i < pos.count; i++) {
      const wx = centerX + pos.getX(i);
      const wz = centerZ + pos.getZ(i);
      depths[i] = WATER_LEVEL - getHeightAt(wx, wz);
      const fl = getWaterFlowAt(wx, wz);
      flows[i * 2] = fl.vx;
      flows[i * 2 + 1] = fl.vz;
    }

    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
    geo.setAttribute('aFlow', new THREE.BufferAttribute(flows, 2));

    // Оставляем только треугольники, где реально есть вода
    const idx = geo.index.array;
    const kept = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      if (depths[a] > 0.005 || depths[b] > 0.005 || depths[c] > 0.005) {
        kept.push(a, b, c);
      }
    }
    if (kept.length === 0) {
      geo.dispose();
      return null;
    }
    geo.setIndex(kept);

    const mesh = new THREE.Mesh(geo, waterMaterial);
    mesh.position.set(centerX, WATER_LEVEL, centerZ);
    mesh.receiveShadow = false;
    mesh.userData.isWater = true;
    return mesh;
  }

  // === СОЗДАНИЕ ПЕНЬКА (глобальный InstancedMesh вместо 2 draw calls на каждый срубленный ствол) ===
  function spawnStump(chunk, x, z, treeType, scale) {
    const y = getGroundBaseY(x, z, 0.35);
    const pref = TREE_VARIANT_PREFS[treeType];
    const vKey = pref && pref[0] ? pref[0] : null;
    const baseR =
      vKey && envModels && typeof envModels.getTrunkMetrics === 'function'
        ? envModels.getTrunkMetrics(vKey).radius
        : 0.14;
    const stumpR = THREE.MathUtils.clamp(baseR * scale, 0.11, 0.22);
    const stumpH = THREE.MathUtils.clamp(scale, 0.88, 1.18);

    stumpDummy.position.set(x, y, z);
    stumpDummy.rotation.set(0, 0, 0);
    stumpDummy.scale.set(stumpR, stumpH, stumpR);
    stumpDummy.updateMatrix();

    const bodyPool = treeType === 'birch' ? stumpPools.birch : stumpPools.bark;
    const hBody = addSmallInstance(bodyPool, stumpDummy.matrix);
    const hCap = addSmallInstance(stumpPools.cap, stumpDummy.matrix);
    const handles = [];
    if (hBody) handles.push(hBody);
    if (hCap) handles.push(hCap);
    if (handles.length) {
      chunk.stumpHandles.push({ x, z, handles });
    }

    const col = { x, z, radius: Math.max(0.18, stumpR * 1.35), ref: null };
    colliders.push(col);
    chunk.colliders.push(col);
  }

  const TREE_VARIANT_PREFS = {
    pine: ['Spruce'],
    birch: ['TreeBirch', 'Tree2', 'Tree3'],
    apple: ['Tree3', 'Tree4', 'Tree1'],
  };
  const BUSH_VARIANT_PREFS = {
    strawberry: ['Bush1', 'Bush2'],
    wolfberry: ['Bush2', 'Bush1'],
  };
  const ROCK_VARIANT_PREFS = {
    flint: ['Rock1', 'Rock4'],
    granite: ['Rock2', 'Rock3'],
    limestone: ['Rock3', 'Rock4'],
  };
  const ROCK_TINTS = {
    flint: 0xbac2cc,
    granite: 0xe6e9e4,
    limestone: 0xf7f1e0,
  };

  function syncTreeOverlayRings(item) {
    if (!item || item.kind !== 'tree') return;
    let r = 0.28;
    let barkY = 0.88;
    let notchY = 1.24;
    if (item.envVariantKey && envModels && typeof envModels.getTrunkMetrics === 'function') {
      const m = envModels.getTrunkMetrics(item.envVariantKey);
      r = m.radius;
      barkY = m.barkY;
      notchY = m.notchY;
    }
    if (item.bareBarkMesh) {
      item.bareBarkMesh.scale.set(r * 1.04, 1, r * 1.04);
      item.bareBarkMesh.position.y = barkY;
    }
    if (item.notchMesh) {
      item.notchMesh.scale.set(r * 1.05, 1, r * 1.05);
      item.notchMesh.position.y = notchY;
    }
  }

  // Минимальная высота рельефа под пятном объекта (центр + 4 точки вокруг) — исключает зазоры на склонах
  function getGroundBaseY(x, z, r = 0.45) {
    return Math.min(
      getHeightAt(x, z),
      getHeightAt(x + r, z),
      getHeightAt(x - r, z),
      getHeightAt(x, z + r),
      getHeightAt(x, z - r)
    );
  }

  function attachEnvToItem(item, chunk) {
    if (!envModels || !item || item.envHandle) return false;

    if (item.kind === 'tree' && envModels.hasCategory('tree')) {
      const seed = hash2(Math.round(item.x * 13), Math.round(item.z * 17));
      const variantKey = envModels.pickVariantKey('tree', TREE_VARIANT_PREFS[item.treeType], seed);
      if (!variantKey) return false;

      const tScale = item.scale || 1;
      const y = getGroundBaseY(item.x, item.z, 0.48 * tScale);
      if (item.mesh) item.mesh.position.y = y;
      dummyObj.position.set(item.x, y, item.z);
      dummyObj.rotation.set(0, item.rotY || 0, 0);
      dummyObj.scale.setScalar(tScale);
      dummyObj.updateMatrix();

      const handle = envModels.addInstance(variantKey, dummyObj.matrix);
      if (!handle) return false;

      if (item.proceduralRoot) item.proceduralRoot.visible = false;
      if (!item.hitProxy) {
        const hit = new THREE.Mesh(shared.treeHitCyl, shared.matHit);
        hit.position.y = 2.3;
        item.mesh.add(hit);
        item.hitProxy = hit;
      }
      item.envHandle = handle;
      item.envVariantKey = variantKey;
      item.hasGlbModel = true;
      syncTreeOverlayRings(item);
      if (chunk) chunk.envHandles.push(handle);
      return true;
    }

    if (item.kind === 'bush' && envModels.hasCategory('bush')) {
      const seed = hash2(Math.round(item.x * 19), Math.round(item.z * 23));
      const variantKey = envModels.pickVariantKey('bush', BUSH_VARIANT_PREFS[item.bushType], seed);
      if (!variantKey) return false;

      const bScale = item.bushScale || 1.0;
      const y = getGroundBaseY(item.x, item.z, 0.45 * bScale);
      const bRotY = item.rotY || 0;
      if (item.mesh) item.mesh.position.y = y;
      dummyObj.position.set(item.x, y, item.z);
      dummyObj.rotation.set(0, bRotY, 0);
      dummyObj.scale.setScalar(bScale);
      dummyObj.updateMatrix();

      const handle = envModels.addInstance(variantKey, dummyObj.matrix);
      if (!handle) return false;

      if (item.proceduralLeaves) item.proceduralLeaves.visible = false;
      if (item.berriesMesh) item.berriesMesh.visible = false;

      // Размещаем 9 компактных гроздей мелких ягод (r≈0.025м) строго на внешней поверхности кроны Bush1/Bush2.glb
      const bm = envModels.getBushMetrics ? envModels.getBushMetrics(variantKey) : null;
      const minY = bm ? bm.minY : -0.15;
      const height = bm ? bm.height : 1.25;
      const rxBase = bm ? bm.rx : 0.68;
      const rzBase = bm ? bm.rz : 0.68;
      const colorHex = BERRY_COLORS[item.bushType] || BERRY_COLORS.strawberry;
      const cosR = Math.cos(bRotY);
      const sinR = Math.sin(bRotY);
      const clusterCount = 9;
      const berryHandles = [];

      for (let k = 0; k < clusterCount; k++) {
        const hSeed = hash2(Math.round(item.x * 31 + k * 17), Math.round(item.z * 37 - k * 13));
        const rSeed = hash2(Math.round(item.x * 43 - k * 11), Math.round(item.z * 29 + k * 23));
        // 35–85% высоты куста, распределено золотым углом вокруг кроны
        const hFrac = 0.38 + (k / (clusterCount - 1)) * 0.42 + (hSeed - 0.5) * 0.05;
        const clampedH = Math.max(0.35, Math.min(0.84, hFrac));
        // Сужение профиля кроны к макушке, чтобы ни одна ягода не висела в воздухе
        const topTaper = clampedH > 0.68 ? 1.0 - (clampedH - 0.68) * 1.15 : 0.88 + (clampedH - 0.35) * 0.36;
        const rFrac = (0.65 + rSeed * 0.17) * topTaper;
        const ang = bRotY + k * 2.39996 + seed * 6.28;

        const lx = Math.cos(ang) * rxBase * rFrac * bScale;
        const lz = Math.sin(ang) * rzBase * rFrac * bScale;
        const wx = item.x + lx * cosR + lz * sinR;
        const wz = item.z - lx * sinR + lz * cosR;
        const wy = y + (minY + height * clampedH) * bScale;

        const cScale = (0.9 + rSeed * 0.25) * Math.min(1.15, Math.max(0.88, bScale));
        dummyObj.position.set(wx, wy, wz);
        dummyObj.rotation.set(hSeed * 0.5, ang, rSeed * 0.5);
        dummyObj.scale.setScalar(cScale);
        dummyObj.updateMatrix();

        const bh = addSmallInstance(berryPool, dummyObj.matrix, colorHex);
        if (bh) {
          berryHandles.push(bh);
          if (chunk) chunk.smallHandles.push(bh);
        }
      }

      item.berryHandles = berryHandles;
      item._inRange = true;
      syncBushBerryVisibility(item, true);

      // Прокси для совместимости с main.js (`for (const b of bush.berryMeshes) b.visible = false`)
      let proxyVis = (item.berriesLeft || 0) > 0;
      item.berryMeshes = [
        {
          get visible() {
            return proxyVis;
          },
          set visible(v) {
            proxyVis = !!v;
            if (!proxyVis) {
              for (let i = 0; i < berryHandles.length; i++) {
                setSmallInstanceVisible(berryHandles[i], false);
              }
            } else {
              syncBushBerryVisibility(item, item._inRange !== false);
            }
            flushSmallPools();
          },
        },
      ];

      if (!item.hitProxy) {
        const hit = new THREE.Mesh(shared.bushHitSphere, shared.matHit);
        hit.position.y = 0.55 * bScale;
        item.mesh.add(hit);
        item.hitProxy = hit;
      }
      item.envHandle = handle;
      item.envVariantKey = variantKey;
      item.hasGlbModel = true;
      if (chunk) chunk.envHandles.push(handle);
      return true;
    }

    if (item.kind === 'rock' && envModels.hasCategory('rock')) {
      const seed = hash2(Math.round(item.x * 29), Math.round(item.z * 31));
      const variantKey = envModels.pickVariantKey('rock', ROCK_VARIANT_PREFS[item.rockType], seed);
      if (!variantKey) return false;

      const sz = item.rockSize || 0.45;
      // Нормированный камень (~0.82 м) * (0.58..1.62) => ~0.48..1.33 м (без огромных чёрных глыб)
      const rScale = 0.58 + Math.max(0, sz - 0.34) * 3.45;
      const y = getGroundBaseY(item.x, item.z, 0.42 * rScale);
      if (item.mesh) item.mesh.position.y = y;
      dummyObj.position.set(item.x, y, item.z);
      dummyObj.rotation.set(0, item.rotY || 0, 0);
      dummyObj.scale.set(rScale * 1.05, rScale * 0.92, rScale);
      dummyObj.updateMatrix();

      const handle = envModels.addInstance(variantKey, dummyObj.matrix, {
        tintHex: ROCK_TINTS[item.rockType] || 0xffffff,
      });
      if (!handle) return false;

      if (item.proceduralMesh) item.proceduralMesh.visible = false;
      if (!item.hitProxy) {
        const hit = new THREE.Mesh(shared.rockHitSphere, shared.matHit);
        hit.scale.setScalar(Math.max(0.65, rScale * 0.72));
        hit.position.y = 0.45 * rScale;
        item.mesh.add(hit);
        item.hitProxy = hit;
      }
      item.envHandle = handle;
      item.envVariantKey = variantKey;
      item.hasGlbModel = true;
      if (chunk) chunk.envHandles.push(handle);
      return true;
    }

    return false;
  }

  function applyChunkEnvProps(chunk) {
    if (!envModels || !chunk) return;

    // 1. Поваленные брёвна и старые кострища в POI
    for (let i = 0; i < chunk.poiEnvEntries.length; i++) {
      const entry = chunk.poiEnvEntries[i];
      if (entry.applied) continue;

      if (entry.type === 'fallen_log' && envModels.hasVariant('Trunk')) {
        const logY = getGroundBaseY(entry.x, entry.z, 0.9);
        dummyObj.position.set(entry.x, logY, entry.z);
        // Trunk.glb вытянут вдоль локальной оси Z, а коллайдеры fallen_log идут вдоль локальной X
        dummyObj.rotation.set(0, (entry.rotY || 0) + Math.PI / 2, 0);
        dummyObj.scale.set(1.25, 1.25, 1.9);
        dummyObj.updateMatrix();

        const trunkHandle = envModels.addInstance('Trunk', dummyObj.matrix);
        if (trunkHandle) {
          entry.handles.push(trunkHandle);
          chunk.envHandles.push(trunkHandle);
          if (entry.proceduralGroup) entry.proceduralGroup.visible = false;

          if (envModels.hasVariant('Snag')) {
            const cos = Math.cos(entry.rotY || 0);
            const sin = Math.sin(entry.rotY || 0);
            const sx = entry.x + -3.7 * cos;
            const sz = entry.z - -3.7 * sin;
            dummyObj.position.set(sx, getGroundBaseY(sx, sz, 0.55), sz);
            dummyObj.rotation.set(0, entry.rotY || 0, 0);
            dummyObj.scale.setScalar(0.75);
            dummyObj.updateMatrix();
            const snagHandle = envModels.addInstance('Snag', dummyObj.matrix);
            if (snagHandle) {
              entry.handles.push(snagHandle);
              chunk.envHandles.push(snagHandle);
            }
          }
          entry.applied = true;
        }
      } else if (entry.type === 'old_camp' && envModels.hasVariant('Campfire')) {
        const campY = getGroundBaseY(entry.x, entry.z, 0.5);
        dummyObj.position.set(entry.x, campY, entry.z);
        dummyObj.rotation.set(0, entry.rotY || 0, 0);
        dummyObj.scale.setScalar(1.0);
        dummyObj.updateMatrix();
        const fireHandle = envModels.addInstance('Campfire', dummyObj.matrix);
        if (fireHandle) {
          entry.handles.push(fireHandle);
          chunk.envHandles.push(fireHandle);
          if (entry.proceduralGroup) entry.proceduralGroup.visible = false;
          entry.applied = true;
        }
      }
    }

    // 2. Лесной валежник и коряги (Snag.glb / Trunk.glb)
    for (let i = 0; i < chunk.ambientDeadwood.length; i++) {
      const dw = chunk.ambientDeadwood[i];
      if (dw.handle) continue;
      const vKey = dw.kind === 'trunk' ? 'Trunk' : 'Snag';
      if (!envModels.hasVariant(vKey)) continue;

      const dwY = getGroundBaseY(dw.x, dw.z, (dw.kind === 'trunk' ? 0.75 : 0.6) * (dw.scale || 1));
      dummyObj.position.set(dw.x, dwY, dw.z);
      dummyObj.rotation.set(0, dw.rotY, 0);
      dummyObj.scale.setScalar(dw.scale);
      dummyObj.updateMatrix();

      const h = envModels.addInstance(vKey, dummyObj.matrix);
      if (h) {
        dw.handle = h;
        chunk.envHandles.push(h);
      }
    }
  }

  function applyGlbToItem(item) {
    if (item.envHandle || !glbAssets || item.hasGlbModel) return;

    if (item.kind === 'tree' && glbAssets.has(item.treeType)) {
      const keepNest = item.birdNest ? item.birdNest.mesh : null;
      for (let i = item.mesh.children.length - 1; i >= 0; i--) {
        const ch = item.mesh.children[i];
        if (keepNest && ch === keepNest) continue;
        item.mesh.remove(ch);
      }
      const inst = glbAssets.instantiate(item.treeType);
      if (inst) {
        item.mesh.add(inst.scene);
        item.hasGlbModel = true;
      }
      return;
    }

    if (item.kind === 'rock') {
      const hasSpecific = glbAssets.has(`rock_${item.rockType}`);
      const key = hasSpecific ? `rock_${item.rockType}` : glbAssets.has('rock') ? 'rock' : null;
      if (!key) return;
      const rockTints = { flint: 0x565c66, granite: 0xffffff, limestone: 0xebe2cb };
      const inst = glbAssets.instantiate(key, {
        tintHex: hasSpecific ? null : rockTints[item.rockType] || null,
      });
      if (inst) {
        const old = item.mesh;
        const parent = old.parent;
        const y = getHeightAt(item.x, item.z);
        const g = new THREE.Group();
        g.position.set(item.x, y, item.z);
        g.rotation.y = old.rotation.y;
        g.scale.setScalar(Math.max(0.65, item.radius * 1.9));
        g.add(inst.scene);
        g.userData.interactable = item;
        if (parent) {
          parent.remove(old);
          parent.add(g);
        }
        item.mesh = g;
        item.hasGlbModel = true;
      }
    }
  }

  // === СБОРКА ТОЧЕК ИНТЕРЕСА (POI) ===
  function buildPoi(poi, chunk) {
    const y = getHeightAt(poi.x, poi.z);
    const root = new THREE.Group();
    root.position.set(poi.x, y, poi.z);
    root.rotation.y = poi.rotY || 0;
    chunk.group.add(root);

    const addPoiCollider = (lx, lz, radius) => {
      const cos = Math.cos(poi.rotY || 0);
      const sin = Math.sin(poi.rotY || 0);
      const wx = poi.x + lx * cos + lz * sin;
      const wz = poi.z - lx * sin + lz * cos;
      const c = { x: wx, z: wz, radius, ref: root };
      colliders.push(c);
      chunk.colliders.push(c);
    };

    const addLootSpot = (lx, lz, label) => {
      if (!poi.loot || mods.poiLooted.has(poi.id)) return;
      const cos = Math.cos(poi.rotY || 0);
      const sin = Math.sin(poi.rotY || 0);
      const wx = poi.x + lx * cos + lz * sin;
      const wz = poi.z - lx * sin + lz * cos;
      const wy = getHeightAt(wx, wz);

      const g = new THREE.Group();
      g.position.set(wx, wy, wz);

      // Деревянный сундук/ящик с крышкой и тёмными обручами
      const base = new THREE.Mesh(shared.poiCrate, shared.matCampCrate);
      base.position.y = 0.22;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      const lid = new THREE.Mesh(shared.poiCrate, materials.campfireLog);
      lid.scale.set(1.06, 0.34, 1.06);
      lid.position.y = 0.46;
      lid.castShadow = true;
      g.add(lid);

      const band = new THREE.Mesh(shared.poiCrate, shared.matChestMetal);
      band.scale.set(1.08, 0.16, 0.22);
      band.position.y = 0.36;
      g.add(band);

      const ring = new THREE.Mesh(shared.poiRing, shared.matPoiHint);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      g.add(ring);

      const hit = new THREE.Mesh(shared.poiHitSphere, shared.matHit);
      hit.position.y = 0.38;
      g.add(hit);

      mergeGroupByMaterial(g, { skipSet: new Set([hit, ring]), forceCastShadow: false });

      const data = {
        id: poi.id,
        kind: 'poi_loot',
        poiType: poi.type,
        name: label || poi.name,
        desc: poi.desc,
        loot: poi.loot,
        mesh: g,
        x: wx,
        z: wz,
        radius: 0.65,
        chunkKey: chunk.key,
      };
      g.userData.interactable = data;
      chunk.group.add(g);
      interactables.push(data);
      chunk.interactables.push(data);
    };

    if (poi.type === 'ruins') {
      const stoneA = materials.rocks.granite;
      const stoneB = materials.rocks.limestone;

      // Потрескавшийся каменный пол в центре
      const floor = new THREE.Mesh(shared.poiWall, stoneB);
      floor.scale.set(5.4, 0.22, 4.6);
      floor.position.set(-0.4, 0.02, -0.1);
      floor.receiveShadow = true;
      root.add(floor);

      // Ступенчатые полуразрушенные стены с текстурой породы (утоплены в землю)
      const blocks = [
        { x: -3.2, z: -2.0, sx: 2.1, sy: 2.25, sz: 0.68, ry: 0.04, mat: stoneA, moss: true },
        { x: -1.3, z: -2.0, sx: 1.7, sy: 1.45, sz: 0.64, ry: -0.03, mat: stoneB, moss: true },
        { x: 1.8, z: -1.7, sx: 2.2, sy: 1.55, sz: 0.64, ry: -0.09, mat: stoneA, moss: true },
        { x: 3.1, z: -1.6, sx: 1.1, sy: 0.88, sz: 0.62, ry: 0.06, mat: stoneB, moss: false },
        { x: -4.0, z: -0.4, sx: 0.68, sy: 1.85, sz: 2.2, ry: 0.06, mat: stoneA, moss: true },
        { x: -3.9, z: 1.5, sx: 0.64, sy: 0.95, sz: 1.6, ry: -0.05, mat: stoneB, moss: false },
        { x: 2.8, z: 1.2, sx: 0.64, sy: 1.15, sz: 2.0, ry: -0.04, mat: stoneA, moss: true },
      ];
      for (const b of blocks) {
        const m = new THREE.Mesh(shared.poiWall, b.mat);
        m.scale.set(b.sx, b.sy, b.sz);
        m.position.set(b.x, b.sy * 0.5 - 0.22, b.z);
        m.rotation.y = b.ry;
        m.castShadow = true;
        m.receiveShadow = true;
        root.add(m);

        if (b.moss) {
          const moss = new THREE.Mesh(shared.poiWall, shared.matRuinMoss);
          moss.scale.set(b.sx * 0.82, 0.14, b.sz * 1.06);
          moss.position.set(b.x, b.sy - 0.20, b.z);
          moss.rotation.y = b.ry;
          root.add(moss);
        }
        addPoiCollider(b.x, b.z, Math.max(b.sx, b.sz) * 0.36);
      }

      // Сломанная колонна + упавший обломок рядом
      const pillar = new THREE.Mesh(shared.poiPillar, stoneB);
      pillar.scale.set(1.05, 0.85, 1.05);
      pillar.position.set(0.35, 0.85, -1.85);
      pillar.rotation.z = 0.07;
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      root.add(pillar);
      addPoiCollider(0.35, -1.85, 0.5);

      const fallenCol = new THREE.Mesh(shared.poiPillar, stoneB);
      fallenCol.scale.set(0.95, 0.65, 0.95);
      fallenCol.position.set(0.9, 0.26, -0.45);
      fallenCol.rotation.set(0, 0.5, Math.PI / 2);
      fallenCol.castShadow = true;
      fallenCol.receiveShadow = true;
      root.add(fallenCol);

      // Покосившаяся старая балка и осыпавшиеся камни у стен
      const beam = new THREE.Mesh(shared.poiLog, materials.campfireLog);
      beam.scale.set(0.28, 0.58, 0.28);
      beam.position.set(-2.2, 0.85, -1.2);
      beam.rotation.set(0.35, 0.4, 1.05);
      beam.castShadow = true;
      root.add(beam);

      const rubble = [
        [-2.7, -1.2, 0.45],
        [-3.4, 2.5, 0.52],
        [2.3, -1.0, 0.42],
        [3.1, 2.3, 0.48],
        [-0.8, 1.8, 0.36],
      ];
      for (const [rx, rz, rs] of rubble) {
        const st = new THREE.Mesh(templates.rockGeo, stoneA);
        st.position.set(rx, rs * 0.42, rz);
        st.scale.set(rs * 1.25, rs * 0.68, rs);
        st.rotation.set(rx, rz, rx * 0.7);
        st.castShadow = false;
        st.receiveShadow = true;
        root.add(st);
      }

      mergeGroupByMaterial(root, { forceCastShadow: false, forceReceiveShadow: true });
      addLootSpot(-1.0, 0.55, 'Тайник в руинах');
    } 

    else if (poi.type === 'grotto') {
      // Каменный свод и тёмная ниша грота
      const leftWall = new THREE.Mesh(templates.rockGeo, shared.matGrottoRock);
      leftWall.scale.set(2.3, 2.6, 2.8);
      leftWall.position.set(-2.3, 1.4, -0.4);
      leftWall.castShadow = true;
      leftWall.receiveShadow = true;
      root.add(leftWall);

      const rightWall = new THREE.Mesh(templates.rockGeo, shared.matGrottoRock);
      rightWall.scale.set(2.2, 2.4, 2.7);
      rightWall.position.set(2.3, 1.3, -0.3);
      rightWall.castShadow = true;
      rightWall.receiveShadow = true;
      root.add(rightWall);

      const roof = new THREE.Mesh(templates.rockGeo, shared.matGrottoRock);
      roof.scale.set(4.1, 1.5, 3.3);
      roof.position.set(0, 3.1, -0.6);
      roof.castShadow = true;
      roof.receiveShadow = true;
      root.add(roof);

      const back = new THREE.Mesh(templates.rockGeo, shared.matGrottoDark);
      back.scale.set(2.6, 2.2, 1.8);
      back.position.set(0, 1.2, -2.1);
      root.add(back);

      mergeGroupByMaterial(root, { forceCastShadow: false, forceReceiveShadow: true });
      addPoiCollider(-2.3, -0.4, 1.9);
      addPoiCollider(2.3, -0.3, 1.8);
      addPoiCollider(0, -2.1, 2.1);
      addLootSpot(0, 0.9, 'Россыпь в гроте');
    } 

    else if (poi.type === 'fallen_log') {
      const barkMat = materials.bark.pine;
      const proceduralLog = new THREE.Group();
      root.add(proceduralLog);

      // Ствол: толстым концом к пню (-X), тонким в землю (+X)
      const trunk = new THREE.Mesh(shared.poiLog, barkMat);
      trunk.rotation.z = -Math.PI / 2 - 0.026;
      trunk.position.set(0, 0.28, 0);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      proceduralLog.add(trunk);

      const baseCut = new THREE.Mesh(shared.stumpCap, materials.woodCut);
      baseCut.scale.set(1.55, 1, 1.55);
      baseCut.rotation.z = Math.PI / 2 - 0.026;
      baseCut.position.set(-3.1, 0.36, 0);
      proceduralLog.add(baseCut);

      // Сломанный пень с корнями
      const stubX = -3.95;
      const stub = new THREE.Mesh(shared.stumpBody, barkMat);
      stub.scale.set(1.35, 1.55, 1.35);
      stub.position.set(stubX, 0.30, 0.08);
      stub.rotation.z = 0.12;
      stub.castShadow = true;
      stub.receiveShadow = true;
      proceduralLog.add(stub);

      const stubCap = new THREE.Mesh(shared.stumpCap, materials.woodCut);
      stubCap.scale.set(1.32, 1, 1.32);
      stubCap.position.set(stubX - 0.04, 0.63, 0.08);
      stubCap.rotation.z = 0.12;
      proceduralLog.add(stubCap);

      for (let r = 0; r < 4; r++) {
        const a = (r / 4) * Math.PI * 2 + 0.35;
        const rootCone = new THREE.Mesh(shared.poiRoot, barkMat);
        rootCone.position.set(stubX + Math.cos(a) * 0.42, 0.12, 0.08 + Math.sin(a) * 0.42);
        rootCone.rotation.set(Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85);
        rootCone.castShadow = false;
        proceduralLog.add(rootCone);
      }

      // Сучья вдоль ствола
      const branches = [
        { x: -0.9, y: 0.42, z: 0.24, rx: 0.58, rz: -0.82, s: 1.05 },
        { x: 0.4,  y: 0.38, z: -0.22, rx: -0.62, rz: -0.78, s: 0.95 },
        { x: 1.5,  y: 0.34, z: 0.18, rx: 0.48, rz: -0.92, s: 0.82 },
        { x: 2.3,  y: 0.28, z: -0.14, rx: -0.52, rz: -0.98, s: 0.68 },
      ];
      for (const br of branches) {
        const b = new THREE.Mesh(shared.poiBranch, barkMat);
        b.scale.setScalar(br.s);
        b.position.set(br.x, br.y, br.z);
        b.rotation.set(br.rx, 0, br.rz);
        b.castShadow = false;
        proceduralLog.add(b);
      }
      mergeGroupByMaterial(proceduralLog, { forceCastShadow: false, forceReceiveShadow: true });

      chunk.poiEnvEntries.push({
        type: 'fallen_log',
        x: poi.x,
        z: poi.z,
        y,
        rotY: poi.rotY || 0,
        proceduralGroup: proceduralLog,
        handles: [],
        applied: false,
      });

      // Собираемые белые грибы прямо на коре (исчезают после сбора и запоминаются в сейве)
      const mushId = `${poi.id}_mush`;
      if (!mods.removedIds.has(mushId)) {
        const cos = Math.cos(poi.rotY || 0);
        const sin = Math.sin(poi.rotY || 0);
        const lx = -0.35;
        const lz = 0.0;
        const mwx = poi.x + lx * cos + lz * sin;
        const mwz = poi.z - lx * sin + lz * cos;

        const logMush = new THREE.Group();
        logMush.position.set(mwx, y + 0.59, mwz);
        logMush.rotation.y = poi.rotY || 0;
        logMush.scale.setScalar(0.8);
        logMush.add(new THREE.Mesh(shared.mushGeos.porcini, shared.matMushMerged));

        // Невидимая сфера для удобного тапа по грибам
        const mushHit = new THREE.Mesh(shared.poiHitSphere, shared.matHit);
        mushHit.scale.setScalar(0.55);
        mushHit.position.y = 0.2;
        logMush.add(mushHit);

        const mushData = {
          id: mushId,
          kind: 'mushroom',
          mushType: 'porcini',
          name: 'Грибы на валежнике',
          itemName: 'Белый гриб',
          desc: 'Крепкие белые грибы, выросшие на старой коре',
          mesh: logMush,
          x: mwx,
          z: mwz,
          radius: 0.35,
          chunkKey: chunk.key,
        };
        logMush.userData.interactable = mushData;
        chunk.group.add(logMush);
        interactables.push(mushData);
        chunk.interactables.push(mushData);
      }

      // Плотная цепочка коллайдеров на пень и весь ствол без щелей
      addPoiCollider(stubX, 0.08, 0.62);
      addPoiCollider(-2.85, 0, 0.55);
      addPoiCollider(-2.05, 0, 0.52);
      addPoiCollider(-1.25, 0, 0.48);
      addPoiCollider(-0.45, 0, 0.45);
      addPoiCollider(0.35, 0, 0.42);
      addPoiCollider(1.15, 0, 0.38);
      addPoiCollider(1.95, 0, 0.35);
      addPoiCollider(2.70, 0, 0.32);

      addLootSpot(0.4, 1.15, poi.name);
    }

    else if (poi.type === 'old_camp') {
      // Старое кострище из камней (заменяется на Campfire.glb при загрузке envModels)
      const proceduralFirepit = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const st = new THREE.Mesh(templates.rockGeo, materials.rocks.granite);
        st.scale.setScalar(0.18);
        st.position.set(Math.cos(a) * 0.62, 0.1, Math.sin(a) * 0.62);
        proceduralFirepit.add(st);
      }
      mergeGroupByMaterial(proceduralFirepit, { forceCastShadow: false });
      root.add(proceduralFirepit);
      chunk.poiEnvEntries.push({
        type: 'old_camp',
        x: poi.x,
        z: poi.z,
        y,
        rotY: poi.rotY || 0,
        proceduralGroup: proceduralFirepit,
        handles: [],
        applied: false,
      });
      // Бревно-сиденье
      const seat = new THREE.Mesh(shared.poiLog, shared.matMossLog);
      seat.scale.set(0.42, 0.38, 0.42);
      seat.rotation.z = Math.PI / 2;
      seat.position.set(0, 0.2, 1.9);
      seat.castShadow = false;
      root.add(seat);
      addPoiCollider(0, 1.9, 0.6);

      // Покосившийся каркас навеса
      const lean = new THREE.Mesh(shared.poiWall, materials.shelterRoof);
      lean.scale.set(2.4, 0.12, 1.6);
      lean.position.set(-1.8, 0.95, -1.6);
      lean.rotation.set(0.62, 0.25, -0.12);
      lean.castShadow = false;
      root.add(lean);
      addPoiCollider(-1.8, -1.6, 1.1);

      addLootSpot(1.35, -0.8, 'Брошенный ящик лагеря');
    } else if (poi.type === 'ford') {
      // Каменные «ступеньки» и камыш по берегам брода (объединены по материалам: 17 -> 2 dc)
      const fordGroup = new THREE.Group();
      const rx = getRiverCenterX(poi.z);
      const rw = getRiverHalfWidth(poi.z);
      for (let i = -3; i <= 3; i++) {
        const sx = rx + (i / 3) * (rw * 0.88);
        const sz = poi.z + (hash2(i * 13, Math.round(poi.z)) - 0.5) * 4.5;
        const st = new THREE.Mesh(shared.poiStepStone, shared.matRuinStone);
        st.position.set(sx, WATER_LEVEL - 0.02, sz);
        st.scale.set(0.85 + (i % 2) * 0.2, 1, 0.8 + Math.abs(i) * 0.06);
        st.receiveShadow = true;
        fordGroup.add(st);
      }
      for (const side of [-1, 1]) {
        for (let r = -2; r <= 2; r++) {
          const rxPos = rx + side * (rw + 1.4 + (r % 2) * 0.8);
          const rzPos = poi.z + r * 2.4;
          const ry = getHeightAt(rxPos, rzPos);
          const reed = new THREE.Mesh(shared.poiReed, shared.matReed);
          reed.position.set(rxPos, ry + 0.45, rzPos);
          reed.scale.set(1.2, 0.85 + Math.abs(r) * 0.14, 1.2);
          fordGroup.add(reed);
        }
      }
      mergeGroupByMaterial(fordGroup, { forceCastShadow: false, forceReceiveShadow: true });
      chunk.group.add(fordGroup);
    }
  }

  // === СПАВН ИНТЕРАКТИВНЫХ ОБЪЕКТОВ В ЧАНКЕ ===
  function populateChunk(chunk) {
    const { cx, cz, key } = chunk;
    const rng = createChunkRng(cx, cz);
    const x0 = cx * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;
    const centerBiome = getBiomeAt(x0 + CHUNK_SIZE * 0.5, z0 + CHUNK_SIZE * 0.5);
    const localCols = [];

    const tooCloseLocal = (x, z, minD) => {
      const sq = minD * minD;
      for (let i = 0; i < localCols.length; i++) {
        const dx = localCols[i].x - x;
        const dz = localCols[i].z - z;
        if (dx * dx + dz * dz < sq) return true;
      }
      return false;
    };

    const EDGE_LIMIT = HALF_WORLD - 4;
    const inMapBounds = (x, z) => Math.abs(x) <= EDGE_LIMIT && Math.abs(z) <= EDGE_LIMIT;

    // 1. Точки интереса в этом чанке
    const chunkPois = getPoisInChunk(cx, cz);
    for (const poi of chunkPois) {
      buildPoi(poi, chunk);
      localCols.push({ x: poi.x, z: poi.z });
    }

    // 2. Деревья (плотность снижена на ~25% под более крупные и пышные кроны Tree1-4.glb)
    const treeCap = Math.max(4, Math.round(centerBiome.treeTarget * 0.74));
    const treeAttempts = treeCap * 2 + 4;
    let treeIdx = 0;
    for (let i = 0; i < treeAttempts && treeIdx < treeCap; i++) {
      const x = x0 + 2 + rng() * (CHUNK_SIZE - 4);
      const z = z0 + 2 + rng() * (CHUNK_SIZE - 4);
      const type = pickWeighted(getBiomeAt(x, z).treeWeights, rng());
      const scale = 0.82 + rng() * 0.48;
      const rotY = rng() * Math.PI * 2;

      if (!inMapBounds(x, z)) continue;
      if (Math.hypot(x, z) < 5.5) continue;
      if (getPondFactor(x, z) < 11.2) continue;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.08) continue;
      if (isNearPoi(x, z, 1.5)) continue;
      if (tooCloseLocal(x, z, 4.4)) continue;

      const id = `c_${cx}_${cz}_t_${treeIdx++}`;
      localCols.push({ x, z });

      if (mods.felledTrees.has(id)) {
        spawnStump(chunk, x, z, type, scale);
        continue;
      }

      const y = getHeightAt(x, z);
      const group = new THREE.Group();
      group.position.set(x, y, z);
      group.scale.setScalar(scale);
      group.rotation.y = rotY;

      const proceduralRoot = new THREE.Group();
      const trunk = new THREE.Mesh(templates.trunks[type], materials.bark[type]);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      proceduralRoot.add(trunk);

      const crown = new THREE.Mesh(templates.crowns[type], materials.foliage[type]);
      crown.castShadow = true;
      crown.receiveShadow = true;
      proceduralRoot.add(crown);
      if (type === 'apple') {
        proceduralRoot.add(new THREE.Mesh(templates.appleFruits, materials.appleFruit));
      }
      group.add(proceduralRoot);

      const names = { pine: 'Сосна', birch: 'Берёза', apple: 'Дикая яблоня' };
      const savedMod = mods.treeMods.get(id);
      const data = {
        id,
        kind: 'tree',
        treeType: type,
        trunkColor: type === 'birch' ? 0xd9d6cc : type === 'apple' ? 0x5c4332 : 0x543c2c,
        scale,
        rotY,
        name: names[type],
        mesh: group,
        proceduralRoot,
        trunkMesh: trunk,
        x,
        z,
        radius: 0.45 * scale,
        branchesLeft: savedMod ? savedMod.branchesLeft : 4,
        woodLeft: savedMod ? savedMod.woodLeft : 3,
        barkLeft: savedMod ? savedMod.barkLeft : 2,
        leavesLeft: savedMod ? savedMod.leavesLeft : 3,
        fruitsLeft: savedMod ? savedMod.fruitsLeft : type === 'apple' ? 3 : type === 'pine' ? 2 : 0,
        hasNotch: savedMod ? !!savedMod.hasNotch : false,
        checkedUnderBark: savedMod ? !!savedMod.checkedUnderBark : false,
        chunkKey: key,
      };

      if (data.hasNotch) {
        const ring = new THREE.Mesh(shared.notchRing, materials.woodNotch);
        group.add(ring);
        data.notchMesh = ring;
      }
      if (data.barkLeft < 2) {
        const patch = new THREE.Mesh(shared.bareBark, materials.woodBare);
        group.add(patch);
        data.bareBarkMesh = patch;
      }
      syncTreeOverlayRings(data);

      group.userData.interactable = data;
      chunk.group.add(group);
      interactables.push(data);
      chunk.interactables.push(data);

      const col = { x, z, radius: data.radius, ref: data };
      colliders.push(col);
      chunk.colliders.push(col);
      if (!attachEnvToItem(data, chunk)) applyGlbToItem(data);
    }

    // 3. Камни
    const rockPalette = {
      flint: { name: 'Кремень', desc: 'Острые сколы. Идеален для ножа, копья и стрел.' },
      granite: { name: 'Гранит', desc: 'Тяжёлый и прочный. Подойдёт для топора.' },
      limestone: { name: 'Известняк', desc: 'Мягкая порода, легко крошится.' },
    };
    const rockAttempts = centerBiome.rockTarget * 2 + 2;
    let rockIdx = 0;
    for (let i = 0; i < rockAttempts && rockIdx < centerBiome.rockTarget + 1; i++) {
      const x = x0 + 2 + rng() * (CHUNK_SIZE - 4);
      const z = z0 + 2 + rng() * (CHUNK_SIZE - 4);
      const rType = pickWeighted(getBiomeAt(x, z).rockWeights, rng());
      const size = 0.34 + rng() * 0.30;
      const rx = rng(), ry = rng() * 3, rz = rng();

      if (!inMapBounds(x, z)) continue;
      if (Math.hypot(x, z) < 3.5) continue;
      if (getPondFactor(x, z) < 8.3) continue;
      if (tooCloseLocal(x, z, 2.2)) continue;

      const id = `c_${cx}_${cz}_r_${rockIdx++}`;
      if (mods.removedIds.has(id)) continue;

      localCols.push({ x, z });
      const info = rockPalette[rType];
      const y = getHeightAt(x, z);
      const group = new THREE.Group();
      group.position.set(x, y, z);

      const mesh = new THREE.Mesh(templates.rockGeo, materials.rocks[rType]);
      mesh.position.set(0, size * 0.45, 0);
      mesh.scale.set(size * 1.2, size * 0.72, size);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);

      const data = {
        id,
        kind: 'rock',
        rockType: rType,
        rockSize: size,
        rotY: ry,
        name: info.name,
        desc: info.desc,
        mesh: group,
        proceduralMesh: mesh,
        x,
        z,
        radius: size * 0.9,
        inspected: false,
        chunkKey: key,
      };
      group.userData.interactable = data;
      chunk.group.add(group);
      interactables.push(data);
      chunk.interactables.push(data);

      const col = { x, z, radius: data.radius * 0.7, ref: data };
      colliders.push(col);
      chunk.colliders.push(col);
      if (!attachEnvToItem(data, chunk)) applyGlbToItem(data);
    }

    // 4. Ягодные кусты (плотность снижена на ~28% под более крупные кусты Bush1-2.glb)
    const bushCap = Math.max(2, Math.round(centerBiome.bushTarget * 0.72));
    const bushAttempts = bushCap * 2 + 2;
    let bushIdx = 0;
    for (let i = 0; i < bushAttempts && bushIdx < bushCap; i++) {
      const x = x0 + 2 + rng() * (CHUNK_SIZE - 4);
      const z = z0 + 2 + rng() * (CHUNK_SIZE - 4);
      const bType = pickWeighted(getBiomeAt(x, z).bushWeights, rng());
      const bRotY = rng() * Math.PI * 2;
      const bScale = 0.85 + rng() * 0.35;

      if (!inMapBounds(x, z)) continue;
      if (Math.hypot(x, z) < 4.5) continue;
      if (getPondFactor(x, z) < 10.2) continue;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.05) continue;
      if (isNearPoi(x, z, 0.5)) continue;
      if (tooCloseLocal(x, z, 2.4)) continue;

      const id = `c_${cx}_${cz}_b_${bushIdx++}`;
      localCols.push({ x, z });

      const y = getHeightAt(x, z);
      const group = new THREE.Group();
      group.position.set(x, y, z);

      const leaves = new THREE.Mesh(templates.bushLeaves, materials.bush[bType]);
      leaves.castShadow = false;
      leaves.receiveShadow = false;
      group.add(leaves);

      const berries = new THREE.Mesh(templates.bushBerries, materials.berry[bType]);
      group.add(berries);

      const savedBush = mods.bushMods.get(id);
      const isSafe = bType === 'strawberry';
      const berriesLeft = savedBush ? savedBush.berriesLeft : 3;
      if (berriesLeft <= 0) berries.visible = false;

      const data = {
        id,
        kind: 'bush',
        bushType: bType,
        rotY: bRotY,
        bushScale: bScale,
        name: isSafe ? 'Куст земляники' : 'Куст тёмных ягод',
        itemName: isSafe ? 'Земляника' : 'Волчья ягода',
        desc: isSafe ? 'Сладкие красные ягоды' : 'Терпкие фиолетовые ягоды — осторожнее',
        mesh: group,
        proceduralLeaves: leaves,
        berriesMesh: berries,
        berryMeshes: [berries],
        berriesLeft,
        leavesLeft: savedBush ? savedBush.leavesLeft : 2,
        x,
        z,
        radius: 0.5,
        chunkKey: key,
      };
      group.userData.interactable = data;
      chunk.group.add(group);
      interactables.push(data);
      chunk.interactables.push(data);
      attachEnvToItem(data, chunk);
    }

    // 4.5. Лесной валежник и коряги (Snag.glb / Trunk.glb, инстансинг без лишних draw calls)
    const deadwoodTarget =
      centerBiome.id === 'taiga' || centerBiome.id === 'swamp'
        ? 3
        : centerBiome.id === 'birch_grove'
          ? 2
          : 1;
    let dwCount = 0;
    for (let i = 0; i < deadwoodTarget * 3 && dwCount < deadwoodTarget; i++) {
      const x = x0 + 3 + rng() * (CHUNK_SIZE - 6);
      const z = z0 + 3 + rng() * (CHUNK_SIZE - 6);
      if (!inMapBounds(x, z)) continue;
      if (Math.hypot(x, z) < 7.0) continue;
      if (getPondFactor(x, z) < 10.8) continue;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.1) continue;
      if (isNearPoi(x, z, 2.0)) continue;
      if (tooCloseLocal(x, z, 3.2)) continue;

      localCols.push({ x, z });
      const kind = rng() < 0.55 ? 'trunk' : 'snag';
      const dwScale = 0.85 + rng() * 0.3;
      const dwRotY = rng() * Math.PI * 2;
      const y = getHeightAt(x, z);

      chunk.ambientDeadwood.push({
        x,
        z,
        y,
        rotY: dwRotY,
        scale: dwScale,
        kind,
        handle: null,
      });

      const col = { x, z, radius: (kind === 'trunk' ? 0.62 : 0.5) * dwScale, ref: chunk.group };
      colliders.push(col);
      chunk.colliders.push(col);
      dwCount++;
    }

    // 5. Грибы (глобальный InstancedMesh-пул по видам => 0 отдельных Mesh на каждый гриб)
    const mushMeta = {
      porcini: { name: 'Белые грибы', item: 'Белый гриб', desc: 'Крепкий съедобный гриб (вкуснее на костре)' },
      russula: { name: 'Сыроежки', item: 'Сыроежка', desc: 'Сырыми могут скрутить живот — лучше пожарить' },
      amanita: { name: 'Мухоморы', item: 'Мухомор', desc: 'Ядовитый гриб с красной шляпкой' },
    };
    const mushAttempts = centerBiome.mushTarget * 2 + 1;
    let mushIdx = 0;
    for (let i = 0; i < mushAttempts && mushIdx < centerBiome.mushTarget + 1; i++) {
      const x = x0 + 2 + rng() * (CHUNK_SIZE - 4);
      const z = z0 + 2 + rng() * (CHUNK_SIZE - 4);
      const mType = pickWeighted(getBiomeAt(x, z).mushWeights, rng());

      if (!inMapBounds(x, z)) continue;
      if (Math.hypot(x, z) < 4.0) continue;
      if (getPondFactor(x, z) < 10.6) continue;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.04) continue;
      if (tooCloseLocal(x, z, 1.5)) continue;

      const id = `c_${cx}_${cz}_m_${mushIdx++}`;
      if (mods.removedIds.has(id)) continue;

      const meta = mushMeta[mType];
      const y = getHeightAt(x, z);
      const mRotY = rng() * Math.PI * 2;
      const group = new THREE.Group();
      group.position.set(x, y, z);

      const hit = new THREE.Mesh(shared.poiHitSphere, shared.matHit);
      hit.scale.setScalar(0.5);
      hit.position.y = 0.18;
      group.add(hit);

      dummyObj.position.set(x, y, z);
      dummyObj.rotation.set(0, mRotY, 0);
      dummyObj.scale.setScalar(1);
      dummyObj.updateMatrix();
      const smallHandle = addSmallInstance(mushPools[mType] || mushPools.porcini, dummyObj.matrix);
      if (smallHandle) chunk.smallHandles.push(smallHandle);
      else group.add(new THREE.Mesh(shared.mushGeos[mType] || shared.mushGeos.porcini, shared.matMushMerged));

      const data = {
        id,
        kind: 'mushroom',
        mushType: mType,
        name: meta.name,
        itemName: meta.item,
        desc: meta.desc,
        mesh: group,
        smallHandle,
        x,
        z,
        radius: 0.35,
        chunkKey: key,
      };
      group.userData.interactable = data;
      chunk.group.add(group);
      interactables.push(data);
      chunk.interactables.push(data);
    }

    // 6. Лечебные травы (Подорожник и Тысячелистник — глобальный InstancedMesh-пул)
    const herbTarget = centerBiome.id === 'birch_grove' || centerBiome.id === 'river_lake' ? 3 : 2;
    let herbIdx = 0;
    for (let i = 0; i < herbTarget * 3 && herbIdx < herbTarget; i++) {
      const x = x0 + 2 + rng() * (CHUNK_SIZE - 4);
      const z = z0 + 2 + rng() * (CHUNK_SIZE - 4);
      const hType = rng() < 0.55 ? 'plantain' : 'yarrow';

      if (!inMapBounds(x, z)) continue;
      if (Math.hypot(x, z) < 3.5) continue;
      if (getPondFactor(x, z) < 10.2) continue;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.06) continue;
      if (tooCloseLocal(x, z, 1.5)) continue;

      const id = `c_${cx}_${cz}_h_${herbIdx++}`;
      if (mods.removedIds.has(id)) continue;

      const y = getHeightAt(x, z);
      const hRotY = rng() * Math.PI * 2;
      const group = new THREE.Group();
      group.position.set(x, y, z);

      const hit = new THREE.Mesh(shared.poiHitSphere, shared.matHit);
      hit.scale.setScalar(0.5);
      hit.position.y = 0.2;
      group.add(hit);

      dummyObj.position.set(x, y, z);
      dummyObj.rotation.set(0, hRotY, 0);
      dummyObj.scale.setScalar(1);
      dummyObj.updateMatrix();
      const smallHandle = addSmallInstance(
        hType === 'plantain' ? herbPools.plantain : herbPools.yarrow,
        dummyObj.matrix
      );
      if (smallHandle) chunk.smallHandles.push(smallHandle);
      else {
        group.add(
          new THREE.Mesh(
            hType === 'plantain' ? shared.plantainGeo : shared.yarrowGeo,
            shared.matHerbMerged
          )
        );
      }

      const isPl = hType === 'plantain';
      const data = {
        id,
        kind: 'herb',
        herbType: hType,
        name: isPl ? 'Кустик подорожника' : 'Кустик тысячелистника',
        itemName: isPl ? 'Подорожник' : 'Тысячелистник',
        desc: isPl
          ? 'Снимает боль от ушибов и ослабляет кровотечение'
          : 'Сильная кровоостанавливающая трава (основа припарки)',
        mesh: group,
        smallHandle,
        x,
        z,
        radius: 0.35,
        chunkKey: key,
      };
      group.userData.interactable = data;
      chunk.group.add(group);
      interactables.push(data);
      chunk.interactables.push(data);
    }
  }

  // === ЗАГРУЗКА И ВЫГРУЗКА ЧАНКОВ ===
  function loadChunkNow(cx, cz) {
    const key = chunkKey(cx, cz);
    if (loadedChunks.has(key)) return loadedChunks.get(key);

    const terrainMesh = buildChunkTerrain(cx, cz);
    terrainGroup.add(terrainMesh);

    let waterMesh = null;
    if (chunkHasWater(cx, cz)) {
      waterMesh = buildChunkWater(cx, cz);
      if (waterMesh) waterGroup.add(waterMesh);
    }

    const group = new THREE.Group();
    propsGroup.add(group);

    const chunk = {
      cx,
      cz,
      key,
      centerX: (cx + 0.5) * CHUNK_SIZE,
      centerZ: (cz + 0.5) * CHUNK_SIZE,
      terrainMesh,
      waterMesh,
      group,
      interactables: [],
      colliders: [],
      envHandles: [],
      smallHandles: [],
      stumpHandles: [],
      poiEnvEntries: [],
      ambientDeadwood: [],
    };

    populateChunk(chunk);
    applyChunkEnvProps(chunk);
    if (envModels) envModels.flush();
    flushSmallPools();
    loadedChunks.set(key, chunk);
    return chunk;
  }

  function unloadChunk(chunk) {
    // Сохраняем актуальные правки деревьев/кустов перед выгрузкой
    for (const item of chunk.interactables) {
      if (item.kind === 'tree') recordTreeMod(item);
      else if (item.kind === 'bush') recordBushMod(item);

      const idx = interactables.indexOf(item);
      if (idx !== -1) interactables.splice(idx, 1);
    }

    if (envModels && chunk.envHandles.length) {
      for (let i = 0; i < chunk.envHandles.length; i++) {
        envModels.removeInstance(chunk.envHandles[i]);
      }
      chunk.envHandles.length = 0;
      envModels.flush();
    }

    let smallDirty = false;
    if (chunk.smallHandles && chunk.smallHandles.length) {
      for (let i = 0; i < chunk.smallHandles.length; i++) {
        removeSmallInstance(chunk.smallHandles[i]);
      }
      chunk.smallHandles.length = 0;
      smallDirty = true;
    }
    if (chunk.stumpHandles && chunk.stumpHandles.length) {
      for (let i = 0; i < chunk.stumpHandles.length; i++) {
        const hs = chunk.stumpHandles[i].handles;
        for (let k = 0; k < hs.length; k++) removeSmallInstance(hs[k]);
      }
      chunk.stumpHandles.length = 0;
      smallDirty = true;
    }
    if (smallDirty) flushSmallPools();

    for (const c of chunk.colliders) {
      const idx = colliders.indexOf(c);
      if (idx !== -1) colliders.splice(idx, 1);
    }

    terrainGroup.remove(chunk.terrainMesh);
    chunk.terrainMesh.geometry.dispose();

    if (chunk.waterMesh) {
      waterGroup.remove(chunk.waterMesh);
      chunk.waterMesh.geometry.dispose();
    }

    propsGroup.remove(chunk.group);
    disposeOwnedGeometries(chunk.group);
    loadedChunks.delete(chunk.key);
  }

  function preloadAround(px, pz, radiusChunks = 2) {
    const pcx = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, Math.floor(px / CHUNK_SIZE)));
    const pcz = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, Math.floor(pz / CHUNK_SIZE)));
    for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
      const cz = pcz + dz;
      if (cz < MIN_CHUNK || cz > MAX_CHUNK) continue;
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        const cx = pcx + dx;
        if (cx < MIN_CHUNK || cx > MAX_CHUNK) continue;
        loadChunkNow(cx, cz);
      }
    }
  }

  function update(px, pz, viewDist = 85, detailDist = 48) {
    const pcx = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, Math.floor(px / CHUNK_SIZE)));
    const pcz = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, Math.floor(pz / CHUNK_SIZE)));

    // На мобильных держим loadR = 2 (5×5 чанков = 200×200м, покрывает viewDist до 96м и экономит ~50% RAM в Safari)
    const isMobileEnv =
      typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
        (/Macintosh/i.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1));
    const maxLoadR = isMobileEnv ? 2 : 3;
    const loadR = Math.max(2, Math.min(maxLoadR, Math.ceil((viewDist + 12) / CHUNK_SIZE)));
    const unloadR = loadR + 1;

    // 1. Ставим недостающие чанки в очередь
    for (let dz = -loadR; dz <= loadR; dz++) {
      const cz = pcz + dz;
      if (cz < MIN_CHUNK || cz > MAX_CHUNK) continue;
      for (let dx = -loadR; dx <= loadR; dx++) {
        const cx = pcx + dx;
        if (cx < MIN_CHUNK || cx > MAX_CHUNK) continue;
        const key = chunkKey(cx, cz);
        if (!loadedChunks.has(key) && !queuedKeys.has(key)) {
          queuedKeys.add(key);
          loadQueue.push({ cx, cz, key });
        }
      }
    }

    // 2. Грузим до 2 ближайших чанков за тик (без фризов на телефоне)
    if (loadQueue.length > 0) {
      loadQueue.sort((a, b) => {
        const da = (a.cx - pcx) ** 2 + (a.cz - pcz) ** 2;
        const db = (b.cx - pcx) ** 2 + (b.cz - pcz) ** 2;
        return da - db;
      });
      let budget = 2;
      while (budget > 0 && loadQueue.length > 0) {
        const next = loadQueue.shift();
        queuedKeys.delete(next.key);
        if (Math.abs(next.cx - pcx) > loadR || Math.abs(next.cz - pcz) > loadR) continue;
        if (!loadedChunks.has(next.key)) {
          loadChunkNow(next.cx, next.cz);
          budget--;
        }
      }
    }

    // 3. Выгружаем дальние чанки и отсекаем объекты по дальности
    const vSq = viewDist * viewDist;
    const dSq = detailDist * detailDist;
    const bushRockDist = detailDist * 0.82;
    const bushRockSq = bushRockDist * bushRockDist;
    const smallDist = Math.min(28, detailDist * 0.65);
    const smallSq = smallDist * smallDist;
    const hitRangeSq = 22 * 22;
    const chunkCullDist = viewDist + CHUNK_SIZE * 0.35;
    const chunkCullSq = chunkCullDist * chunkCullDist;

    for (const chunk of loadedChunks.values()) {
      if (Math.abs(chunk.cx - pcx) > unloadR || Math.abs(chunk.cz - pcz) > unloadR) {
        unloadChunk(chunk);
        continue;
      }

      const cdx = chunk.centerX - px;
      const cdz = chunk.centerZ - pz;
      const chunkNear = cdx * cdx + cdz * cdz <= chunkCullSq;
      chunk.group.visible = chunkNear;
      chunk.terrainMesh.visible = chunkNear;
      if (chunk.waterMesh) chunk.waterMesh.visible = chunkNear;

      if (!chunkNear) {
        if (envModels && chunk.envHandles.length) {
          for (let i = 0; i < chunk.envHandles.length; i++) {
            envModels.setInstanceVisible(chunk.envHandles[i], false);
          }
        }
        if (chunk.smallHandles && chunk.smallHandles.length) {
          for (let i = 0; i < chunk.smallHandles.length; i++) {
            setSmallInstanceVisible(chunk.smallHandles[i], false);
          }
        }
        if (chunk.stumpHandles && chunk.stumpHandles.length) {
          for (let i = 0; i < chunk.stumpHandles.length; i++) {
            const hs = chunk.stumpHandles[i].handles;
            for (let k = 0; k < hs.length; k++) setSmallInstanceVisible(hs[k], false);
          }
        }
        continue;
      }

      if (chunk.stumpHandles && chunk.stumpHandles.length) {
        for (let i = 0; i < chunk.stumpHandles.length; i++) {
          const st = chunk.stumpHandles[i];
          const dx = st.x - px;
          const dz = st.z - pz;
          const vis = dx * dx + dz * dz <= dSq;
          for (let k = 0; k < st.handles.length; k++) {
            setSmallInstanceVisible(st.handles[k], vis);
          }
        }
      }

      for (let i = 0; i < chunk.interactables.length; i++) {
        const it = chunk.interactables[i];
        if (!it.mesh) continue;
        const dx = it.x - px;
        const dz = it.z - pz;
        const distSq = dx * dx + dz * dz;
        let maxSq = dSq;
        if (it.kind === 'tree' || it.kind === 'poi_loot') {
          maxSq = vSq;
        } else if (it.kind === 'bush') {
          maxSq = bushRockSq;
        } else if (it.kind === 'rock') {
          maxSq = (it.rockSize || 0.45) < 0.5 ? bushRockSq : dSq;
        } else if (it.kind === 'mushroom' || it.kind === 'herb') {
          maxSq = smallSq;
        }
        const vis = distSq <= maxSq;

        if (it.envHandle && envModels) {
          envModels.setInstanceVisible(it.envHandle, vis);
          if (it.berryHandles && it.berryHandles.length) {
            it._inRange = vis;
            syncBushBerryVisibility(it, vis);
          }
          // Держим hitbox-группу активной рядом с игроком (0 draw calls благодаря matHit.visible=false),
          // а деревья с зарубкой/снятой корой — видимыми до detailDist как ориентиры
          const showMarks = it.kind === 'tree' && (it.hasNotch || it.barkLeft < 2);
          it.mesh.visible = vis && (distSq <= hitRangeSq || (showMarks && distSq <= dSq));
        } else if (it.smallHandle) {
          setSmallInstanceVisible(it.smallHandle, vis);
          it.mesh.visible = vis && distSq <= hitRangeSq;
        } else {
          it.mesh.visible = vis;
        }
      }

      if (envModels) {
        for (let i = 0; i < chunk.ambientDeadwood.length; i++) {
          const dw = chunk.ambientDeadwood[i];
          if (!dw.handle) continue;
          const dx = dw.x - px;
          const dz = dw.z - pz;
          envModels.setInstanceVisible(dw.handle, dx * dx + dz * dz <= bushRockSq);
        }
        for (let i = 0; i < chunk.poiEnvEntries.length; i++) {
          const pe = chunk.poiEnvEntries[i];
          if (!pe.handles.length) continue;
          const dx = pe.x - px;
          const dz = pe.z - pz;
          const vis = dx * dx + dz * dz <= vSq;
          for (let k = 0; k < pe.handles.length; k++) {
            envModels.setInstanceVisible(pe.handles[k], vis);
          }
        }
      }
    }

    if (envModels) envModels.flush();
    flushSmallPools();
  }

  // === ЗАПИСЬ ИЗМЕНЕНИЙ ДЛЯ ПЕРСИСТЕНТНОСТИ И СЕЙВОВ ===
  function recordTreeFelled(tree) {
    if (!tree || !tree.id) return;
    if (tree.envHandle && envModels) {
      envModels.removeInstance(tree.envHandle);
      envModels.flush();
      tree.envHandle = null;
    }
    mods.felledTrees.add(tree.id);
    mods.treeMods.delete(tree.id);
    if (tree.chunkKey) {
      const ch = loadedChunks.get(tree.chunkKey);
      if (ch) {
        const idx = ch.interactables.indexOf(tree);
        if (idx !== -1) ch.interactables.splice(idx, 1);
      }
    }
  }

  function recordRemoved(item) {
    if (!item || !item.id) return;
    if (item.envHandle && envModels) {
      envModels.removeInstance(item.envHandle);
      envModels.flush();
      item.envHandle = null;
    }
    if (item.smallHandle) {
      removeSmallInstance(item.smallHandle);
      item.smallHandle = null;
      flushSmallPools();
    }
    if (item.berryHandles && item.berryHandles.length) {
      for (let i = 0; i < item.berryHandles.length; i++) {
        removeSmallInstance(item.berryHandles[i]);
      }
      item.berryHandles.length = 0;
      flushSmallPools();
    }
    if (item.kind === 'poi_loot') mods.poiLooted.add(item.id);
    else if (item.kind === 'rock' || item.kind === 'mushroom' || item.kind === 'herb') mods.removedIds.add(item.id);
    if (item.chunkKey) {
      const ch = loadedChunks.get(item.chunkKey);
      if (ch) {
        const idx = ch.interactables.indexOf(item);
        if (idx !== -1) ch.interactables.splice(idx, 1);
      }
    }
  }

  function recordTreeMod(tree) {
    if (!tree || tree.kind !== 'tree' || !tree.id) return;
    const defFruits = tree.treeType === 'apple' ? 3 : tree.treeType === 'pine' ? 2 : 0;
    const leaves = tree.leavesLeft === undefined ? 3 : tree.leavesLeft;
    const changed =
      tree.hasNotch ||
      tree.checkedUnderBark ||
      tree.branchesLeft !== 3 ||
      tree.woodLeft !== 3 ||
      tree.barkLeft !== 2 ||
      leaves !== 3 ||
      tree.fruitsLeft !== defFruits;

    if (!changed) return;
    mods.treeMods.set(tree.id, {
      id: tree.id,
      hasNotch: !!tree.hasNotch,
      checkedUnderBark: !!tree.checkedUnderBark,
      branchesLeft: tree.branchesLeft,
      woodLeft: tree.woodLeft,
      barkLeft: tree.barkLeft,
      fruitsLeft: tree.fruitsLeft,
      leavesLeft: leaves,
    });
  }

  function recordBushMod(bush) {
    if (!bush || bush.kind !== 'bush' || !bush.id) return;
    if (bush.berryHandles && bush.berryHandles.length) {
      syncBushBerryVisibility(bush, bush._inRange !== false);
      flushSmallPools();
    }
    const leaves = bush.leavesLeft === undefined ? 2 : bush.leavesLeft;
    if (bush.berriesLeft === 3 && leaves === 2) return;
    mods.bushMods.set(bush.id, {
      id: bush.id,
      berriesLeft: bush.berriesLeft,
      leavesLeft: leaves,
    });
  }

  function serializeMods() {
    // Синхронизируем текущие загруженные чанки перед сохранением
    for (const ch of loadedChunks.values()) {
      for (const it of ch.interactables) {
        if (it.kind === 'tree') recordTreeMod(it);
        else if (it.kind === 'bush') recordBushMod(it);
      }
    }
    return {
      felledTrees: [...mods.felledTrees],
      removedIds: [...mods.removedIds],
      poiLooted: [...mods.poiLooted],
      treeMods: [...mods.treeMods.values()],
      bushMods: [...mods.bushMods.values()],
    };
  }

  function restoreMods(data, reloadX = 0, reloadZ = 0) {
    mods.felledTrees.clear();
    mods.removedIds.clear();
    mods.poiLooted.clear();
    mods.treeMods.clear();
    mods.bushMods.clear();

    if (data) {
      for (const id of data.felledTrees || []) mods.felledTrees.add(id);
      for (const id of data.removedIds || data.removedStatics || []) mods.removedIds.add(id);
      for (const id of data.poiLooted || []) mods.poiLooted.add(id);
      for (const m of data.treeMods || []) mods.treeMods.set(m.id, { ...m });
      for (const m of data.bushMods || []) mods.bushMods.set(m.id, { ...m });
    }

    // Полностью перестраиваем активные чанки вокруг сохранённой позиции игрока
    loadQueue.length = 0;
    queuedKeys.clear();
    for (const ch of [...loadedChunks.values()]) {
      unloadChunk(ch);
    }
    preloadAround(reloadX, reloadZ, 2);
  }

  function setWaterMaterial(mat) {
    waterMaterial = mat;
    for (const ch of loadedChunks.values()) {
      if (ch.waterMesh) ch.waterMesh.material = mat;
    }
  }

  function setAssets(assets) {
    glbAssets = assets;
    for (const ch of loadedChunks.values()) {
      for (const it of ch.interactables) applyGlbToItem(it);
    }
  }

  function setEnvModels(mgr) {
    envModels = mgr;
    if (!envModels) return;
    for (const ch of loadedChunks.values()) {
      for (let i = 0; i < ch.interactables.length; i++) {
        attachEnvToItem(ch.interactables[i], ch);
      }
      applyChunkEnvProps(ch);
    }
    envModels.flush();
    flushSmallPools();
  }

  return {
    terrainGroup,
    waterGroup,
    loadedChunks,
    preloadAround,
    update,
    setWaterMaterial,
    setAssets,
    setEnvModels,
    recordTreeFelled,
    recordRemoved,
    recordTreeMod,
    recordBushMod,
    serializeMods,
    restoreMods,
  };
}