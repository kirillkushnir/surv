import * as THREE from 'three';
import { WATER_LEVEL, getHeightAt, getPondFactor } from './world.js';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { getOrganicMeatMaterial } from './models.js';

const MATS = {
  rim: new THREE.MeshStandardMaterial({ color: 0x3b2f22, roughness: 0.96 }),
  hole: new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 1.0 }),
  twig: new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.92 }),
  cover: new THREE.MeshStandardMaterial({ color: 0x4b5e30, roughness: 0.92 }),
  dryGrass: new THREE.MeshStandardMaterial({ color: 0x72653b, roughness: 0.94 }),
  broken: new THREE.MeshStandardMaterial({ color: 0x5c4d30, roughness: 0.92 }),
  rope: new THREE.MeshStandardMaterial({ color: 0xc9b484, roughness: 0.85 }),
  boneJaw: new THREE.MeshStandardMaterial({ color: 0xded5be, roughness: 0.72 }),
  ironWood: new THREE.MeshStandardMaterial({ color: 0x423225, roughness: 0.92 }),
  baitBerry: new THREE.MeshStandardMaterial({ color: 0xb83636, roughness: 0.55 }),
  baitMeat: getOrganicMeatMaterial(),
  hitbox: new THREE.MeshBasicMaterial({ visible: false }),
  hareFur: new THREE.MeshStandardMaterial({ color: 0xa69b8a, roughness: 0.92 }),
  hareTail: new THREE.MeshStandardMaterial({ color: 0xebe8e0, roughness: 0.95 }),
  deerFur: new THREE.MeshStandardMaterial({ color: 0x8f623d, roughness: 0.88 }),
  deerBelly: new THREE.MeshStandardMaterial({ color: 0xc9b193, roughness: 0.92 }),
  antler: new THREE.MeshStandardMaterial({ color: 0xd1c4aa, roughness: 0.8 }),
  boarFur: new THREE.MeshStandardMaterial({ color: 0x45372e, roughness: 0.95 }),
  tusk: new THREE.MeshStandardMaterial({ color: 0xe6dec8, roughness: 0.65 }),
  wolfFur: new THREE.MeshStandardMaterial({ color: 0x606569, roughness: 0.9 }),
  wolfLight: new THREE.MeshStandardMaterial({ color: 0x9ea3a6, roughness: 0.92 }),
  eyeDark: new THREE.MeshBasicMaterial({ color: 0x161717 }),
  eyePred: new THREE.MeshBasicMaterial({ color: 0xf2b538 }),
};

function mergeNonIdx(list) {
  const arr = list.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.attributes.normal) ni.computeVertexNormals();
    if (!ni.attributes.uv) {
      ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ni.attributes.position.count * 2), 2));
    }
    g.dispose();
    return ni;
  });
  const out = mergeGeometries(arr, false);
  for (const a of arr) a.dispose();
  return out;
}

// Органический приплюснутый кусок мяса (вместо гранёного рубина)
function buildOrganicBaitGeo() {
  const g = new THREE.SphereGeometry(0.105, 12, 8);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 1.32;
    let y = pos.getY(i) * 0.42;
    let z = pos.getZ(i) * 0.88;
    // Лёгкая природная асимметрия стейка
    const asym = 1.0 + Math.sin(x * 18 + z * 14) * 0.08;
    pos.setXYZ(i, x * asym, y, z * (1.0 + Math.cos(x * 15) * 0.07));
  }
  g.computeVertexNormals();
  return g;
}

// Реалистичная рама-решётка охотничьей ямы из тонких перекрещённых кольев и веток (1 draw call)
function buildPitFrameGeo() {
  const parts = [];
  // 4 невысоких деревянных колышка по углам + перекладины рамки
  const r = 0.56;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const stake = new THREE.CylinderGeometry(0.022, 0.028, 0.22, 5);
    stake.translate(Math.cos(a) * r, 0.07, Math.sin(a) * r);
    parts.push(stake);

    const rail = new THREE.CylinderGeometry(0.018, 0.02, r * 1.48, 5);
    rail.rotateZ(Math.PI / 2);
    rail.rotateY((i / 4) * Math.PI * 2);
    rail.translate(Math.cos((i / 4) * Math.PI * 2 + Math.PI / 2) * (r * 0.68), 0.045, Math.sin((i / 4) * Math.PI * 2 + Math.PI / 2) * (r * 0.68));
    parts.push(rail);
  }
  return mergeNonIdx(parts);
}

