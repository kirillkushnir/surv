import * as THREE from 'three';
import {
  WATER_LEVEL,
  ANIMAL_HALF_LIMIT,
  clampToAnimalBounds,
  steerAwayFromWorldEdge,
  getHeightAt,
  getPondFactor,
  getBiomeAt,
} from './world.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString01(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

const MATS = {
  nestTwig: new THREE.MeshStandardMaterial({ color: 0x63482d, roughness: 0.94 }),
  egg: new THREE.MeshStandardMaterial({ color: 0xd9e3d5, roughness: 0.42 }),
  snakeBody: new THREE.MeshStandardMaterial({ color: 0x455433, roughness: 0.38 }),
  snakeStripe: new THREE.MeshStandardMaterial({ color: 0x262920, roughness: 0.45 }),
  snakeEye: new THREE.MeshBasicMaterial({ color: 0xe6b83c }),
  snakeHole: new THREE.MeshStandardMaterial({ color: 0x1a1c19, roughness: 1.0 }),
  snakeMound: new THREE.MeshStandardMaterial({ color: 0x524536, roughness: 0.94 }),
  hitbox: new THREE.MeshBasicMaterial({ visible: false }),
};

const GEO_SEG = new THREE.SphereGeometry(0.08, 6, 5);
const GEO_EGG = new THREE.SphereGeometry(0.075, 7, 6);
const GEO_NEST_BOWL = new THREE.CylinderGeometry(0.28, 0.18, 0.14, 8);
const GEO_SNAKE_EYE = new THREE.BoxGeometry(0.028, 0.028, 0.028);
const GEO_SNAKE_HIT = new THREE.CylinderGeometry(0.48, 0.48, 0.45, 7);
const GEO_MOUND = new THREE.CylinderGeometry(0.55, 0.85, 0.26, 8);
const GEO_HOLE = new THREE.CircleGeometry(0.32, 8);
const GEO_NEST_STONE = new THREE.DodecahedronGeometry(0.16, 0);

const BIOME_SNAKE_TARGET = {
  swamp: 7,
  rocky_hills: 7,
  taiga: 5,
  river_lake: 5,
  birch_grove: 4,
};

const BIOME_SNAKE_ACCEPT = {
  swamp: 1.0,
  rocky_hills: 0.95,
  taiga: 0.72,
  river_lake: 0.65,
  birch_grove: 0.52,
};

const NEST_DESPAWN_DIST = 96;

