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
  caughtMark: new THREE.MeshStandardMaterial({ color: 0x8f623d, roughness: 0.88 }),
  hitbox: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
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
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.14, 6, 12), MATS.rim);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.05;
    rim.receiveShadow = true;
    g.add(rim);

    // Тёмное дно ямы
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.72, 12), MATS.hole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.03;
    g.add(hole);

    // Маскировка из веток и листьев (видна в состоянии armed)
    const coverGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.45, 4), MATS.twig);
      stick.rotation.z = Math.PI / 2;
      stick.rotation.y = (i / 4) * Math.PI;
      stick.position.y = 0.08;
      coverGroup.add(stick);
    }
    const leafMat = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.78, 0.05, 10), MATS.cover);
    leafMat.position.y = 0.1;
    leafMat.receiveShadow = true;
    coverGroup.add(leafMat);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const patch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), MATS.cover);
      patch.scale.set(1.3, 0.28, 1.1);
      patch.position.set(Math.cos(a) * 0.36, 0.14, Math.sin(a) * 0.36);
      coverGroup.add(patch);
    }
    coverGroup.visible = false;
    g.add(coverGroup);

    // Визуал приманки в центре крышки
    const baitMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), MATS.baitBerry);
    baitMesh.position.y = 0.2;
    baitMesh.visible = false;
    g.add(baitMesh);

    // Визуал пойманной добычи внутри ямы
    const caughtGroup = new THREE.Group();
    const prey = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.38, 0.74), MATS.caughtMark);
    prey.position.y = 0.18;
    prey.castShadow = true;
    caughtGroup.add(prey);
    for (let i = 0; i < 3; i++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 4), MATS.broken);
      br.position.set((i - 1) * 0.35, 0.24, (i % 2 ? 0.25 : -0.2));
      br.rotation.set(0.4, i, 0.6);
      caughtGroup.add(br);
    }
    caughtGroup.visible = false;
    g.add(caughtGroup);

    // Удобный хитбокс для тапа на телефоне
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.55, 8), MATS.hitbox);
    hit.position.y = 0.25;
    g.add(hit);

    g.userData.coverGroup = coverGroup;
    g.userData.baitMesh = baitMesh;
    g.userData.caughtGroup = caughtGroup;
    return g;
  }

  function syncTrapVisual(trap) {
    const { coverGroup, baitMesh, caughtGroup } = trap.mesh.userData;
    coverGroup.visible = trap.status === 'armed';
    baitMesh.visible = trap.status === 'armed' && !!trap.bait;
    if (trap.bait && BAIT_CONFIG[trap.bait]) {
      baitMesh.material = BAIT_CONFIG[trap.bait].mat;
    }
    caughtGroup.visible = trap.status === 'caught';
    trap.name =
      trap.status === 'caught'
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
    const { name, meat } = trap.caught;
    trap.caught = null;
    trap.status = 'open';
    trap.bait = null;
    trap.baitGroup = null;
    syncTrapVisual(trap);

    playerAnim.play('gather');
    addItem('Сырое мясо', meat);
    gainSkill('fitness', 0.3);
    showToast(`Добыча из ловушки (${name}): Сырое мясо × ${meat}`);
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
      // Лёгкое подёргивание пойманной добычи
      if (trap.status === 'caught') {
        const cg = trap.mesh.userData.caughtGroup;
        if (cg) cg.rotation.y = Math.sin(now * 0.008 + trap.x) * 0.14;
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