// Замаскированное дно из тонких веток и листьев (2 объединённые геометрии -> 2 draw calls)
function buildPitCoverSticksGeo() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const stick = new THREE.CylinderGeometry(0.012, 0.016, 1.08 + (i % 2) * 0.14, 4);
    stick.rotateZ(Math.PI / 2);
    stick.rotateY((i / 6) * Math.PI + 0.18);
    stick.translate((i % 3 - 1) * 0.08, 0.055 + (i % 2) * 0.012, ((i + 1) % 3 - 1) * 0.08);
    parts.push(stick);
  }
  return mergeNonIdx(parts);
}

function buildPitCoverLitterGeo() {
  const parts = [];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996;
    const rad = 0.12 + (i / 14) * 0.42;
    const leaf = new THREE.PlaneGeometry(0.24 + (i % 3) * 0.05, 0.11 + (i % 2) * 0.04);
    leaf.rotateX(-Math.PI / 2 + ((i % 3) - 1) * 0.08);
    leaf.rotateY(a * 1.7);
    leaf.translate(Math.cos(a) * rad, 0.072 + (i % 3) * 0.008, Math.sin(a) * rad);
    parts.push(leaf);
  }
  return mergeNonIdx(parts);
}

const GEO = {
  pitFrame: buildPitFrameGeo(),
  pitCoverSticks: buildPitCoverSticksGeo(),
  pitCoverLitter: buildPitCoverLitterGeo(),
  hole: new THREE.CircleGeometry(0.54, 12),
  bait: buildOrganicBaitGeo(),
  brokenTwig: new THREE.CylinderGeometry(0.016, 0.018, 0.48, 4),
  hitbox: new THREE.CylinderGeometry(0.85, 0.85, 0.52, 8),
  snareRing: new THREE.TorusGeometry(0.26, 0.018, 5, 14),
  jawRing: new THREE.TorusGeometry(0.42, 0.042, 6, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 6, 5),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 5),
  cone: new THREE.ConeGeometry(0.5, 1, 4),
};

const BAIT_CONFIG = {
  'Земляника': { group: 'herb', label: 'Земляника', hint: 'заяц, олень, кабан', mat: MATS.baitBerry },
  'Дикое яблоко': { group: 'herb', label: 'Дикое яблоко', hint: 'олень, кабан, заяц', mat: MATS.baitBerry },
  'Съедобный корень': { group: 'herb', label: 'Корень', hint: 'кабан, заяц, олень', mat: MATS.baitBerry },
  'Сырое мясо': { group: 'pred', label: 'Сырое мясо', hint: 'волк, медведь, кабан', mat: MATS.baitMeat },
  'Испорченная рыба': { group: 'pred', label: 'Тухлая рыба', hint: 'волк, медведь, кабан', mat: MATS.baitMeat },
};

function baitAttracts(baitGroup, animalType, trapType = 'pit') {
  if (!baitGroup) return false;
  if (trapType === 'snare') return baitGroup === 'herb' && animalType === 'hare';
  if (animalType === 'boar') return true;
  if (baitGroup === 'herb') return animalType === 'hare' || animalType === 'deer';
  if (baitGroup === 'pred') {
    return animalType === 'wolf' || (trapType === 'jaw_trap' && animalType === 'bear');
  }
  return false;
}

function resolveAnimalType(caught) {
  if (!caught) return null;
  if (caught.animalType) return caught.animalType;
  const n = (caught.name || '').toLowerCase();
  if (n.includes('олень')) return 'deer';
  if (n.includes('заяц')) return 'hare';
  if (n.includes('кабан')) return 'boar';
  return 'wolf';
}

