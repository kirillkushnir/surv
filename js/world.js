import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { createPickupVisual } from './models.js';
import { createWorldMaterials } from './textures.js';
import {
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
  const pickupHitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const digGeo = new THREE.CylinderGeometry(0.45, 0.65, 0.16, 8);
  const notchGeo = new THREE.CylinderGeometry(0.31, 0.33, 0.22, 8);
  const bareBarkGeo = new THREE.CylinderGeometry(0.29, 0.31, 0.45, 8);
  const stumpBodyGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.42, 8);
  const stumpCapGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.04, 8);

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

    const y = getHeightAt(tree.x, tree.z);
    const stumpGroup = new THREE.Group();
    stumpGroup.position.set(tree.x, y, tree.z);
    stumpGroup.scale.setScalar(tree.scale || 1);

    const stumpBody = new THREE.Mesh(
      stumpBodyGeo,
      mats.bark[tree.treeType] || mats.bark.pine
    );
    stumpBody.position.y = 0.21;
    stumpBody.castShadow = true;
    stumpBody.receiveShadow = true;
    stumpGroup.add(stumpBody);

    const cutCap = new THREE.Mesh(stumpCapGeo, mats.woodCut);
    cutCap.position.y = 0.42;
    stumpGroup.add(cutCap);

    const stumpCol = { x: tree.x, z: tree.z, radius: 0.34 * (tree.scale || 1), ref: stumpGroup };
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

    const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 6), mats.flameOuter);
    flameOuter.position.y = 0.5;
    group.add(flameOuter);

    const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.52, 6), mats.flameInner);
    flameInner.position.y = 0.42;
    group.add(flameInner);

    const smokePuffs = [];
    for (let i = 0; i < 3; i++) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), mats.smoke);
      puff.position.set(0, 1.0 + i * 0.45, 0);
      puff.userData.phase = i / 3;
      group.add(puff);
      smokePuffs.push(puff);
    }

    const light = new THREE.PointLight(0xff8c3b, 4.2, 16, 1.6);
    light.position.y = 1.1;
    group.add(light);

    const data = {
      id: `campfire_${Date.now()}_${campfires.length}`,
      kind: 'campfire',
      name: 'Костёр',
      mesh: group,
      proceduralBase,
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
    for (const f of campfires) {
      if (f.fuel > 0) f.fuel = Math.max(0, f.fuel - dt * 0.45);
      const alive = f.fuel > 0;
      f.flameOuter.visible = alive;
      f.flameInner.visible = alive;

      if (alive) {
        const flicker = 0.88 + Math.sin(now * 0.015 + f.x) * 0.14;
        const sizeFactor = Math.max(0.4, f.fuel / 100);
        f.flameOuter.scale.set(sizeFactor, sizeFactor * flicker, sizeFactor);
        f.flameInner.scale.set(sizeFactor, sizeFactor * (1.05 - (flicker - 0.88)), sizeFactor);
        f.light.intensity = (2.6 + sizeFactor * 2.2) * flicker;
      } else {
        f.light.intensity = 0;
      }

      for (const puff of f.smokePuffs) {
        puff.visible = alive;
        if (!alive) continue;
        puff.userData.phase = (puff.userData.phase + dt * 0.45) % 1;
        const p = puff.userData.phase;
        puff.position.y = 0.9 + p * 1.9;
        puff.position.x = Math.sin(p * 6 + f.z) * 0.14;
        puff.scale.setScalar(0.55 + p * 1.1);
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

  function addNotchToTree(tree) {
    if (tree.hasNotch) return;
    tree.hasNotch = true;
    const ring = new THREE.Mesh(notchGeo, mats.woodNotch);
    ring.position.y = 1.25;
    tree.mesh.add(ring);
    chunks.recordTreeMod(tree);
  }

  function stripTreeBark(tree) {
    const patch = new THREE.Mesh(bareBarkGeo, mats.woodBare);
    patch.position.y = 0.85;
    tree.mesh.add(patch);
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
  }

  function updateVisibility(px, pz, viewDist = 80, detailDist = 45) {
    // 1. Стриминг и отсечение чанковых объектов
    chunks.update(px, pz, viewDist, detailDist);

    // 2. Отсечение динамических нечанковых объектов (костры, шалаши, лут, фауна, ловушки)
    const vSq = viewDist * viewDist;
    const dSq = detailDist * detailDist;
    for (let i = 0; i < interactables.length; i++) {
      const it = interactables[i];
      if (!it.mesh || it.chunkKey) continue;
      const dx = it.x - px;
      const dz = it.z - pz;
      const distSq = dx * dx + dz * dz;
      const isLarge =
        it.kind === 'shelter' ||
        it.kind === 'campfire' ||
        it.kind === 'camp_struct' ||
        it.kind === 'animal';
      it.mesh.visible = distSq <= (isLarge ? vSq : dSq);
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