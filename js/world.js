import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { createPickupVisual } from './models.js';
import { createWorldMaterials } from './textures.js';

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

  // Куст: 2 сферы -> 1 меш, 6 ягод -> 1 меш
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

  // Грибная полянка: 3 ножки -> 1 меш, 3 шляпки -> 1 меш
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

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PONDS = [
  { x: 14, z: 10, scale: 1.0 },
  { x: -52, z: -40, scale: 1.25 },
];

function pondDistFor(x, z, pond) {
  const dx = (x - pond.x) / pond.scale;
  const dz = (z - pond.z) / pond.scale;
  const angle = Math.atan2(dz, dx);
  const wobble = Math.sin(angle * 3) * 1.4 + Math.cos(angle * 2) * 1.1;
  return Math.hypot(dx, dz) + wobble;
}

export function getPondFactor(x, z) {
  return Math.min(pondDistFor(x, z, PONDS[0]), pondDistFor(x, z, PONDS[1]));
}

export function getNearestPondCenter(x, z) {
  const d0 = pondDistFor(x, z, PONDS[0]);
  const d1 = pondDistFor(x, z, PONDS[1]);
  return d0 <= d1 ? PONDS[0] : PONDS[1];
}

export function getHeightAt(x, z) {
  const pondDist = getPondFactor(x, z);
  const hills =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.15 +
    Math.sin(x * 0.12 + z * 0.09) * 0.3;

  if (pondDist < 9.5) {
    const depth = (1 - pondDist / 9.5) * 1.65;
    return hills * 0.2 - depth;
  }
  return hills;
}

export function getSoilAt(x, z) {
  const pondDist = getPondFactor(x, z);
  if (pondDist < 7.2) return { id: 'water', name: 'Вода' };
  if (pondDist < 11.2) return { id: 'sand', name: 'Песчаный берег' };

  const clayNoise = Math.sin(x * 0.065 + 1.5) * Math.sin(z * 0.065 - 0.8);
  if (clayNoise > 0.42) return { id: 'clay', name: 'Глинистая почва' };

  const rockNoise = Math.cos(x * 0.058 - 2.1) * Math.cos(z * 0.055 + 1.4);
  if (rockNoise > 0.46) return { id: 'rocky', name: 'Каменистый грунт' };

  return { id: 'loam', name: 'Чернозём' };
}

export function createWorld(scene) {
  const rng = createRng(202609);
  const WORLD_SIZE = 240;
  const SEGMENTS = 128;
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

  // 1. Большой бесшовный рельеф с PBR-фактурой
  const groundGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEGMENTS, SEGMENTS);
  groundGeo.rotateX(-Math.PI / 2);

  const pos = groundGeo.attributes.position;
  const colors = [];
  const cLoam = new THREE.Color(0x556b42);
  const cClay = new THREE.Color(0x8a6445);
  const cSand = new THREE.Color(0xb8a374);
  const cRocky = new THREE.Color(0x6c7066);
  const cBed = new THREE.Color(0x47594e);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getHeightAt(x, z);
    pos.setY(i, y);

    const soil = getSoilAt(x, z);
    let col = cLoam;
    if (soil.id === 'water') col = cBed;
    else if (soil.id === 'sand') col = cSand;
    else if (soil.id === 'clay') col = cClay;
    else if (soil.id === 'rocky') col = cRocky;

    const shade = 0.94 + Math.sin(x * 0.8 + z * 0.65) * 0.06;
    colors.push(col.r * shade, col.g * shade, col.b * shade);
  }

  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();

  const groundMesh = new THREE.Mesh(groundGeo, mats.ground);
  groundMesh.receiveShadow = true;
  groundMesh.userData.isGround = true;
  scene.add(groundMesh);

  // 2. Два лесных водоёма с PBR-рябью и тенями
  const waterMesh = new THREE.Group();
  for (const pond of PONDS) {
    const geo = new THREE.CircleGeometry(12.6 * pond.scale, 44);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mats.water);
    mesh.position.set(pond.x, -0.32, pond.z);
    mesh.receiveShadow = true;
    mesh.userData.isWater = true;
    waterMesh.add(mesh);
  }
  scene.add(waterMesh);

  const interactables = [];
  const colliders = [];
  const campfires = [];
  const pickups = [];
  const fallingTrees = [];

  function createTree(type, x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const scale = 0.85 + rng() * 0.45;
    group.scale.setScalar(scale);
    group.rotation.y = rng() * Math.PI * 2;

    const isBirch = type === 'birch';
    const isApple = type === 'apple';
    const trunkColor = isBirch ? 0xd9d6cc : isApple ? 0x5c4332 : 0x543c2c;

    const trunk = new THREE.Mesh(tpl.trunks[type], mats.bark[type]);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const crown = new THREE.Mesh(tpl.crowns[type], mats.foliage[type]);
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(crown);

    if (isApple) {
      const fruits = new THREE.Mesh(tpl.appleFruits, mats.appleFruit);
      group.add(fruits);
    }

    const names = { pine: 'Сосна', birch: 'Берёза', apple: 'Дикая яблоня' };
    const data = {
      id: `tree_${interactables.length}`,
      kind: 'tree',
      treeType: type,
      trunkColor,
      scale,
      name: names[type],
      mesh: group,
      trunkMesh: trunk,
      x,
      z,
      radius: 0.45 * scale,
      branchesLeft: 3,
      woodLeft: 3,
      barkLeft: 2,
      fruitsLeft: isApple ? 3 : type === 'pine' ? 2 : 0,
      hasNotch: false,
      checkedUnderBark: false,
    };

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
    colliders.push({ x, z, radius: data.radius, ref: data });
  }

