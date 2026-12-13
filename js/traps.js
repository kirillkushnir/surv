import * as THREE from 'three';
import { getHeightAt, getPondFactor } from './world.js';

const MATS = {
  rim: new THREE.MeshStandardMaterial({ color: 0x523f2c, roughness: 0.95 }),
  hole: new THREE.MeshStandardMaterial({ color: 0x161412, roughness: 1.0 }),
  twig: new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.9 }),
  cover: new THREE.MeshStandardMaterial({ color: 0x4b7034, roughness: 0.88 }),
  broken: new THREE.MeshStandardMaterial({ color: 0x635733, roughness: 0.92 }),
  baitBerry: new THREE.MeshStandardMaterial({ color: 0xc93636, roughness: 0.45 }),
  baitMeat: new THREE.MeshStandardMaterial({ color: 0xa84444, roughness: 0.55 }),
  hitbox: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  // Материалы зверей (совпадают с fauna.js)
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

const GEO = {
  rim: new THREE.TorusGeometry(0.76, 0.14, 6, 12),
  hole: new THREE.CircleGeometry(0.72, 12),
  stick: new THREE.CylinderGeometry(0.02, 0.025, 1.45, 4),
  leafMat: new THREE.CylinderGeometry(0.74, 0.78, 0.05, 10),
  leafPatch: new THREE.DodecahedronGeometry(0.14, 0),
  bait: new THREE.DodecahedronGeometry(0.11, 0),
  brokenTwig: new THREE.CylinderGeometry(0.02, 0.02, 0.55, 4),
  hitbox: new THREE.CylinderGeometry(0.92, 0.92, 0.55, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(0.5, 6, 5),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 5),
  cone: new THREE.ConeGeometry(0.5, 1, 4),
};

const BAIT_CONFIG = {
  'Земляника': { group: 'herb', label: 'Земляника', hint: 'заяц, олень, кабан', mat: MATS.baitBerry },
  'Дикое яблоко': { group: 'herb', label: 'Дикое яблоко', hint: 'олень, кабан, заяц', mat: MATS.baitBerry },
  'Съедобный корень': { group: 'herb', label: 'Корень', hint: 'кабан, заяц, олень', mat: MATS.baitBerry },
  'Сырое мясо': { group: 'pred', label: 'Сырое мясо', hint: 'волк, кабан', mat: MATS.baitMeat },
  'Испорченная рыба': { group: 'pred', label: 'Тухлая рыба', hint: 'волк, кабан', mat: MATS.baitMeat },
};

