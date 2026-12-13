import * as THREE from 'three';
import { getHeightAt, getPondFactor } from './world.js';
import { pickAnimationClip } from './assetLoader.js';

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
  hitbox: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  hpBg: new THREE.MeshBasicMaterial({ color: 0x171a18, side: THREE.DoubleSide }),
  hpFill: new THREE.MeshBasicMaterial({ color: 0xd95248, side: THREE.DoubleSide }),
  hpPoison: new THREE.MeshBasicMaterial({ color: 0x58c443, side: THREE.DoubleSide }),
  poisonDrop: new THREE.MeshBasicMaterial({ color: 0x62d945 }),
};

const ANIMAL_SPECS = {
  hare: {
    name: 'Лесной заяц',
    hostile: false,
    hp: 25,
    walkSpeed: 1.4,
    runSpeed: 5.8,
    detectDist: 8.5,
    meat: 1,
    hitRadius: 0.55,
    hitHeight: 0.45,
    barY: 0.85,
  },
  deer: {
    name: 'Лесной олень',
    hostile: false,
    hp: 65,
    walkSpeed: 1.6,
    runSpeed: 5.5,
    detectDist: 11.5,
    meat: 3,
    hitRadius: 0.9,
    hitHeight: 1.15,
    barY: 1.85,
  },
  boar: {
    name: 'Дикий кабан',
    hostile: true,
    hp: 85,
    walkSpeed: 1.5,
    runSpeed: 4.5,
    detectDist: 7.2,
    attackDist: 1.55,
    damage: 16,
    meat: 3,
    hitRadius: 0.85,
    hitHeight: 0.85,
    barY: 1.35,
  },
  wolf: {
    name: 'Серый волк',
    hostile: true,
    hp: 75,
    walkSpeed: 1.9,
    runSpeed: 5.1,
    detectDist: 10.5,
    attackDist: 1.5,
    damage: 18,
    meat: 2,
    hitRadius: 0.8,
    hitHeight: 0.9,
    barY: 1.45,
  },
};

function makeHpBar(y) {
  const g = new THREE.Group();
  g.position.y = y;
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.12), MATS.hpBg);
  g.add(bg);
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.08), MATS.hpFill);
  fill.position.z = 0.005;
  g.add(fill);
  g.visible = false;
  return { group: g, fill };
}

