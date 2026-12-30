import * as THREE from 'three';
import { getSpoiledScentInfo } from './barkSystem.js';
import {
  WATER_LEVEL,
  ANIMAL_HALF_LIMIT,
  clampToAnimalBounds,
  steerAwayFromWorldEdge,
  getHeightAt,
  getPondFactor,
  getNearestPondCenter,
  getBiomeAt,
} from './world.js';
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
  alphaFur: new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.88 }),
  alphaMane: new THREE.MeshStandardMaterial({ color: 0x8c9299, roughness: 0.92 }),
  bearFur: new THREE.MeshStandardMaterial({ color: 0x4a3121, roughness: 0.94 }),
  bearDark: new THREE.MeshStandardMaterial({ color: 0x352216, roughness: 0.95 }),
  bearSnout: new THREE.MeshStandardMaterial({ color: 0x7a5c44, roughness: 0.88 }),
  eyeDark: new THREE.MeshBasicMaterial({ color: 0x161717 }),
  eyePred: new THREE.MeshBasicMaterial({ color: 0xf2b538 }),
  eyeAlpha: new THREE.MeshBasicMaterial({ color: 0xff5a36 }),
  hitbox: new THREE.MeshBasicMaterial({ visible: false }),
  hpBg: new THREE.MeshBasicMaterial({ color: 0x171a18, side: THREE.DoubleSide }),
  hpFill: new THREE.MeshBasicMaterial({ color: 0xd95248, side: THREE.DoubleSide }),
  hpPoison: new THREE.MeshBasicMaterial({ color: 0x58c443, side: THREE.DoubleSide }),
  poisonDrop: new THREE.MeshBasicMaterial({ color: 0x62d945 }),
};

const GEO_POISON_DROP = new THREE.SphereGeometry(0.055, 5, 4);
const GEO_HP_BG = new THREE.PlaneGeometry(0.92, 0.12);
const GEO_HP_FILL = new THREE.PlaneGeometry(0.86, 0.08);

const ANIMAL_SPECS = {
  hare: {
    name: 'Лесной заяц',
    hostile: false,
    hp: 25,
    walkSpeed: 1.4,
    runSpeed: 5.5,
    detectDist: 8.5,
    meat: 1,
    hide: 1,
    bones: 1,
    fat: 0,
    hitRadius: 0.55,
    hitHeight: 0.45,
    barY: 0.85,
  },
  deer: {
    name: 'Лесной олень',
    hostile: false,
    hp: 65,
    walkSpeed: 1.6,
    runSpeed: 5.3,
    detectDist: 11.5,
    meat: 3,
    hide: 2,
    bones: 2,
    fat: 0,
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
    hide: 2,
    bones: 2,
    fat: 0,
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
    detectDist: 10.2,
    attackDist: 1.5,
    damage: 18,
    meat: 2,
    hide: 2,
    bones: 2,
    fat: 0,
    hitRadius: 0.8,
    hitHeight: 0.9,
    barY: 1.45,
  },
  bear: {
    name: 'Бурый медведь',
    hostile: true,
    hp: 210,
    walkSpeed: 1.45,
    runSpeed: 4.85,
    detectDist: 11.5,
    attackDist: 1.95,
    damage: 32,
    meat: 5,
    hide: 4,
    bones: 4,
    fat: 2,
    hitRadius: 1.25,
    hitHeight: 1.45,
    barY: 2.35,
  },
};

const ALPHA_OVERRIDES = {
  name: 'Альфа-волк (вожак)',
  hp: 115,
  damage: 23,
  runSpeed: 5.35,
  detectDist: 12.0,
  meat: 3,
  hide: 3,
  bones: 3,
  fat: 0,
  barY: 1.72,
};

const BIOME_FAUNA_WEIGHTS = {
  birch_grove: [
    ['hare', 0.44],
    ['deer', 0.38],
    ['boar', 0.13],
    ['wolf', 0.05],
  ],
  taiga: [
    ['wolf', 0.30],
    ['boar', 0.24],
    ['deer', 0.22],
    ['hare', 0.13],
    ['bear', 0.11],
  ],
  rocky_hills: [
    ['wolf', 0.31],
    ['hare', 0.25],
    ['deer', 0.18],
    ['boar', 0.14],
    ['bear', 0.12],
  ],
  swamp: [
    ['boar', 0.44],
    ['hare', 0.24],
    ['wolf', 0.18],
    ['deer', 0.14],
  ],
  river_lake: [
    ['deer', 0.42],
    ['hare', 0.32],
    ['boar', 0.16],
    ['wolf', 0.10],
  ],
};

const SPECIES_CAP = { hare: 5, deer: 5, boar: 4, wolf: 6, bear: 1 };
const TARGET_ACTIVE_ANIMALS = 16;
const DESPAWN_DIST = 98;

function makeHpBar(y) {
  const g = new THREE.Group();
  g.position.y = y;
  const bg = new THREE.Mesh(GEO_HP_BG, MATS.hpBg);
  g.add(bg);
  const fill = new THREE.Mesh(GEO_HP_FILL, MATS.hpFill);
  fill.position.z = 0.005;
  g.add(fill);
  g.visible = false;
  return { group: g, fill };
}