function baitAttracts(baitGroup, animalType) {
  if (!baitGroup) return false;
  if (animalType === 'boar') return true;
  if (baitGroup === 'herb') return animalType === 'hare' || animalType === 'deer';
  if (baitGroup === 'pred') return animalType === 'wolf';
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
    // Спина провалилась в яму, шея и голова с рогами тянутся вверх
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
    // Серый волк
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
  } = ctx;

  const traps = [];

  function buildTrapMesh() {
    const g = new THREE.Group();

    // Насыпь по краям ямы
    const rim = new THREE.Mesh(GEO.rim, MATS.rim);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.05;
    rim.receiveShadow = true;
    g.add(rim);

    // Тёмное дно ямы
    const hole = new THREE.Mesh(GEO.hole, MATS.hole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.03;
    g.add(hole);

    // Маскировка из веток и листьев (видна в состоянии armed)
    const coverGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const stick = new THREE.Mesh(GEO.stick, MATS.twig);
      stick.rotation.z = Math.PI / 2;
      stick.rotation.y = (i / 4) * Math.PI;
      stick.position.y = 0.08;
      coverGroup.add(stick);
    }
    const leafMat = new THREE.Mesh(GEO.leafMat, MATS.cover);
    leafMat.position.y = 0.1;
    leafMat.receiveShadow = true;
    coverGroup.add(leafMat);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const patch = new THREE.Mesh(GEO.leafPatch, MATS.cover);
      patch.scale.set(1.3, 0.28, 1.1);
      patch.position.set(Math.cos(a) * 0.36, 0.14, Math.sin(a) * 0.36);
      coverGroup.add(patch);
    }
    coverGroup.visible = false;
    g.add(coverGroup);

    // Визуал приманки в центре крышки
    const baitMesh = new THREE.Mesh(GEO.bait, MATS.baitBerry);
    baitMesh.position.y = 0.2;
    baitMesh.visible = false;
    g.add(baitMesh);

    // Визуал пойманной добычи внутри ямы (неподвижные сломанные ветки + слот под модель зверя)
    const caughtGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const br = new THREE.Mesh(GEO.brokenTwig, MATS.broken);
      br.position.set(Math.cos(a) * 0.56, 0.16, Math.sin(a) * 0.56);
      br.rotation.set(0.55, a, 0.65);
      caughtGroup.add(br);
    }
    const preySlot = new THREE.Group();
    preySlot.userData.currentType = null;
    caughtGroup.add(preySlot);
    caughtGroup.visible = false;
    g.add(caughtGroup);

    // Удобный хитбокс для тапа на телефоне
    const hit = new THREE.Mesh(GEO.hitbox, MATS.hitbox);
    hit.position.y = 0.25;
    g.add(hit);

    g.userData.coverGroup = coverGroup;
    g.userData.baitMesh = baitMesh;
    g.userData.caughtGroup = caughtGroup;
    g.userData.preySlot = preySlot;
    return g;
  }

  function syncTrapVisual(trap) {
    const { coverGroup, baitMesh, caughtGroup, preySlot } = trap.mesh.userData;
    coverGroup.visible = trap.status === 'armed';
    baitMesh.visible = trap.status === 'armed' && !!trap.bait;
    if (trap.bait && BAIT_CONFIG[trap.bait]) {
      baitMesh.material = BAIT_CONFIG[trap.bait].mat;
    }

    const isCaught = trap.status === 'caught' && !!trap.caught;
    caughtGroup.visible = isCaught;

    if (isCaught) {
      const aType = resolveAnimalType(trap.caught);
      if (preySlot.userData.currentType !== aType) {
        preySlot.clear();
        preySlot.add(buildPreyMesh(aType));
        preySlot.userData.currentType = aType;
      }
    } else if (preySlot.userData.currentType !== null) {
      preySlot.clear();
      preySlot.userData.currentType = null;
    }

    trap.name = isCaught
      ? `Ловушка (${trap.caught.name}!)`
      : trap.status === 'armed'
        ? trap.bait
          ? 'Замаскированная ловушка (с приманкой)'
          : 'Замаскированная ловушка'
        : 'Выкопанная яма-ловушка';
  }

  function digTrap(x, z) {
    if (getPondFactor(x, z) < 9.5) {
      showToast('Слишком близко к воде — выкопай ловушку на сухом месте');
      return false;
    }
    if (!world.isSpotClear(x, z, 1.05) || traps.some((t) => Math.hypot(t.x - x, t.z - z) < 2.5)) {
      showToast('Здесь тесно или рядом уже есть яма — выбери свободный участок');
      return false;
    }

    const mesh = buildTrapMesh();
    const y = getHeightAt(x, z);
    mesh.position.set(x, y, z);

    const data = {
      id: `trap_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind: 'trap',
      name: 'Выкопанная яма-ловушка',
      mesh,
      x,
      z,
      radius: 0.9,
      status: 'open', // 'open' | 'armed' | 'caught'
      bait: null,
      baitGroup: null,
      caught: null,
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    traps.push(data);
    syncTrapVisual(data);

    playerAnim.play('dig');
    playerAnim.spawnBurst(x, y + 0.15, z, 'dirt');
    gainSkill('crafting', 0.3);
    gainSkill('fitness', 0.25);
    showToast('Яма выкопана! Тапни по ней, чтобы замаскировать веткой и листьями');
    return true;
  }

  function restoreTrap(saved) {
    const mesh = buildTrapMesh();
    const y = getHeightAt(saved.x, saved.z);
    mesh.position.set(saved.x, y, saved.z);

    const data = {
      id: `trap_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'trap',
      name: 'Выкопанная яма-ловушка',
      mesh,
      x: saved.x,
      z: saved.z,
      radius: 0.9,
      status: saved.status || 'open',
      bait: saved.bait || null,
      baitGroup: saved.baitGroup || null,
      caught: saved.caught || null,
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    traps.push(data);
    syncTrapVisual(data);
    return data;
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
    showToast(`Приманка «${itemName}» выложена на ловушку — отойди подальше`);
  }

  function collectCatch(trap) {
    if (!trap.caught) return;
    const { name, meat, hide = 1, bones = 1 } = trap.caught;
    trap.caught = null;
    trap.status = 'open';
    trap.bait = null;
    trap.baitGroup = null;
    syncTrapVisual(trap);

    playerAnim.play('gather');
    addItem('Сырое мясо', meat);
    addItem('Сырая шкура', hide);
    addItem('Кость', bones);
    gainSkill('fitness', 0.3);
    showToast(`Добыча (${name}): Мясо ×${meat}, Шкура ×${hide}, Кость ×${bones}`);
  }

  function removeTrap(trap) {
    const idx = traps.indexOf(trap);
    if (idx !== -1) traps.splice(idx, 1);
    world.removeInteractable(trap);
    playerAnim.play('dig');
    playerAnim.spawnBurst(trap.x, getHeightAt(trap.x, trap.z) + 0.15, trap.z, 'dirt');
    showToast('Яма засыпана');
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
    } else if (trap.status === 'open') {
      const hasMat = (state.inventory['Листья'] || 0) >= 2 && (state.inventory['Ветка'] || 0) >= 1;
      actions.push({
        label: 'Замаскировать яму',
        hint: hasMat ? 'Листья ×2, Ветка ×1' : 'нужны листья ×2 и ветка',
        accent: hasMat,
        staminaCost: 6,
        run: () => maskTrap(trap),
      });
    } else if (trap.status === 'armed' && !trap.bait) {
      for (const [itemName, cfg] of Object.entries(BAIT_CONFIG)) {
        if ((state.inventory[itemName] || 0) > 0) {
          actions.push({
            label: `Приманка: ${cfg.label}`,
            hint: cfg.hint,
            accent: true,
            run: () => addBait(trap, itemName),
          });
        }
      }
    }

    if (trap.status !== 'caught') {
      actions.push({
        label: 'Засыпать яму',
        hint: 'убрать ловушку',
        staminaCost: 5,
        run: () => removeTrap(trap),
      });
    }

    const sub =
      trap.status === 'caught'
        ? `В яму попался ${trap.caught.name}!`
        : trap.status === 'armed'
          ? trap.bait
            ? `Замаскирована · Приманка: ${trap.bait}`
            : 'Замаскирована — зверь провалится, если пробежит сверху'
          : 'Открытая яма — замаскируй веткой и листьями';

    openActionMenu(trap.name, sub, actions);
  }

  function update(dt, now) {
    if (!traps.length) return;
    const animals = getAnimals ? getAnimals() : [];

    for (const trap of traps) {
      // Лёгкое шевеление пойманного зверя внутри ямы
      if (trap.status === 'caught') {
        const ps = trap.mesh.userData.preySlot;
        if (ps) {
          ps.rotation.y = Math.sin(now * 0.0065 + trap.x) * 0.2;
          ps.position.y = Math.abs(Math.sin(now * 0.009 + trap.z)) * 0.03;
        }
        continue;
      }
      if (trap.status !== 'armed') continue;

      for (const a of animals) {
        const dx = trap.x - a.x;
        const dz = trap.z - a.z;
        const dist = Math.hypot(dx, dz);

        // Приманка мягко тянет проходящих зверей к ловушке (если игрок не стоит рядом)
        if (
          trap.baitGroup &&
          dist < 14 &&
          dist > 0.9 &&
          a.fleeTimer <= 0 &&
          a.aggroTimer <= 0 &&
          baitAttracts(trap.baitGroup, a.animalType)
        ) {
          const playerDist = Math.hypot(state.x - trap.x, state.z - trap.z);
          if (playerDist > 7.5) {
            a.wanderAngle = Math.atan2(dx, dz);
            a.wanderTimer = Math.max(a.wanderTimer, 1.5);
          }
        }

        // Срабатывание ловушки при наступании
        if (dist < 1.05 + a.radius * 0.35) {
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
    digTrap,
    restoreTrap,
    interactWithTrap,
    update,
  };
}