function fellTree(tree, instant = false) {
    const idx = interactables.indexOf(tree);
    if (idx !== -1) interactables.splice(idx, 1);
    const cIdx = colliders.findIndex((c) => c.ref === tree);
    if (cIdx !== -1) colliders.splice(cIdx, 1);

    const y = getHeightAt(tree.x, tree.z);
    const stumpGroup = new THREE.Group();
    stumpGroup.position.set(tree.x, y, tree.z);

    const rTop = 0.28 * tree.scale;
    const rBot = 0.36 * tree.scale;
    const stumpBody = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, 0.42, 8),
      mats.bark[tree.treeType] || mats.bark.pine
    );
    stumpBody.position.y = 0.21;
    stumpBody.castShadow = true;
    stumpBody.receiveShadow = true;
    stumpGroup.add(stumpBody);

    const cutCap = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop * 0.92, rTop * 0.92, 0.04, 8),
      mats.woodCut
    );
    cutCap.position.y = 0.42;
    stumpGroup.add(cutCap);
    scene.add(stumpGroup);

    colliders.push({ x: tree.x, z: tree.z, radius: rBot * 0.9, ref: stumpGroup });

    if (instant) {
      scene.remove(tree.mesh);
    } else {
      fallingTrees.push({
        mesh: tree.mesh,
        baseY: y,
        timer: 0,
        fallDir: Math.random() < 0.5 ? 1 : -1,
      });
    }
  }

  function createRock(rockType, x, z) {
    const y = getHeightAt(x, z);
    const palette = {
      flint: { name: 'Кремень', desc: 'Острые сколы. Идеален для ножа, копья и стрел.' },
      granite: { name: 'Гранит', desc: 'Тяжёлый и прочный. Подойдёт для топора.' },
      limestone: { name: 'Известняк', desc: 'Мягкая порода, легко крошится.' },
    };
    const info = palette[rockType];
    const size = 0.36 + rng() * 0.28;
    const mesh = new THREE.Mesh(tpl.rockGeo, mats.rocks[rockType]);
    mesh.position.set(x, y + size * 0.45, z);
    mesh.scale.set(size * 1.2, size * 0.72, size);
    mesh.rotation.set(rng(), rng() * 3, rng());
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const data = {
      id: `rock_${interactables.length}`,
      kind: 'rock',
      rockType,
      name: info.name,
      desc: info.desc,
      mesh,
      x,
      z,
      radius: size * 0.9,
      inspected: false,
    };
    mesh.userData.interactable = data;
    scene.add(mesh);
    interactables.push(data);
    colliders.push({ x, z, radius: data.radius * 0.7, ref: data });
  }

  function createBerryBush(bushType, x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const leaves = new THREE.Mesh(tpl.bushLeaves, mats.bush[bushType]);
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    group.add(leaves);

    const berries = new THREE.Mesh(tpl.bushBerries, mats.berry[bushType]);
    group.add(berries);

    const isSafe = bushType === 'strawberry';
    const data = {
      id: `bush_${interactables.length}`,
      kind: 'bush',
      bushType,
      name: isSafe ? 'Куст земляники' : 'Куст тёмных ягод',
      itemName: isSafe ? 'Земляника' : 'Волчья ягода',
      desc: isSafe ? 'Сладкие красные ягоды' : 'Терпкие фиолетовые ягоды — осторожнее',
      mesh: group,
      berryMeshes: [berries],
      berriesLeft: 3,
      x,
      z,
      radius: 0.5,
    };

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
  }

  function createMushroomPatch(mushType, x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const meta = {
      porcini: { name: 'Белые грибы', item: 'Белый гриб', desc: 'Крепкий съедобный гриб (вкуснее на костре)' },
      russula: { name: 'Сыроежки', item: 'Сыроежка', desc: 'Сырыми могут скрутить живот — лучше пожарить' },
      amanita: { name: 'Мухоморы', item: 'Мухомор', desc: 'Ядовитый гриб с красной шляпкой' },
    }[mushType];

    group.add(new THREE.Mesh(tpl.mushStems, mats.mushStem));
    group.add(new THREE.Mesh(tpl.mushCaps, mats.mushCap[mushType]));

    const data = {
      id: `mush_${interactables.length}`,
      kind: 'mushroom',
      mushType,
      name: meta.name,
      itemName: meta.item,
      desc: meta.desc,
      mesh: group,
      x,
      z,
      radius: 0.35,
    };
    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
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
      id: `shelter_${interactables.length}`,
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

  // Генерация большого леса
  const treeTypes = ['pine', 'pine', 'birch', 'birch', 'apple'];
  for (let i = 0; i < 250; i++) {
    const x = (rng() - 0.5) * (WORLD_SIZE - 20);
    const z = (rng() - 0.5) * (WORLD_SIZE - 20);
    if (Math.hypot(x, z) < 5.5) continue;
    if (getPondFactor(x, z) < 11.4) continue;
    if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 3.8)) continue;
    createTree(treeTypes[Math.floor(rng() * treeTypes.length)], x, z);
  }

  // Генерация камней
  const rockTypes = ['flint', 'granite', 'limestone'];
  for (let i = 0; i < 115; i++) {
    const x = (rng() - 0.5) * (WORLD_SIZE - 22);
    const z = (rng() - 0.5) * (WORLD_SIZE - 22);
    if (Math.hypot(x, z) < 3.5) continue;
    if (getPondFactor(x, z) < 8.4) continue;
    if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) continue;
    createRock(rockTypes[Math.floor(rng() * rockTypes.length)], x, z);
  }

  // Генерация ягодных кустов
  for (let i = 0; i < 55; i++) {
    const x = (rng() - 0.5) * (WORLD_SIZE - 24);
    const z = (rng() - 0.5) * (WORLD_SIZE - 24);
    if (Math.hypot(x, z) < 4.5) continue;
    if (getPondFactor(x, z) < 10.2) continue;
    if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 2.0)) continue;
    createBerryBush(rng() < 0.6 ? 'strawberry' : 'wolfberry', x, z);
  }

  // Генерация грибов
  const mushTypes = ['porcini', 'russula', 'russula', 'amanita'];
  for (let i = 0; i < 65; i++) {
    const x = (rng() - 0.5) * (WORLD_SIZE - 24);
    const z = (rng() - 0.5) * (WORLD_SIZE - 24);
    if (Math.hypot(x, z) < 4.0) continue;
    if (getPondFactor(x, z) < 10.8) continue;
    if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 1.5)) continue;
    createMushroomPatch(mushTypes[Math.floor(rng() * mushTypes.length)], x, z);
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

    // Невидимая сфера для уверенного тапа пальцем на любом телефоне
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
    scene.remove(p.mesh);
    const i1 = interactables.indexOf(p);
    if (i1 !== -1) interactables.splice(i1, 1);
    const i2 = pickups.indexOf(p);
    if (i2 !== -1) pickups.splice(i2, 1);
  }

  // 3D-костёр
  function createCampfire(x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 1), mats.rocks.granite);
      st.position.set(Math.cos(a) * 0.58, 0.1, Math.sin(a) * 0.58);
      st.castShadow = true;
      group.add(st);
    }

    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.9, 6), mats.campfireLog);
      log.position.y = 0.14;
      log.rotation.z = Math.PI / 2.4;
      log.rotation.y = (i / 3) * Math.PI;
      group.add(log);
    }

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
      id: `campfire_${campfires.length}`,
      kind: 'campfire',
      name: 'Костёр',
      mesh: group,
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
    mats.waterNormal.offset.x = (mats.waterNormal.offset.x + dt * 0.032) % 1;
    mats.waterNormal.offset.y = (mats.waterNormal.offset.y + dt * 0.021) % 1;
  }

  function addNotchToTree(tree) {
    if (tree.hasNotch) return;
    tree.hasNotch = true;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.22, 8), mats.woodNotch);
    ring.position.y = 1.25;
    tree.mesh.add(ring);
  }

  function stripTreeBark(tree) {
    const patch = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.45, 8), mats.woodBare);
    patch.position.y = 0.85;
    tree.mesh.add(patch);
  }

  function addDigSpot(x, z, soilId) {
    const y = getHeightAt(x, z);
    const mat = mats.dig[soilId] || mats.dig.loam;
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.16, 8), mat);
    mound.position.set(x, y + 0.04, z);
    mound.receiveShadow = true;
    scene.add(mound);
  }