function createAnimalMesh(type, isAlpha = false) {
  const g = new THREE.Group();
  const legs = [];
  let headPivot = null;
  let rearPivot = null;
  const proceduralRoot = new THREE.Group();

  if (type === 'hare') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.44), MATS.hareFur);
    body.position.y = 0.22;
    body.castShadow = true;
    proceduralRoot.add(body);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), MATS.hareFur);
    head.position.set(0, 0.34, 0.25);
    head.castShadow = true;
    proceduralRoot.add(head);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.06), MATS.hareFur);
      ear.position.set(s * 0.06, 0.52, 0.2);
      ear.rotation.x = -0.22;
      proceduralRoot.add(ear);
    }

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), MATS.hareTail);
    tail.position.set(0, 0.24, -0.25);
    proceduralRoot.add(tail);

    for (const [lx, lz] of [[-0.1, 0.14], [0.1, 0.14], [-0.11, -0.14], [0.11, -0.14]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), MATS.hareFur);
      leg.position.set(lx, 0.08, lz);
      proceduralRoot.add(leg);
      legs.push(leg);
    }
  } else if (type === 'deer') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 1.18), MATS.deerFur);
    body.position.y = 0.92;
    body.castShadow = true;
    proceduralRoot.add(body);

    headPivot = new THREE.Group();
    headPivot.position.set(0, 1.08, 0.44);

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.28), MATS.deerFur);
    neck.position.set(0, 0.16, 0.06);
    neck.rotation.x = 0.35;
    neck.castShadow = true;
    headPivot.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.42), MATS.deerFur);
    head.position.set(0, 0.4, 0.24);
    head.castShadow = true;
    headPivot.add(head);

    for (const s of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.46, 5), MATS.antler);
      ant.position.set(s * 0.14, 0.64, 0.12);
      ant.rotation.z = -s * 0.45;
      ant.rotation.x = -0.2;
      headPivot.add(ant);

      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.24, 4), MATS.antler);
      branch.position.set(s * 0.22, 0.74, 0.2);
      branch.rotation.x = 0.65;
      headPivot.add(branch);
    }
    proceduralRoot.add(headPivot);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.14), MATS.deerBelly);
    tail.position.set(0, 1.0, -0.62);
    proceduralRoot.add(tail);

    for (const [lx, lz] of [[-0.2, 0.4], [0.2, 0.4], [-0.2, -0.4], [0.2, -0.4]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.72, 0.11), MATS.deerFur);
      leg.position.set(lx, 0.36, lz);
      leg.castShadow = true;
      proceduralRoot.add(leg);
      legs.push(leg);
    }
  } else if (type === 'boar') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 1.02), MATS.boarFur);
    body.position.y = 0.54;
    body.castShadow = true;
    proceduralRoot.add(body);

    headPivot = new THREE.Group();
    headPivot.position.set(0, 0.56, 0.5);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.44), MATS.boarFur);
    head.position.set(0, 0, 0.14);
    head.castShadow = true;
    headPivot.add(head);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.16), MATS.boarFur);
    snout.position.set(0, -0.08, 0.38);
    headPivot.add(snout);

    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 4), MATS.tusk);
      tusk.position.set(s * 0.14, -0.06, 0.36);
      tusk.rotation.x = 0.6;
      tusk.rotation.z = -s * 0.35;
      headPivot.add(tusk);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), MATS.eyePred);
      eye.position.set(s * 0.18, 0.1, 0.28);
      headPivot.add(eye);
    }
    proceduralRoot.add(headPivot);

    for (const [lx, lz] of [[-0.22, 0.32], [0.22, 0.32], [-0.22, -0.32], [0.22, -0.32]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), MATS.boarFur);
      leg.position.set(lx, 0.18, lz);
      leg.castShadow = true;
      proceduralRoot.add(leg);
      legs.push(leg);
    }
  } else if (type === 'bear') {
    // Бурый медведь (хозяин тайги и скал)
    rearPivot = new THREE.Group();
    rearPivot.position.set(0, 0.65, -0.45);

    const torso = new THREE.Group();
    torso.position.set(0, -0.65, 0.45);
    rearPivot.add(torso);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.88, 1.65), MATS.bearFur);
    body.position.set(0, 0.94, 0);
    body.castShadow = true;
    torso.add(body);

    // Мощный горб на холке
    const hump = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.34, 0.68), MATS.bearDark);
    hump.position.set(0, 1.44, 0.36);
    hump.castShadow = true;
    torso.add(hump);

    headPivot = new THREE.Group();
    headPivot.position.set(0, 1.16, 0.84);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 0.56), MATS.bearFur);
    head.position.set(0, 0.02, 0.18);
    head.castShadow = true;
    headPivot.add(head);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.32), MATS.bearSnout);
    snout.position.set(0, -0.06, 0.52);
    headPivot.add(snout);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.08), MATS.eyeDark);
    nose.position.set(0, 0.01, 0.68);
    headPivot.add(nose);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.1), MATS.bearDark);
      ear.position.set(s * 0.24, 0.3, 0.08);
      headPivot.add(ear);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.055), MATS.eyeAlpha);
      eye.position.set(s * 0.18, 0.12, 0.44);
      headPivot.add(eye);
    }
    torso.add(headPivot);

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), MATS.bearDark);
    tail.position.set(0, 0.96, -0.84);
    torso.add(tail);

    for (const [lx, lz] of [[-0.34, 0.54], [0.34, 0.54], [-0.34, -0.54], [0.34, -0.54]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.26), MATS.bearDark);
      leg.position.set(lx, 0.32, lz);
      leg.castShadow = true;
      torso.add(leg);
      legs.push(leg);
    }
    proceduralRoot.add(rearPivot);
  } else {
    const furMat = isAlpha ? MATS.alphaFur : MATS.wolfFur;
    const chestMat = isAlpha ? MATS.alphaMane : MATS.wolfLight;
    const eyeMat = isAlpha ? MATS.eyeAlpha : MATS.eyePred;

    if (isAlpha) proceduralRoot.scale.setScalar(1.2);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.98), furMat);
    body.position.y = 0.64;
    body.castShadow = true;
    proceduralRoot.add(body);

    const chest = new THREE.Mesh(
      new THREE.BoxGeometry(isAlpha ? 0.52 : 0.42, isAlpha ? 0.42 : 0.32, isAlpha ? 0.42 : 0.34),
      chestMat
    );
    chest.position.set(0, isAlpha ? 0.64 : 0.58, 0.34);
    chest.castShadow = true;
    proceduralRoot.add(chest);

    headPivot = new THREE.Group();
    headPivot.position.set(0, 0.78, 0.48);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.38), furMat);
    head.position.set(0, 0.06, 0.12);
    head.castShadow = true;
    headPivot.add(head);

    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.22), chestMat);
    muzzle.position.set(0, 0, 0.34);
    headPivot.add(muzzle);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), furMat);
      ear.position.set(s * 0.1, 0.24, 0.04);
      headPivot.add(ear);

      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.045), eyeMat);
      eye.position.set(s * 0.1, 0.1, 0.3);
      headPivot.add(eye);
    }
    proceduralRoot.add(headPivot);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.46), furMat);
    tail.position.set(0, 0.68, -0.66);
    tail.rotation.x = -0.45;
    proceduralRoot.add(tail);

    for (const [lx, lz] of [[-0.16, 0.34], [0.16, 0.34], [-0.16, -0.34], [0.16, -0.34]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), furMat);
      leg.position.set(lx, 0.24, lz);
      leg.castShadow = true;
      proceduralRoot.add(leg);
      legs.push(leg);
    }
  }

  g.add(proceduralRoot);
  g.userData.proceduralRoot = proceduralRoot;

  const spec = ANIMAL_SPECS[type];
  const hitScale = isAlpha ? 1.2 : 1.0;
  const hit = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.hitRadius * hitScale, spec.hitRadius * hitScale, spec.hitHeight * 1.4 * hitScale, 7),
    MATS.hitbox
  );
  hit.position.y = spec.hitHeight * 0.65 * hitScale;
  g.add(hit);

  const hpBar = makeHpBar(isAlpha ? ALPHA_OVERRIDES.barY : spec.barY);
  if (type === 'bear') hpBar.group.scale.setScalar(1.35);
  g.add(hpBar.group);

  g.userData.legs = legs;
  g.userData.headPivot = headPivot;
  g.userData.rearPivot = rearPivot;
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
    isSailing = () => false,
    btnAttack,
    getSnakes,
    onHitSnake,
    tracking = null,
    animalModels = null,
    onAirSwing = null,
  } = ctx;

  const rng = createRng(202690);
  const animals = [];
  const meshPool = { hare: [], deer: [], boar: [], wolf: [], alpha_wolf: [], bear: [] };
  const respawnQueue = [];
  const poisonPuffs = [];
  let meleeCooldown = 0;
  let ecologyTimer = 1.0;
  let predatorGraceTimer = 0;
  let packSeq = 1;
  let assetLoader = null;
  let animalModelsMgr = animalModels;
  let prevPlayerX = state.x;
  let prevPlayerZ = state.z;

  function isStartSafeActive() {
    return state.day === 1 && state.timeMinutes < 8 * 60 + 150;
  }

  function getAnimalStats(a) {
    const base = ANIMAL_SPECS[a.animalType];
    if (a.isAlpha) return { ...base, ...ALPHA_OVERRIDES };
    return base;
  }

  function attachAnimalGlb(a) {
    if (!a || a.animCtrl) return false;
    if (!animalModelsMgr || !animalModelsMgr.isLoaded(a.animalType)) {
      if (a.mesh && a.mesh.userData && a.mesh.userData.proceduralRoot) {
        a.mesh.userData.proceduralRoot.visible = true;
      }
      return false;
    }
    const ctrl = animalModelsMgr.createInstance(a.animalType, { isAlpha: !!a.isAlpha });
    if (!ctrl) return false;

    if (a.mesh.userData.proceduralRoot) {
      a.mesh.userData.proceduralRoot.visible = false;
    }
    a.mesh.add(ctrl.root);
    a.animCtrl = ctrl;
    a.hasGlbModel = true;
    return true;
  }

  function applyAnimalModels(mgr) {
    if (mgr) animalModelsMgr = mgr;
    if (!animalModelsMgr) return;
    for (let i = 0; i < animals.length; i++) {
      attachAnimalGlb(animals[i]);
    }
  }

  function swapAnimalToGlb(a) {
    if (a.animCtrl || (animalModelsMgr && animalModelsMgr.isLoaded(a.animalType))) return;
    if (!assetLoader || !assetLoader.has(a.animalType) || a.hasGlbModel) return;
    const inst = assetLoader.instantiate(a.animalType);
    if (!inst) return;

    const hpGroup = a.mesh.userData.hpBar ? a.mesh.userData.hpBar.group : null;
    for (let i = a.mesh.children.length - 1; i >= 0; i--) {
      const ch = a.mesh.children[i];
      if (ch === hpGroup || ch.material === MATS.hitbox) continue;
      a.mesh.remove(ch);
    }

    if (a.isAlpha) inst.scene.scale.multiplyScalar(1.22);
    a.mesh.add(inst.scene);
    a.mesh.userData.legs = [];
    a.mesh.userData.headPivot = null;
    a.mesh.userData.rearPivot = null;
    a.hasGlbModel = true;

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
    for (const list of Object.values(meshPool)) {
      for (const a of list) swapAnimalToGlb(a);
    }
  }

  function spawnPoisonPuff(x, y, z) {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(GEO_POISON_DROP, MATS.poisonDrop);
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

  function countSpecies(type) {
    let n = 0;
    for (let i = 0; i < animals.length; i++) {
      if (animals[i].animalType === type) n++;
    }
    return n;
  }

  function hasActiveAlpha() {
    return animals.some((a) => a.isAlpha);
  }

  function pickSpeciesForPoint(x, z, forcedType = null) {
    if (forcedType && countSpecies(forcedType) < SPECIES_CAP[forcedType]) {
      return forcedType;
    }
    const biome = getBiomeAt(x, z);
    const weights = BIOME_FAUNA_WEIGHTS[biome.id] || BIOME_FAUNA_WEIGHTS.birch_grove;
    const distOrigin = Math.hypot(x, z);
    const blockHostiles = distOrigin < 38 || isStartSafeActive();

    const candidates = [];
    let totalW = 0;
    for (const [type, w] of weights) {
      if (countSpecies(type) >= SPECIES_CAP[type]) continue;
      if (blockHostiles && ANIMAL_SPECS[type].hostile) continue;
      if (type === 'bear' && distOrigin < 52) continue;
      candidates.push([type, w]);
      totalW += w;
    }

    if (!candidates.length) return null;
    let r = rng() * totalW;
    for (const [type, w] of candidates) {
      r -= w;
      if (r <= 0) return type;
    }
    return candidates[candidates.length - 1][0];
  }

  function isValidSpawnSpot(x, z, avoidFire = false, minAnimalGap = 7.5, minOriginDist = 16) {
    const limit = ANIMAL_HALF_LIMIT - 4;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    if (Math.hypot(x, z) < minOriginDist) return false;
    if (getPondFactor(x, z) < 10.4) return false;
    if (getHeightAt(x, z) < WATER_LEVEL + 0.1) return false;
    if (avoidFire && world.campfires.some((f) => f.fuel > 0 && Math.hypot(f.x - x, f.z - z) < 11)) {
      return false;
    }
    if (world.colliders.some((c) => Math.hypot(c.x - x, c.z - z) < 2.2)) return false;
    if (animals.some((a) => Math.hypot(a.x - x, a.z - z) < minAnimalGap)) return false;
    return true;
  }

  function findSpawnPointAroundPlayer(minR = 28, maxR = 74, avoidFire = false, minOriginDist = 16) {
    for (let tries = 0; tries < 36; tries++) {
      const ang = rng() * Math.PI * 2;
      const dist = minR + rng() * (maxR - minR);
      const x = state.x + Math.cos(ang) * dist;
      const z = state.z + Math.sin(ang) * dist;
      if (isValidSpawnSpot(x, z, avoidFire, 8, minOriginDist)) return { x, z };
    }
    return null;
  }

  function findNearbyPackSpot(ox, oz) {
    for (let tries = 0; tries < 18; tries++) {
      const ang = rng() * Math.PI * 2;
      const dist = 3.5 + rng() * 5.0;
      const x = ox + Math.cos(ang) * dist;
      const z = oz + Math.sin(ang) * dist;
      if (isValidSpawnSpot(x, z, true, 2.5, 34)) return { x, z };
    }
    return null;
  }

  function recycleAnimal(a) {
    const idx = animals.indexOf(a);
    if (idx !== -1) animals.splice(idx, 1);
    if (a.animCtrl) {
      a.animCtrl.dispose();
      a.animCtrl = null;
      a.hasGlbModel = false;
    }
    world.removeInteractable(a);
    if (a.mesh.userData.hpBar) a.mesh.userData.hpBar.group.visible = false;
    const poolKey = a.isAlpha ? 'alpha_wolf' : a.animalType;
    const pool = meshPool[poolKey];
    if (pool && pool.length < 6) pool.push(a);
  }

  function createOrReuseAnimal(type, pt, opts = {}) {
    const isAlpha = type === 'wolf' && !!opts.isAlpha;
    const baseSpec = ANIMAL_SPECS[type];
    const spec = isAlpha ? { ...baseSpec, ...ALPHA_OVERRIDES } : baseSpec;
    const poolKey = isAlpha ? 'alpha_wolf' : type;
    const y = getHeightAt(pt.x, pt.z);
    const angle = rng() * Math.PI * 2;

    let data = meshPool[poolKey].pop();
    if (data) {
      data.x = pt.x;
      data.z = pt.z;
      data.homeX = pt.x;
      data.homeZ = pt.z;
      data.rotY = angle;
      data.hp = spec.hp;
      data.maxHp = spec.hp;
      data.name = spec.name;
      data.isAlpha = isAlpha;
      data.packId = opts.packId || null;
      data.flankSign = opts.flankSign || 0;
      data.phase = rng() * Math.PI * 2;
      data.wanderAngle = angle;
      data.wanderTimer = 2 + rng() * 4;
      data.attackCooldown = 0;
      data.huntAttackCd = 0;
      data.satiatedTimer = 0;
      data.fleeTimer = 0;
      data.aggroTimer = 0;
      data.howlTimer = 0;
      data.howlCooldown = 6 + rng() * 12;
      data.roarTimer = 0;
      data.trappedTimer = 0;
      data.spikeCd = 0;
      data.drinkTimer = 0;
      data.grazeTimer = 0;
      data.wateredSlot = -1;
      data.trackDist = 0;
      data.warned = false;
      data.poisonTimer = 0;
      data.poisonDps = 0;
      data.poisonPuffCd = 0;
      data.mesh.position.set(pt.x, y, pt.z);
      data.mesh.rotation.y = angle;
      data.mesh.visible = true;
      attachAnimalGlb(data);
    } else {
      const mesh = createAnimalMesh(type, isAlpha);
      mesh.position.set(pt.x, y, pt.z);
      mesh.rotation.y = angle;

      data = {
        id: `animal_${poolKey}_${Date.now()}_${Math.floor(rng() * 10000)}`,
        kind: 'animal',
        animalType: type,
        isAlpha,
        packId: opts.packId || null,
        flankSign: opts.flankSign || 0,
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
        radius: spec.hitRadius * (isAlpha ? 1.18 : 1.0),
        phase: rng() * Math.PI * 2,
        wanderAngle: angle,
        wanderTimer: 2 + rng() * 4,
        attackCooldown: 0,
        huntAttackCd: 0,
        satiatedTimer: 0,
        fleeTimer: 0,
        aggroTimer: 0,
        howlTimer: 0,
        howlCooldown: 6 + rng() * 12,
        roarTimer: 0,
        trappedTimer: 0,
        spikeCd: 0,
        drinkTimer: 0,
        grazeTimer: 0,
        wateredSlot: -1,
        trackDist: 0,
        warned: false,
        poisonTimer: 0,
        poisonDps: 0,
        poisonPuffCd: 0,
      };
      mesh.userData.interactable = data;
      if (!attachAnimalGlb(data) && assetLoader) swapAnimalToGlb(data);
    }

    scene.add(data.mesh);
    world.interactables.push(data);
    animals.push(data);
    return data;
  }

  function spawnAnimal(forcedType = null, minR = 28, maxR = 74) {
    const hostileForced = forcedType ? ANIMAL_SPECS[forcedType].hostile : false;
    const minOrig = forcedType === 'bear' ? 52 : hostileForced ? 38 : 16;
    const pt = findSpawnPointAroundPlayer(minR, maxR, hostileForced, minOrig);
    if (!pt) return null;

    const type = pickSpeciesForPoint(pt.x, pt.z, forcedType);
    if (!type) return null;

    if (type === 'wolf' && !hasActiveAlpha() && countSpecies('wolf') <= SPECIES_CAP.wolf - 2) {
      const packId = `pack_${packSeq++}`;
      const alpha = createOrReuseAnimal('wolf', pt, { isAlpha: true, packId, flankSign: 0 });
      const mates = Math.min(2, SPECIES_CAP.wolf - countSpecies('wolf'));
      for (let i = 0; i < mates; i++) {
        const mPt = findNearbyPackSpot(pt.x, pt.z);
        if (mPt) {
          createOrReuseAnimal('wolf', mPt, {
            isAlpha: false,
            packId,
            flankSign: i === 0 ? -1 : 1,
          });
        }
      }
      return alpha;
    }

    return createOrReuseAnimal(type, pt);
  }

  function populate() {
    for (let i = 0; i < TARGET_ACTIVE_ANIMALS; i++) {
      if (animals.length >= TARGET_ACTIVE_ANIMALS) break;
      spawnAnimal(null, 22, 70);
    }
  }

  function updateEcology() {
    for (let i = animals.length - 1; i >= 0; i--) {
      const a = animals[i];
      if (a.poisonTimer > 0 || a.aggroTimer > 0) continue;
      const dist = Math.hypot(a.x - state.x, a.z - state.z);
      if (dist > DESPAWN_DIST) {
        recycleAnimal(a);
      }
    }

    const missing = TARGET_ACTIVE_ANIMALS - (animals.length + respawnQueue.length);
    const toSpawn = Math.min(2, missing);
    for (let i = 0; i < toSpawn; i++) {
      spawnAnimal(null, 34, 78);
    }
  }

  function rallyWolfPack(alpha, aggroSec = 18, announce = true) {
    alpha.howlTimer = 1.35;
    alpha.howlCooldown = 24 + rng() * 14;
    let rallied = 0;

    for (let i = 0; i < animals.length; i++) {
      const w = animals[i];
      if (w === alpha || w.animalType !== 'wolf') continue;
      const samePack = alpha.packId && w.packId === alpha.packId;
      const closeLone = !w.packId && Math.hypot(w.x - alpha.x, w.z - alpha.z) < 28;
      if (samePack || closeLone) {
        if (closeLone) {
          w.packId = alpha.packId;
          w.flankSign = rallied % 2 === 0 ? -1 : 1;
        }
        w.aggroTimer = Math.max(w.aggroTimer, aggroSec);
        w.fleeTimer = 0;
        rallied++;
      }
    }

    if (announce) {
      showToast(
        rallied > 0
          ? 'Протяжный вой Альфа-волка! Стая сходится и окружает с флангов!'
          : 'В лесу раздался глубокий вой Альфа-волка!'
      );
    }
  }

  function killPreyByWolf(prey, killer) {
    if (!animals.includes(prey)) return;
    const px = prey.x;
    const pz = prey.z;
    const py = getHeightAt(px, pz);
    const preyName = prey.name;

    if (prey.animCtrl) prey.animCtrl.stopForDeath();
    recycleAnimal(prey);
    respawnQueue.push({ timer: 110 + rng() * 80 });

    if (Math.hypot(px - state.x, pz - state.z) < 42) {
      playerAnim.spawnBurst(px, py + 0.35, pz, 'dirt');
    }
    if (tracking) {
      tracking.addTrack({
        x: px,
        z: pz,
        rotY: killer.rotY,
        animalType: prey.animalType,
        wounded: true,
        running: false,
      });
    }

    world.createPickup(px, pz, { itemType: 'resource', itemName: 'Сырое мясо', qty: 1 });
    world.createPickup(px + 0.35, pz + 0.2, { itemType: 'resource', itemName: 'Кость', qty: 1 });

    killer.satiatedTimer = 75;
    killer.aggroTimer = 0;
    if (killer.packId) {
      for (let i = 0; i < animals.length; i++) {
        const w = animals[i];
        if (w !== killer && w.packId === killer.packId && Math.hypot(w.x - px, w.z - pz) < 22) {
          w.satiatedTimer = 60;
        }
      }
    }

    if (Math.hypot(px - state.x, pz - state.z) < 34) {
      showToast(`${killer.name} загнал добычу (${preyName}) — на месте охоты остались мясо и кость`);
    }
  }

  function killAnimal(a, dropOnGround = false) {
    if (!animals.includes(a)) return;

    const spec = getAnimalStats(a);
    const wasAlpha = !!a.isAlpha;
    const wasBear = a.animalType === 'bear';
    const wasHostile = !!a.hostile;
    const packId = a.packId;
    const ax = a.x;
    const az = a.z;
    const ay = getHeightAt(ax, az);

    if (a.animCtrl) a.animCtrl.stopForDeath();
    recycleAnimal(a);
    playerAnim.spawnBurst(ax, ay + 0.45, az, 'dirt');

    if (wasHostile) {
      predatorGraceTimer = Math.max(predatorGraceTimer, wasBear ? 55 : 38);
    }

    const fatNote = spec.fat > 0 ? `, Медвежий жир ×${spec.fat}` : '';
    if (dropOnGround) {
      world.createPickup(ax, az, { itemType: 'resource', itemName: 'Сырое мясо', qty: spec.meat });
      world.createPickup(ax + 0.45, az + 0.15, { itemType: 'resource', itemName: 'Сырая шкура', qty: spec.hide });
      world.createPickup(ax - 0.35, az + 0.35, { itemType: 'resource', itemName: 'Кость', qty: spec.bones });
      if (spec.fat > 0) {
        world.createPickup(ax + 0.2, az - 0.4, { itemType: 'resource', itemName: 'Медвежий жир', qty: spec.fat });
      }
      showToast(`${spec.name} повержен! Подбери мясо ×${spec.meat}, шкуру ×${spec.hide}, кость ×${spec.bones}${fatNote}`);
    } else {
      addItem('Сырое мясо', spec.meat);
      addItem('Сырая шкура', spec.hide);
      addItem('Кость', spec.bones);
      if (spec.fat > 0) addItem('Медвежий жир', spec.fat);
      showToast(`${spec.name} повержен! Мясо ×${spec.meat}, Шкура ×${spec.hide}, Кость ×${spec.bones}${fatNote}`);
    }

    if (wasAlpha && packId) {
      let panicked = 0;
      for (let i = 0; i < animals.length; i++) {
        const w = animals[i];
        if (w.animalType === 'wolf' && w.packId === packId) {
          w.aggroTimer = 0;
          w.fleeTimer = 18;
          w.warned = false;
          panicked++;
        }
      }
      if (panicked > 0) {
        showToast('Вожак убит — оставшиеся волки стаи в панике разбегаются!');
      }
    }

    gainSkill('fitness', wasBear ? 1.5 : wasAlpha ? 0.9 : 0.55);
    respawnQueue.push({ timer: wasBear ? 240 + rng() * 120 : 120 + rng() * 90 });
  }

  function captureAnimal(a) {
    if (!animals.includes(a)) return null;
    const spec = getAnimalStats(a);
    if (a.animCtrl) a.animCtrl.stopForDeath();
    recycleAnimal(a);
    respawnQueue.push({ timer: 120 + rng() * 90 });
    return {
      name: spec.name,
      meat: spec.meat,
      hide: spec.hide,
      bones: spec.bones,
      fat: spec.fat || 0,
      animalType: a.animalType,
    };
  }

  // Для усиленного капкана: наносит тяжёлый урон и удерживает медведя/Альфу на месте
  function trapBigAnimal(a, dmg = 65, holdSec = 6.5) {
    if (!animals.includes(a)) return false;
    a.trappedTimer = Math.max(a.trappedTimer || 0, holdSec);
    a.roarTimer = 0;
    damageAnimal(a, dmg, { fromRanged: true });
    return animals.includes(a);
  }

  function damageAnimal(a, dmg, { poisoned = false, poisonDps = 6.5, poisonSec = 8, fromRanged = false } = {}) {
    if (!animals.includes(a)) return;
    a.hp -= dmg;
    a.drinkTimer = 0;
    a.satiatedTimer = 0;

    const ay = getHeightAt(a.x, a.z);
    if (tracking) {
      tracking.addTrack({
        x: a.x,
        z: a.z,
        rotY: a.rotY,
        animalType: a.animalType,
        isAlpha: a.isAlpha,
        wounded: true,
        poisoned,
        running: true,
      });
    }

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
      a.aggroTimer = a.animalType === 'bear' ? 22 : 16;
      if (a.isAlpha && a.howlCooldown <= 10) {
        rallyWolfPack(a, 16, true);
      } else if (a.animalType === 'wolf' && a.packId) {
        for (let i = 0; i < animals.length; i++) {
          const w = animals[i];
          if (w !== a && w.packId === a.packId && w.fleeTimer <= 0) {
            w.aggroTimer = Math.max(w.aggroTimer, 14);
          }
        }
      }
      showToast(
        poisoned
          ? `${a.name} ранен и отравлен ядом (${Math.ceil(a.hp)} HP)!`
          : `${a.name} ранен (${Math.ceil(a.hp)} HP) — он в ярости!`
      );
    } else {
      a.fleeTimer = 10;
      showToast(
        poisoned
          ? `${a.name} отравлен ядом (${Math.ceil(a.hp)} HP) — иди по зелёному следу!`
          : `${a.name} ранен (${Math.ceil(a.hp)} HP) и убегает — ищи кровавый след!`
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
    if (dist > st.reach + a.radius * 0.45) {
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
      if (isClimbing() || isSleeping() || isSailing()) return;
      if (meleeCooldown > 0) return;

      const found = findNearestTargetInReach();
      if (found) {
        if (found.kind === 'snake') strikeSnake(found.target, found.weapon);
        else strikeAnimal(found.target, found.weapon);
        return;
      }

      // Даже если рядом нет животного, выполняем реальный выпад/удар экипированным оружием в воздух
      const handWeapon = state.tools.find(
        (t) =>
          (t.slot === 'handR' || t.slot === 'handL') &&
          (t.toolType === 'spear' || t.toolType === 'axe' || t.toolType === 'knife') &&
          t.durability > 0
      );
      if (!handWeapon) return;
      const st = getWeaponStats(handWeapon);
      const swingCost = Math.max(3, Math.round(st.stamina * 0.55));
      if (state.stats.stamina < swingCost) {
        showToast('Слишком устал для удара — переведи дух');
        return;
      }
      state.stats.stamina = clamp(state.stats.stamina - swingCost);
      playerAnim.play('chop');
      if (onAirSwing) onAirSwing();
      meleeCooldown = 0.44;
    };
  }

  function interactWithAnimal(a) {
    const w = getActiveMeleeWeapon();
    const st = getWeaponStats(w);
    const status = `${Math.ceil(a.hp)}/${a.maxHp} HP${a.poisonTimer > 0 ? ' · отравлен ядом' : ''}${a.trappedTimer > 0 ? ' · в капкане!' : ''}`;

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
        hint: 'стой тихо и стреляй',
        run: () => showToast('Не беги к дичи — стой на месте, возьми лук и стреляй'),
      });
    }

    const sub =
      a.animalType === 'bear'
        ? `${status} · Хозяин леса — замани в усиленный капкан или стреляй отравленными стрелами`
        : a.isAlpha
          ? `${status} · Вожак стаи — убей его, чтобы разогнать остальных волков`
          : a.hostile
            ? `${status} · Хищник — боится факела, костра и не пройдёт через частокол`
            : `${status} · Пугливая добыча — выходит на водопой утром и вечером`;

    openActionMenu(a.name, sub, actions);
  }

  function probeArrowHit(ax, ay, az) {
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (a.hp <= 0) continue;
      const spec = getAnimalStats(a);
      const scale = a.isAlpha ? 1.2 : 1.0;
      const groundY = getHeightAt(a.x, a.z);
      const horiz = Math.hypot(ax - a.x, az - a.z);
      const vert = Math.abs(ay - (groundY + spec.hitHeight * 0.6 * scale));
      if (horiz < spec.hitRadius * scale + 0.35 && vert < spec.hitHeight * 0.85 * scale + 0.35) {
        return true;
      }
    }
    return false;
  }

  function checkArrowHit(ax, ay, az, { damage = 32, isPoisoned = false } = {}) {
    for (const a of animals) {
      const spec = getAnimalStats(a);
      const scale = a.isAlpha ? 1.2 : 1.0;
      const groundY = getHeightAt(a.x, a.z);
      const horiz = Math.hypot(ax - a.x, az - a.z);
      const vert = Math.abs(ay - (groundY + spec.hitHeight * 0.6 * scale));
      if (horiz < spec.hitRadius * scale + 0.35 && vert < spec.hitHeight * 0.85 * scale + 0.35) {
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

  function clampAllToBounds() {
    const safeLimit = ANIMAL_HALF_LIMIT - 4;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (Math.abs(a.x) > ANIMAL_HALF_LIMIT || Math.abs(a.z) > ANIMAL_HALF_LIMIT) {
        a.x = THREE.MathUtils.clamp(a.x, -safeLimit, safeLimit);
        a.z = THREE.MathUtils.clamp(a.z, -safeLimit, safeLimit);
        a.homeX = THREE.MathUtils.clamp(a.homeX, -safeLimit, safeLimit);
        a.homeZ = THREE.MathUtils.clamp(a.homeZ, -safeLimit, safeLimit);
        const y = getHeightAt(a.x, a.z);
        if (a.mesh) a.mesh.position.set(a.x, y, a.z);
      }
    }
  }

  function moveAnimal(a, angle, speed, dt) {
    const limit = ANIMAL_HALF_LIMIT;
    const nx = THREE.MathUtils.clamp(a.x + Math.sin(angle) * speed * dt, -limit, limit);
    const nz = THREE.MathUtils.clamp(a.z + Math.cos(angle) * speed * dt, -limit, limit);

    if (getPondFactor(nx, nz) <= 8.6 || getHeightAt(nx, nz) <= WATER_LEVEL + 0.05) {
      return false;
    }

    for (let i = 0; i < world.colliders.length; i++) {
      const c = world.colliders[i];
      if (!c.ref || c.ref.kind !== 'camp_struct') continue;
      const minD = c.radius + a.radius * 0.6;
      if (Math.hypot(nx - c.x, nz - c.z) < minD) {
        return false;
      }
    }

    a.x = nx;
    a.z = nz;
    return true;
  }

  function findPackLeader(a) {
    if (!a.packId || a.isAlpha) return null;
    for (let i = 0; i < animals.length; i++) {
      const cand = animals[i];
      if (cand.isAlpha && cand.packId === a.packId) return cand;
    }
    return null;
  }

  function findNearestPreyForWolf(wolf, maxDist = 24) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < animals.length; i++) {
      const p = animals[i];
      if (p.animalType !== 'hare' && p.animalType !== 'deer') continue;
      if (p.hp <= 0) continue;
      const d = Math.hypot(p.x - wolf.x, p.z - wolf.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best ? { prey: best, dist: bestD } : null;
  }

  function findNearestWolfForPrey(prey, maxDist = 11.5) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < animals.length; i++) {
      const w = animals[i];
      if ((w.animalType !== 'wolf' && w.animalType !== 'bear') || w.fleeTimer > 0) continue;
      const d = Math.hypot(w.x - prey.x, w.z - prey.z);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  function turnAngle(cur, target, maxStep) {
    const twoPi = Math.PI * 2;
    const diff = ((((target - cur + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
    return cur + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
  }

  function update(dt, now) {
    if (meleeCooldown > 0) meleeCooldown = Math.max(0, meleeCooldown - dt);
    if (predatorGraceTimer > 0) predatorGraceTimer = Math.max(0, predatorGraceTimer - dt);
    updatePoisonPuffs(dt);

    const playerMoved = Math.hypot(state.x - prevPlayerX, state.z - prevPlayerZ);
    prevPlayerX = state.x;
    prevPlayerZ = state.z;
    const playerStanding = playerMoved < 0.015;
    const noiseMult = state.sprinting ? 1.45 : playerStanding ? 0.72 : 1.0;

    for (let i = respawnQueue.length - 1; i >= 0; i--) {
      respawnQueue[i].timer -= dt;
      if (respawnQueue[i].timer <= 0) {
        respawnQueue.splice(i, 1);
        spawnAnimal(null, 36, 78);
      }
    }

    ecologyTimer -= dt;
    if (ecologyTimer <= 0) {
      ecologyTimer = 1.4;
      updateEcology();
    }

    const startSafe = isStartSafeActive();
    const playerSafe = isClimbing() || isSleeping() || isSailing();
    const litTorch = getHandTorch ? getHandTorch(true) : null;
    const hour = (state.timeMinutes / 60) % 24;
    const isNight = hour < 5.5 || hour > 20.5;
    const waterSlot =
      hour >= 6.0 && hour <= 9.5
        ? state.day * 2
        : hour >= 17.5 && hour <= 20.5
          ? state.day * 2 + 1
          : -1;

    const pendingPreyKills = [];

    for (let i = animals.length - 1; i >= 0; i--) {
      const a = animals[i];
      const spec = getAnimalStats(a);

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
      if (a.huntAttackCd > 0) a.huntAttackCd -= dt;
      if (a.satiatedTimer > 0) a.satiatedTimer -= dt;
      if (a.fleeTimer > 0) a.fleeTimer -= dt;
      if (a.aggroTimer > 0) a.aggroTimer -= dt;
      if (a.howlCooldown > 0) a.howlCooldown -= dt;
      if (a.roarTimer > 0) a.roarTimer -= dt;
      if (a.trappedTimer > 0) a.trappedTimer -= dt;
      if (a.spikeCd > 0) a.spikeCd -= dt;

      const dxP = state.x - a.x;
      const dzP = state.z - a.z;
      const distP = Math.hypot(dxP, dzP);

      if (distP > 58 && a.poisonTimer <= 0 && a.aggroTimer <= 0) continue;

      // Оборонительные колья лагеря
      if (a.hostile && !(a.spikeCd > 0) && !(a.trappedTimer > 0)) {
        let hitSpike = null;
        for (let si = 0; si < world.interactables.length; si++) {
          const o = world.interactables[si];
          if (o.kind !== 'camp_struct' || o.structType !== 'spikes' || o.hp <= 0) continue;
          if (Math.hypot(o.x - a.x, o.z - a.z) > 2.5) continue;
          const pts = o.colliders && o.colliders.length ? o.colliders : [o];
          if (pts.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < a.radius + 0.58)) {
            hitSpike = o;
            break;
          }
        }
        if (hitSpike) {
          a.spikeCd = 1.8;
          hitSpike.hp = Math.max(0, hitSpike.hp - (a.animalType === 'bear' ? 35 : 20));
          damageAnimal(a, 28, { fromRanged: true });
          if (!animals.includes(a)) continue;
          a.fleeTimer = a.animalType === 'bear' ? 1.4 : 3.2;
          showToast(`${a.name} напоролся на оборонительные колья (−28 HP)!`);
        }
      }

      let speed = spec.walkSpeed;
      let targetAngle = a.wanderAngle;
      let isHowling = false;
      let isDrinking = false;
      let isRearing = false;
      let isGrazing = false;

      const nearFire = a.hostile
        ? world.campfires.find((f) => f.fuel > 0 && Math.hypot(f.x - a.x, f.z - a.z) < 6.0) ||
          world.interactables.find(
            (o) =>
              o.kind === 'camp_struct' &&
              o.structType === 'torch_stand' &&
              o.lit &&
              o.fuel > 0 &&
              Math.hypot(o.x - a.x, o.z - a.z) < 6.8
          )
        : null;

      if (a.trappedTimer > 0) {
        // Зверь зажат в усиленном капкане: не может двигаться, рычит на месте
        speed = 0;
        isRearing = a.animalType === 'bear';
        targetAngle = Math.atan2(dxP, dzP);
        if (!playerSafe && distP <= spec.attackDist * 0.9 && a.attackCooldown <= 0) {
          a.attackCooldown = 1.8;
          if (a.animCtrl) a.animCtrl.playAttack();
          damagePlayer(Math.round(spec.damage * 0.75), `${a.name} огрызается из капкана! Отойди и бей издали`);
        }
      } else if (a.howlTimer > 0) {
        a.howlTimer -= dt;
        speed = 0;
        isHowling = true;
        targetAngle = Math.atan2(dxP, dzP);
      } else if (nearFire && !(a.animalType === 'bear' && a.aggroTimer > 0)) {
        targetAngle = Math.atan2(a.x - nearFire.x, a.z - nearFire.z);
        speed = spec.runSpeed * 0.85;
        a.drinkTimer = 0;
      } else if (a.fleeTimer > 0) {
        targetAngle = Math.atan2(-dxP, -dzP);
        speed = a.hp < a.maxHp * 0.65 ? spec.runSpeed * 0.82 : spec.runSpeed;
        a.drinkTimer = 0;
        a.grazeTimer = 0;
      } else if (a.hostile) {
        const baseDetect = a.animalType === 'wolf' && isNight ? spec.detectDist * 1.3 : spec.detectDist;
        const satiatedMult = a.satiatedTimer > 0 ? 0.42 : 1.0;
        const scentInfo = getSpoiledScentInfo(state);
        const scentMult =
          (a.animalType === 'wolf' || a.animalType === 'bear') ? scentInfo.detectMult : 1.0;
        const detect = baseDetect * noiseMult * satiatedMult * scentMult;

        const canUnprovokedAggro =
          !playerSafe &&
          !startSafe &&
          (predatorGraceTimer <= 0 || distP < 3.0);

        const huntTarget =
          a.animalType === 'wolf' && a.aggroTimer <= 0 && a.satiatedTimer <= 0
            ? findNearestPreyForWolf(a, 24)
            : null;

        if (!playerSafe && litTorch && distP < 7.5 && !a.isAlpha && a.animalType !== 'bear') {
          targetAngle = Math.atan2(-dxP, -dzP);
          speed = spec.runSpeed * 0.9;
          if (!a.warned) {
            a.warned = true;
            showToast(`${a.name} отступает от огня твоего факела!`);
          }
        } else if (huntTarget && (distP > 7.0 || !canUnprovokedAggro)) {
          const prey = huntTarget.prey;
          a.drinkTimer = 0;
          targetAngle = Math.atan2(prey.x - a.x, prey.z - a.z);
          speed = huntTarget.dist < 16 ? spec.runSpeed * 1.15 : spec.runSpeed * 0.92;

          if (huntTarget.dist <= 1.55 && a.huntAttackCd <= 0) {
            a.huntAttackCd = 1.15;
            if (a.animCtrl) a.animCtrl.playAttack();
            prey.hp -= a.isAlpha ? 28 : 22;
            prey.fleeTimer = 5.5;
            if (tracking) {
              tracking.addTrack({
                x: prey.x,
                z: prey.z,
                rotY: prey.rotY,
                animalType: prey.animalType,
                wounded: true,
                running: true,
              });
            }
            if (prey.hp <= 0) {
              pendingPreyKills.push({ prey, killer: a });
            }
          }
        } else if (
          a.animalType === 'bear' &&
          a.aggroTimer <= 0 &&
          canUnprovokedAggro &&
          distP < detect &&
          distP > 6.2 &&
          !state.sprinting
        ) {
          // Медведь встаёт на дыбы и предупреждает рёвом — даёт шанс спокойно отступить
          targetAngle = Math.atan2(dxP, dzP);
          speed = 0;
          isRearing = true;
          if (!a.warned) {
            a.warned = true;
            a.roarTimer = 2.0;
            if (a.animCtrl) a.animCtrl.playAttack();
            showToast('Глухой рёв бурого медведя! Медленно отступай и не подходи ближе');
          }
        } else if (
          a.animalType === 'boar' &&
          a.aggroTimer <= 0 &&
          canUnprovokedAggro &&
          distP < detect &&
          distP > 4.2 &&
          !state.sprinting
        ) {
          targetAngle = Math.atan2(dxP, dzP);
          speed = 0.25;
          if (!a.warned) {
            a.warned = true;
            showToast('Дикий кабан хрюкает и роет землю — отойди, пока не бросился!');
          }
        } else if (
          !playerSafe &&
          ((canUnprovokedAggro && distP < detect) || a.aggroTimer > 0) &&
          distP < 30
        ) {
          a.drinkTimer = 0;
          if ((a.animalType === 'boar' || a.animalType === 'bear') && a.aggroTimer <= 0) {
            a.aggroTimer = a.animalType === 'bear' ? 16 : 10;
          }
          const directAngle = Math.atan2(dxP, dzP);

          if (a.isAlpha && a.howlCooldown <= 0 && distP > 5.5) {
            rallyWolfPack(a, 18, true);
            speed = 0;
            isHowling = true;
            targetAngle = directAngle;
          } else {
            const flankOffset =
              a.animalType === 'wolf' && !a.isAlpha && a.flankSign && distP > 3.2 && distP < 16
                ? a.flankSign * 0.56
                : 0;
            targetAngle = directAngle + flankOffset;
            speed = spec.runSpeed;

            if (!a.warned) {
              a.warned = true;
              showToast(
                a.animalType === 'bear'
                  ? 'Бурый медведь с рёвом бросается на тебя!'
                  : a.isAlpha
                    ? 'Альфа-волк взял твой след!'
                    : a.animalType === 'wolf'
                      ? 'Рычание в лесу — серый волк заметил тебя!'
                      : 'Хриплый визг — дикий кабан идёт на таран!'
              );
            }
            if (distP <= spec.attackDist && a.attackCooldown <= 0) {
              a.attackCooldown = a.animalType === 'bear' ? 1.85 : a.isAlpha ? 1.45 : 1.65;
              if (a.animCtrl) a.animCtrl.playAttack();
              const trauma =
                a.animalType === 'bear'
                  ? { bleed: 46, injury: 38, reason: 'Тяжёлый удар медвежьей лапы — сильное кровотечение и ушиб!' }
                  : a.isAlpha
                    ? { bleed: 42, injury: 18, reason: 'Альфа-волк глубоко рванул клыками — сильное кровотечение!' }
                    : a.animalType === 'wolf'
                      ? { bleed: 32, injury: 12, reason: 'Волк разорвал кожу — началось кровотечение!' }
                      : { bleed: 18, injury: 28, reason: 'Удар кабана оставил ушиб и рваную рану!' };
              damagePlayer(spec.damage, `${a.name} атаковал тебя! (−${spec.damage} здоровья)`, 0, trauma);
            }
          }
        } else if (isClimbing() && distP < 8) {
          targetAngle = Math.atan2(dxP, dzP) + Math.PI / 2;
          speed = spec.walkSpeed * 1.1;
        } else {
          if (distP > detect + 5) a.warned = false;

          if (a.isAlpha && isNight && !startSafe && !playerSafe && predatorGraceTimer <= 0 && distP < 34 && a.howlCooldown <= 0) {
            rallyWolfPack(a, 12, true);
            speed = 0;
            isHowling = true;
          } else {
            const leader = a.animalType === 'wolf' ? findPackLeader(a) : null;
            if (leader) {
              const fAng = leader.rotY + a.flankSign * 1.35;
              const tx = leader.x + Math.sin(fAng) * 4.2;
              const tz = leader.z + Math.cos(fAng) * 4.2;
              const dLead = Math.hypot(tx - a.x, tz - a.z);
              if (dLead > 2.2) {
                targetAngle = Math.atan2(tx - a.x, tz - a.z);
                speed = dLead > 7 ? spec.runSpeed * 0.78 : spec.walkSpeed * 1.1;
              } else {
                targetAngle = leader.rotY;
                speed = spec.walkSpeed * 0.8;
              }
            } else if ((a.animalType === 'boar' || a.animalType === 'bear') && waterSlot !== -1 && a.wateredSlot !== waterSlot) {
              const pond = getNearestPondCenter ? getNearestPondCenter(a.x, a.z) : null;
              if (pond && Number.isFinite(pond.x) && Math.hypot(pond.x - a.x, pond.z - a.z) < 50) {
                if (getPondFactor(a.x, a.z) <= 11.6 || getHeightAt(a.x, a.z) <= WATER_LEVEL + 0.38) {
                  if (a.drinkTimer <= 0) a.drinkTimer = 5 + rng() * 4;
                  a.drinkTimer -= dt;
                  speed = 0;
                  isDrinking = true;
                  targetAngle = Math.atan2(pond.x - a.x, pond.z - a.z);
                  if (a.drinkTimer <= 0) a.wateredSlot = waterSlot;
                } else {
                  targetAngle = Math.atan2(pond.x - a.x, pond.z - a.z);
                  speed = spec.walkSpeed;
                }
              }
            } else {
              a.wanderTimer -= dt;
              if (a.wanderTimer <= 0) {
                a.wanderTimer = 2.5 + rng() * 3.5;
                const distHome = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
                a.wanderAngle =
                  distHome > 22 ? Math.atan2(a.homeX - a.x, a.homeZ - a.z) : rng() * Math.PI * 2;
              }
              targetAngle = a.wanderAngle;
            }
          }
        }
      } else {
        // Мирные животные (олень, заяц)
        const nearPred = findNearestWolfForPrey(a, 11.5);
        const spookDist = spec.detectDist * noiseMult;

        if (nearPred) {
          a.drinkTimer = 0;
          a.grazeTimer = 0;
          a.fleeTimer = 2.2;
          targetAngle = Math.atan2(a.x - nearPred.x, a.z - nearPred.z);
          speed = a.hp < a.maxHp * 0.7 ? spec.runSpeed * 0.82 : spec.runSpeed;
        } else if (!playerSafe && distP < spookDist) {
          a.drinkTimer = 0;
          a.grazeTimer = 0;
          a.fleeTimer = 2.2;
          targetAngle = Math.atan2(-dxP, -dzP);
          speed = a.hp < a.maxHp * 0.7 ? spec.runSpeed * 0.82 : spec.runSpeed;
        } else if (waterSlot !== -1 && a.wateredSlot !== waterSlot) {
          a.grazeTimer = 0;
          const pond = getNearestPondCenter ? getNearestPondCenter(a.x, a.z) : null;
          if (pond && Number.isFinite(pond.x) && Math.hypot(pond.x - a.x, pond.z - a.z) < 55) {
            if (getPondFactor(a.x, a.z) <= 11.6 || getHeightAt(a.x, a.z) <= WATER_LEVEL + 0.38) {
              if (a.drinkTimer <= 0) a.drinkTimer = 6 + rng() * 4;
              a.drinkTimer -= dt;
              speed = 0;
              isDrinking = true;
              targetAngle = Math.atan2(pond.x - a.x, pond.z - a.z);
              if (a.drinkTimer <= 0) a.wateredSlot = waterSlot;
            } else {
              targetAngle = Math.atan2(pond.x - a.x, pond.z - a.z);
              speed = spec.walkSpeed;
            }
          } else {
            a.wateredSlot = waterSlot;
          }
        } else if (a.grazeTimer > 0) {
          // Спокойная пастьба / осмотр (для оленя — чередование Graze и Idle, для зайца — Idle)
          a.grazeTimer -= dt;
          speed = 0;
          isGrazing = a.animalType === 'deer' && a.grazeTimer > 1.2;
          targetAngle = a.wanderAngle;
        } else {
          a.wanderTimer -= dt;
          if (a.wanderTimer <= 0) {
            a.wanderTimer = 2.0 + rng() * 4.0;
            const distHome = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
            a.wanderAngle =
              distHome > 20 ? Math.atan2(a.homeX - a.x, a.homeZ - a.z) : rng() * Math.PI * 2;
            if (a.animalType === 'deer' && rng() < 0.45) {
              a.grazeTimer = 3.2 + rng() * 2.8;
            } else if (a.animalType === 'hare' && rng() < 0.35) {
              a.grazeTimer = 1.6 + rng() * 2.0;
            }
          }
          targetAngle = a.wanderAngle;
        }
      }

      if (a.baitPullTimer > 0) {
        a.baitPullTimer = Math.max(0, a.baitPullTimer - dt);
        if (a.aggroTimer <= 0 && a.fleeTimer <= 0 && speed > 0.05) {
          speed = Math.min(spec.runSpeed * 0.85, speed * 1.32);
        }
      }

      // Никогда не убегать сквозь границу мира: ближе 16 м к барьеру разворачиваемся вдоль границы или внутрь карты
      if (speed > 0.05) {
        const steered = steerAwayFromWorldEdge(a.x, a.z, targetAngle, 16);
        if (steered !== targetAngle) {
          targetAngle = steered;
          a.wanderAngle = steered;
        }
        const moved = moveAnimal(a, targetAngle, speed, dt);
        if (!moved) {
          if (!moveAnimal(a, targetAngle + 0.9, speed * 0.8, dt)) {
            moveAnimal(a, targetAngle - 0.9, speed * 0.8, dt);
          }
          a.wanderAngle += Math.PI * 0.65;
        } else if (tracking && distP < 48) {
          a.trackDist += speed * dt;
          const isWounded = a.hp < a.maxHp * 0.78;
          const isPois = a.poisonTimer > 0;
          const isRun = speed > spec.walkSpeed + 0.8;
          const stepGap = isWounded || isPois ? 1.55 : isRun ? 2.1 : 2.9;
          if (a.trackDist >= stepGap) {
            a.trackDist = 0;
            tracking.addTrack({
              x: a.x,
              z: a.z,
              rotY: targetAngle,
              animalType: a.animalType,
              isAlpha: a.isAlpha,
              wounded: isWounded,
              poisoned: isPois,
              running: isRun,
            });
          }
        }
      }

      // Жёсткий кламп всех живых животных строго внутри доступной зоны (PLAYABLE_HALF_LIMIT - 9 м)
      const clampedPos = clampToAnimalBounds(a.x, a.z);
      a.x = clampedPos.x;
      a.z = clampedPos.z;

      const turnSpeed = speed > spec.walkSpeed + 0.8 ? 9.0 : 5.2;
      a.rotY = turnAngle(a.rotY, targetAngle, dt * turnSpeed);
      const y = getHeightAt(a.x, a.z);
      const shakeX = a.trappedTimer > 0 ? Math.sin(now * 0.04) * 0.06 : 0;
      a.mesh.position.set(a.x + shakeX, y, a.z);
      a.mesh.rotation.y = a.rotY;

      const rearPivot = a.mesh.userData.rearPivot;
      if (rearPivot) {
        const targetRear = isRearing ? -0.68 : 0;
        rearPivot.rotation.x += (targetRear - rearPivot.rotation.x) * Math.min(1, dt * 6);
      }

      const headPivot = a.mesh.userData.headPivot;
      if (headPivot) {
        const targetPitch = isHowling ? -0.68 : isDrinking || isGrazing ? 0.58 : isRearing ? -0.22 : 0;
        headPivot.rotation.x += (targetPitch - headPivot.rotation.x) * Math.min(1, dt * 7);
      }

      if (a.animCtrl) {
        if (a.hp > 0 && a.mesh.visible && distP <= 60) {
          const animState =
            a.animalType === 'deer' && (isGrazing || isDrinking) ? 'Graze' : null;
          a.animCtrl.update(dt, {
            state: animState,
            speed,
            walkSpeed: spec.walkSpeed,
            runSpeed: spec.runSpeed,
          });
        }
      } else if (a.glbMixer) {
        const isFast = speed > spec.walkSpeed + 0.9;
        const target = speed < 0.1 ? a.glbActions.idle : isFast ? a.glbActions.run : a.glbActions.walk;
        if (target && a.glbCurrent !== target) {
          target.reset().play();
          if (a.glbCurrent) a.glbCurrent.crossFadeTo(target, 0.2, false);
          a.glbCurrent = target;
        }
        a.glbMixer.update(dt * (isFast ? 1.15 : 0.95));
      } else {
        const legs = a.mesh.userData.legs;
        if (legs && legs.length === 4) {
          if (speed < 0.1) {
            for (let l = 0; l < 4; l++) legs[l].rotation.x *= 0.85;
          } else {
            a.phase += dt * (4 + speed * 2.3);
            const amp = speed > spec.walkSpeed + 1 ? 0.65 : 0.32;
            legs[0].rotation.x = Math.sin(a.phase) * amp;
            legs[1].rotation.x = -Math.sin(a.phase) * amp;
            legs[2].rotation.x = -Math.sin(a.phase) * amp;
            legs[3].rotation.x = Math.sin(a.phase) * amp;
          }
        }
      }

      const hpBar = a.mesh.userData.hpBar;
      if (hpBar) {
        const showBar = a.hp < a.maxHp || a.poisonTimer > 0 || a.trappedTimer > 0;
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

    for (let i = 0; i < pendingPreyKills.length; i++) {
      killPreyByWolf(pendingPreyKills[i].prey, pendingPreyKills[i].killer);
    }

    if (btnAttack) {
      const handWeapon = state.tools.find(
        (t) =>
          (t.slot === 'handR' || t.slot === 'handL') &&
          (t.toolType === 'spear' || t.toolType === 'axe' || t.toolType === 'knife') &&
          t.durability > 0
      );
      const bowInHand = state.tools.some(
        (t) => (t.slot === 'handR' || t.slot === 'handL') && t.toolType === 'bow' && t.durability > 0
      );
      if (playerSafe || !handWeapon || bowInHand) {
        btnAttack.classList.add('hidden');
      } else {
        const target = findNearestTargetInReach();
        const lblEl = btnAttack.querySelector('.atk-label');
        if (target) {
          if (lblEl) lblEl.textContent = target.stats.label;
          else btnAttack.textContent = `Удар: ${target.stats.label}`;
          btnAttack.classList.add('has-target');
          btnAttack.classList.toggle('poisoned', !!(handWeapon.poisonCharges > 0));
        } else {
          if (lblEl) lblEl.textContent = 'Удар';
          else btnAttack.textContent = 'Удар';
          btnAttack.classList.remove('has-target');
          btnAttack.classList.toggle('poisoned', !!(handWeapon.poisonCharges > 0));
        }
        btnAttack.classList.remove('hidden');
      }
    }
  }

  populate();

  return {
    animals,
    interactWithAnimal,
    checkArrowHit,
    probeArrowHit,
    clampAllToBounds,
    update,
    captureAnimal,
    trapBigAnimal,
    applyGlbModels,
    applyAnimalModels,
  };
}