function createAnimalMesh(type) {
  const g = new THREE.Group();
  const legs = [];

  if (type === 'hare') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.44), MATS.hareFur);
    body.position.y = 0.22;
    body.castShadow = true;
    g.add(body);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), MATS.hareFur);
    head.position.set(0, 0.34, 0.25);
    head.castShadow = true;
    g.add(head);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.06), MATS.hareFur);
      ear.position.set(s * 0.06, 0.52, 0.2);
      ear.rotation.x = -0.22;
      g.add(ear);
    }

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), MATS.hareTail);
    tail.position.set(0, 0.24, -0.25);
    g.add(tail);

    for (const [lx, lz] of [[-0.1, 0.14], [0.1, 0.14], [-0.11, -0.14], [0.11, -0.14]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), MATS.hareFur);
      leg.position.set(lx, 0.08, lz);
      g.add(leg);
      legs.push(leg);
    }
  } else if (type === 'deer') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 1.18), MATS.deerFur);
    body.position.y = 0.92;
    body.castShadow = true;
    g.add(body);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.28), MATS.deerFur);
    neck.position.set(0, 1.24, 0.5);
    neck.rotation.x = 0.35;
    neck.castShadow = true;
    g.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.42), MATS.deerFur);
    head.position.set(0, 1.48, 0.68);
    head.castShadow = true;
    g.add(head);

    for (const s of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.46, 5), MATS.antler);
      ant.position.set(s * 0.14, 1.72, 0.56);
      ant.rotation.z = -s * 0.45;
      ant.rotation.x = -0.2;
      g.add(ant);

      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.24, 4), MATS.antler);
      branch.position.set(s * 0.22, 1.82, 0.64);
      branch.rotation.x = 0.65;
      g.add(branch);
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.14), MATS.deerBelly);
    tail.position.set(0, 1.0, -0.62);
    g.add(tail);

    for (const [lx, lz] of [[-0.2, 0.4], [0.2, 0.4], [-0.2, -0.4], [0.2, -0.4]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), MATS.deerFur);
      leg.position.set(lx, 0.36, lz);
      leg.castShadow = true;
      g.add(leg);
      legs.push(leg);
    }
  } else if (type === 'boar') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 1.02), MATS.boarFur);
    body.position.y = 0.54;
    body.castShadow = true;
    g.add(body);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.44), MATS.boarFur);
    head.position.set(0, 0.56, 0.64);
    head.castShadow = true;
    g.add(head);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.16), MATS.boarFur);
    snout.position.set(0, 0.48, 0.88);
    g.add(snout);

    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 4), MATS.tusk);
      tusk.position.set(s * 0.14, 0.5, 0.86);
      tusk.rotation.x = 0.6;
      tusk.rotation.z = -s * 0.35;
      g.add(tusk);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), MATS.eyePred);
      eye.position.set(s * 0.18, 0.66, 0.78);
      g.add(eye);
    }

    for (const [lx, lz] of [[-0.22, 0.32], [0.22, 0.32], [-0.22, -0.32], [0.22, -0.32]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), MATS.boarFur);
      leg.position.set(lx, 0.18, lz);
      leg.castShadow = true;
      g.add(leg);
      legs.push(leg);
    }
  } else {
    // Серый волк
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.98), MATS.wolfFur);
    body.position.y = 0.64;
    body.castShadow = true;
    g.add(body);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.34), MATS.wolfLight);
    chest.position.set(0, 0.58, 0.34);
    g.add(chest);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.38), MATS.wolfFur);
    head.position.set(0, 0.84, 0.6);
    head.castShadow = true;
    g.add(head);

    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.22), MATS.wolfLight);
    muzzle.position.set(0, 0.78, 0.82);
    g.add(muzzle);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), MATS.wolfFur);
      ear.position.set(s * 0.1, 1.02, 0.52);
      g.add(ear);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), MATS.eyePred);
      eye.position.set(s * 0.1, 0.88, 0.78);
      g.add(eye);
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.44), MATS.wolfFur);
    tail.position.set(0, 0.68, -0.66);
    tail.rotation.x = -0.45;
    g.add(tail);

    for (const [lx, lz] of [[-0.16, 0.34], [0.16, 0.34], [-0.16, -0.34], [0.16, -0.34]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), MATS.wolfFur);
      leg.position.set(lx, 0.24, lz);
      leg.castShadow = true;
      g.add(leg);
      legs.push(leg);
    }
  }

  const spec = ANIMAL_SPECS[type];
  const hit = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.hitRadius, spec.hitRadius, spec.hitHeight * 1.4, 7),
    MATS.hitbox
  );
  hit.position.y = spec.hitHeight * 0.65;
  g.add(hit);

  const hpBar = makeHpBar(spec.barY);
  g.add(hpBar.group);

  g.userData.legs = legs;
  g.userData.hpBar = hpBar;
  return g;
}