function removeInteractable(item) {
    scene.remove(item.mesh);
    const idx = interactables.indexOf(item);
    if (idx !== -1) interactables.splice(idx, 1);
    const cIdx = colliders.findIndex((c) => c.ref === item);
    if (cIdx !== -1) colliders.splice(cIdx, 1);
    const fIdx = campfires.indexOf(item);
    if (fIdx !== -1) campfires.splice(fIdx, 1);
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

    for (const item of interactables) {
      // Деревья (pine / birch / apple)
      if (item.kind === 'tree' && assets.has(item.treeType)) {
        const keepNest = item.birdNest ? item.birdNest.mesh : null;
        for (let i = item.mesh.children.length - 1; i >= 0; i--) {
          const ch = item.mesh.children[i];
          if (keepNest && ch === keepNest) continue;
          item.mesh.remove(ch);
        }
        const inst = assets.instantiate(item.treeType);
        if (inst) {
          item.mesh.add(inst.scene);
          item.hasGlbModel = true;
        }
      }

      // Камни (rock_flint / rock_granite / rock_limestone или общий rock.glb с оттенком породы)
      if (item.kind === 'rock') {
        const hasSpecific = assets.has(`rock_${item.rockType}`);
        const key = hasSpecific ? `rock_${item.rockType}` : assets.has('rock') ? 'rock' : null;
        if (key) {
          const rockTints = { flint: 0x565c66, granite: 0xffffff, limestone: 0xebe2cb };
          const inst = assets.instantiate(key, {
            tintHex: hasSpecific ? null : rockTints[item.rockType] || null,
          });
          if (inst) {
            const old = item.mesh;
            const y = getHeightAt(item.x, item.z);
            const g = new THREE.Group();
            g.position.set(item.x, y, item.z);
            g.rotation.y = old.rotation.y;
            const sc = Math.max(0.65, item.radius * 1.9);
            g.scale.setScalar(sc);
            g.add(inst.scene);
            g.userData.interactable = item;
            scene.remove(old);
            scene.add(g);
            item.mesh = g;
            item.hasGlbModel = true;
          }
        }
      }
    }
  }

  function updateVisibility(px, pz, viewDist = 80, detailDist = 45) {
    const vSq = viewDist * viewDist;
    const dSq = detailDist * detailDist;
    for (let i = 0; i < interactables.length; i++) {
      const it = interactables[i];
      if (!it.mesh) continue;
      const dx = it.x - px;
      const dz = it.z - pz;
      const distSq = dx * dx + dz * dz;
      const isLarge =
        it.kind === 'tree' ||
        it.kind === 'shelter' ||
        it.kind === 'campfire' ||
        it.kind === 'animal';
      it.mesh.visible = distSq <= (isLarge ? vSq : dSq);
    }
  }

  return {
    WORLD_SIZE,
    groundMesh,
    waterMesh,
    materials: mats,
    interactables,
    colliders,
    campfires,
    pickups,
    getHeightAt,
    getSoilAt,
    getNearestPondCenter,
    createCampfire,
    createShelter,
    createPickup,
    removePickup,
    fellTree,
    updateCampfires,
    updateWater,
    addNotchToTree,
    stripTreeBark,
    addDigSpot,
    removeInteractable,
    isSpotClear,
    applyGlbModels,
    updateVisibility,
  };
}