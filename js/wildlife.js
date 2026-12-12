import * as THREE from 'three';
import { getHeightAt, getPondFactor } from './world.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MATS = {
  nestTwig: new THREE.MeshStandardMaterial({ color: 0x63482d, roughness: 0.94 }),
  egg: new THREE.MeshStandardMaterial({ color: 0xd9e3d5, roughness: 0.42 }),
  snakeBody: new THREE.MeshStandardMaterial({ color: 0x455433, roughness: 0.38 }),
  snakeStripe: new THREE.MeshStandardMaterial({ color: 0x262920, roughness: 0.45 }),
  snakeEye: new THREE.MeshBasicMaterial({ color: 0xe6b83c }),
  snakeHole: new THREE.MeshStandardMaterial({ color: 0x1a1c19, roughness: 1.0 }),
  snakeMound: new THREE.MeshStandardMaterial({ color: 0x524536, roughness: 0.94 }),
  hitbox: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
};

const GEO_SEG = new THREE.SphereGeometry(0.08, 6, 5);
const GEO_EGG = new THREE.SphereGeometry(0.075, 7, 6);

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
  } = ctx;

  const rng = createRng(202685);
  const birdNests = [];
  const snakes = [];
  const snakeNests = [];

  // === 1. ПТИЧЬИ ГНЁЗДА НА ДЕРЕВЬЯХ ===
  function populateBirdNests() {
    const trees = world.interactables.filter((o) => o.kind === 'tree');
    for (const tree of trees) {
      if (rng() > 0.24) continue;

      const nestGroup = new THREE.Group();
      const angle = rng() * Math.PI * 2;
      const dist = tree.treeType === 'pine' ? 0.62 : 0.72;
      const localY = tree.treeType === 'pine' ? 2.45 : 2.38;
      nestGroup.position.set(Math.cos(angle) * dist, localY, Math.sin(angle) * dist);

      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.18, 0.14, 8),
        MATS.nestTwig
      );
      bowl.castShadow = true;
      nestGroup.add(bowl);

      const eggCount = rng() < 0.45 ? 3 : 2;
      const eggMeshes = [];
      for (let i = 0; i < eggCount; i++) {
        const ea = (i / eggCount) * Math.PI * 2;
        const egg = new THREE.Mesh(GEO_EGG, MATS.egg);
        egg.scale.set(0.85, 1.18, 0.85);
        egg.position.set(Math.cos(ea) * 0.09, 0.07, Math.sin(ea) * 0.09);
        nestGroup.add(egg);
        eggMeshes.push(egg);
      }

      tree.mesh.add(nestGroup);
      const nestData = {
        tree,
        mesh: nestGroup,
        eggMeshes,
        eggs: eggCount,
        maxEggs: eggCount,
        respawnTimer: 0,
      };
      tree.birdNest = nestData;
      birdNests.push(nestData);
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
    nest.respawnTimer = 1800; // ~30 реальных минут (или 1-2 игровых дня)
    for (const m of nest.eggMeshes) m.visible = false;

    playerAnim.play('gather');
    addItem('Птичье яйцо', taken);
    gainSkill('fitness', 0.15);
    showToast(`Из гнезда собрано: Птичье яйцо × ${taken} (можно выпить сырым или пожарить на костре)`);
  }

  // === 2. ЗМЕИ И ЗМЕИНЫЕ ГНЁЗДА ===
  function createSnakeMesh() {
    const group = new THREE.Group();
    const segs = [];

    const head = new THREE.Mesh(GEO_SEG, MATS.snakeBody);
    head.scale.set(1.15, 0.72, 1.45);
    head.position.set(0, 0.07, 0.28);
    head.castShadow = true;
    group.add(head);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.028), MATS.snakeEye);
      eye.position.set(side * 0.05, 0.1, 0.34);
      group.add(eye);
    }

    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(GEO_SEG, i % 2 === 0 ? MATS.snakeStripe : MATS.snakeBody);
      const taper = Math.max(0.35, 1.0 - i * 0.11);
      seg.scale.set(taper, taper * 0.72, taper * 1.25);
      seg.position.set(0, 0.06, 0.16 - i * 0.15);
      seg.castShadow = true;
      group.add(seg);
      segs.push(seg);
    }

    // Невидимый хитбокс для удобного тапа на экране телефона
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.45, 7), MATS.hitbox);
    hit.position.y = 0.22;
    group.add(hit);

    group.userData.segs = segs;
    return group;
  }

  function spawnSnake(homeX, homeZ, nestRef = null) {
    const angle = rng() * Math.PI * 2;
    const x = homeX + Math.cos(angle) * 1.4;
    const z = homeZ + Math.sin(angle) * 1.4;
    const y = getHeightAt(x, z);

    const mesh = createSnakeMesh();
    mesh.position.set(x, y, z);
    mesh.rotation.y = angle;

    const data = {
      id: `snake_${snakes.length}_${Date.now()}`,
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
      warned: false,
      phase: rng() * Math.PI * 2,
      wanderAngle: angle,
      wanderTimer: 2 + rng() * 3,
      nestRef,
      radius: 0.4,
    };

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

    const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 0.26, 8), MATS.snakeMound);
    mound.position.y = 0.1;
    mound.receiveShadow = true;
    mound.castShadow = true;
    group.add(mound);

    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.32, 8), MATS.snakeHole);
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.235;
    group.add(hole);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), world.materials.rocks.granite);
      st.position.set(Math.cos(a) * 0.56, 0.14, Math.sin(a) * 0.56);
      group.add(st);
    }

    const data = {
      id: `snest_${snakeNests.length}`,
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
  }

  function populateSnakes() {
    const half = world.WORLD_SIZE / 2 - 18;
    let placed = 0;
    for (let i = 0; i < 80 && placed < 14; i++) {
      const x = (rng() - 0.5) * half * 2;
      const z = (rng() - 0.5) * half * 2;
      // Держим безопасную зону вокруг стартовой поляны
      if (Math.hypot(x, z) < 15) continue;
      if (getPondFactor(x, z) < 10.5) continue;
      if (world.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) continue;
      if (snakeNests.some((n) => Math.hypot(n.x - x, n.z - z) < 22)) continue;
      createSnakeNest(x, z);
      placed++;
    }
  }

  function killSnake(snake, byBow = false) {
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
      showToast(`Гадюка ранена (${Math.ceil(snake.hp)} HP) — добей её!`);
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
            showToast('Гадюка ранена — добей её!');
            if (Math.random() < 0.35) {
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
          damagePlayer(16, 'Гадюка ужалила тебя в ногу! Нужен нож, топор, копьё или лук', 14);
        } else {
          killSnake(snake, false);
        }
      },
    });

    openActionMenu(
      snake.name,
      'Ядовитая змея — держи дистанцию или отпугни горящим факелом',
      actions
    );
  }

  function interactWithSnakeNest(nest) {
    const guardianAlive = nest.guardian && snakes.includes(nest.guardian);
    openActionMenu(
      nest.name,
      guardianAlive
        ? 'Осторожно: рядом кружит хозяйка гнезда!'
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
            if (guardianAlive && Math.random() < 0.72) {
              damagePlayer(18, 'Из гнезда выскочила гадюка и ужалила тебя!', 15);
              return;
            }
            nest.looted = true;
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
    // 1. Медленное восстановление яиц в гнёздах
    for (const nest of birdNests) {
      if (nest.eggs === 0 && nest.respawnTimer > 0) {
        nest.respawnTimer -= dt;
        if (nest.respawnTimer <= 0) {
          nest.eggs = nest.maxEggs;
          for (const m of nest.eggMeshes) m.visible = true;
        }
      }
    }

    const playerSafe = isClimbing() || isSleeping();
    const litTorch = getHandTorch ? getHandTorch(true) : null;

    // 2. Поведение и анимация гадюк
    for (const s of snakes) {
      if (s.biteCooldown > 0) s.biteCooldown -= dt;

      const dxP = state.x - s.x;
      const dzP = state.z - s.z;
      const distP = Math.hypot(dxP, dzP);

      // Не тратим CPU на далёких змей
      if (distP > 36) continue;

      let speed = 0.75;
      let targetAngle = s.wanderAngle;

      if (!playerSafe && distP < 5.2 && litTorch) {
        // Боится горящего факела — уползает прочь
        targetAngle = Math.atan2(-dxP, -dzP);
        speed = 2.6;
        if (!s.warned) {
          s.warned = true;
          showToast('Гадюка испугалась огня факела и уползает!');
        }
      } else if (!playerSafe && distP < 4.6) {
        // Агрессия: ползёт навстречу и кусает
        targetAngle = Math.atan2(dxP, dzP);
        speed = 2.35;
        if (!s.warned) {
          s.warned = true;
          showToast('Слышно шипение — рядом лесная гадюка!');
        }
        if (distP < 1.25 && s.biteCooldown <= 0) {
          s.biteCooldown = 3.2;
          damagePlayer(15, 'Укус гадюки! Ты отравлен ядом', 14);
        }
      } else {
        if (distP > 7.5) s.warned = false;
        s.wanderTimer -= dt;
        if (s.wanderTimer <= 0) {
          s.wanderTimer = 2.2 + rng() * 3.0;
          const distHome = Math.hypot(s.x - s.homeX, s.z - s.homeZ);
          if (distHome > 4.5) {
            s.wanderAngle = Math.atan2(s.homeX - s.x, s.homeZ - s.z);
          } else {
            s.wanderAngle = rng() * Math.PI * 2;
          }
        }
        targetAngle = s.wanderAngle;
      }

      const nx = s.x + Math.sin(targetAngle) * speed * dt;
      const nz = s.z + Math.cos(targetAngle) * speed * dt;
      if (getPondFactor(nx, nz) > 8.6) {
        s.x = nx;
        s.z = nz;
      } else {
        s.wanderAngle += Math.PI * 0.7;
      }

      s.rotY = targetAngle;
      const y = getHeightAt(s.x, s.z);
      s.mesh.position.set(s.x, y, s.z);
      s.mesh.rotation.y = s.rotY;

      // Извивание сегментов тела
      s.phase += dt * (4.5 + speed * 3.5);
      const segs = s.mesh.userData.segs;
      for (let i = 0; i < segs.length; i++) {
        segs[i].position.x = Math.sin(s.phase - i * 0.85) * (0.055 + i * 0.012);
      }
    }
  }

  populateBirdNests();
  populateSnakes();

  return {
    snakes,
    birdNests,
    lootBirdNest,
    interactWithSnake,
    interactWithSnakeNest,
    checkArrowHit,
    update,
    hitSnake,
  };
}