export function createWildlifeSystem(ctx) {
  const {
    scene,
    world,
    state,
    showToast,
    addItem,
    getBestTool,
    damageTool,
    getHandTorch,
    damagePlayer,
    gainSkill,
    openActionMenu,
    playerAnim,
    isClimbing,
    isSleeping,
    animalModels = null,
  } = ctx;

  const rng = createRng(202685);
  const birdNests = [];
  const nestStateByTreeId = new Map();

  const snakes = [];
  const snakeNests = [];
  const lootedNestCells = new Set();
  let animalModelsMgr = animalModels;

  let nestScanTimer = 0.2;
  let snakeEcoTimer = 1.0;

  function cellKey16(x, z) {
    return `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
  }

  // === 1. ПТИЧЬИ ГНЁЗДА НА ДЕРЕВЬЯХ ===
  function attachNestToTree(tree) {
    tree._nestChecked = true;
    const h = hashString01(tree.id || `${Math.round(tree.x)}_${Math.round(tree.z)}`);
    if (h > 0.24) return;

    const h2 = hashString01(`${tree.id}_ang`);
    const angle = h2 * Math.PI * 2;
    const dist = tree.treeType === 'pine' ? 0.62 : 0.72;
    const localY = tree.treeType === 'pine' ? 2.45 : 2.38;

    const nestGroup = new THREE.Group();
    nestGroup.position.set(Math.cos(angle) * dist, localY, Math.sin(angle) * dist);

    const bowl = new THREE.Mesh(GEO_NEST_BOWL, MATS.nestTwig);
    bowl.castShadow = true;
    nestGroup.add(bowl);

    let saved = nestStateByTreeId.get(tree.id);
    if (!saved) {
      const eggCount = hashString01(`${tree.id}_cnt`) < 0.45 ? 3 : 2;
      saved = { eggs: eggCount, maxEggs: eggCount, respawnTimer: 0, activeNest: null };
      nestStateByTreeId.set(tree.id, saved);
    }

    const eggMeshes = [];
    for (let i = 0; i < saved.maxEggs; i++) {
      const ea = (i / saved.maxEggs) * Math.PI * 2;
      const egg = new THREE.Mesh(GEO_EGG, MATS.egg);
      egg.scale.set(0.85, 1.18, 0.85);
      egg.position.set(Math.cos(ea) * 0.09, 0.07, Math.sin(ea) * 0.09);
      egg.visible = saved.eggs > 0;
      nestGroup.add(egg);
      eggMeshes.push(egg);
    }

    tree.mesh.add(nestGroup);
    const nestData = {
      tree,
      mesh: nestGroup,
      eggMeshes,
      get eggs() {
        return saved.eggs;
      },
      set eggs(v) {
        saved.eggs = v;
      },
      maxEggs: saved.maxEggs,
      stateRef: saved,
    };
    saved.activeNest = nestData;
    tree.birdNest = nestData;
    birdNests.push(nestData);
  }

  function syncBirdNestsWithLoadedChunks() {
    for (let i = birdNests.length - 1; i >= 0; i--) {
      const n = birdNests[i];
      if (!n.tree.mesh || !n.tree.mesh.parent) {
        if (n.stateRef && n.stateRef.activeNest === n) n.stateRef.activeNest = null;
        birdNests.splice(i, 1);
      }
    }

    for (let i = 0; i < world.interactables.length; i++) {
      const obj = world.interactables[i];
      if (obj.kind === 'tree' && !obj._nestChecked) {
        attachNestToTree(obj);
      }
    }
  }

  function lootBirdNest(tree) {
    const nest = tree.birdNest;
    if (!nest || nest.eggs <= 0) {
      showToast('Гнездо пока пустое');
      return;
    }
    const taken = nest.eggs;
    nest.eggs = 0;
    nest.stateRef.respawnTimer = 1800;
    for (const m of nest.eggMeshes) m.visible = false;

    playerAnim.play('gather');
    addItem('Птичье яйцо', taken);
    gainSkill('fitness', 0.15);
    showToast(`Из гнезда собрано: Птичье яйцо × ${taken} (можно выпить сырым или пожарить на костре)`);
  }

  // === 2. ЗМЕИ И ЗМЕИНЫЕ ГНЁЗДА (РЕАЛИСТИЧНАЯ ЗАЩИТА БЕЗ СЛУЧАЙНОЙ АГРЕССИИ) ===
  function createSnakeMesh() {
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const proceduralRoot = new THREE.Group();
    const segs = [];

    const head = new THREE.Mesh(GEO_SEG, MATS.snakeBody);
    head.scale.set(1.15, 0.72, 1.45);
    head.position.set(0, 0.07, 0.28);
    head.castShadow = true;
    proceduralRoot.add(head);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(GEO_SNAKE_EYE, MATS.snakeEye);
      eye.position.set(side * 0.05, 0.1, 0.34);
      proceduralRoot.add(eye);
    }

    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(GEO_SEG, i % 2 === 0 ? MATS.snakeStripe : MATS.snakeBody);
      const taper = Math.max(0.35, 1.0 - i * 0.11);
      seg.scale.set(taper, taper * 0.72, taper * 1.25);
      seg.position.set(0, 0.06, 0.16 - i * 0.15);
      seg.castShadow = true;
      proceduralRoot.add(seg);
      segs.push(seg);
    }

    group.add(proceduralRoot);

    const hit = new THREE.Mesh(GEO_SNAKE_HIT, MATS.hitbox);
    hit.position.y = 0.22;
    group.add(hit);

    group.userData.segs = segs;
    group.userData.proceduralRoot = proceduralRoot;
    return group;
  }

  function attachSnakeGlb(s) {
    if (!s || s.animCtrl) return false;
    if (!animalModelsMgr || !animalModelsMgr.isLoaded('snake')) {
      if (s.mesh && s.mesh.userData && s.mesh.userData.proceduralRoot) {
        s.mesh.userData.proceduralRoot.visible = true;
      }
      return false;
    }
    const ctrl = animalModelsMgr.createInstance('snake');
    if (!ctrl) return false;

    if (s.mesh.userData.proceduralRoot) {
      s.mesh.userData.proceduralRoot.visible = false;
    }
    s.mesh.add(ctrl.root);
    s.animCtrl = ctrl;
    return true;
  }

  function applyAnimalModels(mgr) {
    if (mgr) animalModelsMgr = mgr;
    if (!animalModelsMgr || !animalModelsMgr.isLoaded('snake')) return;
    for (let i = 0; i < snakes.length; i++) {
      attachSnakeGlb(snakes[i]);
    }
  }

  function alignSnakeToTerrain(s, smoothFactor = 1) {
    const fwdX = Math.sin(s.rotY);
    const fwdZ = Math.cos(s.rotY);
    const rightX = Math.cos(s.rotY);
    const rightZ = -Math.sin(s.rotY);

    const yC = getHeightAt(s.x, s.z);
    const yF = getHeightAt(s.x + fwdX * 0.55, s.z + fwdZ * 0.55);
    const yB = getHeightAt(s.x - fwdX * 0.55, s.z - fwdZ * 0.55);
    const yR = getHeightAt(s.x + rightX * 0.2, s.z + rightZ * 0.2);
    const yL = getHeightAt(s.x - rightX * 0.2, s.z - rightZ * 0.2);

    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(yF - yB, 1.1), -0.6, 0.6);
    const targetRoll = THREE.MathUtils.clamp(Math.atan2(yR - yL, 0.4), -0.45, 0.45);
    const y = Math.max(yC, (yF + yB) * 0.5);

    s.mesh.position.set(s.x, y, s.z);
    s.mesh.rotation.y = s.rotY;
    s.mesh.rotation.x += (targetPitch - s.mesh.rotation.x) * smoothFactor;
    s.mesh.rotation.z += (targetRoll - s.mesh.rotation.z) * smoothFactor;
  }

  function spawnSnake(homeX, homeZ, nestRef = null) {
    const angle = rng() * Math.PI * 2;
    const x = homeX + Math.cos(angle) * 1.4;
    const z = homeZ + Math.sin(angle) * 1.4;

    const mesh = createSnakeMesh();

    const data = {
      id: `snake_${Date.now()}_${Math.floor(rng() * 10000)}`,
      kind: 'snake',
      name: 'Лесная гадюка',
      mesh,
      x,
      z,
      homeX,
      homeZ,
      rotY: angle,
      hp: 30,
      maxHp: 30,
      biteCooldown: 0,
      provokedTimer: 0,
      fleeTimer: 0,
      idleTimer: 0,
      warned: false,
      nestWarned: false,
      phase: rng() * Math.PI * 2,
      wanderAngle: angle,
      wanderTimer: 2 + rng() * 3,
      nestRef,
      radius: 0.4,
      animCtrl: null,
    };

    alignSnakeToTerrain(data, 1);
    attachSnakeGlb(data);

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    snakes.push(data);
    return data;
  }

  function createSnakeNest(x, z) {
    const y = getHeightAt(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const mound = new THREE.Mesh(GEO_MOUND, MATS.snakeMound);
    mound.position.y = 0.1;
    mound.receiveShadow = true;
    mound.castShadow = true;
    group.add(mound);

    const hole = new THREE.Mesh(GEO_HOLE, MATS.snakeHole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.235;
    group.add(hole);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const st = new THREE.Mesh(GEO_NEST_STONE, world.materials.rocks.granite);
      st.position.set(Math.cos(a) * 0.56, 0.14, Math.sin(a) * 0.56);
      group.add(st);
    }

    const data = {
      id: `snest_${Date.now()}_${Math.floor(rng() * 10000)}`,
      kind: 'snake_nest',
      name: 'Змеиное гнездо',
      mesh: group,
      x,
      z,
      radius: 0.75,
      looted: false,
      guardian: null,
    };

    group.userData.interactable = data;
    scene.add(group);
    world.interactables.push(data);
    snakeNests.push(data);

    data.guardian = spawnSnake(x, z, data);
    return data;
  }

  function despawnSnakeNest(nest) {
    if (nest.guardian) {
      if (nest.guardian.animCtrl) {
        nest.guardian.animCtrl.dispose();
        nest.guardian.animCtrl = null;
      }
      const sIdx = snakes.indexOf(nest.guardian);
      if (sIdx !== -1) snakes.splice(sIdx, 1);
      world.removeInteractable(nest.guardian);
      nest.guardian = null;
    }
    const nIdx = snakeNests.indexOf(nest);
    if (nIdx !== -1) snakeNests.splice(nIdx, 1);
    world.removeInteractable(nest);
  }

  function trySpawnSnakeNestAroundPlayer(minR = 28, maxR = 76) {
    const limit = ANIMAL_HALF_LIMIT - 4;
    for (let tries = 0; tries < 28; tries++) {
      const ang = rng() * Math.PI * 2;
      const dist = minR + rng() * (maxR - minR);
      const x = state.x + Math.cos(ang) * dist;
      const z = state.z + Math.sin(ang) * dist;

      if (Math.abs(x) > limit || Math.abs(z) > limit) continue;
      // Держим стартовую поляну чистой от змеиных гнёзд
      if (Math.hypot(x, z) < 28) continue;
      if (getPondFactor(x, z) < 10.4) continue;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.12) continue;
      if (lootedNestCells.has(cellKey16(x, z))) continue;

      const biome = getBiomeAt(x, z);
      const accept = BIOME_SNAKE_ACCEPT[biome.id] ?? 0.65;
      if (rng() > accept) continue;

      if (world.campfires.some((f) => f.fuel > 0 && Math.hypot(f.x - x, f.z - z) < 10)) continue;
      if (world.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) continue;
      if (snakeNests.some((n) => Math.hypot(n.x - x, n.z - z) < 22)) continue;

      return createSnakeNest(x, z);
    }
    return null;
  }

  function updateSnakeEcology() {
    for (let i = snakeNests.length - 1; i >= 0; i--) {
      const n = snakeNests[i];
      const distNest = Math.hypot(n.x - state.x, n.z - state.z);
      const distGuard = n.guardian ? Math.hypot(n.guardian.x - state.x, n.guardian.z - state.z) : 999;
      if (distNest > NEST_DESPAWN_DIST && distGuard > 55) {
        despawnSnakeNest(n);
      }
    }

    const curBiome = getBiomeAt(state.x, state.z);
    const target = BIOME_SNAKE_TARGET[curBiome.id] ?? 5;
    if (snakeNests.length < target) {
      trySpawnSnakeNestAroundPlayer(28, 76);
    }
  }

  function populateSnakes() {
    for (let i = 0; i < 4; i++) {
      trySpawnSnakeNestAroundPlayer(30, 72);
    }
  }

  function killSnake(snake, byBow = false) {
    if (snake.animCtrl) {
      snake.animCtrl.stopForDeath();
      snake.animCtrl.dispose();
      snake.animCtrl = null;
    }
    const idx = snakes.indexOf(snake);
    if (idx !== -1) snakes.splice(idx, 1);
    if (snake.nestRef && snake.nestRef.guardian === snake) {
      snake.nestRef.guardian = null;
    }

    const sx = snake.x;
    const sz = snake.z;
    const sy = getHeightAt(sx, sz);
    world.removeInteractable(snake);
    playerAnim.spawnBurst(sx, sy + 0.25, sz, 'dirt');

    if (byBow) {
      world.createPickup(sx, sz, { itemType: 'resource', itemName: 'Змеиное мясо', qty: 1 });
      world.createPickup(sx + 0.35, sz + 0.2, { itemType: 'resource', itemName: 'Змеиный яд', qty: 1 });
      showToast('Точный выстрел! Гадюка повержена — подбери мясо и змеиный яд');
    } else {
      addItem('Змеиное мясо', 1);
      addItem('Змеиный яд', 1);
      showToast('Гадюка повержена! Получено: Змеиное мясо и Змеиный яд');
    }
    gainSkill('fitness', 0.45);
  }

  function hitSnake(snake, dmg, { poisoned = false } = {}) {
    if (!snakes.includes(snake)) return;
    snake.hp -= poisoned ? Math.round(dmg * 1.4) : dmg;
    if (snake.hp <= 0) {
      killSnake(snake, false);
    } else {
      snake.provokedTimer = 12;
      snake.fleeTimer = 0;
      snake.idleTimer = 0;
      showToast(`Гадюка ранена (${Math.ceil(snake.hp)} HP) — она защищается!`);
    }
  }

  function interactWithSnake(snake) {
    const spear = getBestTool('spear');
    const axe = getBestTool('axe');
    const knife = getBestTool('knife');
    const dist = Math.hypot(snake.x - state.x, snake.z - state.z);

    const actions = [];

    if (spear) {
      actions.push({
        label: 'Ударить копьём',
        hint: `безопасно · кач. ${spear.quality}%`,
        staminaCost: 7,
        run: () => {
          playerAnim.play('chop');
          damageTool(spear, 1);
          snake.hp -= 35;
          if (snake.hp <= 0) killSnake(snake, false);
          else snake.provokedTimer = 12;
        },
      });
    }

    if (axe) {
      actions.push({
        label: 'Ударить топором',
        hint: dist <= 2.9 ? 'ближний бой' : 'подойди ближе',
        staminaCost: 9,
        run: () => {
          if (dist > 2.9) return showToast('Подойди чуть ближе для удара топором');
          playerAnim.play('chop');
          damageTool(axe, 1);
          snake.hp -= 30;
          if (snake.hp <= 0) killSnake(snake, false);
          else snake.provokedTimer = 12;
        },
      });
    }

    if (knife) {
      actions.push({
        label: 'Ударить ножом',
        hint: dist <= 2.6 ? 'риск укуса' : 'подойди ближе',
        staminaCost: 6,
        run: () => {
          if (dist > 2.6) return showToast('Подойди ближе для удара ножом');
          playerAnim.play('chop');
          damageTool(knife, 1);
          snake.hp -= 22;
          if (snake.hp <= 0) {
            killSnake(snake, false);
          } else {
            snake.provokedTimer = 12;
            showToast('Гадюка ранена — добей её!');
            if (Math.random() < 0.35) {
              if (snake.animCtrl) snake.animCtrl.playAttack();
              damagePlayer(10, 'Гадюка успела ужалить в ответ!', 10);
            }
          }
        },
      });
    }

    actions.push({
      label: 'Притоптать (без оружия)',
      hint: 'высокий риск укуса',
      staminaCost: 8,
      run: () => {
        playerAnim.play('chop');
        if (Math.random() < 0.6) {
          snake.provokedTimer = 10;
          if (snake.animCtrl) snake.animCtrl.playAttack();
          damagePlayer(16, 'Гадюка ужалила тебя в ногу! Нужен нож, топор, копьё или лук', 14);
        } else {
          killSnake(snake, false);
        }
      },
    });

    openActionMenu(
      snake.name,
      'Не нападает первой, если не наступать на неё и не трогать её гнездо',
      actions
    );
  }

  function interactWithSnakeNest(nest) {
    const guardianAlive = nest.guardian && snakes.includes(nest.guardian);
    openActionMenu(
      nest.name,
      guardianAlive
        ? 'Осторожно: хозяйка гнезда защищает кладку!'
        : nest.looted
          ? 'Гнездо пустое'
          : 'Внутри могут быть ядовитые железы или украденные яйца',
      [
        {
          label: 'Осмотреть змеиное гнездо',
          hint: nest.looted ? 'пусто' : guardianAlive ? 'опасно!' : 'забрать',
          staminaCost: 5,
          run: () => {
            if (nest.looted) return showToast('В этом гнезде больше ничего нет');
            playerAnim.play('gather');
            if (guardianAlive) {
              nest.guardian.provokedTimer = 16;
              nest.guardian.fleeTimer = 0;
              if (Math.random() < 0.72) {
                if (nest.guardian.animCtrl) nest.guardian.animCtrl.playAttack();
                damagePlayer(18, 'Гадюка бросилась защищать своё гнездо и ужалила тебя!', 15);
                return;
              }
            }
            nest.looted = true;
            lootedNestCells.add(cellKey16(nest.x, nest.z));
            addItem('Змеиный яд', 1);
            if (Math.random() < 0.55) {
              addItem('Птичье яйцо', 1);
              showToast('В змеином гнезде найдены Змеиный яд и уцелевшее птичье яйцо!');
            } else {
              showToast('В змеином гнезде найден Змеиный яд');
            }
          },
        },
      ]
    );
  }

  function probeArrowHit(ax, ay, az) {
    for (let i = 0; i < snakes.length; i++) {
      const s = snakes[i];
      if (s.hp <= 0) continue;
      const sy = getHeightAt(s.x, s.z);
      if (Math.hypot(ax - s.x, az - s.z) < 0.78 && Math.abs(ay - (sy + 0.25)) < 0.85) {
        return true;
      }
    }
    return false;
  }

  function clampAllToBounds() {
    const safeLimit = ANIMAL_HALF_LIMIT - 4;
    for (let i = 0; i < snakes.length; i++) {
      const s = snakes[i];
      if (Math.abs(s.x) > ANIMAL_HALF_LIMIT || Math.abs(s.z) > ANIMAL_HALF_LIMIT) {
        s.x = THREE.MathUtils.clamp(s.x, -safeLimit, safeLimit);
        s.z = THREE.MathUtils.clamp(s.z, -safeLimit, safeLimit);
        s.homeX = THREE.MathUtils.clamp(s.homeX, -safeLimit, safeLimit);
        s.homeZ = THREE.MathUtils.clamp(s.homeZ, -safeLimit, safeLimit);
        alignSnakeToTerrain(s, 1);
      }
    }
  }

  function checkArrowHit(ax, ay, az) {
    for (const s of snakes) {
      const sy = getHeightAt(s.x, s.z);
      if (Math.hypot(ax - s.x, az - s.z) < 0.78 && Math.abs(ay - (sy + 0.25)) < 0.85) {
        killSnake(s, true);
        return true;
      }
    }
    return false;
  }

  function update(dt, now) {
    nestScanTimer -= dt;
    if (nestScanTimer <= 0) {
      nestScanTimer = 0.45;
      syncBirdNestsWithLoadedChunks();
    }

    for (const st of nestStateByTreeId.values()) {
      if (st.eggs === 0 && st.respawnTimer > 0) {
        st.respawnTimer -= dt;
        if (st.respawnTimer <= 0) {
          st.eggs = st.maxEggs;
          if (st.activeNest) {
            for (const m of st.activeNest.eggMeshes) m.visible = true;
          }
        }
      }
    }

    snakeEcoTimer -= dt;
    if (snakeEcoTimer <= 0) {
      snakeEcoTimer = 1.6;
      updateSnakeEcology();
    }

    const playerSafe = isClimbing() || isSleeping();
    const litTorch = getHandTorch ? getHandTorch(true) : null;

    for (const s of snakes) {
      if (s.biteCooldown > 0) s.biteCooldown -= dt;
      if (s.provokedTimer > 0) s.provokedTimer -= dt;
      if (s.fleeTimer > 0) s.fleeTimer -= dt;

      const dxP = state.x - s.x;
      const dzP = state.z - s.z;
      const distP = Math.hypot(dxP, dzP);

      if (distP > 38) continue;

      let speed = 0.7;
      let targetAngle = s.wanderAngle;

      const nestThreat =
        !playerSafe &&
        s.nestRef &&
        !s.nestRef.looted &&
        Math.hypot(state.x - s.nestRef.x, state.z - s.nestRef.z) < 2.2 &&
        Math.hypot(s.x - s.nestRef.x, s.z - s.nestRef.z) < 9;

      if (!playerSafe && distP < 5.2 && litTorch) {
        s.idleTimer = 0;
        targetAngle = Math.atan2(-dxP, -dzP);
        speed = 2.6;
        if (!s.warned) {
          s.warned = true;
          showToast('Гадюка испугалась огня факела и уползает!');
        }
      } else if (s.fleeTimer > 0) {
        s.idleTimer = 0;
        targetAngle = Math.atan2(-dxP, -dzP);
        speed = 1.9;
      } else if (!playerSafe && distP < 1.25) {
        // Игрок случайно задел / наступил на змею — мгновенный защитный укус и отскок
        s.idleTimer = 0;
        targetAngle = Math.atan2(dxP, dzP);
        speed = 0.6;
        if (s.biteCooldown <= 0) {
          s.biteCooldown = 3.5;
          if (s.animCtrl) s.animCtrl.playAttack();
          damagePlayer(14, 'Ты задел лесную гадюку — она ужалила, защищаясь!', 12);
          if (s.provokedTimer <= 0) s.fleeTimer = 4.5;
        }
      } else if (!playerSafe && (s.provokedTimer > 0 || nestThreat) && distP < 9.5) {
        // Змея ранена или защищает своё гнездо
        s.idleTimer = 0;
        targetAngle = Math.atan2(dxP, dzP);
        speed = 2.25;
        if (nestThreat && !s.nestWarned) {
          s.nestWarned = true;
          showToast('Гадюка шипит и защищает своё гнездо — отойди!');
        }
      } else if (!playerSafe && distP < 4.4) {
        // Обычная встреча: змея предупреждает шипением и уползает прочь, а не атакует
        s.idleTimer = 0;
        targetAngle = Math.atan2(-dxP, -dzP);
        speed = 1.3;
        if (!s.warned) {
          s.warned = true;
          showToast('Слышно шипение — рядом гадюка. Обойди её, чтобы не задеть');
        }
      } else if (s.idleTimer > 0) {
        s.idleTimer -= dt;
        speed = 0;
        targetAngle = s.wanderAngle;
      } else {
        if (distP > 7.5) {
          s.warned = false;
          s.nestWarned = false;
        }
        s.wanderTimer -= dt;
        if (s.wanderTimer <= 0) {
          s.wanderTimer = 2.2 + rng() * 3.0;
          const distHome = Math.hypot(s.x - s.homeX, s.z - s.homeZ);
          if (distHome > 4.5) {
            s.wanderAngle = Math.atan2(s.homeX - s.x, s.homeZ - s.z);
          } else {
            s.wanderAngle = rng() * Math.PI * 2;
            if (rng() < 0.35) s.idleTimer = 2.0 + rng() * 2.2;
          }
        }
        targetAngle = s.wanderAngle;
      }

      if (speed > 0.05) {
        const steered = steerAwayFromWorldEdge(s.x, s.z, targetAngle, 15);
        if (steered !== targetAngle) {
          targetAngle = steered;
          s.wanderAngle = steered;
        }
        const rawNx = s.x + Math.sin(targetAngle) * speed * dt;
        const rawNz = s.z + Math.cos(targetAngle) * speed * dt;
        const cl = clampToAnimalBounds(rawNx, rawNz);
        if (getPondFactor(cl.x, cl.z) > 8.6 && getHeightAt(cl.x, cl.z) > WATER_LEVEL + 0.04) {
          s.x = cl.x;
          s.z = cl.z;
        } else {
          s.wanderAngle += Math.PI * 0.7;
        }
      }

      const clSnake = clampToAnimalBounds(s.x, s.z);
      s.x = clSnake.x;
      s.z = clSnake.z;

      s.rotY = targetAngle;
      alignSnakeToTerrain(s, Math.min(1, dt * 10));

      if (s.animCtrl) {
        if (s.hp > 0 && s.mesh.visible) {
          s.animCtrl.update(dt, {
            speed,
            walkSpeed: 0.9,
            runSpeed: 2.25,
          });
        }
      } else {
        s.phase += dt * (4.5 + speed * 3.5);
        const segs = s.mesh.userData.segs;
        for (let i = 0; i < segs.length; i++) {
          segs[i].position.x = Math.sin(s.phase - i * 0.85) * (0.055 + i * 0.012);
        }
      }
    }
  }

  syncBirdNestsWithLoadedChunks();
  populateSnakes();

  return {
    snakes,
    birdNests,
    lootBirdNest,
    interactWithSnake,
    interactWithSnakeNest,
    checkArrowHit,
    probeArrowHit,
    clampAllToBounds,
    update,
    hitSnake,
    applyAnimalModels,
  };
}