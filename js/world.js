import * as THREE from 'three';
import { createPickupVisual } from './models.js';
import { createWorldMaterials } from './textures.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PONDS = [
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

  const pickupRingMat = new THREE.MeshBasicMaterial({
    color: 0xebd79b,
    side: THREE.DoubleSide,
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
    const geo = new THREE.CircleGeometry(10.5 * pond.scale, 36);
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
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.5, 8), mats.bark[type]);
    trunk.position.y = 1.25;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    if (type === 'pine') {
      const layers = [
        { r: 1.55, h: 2.2, y: 2.9 },
        { r: 1.25, h: 2.0, y: 4.1 },
        { r: 0.85, h: 1.7, y: 5.2 },
      ];
      for (const l of layers) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(l.r, l.h, 9), mats.foliage.pine);
        cone.position.y = l.y;
        cone.castShadow = true;
        cone.receiveShadow = true;
        group.add(cone);
      }
    } else {
      const leafMat = mats.foliage[type];
      const mainCrown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.48, 1), leafMat);
      mainCrown.position.y = 3.2;
      mainCrown.scale.set(1.04, 0.92, 1.04);
      mainCrown.castShadow = true;
      mainCrown.receiveShadow = true;
      group.add(mainCrown);

      const topCrown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.02, 1), leafMat);
      topCrown.position.set(0.45, 4.1, 0.25);
      topCrown.castShadow = true;
      group.add(topCrown);

      if (isApple) {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 6), mats.appleFruit);
          fruit.position.set(Math.cos(a) * 1.2, 2.8 + (i % 2) * 0.5, Math.sin(a) * 1.2);
          group.add(fruit);
        }
      }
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
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(size, 1),
      mats.rocks[rockType]
    );
    mesh.position.set(x, y + size * 0.45, z);
    mesh.scale.set(1.2, 0.72, 1.0);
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

  // Ягодные кусты (земляника / волчья ягода)
  function createBerryBush(bushType, x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const leafMat = mats.bush[bushType];
    const base = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), leafMat);
    base.position.y = 0.32;
    base.scale.set(1.25, 0.72, 1.15);
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const side = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), leafMat);
    side.position.set(0.35, 0.24, 0.2);
    side.castShadow = true;
    group.add(side);

    const berryMat = mats.berry[bushType];
    const berryMeshes = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), berryMat);
      b.position.set(Math.cos(a) * 0.45, 0.42 + (i % 2) * 0.14, Math.sin(a) * 0.45);
      group.add(b);
      berryMeshes.push(b);
    }

    const isSafe = bushType === 'strawberry';
    const data = {
      id: `bush_${interactables.length}`,
      kind: 'bush',
      bushType,
      name: isSafe ? 'Куст земляники' : 'Куст тёмных ягод',
      itemName: isSafe ? 'Земляника' : 'Волчья ягода',
      desc: isSafe ? 'Сладкие красные ягоды' : 'Терпкие фиолетовые ягоды — осторожнее',
      mesh: group,
      berryMeshes,
      berriesLeft: 3,
      x,
      z,
      radius: 0.5,
    };

    group.userData.interactable = data;
    scene.add(group);
    interactables.push(data);
  }

  // Грибные полянки (белый гриб, сыроежка, мухомор)
  function createMushroomPatch(mushType, x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const meta = {
      porcini: { name: 'Белые грибы', item: 'Белый гриб', desc: 'Крепкий съедобный гриб (вкуснее на костре)' },
      russula: { name: 'Сыроежки', item: 'Сыроежка', desc: 'Сырыми могут скрутить живот — лучше пожарить' },
      amanita: { name: 'Мухоморы', item: 'Мухомор', desc: 'Ядовитый гриб с красной шляпкой' },
    }[mushType];

    const stemMat = mats.mushStem;
    const capMat = mats.mushCap[mushType];
    const dotMat = mats.mushDot;

    for (let i = 0; i < 3; i++) {
      const m = new THREE.Group();
      const s = 0.75 + i * 0.22;
      m.position.set((i - 1) * 0.28, 0, i % 2 ? 0.18 : -0.14);
      m.scale.setScalar(s);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.22, 6), stemMat);
      stem.position.y = 0.11;
      m.add(stem);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.13, 8), capMat);
      cap.position.y = 0.24;
      cap.castShadow = true;
      m.add(cap);

      if (mushType === 'amanita') {
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.05), dotMat);
        dot.position.set(0.05, 0.28, 0.04);
        m.add(dot);
      }
      group.add(m);
    }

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
  };
}