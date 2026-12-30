import * as THREE from 'three';
import { WATER_LEVEL, getHeightAt, getPondFactor } from './world.js';
import { createFlameEffect } from './fireEffect.js';
import { mergeGroupByMaterial } from './meshMerge.js';

// === ПОСТРОЙКИ ЛАГЕРЯ v1.7: НАВЕС, СУШИЛКА, СХРОН, ЧАСТОКОЛ, ВОДОСБОР, ФАКЕЛЬНАЯ СТОЙКА, КОЛЬЯ ===

const MATS = {
  pole: new THREE.MeshStandardMaterial({ color: 0x61442c, roughness: 0.92, flatShading: true }),
  logDark: new THREE.MeshStandardMaterial({ color: 0x4b3523, roughness: 0.94, flatShading: true }),
  spikeTip: new THREE.MeshStandardMaterial({ color: 0xa6875c, roughness: 0.85, flatShading: true }),
  roof: new THREE.MeshStandardMaterial({ color: 0x4d5e37, roughness: 0.92, flatShading: true }),
  hideRoof: new THREE.MeshStandardMaterial({ color: 0x876242, roughness: 0.9, flatShading: true }),
  rope: new THREE.MeshStandardMaterial({ color: 0xc2ab80, roughness: 0.85 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x6f736d, roughness: 0.92, flatShading: true }),
  lid: new THREE.MeshStandardMaterial({ color: 0x6e4f33, roughness: 0.9, flatShading: true }),
  moss: new THREE.MeshStandardMaterial({ color: 0x456333, roughness: 0.95, flatShading: true }),
  basin: new THREE.MeshStandardMaterial({ color: 0x594230, roughness: 0.9, flatShading: true }),
  waterClean: new THREE.MeshStandardMaterial({
    color: 0x4da8bd,
    roughness: 0.16,
    metalness: 0.08,
    transparent: true,
    opacity: 0.84,
  }),
  charred: new THREE.MeshStandardMaterial({ color: 0x26211d, roughness: 0.96, flatShading: true }),
  flameOuter: new THREE.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0.88 }),
  flameInner: new THREE.MeshBasicMaterial({ color: 0xfff0a0 }),
  meatRaw: new THREE.MeshStandardMaterial({ color: 0xb54444, roughness: 0.6 }),
  meatDry: new THREE.MeshStandardMaterial({ color: 0x6b2f21, roughness: 0.85 }),
  fishRaw: new THREE.MeshStandardMaterial({ color: 0x8ea3ad, roughness: 0.45 }),
  fishDry: new THREE.MeshStandardMaterial({ color: 0xa6733c, roughness: 0.75 }),
  hideRaw: new THREE.MeshStandardMaterial({ color: 0x99704c, roughness: 0.9 }),
  hideDry: new THREE.MeshStandardMaterial({ color: 0xc29869, roughness: 0.82 }),
  readyRing: new THREE.MeshBasicMaterial({ color: 0xebd79b, side: THREE.DoubleSide }),
  waterRing: new THREE.MeshBasicMaterial({ color: 0x79d2e6, side: THREE.DoubleSide }),
  hitbox: new THREE.MeshBasicMaterial({ visible: false }),
};

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 7),
  cone: new THREE.ConeGeometry(0.5, 1, 7),
  rock: new THREE.DodecahedronGeometry(0.5, 0),
  ring: new THREE.RingGeometry(0.52, 0.64, 16),
  hitBig: new THREE.CylinderGeometry(0.82, 0.82, 1.4, 8),
  hitMed: new THREE.CylinderGeometry(0.54, 0.54, 0.85, 8),
  hitTorch: new THREE.CylinderGeometry(0.24, 0.28, 1.85, 8),
};

const SMOKER_RECIPES = {
  'Сырое мясо': {
    kind: 'meat',
    dryOutput: 'Вяленое мясо',
    smokeOutput: 'Копчёное мясо',
    dryTime: 165,
    smokeTime: 85,
  },
  'Змеиное мясо': {
    kind: 'meat',
    dryOutput: 'Вяленое мясо',
    smokeOutput: 'Копчёное мясо',
    dryTime: 150,
    smokeTime: 80,
  },
  'Сырая рыба': {
    kind: 'fish',
    dryOutput: 'Вяленая рыба',
    smokeOutput: 'Копчёная рыба',
    dryTime: 150,
    smokeTime: 80,
  },
  'Сырая шкура': {
    kind: 'hide',
    dryOutput: 'Выделанная шкура',
    smokeOutput: 'Выделанная шкура',
    dryTime: 190,
    smokeTime: 105,
  },
};

const STASH_MAX_ITEMS = 36;
const STASH_MAX_TOOLS = 4;
const RAIN_CATCHER_MAX = 6;

const clamp100 = (v) => Math.max(0, Math.min(100, v));