export function createFaunaSystem(ctx) {
  const {
    scene,
    camera,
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
    syncPlayerVisuals,
    clamp,
    isClimbing,
    isSleeping,
    btnAttack,
    getSnakes, 
    onHitSnake,
  } = ctx;

  const rng = createRng(202690);
  const animals = [];
  const respawnQueue = [];
  const poisonPuffs = [];
  let meleeCooldown = 0;
  let assetLoader = null;

  function swapAnimalToGlb(a) {
    if (!assetLoader || !assetLoader.has(a.animalType)) return;
    const inst = assetLoader.instantiate(a.animalType);
    if (!inst) return;

    const hpGroup = a.mesh.userData.hpBar ? a.mesh.userData.hpBar.group : null;
    for (let i = a.mesh.children.length - 1; i >= 0; i--) {
      const ch = a.mesh.children[i];
      if (ch === hpGroup || ch.material === MATS.hitbox) continue;
      a.mesh.remove(ch);
    }

    a.mesh.add(inst.scene);
    a.mesh.userData.legs = [];

    const clips = inst.animations || [];
    if (clips.length > 0) {
      const mixer = new THREE.AnimationMixer(inst.scene);
      const idleClip = pickAnimationClip(clips, [/idle/i, /eat/i, /stand/i]) || clips[0];
      const walkClip = pickAnimationClip(clips, [/walk/i, /trot/i]) || idleClip;
      const runClip = pickAnimationClip(clips, [/run/i, /gallop/i, /jump/i, /hop/i]) || walkClip;

      const actions = {
        idle: idleClip ? mixer.clipAction(idleClip) : null,
        walk: walkClip ? mixer.clipAction(walkClip) : null,
        run: runClip ? mixer.clipAction(runClip) : null,
      };
      if (actions.walk) actions.walk.play();
      a.glbMixer = mixer;
      a.glbActions = actions;
      a.glbCurrent = actions.walk || actions.idle;
    }
  }

  function applyGlbModels(assets) {
    assetLoader = assets;
    for (const a of animals) swapAnimalToGlb(a);
  }

  function spawnPoisonPuff(x, y, z) {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.055, 5, 4), MATS.poisonDrop);
      m.position.set(
        x + (Math.random() - 0.5) * 0.45,
        y + 0.35 + Math.random() * 0.35,
        z + (Math.random() - 0.5) * 0.45
      );
      scene.add(m);
      poisonPuffs.push({ mesh: m, vy: 0.7 + Math.random() * 0.6, life: 0, maxLife: 0.65 });
    }
  }

  function updatePoisonPuffs(dt) {
    for (let i = poisonPuffs.length - 1; i >= 0; i--) {
      const p = poisonPuffs[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        scene.remove(p.mesh);
        poisonPuffs.splice(i, 1);
        continue;
      }
      p.mesh.position.y += p.vy * dt;
      p.mesh.scale.setScalar(Math.max(0.05, 1 - p.life / p.maxLife));
    }
  }

  function findSpawnPoint(minFromPlayer = 18) {
    const half = world.WORLD_SIZE / 2 - 16;
    for (let tries = 0; tries < 40; tries++) {
      const x = (rng() - 0.5) * half * 2;
      const z = (rng() - 0.5) * half * 2;
      if (Math.hypot(x - state.x, z - state.z) < minFromPlayer) continue;
      if (Math.hypot(x, z) < 14) continue;
      if (getPondFactor(x, z) < 10.5) continue;
      if (world.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) continue;
      return { x, z };
    }
    return { x: 26, z: -26 };
  }

  function spawnAnimal(type, minFromPlayer = 18) {
    const pt = findSpawnPoint(minFromPlayer);
    const spec = ANIMAL_SPECS[type];
    const mesh = createAnimalMesh(type);
    const y = getHeightAt(pt.x, pt.z);
    mesh.position.set(pt.x, y, pt.z);

    const angle = rng() * Math.PI * 2;
    mesh.rotation.y = angle;

    const data = {
      id: `animal_${type}_${Date.now()}_${Math.floor(rng() * 10000)}`,
      kind: 'animal',
      animalType: type,
      name: spec.name,
      hostile: spec.hostile,
      mesh,
      x: pt.x,
      z: pt.z,
      homeX: pt.x,
      homeZ: pt.z,
      rotY: angle,
      hp: spec.hp,
      maxHp: spec.hp,
      radius: spec.hitRadius,
      phase: rng() * Math.PI * 2,
      wanderAngle: angle,
      wanderTimer: 2 + rng() * 4,
      attackCooldown: 0,
      fleeTimer: 0,
      aggroTimer: 0,
      warned: false,
      poisonTimer: 0,
      poisonDps: 0,
      poisonPuffCd: 0,
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    animals.push(data);
    if (assetLoader) swapAnimalToGlb(data);
    return data;
  }

  function populate() {
    const counts = { hare: 6, deer: 5, boar: 4, wolf: 4 };
    for (const [type, count] of Object.entries(counts)) {
      for (let i = 0; i < count; i++) {
        spawnAnimal(type, type === 'hare' ? 14 : 22);
      }
    }
  }

  function killAnimal(a, dropOnGround = false) {
    const idx = animals.indexOf(a);
    if (idx === -1) return;
    animals.splice(idx, 1);

    const spec = ANIMAL_SPECS[a.animalType];
    const ax = a.x;
    const az = a.z;
    const ay = getHeightAt(ax, az);

    world.removeInteractable(a);
    playerAnim.spawnBurst(ax, ay + 0.45, az, 'dirt');

    if (dropOnGround) {
      world.createPickup(ax, az, { itemType: 'resource', itemName: 'Сырое мясо', qty: spec.meat });
      showToast(`Добыча: ${spec.name} повержен! Подбери Сырое мясо × ${spec.meat}`);
    } else {
      addItem('Сырое мясо', spec.meat);
      showToast(`${spec.name} повержен! Получено: Сырое мясо × ${spec.meat}`);
    }

    gainSkill('fitness', 0.55);
    respawnQueue.push({ type: a.animalType, timer: 160 + rng() * 100 });
  }

function captureAnimal(a) {
    const idx = animals.indexOf(a);
    if (idx === -1) return null;
    animals.splice(idx, 1);
    const spec = ANIMAL_SPECS[a.animalType];
    world.removeInteractable(a);
    respawnQueue.push({ type: a.animalType, timer: 160 + rng() * 100 });
    return { name: spec.name, meat: spec.meat, animalType: a.animalType };
  }

  function damageAnimal(a, dmg, { poisoned = false, poisonDps = 6.5, poisonSec = 8, fromRanged = false } = {}) {
    if (!animals.includes(a)) return;
    a.hp -= dmg;

    const ay = getHeightAt(a.x, a.z);
    if (poisoned) {
      a.poisonTimer = Math.max(a.poisonTimer, poisonSec);
      a.poisonDps = Math.max(a.poisonDps, poisonDps);
      spawnPoisonPuff(a.x, ay, a.z);
    } else {
      playerAnim.spawnBurst(a.x, ay + 0.5, a.z, 'dirt');
    }

    if (a.hp <= 0) {
      killAnimal(a, fromRanged);
      return;
    }

    if (a.hostile) {
      a.aggroTimer = 14;
      showToast(
        poisoned
          ? `${a.name} ранен и отравлен ядом (${Math.ceil(a.hp)} HP)!`
          : `${a.name} ранен (${Math.ceil(a.hp)} HP) — он бросается в атаку!`
      );
    } else {
      a.fleeTimer = 9;
      showToast(
        poisoned
          ? `${a.name} отравлен ядом (${Math.ceil(a.hp)} HP) — иди по следу!`
          : `${a.name} ранен (${Math.ceil(a.hp)} HP) и убегает!`
      );
    }
  }

  function getActiveMeleeWeapon() {
    const inHands = state.tools.filter(
      (t) =>
        (t.slot === 'handR' || t.slot === 'handL') &&
        (t.toolType === 'spear' || t.toolType === 'axe' || t.toolType === 'knife') &&
        t.durability > 0
    );
    if (inHands.length) {
      inHands.sort((a, b) => (a.toolType === 'spear' ? -1 : b.toolType === 'spear' ? 1 : b.quality - a.quality));
      return inHands[0];
    }
    return getBestTool('spear') || getBestTool('axe') || getBestTool('knife') || null;
  }

  function getWeaponStats(weapon) {
    if (!weapon) return { dmg: 8, reach: 2.1, stamina: 6, label: 'Удар рукой' };
    const qMult = 1 + (weapon.quality - 100) * 0.004;
    if (weapon.toolType === 'spear') {
      const p = weapon.poisonCharges > 0 ? ` ☠${weapon.poisonCharges}` : '';
      return { dmg: Math.round(32 * qMult), reach: 3.6, stamina: 7, label: `Копьё${p}` };
    }
    if (weapon.toolType === 'axe') {
      return { dmg: Math.round(28 * qMult), reach: 2.7, stamina: 9, label: 'Топор' };
    }
    return { dmg: Math.round(22 * qMult), reach: 2.45, stamina: 6, label: 'Нож' };
  }

  function strikeAnimal(a, weapon = null) {
    if (meleeCooldown > 0) return;
    const w = weapon || getActiveMeleeWeapon();
    const st = getWeaponStats(w);
    const dist = Math.hypot(a.x - state.x, a.z - state.z);
    if (dist > st.reach + a.radius * 0.4) {
      showToast(`Подойди ближе к цели (${a.name})`);
      return;
    }
    if (state.stats.stamina < st.stamina) {
      showToast('Слишком устал для удара — переведи дух');
      return;
    }

    state.stats.stamina = clamp(state.stats.stamina - st.stamina);
    state.rotY = Math.atan2(a.x - state.x, a.z - state.z);
    playerAnim.play('chop');
    meleeCooldown = 0.62;

    let poisoned = false;
    let poisonDps = 0;
    let poisonSec = 0;

    if (w) {
      if (w.toolType === 'spear' && (w.poisonCharges || 0) > 0) {
        w.poisonCharges--;
        poisoned = true;
        const pwr = w.poisonPower || 1.2;
        poisonDps = 4.5 * pwr;
        poisonSec = 7 + pwr * 2;
        if (w.poisonCharges <= 0) {
          w.poisonPower = 0;
          showToast('Яд на острие копья стёрся');
        }
        syncPlayerVisuals();
      }
      damageTool(w, 1);
    }

    gainSkill('fitness', 0.18);
    damageAnimal(a, st.dmg, { poisoned, poisonDps, poisonSec, fromRanged: false });
  }

  function findNearestTargetInReach() {
    const w = getActiveMeleeWeapon();
    const st = getWeaponStats(w);
    let best = null;
    let bestKind = null;
    let bestDist = Infinity;

    for (const a of animals) {
      const d = Math.hypot(a.x - state.x, a.z - state.z);
      if (d <= st.reach + a.radius * 0.45 && d < bestDist) {
        best = a;
        bestKind = 'animal';
        bestDist = d;
      }
    }

    const snakes = getSnakes ? getSnakes() : [];
    for (const s of snakes) {
      const d = Math.hypot(s.x - state.x, s.z - state.z);
      if (d <= st.reach + 0.55 && d < bestDist) {
        best = s;
        bestKind = 'snake';
        bestDist = d;
      }
    }

    return best ? { target: best, kind: bestKind, weapon: w, stats: st } : null;
  }

  function strikeSnake(snake, weapon) {
    if (meleeCooldown > 0) return;
    const w = weapon || getActiveMeleeWeapon();
    const st = getWeaponStats(w);
    if (state.stats.stamina < st.stamina) {
      showToast('Слишком устал для удара — переведи дух');
      return;
    }

    state.stats.stamina = clamp(state.stats.stamina - st.stamina);
    state.rotY = Math.atan2(snake.x - state.x, snake.z - state.z);
    playerAnim.play('chop');
    meleeCooldown = 0.55;

    let poisoned = false;
    if (w) {
      if (w.toolType === 'spear' && (w.poisonCharges || 0) > 0) {
        w.poisonCharges--;
        poisoned = true;
        if (w.poisonCharges <= 0) w.poisonPower = 0;
        syncPlayerVisuals();
      }
      damageTool(w, 1);
    }

    gainSkill('fitness', 0.15);
    if (onHitSnake) onHitSnake(snake, st.dmg, { poisoned });
  }

  if (btnAttack) {
    btnAttack.onclick = () => {
      if (isClimbing() || isSleeping()) return;
      const found = findNearestTargetInReach();
      if (!found) return showToast('Рядом нет цели для удара');
      if (found.kind === 'snake') strikeSnake(found.target, found.weapon);
      else strikeAnimal(found.target, found.weapon);
    };
  }

  function interactWithAnimal(a) {
    const w = getActiveMeleeWeapon();
    const st = getWeaponStats(w);
    const status = `${Math.ceil(a.hp)}/${a.maxHp} HP${a.poisonTimer > 0 ? ' · отравлен ядом' : ''}`;

    const actions = [
      {
        label: w ? `Атаковать (${w.name})` : 'Ударить кулаком',
        hint: `урон ${st.dmg}${w && w.poisonCharges > 0 ? ' + яд' : ''}`,
        run: () => strikeAnimal(a, w),
      },
    ];

    const bow = state.tools.find((t) => t.toolType === 'bow' && t.durability > 0);
    if (bow && !a.hostile) {
      actions.push({
        label: 'Держать дистанцию для лука',
        hint: 'возьми лук в руку',
        run: () => showToast('Возьми лук в руку и стреляй кнопкой «Выстрел»'),
      });
    }

    openActionMenu(
      a.name,
      a.hostile ? `${status} · Хищник — боится факела и костра` : `${status} · Пугливая добыча`,
      actions
    );
  }

  function checkArrowHit(ax, ay, az, { damage = 32, isPoisoned = false } = {}) {
    for (const a of animals) {
      const spec = ANIMAL_SPECS[a.animalType];
      const groundY = getHeightAt(a.x, a.z);
      const horiz = Math.hypot(ax - a.x, az - a.z);
      const vert = Math.abs(ay - (groundY + spec.hitHeight * 0.6));
      if (horiz < spec.hitRadius + 0.35 && vert < spec.hitHeight * 0.85 + 0.35) {
        damageAnimal(a, damage, {
          poisoned: isPoisoned,
          poisonDps: 6.8,
          poisonSec: 8,
          fromRanged: true,
        });
        return true;
      }
    }
    return false;
  }

  function moveAnimal(a, angle, speed, dt) {
    const limit = world.WORLD_SIZE / 2 - 8;
    const nx = THREE.MathUtils.clamp(a.x + Math.sin(angle) * speed * dt, -limit, limit);
    const nz = THREE.MathUtils.clamp(a.z + Math.cos(angle) * speed * dt, -limit, limit);
    if (getPondFactor(nx, nz) > 8.6) {
      a.x = nx;
      a.z = nz;
      return true;
    }
    return false;
  }

  function update(dt, now) {
    if (meleeCooldown > 0) meleeCooldown = Math.max(0, meleeCooldown - dt);
    updatePoisonPuffs(dt);

    // Респаун добычи вдали от игрока
    for (let i = respawnQueue.length - 1; i >= 0; i--) {
      respawnQueue[i].timer -= dt;
      if (respawnQueue[i].timer <= 0) {
        const type = respawnQueue[i].type;
        respawnQueue.splice(i, 1);
        spawnAnimal(type, 34);
      }
    }

    const playerSafe = isClimbing() || isSleeping();
    const litTorch = getHandTorch ? getHandTorch(true) : null;
    const hour = (state.timeMinutes / 60) % 24;
    const isNight = hour < 5.5 || hour > 20.5;

    for (let i = animals.length - 1; i >= 0; i--) {
      const a = animals[i];
      const spec = ANIMAL_SPECS[a.animalType];

      // 1. Периодический урон от яда
      if (a.poisonTimer > 0) {
        a.poisonTimer = Math.max(0, a.poisonTimer - dt);
        a.hp -= a.poisonDps * dt;
        a.poisonPuffCd -= dt;
        if (a.poisonPuffCd <= 0) {
          a.poisonPuffCd = 0.55;
          spawnPoisonPuff(a.x, getHeightAt(a.x, a.z), a.z);
        }
        if (a.hp <= 0) {
          killAnimal(a, true);
          continue;
        }
      }

      if (a.attackCooldown > 0) a.attackCooldown -= dt;
      if (a.fleeTimer > 0) a.fleeTimer -= dt;
      if (a.aggroTimer > 0) a.aggroTimer -= dt;

      const dxP = state.x - a.x;
      const dzP = state.z - a.z;
      const distP = Math.hypot(dxP, dzP);

      // Пропускаем далёких животных ради 60 FPS
      if (distP > 48 && a.poisonTimer <= 0) continue;

      let speed = spec.walkSpeed;
      let targetAngle = a.wanderAngle;

      // Проверка ближайшего горящего костра (хищники его избегают)
      const nearFire = a.hostile
        ? world.campfires.find((f) => f.fuel > 0 && Math.hypot(f.x - a.x, f.z - a.z) < 6.0)
        : null;

      if (nearFire) {
        targetAngle = Math.atan2(a.x - nearFire.x, a.z - nearFire.z);
        speed = spec.runSpeed * 0.85;
      } else if (a.hostile) {
        const detect = a.animalType === 'wolf' && isNight ? spec.detectDist * 1.35 : spec.detectDist;
        if (!playerSafe && litTorch && distP < 7.5) {
          // Боится горящего факела
          targetAngle = Math.atan2(-dxP, -dzP);
          speed = spec.runSpeed * 0.9;
          if (!a.warned) {
            a.warned = true;
            showToast(`${a.name} отступает от огня твоего факела!`);
          }
        } else if (!playerSafe && (distP < detect || a.aggroTimer > 0) && distP < 22) {
          targetAngle = Math.atan2(dxP, dzP);
          speed = spec.runSpeed;
          if (!a.warned) {
            a.warned = true;
            showToast(
              a.animalType === 'wolf'
                ? 'Рычание в лесу — серый волк заметил тебя!'
                : 'Хриплый визг — дикий кабан идёт на таран!'
            );
          }
          if (distP <= spec.attackDist && a.attackCooldown <= 0) {
            a.attackCooldown = 1.65;
            damagePlayer(spec.damage, `${a.name} атаковал тебя! (−${spec.damage} здоровья)`);
          }
        } else if (isClimbing() && distP < 8) {
          // Игрок на дереве — зверь кружит вокруг, не доставая
          targetAngle = Math.atan2(dxP, dzP) + Math.PI / 2;
          speed = spec.walkSpeed * 1.1;
        } else {
          if (distP > detect + 4) a.warned = false;
          a.wanderTimer -= dt;
          if (a.wanderTimer <= 0) {
            a.wanderTimer = 2.5 + rng() * 3.5;
            const distHome = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
            a.wanderAngle =
              distHome > 14 ? Math.atan2(a.homeX - a.x, a.homeZ - a.z) : rng() * Math.PI * 2;
          }
          targetAngle = a.wanderAngle;
        }
      } else {
        // Мирная добыча (заяц / олень)
        const spookDist = state.sprinting ? spec.detectDist * 1.25 : spec.detectDist;
        if ((!playerSafe && distP < spookDist) || a.fleeTimer > 0) {
          targetAngle = Math.atan2(-dxP, -dzP);
          speed = spec.runSpeed;
        } else {
          a.wanderTimer -= dt;
          if (a.wanderTimer <= 0) {
            a.wanderTimer = 2.0 + rng() * 4.0;
            const distHome = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
            a.wanderAngle =
              distHome > 16 ? Math.atan2(a.homeX - a.x, a.homeZ - a.z) : rng() * Math.PI * 2;
          }
          targetAngle = a.wanderAngle;
        }
      }

      const moved = moveAnimal(a, targetAngle, speed, dt);
      if (!moved) a.wanderAngle += Math.PI * 0.75;

      a.rotY = targetAngle;
      const y = getHeightAt(a.x, a.z);
      a.mesh.position.set(a.x, y, a.z);
      a.mesh.rotation.y = a.rotY;

      // Анимация бега/шага (скелетная для .glb или процедурная для фоллбэка)
      if (a.glbMixer) {
        const isFast = speed > spec.walkSpeed + 0.9;
        const target = isFast ? a.glbActions.run : a.glbActions.walk;
        if (target && a.glbCurrent !== target) {
          target.reset().play();
          if (a.glbCurrent) a.glbCurrent.crossFadeTo(target, 0.2, false);
          a.glbCurrent = target;
        }
        a.glbMixer.update(dt * (isFast ? 1.15 : 0.95));
      } else {
        a.phase += dt * (4 + speed * 2.3);
        const legs = a.mesh.userData.legs;
        if (legs && legs.length === 4) {
          const amp = speed > spec.walkSpeed + 1 ? 0.65 : 0.32;
          legs[0].rotation.x = Math.sin(a.phase) * amp;
          legs[1].rotation.x = -Math.sin(a.phase) * amp;
          legs[2].rotation.x = -Math.sin(a.phase) * amp;
          legs[3].rotation.x = Math.sin(a.phase) * amp;
        }
      }

      // Полоска HP над раненым/отравленным зверем
      const hpBar = a.mesh.userData.hpBar;
      if (hpBar) {
        const showBar = a.hp < a.maxHp || a.poisonTimer > 0;
        hpBar.group.visible = showBar;
        if (showBar) {
          const ratio = Math.max(0.05, a.hp / a.maxHp);
          hpBar.fill.scale.x = ratio;
          hpBar.fill.position.x = -(1 - ratio) * 0.43;
          hpBar.fill.material = a.poisonTimer > 0 ? MATS.hpPoison : MATS.hpFill;
          hpBar.group.quaternion.copy(camera.quaternion);
        }
      }
    }

    // Контекстная кнопка ближнего боя «Удар»
    if (btnAttack) {
      if (playerSafe) {
        btnAttack.classList.add('hidden');
      } else {
        const target = findNearestTargetInReach();
        if (target) {
          btnAttack.textContent = `Удар: ${target.stats.label}`;
          btnAttack.classList.toggle('poisoned', !!(target.weapon && target.weapon.poisonCharges > 0));
          btnAttack.classList.remove('hidden');
        } else {
          btnAttack.classList.add('hidden');
        }
      }
    }
  }

  populate();

  return {
    animals,
    interactWithAnimal,
    checkArrowHit,
    update,
    captureAnimal,
    applyGlbModels,
  };
}