function addPart(parent, geo, mat, pos, scale, rot = null, castShadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.set(scale[0], scale[1], scale[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = castShadow;
  parent.add(m);
  return m;
}

function buildPreyMesh(animalType) {
  const g = new THREE.Group();

  if (animalType === 'hare') {
    addPart(g, GEO.box, MATS.hareFur, [0, 0.13, -0.04], [0.28, 0.22, 0.42]);
    addPart(g, GEO.box, MATS.hareFur, [0, 0.25, 0.18], [0.2, 0.18, 0.22]);
    for (const s of [-1, 1]) {
      addPart(g, GEO.box, MATS.hareFur, [s * 0.06, 0.43, 0.13], [0.05, 0.24, 0.06], [-0.2, 0, s * 0.08]);
      addPart(g, GEO.box, MATS.eyeDark, [s * 0.09, 0.28, 0.25], [0.03, 0.03, 0.03], null, false);
    }
    addPart(g, GEO.sphere, MATS.hareTail, [0, 0.16, -0.26], [0.14, 0.14, 0.14], null, false);
  } else if (animalType === 'deer') {
    addPart(g, GEO.box, MATS.deerFur, [0, 0.14, -0.08], [0.46, 0.34, 0.82], [-0.22, 0, 0]);
    addPart(g, GEO.box, MATS.deerBelly, [0, 0.12, -0.46], [0.12, 0.12, 0.12], null, false);
    addPart(g, GEO.box, MATS.deerFur, [0, 0.44, 0.24], [0.22, 0.46, 0.24], [0.24, 0, 0]);
    addPart(g, GEO.box, MATS.deerFur, [0, 0.68, 0.38], [0.22, 0.22, 0.38], [0.1, 0, 0]);
    for (const s of [-1, 1]) {
      addPart(g, GEO.box, MATS.deerFur, [s * 0.15, 0.76, 0.24], [0.06, 0.14, 0.08], [-0.2, 0, -s * 0.55], false);
      addPart(g, GEO.box, MATS.eyeDark, [s * 0.11, 0.71, 0.48], [0.035, 0.035, 0.035], null, false);
      addPart(g, GEO.cyl, MATS.antler, [s * 0.14, 0.91, 0.29], [0.04, 0.44, 0.04], [-0.18, 0, -s * 0.45]);
      addPart(g, GEO.cyl, MATS.antler, [s * 0.22, 1.0, 0.36], [0.03, 0.24, 0.03], [0.65, 0, -s * 0.2]);
    }
  } else if (animalType === 'boar') {
    addPart(g, GEO.box, MATS.boarFur, [0, 0.15, -0.06], [0.54, 0.36, 0.78], [-0.14, 0, 0]);
    addPart(g, GEO.box, MATS.boarFur, [0, 0.28, 0.36], [0.4, 0.34, 0.38], [-0.18, 0, 0]);
    addPart(g, GEO.box, MATS.boarFur, [0, 0.24, 0.57], [0.22, 0.16, 0.16], [-0.15, 0, 0]);
    for (const s of [-1, 1]) {
      addPart(g, GEO.cone, MATS.tusk, [s * 0.13, 0.27, 0.56], [0.07, 0.2, 0.07], [0.55, 0, -s * 0.35], false);
      addPart(g, GEO.box, MATS.eyePred, [s * 0.17, 0.37, 0.49], [0.04, 0.04, 0.04], null, false);
    }
  } else {
    addPart(g, GEO.box, MATS.wolfFur, [0, 0.14, -0.08], [0.4, 0.32, 0.76], [-0.18, 0, 0]);
    addPart(g, GEO.box, MATS.wolfLight, [0, 0.22, 0.22], [0.36, 0.24, 0.28], [-0.12, 0, 0]);
    addPart(g, GEO.box, MATS.wolfFur, [0, 0.44, 0.36], [0.3, 0.26, 0.36], [-0.12, 0, 0]);
    addPart(g, GEO.box, MATS.wolfLight, [0, 0.4, 0.56], [0.17, 0.13, 0.2], [-0.1, 0, 0]);
    addPart(g, GEO.box, MATS.wolfFur, [0, 0.16, -0.48], [0.09, 0.1, 0.34], [-0.35, 0, 0], false);
    for (const s of [-1, 1]) {
      addPart(g, GEO.cone, MATS.wolfFur, [s * 0.1, 0.62, 0.29], [0.11, 0.16, 0.11], null, false);
      addPart(g, GEO.box, MATS.eyePred, [s * 0.09, 0.49, 0.52], [0.04, 0.04, 0.04], null, false);
    }
  }

  return g;
}

export function createTrapSystem(ctx) {
  const {
    scene,
    world,
    state,
    showToast,
    addItem,
    gainSkill,
    updateInventoryBadge,
    syncPlayerVisuals,
    openActionMenu,
    playerAnim,
    getAnimals,
    onCaptureAnimal,
    onTrapBigAnimal = null,
  } = ctx;

  const traps = [];

  // === 1. ЯМА-ЛОВУШКА (реалистичная рамка из кольев и веток + подстилка из листьев, без «тарелки») ===
  function buildPitMesh() {
    const g = new THREE.Group();

    const frame = new THREE.Mesh(GEO.pitFrame, MATS.twig);
    frame.receiveShadow = true;
    g.add(frame);

    const hole = new THREE.Mesh(GEO.hole, MATS.hole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.022;
    g.add(hole);

    const coverGroup = new THREE.Group();
    const sticks = new THREE.Mesh(GEO.pitCoverSticks, MATS.twig);
    sticks.receiveShadow = true;
    coverGroup.add(sticks);

    const litter = new THREE.Mesh(GEO.pitCoverLitter, MATS.cover);
    litter.receiveShadow = true;
    coverGroup.add(litter);

    coverGroup.visible = false;
    g.add(coverGroup);

    const baitMesh = new THREE.Mesh(GEO.bait, MATS.baitMeat);
    baitMesh.position.y = 0.105;
    baitMesh.visible = false;
    g.add(baitMesh);

    const caughtGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const br = new THREE.Mesh(GEO.brokenTwig, MATS.broken);
      br.position.set(Math.cos(a) * 0.44, 0.14, Math.sin(a) * 0.44);
      br.rotation.set(0.55, a, 0.65);
      caughtGroup.add(br);
    }
    const preySlot = new THREE.Group();
    preySlot.userData.currentType = null;
    caughtGroup.add(preySlot);
    caughtGroup.visible = false;
    g.add(caughtGroup);

    const hit = new THREE.Mesh(GEO.hitbox, MATS.hitbox);
    hit.position.y = 0.24;
    g.add(hit);

    g.userData.coverGroup = coverGroup;
    g.userData.baitMesh = baitMesh;
    g.userData.caughtGroup = caughtGroup;
    g.userData.preySlot = preySlot;
    return g;
  }

  // === 2. СИЛОК НА ЗАЙЦЕВ (v1.8) ===
  function buildSnareMesh() {
    const g = new THREE.Group();

    // Колышек-фиксатор
    addPart(g, GEO.cyl, MATS.twig, [-0.36, 0.24, 0], [0.055, 0.48, 0.055], [0, 0, -0.15]);

    // Упругий прут (при взведении согнут, при срабатывании распрямляется)
    const polePivot = new THREE.Group();
    polePivot.position.set(-0.42, 0.04, 0);
    addPart(polePivot, GEO.cyl, MATS.twig, [0, 0.52, 0], [0.042, 1.06, 0.042]);
    g.add(polePivot);

    // Петля силка на земле
    const noose = new THREE.Mesh(GEO.snareRing, MATS.rope);
    noose.rotation.x = -Math.PI / 2;
    noose.position.set(0.08, 0.05, 0);
    g.add(noose);

    const baitMesh = new THREE.Mesh(GEO.bait, MATS.baitBerry);
    baitMesh.position.set(0.08, 0.075, 0);
    baitMesh.scale.setScalar(0.75);
    baitMesh.visible = false;
    g.add(baitMesh);

    const caughtGroup = new THREE.Group();
    const preySlot = new THREE.Group();
    preySlot.position.set(0.08, 0.04, 0);
    preySlot.userData.currentType = null;
    caughtGroup.add(preySlot);
    caughtGroup.visible = false;
    g.add(caughtGroup);

    const hit = new THREE.Mesh(GEO.hitbox, MATS.hitbox);
    hit.scale.set(0.75, 1.1, 0.75);
    hit.position.y = 0.35;
    g.add(hit);

    g.userData.polePivot = polePivot;
    g.userData.noose = noose;
    g.userData.baitMesh = baitMesh;
    g.userData.caughtGroup = caughtGroup;
    g.userData.preySlot = preySlot;
    return g;
  }

  // === 3. УСИЛЕННЫЙ КАПКАН / ЗАПАДНЯ (v1.8) ===
  function buildJawTrapMesh() {
    const g = new THREE.Group();

    // Тяжёлая деревянная рама
    const ring = new THREE.Mesh(GEO.jawRing, MATS.ironWood);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.06;
    ring.receiveShadow = true;
    g.add(ring);

    // Пружинная планка в центре
    addPart(g, GEO.box, MATS.twig, [0, 0.06, 0], [0.82, 0.05, 0.14]);
    addPart(g, GEO.cyl, MATS.ironWood, [0, 0.08, 0], [0.24, 0.04, 0.24], null, false);

    // 2 челюсти с костяными зубьями (раскрыты когда armed, сомкнуты когда caught/sprung)
    const jawL = new THREE.Group();
    jawL.position.set(-0.34, 0.09, 0);
    addPart(jawL, GEO.box, MATS.ironWood, [0, 0, 0], [0.1, 0.09, 0.76]);
    for (let i = -2; i <= 2; i++) {
      addPart(jawL, GEO.cone, MATS.boneJaw, [0.06, 0.06, i * 0.15], [0.06, 0.16, 0.06], [0, 0, -0.55]);
    }
    g.add(jawL);

    const jawR = new THREE.Group();
    jawR.position.set(0.34, 0.09, 0);
    addPart(jawR, GEO.box, MATS.ironWood, [0, 0, 0], [0.1, 0.09, 0.76]);
    for (let i = -2; i <= 2; i++) {
      addPart(jawR, GEO.cone, MATS.boneJaw, [-0.06, 0.06, i * 0.15], [0.06, 0.16, 0.06], [0, 0, 0.55]);
    }
    g.add(jawR);

    const baitMesh = new THREE.Mesh(GEO.bait, MATS.baitMeat);
    baitMesh.position.set(0, 0.15, 0);
    baitMesh.visible = false;
    g.add(baitMesh);

    const caughtGroup = new THREE.Group();
    const preySlot = new THREE.Group();
    preySlot.position.y = 0.06;
    preySlot.userData.currentType = null;
    caughtGroup.add(preySlot);
    caughtGroup.visible = false;
    g.add(caughtGroup);

    const hit = new THREE.Mesh(GEO.hitbox, MATS.hitbox);
    hit.position.y = 0.25;
    g.add(hit);

    g.userData.jawL = jawL;
    g.userData.jawR = jawR;
    g.userData.baitMesh = baitMesh;
    g.userData.caughtGroup = caughtGroup;
    g.userData.preySlot = preySlot;
    return g;
  }

  function syncTrapVisual(trap) {
    const ud = trap.mesh.userData;
    const isCaught = trap.status === 'caught' && !!trap.caught;

    if (ud.baitMesh) {
      ud.baitMesh.visible = trap.status === 'armed' && !!trap.bait;
      if (trap.bait && BAIT_CONFIG[trap.bait]) {
        ud.baitMesh.material = BAIT_CONFIG[trap.bait].mat;
      }
    }

    if (trap.trapType === 'pit') {
      ud.coverGroup.visible = trap.status === 'armed';
      trap.name = isCaught
        ? `Яма-ловушка (${trap.caught.name}!)`
        : trap.status === 'armed'
          ? trap.bait
            ? 'Замаскированная яма (с приманкой)'
            : 'Замаскированная яма'
          : 'Выкопанная яма-ловушка';
    } else if (trap.trapType === 'snare') {
      ud.polePivot.rotation.z = trap.status === 'armed' ? -0.68 : -0.08;
      ud.noose.visible = trap.status === 'armed';
      trap.name = isCaught
        ? `Силок (${trap.caught.name}!)`
        : trap.status === 'armed'
          ? trap.bait
            ? 'Силок на зайцев (с приманкой)'
            : 'Силок на зайцев (взведён)'
          : 'Силок (спущен)';
    } else {
      // jaw_trap
      const closed = trap.status !== 'armed';
      ud.jawL.position.x = closed ? -0.08 : -0.34;
      ud.jawL.rotation.z = closed ? -0.45 : 0;
      ud.jawR.position.x = closed ? 0.08 : 0.34;
      ud.jawR.rotation.z = closed ? 0.45 : 0;
      trap.name = isCaught
        ? `Усиленный капкан (${trap.caught.name}!)`
        : trap.status === 'armed'
          ? trap.bait
            ? 'Усиленный капкан (с приманкой)'
            : 'Усиленный капкан (взведён)'
          : 'Усиленный капкан (сработал)';
    }

    ud.caughtGroup.visible = isCaught;
    if (isCaught) {
      const aType = resolveAnimalType(trap.caught);
      if (ud.preySlot.userData.currentType !== aType) {
        ud.preySlot.clear();
        ud.preySlot.add(buildPreyMesh(aType));
        ud.preySlot.userData.currentType = aType;
      }
    } else if (ud.preySlot.userData.currentType !== null) {
      ud.preySlot.clear();
      ud.preySlot.userData.currentType = null;
    }
  }

  function getPlacementSpot(trapType) {
    const dist = trapType === 'jaw_trap' ? 1.85 : 1.7;
    return {
      x: state.x + Math.sin(state.rotY) * dist,
      z: state.z + Math.cos(state.rotY) * dist,
      rotY: state.rotY,
    };
  }

  function validateSpot(trapType, spot) {
    if (getPondFactor(spot.x, spot.z) < 9.4 || getHeightAt(spot.x, spot.z) < WATER_LEVEL + 0.08) {
      showToast('Слишком близко к воде — поставь ловушку на сухом месте');
      return false;
    }
    const minTrapGap = trapType === 'snare' ? 1.8 : 2.3;
    if (!world.isSpotClear(spot.x, spot.z, 0.85) || traps.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < minTrapGap)) {
      showToast('Здесь тесно или рядом уже стоит ловушка — выбери свободное место');
      return false;
    }
    return true;
  }

  function createTrapRecord({ trapType = 'pit', x, z, rotY = 0, status = 'open', bait = null, baitGroup = null, caught = null }) {
    const mesh =
      trapType === 'snare'
        ? buildSnareMesh()
        : trapType === 'jaw_trap'
          ? buildJawTrapMesh()
          : buildPitMesh();

    const y = getHeightAt(x, z);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;

    const data = {
      id: `trap_${trapType}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'trap',
      trapType,
      name: 'Ловушка',
      mesh,
      x,
      z,
      rotY,
      radius: trapType === 'snare' ? 0.65 : 0.9,
      status, // 'open' | 'armed' | 'caught' | 'sprung'
      bait,
      baitGroup,
      caught,
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    traps.push(data);
    syncTrapVisual(data);
    return data;
  }

  function digTrap(x, z) {
    if (getPondFactor(x, z) < 9.5) {
      showToast('Слишком близко к воде — выкопай ловушку на сухом месте');
      return false;
    }
    if (!world.isSpotClear(x, z, 1.05) || traps.some((t) => Math.hypot(t.x - x, t.z - z) < 2.5)) {
      showToast('Здесь тесно или рядом уже есть ловушка — выбери свободный участок');
      return false;
    }

    createTrapRecord({ trapType: 'pit', x, z, status: 'open' });
    const y = getHeightAt(x, z);
    playerAnim.play('dig');
    playerAnim.spawnBurst(x, y + 0.15, z, 'dirt');
    gainSkill('crafting', 0.3);
    gainSkill('fitness', 0.25);
    showToast('Яма выкопана! Тапни по ней, чтобы замаскировать веткой и листьями');
    return true;
  }

  function placeTrap(trapType, x, z, rotY = 0) {
    const trap = createTrapRecord({ trapType, x, z, rotY, status: 'armed' });
    const y = getHeightAt(x, z);
    playerAnim.play('build');
    playerAnim.spawnBurst(x, y + 0.2, z, 'wood');
    showToast(
      trapType === 'snare'
        ? 'Силок на зайцев установлен и взведён! Можно положить ягоду или корень'
        : 'Усиленный капкан взведён! Задержит даже бурого медведя — добавь приманку и отойди'
    );
    return trap;
  }

  function restoreTrap(saved) {
    return createTrapRecord({
      trapType: saved.trapType || 'pit',
      x: saved.x,
      z: saved.z,
      rotY: saved.rotY || 0,
      status: saved.status || 'open',
      bait: saved.bait || null,
      baitGroup: saved.baitGroup || null,
      caught: saved.caught || null,
    });
  }

  function maskTrap(trap) {
    const leaves = state.inventory['Листья'] || 0;
    const twigs = state.inventory['Ветка'] || 0;
    if (leaves < 2 || twigs < 1) {
      showToast('Для маскировки нужны Листья ×2 и Ветка ×1 (собери с дерева или куста)');
      return;
    }
    state.inventory['Листья'] -= 2;
    state.inventory['Ветка'] -= 1;
    trap.status = 'armed';
    trap.bait = null;
    trap.baitGroup = null;
    syncTrapVisual(trap);

    playerAnim.play('build');
    playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.25, trap.z, 'leaves');
    gainSkill('crafting', 0.35);
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast('Ловушка замаскирована! Можно добавить приманку, чтобы приманить дичь');
  }

  function rearmTrap(trap) {
    if (trap.trapType === 'jaw_trap' && (state.inventory['Верёвка'] || 0) <= 0) {
      showToast('Чтобы снова взвести усиленный капкан после срабатывания, нужна Верёвка ×1');
      return;
    }
    if (trap.trapType === 'jaw_trap') {
      state.inventory['Верёвка']--;
      updateInventoryBadge();
      syncPlayerVisuals();
    }
    trap.status = 'armed';
    trap.bait = null;
    trap.baitGroup = null;
    syncTrapVisual(trap);
    playerAnim.play('build');
    showToast(trap.trapType === 'snare' ? 'Силок снова взведён!' : 'Усиленный капкан снова взведён!');
  }

  function addBait(trap, itemName) {
    const cfg = BAIT_CONFIG[itemName];
    if (!cfg || (state.inventory[itemName] || 0) <= 0) return;
    state.inventory[itemName]--;
    trap.bait = itemName;
    trap.baitGroup = cfg.group;
    syncTrapVisual(trap);

    playerAnim.play('gather');
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast(`Приманка «${itemName}» выложена — отойди подальше`);
  }

  function collectCatch(trap) {
    if (!trap.caught) return;
    const { name, meat, hide = 1, bones = 1, fat = 0 } = trap.caught;
    trap.caught = null;
    trap.status = trap.trapType === 'pit' ? 'open' : 'sprung';
    trap.bait = null;
    trap.baitGroup = null;
    syncTrapVisual(trap);

    playerAnim.play('gather');
    addItem('Сырое мясо', meat);
    addItem('Сырая шкура', hide);
    addItem('Кость', bones);
    if (fat > 0) addItem('Медвежий жир', fat);
    gainSkill('fitness', 0.3);
    showToast(`Добыча (${name}): Мясо ×${meat}, Шкура ×${hide}, Кость ×${bones}`);
  }

  function removeTrap(trap) {
    const idx = traps.indexOf(trap);
    if (idx !== -1) traps.splice(idx, 1);
    world.removeInteractable(trap);
    playerAnim.play(trap.trapType === 'pit' ? 'dig' : 'gather');
    playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.15, trap.z, trap.trapType === 'pit' ? 'dirt' : 'wood');

    if (trap.trapType === 'snare') {
      addItem('Ветка', 1);
      addItem('Верёвка', 1);
      showToast('Силок снят (+Ветка ×1, Верёвка ×1)');
    } else if (trap.trapType === 'jaw_trap') {
      addItem('Дрова', 1);
      addItem('Кость', 1);
      showToast('Капкан разобран (+Дрова ×1, Кость ×1)');
    } else {
      showToast('Яма засыпана');
    }
  }

  function interactWithTrap(trap) {
    const actions = [];

    if (trap.status === 'caught') {
      actions.push({
        label: `Забрать добычу (${trap.caught.name})`,
        hint: `мясо × ${trap.caught.meat}`,
        accent: true,
        staminaCost: 5,
        run: () => collectCatch(trap),
      });
    } else if (trap.trapType === 'pit' && trap.status === 'open') {
      const hasMat = (state.inventory['Листья'] || 0) >= 2 && (state.inventory['Ветка'] || 0) >= 1;
      actions.push({
        label: 'Замаскировать яму',
        hint: hasMat ? 'Листья ×2, Ветка ×1' : 'нужны листья ×2 и ветка',
        accent: hasMat,
        staminaCost: 6,
        run: () => maskTrap(trap),
      });
    } else if ((trap.trapType === 'snare' || trap.trapType === 'jaw_trap') && trap.status === 'sprung') {
      const needRope = trap.trapType === 'jaw_trap';
      const hasRope = (state.inventory['Верёвка'] || 0) > 0;
      actions.push({
        label: trap.trapType === 'snare' ? 'Взвести силок снова' : 'Починить и взвести капкан',
        hint: needRope ? (hasRope ? 'Верёвка ×1' : 'нужна Верёвка ×1') : 'бесплатно',
        accent: !needRope || hasRope,
        staminaCost: needRope ? 7 : 4,
        run: () => rearmTrap(trap),
      });
    } else if (trap.status === 'armed' && !trap.bait) {
      for (const [itemName, cfg] of Object.entries(BAIT_CONFIG)) {
        if (trap.trapType === 'snare' && cfg.group !== 'herb') continue;
        if ((state.inventory[itemName] || 0) > 0) {
          actions.push({
            label: `Приманка: ${cfg.label}`,
            hint: trap.trapType === 'snare' ? 'приманит зайца' : cfg.hint,
            accent: true,
            run: () => addBait(trap, itemName),
          });
        }
      }
    }

    if (trap.status !== 'caught') {
      actions.push({
        label: trap.trapType === 'pit' ? 'Засыпать яму' : trap.trapType === 'snare' ? 'Снять силок' : 'Разобрать капкан',
        hint: trap.trapType === 'pit' ? 'убрать ловушку' : 'вернуть часть ресурсов',
        staminaCost: 5,
        run: () => removeTrap(trap),
      });
    }

    const sub =
      trap.status === 'caught'
        ? `Попался ${trap.caught.name}!`
        : trap.status === 'armed'
          ? trap.bait
            ? `Взведена · Приманка: ${trap.bait}`
            : trap.trapType === 'snare'
              ? 'Взведён — ловит пробегающих зайцев'
              : trap.trapType === 'jaw_trap'
                ? 'Взведён — ловит хищников и задерживает бурого медведя!'
                : 'Замаскирована — зверь провалится сверху'
          : trap.trapType === 'pit'
            ? 'Открытая яма — замаскируй веткой и листьями'
            : 'Сработала — взведи снова или забери';

    openActionMenu(trap.name, sub, actions);
  }

  function update(dt, now) {
    if (!traps.length) return;
    const animals = getAnimals ? getAnimals() : [];

    for (const trap of traps) {
      if (trap.status === 'caught') {
        const ps = trap.mesh.userData.preySlot;
        if (ps) {
          ps.rotation.y = Math.sin(now * 0.0065 + trap.x) * 0.2;
          ps.position.y = Math.abs(Math.sin(now * 0.009 + trap.z)) * 0.03;
        }
        continue;
      }
      if (trap.status !== 'armed') continue;

      const attractR = trap.trapType === 'snare' ? 17 : trap.trapType === 'jaw_trap' ? 18 : 14;
      const triggerR = trap.trapType === 'snare' ? 0.85 : 1.05;

      for (const a of animals) {
        const dx = trap.x - a.x;
        const dz = trap.z - a.z;
        const dist = Math.hypot(dx, dz);

        if (
          trap.baitGroup &&
          dist < attractR &&
          dist > 0.9 &&
          a.fleeTimer <= 0 &&
          a.aggroTimer <= 0 &&
          !(a.trappedTimer > 0) &&
          baitAttracts(trap.baitGroup, a.animalType, trap.trapType)
        ) {
          const playerDist = Math.hypot(state.x - trap.x, state.z - trap.z);
          if (playerDist > 7.5) {
            a.wanderAngle = Math.atan2(dx, dz);
            a.wanderTimer = Math.max(a.wanderTimer, 1.5);
          }
        }

        if (dist < triggerR + a.radius * 0.35) {
          // Силок срабатывает только на зайцев
          if (trap.trapType === 'snare' && a.animalType !== 'hare') continue;

          // Бурый медведь проламывает обычную яму
          if (trap.trapType === 'pit' && a.animalType === 'bear') {
            trap.status = 'open';
            trap.bait = null;
            trap.baitGroup = null;
            syncTrapVisual(trap);
            playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.35, trap.z, 'leaves');
            showToast('Бурый медведь проломил яму-ловушку и выбрался! Нужен усиленный капкан');
            break;
          }

          // Усиленный капкан удерживает и тяжело ранит медведя и Альфа-волка
          if (trap.trapType === 'jaw_trap' && (a.animalType === 'bear' || a.isAlpha)) {
            trap.status = 'sprung';
            trap.bait = null;
            trap.baitGroup = null;
            syncTrapVisual(trap);
            playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.3, trap.z, 'dirt');
            if (onTrapBigAnimal) {
              const alive = onTrapBigAnimal(a, 65, 6.5);
              if (alive) {
                showToast(`Щёлк! ${a.name} угодил в усиленный капкан (−65 HP, обездвижен на 6 сек)!`);
              }
            }
            break;
          }

          const captured = onCaptureAnimal ? onCaptureAnimal(a) : null;
          if (captured) {
            trap.status = 'caught';
            trap.caught = captured;
            trap.bait = null;
            trap.baitGroup = null;
            syncTrapVisual(trap);
            playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.3, trap.z, 'leaves');
            playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.2, trap.z, 'dirt');
            showToast(`Сработала ловушка! Попался ${captured.name}`);
            break;
          }
        }
      }
    }
  }

  return {
    traps,
    getPlacementSpot,
    validateSpot,
    digTrap,
    placeTrap,
    restoreTrap,
    interactWithTrap,
    update,
  };
}