function addMesh(parent, geo, mat, pos, scale, rot = null, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.set(scale[0], scale[1], scale[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

export function createCampSystem(ctx) {
  const {
    scene,
    world,
    state,
    showToast,
    addItem,
    consumeOldestRawFish,
    placeToolIntoBestSlot,
    getTotalResources,
    getResourceCapacity,
    updateInventoryBadge,
    syncPlayerVisuals,
    openActionMenu,
    playerAnim,
    gainSkill,
    getRainIntensity,
  } = ctx;

  const structures = [];

  function worldFromLocal(ox, oz, rotY, lx, lz) {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    return {
      x: ox + lx * c + lz * s,
      z: oz - lx * s + lz * c,
    };
  }

  function registerColliders(struct, localList) {
    struct.colliders = [];
    for (const [lx, lz, radius] of localList) {
      const pt = worldFromLocal(struct.x, struct.z, struct.rotY, lx, lz);
      const col = { x: pt.x, z: pt.z, radius, ref: struct };
      world.colliders.push(col);
      struct.colliders.push(col);
    }
  }

  function removeStructure(struct, refundItems = null) {
    const idx = structures.indexOf(struct);
    if (idx !== -1) structures.splice(idx, 1);

    if (struct.colliders) {
      for (const col of struct.colliders) {
        const cIdx = world.colliders.indexOf(col);
        if (cIdx !== -1) world.colliders.splice(cIdx, 1);
      }
    }
    world.removeInteractable(struct);

    if (refundItems) {
      for (const [name, qty] of refundItems) addItem(name, qty);
    }
    playerAnim.play('gather');
    playerAnim.spawnBurst(struct.x, getHeightAt(struct.x, struct.z) + 0.5, struct.z, 'wood');
  }

  // === 1. НАВЕС ОТ ДОЖДЯ ===
  function buildCanopyMesh() {
    const g = new THREE.Group();
    addMesh(g, GEO.cyl, MATS.pole, [-1.35, 1.15, 1.15], [0.14, 2.3, 0.14]);
    addMesh(g, GEO.cyl, MATS.pole, [1.35, 1.15, 1.15], [0.14, 2.3, 0.14]);
    addMesh(g, GEO.cyl, MATS.pole, [-1.35, 0.92, -1.15], [0.14, 1.85, 0.14]);
    addMesh(g, GEO.cyl, MATS.pole, [1.35, 0.92, -1.15], [0.14, 1.85, 0.14]);

    addMesh(g, GEO.cyl, MATS.pole, [0, 2.22, 1.15], [0.11, 2.9, 0.11], [0, 0, Math.PI / 2]);
    addMesh(g, GEO.cyl, MATS.pole, [0, 1.8, -1.15], [0.11, 2.9, 0.11], [0, 0, Math.PI / 2]);

    addMesh(g, GEO.box, MATS.roof, [0, 2.06, 0], [3.15, 0.12, 2.75], [0.18, 0, 0]);
    addMesh(g, GEO.box, MATS.hideRoof, [0, 2.13, -0.05], [2.45, 0.06, 2.05], [0.18, 0, 0], false, true);

    const hit = new THREE.Mesh(GEO.hitBig, MATS.hitbox);
    hit.position.y = 1.0;
    g.add(hit);
    mergeGroupByMaterial(g, { skipSet: new Set([hit]) });
    return g;
  }

  // === 2. СУШИЛКА / КОПТИЛЬНЯ ===
  function buildSmokerMesh() {
    const g = new THREE.Group();
    for (const side of [-0.95, 0.95]) {
      addMesh(g, GEO.cyl, MATS.pole, [side, 0.85, 0.32], [0.09, 1.85, 0.09], [0.22, 0, 0]);
      addMesh(g, GEO.cyl, MATS.pole, [side, 0.85, -0.32], [0.09, 1.85, 0.09], [-0.22, 0, 0]);
    }
    addMesh(g, GEO.cyl, MATS.pole, [0, 1.62, 0], [0.09, 2.25, 0.09], [0, 0, Math.PI / 2]);
    addMesh(g, GEO.cyl, MATS.pole, [0, 1.15, 0], [0.07, 2.05, 0.07], [0, 0, Math.PI / 2]);
    mergeGroupByMaterial(g, { forceCastShadow: false });

    const slotMeshes = [];
    for (let i = 0; i < 4; i++) {
      const sx = -0.66 + i * 0.44;
      const hang = new THREE.Group();
      hang.position.set(sx, 1.38, 0);
      addMesh(hang, GEO.cyl, MATS.rope, [0, 0.14, 0], [0.025, 0.26, 0.025], null, false, false);
      const itemMesh = addMesh(hang, GEO.box, MATS.meatRaw, [0, -0.1, 0], [0.22, 0.34, 0.09], null, false, false);
      hang.visible = false;
      hang.userData.itemMesh = itemMesh;
      g.add(hang);
      slotMeshes.push(hang);
    }

    const readyRing = new THREE.Mesh(GEO.ring, MATS.readyRing);
    readyRing.rotation.x = -Math.PI / 2;
    readyRing.position.y = 0.05;
    readyRing.visible = false;
    readyRing.raycast = () => {};
    readyRing.userData.noRaycast = true;
    g.add(readyRing);

    const hit = new THREE.Mesh(GEO.hitBig, MATS.hitbox);
    hit.position.y = 0.85;
    g.add(hit);

    g.userData.slotMeshes = slotMeshes;
    g.userData.readyRing = readyRing;
    return g;
  }

  function syncSmokerVisual(s) {
    const { slotMeshes, readyRing } = s.mesh.userData;
    let anyReady = false;
    for (let i = 0; i < slotMeshes.length; i++) {
      const hang = slotMeshes[i];
      const slot = s.slots[i];
      if (!slot) {
        hang.visible = false;
        continue;
      }
      hang.visible = true;
      const itemMesh = hang.userData.itemMesh;
      const done = slot.progress >= 1;
      if (done) anyReady = true;

      if (slot.kind === 'fish') {
        itemMesh.scale.set(0.16, 0.36, 0.07);
        itemMesh.material = done ? MATS.fishDry : MATS.fishRaw;
      } else if (slot.kind === 'hide') {
        itemMesh.scale.set(0.32, 0.42, 0.05);
        itemMesh.material = done ? MATS.hideDry : MATS.hideRaw;
      } else {
        itemMesh.scale.set(0.22, 0.32, 0.1);
        itemMesh.material = done ? MATS.meatDry : MATS.meatRaw;
      }
    }
    readyRing.visible = anyReady;
  }

  // === 3. ПОДЗЕМНЫЙ СХРОН ===
  function buildStashMesh() {
    const g = new THREE.Group();
    addMesh(g, GEO.cyl, MATS.logDark, [0, 0.08, 0], [1.28, 0.16, 1.28], null, false, true);
    addMesh(g, GEO.box, MATS.lid, [0, 0.18, 0], [0.96, 0.09, 0.84]);
    addMesh(g, GEO.box, MATS.pole, [0, 0.24, 0], [0.22, 0.06, 0.08]);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      addMesh(
        g,
        GEO.rock,
        i % 2 === 0 ? MATS.stone : MATS.moss,
        [Math.cos(a) * 0.64, 0.14, Math.sin(a) * 0.64],
        [0.34, 0.22, 0.32],
        [0, a, 0],
        true,
        true
      );
    }

    const hit = new THREE.Mesh(GEO.hitMed, MATS.hitbox);
    hit.position.y = 0.35;
    g.add(hit);
    mergeGroupByMaterial(g, { skipSet: new Set([hit]), forceCastShadow: false });
    return g;
  }

  const isMobileCampEnv =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
      (/Macintosh/i.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1));

  // === 4. СЕКЦИЯ ЧАСТОКОЛА ===
  function buildPalisadeMesh() {
    const g = new THREE.Group();
    for (let i = -2; i <= 2; i++) {
      const lx = i * 0.48;
      const h = 2.05 + (Math.abs(i) % 2) * 0.16;
      addMesh(g, GEO.cyl, MATS.logDark, [lx, h * 0.5 - 0.12, 0], [0.34, h, 0.34]);
      addMesh(g, GEO.cone, MATS.pole, [lx, h + 0.06, 0], [0.34, 0.42, 0.34]);
    }
    addMesh(g, GEO.box, MATS.pole, [0, 1.42, 0.16], [2.42, 0.14, 0.1]);
    addMesh(g, GEO.box, MATS.pole, [0, 0.62, 0.16], [2.42, 0.14, 0.1]);

    const hit = new THREE.Mesh(GEO.hitBig, MATS.hitbox);
    hit.scale.set(1.25, 1.15, 0.55);
    hit.position.y = 1.05;
    g.add(hit);
    mergeGroupByMaterial(g, { skipSet: new Set([hit]), forceCastShadow: !isMobileCampEnv });
    return g;
  }

  // === 5. СБОРЩИК ДОЖДЕВОЙ ВОДЫ (v1.7) ===
  function buildRainCatcherMesh() {
    const g = new THREE.Group();
    for (const [sx, sz] of [[-0.56, -0.56], [0.56, -0.56], [-0.56, 0.56], [0.56, 0.56]]) {
      addMesh(g, GEO.cyl, MATS.pole, [sx, 0.58, sz], [0.09, 1.18, 0.09], null, false, true);
    }
    addMesh(g, GEO.box, MATS.hideRoof, [0, 0.94, -0.34], [1.14, 0.05, 0.7], [0.46, 0, 0], false, true);
    addMesh(g, GEO.box, MATS.hideRoof, [0, 0.94, 0.34], [1.14, 0.05, 0.7], [-0.46, 0, 0], false, true);
    addMesh(g, GEO.box, MATS.hideRoof, [-0.34, 0.94, 0], [0.7, 0.05, 1.14], [0, 0, -0.46], false, true);
    addMesh(g, GEO.box, MATS.hideRoof, [0.34, 0.94, 0], [0.7, 0.05, 1.14], [0, 0, 0.46], false, true);

    addMesh(g, GEO.cyl, MATS.basin, [0, 0.28, 0], [0.76, 0.52, 0.76], null, false, true);
    addMesh(g, GEO.cyl, MATS.rope, [0, 0.34, 0], [0.79, 0.06, 0.79], null, false, false);
    mergeGroupByMaterial(g, { forceCastShadow: false });

    const waterMesh = addMesh(g, GEO.cyl, MATS.waterClean, [0, 0.35, 0], [0.66, 0.06, 0.66], null, false, false);
    waterMesh.visible = false;

    const readyRing = new THREE.Mesh(GEO.ring, MATS.waterRing);
    readyRing.rotation.x = -Math.PI / 2;
    readyRing.position.y = 0.05;
    readyRing.visible = false;
    readyRing.raycast = () => {};
    readyRing.userData.noRaycast = true;
    g.add(readyRing);

    const hit = new THREE.Mesh(GEO.hitMed, MATS.hitbox);
    hit.position.y = 0.52;
    g.add(hit);

    g.userData.waterMesh = waterMesh;
    g.userData.readyRing = readyRing;
    return g;
  }

  function syncRainCatcherVisual(s) {
    const { waterMesh, readyRing } = s.mesh.userData;
    const ratio = Math.max(0, Math.min(1, (s.water || 0) / RAIN_CATCHER_MAX));
    waterMesh.visible = ratio > 0.08;
    if (waterMesh.visible) {
      waterMesh.position.y = 0.14 + ratio * 0.38;
    }
    readyRing.visible = Math.floor(s.water || 0) >= 1;
  }

  // === 6. ФАКЕЛЬНАЯ СТОЙКА (тонкий круглый кол, смоляная обмотка и единый живой огонь) ===
  function buildTorchStandMesh() {
    const g = new THREE.Group();
    addMesh(g, GEO.cyl, MATS.logDark, [0, 0.90, 0], [0.088, 1.84, 0.088], null, false, true);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.25;
      addMesh(
        g,
        GEO.cyl,
        MATS.pole,
        [Math.cos(a) * 0.16, 0.24, Math.sin(a) * 0.16],
        [0.048, 0.56, 0.048],
        [Math.sin(a) * 0.44, 0, -Math.cos(a) * 0.44],
        false,
        true
      );
    }

    addMesh(g, GEO.cyl, MATS.rope, [0, 1.72, 0], [0.108, 0.06, 0.108], null, false, false);
    addMesh(g, GEO.cyl, MATS.charred, [0, 1.84, 0], [0.165, 0.22, 0.165], null, false, false);
    addMesh(g, GEO.cyl, MATS.rope, [0, 1.84, 0], [0.172, 0.035, 0.172], null, false, false);
    mergeGroupByMaterial(g, { forceCastShadow: false });

    const flameFx = createFlameEffect({
      scale: 0.44,
      intensity: 3.6,
      withSmoke: false,
      withEmbers: false,
      withSparks: !isMobileCampEnv,
      withLight: true,
      lightDistance: 14,
      lightDecay: 1.7,
      lightY: 0.65,
    });
    flameFx.group.position.set(0, 1.92, 0);
    flameFx.setVisible(false);
    g.add(flameFx.group);

    // Компактный хитбокс строго по габаритам стойки, чтобы не перехватывать тапы по соседним ловушкам/луту
    const hit = new THREE.Mesh(GEO.hitTorch, MATS.hitbox);
    hit.position.y = 0.94;
    g.add(hit);

    g.userData.flameFx = flameFx;
    g.userData.flameOuter = flameFx.flameOuter;
    g.userData.flameInner = flameFx.flameInner;
    g.userData.light = flameFx.light;
    return g;
  }

  function syncTorchStandVisual(s) {
    const { flameFx } = s.mesh.userData;
    const on = !!(s.lit && (s.fuel || 0) > 0);
    if (flameFx) flameFx.setVisible(on);
  }

  // === 7. ОБОРОНИТЕЛЬНЫЕ КОЛЬЯ / РОГАТКА (v1.7) ===
  function buildSpikesMesh() {
    const g = new THREE.Group();
    addMesh(g, GEO.cyl, MATS.logDark, [0, 0.18, 0], [0.24, 2.25, 0.24], [0, 0, Math.PI / 2], false, true);

    for (let i = -2; i <= 2; i++) {
      const lx = i * 0.44;
      const stake = new THREE.Group();
      stake.position.set(lx, 0.18, 0);
      stake.rotation.x = 0.68;
      addMesh(stake, GEO.cyl, MATS.pole, [0, 0.42, 0], [0.12, 1.18, 0.12], null, false, true);
      addMesh(stake, GEO.cone, MATS.spikeTip, [0, 1.16, 0], [0.13, 0.34, 0.13], null, false, true);
      g.add(stake);

      if (i % 2 === 0) {
        addMesh(g, GEO.cyl, MATS.logDark, [lx, 0.22, -0.24], [0.1, 0.72, 0.1], [-0.55, 0, 0], false, true);
      }
    }

    addMesh(g, GEO.box, MATS.rope, [0, 0.22, 0.04], [2.05, 0.06, 0.14], null, false, false);

    const hit = new THREE.Mesh(GEO.hitBig, MATS.hitbox);
    hit.scale.set(1.15, 0.7, 0.7);
    hit.position.y = 0.55;
    g.add(hit);
    mergeGroupByMaterial(g, { skipSet: new Set([hit]), forceCastShadow: false });
    return g;
  }

  // === СОЗДАНИЕ И РАЗМЕЩЕНИЕ ===
  function getPlacementSpot(kind) {
    const dist =
      kind === 'palisade'
        ? 2.4
        : kind === 'canopy'
          ? 2.9
          : kind === 'spikes'
            ? 2.25
            : kind === 'torch_stand'
              ? 1.9
              : 2.1;
    const x = state.x + Math.sin(state.rotY) * dist;
    const z = state.z + Math.cos(state.rotY) * dist;
    const rotY = state.rotY;
    return { x, z, rotY };
  }

  function validateSpot(kind, spot) {
    if (getPondFactor(spot.x, spot.z) < 9.3 || getHeightAt(spot.x, spot.z) < WATER_LEVEL + 0.08) {
      showToast('Слишком близко к воде — выбери сухое место');
      return false;
    }
    const clearR =
      kind === 'canopy'
        ? 1.55
        : kind === 'palisade'
          ? 1.05
          : kind === 'torch_stand'
            ? 0.65
            : 0.9;
    if (!world.isSpotClear(spot.x, spot.z, clearR)) {
      showToast('Место занято — отойди от деревьев, камней или других построек');
      return false;
    }
    return true;
  }

  function createStructure(kind, x, z, rotY = 0, extra = null) {
    const y = getHeightAt(x, z);
    let mesh;
    let name;
    let radius = 1.0;

    if (kind === 'canopy') {
      mesh = buildCanopyMesh();
      name = 'Навес от дождя';
      radius = 1.7;
    } else if (kind === 'smoker') {
      mesh = buildSmokerMesh();
      name = 'Сушилка / коптильня';
      radius = 1.1;
    } else if (kind === 'stash') {
      mesh = buildStashMesh();
      name = 'Подземный схрон';
      radius = 0.85;
    } else if (kind === 'rain_catcher') {
      mesh = buildRainCatcherMesh();
      name = 'Сборщик дождевой воды';
      radius = 0.85;
    } else if (kind === 'torch_stand') {
      mesh = buildTorchStandMesh();
      name = 'Факельная стойка';
      radius = 0.55;
    } else if (kind === 'spikes') {
      mesh = buildSpikesMesh();
      name = 'Оборонительные колья';
      radius = 1.15;
    } else {
      mesh = buildPalisadeMesh();
      name = 'Частокол';
      radius = 1.25;
    }

    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;

    const data = {
      id: `camp_${kind}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'camp_struct',
      structType: kind,
      name,
      mesh,
      x,
      z,
      rotY,
      radius,
      hp: extra?.hp ?? 100,
      water: kind === 'rain_catcher' ? (extra?.water ?? 0) : null,
      lit: kind === 'torch_stand' ? !!extra?.lit : false,
      fuel: kind === 'torch_stand' ? (extra?.fuel ?? 100) : null,
      slots: kind === 'smoker' ? (Array.isArray(extra?.slots) ? extra.slots.map((s) => ({ ...s })) : []) : null,
      stashItems: kind === 'stash' ? { ...(extra?.stashItems || {}) } : null,
      stashTools: kind === 'stash' ? (Array.isArray(extra?.stashTools) ? extra.stashTools.map((t) => ({ ...t })) : []) : null,
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    structures.push(data);

    if (kind === 'canopy') {
      registerColliders(data, [
        [-1.35, 1.15, 0.22],
        [1.35, 1.15, 0.22],
        [-1.35, -1.15, 0.22],
        [1.35, -1.15, 0.22],
      ]);
    } else if (kind === 'smoker') {
      registerColliders(data, [
        [-0.85, 0, 0.35],
        [0.85, 0, 0.35],
      ]);
      syncSmokerVisual(data);
    } else if (kind === 'palisade') {
      registerColliders(data, [
        [-0.92, 0, 0.48],
        [0, 0, 0.48],
        [0.92, 0, 0.48],
      ]);
    } else if (kind === 'rain_catcher') {
      registerColliders(data, [[0, 0, 0.56]]);
      syncRainCatcherVisual(data);
    } else if (kind === 'torch_stand') {
      registerColliders(data, [[0, 0, 0.28]]);
      syncTorchStandVisual(data);
    } else if (kind === 'spikes') {
      // Тонкие коллайдеры: хищники успевают напороться на острия до полной остановки
      registerColliders(data, [
        [-0.75, 0.12, 0.28],
        [0, 0.12, 0.28],
        [0.75, 0.12, 0.28],
      ]);
    }

    return data;
  }

  // === ВЗАИМОДЕЙСТВИЕ С ПОСТРОЙКАМИ ===
  function isFireNearSmoker(s) {
    return world.campfires.some((f) => f.fuel > 0 && Math.hypot(f.x - s.x, f.z - s.z) <= 4.5);
  }

  function interactWithSmoker(s) {
    const fireOn = isFireNearSmoker(s);
    const rain = getRainIntensity ? getRainIntensity() : 0;
    const sheltered = isUnderCanopy(s.x, s.z);
    const actions = [];

    const readyList = s.slots.filter((sl) => sl.progress >= 1);
    if (readyList.length > 0) {
      actions.push({
        label: `Забрать готовое (${readyList.length})`,
        hint: readyList.map((r) => r.outputItem).slice(0, 2).join(', '),
        accent: true,
        run: () => {
          const takenNames = [];
          s.slots = s.slots.filter((sl) => {
            if (sl.progress >= 1) {
              addItem(sl.outputItem, 1);
              takenNames.push(sl.outputItem);
              return false;
            }
            return true;
          });
          syncSmokerVisual(s);
          playerAnim.play('gather');
          gainSkill('crafting', 0.25);
          showToast(`Забрано с сушилки: ${takenNames.join(', ')}`);
        },
      });
    }

    if (s.slots.length < 4) {
      for (const [itemName, cfg] of Object.entries(SMOKER_RECIPES)) {
        const cnt = itemName === 'Сырая рыба' ? state.rawFish.length : state.inventory[itemName] || 0;
        if (cnt <= 0) continue;
        const outName = fireOn ? cfg.smokeOutput : cfg.dryOutput;
        actions.push({
          label: `Повесить: ${itemName} (${cnt})`,
          hint: fireOn ? `→ ${outName} (быстро от огня)` : `→ ${outName} (сушка)`,
          accent: true,
          run: () => {
            if (itemName === 'Сырая рыба') {
              consumeOldestRawFish();
            } else {
              state.inventory[itemName]--;
            }
            s.slots.push({
              inputItem: itemName,
              outputItem: outName,
              kind: cfg.kind,
              progress: 0,
              smoked: fireOn,
            });
            syncSmokerVisual(s);
            updateInventoryBadge();
            syncPlayerVisuals();
            playerAnim.play('gather');
            showToast(`${itemName} повешено на сушилку (${s.slots.length}/4)`);
          },
        });
      }
    }

    actions.push({
      label: 'Разобрать сушилку',
      hint: '+Ветка ×3',
      staminaCost: 6,
      run: () => {
        for (const sl of s.slots) {
          addItem(sl.progress >= 1 ? sl.outputItem : sl.inputItem, 1);
        }
        removeStructure(s, [['Ветка', 3]]);
        showToast('Сушилка разобрана');
      },
    });

    const pctInfo = s.slots.length
      ? s.slots.map((sl) => `${sl.progress >= 1 ? 'готово' : `${Math.floor(sl.progress * 100)}%`}`).join(' · ')
      : 'пусто (0/4)';
    const modeTxt =
      rain > 0.2 && !sheltered && !fireOn
        ? 'Дождь мешает сушке — разожги костёр или поставь навес'
        : fireOn
          ? 'Копчение от костра (быстро)'
          : 'Естественная сушка';

    openActionMenu(s.name, `${modeTxt} · Слоты: ${pctInfo}`, actions);
  }

  function getStashItemCount(s) {
    return Object.values(s.stashItems || {}).reduce((a, b) => a + Math.max(0, b), 0);
  }

  function openStashDepositMenu(s) {
    const used = getStashItemCount(s);
    const free = Math.max(0, STASH_MAX_ITEMS - used);
    const actions = [];

    const entries = Object.entries(state.inventory).filter(([, c]) => c > 0);
    for (const [name, cnt] of entries) {
      if (free <= 0) break;
      const moveAllCount = Math.min(cnt, free);
      const act = {
        label: `Положить: ${name} (${cnt})`,
        hint: cnt > 1 ? '1 шт · тап' : '1 шт',
        run: () => {
          if (name === 'Сырая рыба') consumeOldestRawFish();
          else state.inventory[name]--;
          s.stashItems[name] = (s.stashItems[name] || 0) + 1;
          updateInventoryBadge();
          syncPlayerVisuals();
          openStashDepositMenu(s);
        },
      };
      if (moveAllCount > 1) {
        act.allLabel = `Всё ×${moveAllCount}`;
        act.runAll = () => {
          const curCnt = state.inventory[name] || 0;
          const curFree = Math.max(0, STASH_MAX_ITEMS - getStashItemCount(s));
          const qty = Math.min(curCnt, curFree);
          if (qty <= 0) return;
          if (name === 'Сырая рыба') {
            for (let k = 0; k < qty; k++) consumeOldestRawFish();
          } else {
            state.inventory[name] = Math.max(0, curCnt - qty);
          }
          s.stashItems[name] = (s.stashItems[name] || 0) + qty;
          updateInventoryBadge();
          syncPlayerVisuals();
          openStashDepositMenu(s);
        };
      }
      actions.push(act);
    }

    if (s.stashTools.length < STASH_MAX_TOOLS) {
      for (const tool of state.tools) {
        if (tool.toolType === 'torch' && tool.lit) continue;
        actions.push({
          label: `Убрать инструмент: ${tool.name}`,
          hint: `кач. ${tool.quality}%`,
          run: () => {
            state.tools = state.tools.filter((t) => t.uid !== tool.uid);
            s.stashTools.push({ ...tool, slot: 'stash' });
            updateInventoryBadge();
            syncPlayerVisuals();
            openStashDepositMenu(s);
          },
        });
      }
    }

    actions.push({
      label: '← Назад к схрону',
      hint: `${used}/${STASH_MAX_ITEMS}`,
      run: () => interactWithStash(s),
    });

    openActionMenu('Положить в схрон', `Занято: ${used}/${STASH_MAX_ITEMS} · Инструменты: ${s.stashTools.length}/${STASH_MAX_TOOLS}`, actions);
  }

  function openStashWithdrawMenu(s) {
    const actions = [];

    for (const [name, cnt] of Object.entries(s.stashItems || {})) {
      if (cnt <= 0) continue;
      const act = {
        label: `Забрать: ${name} ×${cnt}`,
        hint: cnt > 1 ? '1 шт · тап' : '1 шт',
        accent: true,
        run: () => {
          if (getTotalResources() >= getResourceCapacity()) {
            return showToast('В руках и рюкзаке нет места');
          }
          s.stashItems[name]--;
          if (s.stashItems[name] <= 0) delete s.stashItems[name];
          addItem(name, 1);
          openStashWithdrawMenu(s);
        },
      };
      if (cnt > 1) {
        act.allLabel = 'Всё';
        act.runAll = () => {
          const freeCap = Math.max(0, getResourceCapacity() - getTotalResources());
          if (freeCap <= 0) {
            return showToast('В руках и рюкзаке нет места');
          }
          const avail = s.stashItems[name] || 0;
          const qty = Math.min(avail, freeCap);
          if (qty <= 0) return;
          s.stashItems[name] = avail - qty;
          if (s.stashItems[name] <= 0) delete s.stashItems[name];
          addItem(name, qty);
          openStashWithdrawMenu(s);
        };
      }
      actions.push(act);
    }

    for (let i = 0; i < s.stashTools.length; i++) {
      const tool = s.stashTools[i];
      actions.push({
        label: `Забрать: ${tool.name}`,
        hint: `кач. ${tool.quality}%`,
        accent: true,
        run: () => {
          const ok = placeToolIntoBestSlot({ ...tool }, false);
          if (ok) {
            s.stashTools.splice(i, 1);
            openStashWithdrawMenu(s);
          }
        },
      });
    }

    actions.push({
      label: '← Назад к схрону',
      hint: 'закрыть список',
      run: () => interactWithStash(s),
    });

    openActionMenu('Забрать из схрона', 'Прохладный тайник сохраняет припасы в безопасности', actions);
  }

  function interactWithStash(s) {
    const used = getStashItemCount(s);
    const tCount = s.stashTools.length;
    const actions = [
      {
        label: 'Положить вещи в схрон',
        hint: `мест: ${STASH_MAX_ITEMS - used}`,
        accent: true,
        run: () => openStashDepositMenu(s),
      },
    ];
    if (used > 0 || tCount > 0) {
      actions.push({
        label: 'Забрать вещи из схрона',
        hint: `вещей: ${used}, орудий: ${tCount}`,
        accent: true,
        run: () => openStashWithdrawMenu(s),
      });
    }
    actions.push({
      label: 'Разобрать и засыпать схрон',
      hint: used + tCount > 0 ? 'сначала забери вещи' : '+Дрова ×1',
      staminaCost: 6,
      run: () => {
        if (used > 0 || tCount > 0) return showToast('Сначала забери все вещи из схрона');
        removeStructure(s, [['Дрова', 1]]);
        showToast('Схрон разобран и засыпан');
      },
    });
    openActionMenu(
      s.name,
      `Вместимость: ${used}/${STASH_MAX_ITEMS} · Инструменты: ${tCount}/${STASH_MAX_TOOLS}`,
      actions
    );
  }

  function interactWithRainCatcher(s) {
    const avail = Math.floor(s.water || 0);
    const rain = getRainIntensity ? getRainIntensity() : 0;
    const underCanopy = isUnderCanopy(s.x, s.z);
    const vessel = state.tools.find(
      (t) =>
        t.toolType === 'vessel' &&
        t.waterAmount < t.maxWater &&
        (t.waterType !== 'raw' || t.waterAmount === 0)
    );
    const actions = [];

    if (avail >= 1) {
      actions.push({
        label: 'Попить чистой воды',
        hint: `+жажда · ост. ${avail}/${RAIN_CATCHER_MAX}`,
        accent: true,
        run: () => {
          s.water = Math.max(0, s.water - 1);
          state.stats.thirst = clamp100(state.stats.thirst + 38);
          playerAnim.play('drink');
          playerAnim.spawnBurst(s.x, getHeightAt(s.x, s.z) + 0.55, s.z, 'water');
          syncRainCatcherVisual(s);
          showToast(`Чистая дождевая вода (+жажда · осталось ${Math.floor(s.water)}/${RAIN_CATCHER_MAX})`);
        },
      });

      if (vessel) {
        actions.push({
          label: `Наполнить сосуд (${vessel.name})`,
          hint: 'чистая вода без кипячения',
          accent: true,
          run: () => {
            const need = vessel.maxWater - vessel.waterAmount;
            const take = Math.min(avail, need);
            if (take <= 0) return;
            s.water = Math.max(0, s.water - take);
            vessel.waterType = 'clean';
            vessel.waterAmount += take;
            playerAnim.play('gather');
            playerAnim.spawnBurst(s.x, getHeightAt(s.x, s.z) + 0.55, s.z, 'water');
            syncRainCatcherVisual(s);
            syncPlayerVisuals();
            showToast(`«${vessel.name}» наполнен чистой водой (${vessel.waterAmount}/${vessel.maxWater})`);
          },
        });
      }
    }

    actions.push({
      label: 'Разобрать водосбор',
      hint: '+Ветка ×2, Береста ×1',
      staminaCost: 6,
      run: () => {
        removeStructure(s, [['Ветка', 2], ['Береста', 1]]);
        showToast('Сборщик воды разобран');
      },
    });

    const status = underCanopy
      ? `Вода: ${avail}/${RAIN_CATCHER_MAX} · Под навесом дождь не попадает!`
      : rain > 0.12
        ? `Вода: ${avail}/${RAIN_CATCHER_MAX} · Идёт сбор дождевой воды...`
        : `Вода: ${avail}/${RAIN_CATCHER_MAX} · Наполняется сам во время дождя`;

    openActionMenu(s.name, status, actions);
  }

  function interactWithTorchStand(s) {
    const actions = [];
    const fuelPct = Math.round(s.fuel || 0);
    const litHand = state.tools.find(
      (t) => t.toolType === 'torch' && t.lit && (t.slot === 'handL' || t.slot === 'handR')
    );
    const unlitHand = state.tools.find(
      (t) => t.toolType === 'torch' && !t.lit && t.fuel > 0 && (t.slot === 'handL' || t.slot === 'handR')
    );
    const nearFire =
      world.campfires.some((f) => f.fuel > 0 && Math.hypot(f.x - s.x, f.z - s.z) <= 6.5) ||
      structures.some((o) => o !== s && o.structType === 'torch_stand' && o.lit && Math.hypot(o.x - s.x, o.z - s.z) <= 6.5);

    if (!s.lit) {
      if (fuelPct > 0) {
        const freeLight = !!(litHand || nearFire);
        actions.push({
          label: 'Зажечь факельную стойку',
          hint: freeLight ? 'от огня · бесплатно' : 'кремень + береста/шишка',
          accent: true,
          run: () => {
            if (!freeLight) {
              const hasFlint =
                (state.inventory['Кремень'] || 0) > 0 || (state.inventory['Острый скол камня'] || 0) > 0;
              const hasTinder =
                (state.inventory['Береста'] || 0) > 0 || (state.inventory['Сосновая шишка'] || 0) > 0;
              if (!hasFlint || !hasTinder) {
                return showToast('Нужен горящий факел/костёр рядом или кремень + береста/шишка');
              }
              if ((state.inventory['Береста'] || 0) > 0) state.inventory['Береста']--;
              else state.inventory['Сосновая шишка']--;
              updateInventoryBadge();
              syncPlayerVisuals();
            }
            s.lit = true;
            syncTorchStandVisual(s);
            playerAnim.play('build');
            gainSkill('firemaking', 0.25);
            showToast('Факельная стойка горит — свет и защита от волков по периметру!');
          },
        });
      }
    } else {
      if (unlitHand) {
        actions.push({
          label: 'Зажечь свой факел от стойки',
          hint: 'бесплатно',
          accent: true,
          run: () => {
            unlitHand.lit = true;
            syncPlayerVisuals();
            showToast('Ручной факел зажжён от стойки!');
          },
        });
      }
      actions.push({
        label: 'Потушить стойку',
        hint: 'сохранить топливо',
        run: () => {
          s.lit = false;
          syncTorchStandVisual(s);
          showToast('Факельная стойка потушена');
        },
      });
    }

    if (fuelPct < 95) {
      const hasFuel =
        (state.inventory['Дрова'] || 0) > 0 ||
        (state.inventory['Ветка'] || 0) > 0 ||
        (state.inventory['Береста'] || 0) > 0;
      actions.push({
        label: 'Подложить топливо',
        hint: hasFuel ? 'дрова / ветка / береста' : 'нет топлива',
        run: () => {
          if ((state.inventory['Дрова'] || 0) > 0) {
            state.inventory['Дрова']--;
            s.fuel = Math.min(100, (s.fuel || 0) + 65);
          } else if ((state.inventory['Ветка'] || 0) > 0) {
            state.inventory['Ветка']--;
            s.fuel = Math.min(100, (s.fuel || 0) + 35);
          } else if ((state.inventory['Береста'] || 0) > 0) {
            state.inventory['Береста']--;
            s.fuel = Math.min(100, (s.fuel || 0) + 30);
          } else {
            return showToast('Нужны дрова, ветки или береста');
          }
          updateInventoryBadge();
          syncPlayerVisuals();
          showToast(`Топливо стойки: ${Math.round(s.fuel)}%`);
        },
      });
    }

    actions.push({
      label: 'Разобрать стойку',
      hint: '+Ветка ×2',
      staminaCost: 6,
      run: () => {
        removeStructure(s, [['Ветка', 2]]);
        showToast('Факельная стойка разобрана');
      },
    });

    const sub = s.lit
      ? `Горит (${fuelPct}%) · Освещает лагерь и отпугивает хищников`
      : fuelPct > 0
        ? `Потушена (топливо ${fuelPct}%) · Зажги на ночь`
        : 'Прогорела — подложи дрова, ветки или бересту';

    openActionMenu(s.name, sub, actions);
  }

  function interactWithSpikes(s) {
    const hpPct = Math.round(s.hp || 0);
    const actions = [];

    if (hpPct < 95) {
      const hasMat = (state.inventory['Ветка'] || 0) > 0 || (state.inventory['Дрова'] || 0) > 0;
      actions.push({
        label: 'Починить колья',
        hint: hasMat ? 'ветка (+45%) или дрова (+75%)' : 'нужны ветки или дрова',
        accent: true,
        staminaCost: 5,
        run: () => {
          if ((state.inventory['Ветка'] || 0) > 0) {
            state.inventory['Ветка']--;
            s.hp = Math.min(100, s.hp + 45);
          } else if ((state.inventory['Дрова'] || 0) > 0) {
            state.inventory['Дрова']--;
            s.hp = Math.min(100, s.hp + 75);
          } else {
            return showToast('Для починки нужна Ветка или Дрова');
          }
          playerAnim.play('build');
          updateInventoryBadge();
          syncPlayerVisuals();
          showToast(`Колья укреплены (прочность ${Math.round(s.hp)}%)`);
        },
      });
    }

    actions.push({
      label: 'Разобрать колья',
      hint: '+Дрова ×1, Ветка ×2',
      staminaCost: 7,
      run: () => {
        removeStructure(s, [['Дрова', 1], ['Ветка', 2]]);
        showToast('Оборонительные колья разобраны');
      },
    });

    openActionMenu(
      s.name,
      `Прочность: ${hpPct}% · Ранят и отбрасывают волков и кабанов на подходе`,
      actions
    );
  }

  function interactWithStructure(s) {
    if (s.structType === 'smoker') return interactWithSmoker(s);
    if (s.structType === 'stash') return interactWithStash(s);
    if (s.structType === 'rain_catcher') return interactWithRainCatcher(s);
    if (s.structType === 'torch_stand') return interactWithTorchStand(s);
    if (s.structType === 'spikes') return interactWithSpikes(s);

    if (s.structType === 'canopy') {
      openActionMenu(
        s.name,
        'Защищает тебя, костёр и сушилку от дождя и ветра, помогает согреться',
        [
          {
            label: 'Переждать непогоду под навесом',
            hint: '+30 мин · сухо и теплее',
            run: () => {
              state.timeMinutes += 30;
              state.wetness = Math.max(0, state.wetness - 25);
              showToast('Ты переждал непогоду под навесом (+30 мин)');
            },
          },
          {
            label: 'Разобрать навес',
            hint: '+Дрова ×2, Ветка ×2',
            staminaCost: 8,
            run: () => {
              removeStructure(s, [['Дрова', 2], ['Ветка', 2]]);
              showToast('Навес разобран');
            },
          },
        ]
      );
      return;
    }

    // Частокол
    openActionMenu(
      s.name,
      `Прочность: ${Math.round(s.hp)}% · Преграда для волков и кабанов`,
      [
        {
          label: 'Разобрать секцию частокола',
          hint: '+Дрова ×2',
          staminaCost: 8,
          run: () => {
            removeStructure(s, [['Дрова', 2]]);
            showToast('Секция частокола разобрана (+Дрова ×2)');
          },
        },
      ]
    );
  }

  function isUnderCanopy(x, z) {
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      if (s.structType === 'canopy' && Math.hypot(s.x - x, s.z - z) <= 2.45) {
        return true;
      }
    }
    return false;
  }

  function update(dt) {
    const rain = getRainIntensity ? getRainIntensity() : 0;
    const now = performance.now();
    const maxTorchLights = isMobileCampEnv ? 1 : 2;
    const maxTorchDistSq = isMobileCampEnv ? 22 * 22 : 28 * 28;
    const litTorchLightSet = new Set();
    const torchCandidates = [];
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      if (s.structType === 'torch_stand' && s.lit && (s.fuel || 0) > 0) {
        const dSq = (s.x - state.x) * (s.x - state.x) + (s.z - state.z) * (s.z - state.z);
        if (dSq < maxTorchDistSq) torchCandidates.push({ s, dSq });
      }
    }
    if (torchCandidates.length > maxTorchLights) {
      torchCandidates.sort((a, b) => a.dSq - b.dSq);
    }
    for (let i = 0; i < Math.min(maxTorchLights, torchCandidates.length); i++) {
      litTorchLightSet.add(torchCandidates[i].s);
    }

    for (let i = structures.length - 1; i >= 0; i--) {
      const s = structures[i];

      // 1. Сушилка / коптильня
      if (s.structType === 'smoker' && s.slots && s.slots.length) {
        const fireOn = isFireNearSmoker(s);
        const sheltered = isUnderCanopy(s.x, s.z);
        if (rain > 0.25 && !sheltered && !fireOn) continue;

        let dirty = false;
        for (const sl of s.slots) {
          if (sl.progress >= 1) continue;
          const cfg = SMOKER_RECIPES[sl.inputItem];
          if (!cfg) continue;

          if (fireOn && !sl.smoked) {
            sl.smoked = true;
            sl.outputItem = cfg.smokeOutput;
          }
          const dur = fireOn ? cfg.smokeTime : cfg.dryTime;
          sl.progress = Math.min(1, sl.progress + dt / dur);
          if (sl.progress >= 1) {
            dirty = true;
            showToast(`На сушилке готово: ${sl.outputItem}!`);
          }
        }
        if (dirty) syncSmokerVisual(s);
        continue;
      }

      // 2. Сборщик дождевой воды
      if (s.structType === 'rain_catcher') {
        if (rain > 0.12 && (s.water || 0) < RAIN_CATCHER_MAX && !isUnderCanopy(s.x, s.z)) {
          const before = Math.floor(s.water || 0);
          s.water = Math.min(RAIN_CATCHER_MAX, (s.water || 0) + dt * rain * 0.11);
          const after = Math.floor(s.water);
          if (after !== before || s.water >= RAIN_CATCHER_MAX) {
            syncRainCatcherVisual(s);
            if (after === RAIN_CATCHER_MAX && before < RAIN_CATCHER_MAX) {
              showToast('Сборщик дождевой воды наполнился до краёв (6/6)!');
            }
          }
        }
        continue;
      }

      // 3. Факельная стойка (лимит до 1 ближайшего PointLight на мобильных ради 60 FPS ночью)
      if (s.structType === 'torch_stand' && s.lit) {
        const sheltered = isUnderCanopy(s.x, s.z);
        const rainDrain = rain > 0.2 && !sheltered ? rain * 0.12 : 0;
        s.fuel = Math.max(0, (s.fuel || 0) - dt * (0.095 + rainDrain));
        if (s.fuel <= 0) {
          s.lit = false;
          syncTorchStandVisual(s);
          showToast('Факельная стойка в лагере прогорела');
          continue;
        }
        const { flameFx } = s.mesh.userData;
        const allowLight = litTorchLightSet.has(s);
        if (flameFx) {
          flameFx.update(dt, now, {
            active: true,
            fuelRatio: Math.max(0.25, (s.fuel || 0) / 100),
            phaseOffset: s.x * 1.9 + s.z * 1.3,
            lightEnabled: allowLight,
          });
        }
        continue;
      }

      // 4. Сломанные хищниками оборонительные колья
      if (s.structType === 'spikes' && s.hp <= 0) {
        removeStructure(s, null);
        showToast('Оборонительные колья сломаны хищником!');
      }
    }
  }

  function serialize() {
    return structures.map((s) => ({
      structType: s.structType,
      x: s.x,
      z: s.z,
      rotY: s.rotY,
      hp: s.hp,
      water: s.water ?? null,
      lit: !!s.lit,
      fuel: s.fuel ?? null,
      slots: s.slots ? s.slots.map((sl) => ({ ...sl })) : null,
      stashItems: s.stashItems ? { ...s.stashItems } : null,
      stashTools: s.stashTools ? s.stashTools.map((t) => ({ ...t })) : null,
    }));
  }

  function restore(list) {
    for (const s of [...structures]) {
      removeStructure(s, null);
    }
    if (!Array.isArray(list)) return;
    for (const item of list) {
      createStructure(item.structType, item.x, item.z, item.rotY || 0, item);
    }
  }

  return {
    structures,
    getPlacementSpot,
    validateSpot,
    createStructure,
    interactWithStructure,
    isUnderCanopy,
    update,
    serialize,
    restore,
  };
}