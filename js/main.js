import * as THREE from 'three';
import { createWorld, getPondFactor, getNearestPondCenter } from './world.js';
import {
  RECIPES,
  getSkillLevel,
  getRecipeIngredients,
  countAvailable,
  canCraft,
  consumeIngredients,
  buildTool,
} from './craft.js';
import { getHandVisualState, updateHandsUI, openHandPicker } from './hands.js';
import { createToolMesh, createResourceMesh, createFrontPackMesh } from './models.js';
import { createRadialCraftUI } from './radialCraft.js';
import { createSleepSystem } from './sleep.js';
import { createWeatherSystem } from './weather.js';
import { runGraphicsPreload } from './graphics.js';
import { createGraphicsConfig } from './graphicsConfig.js';
import { createVisualsSystem } from './visuals.js';
import { createAssetLoader } from './assetLoader.js';
import {
  createPackStashSystem,
  HUNGER_WEAK_THRESHOLD,
  THIRST_NO_SPRINT_THRESHOLD,
} from './packStash.js';
import { createNavigationSystem } from './navigation.js';
import { createPlayerAnimator } from './animations.js';
import { createPlayerModel } from './playerModel.js';
import { createAnimalModelsManager } from './animalModels.js';
import { createEnvModelsManager } from './envModels.js';
import { createClimbSystem } from './climbing.js';
import { createWildlifeSystem } from './wildlife.js';
import { createFaunaSystem } from './fauna.js';
import { createRadialActionUI } from './radialAction.js';
import { createTacticalInventoryUI } from './tacticalInventory.js';
import { createHudController } from './hudController.js';
import { createFishingSystem } from './fishing.js';
import { createTrapSystem } from './traps.js';
import { createCraftMinigame } from './craftMinigame.js';
import { createAudioSystem } from './audio.js';
import { createMenuSystem } from './menus.js';
import { createSaveSystem } from './save.js';
import { createSurvivalSystem, HEAL_ITEMS } from './survival.js';
import { createCampSystem } from './camp.js';
import { createTrackingSystem } from './tracking.js';
import { createRaftSystem } from './raft.js';
import { createBowAimSystem, ARROW_GRAVITY, computeArrowVelocity } from './bowAim.js';
import { initSafeAreaSupport } from './safeArea.js';
import { mergeGroupByMaterial, disposeOwnedGeometries } from './meshMerge.js';
import { createForestrySystem } from './forestry.js';
import { rollBarkHarvest, hasTinderInInventory, consumeOneTinder } from './barkSystem.js';

initSafeAreaSupport();

// === 1. СЦЕНА, РЕНДЕР И КАМЕРА ===
const canvas = document.getElementById('game-canvas');
const isMobileDevice =
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
  (/Macintosh/i.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1);
const rawDpr = window.devicePixelRatio || 1;
const renderer = new THREE.WebGLRenderer({
  canvas,
  // На Retina-смартфонах (DPR >= 2) отключение 4× MSAA экономит ~35–50 МБ VRAM в iOS Safari без заметной потери чёткости
  antialias: !(isMobileDevice && rawDpr >= 2),
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(rawDpr, isMobileDevice ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fa89b);
scene.fog = new THREE.FogExp2(0x8fa89b, 0.011);

let camera;
let cameraYaw = Math.PI / 4;
let camMode = 'third'; // 'third' (от 3-го лица) | 'top' (высокий перспективный обзор)
let camPitch = 0.27;
let camDist = 5.6;

function getBaseCameraFov() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 1 ? 64 : 56;
}

function setupCamera() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera = new THREE.PerspectiveCamera(getBaseCameraFov(), aspect, 0.12, 340);
}
setupCamera();

function positionCamera(targetX, targetY, targetZ, distOverride = null, pitchOverride = null) {
  const isThird = camMode === 'third';
  const pitch = pitchOverride !== null ? pitchOverride : isThird ? camPitch : 0.78;
  const dist = distOverride !== null ? distOverride : isThird ? camDist : 19.5;
  const hDist = Math.cos(pitch) * dist;
  const vDist = Math.sin(pitch) * dist;

  const cx = targetX + Math.sin(cameraYaw) * hDist;
  const cz = targetZ + Math.cos(cameraYaw) * hDist;
  const groundAtCam = world.getHeightAt(cx, cz);
  const cy = Math.max(groundAtCam + 0.55, targetY + vDist);

  camera.position.set(cx, cy, cz);
  camera.lookAt(targetX, targetY, targetZ);
}

window.addEventListener('resize', () => {
  if (isMobileDevice) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  if (typeof bowAim === 'undefined' || !bowAim || !bowAim.isActive()) {
    camera.fov = getBaseCameraFov();
  }
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
});

const hemiLight = new THREE.HemisphereLight(0x88b8e8, 0x283820, 0.42);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff3d8, 2.35);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1536, 1536);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 165;
const sCam = 40;
sunLight.shadow.camera.left = -sCam;
sunLight.shadow.camera.right = sCam;
sunLight.shadow.camera.top = sCam;
sunLight.shadow.camera.bottom = -sCam;
sunLight.shadow.bias = -0.00045;
sunLight.shadow.normalBias = 0.032;
scene.add(sunLight);
scene.add(sunLight.target);

// === 2. МИР, ПЕРСОНАЖ И 3D-ЭКИПИРОВКА ===
const audio = createAudioSystem();
document.addEventListener('click', (e) => {
  if (e.target.closest('button')) audio.playSfx('click');
});
const world = createWorld(scene);
const gfx = createGraphicsConfig({ renderer, scene, sunLight });
const visuals = createVisualsSystem({ renderer, scene, camera, world, sunLight, hemiLight, gfx });


function createPlayerMesh() {
  const group = new THREE.Group();
  const matSkin = new THREE.MeshStandardMaterial({ color: 0xd9b391, flatShading: true });
  const matCoat = new THREE.MeshStandardMaterial({ color: 0x4f5d47, flatShading: true });
  const matPants = new THREE.MeshStandardMaterial({ color: 0x383a36, flatShading: true });
  const matPack = new THREE.MeshStandardMaterial({ color: 0x735238, flatShading: true });
  const matRope = new THREE.MeshStandardMaterial({ color: 0xcab287, flatShading: true });
  const matBelt = new THREE.MeshStandardMaterial({ color: 0x5c3c24, flatShading: true });
  const matStick = new THREE.MeshStandardMaterial({ color: 0x6e4e34, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.34), matCoat);
  body.position.y = 1.05;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), matSkin);
  head.position.y = 1.65;
  head.castShadow = true;
  group.add(head);

  // Пояс (скрыт до крафта)
  const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.11, 0.39), matBelt);
  beltMesh.position.set(0, 0.74, 0);
  beltMesh.visible = false;
  group.add(beltMesh);

  // Слоты на поясе (слева и справа на бёдрах)
  const beltSlotR = new THREE.Group();
  beltSlotR.position.set(0.34, 0.72, 0.03);
  beltSlotR.rotation.set(0.15, 0, -0.2);
  beltSlotR.scale.setScalar(0.76);
  group.add(beltSlotR);

  const beltSlotL = new THREE.Group();
  beltSlotL.position.set(-0.34, 0.72, 0.03);
  beltSlotL.rotation.set(0.15, 0, 0.2);
  beltSlotL.scale.setScalar(0.76);
  group.add(beltSlotL);

  // Рюкзак (скрыт до крафта)
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.24), matPack);
  pack.position.set(0, 1.08, -0.26);
  pack.castShadow = true;
  pack.visible = false;
  group.add(pack);

  // Нагрудный рюкзак (спереди — компактный скруглённый подсумок в стиле survivor.glb)
  const frontPack = createFrontPackMesh();
  frontPack.position.set(0, 1.04, 0.21);
  frontPack.visible = false;
  group.add(frontPack);

  // Большой походный рюкзак (на спине) + скатка шалаша сверху
  const matBigPack = new THREE.MeshStandardMaterial({ color: 0x4b5c3a, roughness: 0.88 });
  const bigPack = new THREE.Group();
  const bigBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.78, 0.32), matBigPack);
  bigBody.position.set(0, 1.18, -0.32);
  bigBody.castShadow = true;
  bigPack.add(bigBody);
  const bigPocket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.1), matPack);
  bigPocket.position.set(0, 0.96, -0.5);
  bigPack.add(bigPocket);
  bigPack.visible = false;
  group.add(bigPack);

  const shelterRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.66, 8), matCoat);
  shelterRoll.rotation.z = Math.PI / 2;
  shelterRoll.position.set(0, 1.63, -0.32);
  shelterRoll.castShadow = true;
  shelterRoll.visible = false;
  group.add(shelterRoll);

  // Диагональная верёвочная лямка
  const slingStrap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.88, 0.38), matRope);
  slingStrap.position.set(0, 1.08, 0);
  slingStrap.rotation.z = 0.58;
  slingStrap.visible = false;
  group.add(slingStrap);

  // Инструменты на лямке за спиной
  const shoulderSlotA = new THREE.Group();
  shoulderSlotA.position.set(-0.14, 1.05, -0.24);
  shoulderSlotA.rotation.set(0.15, 0, -0.45);
  group.add(shoulderSlotA);

  const shoulderSlotB = new THREE.Group();
  shoulderSlotB.position.set(0.14, 1.05, -0.24);
  shoulderSlotB.rotation.set(0.15, 0, 0.45);
  group.add(shoulderSlotB);

  // Отдельное крепление лука за спиной (надевается за тетиву без лямки)
  const bowBackSlot = new THREE.Group();
  bowBackSlot.position.set(0, 1.12, -0.24);
  bowBackSlot.rotation.set(0, Math.PI / 2, -0.52);
  group.add(bowBackSlot);

  // Руки
  const armL = new THREE.Group();
  armL.position.set(-0.36, 1.32, 0);
  const armLMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 0.18), matCoat);
  armLMesh.position.y = -0.24;
  armLMesh.castShadow = true;
  armL.add(armLMesh);
  const handSlotL = new THREE.Group();
  handSlotL.position.set(0, -0.46, 0.14);
  handSlotL.rotation.x = Math.PI / 2.2;
  armL.add(handSlotL);
  const sticksL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.58, 5), matStick);
  sticksL.position.set(-0.04, -0.44, 0.14);
  sticksL.rotation.x = Math.PI / 2.3;
  sticksL.visible = false;
  armL.add(sticksL);
  group.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.36, 1.32, 0);
  const armRMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 0.18), matCoat);
  armRMesh.position.y = -0.24;
  armRMesh.castShadow = true;
  armR.add(armRMesh);
  const handSlotR = new THREE.Group();
  handSlotR.position.set(0, -0.46, 0.14);
  handSlotR.rotation.x = Math.PI / 2.2;
  armR.add(handSlotR);
  const sticksR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.58, 5), matStick);
  sticksR.position.set(0.04, -0.44, 0.14);
  sticksR.rotation.x = Math.PI / 2.3;
  sticksR.visible = false;
  armR.add(sticksR);
  group.add(armR);

  // Ноги
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.65, 0.22), matPants);
  legL.position.set(-0.15, 0.35, 0);
  legL.castShadow = true;
  group.add(legL);

  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.65, 0.22), matPants);
  legR.position.set(0.15, 0.35, 0);
  legR.castShadow = true;
  group.add(legR);

const matFurCloak = new THREE.MeshStandardMaterial({ color: 0x6b4c34, roughness: 0.94, flatShading: true });
  const furCloak = new THREE.Group();
  const cloakShoulders = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.44), matFurCloak);
  cloakShoulders.position.set(0, 1.36, -0.02);
  cloakShoulders.castShadow = true;
  furCloak.add(cloakShoulders);
  const cloakCape = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.12), matFurCloak);
  cloakCape.position.set(0, 0.96, -0.2);
  cloakCape.castShadow = !isMobileDevice;
  furCloak.add(cloakCape);
  mergeGroupByMaterial(furCloak, { forceCastShadow: !isMobileDevice });
  furCloak.visible = false;
  group.add(furCloak);

  group.userData = {
    beltMesh,
    beltSlotL,
    beltSlotR,
    pack,
    slingStrap,
    shoulderSlotA,
    shoulderSlotB,
    bowBackSlot,
    armL,
    armR,
    handSlotL,
    handSlotR,
    sticksL,
    sticksR,
    legL,
    legR,
    body,
    head,
    frontPack, 
    bigPack,
    shelterRoll,
    furCloak
  };
  return group;
}

const playerMesh = createPlayerMesh();
playerMesh.position.set(0, world.getHeightAt(0, 0), 0);
scene.add(playerMesh);
const playerModel = createPlayerModel({ playerMesh, gfx });
const playerAnim = createPlayerAnimator({
  scene,
  playerMesh,
  world,
  playerModel,
  onAction: (type) => audio.playSfx(type),
});

// Летящие стрелы
const flyingArrows = [];

const AIM_POINTS = 14;
const aimLineGeo = new THREE.BufferGeometry().setFromPoints(
  Array.from({ length: AIM_POINTS }, () => new THREE.Vector3())
);
const aimLine = new THREE.Line(
  aimLineGeo,
  new THREE.LineBasicMaterial({ color: 0xf4e3a4, transparent: true, opacity: 0.75 })
);
aimLine.visible = false;
aimLine.frustumCulled = false;
scene.add(aimLine);

const aimRing = new THREE.Mesh(
  new THREE.RingGeometry(0.32, 0.46, 18),
  new THREE.MeshBasicMaterial({ color: 0xf4e3a4, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
);
aimRing.rotation.x = -Math.PI / 2;
aimRing.visible = false;
scene.add(aimRing);

function getHandBow() {
  return state.tools.find((t) => t.toolType === 'bow' && (t.slot === 'handL' || t.slot === 'handR')) || null;
}

function updateBowAimVisual() {
  // При прицеливании от 1-го лица (Skyrim-режим) старую дугу от 3-го лица не рисуем
  if (typeof bowAim !== 'undefined' && bowAim && bowAim.isActive()) {
    aimLine.visible = false;
    aimRing.visible = false;
    return;
  }
  const bow = getHandBow();
  const hasAnyArrow =
    (state.inventory['Отравленная стрела'] || 0) > 0 || (state.inventory['Стрела'] || 0) > 0;

  if (!bow || !hasAnyArrow || sleepSys.isSleeping() || state.fishing) {
    aimLine.visible = false;
    aimRing.visible = false;
    return;
  }

  const speed = 16 + (bow.quality - 100) * 0.05;
  const vx = Math.sin(state.rotY) * speed;
  const vz = Math.cos(state.rotY) * speed;
  const vy0 = climbing.isPerched() ? 0.6 : 2.6;

  const sx = playerMesh.position.x + Math.sin(state.rotY) * 0.6;
  const sy = playerMesh.position.y + 1.35;
  const sz = playerMesh.position.z + Math.cos(state.rotY) * 0.6;

  const posAttr = aimLine.geometry.attributes.position;
  let landX = sx;
  let landY = sy;
  let landZ = sz;
  let landed = false;

  for (let i = 0; i < AIM_POINTS; i++) {
    const t = i * 0.085;
    let px = sx + vx * t;
    let py = sy + vy0 * t - 4.9 * t * t;
    let pz = sz + vz * t;
    const gy = world.getHeightAt(px, pz);
    if (!landed && py <= gy + 0.06) {
      landed = true;
      py = gy + 0.08;
      landX = px;
      landY = gy + 0.08;
      landZ = pz;
    } else if (landed) {
      px = landX;
      py = landY;
      pz = landZ;
    } else {
      landX = px;
      landY = gy + 0.08;
      landZ = pz;
    }
    posAttr.setXYZ(i, px, py, pz);
  }
  posAttr.needsUpdate = true;

  const isPois = (state.inventory['Отравленная стрела'] || 0) > 0;
  const col = isPois ? 0x62c96e : 0xf4e3a4;
  aimLine.material.color.setHex(col);
  aimRing.material.color.setHex(col);
  aimRing.position.set(landX, landY, landZ);
  aimLine.visible = true;
  aimRing.visible = true;
}

function launchArrow(bow, mode = 'auto', aimTarget = null, rayOptions = null) {
  const hasPoison = (state.inventory['Отравленная стрела'] || 0) > 0;
  const hasNormal = (state.inventory['Стрела'] || 0) > 0;

  let isPoisoned = false;
  if (mode === 'poison') {
    if (!hasPoison) return showToast('Нет отравленных стрел — сделай их в «Крафте»');
    isPoisoned = true;
  } else if (mode === 'normal') {
    if (!hasNormal) return showToast('Нет обычных стрел — скрафти в «Крафте»');
  } else {
    if (hasPoison) isPoisoned = true;
    else if (!hasNormal) return showToast('Нет стрел — скрафти стрелы в меню «Крафт»');
  }

  const arrowItem = isPoisoned ? 'Отравленная стрела' : 'Стрела';
  state.inventory[arrowItem]--;
  damageTool(bow, 1);
  updateInventoryBadge();
  syncPlayerVisuals();
  playerAnim.play('shoot');

  const arrow = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.68, 5),
    new THREE.MeshStandardMaterial({ color: 0x7d5a3b, roughness: 0.85 })
  );
  shaft.rotation.x = Math.PI / 2;
  arrow.add(shaft);

  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.024, 0.1, 4),
    new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.45 })
  );
  tip.rotation.x = Math.PI / 2;
  tip.scale.set(1, 1, 0.42);
  tip.position.z = 0.37;
  arrow.add(tip);

  if (isPoisoned) {
    const vTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.015, 0.052, 4),
      new THREE.MeshStandardMaterial({
        color: 0x1a5e28,
        emissive: 0x0b2a12,
        emissiveIntensity: 0.7,
        roughness: 0.16,
      })
    );
    vTip.rotation.x = Math.PI / 2;
    vTip.scale.set(1.05, 1, 0.46);
    vTip.position.z = 0.398;
    arrow.add(vTip);
  }

  let vx, vy, vz, dmg;
  if (rayOptions && rayOptions.origin && (rayOptions.velocity || rayOptions.dir)) {
    const power = THREE.MathUtils.clamp(rayOptions.power ?? 1, 0.15, 1);
    const vel = rayOptions.velocity
      ? rayOptions.velocity
      : computeArrowVelocity(rayOptions.dir, power, bow.quality, new THREE.Vector3());
    state.rotY = Math.atan2(vel.x, vel.z);
    arrow.position.copy(rayOptions.origin);
    arrow.rotation.y = state.rotY;
    scene.add(arrow);
    vx = vel.x;
    vy = vel.y;
    vz = vel.z;
    const baseDmg = 32 + (bow.quality - 100) * 0.15;
    dmg = Math.round(baseDmg * (0.45 + power * 0.78));
  } else {
    const startX = playerMesh.position.x + Math.sin(state.rotY) * 0.6;
    const startZ = playerMesh.position.z + Math.cos(state.rotY) * 0.6;
    arrow.position.set(startX, playerMesh.position.y + 1.35, startZ);
    arrow.rotation.y = state.rotY;
    scene.add(arrow);
    const speed = 26 + (bow.quality - 100) * 0.08;
    vy = climbing.isPerched() ? 0.6 : 2.8;
    if (aimTarget) {
      const dx = aimTarget.x - startX;
      const dz = aimTarget.z - startZ;
      state.rotY = Math.atan2(dx, dz);
      arrow.rotation.y = state.rotY;
      const distH = Math.max(1.5, Math.hypot(dx, dz));
      const tFlight = distH / speed;
      const targetY = aimTarget.y ?? world.getHeightAt(aimTarget.x, aimTarget.z) + 0.45;
      vy = THREE.MathUtils.clamp((targetY - (playerMesh.position.y + 1.35) + 0.5 * ARROW_GRAVITY * tFlight * tFlight) / tFlight, -8, 12);
    }
    vx = Math.sin(state.rotY) * speed;
    vz = Math.cos(state.rotY) * speed;
    dmg = Math.round(32 + (bow.quality - 100) * 0.15);
  }

  flyingArrows.push({
    mesh: arrow,
    vx,
    vy,
    vz,
    life: 0,
    isPoisoned,
    damage: dmg,
  });
  gainSkill('fitness', 0.12);
  showToast(isPoisoned ? 'Выстрел отравленной стрелой ☠!' : 'Выстрел из лука!');
}

function updateArrows(dt) {
  for (let i = flyingArrows.length - 1; i >= 0; i--) {
    const a = flyingArrows[i];
    const subSteps = Math.max(1, Math.min(4, Math.ceil(dt / 0.016)));
    const stepDt = dt / subSteps;
    let removed = false;

    for (let s = 0; s < subSteps; s++) {
      a.life += stepDt;
      a.vy -= ARROW_GRAVITY * stepDt;
      a.mesh.position.x += a.vx * stepDt;
      a.mesh.position.y += a.vy * stepDt;
      a.mesh.position.z += a.vz * stepDt;

      const hitSnake = wildlife.checkArrowHit(a.mesh.position.x, a.mesh.position.y, a.mesh.position.z);
      const hitAnimal =
        !hitSnake &&
        fauna.checkArrowHit(a.mesh.position.x, a.mesh.position.y, a.mesh.position.z, {
          damage: a.damage,
          isPoisoned: a.isPoisoned,
        });

      if (hitSnake || hitAnimal) {
        scene.remove(a.mesh);
        flyingArrows.splice(i, 1);
        removed = true;
        break;
      }

      const groundY = world.getHeightAt(a.mesh.position.x, a.mesh.position.z);
      if (a.mesh.position.y <= groundY + 0.08 || a.life > 3.5) {
        const lx = a.mesh.position.x;
        const lz = a.mesh.position.z;
        scene.remove(a.mesh);
        flyingArrows.splice(i, 1);
        removed = true;

        if (getPondFactor(lx, lz) >= 7.5 && Math.random() < 0.85) {
          world.createPickup(lx, lz, {
            itemType: 'resource',
            itemName: a.isPoisoned ? 'Отравленная стрела' : 'Стрела',
            qty: 1,
          });
        }
        break;
      }
    }

    if (!removed) {
      a.mesh.rotation.x = -Math.atan2(a.vy, Math.hypot(a.vx, a.vz));
    }
  }
}

// === 3. СОСТОЯНИЕ ИГРОКА, ПОЯС, ЛЯМКИ, ЛУК И ПОРЧА РЫБЫ ===
const BELT_TOOLS = new Set(['filter', 'knife', 'axe', 'vessel', 'torch']);
const PACK_TOOLS = new Set(['filter', 'knife', 'vessel', 'torch']);
const RAW_FISH_DECAY_PER_MIN = 0.42;

const state = {
  x: 0,
  z: 0,
  rotY: 0,
  speed: 5.2,
  day: 1,
  timeMinutes: 8 * 60, // 08:00 — утренняя роса уже доступна
  dewDay: 1,
  dewCountToday: 0,
  wetness: 0,
  sprinting: false,
  venomTimer: 0,
  hasBelt: false,
  hasSling: false,
  hasBackpack: false,
  hasFrontPack: false,
  hasBigBackpack: false,
  hasFurCloak: false,
  handItem: { L: null, R: null },
  stats: { hunger: 92, thirst: 88, sleep: 95, stamina: 100, toilet: 90, health: 100, },
  skills: { crafting: 0, firemaking: 0, fishing: 0, fitness: 0, immunity: 0 },
  inventory: {},
  rawFish: [],
  rawMeat: [],
  tools: [],
  gridLayout: {},
  fishing: null,
};

const SKILL_META = {
  crafting: { name: 'Ремесло', hint: 'Повышает остроту и прочность новых инструментов' },
  firemaking: { name: 'Костёр', hint: 'Быстрее розжиг, с 3 ур. меньше расход дров' },
  fishing: { name: 'Рыбалка', hint: 'Выше шанс поймать рыбу при клёве' },
  fitness: { name: 'Физподготовка', hint: 'Снижает трату сил на рубку, копку и бег' },
  immunity: { name: 'Иммунитет к ядам', hint: 'Снижает вред и диарею от ядовитых ягод и грибов' },
};

const EDIBLE_ITEMS = {
  'Птичье яйцо': { hunger: 11, thirst: 3, risk: 0.22, msg: 'Выпито сырое яйцо (+голод, +жажда)' },
  'Жареное яйцо': { hunger: 22, thirst: 0, health: 6, msg: 'Сытное жареное яйцо (++голод, +здоровье)' },
  'Змеиное мясо': { hunger: 14, thirst: 0, risk: 0.65, msg: 'Сырое мясо змеи — лучше жарить!' },
  'Сырое мясо': { hunger: 16, thirst: 0, risk: 0.6, msg: 'Сырое мясо — лучше пожарить на костре!' },
  'Испорченное мясо': {
    hunger: 6,
    thirst: -18,
    risk: 0.95,
    severe: true,
    msg: 'Тухлое мясо с трудом пролезло в горло...',
  },
  'Жареное мясо': { hunger: 34, thirst: 0, health: 10, msg: 'Жареное мясо (+здоровье, +++голод)' },
  'Медвежий жир': { hunger: 44, thirst: -6, health: 18, msg: 'Питательный медвежий жир (+++голод, +здоровье)' },
  'Дикое яблоко': { hunger: 16, thirst: 6, msg: 'Съедено дикое яблоко (+голод, +жажда)' },
  'Личинка': { hunger: 10, thirst: 2, msg: 'Противно, но питательно (+голод)' },
  'Съедобный корень': { hunger: 12, thirst: 0, msg: 'Съеден сырой корень (+голод)' },
  'Жареный корень': { hunger: 24, thirst: 0, msg: 'Вкусный печёный корень (++голод)' },
  'Сырая рыба': { hunger: 14, thirst: 2, risk: 0.45, msg: 'Сырая рыба утолила голод' },
  'Испорченная рыба': {
    hunger: 5,
    thirst: -18,
    risk: 0.95,
    severe: true,
    msg: 'Тухлая рыба с трудом пролезла в горло...',
  },
  'Жареная рыба': { hunger: 38, thirst: 0, msg: 'Сытная жареная рыба (+++голод)' },
  'Земляника': { hunger: 9, thirst: 7, msg: 'Сладкая лесная земляника (+голод, +жажда)' },
  'Волчья ягода': {
    hunger: 6,
    thirst: 3,
    toxic: true,
    toxicPower: 1.0,
    msg: 'Горькие ягоды! Живот скрутило, но организм стал чуть крепче к яду',
  },
  'Белый гриб': { hunger: 13, thirst: 1, msg: 'Съеден сырой белый гриб (+голод)' },
  'Сыроежка': { hunger: 10, thirst: 1, risk: 0.35, msg: 'Съедена сырая сыроежка (+голод)' },
  'Жареный гриб': { hunger: 26, thirst: 0, msg: 'Ароматный жареный гриб (++голод)' },
  'Мухомор': {
    hunger: 8,
    thirst: -10,
    toxic: true,
    toxicPower: 1.45,
    msg: 'Сильное отравление мухомором! Диарея, но выработалась часть иммунитета',
  },
  'Вяленое мясо': { hunger: 32, thirst: -4, health: 6, msg: 'Сытное вяленое мясо (++голод)' },
  'Копчёное мясо': { hunger: 42, thirst: -2, health: 12, msg: 'Копчёное мясо (+++голод, +здоровье)' },
  'Вяленая рыба': { hunger: 28, thirst: -5, health: 4, msg: 'Вяленая рыба (++голод)' },
  'Копчёная рыба': { hunger: 38, thirst: -2, health: 10, msg: 'Копчёная рыба (+++голод, +здоровье)' },
};

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

function getTotalResources() {
  return Object.values(state.inventory).reduce((a, b) => a + Math.max(0, b), 0);
}

function getToolsInSlot(slot) {
  return state.tools.filter((t) => t.slot === slot);
}

function getHandTools() {
  return state.tools.filter((t) => t.slot === 'handL' || t.slot === 'handR');
}

function getFreeHandSlot() {
  if (!state.tools.some((t) => t.slot === 'handR')) return 'handR';
  if (!state.tools.some((t) => t.slot === 'handL')) return 'handL';
  return null;
}

function hasAnyPack() {
  return state.hasBackpack || state.hasBigBackpack || state.hasFrontPack;
}

function getResourceCapacity() {
  if (!hasAnyPack()) {
    const freeHands = Math.max(0, 2 - getHandTools().length);
    return freeHands * 2;
  }
  const backCap = state.hasBigBackpack ? 44 : state.hasBackpack ? 24 : 0;
  const frontCap = state.hasFrontPack ? 16 : 0;
  return backCap + frontCap;
}

function getFullCapHint() {
  if (!hasAnyPack()) return 'Руки заняты — выложи лишнее или скрафти рюкзак';
  if (!state.hasBigBackpack || !state.hasFrontPack) {
    return 'Рюкзак полон — выложи лишнее или сделай походный / нагрудный рюкзак';
  }
  return 'Все рюкзаки переполнены — выложи часть вещей на землю';
}

function getNearbyPickups(radius = 3.2) {
  return world.pickups.filter((p) => Math.hypot(p.x - state.x, p.z - state.z) <= radius);
}

function consumeOldestRawFish() {
  state.rawFish.sort((a, b) => a - b);
  const freshness = state.rawFish.length ? state.rawFish.shift() : 100;
  state.inventory['Сырая рыба'] = state.rawFish.length;
  return freshness;
}

function consumeOldestRawMeat() {
  if (!Array.isArray(state.rawMeat)) state.rawMeat = [];
  state.rawMeat.sort((a, b) => a - b);
  const freshness = state.rawMeat.length ? state.rawMeat.shift() : 100;
  if (state.rawMeat.length > 0) {
    state.inventory['Сырое мясо'] = state.rawMeat.length;
  } else {
    state.inventory['Сырое мясо'] = Math.max(0, (state.inventory['Сырое мясо'] || 1) - 1);
  }
  return freshness;
}

function syncPlayerVisuals() {
  for (const side of ['L', 'R']) {
    const slot = side === 'L' ? 'handL' : 'handR';
    if (state.tools.some((t) => t.slot === slot)) state.handItem[side] = null;
    else if (state.handItem[side] && (state.inventory[state.handItem[side]] || 0) <= 0) {
      state.handItem[side] = null;
    }
  }



  const ud = playerMesh.userData;
  const glbLoaded = playerModel.isLoaded();
  const wearingBackpack = !!(state.hasBackpack || state.hasBigBackpack);

  if (ud.furCloak) ud.furCloak.visible = !!state.hasFurCloak;
  ud.beltMesh.visible = !glbLoaded && state.hasBelt;
  ud.pack.visible = !glbLoaded && state.hasBackpack && !state.hasBigBackpack;
  ud.bigPack.visible = !glbLoaded && state.hasBigBackpack;
  ud.frontPack.visible = state.hasFrontPack;
  ud.shelterRoll.visible = state.hasBigBackpack && (state.inventory['Сложенный шалаш'] || 0) > 0;
  ud.slingStrap.visible = !glbLoaded && state.hasSling;
  ud.sticksL.visible = false;
  ud.sticksR.visible = false;

  playerModel.setBackpackVisible(wearingBackpack);

  // Руки: инструмент ИЛИ реальная 3D-модель предмета в руке
  const infoR = getHandVisualState('R', state, getTotalResources);
  const infoL = getHandVisualState('L', state, getTotalResources);
  const rightHandState = state.fishing
    ? { occupied: true, kind: 'tool', tool: { toolType: 'rod' } }
    : infoR;

  playerModel.equipRightHand(rightHandState);
  playerModel.equipLeftHand(infoL);

  const clearSlotAndDispose = (slotGroup) => {
    if (!slotGroup) return;
    disposeOwnedGeometries(slotGroup, { all: true });
    slotGroup.clear();
  };

  clearSlotAndDispose(ud.handSlotR);
  clearSlotAndDispose(ud.handSlotL);
  if (!glbLoaded) {
    if (rightHandState.kind === 'tool') ud.handSlotR.add(createToolMesh(rightHandState.tool));
    else if (rightHandState.occupied && rightHandState.itemName) ud.handSlotR.add(createResourceMesh(rightHandState.itemName));

    if (infoL.kind === 'tool') ud.handSlotL.add(createToolMesh(infoL.tool));
    else if (infoL.occupied && infoL.itemName) ud.handSlotL.add(createResourceMesh(infoL.itemName));
  }

  // Пояс
  clearSlotAndDispose(ud.beltSlotR);
  clearSlotAndDispose(ud.beltSlotL);
  const beltTools = getToolsInSlot('belt');
  if (beltTools[0]) ud.beltSlotR.add(createToolMesh(beltTools[0]));
  if (beltTools[1]) ud.beltSlotL.add(createToolMesh(beltTools[1]));

  // Лямка (компактно параллельно вдоль одного края рюкзака, без «рогатки»)
  clearSlotAndDispose(ud.shoulderSlotA);
  clearSlotAndDispose(ud.shoulderSlotB);
  const backZ = state.hasBigBackpack ? -0.34 : state.hasBackpack ? -0.30 : -0.22;
  if (!glbLoaded) {
    ud.shoulderSlotA.position.z = backZ;
    ud.shoulderSlotB.position.z = backZ - 0.03;
  }
  const shoulderTools = getToolsInSlot('shoulder');
  if (shoulderTools[0]) ud.shoulderSlotA.add(createToolMesh(shoulderTools[0]));
  if (shoulderTools[1]) ud.shoulderSlotB.add(createToolMesh(shoulderTools[1]));

  // Лук за спиной
  clearSlotAndDispose(ud.bowBackSlot);
  if (!glbLoaded) {
    ud.bowBackSlot.position.z = backZ - 0.02;
  }
  const backBows = getToolsInSlot('bow_back');
  if (backBows[0]) ud.bowBackSlot.add(createToolMesh(backBows[0]));

if (typeof btnHandL !== 'undefined') {
    updateHandsUI({ state, btnL: btnHandL, btnR: btnHandR, btnShoot, btnTorch, btnDrink, getTotalResources });
    }
}

function dropNearPlayer(payload) {
  const angle = state.rotY + (Math.random() - 0.5) * 1.2;
  const dx = state.x + Math.sin(angle) * 0.85;
  const dz = state.z + Math.cos(angle) * 0.85;
  const p = world.createPickup(dx, dz, payload);
  if (payload.fishFreshness) p.fishFreshness = payload.fishFreshness;
  return p;
}

function addItem(name, qty = 1, customFreshnessList = null) {
  const free = Math.max(0, getResourceCapacity() - getTotalResources());
  const fit = Math.min(qty, free);

  if (fit > 0) {
    if (name === 'Сырая рыба') {
      for (let i = 0; i < fit; i++) {
        const f = customFreshnessList && customFreshnessList.length ? customFreshnessList.shift() : 100;
        state.rawFish.push(f);
      }
      state.inventory['Сырая рыба'] = state.rawFish.length;
    } else if (name === 'Сырое мясо') {
      if (!Array.isArray(state.rawMeat)) state.rawMeat = [];
      for (let i = 0; i < fit; i++) {
        const f = customFreshnessList && customFreshnessList.length ? customFreshnessList.shift() : 100;
        state.rawMeat.push(f);
      }
      state.inventory['Сырое мясо'] = state.rawMeat.length;
    } else {
      state.inventory[name] = (state.inventory[name] || 0) + fit;
    }
  }
  if (fit > 0 && !hasAnyPack()) {
    const toolR = state.tools.some((t) => t.slot === 'handR');
    const toolL = state.tools.some((t) => t.slot === 'handL');
    if (!toolR && !state.handItem.R) state.handItem.R = name;
    else if (!toolL && !state.handItem.L && state.handItem.R !== name) state.handItem.L = name;
  }

  const overflow = qty - fit;
  if (overflow > 0) {
    const payload = { itemType: 'resource', itemName: name, qty: overflow };
    if (name === 'Сырая рыба') {
      payload.fishFreshness =
        customFreshnessList && customFreshnessList.length
          ? customFreshnessList.slice(0, overflow)
          : Array(overflow).fill(100);
    } else if (name === 'Сырое мясо') {
      payload.meatFreshness =
        customFreshnessList && customFreshnessList.length
          ? customFreshnessList.slice(0, overflow)
          : Array(overflow).fill(100);
    }
    dropNearPlayer(payload);
    showToast(`Руки заняты — ${name} × ${overflow} положено на землю у ног`);
  }
  updateInventoryBadge();
  syncPlayerVisuals();
}

function stowToolFromHand(tool) {
  if (tool.toolType === 'torch' && tool.lit) extinguishTorch(tool);
  if (tool.toolType === 'bow' && getToolsInSlot('bow_back').length < 1) {
    tool.slot = 'bow_back';
    return true;
  }
  if (BELT_TOOLS.has(tool.toolType) && state.hasBelt && getToolsInSlot('belt').length < 2) {
    tool.slot = 'belt';
    return true;
  }
  if (PACK_TOOLS.has(tool.toolType) && hasAnyPack()) {
    tool.slot = 'pack';
    return true;
  }
  if (
    state.hasSling &&
    tool.toolType !== 'filter' &&
    tool.toolType !== 'vessel' &&
    getToolsInSlot('shoulder').length < 2
  ) {
    tool.slot = 'shoulder';
    return true;
  }
  return false;
}

function equipToolToHand(tool, side) {
  const targetSlot = side === 'L' ? 'handL' : 'handR';
  if (tool.slot === targetSlot) return;

  const existing = state.tools.find((t) => t.slot === targetSlot);
  const fromHand = tool.slot === 'handL' || tool.slot === 'handR';

if (!existing && !fromHand && !hasAnyPack()) {
    const nextCap = Math.max(0, 2 - (getHandTools().length + 1)) * 2;
    let excess = getTotalResources() - nextCap;
    if (excess > 0) {
      const entries = Object.entries(state.inventory).filter(([, c]) => c > 0);
      for (const [name] of entries) {
        while (excess > 0 && (state.inventory[name] || 0) > 0) {
          dropResource(name);
          excess--;
        }
      }
      showToast(`Ты бросил лишнее под ноги и схватил «${tool.name}»!`);
    }
  }

  if (existing) {
    if (fromHand) {
      existing.slot = tool.slot; // меняем руки местами
    } else if (!stowToolFromHand(existing)) {
      showToast(`Сначала убери «${existing.name}» из руки`);
      return;
    }
  }

  tool.slot = targetSlot;
  state.handItem[side] = null;
  syncPlayerVisuals();
}

function placeToolIntoBestSlot(tool, dropIfFull = true) {
  const freeHand = getFreeHandSlot();
  const beltCount = getToolsInSlot('belt').length;
  const shoulderCount = getToolsInSlot('shoulder').length;
  const bowBackCount = getToolsInSlot('bow_back').length;
  const totalRes = getTotalResources();
  const canTakeHand =
    !!freeHand &&
    (hasAnyPack() || totalRes <= Math.max(0, 2 - (getHandTools().length + 1)) * 2);

  function handleNoSpace(msg) {
    if (dropIfFull) {
      dropNearPlayer({ itemType: 'tool', tool });
      showToast(`${msg} — ${tool.name} положен на землю`);
    } else {
      showToast(`${msg} — освободи руку, пояс или лямку`);
    }
    return false;
  }

  if (tool.toolType === 'bow') {
    if (bowBackCount < 1) {
      tool.slot = 'bow_back';
      state.tools.push(tool);
    } else if (canTakeHand) {
      tool.slot = freeHand;
      state.tools.push(tool);
    } else {
      return handleNoSpace('Слоты заняты');
    }
    updateInventoryBadge();
    syncPlayerVisuals();
    return true;
  }

  if (tool.toolType === 'filter' || tool.toolType === 'vessel') {
    if (state.hasBelt && beltCount < 2) {
      tool.slot = 'belt';
      state.tools.push(tool);
    } else if (hasAnyPack()) {
      tool.slot = 'pack';
      state.tools.push(tool);
    } else if (canTakeHand) {
      tool.slot = freeHand;
      state.tools.push(tool);
    } else {
      return handleNoSpace('Нет места');
    }
    updateInventoryBadge();
    syncPlayerVisuals();
    return true;
  }

  if (canTakeHand) {
    tool.slot = freeHand;
    state.tools.push(tool);
  } else if (BELT_TOOLS.has(tool.toolType) && state.hasBelt && beltCount < 2) {
    tool.slot = 'belt';
    state.tools.push(tool);
  } else if (state.hasSling && shoulderCount < 2) {
    tool.slot = 'shoulder';
    state.tools.push(tool);
  } else if (hasAnyPack() && PACK_TOOLS.has(tool.toolType)) {
    tool.slot = 'pack';
    state.tools.push(tool);
  } else {
    return handleNoSpace('Нет свободного места');
  }

  updateInventoryBadge();
  syncPlayerVisuals();
  return true;
}



function gainSkill(skillKey, amount) {
  const before = getSkillLevel(state.skills[skillKey]);
  state.skills[skillKey] += amount;
  const after = getSkillLevel(state.skills[skillKey]);
  if (after > before) {
    showToast(`Навык «${SKILL_META[skillKey].name}» вырос до уровня ${after}!`);
  }
}

function getBestTool(toolType) {
  const matching = state.tools.filter((t) => t.toolType === toolType && t.durability > 0);
  if (!matching.length) return null;
  matching.sort((a, b) => b.quality - a.quality);
  return matching[0];
}

function damageTool(tool, amount = 1) {
  if (!tool) return;
  tool.durability -= amount;
  if (tool.durability <= 0) {
    state.tools = state.tools.filter((t) => t.uid !== tool.uid);
    showToast(`${tool.name} сломался!`);
    updateInventoryBadge();
    syncPlayerVisuals();
  }
}

function effectiveStaminaCost(baseCost) {
  const fitLvl = getSkillLevel(state.skills.fitness);
  return Math.max(2, Math.round(baseCost * Math.max(0.55, 1 - (fitLvl - 1) * 0.06)));
}

// === 4. ПОРЧА СЫРОЙ РЫБЫ, МЯСА И СБОР ДОЖДЕВОЙ ВОДЫ В СОСУДЫ ===
function updatePerishables(dt) {
  const decay = dt * RAW_FISH_DECAY_PER_MIN;
  let spoiledFishInInv = 0;

  if (state.rawFish.length > 0) {
    const next = [];
    for (const f of state.rawFish) {
      const nf = f - decay;
      if (nf <= 0) spoiledFishInInv++;
      else next.push(nf);
    }
    state.rawFish = next;
    state.inventory['Сырая рыба'] = state.rawFish.length;

    if (spoiledFishInInv > 0) {
      state.inventory['Испорченная рыба'] = (state.inventory['Испорченная рыба'] || 0) + spoiledFishInInv;
      showToast('Сырая рыба испортилась! Пригодится как лучшая приманка, но запах привлекает хищников');
      updateInventoryBadge();
      if (!invPanel.classList.contains('hidden')) renderInventory();
    } else if (!invPanel.classList.contains('hidden')) {
      const liveMeta = document.getElementById('raw-fish-freshness');
      if (liveMeta && state.rawFish.length > 0) {
        const minF = Math.ceil(Math.min(...state.rawFish));
        liveMeta.textContent =
          minF < 35
            ? `Свежесть: ${minF}% — скоро испортится! Пожарь на костре`
            : `Свежесть: ${minF}% (сырая рыба портится со временем)`;
        liveMeta.style.color = minF < 35 ? '#f2957c' : '';
      }
    }
  }

  // Порча сырого мяса (медленнее рыбы ~0.65x)
  const meatQty = state.inventory['Сырое мясо'] || 0;
  if (!Array.isArray(state.rawMeat)) state.rawMeat = [];
  while (state.rawMeat.length < meatQty) state.rawMeat.push(95);
  if (state.rawMeat.length > meatQty) state.rawMeat.length = meatQty;

  if (state.rawMeat.length > 0) {
    const meatDecay = decay * 0.65;
    let spoiledMeatInInv = 0;
    const nextMeat = [];
    for (const m of state.rawMeat) {
      const nm = m - meatDecay;
      if (nm <= 0) spoiledMeatInInv++;
      else nextMeat.push(nm);
    }
    state.rawMeat = nextMeat;
    state.inventory['Сырое мясо'] = state.rawMeat.length;

    if (spoiledMeatInInv > 0) {
      state.inventory['Испорченное мясо'] = (state.inventory['Испорченное мясо'] || 0) + spoiledMeatInInv;
      showToast('Сырое мясо испортилось! Отличная приманка для ловушек, но запах притягивает хищников');
      updateInventoryBadge();
      if (!invPanel.classList.contains('hidden')) renderInventory();
    }
  }

  const rain = typeof weather !== 'undefined' ? weather.getRainIntensity() : 0;

  // Сырая рыба/мясо на земле тоже портятся; сосуды под дождём наполняются чистой водой
  for (const p of world.pickups) {
    if (p.itemType === 'resource' && p.itemName === 'Сырая рыба') {
      if (!p.fishFreshness) p.fishFreshness = Array(p.qty).fill(85);
      let spoiledHere = 0;
      p.fishFreshness = p.fishFreshness
        .map((v) => v - decay)
        .filter((v) => {
          if (v <= 0) {
            spoiledHere++;
            return false;
          }
          return true;
        });
      if (spoiledHere > 0) {
        p.qty = p.fishFreshness.length;
        if (p.qty <= 0) {
          p.itemName = 'Испорченная рыба';
          p.name = 'Испорченная рыба';
          p.qty = spoiledHere;
          delete p.fishFreshness;
        } else {
          world.createPickup(p.x + 0.25, p.z + 0.25, {
            itemType: 'resource',
            itemName: 'Испорченная рыба',
            qty: spoiledHere,
          });
        }
      }
    } else if (p.itemType === 'resource' && p.itemName === 'Сырое мясо') {
      if (!p.meatFreshness) p.meatFreshness = Array(p.qty).fill(88);
      let spoiledHere = 0;
      p.meatFreshness = p.meatFreshness
        .map((v) => v - decay * 0.65)
        .filter((v) => {
          if (v <= 0) {
            spoiledHere++;
            return false;
          }
          return true;
        });
      if (spoiledHere > 0) {
        p.qty = p.meatFreshness.length;
        if (p.qty <= 0) {
          p.itemName = 'Испорченное мясо';
          p.name = 'Испорченное мясо';
          p.qty = spoiledHere;
          delete p.meatFreshness;
        } else {
          world.createPickup(p.x + 0.25, p.z + 0.25, {
            itemType: 'resource',
            itemName: 'Испорченное мясо',
            qty: spoiledHere,
          });
        }
      }
    } else if (
      rain > 0.12 &&
      p.itemType === 'tool' &&
      p.tool &&
      p.tool.toolType === 'vessel' &&
      (p.tool.waterAmount || 0) < (p.tool.maxWater || 3)
    ) {
      const covered = typeof camp !== 'undefined' && camp.isUnderCanopy && camp.isUnderCanopy(p.x, p.z);
      if (!covered) {
        p.tool.rainProgress = (p.tool.rainProgress || 0) + dt * rain * 0.085;
        if (p.tool.rainProgress >= 1) {
          p.tool.rainProgress -= 1;
          const curAmt = p.tool.waterAmount || 0;
          const maxW = p.tool.maxWater || 3;
          p.tool.waterAmount = Math.min(maxW, curAmt + 1);
          if (curAmt === 0 || p.tool.waterType === 'empty' || !p.tool.waterType) {
            p.tool.waterType = 'clean';
          }
          if (p.tool.waterAmount >= maxW) {
            p.tool.rainProgress = 0;
            if (Math.hypot(p.x - state.x, p.z - state.z) < 28) {
              showToast(`${p.tool.name} на земле наполнился чистой дождевой водой!`);
            }
          }
        }
      }
    }
  }
}

// === 5. UI-ЭЛЕМЕНТЫ ===
const clockPill = document.getElementById('clock-pill');
const soilPill = document.getElementById('soil-pill');
const weatherPill = document.getElementById('weather-pill');
const weather = createWeatherSystem({
  scene,
  state,
  world,
  showToast,
  getHandTorch,
  weatherPill,
  audio,
});
const toastBox = document.getElementById('toast-box');
const actionMenu = document.getElementById('action-menu');
const invPanel = document.getElementById('inventory-panel');
const invCount = document.getElementById('inv-count');
const craftPanel = document.getElementById('craft-panel');
const craftMinigameEl = document.getElementById('craft-minigame');
const craftMinigame = createCraftMinigame({ overlayEl: craftMinigameEl });
const btnHandL = document.getElementById('btn-hand-l');
const btnHandR = document.getElementById('btn-hand-r');
const btnShoot = document.getElementById('btn-shoot');
const btnTorch = document.getElementById('btn-torch');
const btnDrink = document.getElementById('btn-drink');
const btnSprint = document.getElementById('btn-sprint');
const btnAttack = document.getElementById('btn-attack');
const btnPickup = document.getElementById('btn-pickup');
const btnDropPack = document.getElementById('btn-drop-pack');

function hasBurningCampfireNearby(radius = 3.8) {
  return world.campfires.some(
    (f) => f.fuel > 0 && Math.hypot(f.x - state.x, f.z - state.z) <= radius
  );
}

function getHandTorch(onlyLit = false) {
  return state.tools.find(
    (t) =>
      t.toolType === 'torch' &&
      (t.slot === 'handL' || t.slot === 'handR') &&
      (!onlyLit || t.lit)
  );
}

function extinguishTorch(torch, silent = false) {
  if (!torch || !torch.lit) return;
  torch.lit = false;
  syncPlayerVisuals();
  if (!silent) showToast('Факел потушен');
}

function lightTorch(torch, fromCampfire = false) {
  if (!torch) return;
  if (torch.lit) return showToast('Факел уже горит');
  if (torch.fuel <= 0) return showToast('Факел прогорел');

  if (fromCampfire || hasBurningCampfireNearby()) {
    torch.lit = true;
    syncPlayerVisuals();
    showToast('Факел зажжён от костра!');
    return;
  }

  const hasFlint = (state.inventory['Кремень'] || 0) > 0 || (state.inventory['Острый скол камня'] || 0) > 0;
  const hasTinder = hasTinderInInventory(state.inventory);
  if (!hasFlint || !hasTinder) {
    showToast('Подойди к костру или имей кремень + труху / трутовик / бересту / шишку');
    return;
  }

  consumeOneTinder(state.inventory);

  torch.lit = true;
  gainSkill('firemaking', 0.35);
  updateInventoryBadge();
  syncPlayerVisuals();
  showToast('Ты высек искру — факел горит!');
}

function toggleTorch(torch) {
  if (!torch) return;
  if (torch.lit) extinguishTorch(torch);
  else lightTorch(torch);
}

function updateActiveTorches(dt, now) {
  const litTorches = state.tools.filter((t) => t.toolType === 'torch' && t.lit);
  for (const t of litTorches) {
    if (t.slot !== 'handL' && t.slot !== 'handR') {
      t.lit = false;
      syncPlayerVisuals();
      continue;
    }
    t.fuel -= dt * 0.65;
    t.durability = Math.max(0, Math.ceil(t.fuel));
    if (t.fuel <= 0) {
      state.tools = state.tools.filter((x) => x.uid !== t.uid);
      showToast('Факел догорел!');
      updateInventoryBadge();
      syncPlayerVisuals();
      return;
    }
  }

  if (litTorches.length > 0) {
    const fuelRatio = Math.max(0.2, (litTorches[0].fuel || 0) / Math.max(1, litTorches[0].maxFuel || 100));
    for (const slot of playerModel.getActiveHandSockets()) {
      slot.traverse((obj) => {
        if (obj.userData && obj.userData.torchFlameFx) {
          obj.userData.torchFlameFx.update(dt, now, {
            active: true,
            fuelRatio,
            lightEnabled: true,
          });
        }
      });
    }
    const pct = Math.round(fuelRatio * 100);
    btnTorch.textContent = `Потушить (${pct}%)`;
  }
}

function eatItem(name) {
  const eff = EDIBLE_ITEMS[name];
  if (!eff) return;
  playerAnim.play('eat');
  let fishFresh = 100;
  let meatFresh = 100;
  if (name === 'Сырая рыба') fishFresh = consumeOldestRawFish();
  else if (name === 'Сырое мясо') meatFresh = consumeOldestRawMeat();
  else state.inventory[name]--;

  state.stats.hunger = clamp(state.stats.hunger + eff.hunger);
  state.stats.thirst = clamp(state.stats.thirst + eff.thirst);
  if (eff.health) state.stats.health = clamp(state.stats.health + eff.health);

  if (eff.toxic) {
    const immLvl = getSkillLevel(state.skills.immunity);
    const resist = Math.max(0.2, 1 - (immLvl - 1) * 0.2);
    const pwr = eff.toxicPower || 1;
    state.stats.toilet = clamp(state.stats.toilet - 34 * pwr * resist);
    state.stats.thirst = clamp(state.stats.thirst - 14 * pwr * resist);
    state.stats.stamina = clamp(state.stats.stamina - 16 * pwr * resist);
    gainSkill('immunity', 0.55 * pwr);
    if (immLvl >= 4) {
      showToast(`${name}: организм привык к яду — лёгкий дискомфорт`);
    } else {
      showToast(eff.msg);
    }
  } else {
    const extraRisk =
      (name === 'Сырая рыба' && fishFresh < 35) || (name === 'Сырое мясо' && meatFresh < 35) ? 0.35 : 0;
    if (eff.risk && Math.random() < eff.risk + extraRisk) {
      if (eff.severe) {
        state.stats.toilet = clamp(state.stats.toilet - 55);
        state.stats.stamina = clamp(state.stats.stamina - 22);
        gainSkill('immunity', 0.35);
        showToast(
          name === 'Испорченное мясо'
            ? 'Сильное отравление от тухлого мяса! Диарея и обезвоживание'
            : 'Сильное отравление от тухлой рыбы! Диарея и обезвоживание'
        );
      } else {
        state.stats.toilet = clamp(state.stats.toilet - 30);
        showToast('Живот скрутило от сырой пищи — лучше жарить на костре!');
      }
    } else {
      showToast(eff.msg);
    }
  }
  updateInventoryBadge();
  syncPlayerVisuals();
}

function drinkFromVessel(vessel) {
  if (!vessel || vessel.waterAmount <= 0) return showToast('Сосуд пуст');
  vessel.waterAmount--;
  playerAnim.play('drink');
  playerAnim.spawnBurst(state.x, world.getHeightAt(state.x, state.z) + 1.2, state.z, 'water');
  if (vessel.waterType === 'clean') {
    state.stats.thirst = clamp(state.stats.thirst + 38);
    showToast(`Ты попил чистой воды из «${vessel.name}»`);
  } else {
    state.stats.thirst = clamp(state.stats.thirst + 28);
    if (Math.random() < 0.38) {
      state.stats.toilet = clamp(state.stats.toilet - 25);
      showToast('Сырая вода — живот скрутило! Лучше кипятить на костре');
    } else {
      showToast('Ты попил сырой воды из сосуда');
    }
  }
  if (vessel.waterAmount <= 0) vessel.waterType = 'empty';
  syncPlayerVisuals();
}

function dropTool(tool) {
  if (tool.toolType === 'torch' && tool.lit) tool.lit = false;
  state.tools = state.tools.filter((t) => t.uid !== tool.uid);
  dropNearPlayer({ itemType: 'tool', tool });
  updateInventoryBadge();
  syncPlayerVisuals();
  if (tool.toolType === 'vessel' && (tool.waterAmount || 0) < (tool.maxWater || 3)) {
    const rain = weather.getRainIntensity();
    showToast(
      rain > 0.12
        ? `${tool.name} поставлен под дождь — скоро наполнится чистой водой`
        : `${tool.name} поставлен на землю (во время дождя наберёт чистую воду)`
    );
  } else {
    showToast(`${tool.name} положен на землю`);
  }
}

function dropResource(name) {
  if ((state.inventory[name] || 0) <= 0) return;
  if (name === 'Сырая рыба') {
    const fr = consumeOldestRawFish();
    dropNearPlayer({ itemType: 'resource', itemName: name, qty: 1, fishFreshness: [fr] });
  } else if (name === 'Сырое мясо') {
    const fr = consumeOldestRawMeat();
    dropNearPlayer({ itemType: 'resource', itemName: name, qty: 1, meatFreshness: [fr] });
  } else {
    state.inventory[name]--;
    dropNearPlayer({ itemType: 'resource', itemName: name, qty: 1 });
  }
  updateInventoryBadge();
  syncPlayerVisuals();
}
function packShelter(shelter) {
  playerAnim.play('build');
  playerAnim.spawnBurst(shelter.x, world.getHeightAt(shelter.x, shelter.z) + 0.5, shelter.z, 'leaves');
  world.removeInteractable(shelter);
  addItem('Сложенный шалаш', 1);
  gainSkill('fitness', 0.15);
  showToast('Шалаш сложен в связку — можно разложить на новом месте');
}

function deployPackedShelter() {
  if ((state.inventory['Сложенный шалаш'] || 0) <= 0) {
    return showToast('У тебя нет сложенного шалаша');
  }
  const sx = state.x + Math.sin(state.rotY) * 2.4;
  const sz = state.z + Math.cos(state.rotY) * 2.4;
  if (getPondFactor(sx, sz) < 9.5) {
    return showToast('Слишком близко к воде — поставь шалаш на сухом месте');
  }
  if (!world.isSpotClear(sx, sz, 1.45, 1.5)) {
    return showToast('Место занято или слишком близко к костру — выбери свободную полянку');
  }
  state.inventory['Сложенный шалаш']--;
  playerAnim.play('build');
  world.createShelter(sx, sz, state.rotY + Math.PI);
  playerAnim.spawnBurst(sx, world.getHeightAt(sx, sz) + 0.4, sz, 'wood');
  updateInventoryBadge();
  syncPlayerVisuals();
  showToast('Шалаш разложен! Тапни по нему, чтобы лечь спать');
}

function coatSpearWithPoison(spear, poisonItem) {
  const presets = {
    'Змеиный яд': { charges: 5, power: 2.0, name: 'змеиным ядом' },
    'Мухомор': { charges: 3, power: 1.4, name: 'соком мухомора' },
    'Волчья ягода': { charges: 2, power: 1.0, name: 'волчьей ягодой' },
  };
  const cfg = presets[poisonItem];
  if (!cfg || (state.inventory[poisonItem] || 0) <= 0) return;

  state.inventory[poisonItem]--;
  spear.poisonCharges = (spear.poisonCharges || 0) + cfg.charges;
  spear.poisonPower = Math.max(spear.poisonPower || 0, cfg.power);
  gainSkill('crafting', 0.25);
  updateInventoryBadge();
  syncPlayerVisuals();
  showToast(`Копьё смазано ${cfg.name} (ядовитых ударов: ${spear.poisonCharges})`);
}

function getSharpenInfo(tool) {
  if (!tool || !['knife', 'axe', 'spear'].includes(tool.toolType)) {
    return { supported: false };
  }
  const needed = tool.durability < tool.maxDurability || (tool.sharpenCount || 0) < 2;
  const recipe = {
    ingredients: [{ items: ['Острый скол камня', 'Кремень', 'Гранит'], label: 'Камень', qty: 1 }],
  };
  const nearby = getNearbyPickups(3.2);
  const hasMats = canCraft(recipe, state.inventory, state.skills, nearby);
  const hint = tool.durability < tool.maxDurability ? 'ремонт +кач.' : '+острота · камень';
  return { supported: true, needed, hasMats, recipe, hint };
}

function getUpgradeInfo(tool) {
  if (!tool || !['knife', 'axe', 'spear', 'bow'].includes(tool.toolType)) return null;
  const lvl = tool.upgradeLvl || 0;
  if (lvl >= 3) return { maxed: true, lvl };

  const nextLvl = lvl + 1;
  const isBow = tool.toolType === 'bow';
  const tiers = isBow
    ? [
        { hint: 'Кость ×1, Верёвка ×2', ingredients: [{ items: ['Кость'], qty: 1 }, { items: ['Верёвка'], qty: 2 }] },
        { hint: 'Выд.шкура ×1, Верёвка ×2', ingredients: [{ items: ['Выделанная шкура'], qty: 1 }, { items: ['Верёвка'], qty: 2 }] },
        { hint: 'Выд.шкура ×1, Кость ×2, Верёвка ×2', ingredients: [{ items: ['Выделанная шкура'], qty: 1 }, { items: ['Кость'], qty: 2 }, { items: ['Верёвка'], qty: 2 }] },
      ]
    : [
        { hint: 'Кость ×1, Верёвка ×1', ingredients: [{ items: ['Кость'], qty: 1 }, { items: ['Верёвка'], qty: 1 }] },
        { hint: 'Выд.шкура ×1, Кость ×1, Верёвка ×1', ingredients: [{ items: ['Выделанная шкура'], qty: 1 }, { items: ['Кость'], qty: 1 }, { items: ['Верёвка'], qty: 1 }] },
        { hint: 'Выд.шкура ×1, Кость ×2, Кремень ×1', ingredients: [{ items: ['Выделанная шкура'], qty: 1 }, { items: ['Кость'], qty: 2 }, { items: ['Кремень', 'Острый скол камня'], qty: 1 }] },
      ];
  const cfg = tiers[lvl];
  const recipe = { ingredients: cfg.ingredients };
  const hasMats = canCraft(recipe, state.inventory, state.skills, getNearbyPickups(3.2));
  return { maxed: false, lvl, nextLvl, hasMats, recipe, hint: cfg.hint };
}

function sharpenTool(tool) {
  const info = getSharpenInfo(tool);
  if (!info.supported) return false;
  if (!info.needed) {
    showToast(`${tool.name} уже идеально наточен`);
    return false;
  }
  if (!info.hasMats) {
    showToast('Для заточки нужен Кремень, Гранит или Острый скол камня');
    return false;
  }
  const cost = effectiveStaminaCost(6);
  if (state.stats.stamina < cost) {
    showToast('Слишком устал — передохни перед заточкой');
    return false;
  }

  closeAllPanels();
  craftMinigame.start(
    {
      id: 'sharpen',
      mode: 'sharpen',
      isUpgrade: false,
      name: `Заточка: ${tool.name}`,
      toolType: tool.toolType,
      materialTag: tool.materialTag,
    },
    {
      onSuccess: (score) => {
        const nearby = getNearbyPickups(3.2);
        if (!canCraft(info.recipe, state.inventory, state.skills, nearby)) {
          return showToast('Не хватает камня для заточки');
        }
        state.stats.stamina = clamp(state.stats.stamina - cost);
        consumeIngredients(info.recipe, state.inventory, state.skills, nearby, (p) => world.removePickup(p));

        const canBoostQ = (tool.sharpenCount || 0) < 2;
        const qAdd = canBoostQ ? Math.round(6 + score * 6) : 0;
        if (canBoostQ) tool.sharpenCount = (tool.sharpenCount || 0) + 1;
        tool.quality = Math.min(260, tool.quality + qAdd);
        tool.durability = tool.maxDurability;

        playerAnim.play('build');
        audio.playSfx('craft');
        gainSkill('crafting', 0.35);
        updateInventoryBadge();
        syncPlayerVisuals();
        showToast(
          qAdd > 0
            ? `${tool.name} заточен! Прочность 100%, качество +${qAdd}% (${tool.quality}%)`
            : `${tool.name} отремонтирован до полной прочности!`
        );
      },
      onCancel: () => showToast('Заточка отменена'),
    }
  );
  return true;
}

function upgradeTool(tool) {
  const info = getUpgradeInfo(tool);
  if (!info || info.maxed) {
    showToast(`${tool.name} уже улучшен до максимума (+3)`);
    return false;
  }
  if (!info.hasMats) {
    showToast(`Для апгрейда +${info.nextLvl} нужно: ${info.hint}`);
    return false;
  }
  const cost = effectiveStaminaCost(10);
  if (state.stats.stamina < cost) {
    showToast('Слишком устал — передохни перед улучшением');
    return false;
  }

  closeAllPanels();
  craftMinigame.start(
    {
      id: 'upgrade',
      mode: 'sharpen',
      isUpgrade: true,
      name: `Апгрейд +${info.nextLvl}: ${tool.name}`,
      toolType: tool.toolType,
      materialTag: tool.materialTag,
    },
    {
      onSuccess: (score) => {
        const nearby = getNearbyPickups(3.2);
        if (!canCraft(info.recipe, state.inventory, state.skills, nearby)) {
          return showToast(`Не хватает материалов: ${info.hint}`);
        }
        state.stats.stamina = clamp(state.stats.stamina - cost);
        consumeIngredients(info.recipe, state.inventory, state.skills, nearby, (p) => world.removePickup(p));

        const baseName = tool.baseName || tool.name.replace(/\s\+\d+$/, '');
        tool.baseName = baseName;
        tool.upgradeLvl = info.nextLvl;
        tool.name = `${baseName} +${info.nextLvl}`;

        const qAdd = Math.round(18 + score * 12);
        tool.quality = Math.min(300, tool.quality + qAdd);
        tool.maxDurability += 5;
        tool.durability = tool.maxDurability;

        playerAnim.play('build');
        audio.playSfx('craft');
        gainSkill('crafting', 0.65);
        updateInventoryBadge();
        syncPlayerVisuals();
        showToast(`Улучшено: ${tool.name} (кач. ${tool.quality}%, прочн. ${tool.maxDurability})!`);
      },
      onCancel: () => showToast('Улучшение отменено'),
    }
  );
  return true;
}

function isDewTime() {
  const hour = (state.timeMinutes / 60) % 24;
  return hour >= 5 && hour < 9;
}

function addDewActionIfMorning(actions) {
  if (!isDewTime()) return;
  if (state.dewDay !== state.day) {
    state.dewDay = state.day;
    state.dewCountToday = 0;
  }
  const left = 3 - state.dewCountToday;
  actions.push({
    label: 'Собрать утреннюю росу',
    hint: left > 0 ? `чистая вода · ост. ${left}` : 'роса высохла',
    staminaCost: 3,
    run: () => {
      if (left <= 0) return showToast('Утренняя роса вокруг уже собрана');
      state.dewCountToday++;
      const vessel = state.tools.find(
        (t) => t.toolType === 'vessel' && t.waterType !== 'raw' && t.waterAmount < t.maxWater
      );
      if (vessel) {
        vessel.waterType = 'clean';
        vessel.waterAmount = Math.min(vessel.maxWater, vessel.waterAmount + 1);
        showToast(`Роса собрана в «${vessel.name}» (${vessel.waterAmount}/${vessel.maxWater} чистой воды)`);
      } else {
        state.stats.thirst = clamp(state.stats.thirst + 14);
        showToast('Ты собрал утреннюю росу с травы и листьев (+жажда)');
      }
      syncPlayerVisuals();
    },
  });
}

function addRainActionIfRaining(actions) {
  if (!weather.isRaining()) return;
  actions.push({
    label: 'Собрать дождевую воду',
    hint: 'чистая вода',
    staminaCost: 2,
    run: () => {
      const vessel = state.tools.find(
        (t) => t.toolType === 'vessel' && t.waterType !== 'raw' && t.waterAmount < t.maxWater
      );
      if (vessel) {
        vessel.waterType = 'clean';
        vessel.waterAmount = vessel.maxWater;
        playerAnim.play('gather');
playerAnim.spawnBurst(state.x, world.getHeightAt(state.x, state.z) + 0.3, state.z, 'water');
syncPlayerVisuals();
        showToast(`«${vessel.name}» наполнен чистой дождевой водой (${vessel.waterAmount}/${vessel.maxWater})`);
      } else {
        state.stats.thirst = clamp(state.stats.thirst + 22);
        showToast('Ты собрал дождевую воду в ладони (+жажда)');
      }
      syncPlayerVisuals();
    },
  });
}

function openHand(side) {
  openHandPicker(side, {
    state,
    BELT_TOOLS,
    PACK_TOOLS,
    EDIBLE_ITEMS,
    HEAL_ITEMS,
    applyTreatment: (name) => survival.applyTreatment(name),
    getSharpenInfo,
    getUpgradeInfo,
    sharpenTool,
    upgradeTool,
    getTotalResources,
    getToolsInSlot,
    openActionMenu,
    equipToolToHand,
    stowToolFromHand,
    eatItem,
    drinkFromVessel,
    launchArrow,
    toggleTorch,
    extinguishTorch,
    dropTool,
    dropResource,
    syncPlayerVisuals,
    showToast,
    deployPackedShelter,
    coatSpearWithPoison,
    openInventory: () => radialInv.open('bag'),
  });
}


const bowAim = createBowAimSystem({
  scene,
  camera,
  playerMesh,
  getHandBow,
  hasArrows: () =>
    (state.inventory['Отравленная стрела'] || 0) > 0 || (state.inventory['Стрела'] || 0) > 0,
  isPoisonArrowNext: () => (state.inventory['Отравленная стрела'] || 0) > 0,
  getCameraYaw: () => cameraYaw,
  setCameraYaw: (v) => {
    cameraYaw = v;
  },
  getBaseFov: getBaseCameraFov,
  getHeightAt: (x, z) => world.getHeightAt(x, z),
  probeTarget: (x, y, z) =>
    (typeof wildlife !== 'undefined' && wildlife.probeArrowHit && wildlife.probeArrowHit(x, y, z)) ||
    (typeof fauna !== 'undefined' && fauna.probeArrowHit && fauna.probeArrowHit(x, y, z)),
  isBlocked: () =>
    menus.isMainMenu() ||
    menus.isPaused() ||
    sleepSys.isSleeping() ||
    craftMinigame.isActive() ||
    !!state.fishing,
  onFire: ({ bow, power, origin, dir, velocity }) => {
    launchArrow(bow, 'auto', null, { origin, dir, power, velocity });
  },
  showToast,
});

btnHandL.onclick = () => openHand('L');
btnHandR.onclick = () => openHand('R');
bowAim.bindShootButton(btnShoot);
btnTorch.onclick = () => {
  const t = getHandTorch();
  if (t) toggleTorch(t);
};
btnDrink.onclick = () => {
  const filled = state.tools.filter((t) => t.toolType === 'vessel' && (t.waterAmount || 0) > 0);
  if (!filled.length) return showToast('В сосудах нет воды');
  filled.sort((a, b) => (b.waterType === 'clean' ? 1 : 0) - (a.waterType === 'clean' ? 1 : 0));
  drinkFromVessel(filled[0]);
};

btnSprint.onclick = () => {
  if (!state.sprinting) {
    if (state.stats.thirst <= THIRST_NO_SPRINT_THRESHOLD) {
      return showToast('Обезвоживание — нет сил бежать, нужно попить');
    }
    if (state.stats.hunger <= HUNGER_WEAK_THRESHOLD && hasAnyPack()) {
      return showToast('Слабость от голода — поешь или сними рюкзак');
    }
    if (state.stats.stamina < 12) {
      return showToast('Слишком мало сил для бега');
    }
  }
  state.sprinting = !state.sprinting;
  btnSprint.classList.toggle('active', state.sprinting);
};


const bars = {
  health: document.getElementById('bar-health'),
  hunger: document.getElementById('bar-hunger'),
  thirst: document.getElementById('bar-thirst'),
  sleep: document.getElementById('bar-sleep'),
  stamina: document.getElementById('bar-stamina'),
  toilet: document.getElementById('bar-toilet'),
};

function showToast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  toastBox.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}
const damageFlash = document.getElementById('damage-flash');

function damagePlayer(amount, reason = '', venomSec = 0, trauma = null) {
  if (!Number.isFinite(amount)) return;
if (!Number.isFinite(state.stats.health)) state.stats.health = 100;
  const immLvl = getSkillLevel(state.skills.immunity);
  const dmg = venomSec > 0 ? Math.max(4, Math.round(amount * Math.max(0.45, 1 - (immLvl - 1) * 0.12))) : amount;
  state.stats.health = clamp(state.stats.health - dmg);
  audio.playSfx('hurt');

  if (damageFlash) {
    damageFlash.classList.add('show');
    setTimeout(() => damageFlash.classList.remove('show'), 260);
  }
  if (venomSec > 0) {
    const dur = Math.max(4, venomSec * Math.max(0.35, 1 - (immLvl - 1) * 0.15));
    state.venomTimer = Math.max(state.venomTimer, dur);
    gainSkill('immunity', 0.55);
  }
  if (trauma && typeof survival !== 'undefined') survival.applyTrauma(trauma);
  if (reason) showToast(reason);

  if (state.stats.health <= 0) {
    if (climbing.isClimbing()) climbing.forceExit();
    if (raft.isSailing()) raft.forceExit();
    if (state.fishing) cancelFishing();
    state.x = 0;
    state.z = 0;
    state.venomTimer = 0;
    state.stats.health = 45;
    state.stats.stamina = 40;
    state.stats.hunger = Math.max(25, state.stats.hunger);
    state.stats.thirst = Math.max(25, state.stats.thirst);
    state.timeMinutes += 120;
    state.bleeding = 0;
    state.injury = 0;
    state.bodyTemp = 36.4;
    showToast('Ты потерял сознание и с трудом очнулся на стартовой поляне (+2 ч)');
  }
}
function closeAllPanels() {
  actionMenu.classList.add('hidden');
  invPanel.classList.add('hidden');
  craftPanel.classList.add('hidden');
  if (typeof navigation !== 'undefined') navigation.closeFullMap();
}

function updateInventoryBadge() {
  invCount.textContent = getTotalResources() + state.tools.length;
}

const radialAction = createRadialActionUI({
  overlayEl: actionMenu,
  state,
  effectiveStaminaCost,
  clamp,
  showToast,
});

function openActionMenu(title, subtitle, actions, opts) {
  closeAllPanels();
  radialAction.open(title, subtitle, actions, opts);
}

const radialInv = createTacticalInventoryUI({
  panelEl: invPanel,
  state,
  world,
  getPackStash: () => packStash,
  getSurvival: () => survival,
  getCamp: () => camp,
  BELT_TOOLS,
  PACK_TOOLS,
  EDIBLE_ITEMS,
  HEAL_ITEMS,
  applyTreatment: (name) => survival.applyTreatment(name),
  getSharpenInfo,
  getUpgradeInfo,
  sharpenTool,
  upgradeTool,
  getTotalResources,
  getResourceCapacity,
  getToolsInSlot,
  getFreeHandSlot,
  equipToolToHand,
  stowToolFromHand,
  addItem,
  consumeOldestRawFish,
  updateInventoryBadge,
  placeToolIntoBestSlot,
  eatItem,
  drinkFromVessel,
  launchArrow,
  toggleTorch,
  extinguishTorch,
  dropTool,
  dropResource,
  deployPackedShelter,
  coatSpearWithPoison,
  interactWithPickup,
  interactWithPoiLoot,
  syncPlayerVisuals,
  showToast,
});

function renderInventory() {
  radialInv.refresh();
}

const radialCraft = createRadialCraftUI({
  panelEl: craftPanel,
  state,
  SKILL_META,
  getNearbyPickups,
  executeCraft,
});

const sleepSys = createSleepSystem({
  state,
  playerMesh,
  camera,
  world,
  clamp,
  showToast,
  syncPlayerVisuals,
  updateDayNight,
  updateBars,
});

const animalModels = createAnimalModelsManager({ gfx });

const wildlife = createWildlifeSystem({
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
  isClimbing: () => climbing.isClimbing(),
  isSleeping: () => sleepSys.isSleeping(),
  animalModels,
});

const climbing = createClimbSystem({
  state,
  playerMesh,
  camera,
  world,
  clamp,
  showToast,
  gainSkill,
  syncPlayerVisuals,
  cancelFishing,
  onLootNest: (tree) => wildlife.lootBirdNest(tree),
});

const tracking = createTrackingSystem({
  scene,
  world,
  showToast,
  openActionMenu,
  playerAnim,
  gainSkill,
  getRainIntensity: () => weather.getRainIntensity(),
});

const fauna = createFaunaSystem({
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
  isClimbing: () => climbing.isClimbing(),
  isSleeping: () => sleepSys.isSleeping(),
  btnAttack,
  getSnakes: () => wildlife.snakes,
  onHitSnake: (s, dmg, opts) => wildlife.hitSnake(s, dmg, opts),
  tracking,
  animalModels,
  onAirSwing: () => audio.playSfx('chop'),
  isSailing: () => typeof raft !== 'undefined' && raft.isSailing(),
});

const fishingSys = createFishingSystem({
  scene,
  world,
  state,
  playerMesh,
  getNearestPondCenter,
  addItem,
  damageTool,
  gainSkill,
  updateInventoryBadge,
  syncPlayerVisuals,
  closeAllPanels,
  showToast,
  playerAnim,
  clamp,
});

const traps = createTrapSystem({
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
  getAnimals: () => fauna.animals,
  onCaptureAnimal: (a) => fauna.captureAnimal(a),
  onTrapBigAnimal: (a, dmg, sec) => fauna.trapBigAnimal(a, dmg, sec),
});

const raft = createRaftSystem({
  scene,
  world,
  state,
  playerMesh,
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
  getBestTool,
  startFishing,
  clamp,
  isClimbing: () => climbing.isClimbing(),
  isSleeping: () => sleepSys.isSleeping(),
});

const packStash = createPackStashSystem({
  scene,
  world,
  state,
  EDIBLE_ITEMS,
  hasAnyPack,
  getTotalResources,
  getResourceCapacity,
  addItem,
  eatItem,
  drinkFromVessel,
  placeToolIntoBestSlot,
  updateInventoryBadge,
  syncPlayerVisuals,
  openActionMenu,
  showToast,
  playerAnim,
});

const camp = createCampSystem({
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
  getRainIntensity: () => weather.getRainIntensity(),
});

const survival = createSurvivalSystem({
  state,
  world,
  clamp,
  showToast,
  openActionMenu,
  updateInventoryBadge,
  syncPlayerVisuals,
  playerAnim,
  getRainIntensity: () => weather.getRainIntensity(),
  getHandTorch,
  isUnderCanopy: (x, z) => camp.isUnderCanopy(x, z),
  isSleeping: () => sleepSys.isSleeping(),
  damagePlayer,
});

const forestry = createForestrySystem({
  scene,
  world,
  state,
  showToast,
  addItem,
  getBestTool,
  damageTool,
  gainSkill,
  openActionMenu,
  playerAnim,
  getTotalGameDays: () => Math.max(0, (state.day || 1) - 1 + ((state.timeMinutes || 0) / 1440)),
});

if (btnDropPack) {
  btnDropPack.onclick = () => {
    if (climbing.isClimbing() || sleepSys.isSleeping()) return;
    packStash.dropBackpack();
  };
}

if (btnPickup) {
  btnPickup.onclick = () => {
    if (climbing.isClimbing() || sleepSys.isSleeping()) return;
    let best = null;
    let bestD = 2.9;
    for (const p of world.pickups) {
      const d = Math.hypot(p.x - state.x, p.z - state.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) {
      interactWithPickup(best);
      return;
    }
    let bestPack = null;
    let bestPackD = 2.9;
    for (const dp of packStash.droppedPacks) {
      const d = Math.hypot(dp.x - state.x, dp.z - state.z);
      if (d < bestPackD) {
        bestPackD = d;
        bestPack = dp;
      }
    }
    if (bestPack) {
      packStash.interactWithDroppedPack(bestPack);
      return;
    }
    let bestPoi = null;
    let bestPoiD = 3.0;
    for (const it of world.interactables) {
      if (it.kind !== 'poi_loot') continue;
      const d = Math.hypot(it.x - state.x, it.z - state.z);
      if (d < bestPoiD) {
        bestPoiD = d;
        bestPoi = it;
      }
    }
    if (bestPoi) interactWithPoiLoot(bestPoi);
  };
}

const hudCtrl = createHudController({
  state,
  world,
  packStash,
  climbing,
  raft,
  sleepSys,
  getPondFactor,
  handlers: {
    onContextAction(target) {
      if (!target) return;
      if (target.type === 'dropped_pack') packStash.interactWithDroppedPack(target.obj);
      else if (target.type === 'pickup') interactWithPickup(target.obj);
      else if (target.type === 'poi_loot') interactWithPoiLoot(target.obj);
      else if (target.type === 'campfire') interactWithCampfire(target.obj);
      else if (target.type === 'raft') raft.interactWithRaft(target.obj);
      else if (target.type === 'felled_tree') forestry.interactWithFelledTree(target.obj);
      else if (target.type === 'living_stump') forestry.interactWithLivingStump(target.obj);
      else if (target.type === 'tree') interactWithTree(target.obj);
      else if (target.type === 'rock') interactWithRock(target.obj);
      else if (target.type === 'bush') interactWithBush(target.obj);
      else if (target.type === 'mushroom') interactWithMushroom(target.obj);
      else if (target.type === 'herb') interactWithHerb(target.obj);
      else if (target.type === 'shelter') interactWithShelter(target.obj);
      else if (target.type === 'camp_struct') camp.interactWithStructure(target.obj);
      else if (target.type === 'trap') traps.interactWithTrap(target.obj);
      else if (target.type === 'water') interactWithWater();
      else interactWithGround({ x: state.x, z: state.z });
    },
  },
});

const navigation = createNavigationSystem({
  state,
  world,
  packStash,
  raft,
  getCameraYaw: () => cameraYaw,
});

const saveSys = createSaveSystem({
  state,
  world,
  traps,
  packStash,
  navigation,
  playerMesh,
  showToast,
  syncPlayerVisuals,
  updateInventoryBadge,
  updateDayNight,
  updateBars,
  survival,
  camp,
  raft,
  fauna,
  wildlife,
  forestry,
});

const menus = createMenuSystem({
  overlayEl: document.getElementById('menu-overlay'),
  audio,
  gfx,
  hasSave: () => saveSys.hasSave(),
  getSaveSummary: () => saveSys.getSaveSummary(),
  onExportSave: () => saveSys.exportCode(),
  onImportSave: (code) => saveSys.importCode(code),
  onContinue: () => {
    saveSys.load();
    showToast('Сохранение загружено');
  },
  onNewGame: () => {
    saveSys.clearSave();
    saveSys.save(true);
    tracking.clear();
    raft.clear();
    forestry.clearAll();
    playerMesh.position.set(state.x, world.getHeightAt(state.x, state.z), state.z);
    playerMesh.rotation.set(0, state.rotY, 0);
  },
  onSaveNow: (silent = false) => saveSys.save(silent),
  onResume: () => {
    lastTime = performance.now();
  },
  onRestart: () => {
    saveSys.clearSave();
    window.location.reload();
  },
});

const btnPause = document.getElementById('btn-pause');
if (btnPause) {
  btnPause.onclick = () => {
    closeAllPanels();
    menus.pause();
  };
}

// Автосохранение при сворачивании или закрытии приложения на телефоне
const autoSaveOnHide = () => {
  if (!menus.isMainMenu()) saveSys.save(true);
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autoSaveOnHide();
});
window.addEventListener('pagehide', autoSaveOnHide);

function finishCraft(recipe, score = 1, spot = null) {
  const nearby = getNearbyPickups(3.2);
  if (!canCraft(recipe, state.inventory, state.skills, nearby)) {
    showToast('Не хватает ресурсов для завершения крафта');
    return;
  }

  const cost = effectiveStaminaCost(recipe.staminaCost);
  const xpMult = score >= 0.9 ? 1.25 : 1.0;
  const bonusQuality = Math.round(score * 20);

  state.stats.stamina = clamp(state.stats.stamina - cost);
  consumeIngredients(recipe, state.inventory, state.skills, nearby, (p) => world.removePickup(p));
  playerAnim.play('build');
  audio.playSfx('craft');

  if (recipe.category === 'place_campfire') {
    const fx = spot ? spot.x : state.x + Math.sin(state.rotY) * 1.7;
    const fz = spot ? spot.z : state.z + Math.cos(state.rotY) * 1.7;
    world.createCampfire(fx, fz);
    gainSkill('firemaking', 0.95 * xpMult);
    gainSkill('fitness', 0.15);
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast('Костёр разгорелся! Тапни по нему рядом, чтобы готовить');
    return;
  }

  if (recipe.category === 'place_shelter') {
    const sx = spot ? spot.x : state.x + Math.sin(state.rotY) * 2.4;
    const sz = spot ? spot.z : state.z + Math.cos(state.rotY) * 2.4;
    world.createShelter(sx, sz, state.rotY + Math.PI);
    gainSkill('crafting', 0.95 * xpMult);
    gainSkill('fitness', 0.25);
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast('Шалаш построен! Подойди и нажми на него, чтобы лечь спать');
    return;
  }

  if (recipe.category === 'place_camp') {
  const sp = spot || camp.getPlacementSpot(recipe.structType);
  camp.createStructure(recipe.structType, sp.x, sp.z, sp.rotY);
  gainSkill('crafting', 0.9 * xpMult);
  gainSkill('fitness', 0.25);
  updateInventoryBadge();
  syncPlayerVisuals();
  showToast(`Построено: ${recipe.name}!`);
  return;
}

if (recipe.category === 'place_raft') {
    const sp = spot || raft.getPlacementSpot();
    raft.createRaft(sp.x, sp.z, sp.rotY);
    gainSkill('crafting', 1.1 * xpMult);
    gainSkill('fitness', 0.35);
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast('Плот спущен на воду! Подойди к берегу и нажми на него, чтобы отплыть');
    return;
  }

  if (recipe.category === 'place_trap') {
    const sp = spot || traps.getPlacementSpot(recipe.trapType);
    traps.placeTrap(recipe.trapType, sp.x, sp.z, sp.rotY);
    gainSkill('crafting', 0.8 * xpMult);
    gainSkill('fitness', 0.2);
    updateInventoryBadge();
    syncPlayerVisuals();
    return;
  }

  if (recipe.category === 'wearable') {
    state[recipe.wearableKey] = true;
    if (
      recipe.wearableKey === 'hasBackpack' ||
      recipe.wearableKey === 'hasFrontPack' ||
      recipe.wearableKey === 'hasBigBackpack'
    ) {
      state.handItem.L = null;
      state.handItem.R = null;
    }
    gainSkill('crafting', 0.65 * xpMult);
    syncPlayerVisuals();
    if (recipe.wearableKey === 'hasFurCloak') {
      showToast('Сделана меховая накидка! Теперь холод и дождь переносятся намного легче');
    } else if (recipe.wearableKey === 'hasBigBackpack') {
      showToast('Сделан большой походный рюкзак! (44 места + крепление шалаша)');
    } else if (recipe.wearableKey === 'hasFrontPack') {
      showToast('Сделан нагрудный рюкзак! (+16 мест спереди)');
    } else if (recipe.wearableKey === 'hasBackpack') {
      showToast('Сделан рюкзак! (24 места)');
    } else if (recipe.wearableKey === 'hasBelt') {
      showToast('Сделан пояс! В «Вещах» можно повесить до 2 предметов');
    } else {
      showToast('Сделана лямка! В «Вещах» можно повесить до 2 орудий на плечо');
    }
  } else if (recipe.category === 'tool') {
    const tool = buildTool(recipe, state.skills.crafting, bonusQuality);
    gainSkill('crafting', 0.7 * xpMult);
    const stored = placeToolIntoBestSlot(tool);
    if (stored) {
      const where =
        tool.slot === 'bow_back'
          ? 'надет за спину'
          : tool.slot === 'belt'
            ? 'на поясе'
            : tool.slot === 'pack'
              ? 'в рюкзаке'
              : 'в руке';
      showToast(`Сделано: ${tool.name} (${where}, кач. ${tool.quality}% +${bonusQuality}%)`);
    }
  } else {
    addItem(recipe.outputItem, recipe.outputQty);
    gainSkill('crafting', 0.35 * xpMult);
    showToast(`Сделано: ${recipe.outputItem} × ${recipe.outputQty}`);
  }

  gainSkill('fitness', 0.12);
  updateInventoryBadge();
  syncPlayerVisuals();
}

function executeCraft(recipe) {
  if (recipe.category === 'wearable' && state[recipe.wearableKey]) return;
  const nearby = getNearbyPickups(3.2);
  if (!canCraft(recipe, state.inventory, state.skills, nearby)) return;

  const cost = effectiveStaminaCost(recipe.staminaCost);
  if (state.stats.stamina < cost) {
    showToast('Слишком устал — передохни перед работой');
    return;
  }

  let spot = null;
  if (recipe.category === 'place_campfire') {
    const fx = state.x + Math.sin(state.rotY) * 1.7;
    const fz = state.z + Math.cos(state.rotY) * 1.7;
    if (getPondFactor(fx, fz) < 8.5) {
      showToast('Слишком близко к воде — отойди на сухое место');
      return;
    }
    if (!world.isSpotClear(fx, fz, 0.9)) {
      showToast('Здесь тесно — отойди от деревьев, камней или шалаша');
      return;
    }
    spot = { x: fx, z: fz };
  } else if (recipe.category === 'place_shelter') {
    const sx = state.x + Math.sin(state.rotY) * 2.4;
    const sz = state.z + Math.cos(state.rotY) * 2.4;
    if (getPondFactor(sx, sz) < 9.5) {
      showToast('Слишком близко к воде — поставь шалаш на сухом месте');
      return;
    }
    if (!world.isSpotClear(sx, sz, 1.45, 1.5)) {
      showToast('Место занято или слишком близко к костру — выбери свободную полянку');
      return;
    }
    spot = { x: sx, z: sz };
  }

    else if (recipe.category === 'place_camp') {
    const sp = camp.getPlacementSpot(recipe.structType);
    if (!camp.validateSpot(recipe.structType, sp)) return;
    spot = sp;

  } else if (recipe.category === 'place_raft') {
    const sp = raft.getPlacementSpot();
    if (!raft.validateSpot(sp)) return;
    spot = sp;
  } else if (recipe.category === 'place_trap') {
    const sp = traps.getPlacementSpot(recipe.trapType);
    if (!traps.validateSpot(recipe.trapType, sp)) return;
    spot = sp;
  }

  craftPanel.classList.add('hidden');
  craftMinigame.start(recipe, {
    hasLitTorch: !!getHandTorch(true),
    craftingLvl: getSkillLevel(state.skills.crafting),
    onSuccess: (score) => finishCraft(recipe, score, spot),
    onCancel: () => showToast('Крафт отменён'),
  });
}

document.getElementById('btn-inventory').onclick = () => {
  const wasHidden = invPanel.classList.contains('hidden');
  closeAllPanels();
  if (wasHidden) {
radialInv.open('bag');
  }
};

document.getElementById('btn-craft').onclick = () => {
  const wasHidden = craftPanel.classList.contains('hidden');
  closeAllPanels();
  if (wasHidden) radialCraft.open();
};

const btnGroundEl = document.getElementById('btn-ground');
if (btnGroundEl) {
  btnGroundEl.onclick = () => {
    if (climbing.isClimbing()) return showToast('Сначала слезь с дерева');
    if (raft.isSailing()) return showToast('Сначала сойди с плота на берег');
    if (state.fishing) return;
    interactWithGround({ x: state.x, z: state.z });
  };
}

document.getElementById('btn-rest').onclick = () => {
  
  if (climbing.isClimbing()) return showToast('Сначала слезь с дерева');
  if (raft.isSailing()) return showToast('Сначала сойди с плота на берег');
  if (sleepSys.isSleeping()) return;
  if (state.fishing) cancelFishing();
  openActionMenu('Отдых и сон', 'Выбери, как восстановить силы', [
    {
  label: 'Осмотреть раны и температуру',
  hint: `${state.bodyTemp.toFixed(1)}°C`,
  accent: state.bleeding > 0 || state.injury > 0 || state.bodyTemp < 35.6,
  run: () => survival.openStatusMenu(),
},
    {
      label: 'Перевести дух сидя',
      hint: '+силы · 15 мин',
      run: () => {
        state.stats.stamina = clamp(state.stats.stamina + 30);
        state.stats.sleep = clamp(state.stats.sleep + 6);
        state.timeMinutes += 15;
        showToast('Ты перевёл дух (+силы, +15 мин)');
      },
    },
    {
      label: 'Лечь спать на земле (2 часа)',
      hint: 'быстрый сон',
      run: () => sleepSys.startSleep({ hours: 2, quality: 'ground', placeName: 'Сон на земле' }),
    },
    {
      label: 'Лечь спать на земле (5 часов)',
      hint: 'глубокий сон',
      run: () => sleepSys.startSleep({ hours: 5, quality: 'ground', placeName: 'Сон на земле' }),
    },
  ]);
};


document.getElementById('btn-rot-left').onclick = () => (cameraYaw -= Math.PI / 4);
document.getElementById('btn-rot-right').onclick = () => (cameraYaw += Math.PI / 4);

const btnCamMode = document.getElementById('btn-cam-mode');
function toggleCamMode() {
  camMode = camMode === 'third' ? 'top' : 'third';
  if (btnCamMode) btnCamMode.textContent = camMode === 'third' ? '3-е' : 'Вид';
  showToast(camMode === 'third' ? 'Камера: от 3-го лица (свайп вверх/вниз меняет угол)' : 'Камера: высокий обзор');
}
if (btnCamMode) btnCamMode.onclick = toggleCamMode;

// === 6. РЫБАЛКА (вынесена в js/fishing.js) ===
function startFishing(rod) { fishingSys.start(rod); }
function cancelFishing() { fishingSys.cancel(); }

// === 7. КОНТЕКСТНЫЕ ДЕЙСТВИЯ ===

function interactWithTree(tree) {
  const axe = getBestTool('axe');
  const knife = getBestTool('knife');
  const status = tree.hasNotch ? 'Есть твоя зарубка' : 'Нет отметки';
  const hasNestEggs = !!(tree.birdNest && tree.birdNest.eggs > 0);
  if (tree.leavesLeft === undefined) tree.leavesLeft = 3;

  const actions = [
    {
      label: hasNestEggs ? 'Залезть на дерево (видно гнездо!)' : 'Залезть на дерево',
      hint: hasNestEggs ? `яиц: ${tree.birdNest.eggs}` : 'обзор и укрытие',
      accent: hasNestEggs,
      run: () => climbing.startClimb(tree),
    },
  ];

if (tree.branchesLeft > 0) {
    actions.push({
      label: 'Сломать ветку',
      hint: `осталось: ${tree.branchesLeft}`,
      staminaCost: 6,
      run: () => {
        tree.branchesLeft--;
        playerAnim.play('gather');
        playerAnim.spawnBurst(tree.x, world.getHeightAt(tree.x, tree.z) + 1.4, tree.z, 'leaves');
        addItem('Ветка');
        gainSkill('fitness', 0.12);
        showToast('Получена ветка');
      },
    });
  }

  if (tree.leavesLeft > 0) {
    actions.push({
      label: 'Собрать листья',
      hint: `осталось: ${tree.leavesLeft}`,
      staminaCost: 3,
      run: () => {
        tree.leavesLeft--;
        playerAnim.play('gather');
        playerAnim.spawnBurst(tree.x, world.getHeightAt(tree.x, tree.z) + 1.3, tree.z, 'leaves');
        addItem('Листья', 2);
        showToast('Собраны листья ×2 (для маскировки ловушки)');
      },
    });
  };


  if (axe) {
    actions.push({
      label: 'Свалить дерево (топор)',
      hint: `мини-игра · дрова, ветки и кора · кач. ${axe.quality}%`,
      accent: true,
      staminaCost: axe.quality >= 120 ? 12 : 16,
      run: () => {
        const hitsNeeded = axe.quality >= 125 ? 4 : 5;
        craftMinigame.start(
          { id: 'fell_tree', name: `Валка: ${tree.name}`, mode: 'chop' },
          {
            treeType: tree.treeType,
            hitsNeeded,
            onHit: () => {
              playerAnim.play('chop');
              playerAnim.spawnBurst(tree.x, world.getHeightAt(tree.x, tree.z) + 1.0, tree.z, 'wood');
              audio.playSfx('chop');
            },
            onSuccess: () => {
              damageTool(axe, 2);
              gainSkill('fitness', 0.45);
              const felled = world.fellTree(tree);
              if (felled) {
                forestry.spawnFelledTree({
                  x: felled.logX,
                  z: felled.logZ,
                  rotY: felled.rotY,
                  treeType: felled.treeType,
                  scale: felled.scale,
                });
                forestry.registerStump({
                  x: felled.x,
                  z: felled.z,
                  treeType: felled.treeType,
                  scale: felled.scale,
                });
              }
              showToast('Дерево повалено! Подойди к стволу, чтобы нарубить дров, веток и коры');
            },
          }
        );
      },
    });
  } else {
    actions.push({
      label: 'Свалить дерево (нужен топор)',
      hint: 'для поленьев нужно свалить ствол',
      run: () => showToast('Со стоящего дерева дрова не нарубить — сначала скрафти топор и свали дерево'),
    });
  }

  if (tree.barkLeft > 0) {
    const isBirch = tree.treeType === 'birch';
    actions.push({
      label: isBirch ? 'Содрать бересту' : 'Содрать кору',
      hint: knife
        ? `нож · шанс идеальной · ост. ${tree.barkLeft}`
        : `руками (крошится в труху) · ост. ${tree.barkLeft}`,
      staminaCost: knife ? 4 : 7,
      run: () => {
        tree.barkLeft--;
        playerAnim.play('gather');
        world.stripTreeBark(tree);
        const res = rollBarkHarvest(tree.treeType, knife, false);
        if (knife) damageTool(knife, 1);
        addItem(res.item, res.qty);
        showToast(
          res.tier === 'tinder'
            ? `Кора раскрошилась в руках: ${res.item} ×${res.qty} (для цельной нужен нож)`
            : `Добыто: ${res.item} ×${res.qty}`
        );
      },
    });
  }

  if (!tree.checkedUnderBark) {
    actions.push({
      label: 'Заглянуть под кору',
      hint: 'найти насекомых',
      staminaCost: 4,
      run: () => {
        tree.checkedUnderBark = true;
        playerAnim.play('gather');
        if (Math.random() < 0.65) {
          addItem('Личинка');
          showToast('Под корой нашлась личинка (еда или наживка)');
        } else {
          showToast('Под корой пусто');
        }
      },
    });
  }

  if (!tree.hasNotch) {
    actions.push({
      label: 'Сделать зарубку-метку',
      hint: 'ориентир',
      staminaCost: 4,
      run: () => {
        playerAnim.play('chop');
        world.addNotchToTree(tree);
        showToast(`На стволе (${tree.name}) оставлена видимая зарубка`);
      },
    });
  }

  if (tree.fruitsLeft > 0) {
    actions.push({
      label: 'Поискать плоды',
      hint: `осталось: ${tree.fruitsLeft}`,
      staminaCost: 5,
      run: () => {
        tree.fruitsLeft--;
        playerAnim.play('gather');
        if (tree.treeType === 'apple') {
          addItem('Дикое яблоко');
          showToast('Сорвано дикое яблоко');
        } else {
          addItem('Сосновая шишка');
          showToast('Найдена сухая шишка (растопка для костра)');
        }
      },
    });
  }

  if (state.stats.toilet < 75) {
    actions.push({
      label: 'Справить нужду у дерева',
      hint: 'сброс нужды',
      run: () => {
        playerAnim.play('relief');
        state.stats.toilet = 100;
        showToast('Стало значительно легче');
      },
    });
  }

  addDewActionIfMorning(actions);
  addRainActionIfRaining(actions);
  openActionMenu(tree.name, status, actions);
}

function interactWithRock(rock) {
  playerAnim.play('gather');
  openActionMenu(
    rock.inspected ? rock.name : 'Неизвестный камень',
    rock.inspected ? rock.desc : 'Осмотри породу перед сбором',
    [
      {
        label: 'Осмотреть породу',
        hint: 'оценка',
        run: () => {
          rock.inspected = true;
          showToast(`${rock.name}: ${rock.desc}`);
        },
      },
      {
        label: 'Подобрать камень',
        hint: 'в руки',
        staminaCost: 5,
        run: () => {
          if (getTotalResources() >= getResourceCapacity()) {
            return showToast(getFullCapHint());;
          }
          addItem(rock.name);
          world.removeInteractable(rock);
          gainSkill('fitness', 0.1);
          showToast(`Подобран камень: ${rock.name}`);
        },
      },
    ]
  );
}

function interactWithPickup(pickup) {
  if (pickup.itemType === 'tool' && pickup.tool && pickup.tool.toolType === 'vessel') {
    const v = pickup.tool;
    const amt = v.waterAmount || 0;
    const maxW = v.maxWater || 3;
    const rain = weather.getRainIntensity();
    const covered = camp.isUnderCanopy && camp.isUnderCanopy(pickup.x, pickup.z);
    const pct = Math.min(99, Math.round((v.rainProgress || 0) * 100));
    const typeLabel = amt <= 0 ? 'пусто' : v.waterType === 'clean' ? 'чистая вода' : 'сырая вода';
    let sub = `Вода: ${amt}/${maxW} (${typeLabel})`;
    if (amt >= maxW) sub += ' · полон';
    else if (covered) sub += ' · под навесом (дождь не попадает)';
    else if (rain > 0.12) sub += ` · собирает дождь (${pct}%)`;
    else sub += ' · ждёт дождя для сбора чистой воды';

    const actions = [];
    if (amt > 0) {
      actions.push({
        label: 'Попить из сосуда',
        hint: v.waterType === 'clean' ? 'чистая вода (+38 жажды)' : 'сырая вода',
        accent: v.waterType === 'clean',
        run: () => drinkFromVessel(v),
      });
    }
    actions.push({
      label: 'Забрать сосуд',
      hint: `${amt}/${maxW}`,
      accent: amt <= 0,
      run: () => {
        playerAnim.play('gather');
        const ok = placeToolIntoBestSlot(v, false);
        if (ok) {
          world.removePickup(pickup);
          showToast(`Подобрано: ${v.name}`);
        }
      },
    });
    openActionMenu(v.name, sub, actions);
    return;
  }

  playerAnim.play('gather');
  if (pickup.itemType === 'tool') {
    const ok = placeToolIntoBestSlot(pickup.tool, false);
    if (ok) {
      world.removePickup(pickup);
      showToast(`Подобрано: ${pickup.tool.name}`);
    }
  } else {
    const free = getResourceCapacity() - getTotalResources();
    if (free <= 0) {
      return showToast(getFullCapHint());;
    }
    const take = Math.min(free, pickup.qty);
    if (pickup.itemName === 'Сырая рыба') {
      const batch = pickup.fishFreshness ? pickup.fishFreshness.splice(0, take) : Array(take).fill(80);
      addItem('Сырая рыба', take, batch);
    } else if (pickup.itemName === 'Сырое мясо') {
      const batch = pickup.meatFreshness ? pickup.meatFreshness.splice(0, take) : Array(take).fill(88);
      addItem('Сырое мясо', take, batch);
    } else {
      state.inventory[pickup.itemName] = (state.inventory[pickup.itemName] || 0) + take;
      updateInventoryBadge();
      syncPlayerVisuals();
    }
    pickup.qty -= take;
    if (pickup.qty <= 0) world.removePickup(pickup);
    showToast(`Подобрано: ${pickup.itemName} × ${take}`);
  }
}

function interactWithBush(bush) {
  if (bush.leavesLeft === undefined) bush.leavesLeft = 2;
  const actions = [];
  if (bush.berriesLeft > 0) {
    actions.push({
      label: `Собрать: ${bush.itemName}`,
      hint: `осталось: ${bush.berriesLeft}`,
      accent: true,
      staminaCost: 3,
      run: () => {
        bush.berriesLeft--;
        playerAnim.play('gather');
        addItem(bush.itemName);
        if (bush.berriesLeft === 0) {
          for (const b of bush.berryMeshes) b.visible = false;
        }
        world.recordBushMod(bush);
        showToast(`Собрано: ${bush.itemName}`);
      },
    });
  }
  if (bush.leavesLeft > 0) {
    actions.push({
      label: 'Нарвать листьев',
      hint: `осталось: ${bush.leavesLeft}`,
      staminaCost: 2,
      run: () => {
        bush.leavesLeft--;
        playerAnim.play('gather');
        playerAnim.spawnBurst(bush.x, world.getHeightAt(bush.x, bush.z) + 0.4, bush.z, 'leaves');
        addItem('Листья', 2);
        showToast('Собраны листья ×2 (для маскировки ловушек)');
      },
    });
  }
  if (!actions.length) {
    showToast('На этом кусте уже ничего не осталось');
    return;
  }
  openActionMenu(bush.name, bush.desc, actions);
}

function interactWithMushroom(mush) {
  openActionMenu(mush.name, mush.desc, [
    {
      label: `Срезать: ${mush.itemName}`,
      hint: 'в руки / рюкзак',
      staminaCost: 3,
      run: () => {
        addItem(mush.itemName);
        world.removeInteractable(mush);
        showToast(`Собран гриб: ${mush.itemName}`);
      },
    },
  ]);
}

function interactWithHerb(herb) {
  openActionMenu(herb.name, herb.desc, [
    {
      label: `Сорвать: ${herb.itemName}`,
      hint: 'лечебная трава',
      accent: true,
      staminaCost: 2,
      run: () => {
        playerAnim.play('gather');
        addItem(herb.itemName, 1);
        world.removeInteractable(herb);
        showToast(`Собрано: ${herb.itemName} (примени через панель температуры сверху)`);
      },
    },
  ]);
}

function interactWithPoiLoot(poi) {
  const listText = (poi.loot || []).map((l) => `${l.item} ×${l.qty}`).join(', ');
  openActionMenu(poi.name, poi.desc || 'Старые припасы', [
    {
      label: 'Обыскать и забрать',
      hint: listText || 'припасы',
      accent: true,
      staminaCost: 4,
      run: () => {
        playerAnim.play('gather');
        playerAnim.spawnBurst(poi.x, world.getHeightAt(poi.x, poi.z) + 0.4, poi.z, 'wood');
        for (const entry of poi.loot || []) {
          addItem(entry.item, entry.qty);
        }
        world.removeInteractable(poi);
        gainSkill('crafting', 0.25);
        showToast(`Найдено: ${listText}`);
      },
    },
  ]);
}

function interactWithShelter(shelter) {
  const hour = (state.timeMinutes / 60) % 24;
  const hrsToDawn = hour >= 6 ? 24 - hour + 6 : 6 - hour;
  openActionMenu(shelter.name, 'Надёжное укрытие — быстрое восстановление бодрости', [
    {
      label: 'Поспать в шалаше (3 часа)',
      hint: '+бодрость ++силы',
      run: () => sleepSys.startSleep({ hours: 3, quality: 'shelter', placeName: 'Сон в шалаше', shelter }),
    },
    {
      label: 'Поспать в шалаше (6 часов)',
      hint: 'полное восстановление',
      run: () => sleepSys.startSleep({ hours: 6, quality: 'shelter', placeName: 'Сон в шалаше', shelter }),
    },
    {
      label: `Спать до рассвета (~${hrsToDawn.toFixed(1)} ч)`,
      hint: 'до 06:00',
      run: () =>
        sleepSys.startSleep({
          hours: Math.max(1, hrsToDawn),
          quality: 'shelter',
          placeName: 'Сон в шалаше до рассвета',
          shelter,
        }),
    },
    {
      label: 'Сложить и забрать шалаш',
      hint: 'в связку',
      staminaCost: 10,
      run: () => packShelter(shelter),
    },
  ]);
}

function interactWithGround(pt) {
  const soil = world.getSoilAt(pt.x, pt.z);
  const actions = [
    {
      label: 'Раскопать землю',
      hint: 'руками',
      staminaCost: 10,
      run: () => {
        world.addDigSpot(pt.x, pt.z, soil.id);
        playerAnim.play('dig');
playerAnim.spawnBurst(pt.x, world.getHeightAt(pt.x, pt.z) + 0.1, pt.z, 'dirt');
        gainSkill('fitness', 0.2);
        if (soil.id === 'clay') {
          addItem('Сырая глина');
          showToast('Добыта сырая глина (можно слепить котелок)');
        } else if (soil.id === 'sand') {
          addItem('Песок');
          if (Math.random() < 0.28) {
            addItem('Кремень');
            showToast('Добыт песок, а вместе с ним попался кремень!');
          } else {
            showToast('Добыт чистый песок (пригодится для фильтра воды)');
          }
        } else if (soil.id === 'rocky') {
          addItem('Острый скол камня');
          showToast('Выкопан острый скол камня');
        } else {
          const item = Math.random() < 0.55 ? 'Дождевой червь' : 'Съедобный корень';
          addItem(item);
          showToast(`В чернозёме найдено: ${item}`);
        }
      },
    },

    {
    label: 'Выкопать ловушку',
    hint: 'яма на зверя',
    staminaCost: 14,
    run: () => traps.digTrap(pt.x, pt.z),
  },
    {
    
      label: 'Справить нужду',
      hint: 'в любом месте',
      run: () => {
        playerAnim.play('relief');
        state.stats.toilet = 100;
        showToast('Стало значительно легче');
      },
    },
  ];
  const nearTrack = tracking.findNearestTrack(pt.x, pt.z, 3.2);
  if (nearTrack) {
    actions.unshift({
      label: 'Осмотреть след на земле',
      hint: nearTrack.poisoned ? 'яд!' : nearTrack.wounded ? 'кровь!' : 'кто прошёл?',
      accent: true,
      run: () => tracking.inspectTrack(nearTrack),
    });
  }
  addDewActionIfMorning(actions);
  addRainActionIfRaining(actions);
  if ((state.inventory['Сложенный шалаш'] || 0) > 0) {
  actions.unshift({
    label: 'Разложить шалаш здесь',
    hint: 'из связки',
    staminaCost: 8,
    run: () => deployPackedShelter(),
  });
}
  openActionMenu('Земля под ногами', `Порода: ${soil.name}`, actions);
}

function interactWithWater() {
  const rod = getBestTool('rod');
  const filter = getBestTool('filter');
  const hasBait =
    (state.inventory['Дождевой червь'] || 0) > 0 ||
    (state.inventory['Личинка'] || 0) > 0 ||
    (state.inventory['Испорченная рыба'] || 0) > 0;
  const freeVessel = state.tools.find(
    (t) => t.toolType === 'vessel' && t.waterAmount < t.maxWater
  );
  const cleanVessel = state.tools.find(
    (t) => t.toolType === 'vessel' && t.waterType !== 'raw' && t.waterAmount < t.maxWater
  );

  const actions = [];

  if (rod && hasBait) {
    actions.push({
      label: 'Закинуть удочку',
      hint: 'рыбалка · ~4 сек',
      accent: true,
      staminaCost: 8,
      run: () => startFishing(rod),
    });
  }

  if (filter && cleanVessel) {
    actions.push({
      label: 'Набрать через фильтр',
      hint: `${cleanVessel.name} · чист.`,
      accent: true,
      run: () => {
        cleanVessel.waterType = 'clean';
        cleanVessel.waterAmount = cleanVessel.maxWater;
        damageTool(filter, 1);
        playerAnim.play('gather');
        syncPlayerVisuals();
        showToast(`«${cleanVessel.name}» наполнен чистой фильтрованной водой`);
      },
    });
  }

  if (freeVessel) {
    actions.push({
      label: 'Набрать сырой воды',
      hint: `${freeVessel.name} · к костру`,
      run: () => {
        freeVessel.waterType = 'raw';
        freeVessel.waterAmount = freeVessel.maxWater;
        playerAnim.play('gather');
        syncPlayerVisuals();
        showToast(`«${freeVessel.name}» наполнен сырой водой (${freeVessel.waterAmount}/${freeVessel.maxWater}) — вскипяти на костре`);
      },
    });
  }

  if (filter) {
    actions.push({
      label: 'Попить через фильтр',
      hint: `чистая · ${filter.durability}/${filter.maxDurability}`,
      accent: true,
      run: () => {
        state.stats.thirst = clamp(state.stats.thirst + 45);
        damageTool(filter, 1);
        playerAnim.play('drink');
        showToast('Чистая фильтрованная вода (+жажда без риска)');
      },
    });
  }

  actions.push({
    label: 'Попить сырой воды',
    hint: 'риск расстройства',
    run: () => {
      state.stats.thirst = clamp(state.stats.thirst + 32);
      playerAnim.play('drink');
      if (Math.random() < 0.38) {
        state.stats.toilet = clamp(state.stats.toilet - 25);
        showToast('Жажда утолена, но живот скрутило — вскипяти на костре или сделай фильтр');
      } else {
        showToast('Ты напился холодной воды');
      }
    },
  });

  const tips = [];
  if (!rod) tips.push('удочка');
  else if (!hasBait) tips.push('наживка');
  if (!state.tools.some((t) => t.toolType === 'vessel')) tips.push('сосуд');
  if (!filter) tips.push('фильтр');
  const subtitle = tips.length ? `Для доп. действий нужны: ${tips.join(', ')}` : 'Вода, рыба и песок у берега';

  openActionMenu('Лесной водоём', subtitle, actions);
}

function interactWithCampfire(fire) {
  const alive = fire.fuel > 0;
  const rawFish = state.rawFish.length;
  const rawEggs = state.inventory['Птичье яйцо'] || 0;
  const rawMeat = (state.inventory['Сырое мясо'] || 0) + (state.inventory['Змеиное мясо'] || 0);  
  const rawRoot = state.inventory['Съедобный корень'] || 0;
  const rawMush = (state.inventory['Белый гриб'] || 0) + (state.inventory['Сыроежка'] || 0);
  const rawVessel = state.tools.find(
    (t) => t.toolType === 'vessel' && t.waterType === 'raw' && t.waterAmount > 0
  );
  const unlitTorch = state.tools.find((t) => t.toolType === 'torch' && !t.lit);
  const hasFuel = (state.inventory['Дрова'] || 0) > 0 || (state.inventory['Ветка'] || 0) > 0;

  const actions = [];

  // 1. Топливо и уголь — всегда под рукой сверху
  if (hasFuel || !alive) {
    actions.push({
      label: alive ? 'Подкинуть дров / веток' : 'Разжечь снова (дрова / ветки)',
      hint: hasFuel ? (alive ? 'продлить огонь' : 'вернуть пламя') : 'нет дров или веток',
      run: () => {
        if ((state.inventory['Дрова'] || 0) > 0) {
          state.inventory['Дрова']--;
          fire.fuel = Math.min(100, fire.fuel + 55);
          fire.coalReady = Math.min(4, fire.coalReady + 1);
          showToast('Подкинуто полено — огонь разгорелся сильнее');
        } else if ((state.inventory['Ветка'] || 0) > 0) {
          state.inventory['Ветка']--;
          fire.fuel = Math.min(100, fire.fuel + 30);
          showToast('Подкинута ветка');
        } else {
          showToast('Нет веток или дров');
        }
        updateInventoryBadge();
        syncPlayerVisuals();
      },
    });
  }

  if (fire.coalReady > 0) {
    actions.push({
      label: alive ? 'Взять древесный уголь' : 'Собрать уголь',
      hint: alive ? `доступно: ${fire.coalReady}` : `остывшие угли: ×${fire.coalReady}`,
      accent: !alive,
      run: () => {
        if (!alive) {
          const take = fire.coalReady;
          fire.coalReady = 0;
          addItem('Древесный уголь', take);
          showToast(`Собран древесный уголь ×${take} из потухшего костра`);
        } else {
          fire.coalReady--;
          addItem('Древесный уголь');
          showToast('Собран древесный уголь (для фильтра воды)');
        }
      },
    });
  }

  // 2. Действия при горящем огне — показываем только доступное
  let hasCookOptions = false;
  if (alive) {
    if (unlitTorch) {
      actions.push({
        label: 'Зажечь факел от костра',
        hint: 'бесплатно',
        run: () => {
          if (unlitTorch.slot !== 'handL' && unlitTorch.slot !== 'handR') {
            const free = getFreeHandSlot();
            if (!free) return showToast('Возьми факел в руку (нажми на иконку руки)');
            equipToolToHand(unlitTorch, free === 'handL' ? 'L' : 'R');
          }
          lightTorch(unlitTorch, true);
        },
      });
    }

    if (rawVessel) {
      hasCookOptions = true;
      actions.push({
        label: `Вскипятить воду (${rawVessel.name})`,
        hint: `${rawVessel.waterAmount}/${rawVessel.maxWater} · очистить`,
        run: () => {
          rawVessel.waterType = 'clean';
          damageTool(rawVessel, 1);
          syncPlayerVisuals();
          state.timeMinutes += 10;
          showToast(`Вода в «${rawVessel.name}» вскипячена!`);
        },
      });
    }

    if (rawFish > 0) {
      hasCookOptions = true;
      actions.push({
        label: 'Пожарить рыбу',
        hint: `есть: ${rawFish}`,
        run: () => {
          consumeOldestRawFish();
          addItem('Жареная рыба');
          state.timeMinutes += 8;
          showToast('Рыба поджарена — теперь она не испортится!');
        },
      });
    }

    if (rawMeat > 0) {
      hasCookOptions = true;
      actions.push({
        label: 'Пожарить мясо',
        hint: `есть: ${rawMeat}`,
        run: () => {
          if ((state.inventory['Сырое мясо'] || 0) > 0) consumeOldestRawMeat();
          else state.inventory['Змеиное мясо']--;
          addItem('Жареное мясо');
          state.timeMinutes += 8;
          showToast('Мясо прожарено (+здоровье и сытость)');
        },
      });
    }

    if (rawEggs > 0) {
      hasCookOptions = true;
      actions.push({
        label: 'Пожарить яйцо',
        hint: `есть: ${rawEggs}`,
        run: () => {
          state.inventory['Птичье яйцо']--;
          addItem('Жареное яйцо');
          state.timeMinutes += 5;
          showToast('Яйцо поджарено на камнях у костра!');
        },
      });
    }

    if (rawMush > 0) {
      hasCookOptions = true;
      actions.push({
        label: 'Пожарить грибы',
        hint: `есть: ${rawMush}`,
        run: () => {
          if ((state.inventory['Сыроежка'] || 0) > 0) state.inventory['Сыроежка']--;
          else state.inventory['Белый гриб']--;
          addItem('Жареный гриб');
          state.timeMinutes += 6;
          showToast('Гриб поджарен на углях!');
        },
      });
    }

    if (rawRoot > 0) {
      hasCookOptions = true;
      actions.push({
        label: 'Запечь корень',
        hint: `есть: ${rawRoot}`,
        run: () => {
          state.inventory['Съедобный корень']--;
          addItem('Жареный корень');
          state.timeMinutes += 6;
          showToast('Корень запечён на углях');
        },
      });
    }

    actions.push({
      label: 'Погреться и вздремнуть',
      hint: '+бодрость +силы · 4 ч',
      run: () => sleepSys.startSleep({ hours: 4, quality: 'campfire', placeName: 'Сон у костра' }),
    });

    actions.push({
      label: 'Потушить костёр',
      hint: 'засыпать · +уголь',
      staminaCost: 4,
      run: () => {
        fire.fuel = 0;
        fire.coalReady = Math.min(4, fire.coalReady + 1);
        playerAnim.play('dig');
        playerAnim.spawnBurst(fire.x, world.getHeightAt(fire.x, fire.z) + 0.35, fire.z, 'steam');
        showToast('Костёр потушен — тёплый уголь можно забрать');
      },
    });
  } else {
    actions.push({
      label: 'Разобрать кострище',
      hint: 'очистить место · +Гранит',
      staminaCost: 4,
      run: () => {
        playerAnim.play('gather');
        world.removeInteractable(fire);
        addItem('Гранит', 1);
        showToast('Кострище разобрано (+Гранит)');
      },
    });
  }

  const status = alive
    ? hasCookOptions
      ? `Горит · топливо ${Math.round(fire.fuel)}%`
      : `Горит · ${Math.round(fire.fuel)}% (принеси еду или сырую воду для готовки)`
    : 'Прогорел — подкинь дров или разбери';

  openActionMenu(fire.name, status, actions);
}


// === 8. УПРАВЛЕНИЕ ===
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyP' && !e.repeat && !menus.isOpen()) weather.cycleWeather();
  if (e.code === 'KeyV' && !e.repeat && !menus.isOpen()) toggleCamMode();
  if (e.code === 'Escape' && !e.repeat && !sleepSys.isSleeping() && !craftMinigame.isActive()) {
    closeAllPanels();
    menus.togglePause();
  }
});
window.addEventListener('keyup', (e) => (keys[e.code] = false));

const joyPad = document.getElementById('joy-pad');
const joyThumb = document.getElementById('joy-thumb');

const joy = { active: false, pointerId: null, dx: 0, dy: 0, sprint: false };

function setJoyThumbOffset(ox = 0, oy = 0) {
  if (!joyThumb) return;
  joyThumb.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
}

function resetJoyState() {
  joy.active = false;
  joy.pointerId = null;
  joy.dx = 0;
  joy.dy = 0;
  joy.sprint = false;
  joyPad.classList.remove('sprinting');
  setJoyThumbOffset(0, 0);
}
resetJoyState();

function updateJoyFromPointer(e) {
  const rect = joyPad.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const rawX = e.clientX - cx;
  const rawY = e.clientY - cy;
  const dist = Math.hypot(rawX, rawY);
  const maxR = Math.min(rect.width, rect.height) * 0.4;
  const clamped = Math.min(dist, maxR);
  const angle = Math.atan2(rawY, rawX);

  joy.dx = dist > 4 ? (Math.cos(angle) * clamped) / maxR : 0;
  joy.dy = dist > 4 ? (Math.sin(angle) * clamped) / maxR : 0;
  // Довёл палец до края круга — бег включается автоматически!
  joy.sprint = dist >= maxR * 0.94;
  joyPad.classList.toggle('sprinting', joy.sprint);
  setJoyThumbOffset(joy.dx * maxR, joy.dy * maxR);
}

joyPad.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  joy.active = true;
  joy.pointerId = e.pointerId;
  try {
    joyPad.setPointerCapture(e.pointerId);
  } catch {
    // ignore capture error
  }
  updateJoyFromPointer(e);
});

joyPad.addEventListener('pointermove', (e) => {
  if (!joy.active || e.pointerId !== joy.pointerId) return;
  e.stopPropagation();
  updateJoyFromPointer(e);
});

function releaseJoy(e) {
  if (!joy.active) return;
  if (e && typeof e.pointerId === 'number' && e.pointerId !== joy.pointerId) return;
  resetJoyState();
}
joyPad.addEventListener('pointerup', releaseJoy);
joyPad.addEventListener('pointercancel', releaseJoy);
joyPad.addEventListener('lostpointercapture', resetJoyState);
window.addEventListener('blur', resetJoyState);
window.addEventListener('resize', resetJoyState);
window.addEventListener('orientationchange', resetJoyState);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) resetJoyState();
});

const camDrag = { active: false, pointerId: null, startX: 0, startY: 0, lastX: 0, lastY: 0, dragged: false };
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function handleNearbyObjectTap(clientX, clientY) {
  if (state.fishing || sleepSys.isSleeping()) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const handBow = getHandBow();
  if (handBow) {
    const shootMeshes = [...fauna.animals.map((a) => a.mesh), ...wildlife.snakes.map((s) => s.mesh)];
    const targetHits = raycaster.intersectObjects(shootMeshes, true);
    if (targetHits.length > 0) {
      let curr = targetHits[0].object;
      while (curr && !curr.userData.interactable) curr = curr.parent;
      const t = curr && curr.userData.interactable;
      if (t && Math.hypot(t.x - playerMesh.position.x, t.z - playerMesh.position.z) <= 26) {
        launchArrow(handBow, 'auto', {
          x: t.x,
          y: world.getHeightAt(t.x, t.z) + (t.kind === 'snake' ? 0.15 : 0.55),
          z: t.z,
        });
        return;
      }
    }
    if (climbing.isPerched()) {
      const groundHits = raycaster.intersectObject(world.groundMesh, true);
      if (groundHits.length > 0) {
        const pt = groundHits[0].point;
        launchArrow(handBow, 'auto', { x: pt.x, y: pt.y + 0.15, z: pt.z });
      }
      return;
    }
  }
  if (climbing.isClimbing()) return;

  // Проверяем только ближайшие объекты (быстро и без лишнего мусора)
  const nearMeshes = [];
  for (let i = 0; i < world.interactables.length; i++) {
    const it = world.interactables[i];
    if (!it.mesh || !it.mesh.visible) continue;
    if (Math.hypot(it.x - state.x, it.z - state.z) <= 14) nearMeshes.push(it.mesh);
  }

  const objHits = raycaster.intersectObjects(nearMeshes, true);
  let chosen = null;
  let farHit = null;

  const isIgnoredHitObject = (obj) => {
    let cur = obj;
    while (cur) {
      if (cur.userData && cur.userData.noRaycast) return true;
      if (cur.isPoints || cur.isSprite) return true;
      if (cur.userData && cur.userData.interactable) break;
      cur = cur.parent;
    }
    return false;
  };

  // Выбираем строго ближайший к лучу касания объект (без декоративных частиц/ореолов).
  // Только если первым задета крона дерева, а прямо за ней лежит предмет/рюкзак — даём приоритет предмету.
  for (let i = 0; i < objHits.length; i++) {
    const hitObj = objHits[i].object;
    if (isIgnoredHitObject(hitObj)) continue;
    let curr = hitObj;
    while (curr && !curr.userData.interactable) curr = curr.parent;
    const t = curr && curr.userData.interactable;
    if (!t) continue;
    const d = Math.hypot(t.x - state.x, t.z - state.z);
    const maxTapDist = t.kind === 'raft' ? 5.6 : 4.2;
    if (d > maxTapDist) {
      if (!farHit) farHit = t;
      continue;
    }
    if (!chosen) {
      chosen = t;
      if (t.kind !== 'tree') break;
    } else if (chosen.kind === 'tree' && (t.kind === 'pickup' || t.kind === 'dropped_pack' || t.kind === 'trap')) {
      chosen = t;
      break;
    }
  }

  // Тап по земле: подхватываем мелкий предмет только если тап попал почти точно в него (<= 0.42 м),
  // чтобы свободные участки земли в лагере всегда оставались кликабельными для действий с почвой.
  let groundTapPt = null;
  if (!chosen) {
    const gHits = raycaster.intersectObject(world.groundMesh, true);
    if (gHits.length > 0) {
      const gp = gHits[0].point;
      groundTapPt = gp;
      let bestP = null;
      let bestPd = 0.42;
      for (const p of world.pickups) {
        if (Math.hypot(p.x - state.x, p.z - state.z) > 4.2) continue;
        const dp = Math.hypot(p.x - gp.x, p.z - gp.z);
        if (dp < bestPd) {
          bestPd = dp;
          bestP = p;
        }
      }
      if (bestP) chosen = bestP;
    }
  }

  if (chosen) {
    if (chosen.kind === 'tree') interactWithTree(chosen);
    else if (chosen.kind === 'rock') interactWithRock(chosen);
    else if (chosen.kind === 'campfire') interactWithCampfire(chosen);
    else if (chosen.kind === 'pickup') interactWithPickup(chosen);
    else if (chosen.kind === 'dropped_pack') packStash.interactWithDroppedPack(chosen);
    else if (chosen.kind === 'bush') interactWithBush(chosen);
    else if (chosen.kind === 'mushroom') interactWithMushroom(chosen);
    else if (chosen.kind === 'herb') interactWithHerb(chosen);
    else if (chosen.kind === 'camp_struct') camp.interactWithStructure(chosen);
    else if (chosen.kind === 'shelter') interactWithShelter(chosen);
    else if (chosen.kind === 'snake') wildlife.interactWithSnake(chosen);
    else if (chosen.kind === 'snake_nest') wildlife.interactWithSnakeNest(chosen);
    else if (chosen.kind === 'animal') fauna.interactWithAnimal(chosen);
    else if (chosen.kind === 'trap') traps.interactWithTrap(chosen);
    else if (chosen.kind === 'raft') raft.interactWithRaft(chosen);
    else if (chosen.kind === 'poi_loot') interactWithPoiLoot(chosen);
    else if (chosen.kind === 'felled_tree') forestry.interactWithFelledTree(chosen);
    else if (chosen.kind === 'living_stump') forestry.interactWithLivingStump(chosen);
    return;
  }

  // Сначала проверяем реальную воду (где дно ниже -0.33), чтобы тап по озеру/реке открывал меню водоёма
  const waterHits = raycaster.intersectObject(world.waterMesh, true);
  if (waterHits.length > 0) {
    const realHit = waterHits.find((h) => world.getHeightAt(h.point.x, h.point.z) < -0.33);
    if (realHit) {
      const p = realHit.point;
      const dist = Math.hypot(p.x - state.x, p.z - state.z);
      if (dist > 5.0 && getPondFactor(state.x, state.z) > 10.5) {
        showToast('Подойди ближе к берегу водоёма');
        return;
      }
      interactWithWater();
      return;
    }
  }

  // Свободная точка на земле в пределах 4.5 м: сначала следы (<= 0.85 м), иначе — действия с землёй!
  if (groundTapPt && groundTapPt.y >= -0.32 && Math.hypot(groundTapPt.x - state.x, groundTapPt.z - state.z) <= 4.5) {
    const tappedTrack = tracking.findNearestTrack(groundTapPt.x, groundTapPt.z, 0.85);
    if (tappedTrack) {
      tracking.inspectTrack(tappedTrack);
      return;
    }
    interactWithGround({ x: groundTapPt.x, z: groundTapPt.z });
    return;
  }

  if (farHit) {
    showToast(`Подойди ближе к объекту (${farHit.name})`);
  }
}

canvas.addEventListener('pointerdown', (e) => {
  if (camDrag.active) return;
  camDrag.active = true;
  camDrag.pointerId = e.pointerId;
  camDrag.startX = e.clientX;
  camDrag.startY = e.clientY;
  camDrag.lastX = e.clientX;
  camDrag.lastY = e.clientY;
  camDrag.dragged = false;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!camDrag.active || e.pointerId !== camDrag.pointerId) return;
  const totalMove = Math.hypot(e.clientX - camDrag.startX, e.clientY - camDrag.startY);
  if (totalMove > 9) {
    camDrag.dragged = true;
    const dx = e.clientX - camDrag.lastX;
    const dy = e.clientY - camDrag.lastY;
    if (bowAim.isDrawing()) {
      bowAim.handleExtraTouchDelta(dx, dy);
    } else {
      cameraYaw -= dx * 0.0082;
      if (camMode === 'third') {
        camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055, 0.08, 0.95);
      }
    }
  }
  camDrag.lastX = e.clientX;
  camDrag.lastY = e.clientY;
});

canvas.addEventListener('wheel', (e) => {
  if (camMode !== 'third') return;
  camDist = THREE.MathUtils.clamp(camDist + Math.sign(e.deltaY) * 0.55, 3.2, 13.5);
}, { passive: true });

function endCamDrag(e) {
  if (!camDrag.active || e.pointerId !== camDrag.pointerId) return;
  const wasTap = !camDrag.dragged;
  camDrag.active = false;
  camDrag.pointerId = null;
  if (wasTap) {
    closeAllPanels();
    handleNearbyObjectTap(e.clientX, e.clientY);
  }
}
canvas.addEventListener('pointerup', endCamDrag);
canvas.addEventListener('pointercancel', endCamDrag);

// === 9. ИГРОВОЙ ЦИКЛ ===
let lastTime = performance.now();

const _sunDirVec = new THREE.Vector3();
const _sunRightVec = new THREE.Vector3();
const _sunUpVec = new THREE.Vector3();
const _worldUpVec = new THREE.Vector3(0, 1, 0);
const _sunAnchorVec = new THREE.Vector3();

function updateDayNight() {
  const hour = (state.timeMinutes / 60) % 24;
  const hh = String(Math.floor(hour)).padStart(2, '0');
  const mm = String(Math.floor(state.timeMinutes % 60)).padStart(2, '0');
  clockPill.textContent = `День ${state.day} · ${hh}:${mm}`;

  const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
  const sunHeight = Math.sin(sunAngle);
  const daylight = THREE.MathUtils.clamp((sunHeight + 0.25) / 1.1, 0, 1);

  const atm = weather.getAtmosphere(hour);
  // Вычисляем направление солнца/луны и привязываем центр фрустума теней к сетке текселей вокруг игрока
  const elevY = Math.max(0.26, Math.abs(sunHeight) * 0.92 + 0.14);
  _sunDirVec.set(Math.cos(sunAngle) * 0.95, elevY, 0.52).normalize();

  const pY = playerMesh ? playerMesh.position.y : world.getHeightAt(state.x, state.z);
  _sunAnchorVec.set(state.x, pY, state.z);

  if (sunLight.castShadow && sunLight.shadow && sunLight.shadow.camera) {
    const cam = sunLight.shadow.camera;
    const frustumW = Math.max(1, cam.right - cam.left);
    const mapW = Math.max(256, sunLight.shadow.mapSize.width || 1024);
    const texelSize = frustumW / mapW;

    _sunRightVec.crossVectors(_worldUpVec, _sunDirVec);
    if (_sunRightVec.lengthSq() < 1e-5) _sunRightVec.set(1, 0, 0);
    else _sunRightVec.normalize();
    _sunUpVec.crossVectors(_sunDirVec, _sunRightVec).normalize();

    const rCoord = _sunAnchorVec.dot(_sunRightVec);
    const uCoord = _sunAnchorVec.dot(_sunUpVec);
    const dCoord = _sunAnchorVec.dot(_sunDirVec);
    const rSnapped = Math.round(rCoord / texelSize) * texelSize;
    const uSnapped = Math.round(uCoord / texelSize) * texelSize;

    _sunAnchorVec
      .copy(_sunRightVec)
      .multiplyScalar(rSnapped)
      .addScaledVector(_sunUpVec, uSnapped)
      .addScaledVector(_sunDirVec, dCoord);
  }

  const sunDist = 68;
  sunLight.target.position.copy(_sunAnchorVec);
  sunLight.position.copy(_sunAnchorVec).addScaledVector(_sunDirVec, sunDist);
  sunLight.target.updateMatrixWorld();
  sunLight.updateMatrixWorld();

  visuals.updateAtmosphere({
    hour,
    daylight,
    atm,
    playerX: state.x,
    playerZ: state.z,
  });

  // На мобильных в тёмную дождливую ночь тени от тусклого направленного света невидимы,
  // но shadow-pass съедает +50–70 draw calls — автоматически ставим его на паузу с гистерезисом
  if (isMobileDevice && typeof gfx !== 'undefined' && gfx) {
    const presetShadows = !!gfx.getPreset().shadows;
    if (!presetShadows) {
      sunLight.castShadow = false;
    } else if (sunLight.castShadow && sunLight.intensity < 0.28) {
      sunLight.castShadow = false;
    } else if (!sunLight.castShadow && sunLight.intensity >= 0.34) {
      sunLight.castShadow = true;
    }
  }
}

function updateBars() {
  if (typeof hudCtrl !== 'undefined' && hudCtrl) {
    hudCtrl.updateVitals();
    return;
  }
  for (const [key, el] of Object.entries(bars)) {
    if (!el) continue;
    const val = state.stats[key];
    el.style.width = `${val}%`;
    el.style.background = val < 25 ? '#cf5b4a' : val < 55 ? '#d4a64a' : '#84b067';
  }
}

let lastPlayerEdgeToastAt = 0;

function resolveMove(nx, nz) {
  const limit = world.PLAYABLE_HALF_LIMIT ?? world.WORLD_SIZE / 2 - 24;
  let blocked = false;
  if (Math.abs(nx) > limit) {
    if (Math.abs(nx) >= Math.abs(state.x)) {
      nx = Math.abs(state.x) <= limit ? Math.sign(nx) * limit : state.x;
      blocked = true;
    }
  }
  if (Math.abs(nz) > limit) {
    if (Math.abs(nz) >= Math.abs(state.z)) {
      nz = Math.abs(state.z) <= limit ? Math.sign(nz) * limit : state.z;
      blocked = true;
    }
  }
  if (blocked) {
    const nowMs = performance.now();
    if (nowMs - lastPlayerEdgeToastAt > 4500) {
      lastPlayerEdgeToastAt = nowMs;
      showToast('Дальше — непроходимая глушь и туман, поверни к центру');
    }
  }

  if (getPondFactor(nx, nz) < 7.2) return false;

  for (const c of world.colliders) {
    const dx = nx - c.x;
    const dz = nz - c.z;
    const minDist = c.radius + 0.38;
    const dist = Math.hypot(dx, dz);
    if (dist < minDist && dist > 0.001) {
      nx = c.x + (dx / dist) * minDist;
      nz = c.z + (dz / dist) * minDist;
    }
  }
  state.x = nx;
  state.z = nz;
  return true;
}
let stepAudioTimer = 0;
let cullTimer = 0;
let needWarnCd = 0;
let lastBiomeId = null;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  
if (menus.isMainMenu()) {
    cameraYaw += dt * 0.14;
    const py0 = world.getHeightAt(state.x, state.z);
    playerMesh.position.set(state.x, py0, state.z);
    playerMesh.rotation.set(0, state.rotY, 0);
    gfx.tickFps(dt, renderer);
  cullTimer -= dt;
  if (cullTimer <= 0) {
    cullTimer = 0.15;
    const gp = gfx.getPreset();
    world.updateVisibility(state.x, state.z, gp.viewDist, gp.detailDist);
  }
world.updateCampfires(dt, now, state.x, state.z);
    world.updateWater(dt);
    playerModel.update(dt, { moving: false, sprinting: false });
    raft.update(dt, now, null);
    weather.update(dt, now, true);
visuals.update(dt, {
  rainIntensity: weather.getRainIntensity(),
  playerX: playerMesh.position.x,
  playerY: playerMesh.position.y,
  playerZ: playerMesh.position.z,
  campfires: world.campfires,
});
    updateDayNight();
    positionCamera(state.x, py0 + 1.6, state.z, 8.5, 0.22);
    audio.updateAmbient(dt, {
      rainIntensity: weather.getRainIntensity(),
      windStrength: weather.getWindStrength(),
      paused: false,
    });
    renderer.render(scene, camera);
    return;
  }

  if (menus.isPaused()) {
    audio.updateAmbient(dt, { paused: true });
    renderer.render(scene, camera);
    return;
  }

if (sleepSys.isSleeping()) {
    sleepSys.update(dt);
    world.updateCampfires(dt, now, state.x, state.z);
    world.updateWater(dt);
    raft.update(dt, now, null);
    weather.update(dt, now, true);
    wildlife.update(dt, now);
    fauna.update(dt, now);
    tracking.update(dt, now);
    traps.update(dt, now);
    camp.update(dt * 8);
    forestry.update(dt * 8, weather.getRainIntensity());
    survival.update(dt);
    saveSys.update(dt);

    const pyS = world.getHeightAt(state.x, state.z);
    positionCamera(state.x, pyS + 0.9, state.z, 6.2, 0.34);
    renderer.render(scene, camera);
    return;
  }

if (craftMinigame.isActive()) {
    world.updateCampfires(dt, now, state.x, state.z);
    world.updateWater(dt);
    weather.update(dt, now, true);
    renderer.render(scene, camera);
    return;
  }

  if (keys.KeyQ) cameraYaw -= dt * 1.9;
  if (keys.KeyE) cameraYaw += dt * 1.9;

  let inX = joy.dx;
  let inY = joy.dy;
  if (keys.KeyW || keys.ArrowUp) inY -= 1;
  if (keys.KeyS || keys.ArrowDown) inY += 1;
  if (keys.KeyA || keys.ArrowLeft) inX -= 1;
  if (keys.KeyD || keys.ArrowRight) inX += 1;

  let moveX = 0;
  let moveZ = 0;

  if (Math.hypot(inX, inY) > 0.08) {
    if (state.fishing) {
      cancelFishing();
      showToast('Ты смотал удочку');
    }
    const len = Math.hypot(inX, inY);
    const nx = inX / Math.max(1, len);
    const ny = inY / Math.max(1, len);

    const fwdX = -Math.sin(cameraYaw);
    const fwdZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    moveX = rightX * nx - fwdX * ny;
    moveZ = rightZ * nx - fwdZ * ny;
  }

if (needWarnCd > 0) needWarnCd -= dt;
  const moving = Math.hypot(moveX, moveZ) > 0.05;
  const dehydrated = state.stats.thirst <= THIRST_NO_SPRINT_THRESHOLD;
  const hungryPackBlocked = state.stats.hunger <= HUNGER_WEAK_THRESHOLD && hasAnyPack();
  const aimingBow = bowAim.isDrawing();
  const wantSprint = !aimingBow && (state.sprinting || joy.sprint || keys.ShiftLeft || keys.ShiftRight);
  const sprinting = moving && wantSprint && !dehydrated && !hungryPackBlocked && state.stats.stamina > 6;

  if (moving && wantSprint && needWarnCd <= 0) {
    if (dehydrated) {
      needWarnCd = 7;
      showToast('Обезвоживание (1–2 дня без воды) — нет сил бежать!');
    } else if (hungryPackBlocked) {
      needWarnCd = 7;
      showToast('Голод — рюкзак слишком тяжёлый! Поешь или нажми «Снять рюкзак»');
    }
  }

  if (state.sprinting && (state.stats.stamina <= 6 || dehydrated || hungryPackBlocked)) {
    state.sprinting = false;
    btnSprint.classList.remove('active');
    if (state.stats.stamina <= 6) showToast('Выдохся — перешёл на шаг');
  }

let camTargetY = world.getHeightAt(state.x, state.z) + 0.8;
  if (climbing.isClimbing()) {
  if (moving && climbing.isPerched()) state.rotY = Math.atan2(moveX, moveZ);
  climbing.update(dt, now);
  playerModel.update(dt, { moving: false, sprinting: false });
  camTargetY = playerMesh.position.y + 0.6;
  raft.update(dt, now, null);
} else if (raft.isSailing()) {
  raft.update(dt, now, { moveX, moveZ, sprinting });
  playerModel.update(dt, { moving: false, sprinting: false, raftState: raft.getMotionState() });
  if (playerAnim.updateParticles) playerAnim.updateParticles(dt);
  camTargetY = playerMesh.position.y + 0.65;
} else {
    let speedRatio = 1;
    if (moving) {
      stepAudioTimer -= dt;
      if (stepAudioTimer <= 0) {
        stepAudioTimer = sprinting ? 0.27 : 0.42;
        audio.playSfx('step', { soil: world.getSoilAt(state.x, state.z).id, sprint: sprinting });
      }
    const tiredFactor = state.stats.stamina < 15 ? 0.55 : 1;
      const packWeakMult = hungryPackBlocked ? 0.30 : 1;
      const sprintMult = sprinting ? 1.55 : 1;
      const aimMult = aimingBow ? 0.45 : 1;
      const curSoil = world.getSoilAt(state.x, state.z);
      const terrainMult = curSoil.subId === 'ford' ? 0.76 : curSoil.subId === 'bog' ? 0.72 : 1;
      const moveMult = tiredFactor * packWeakMult * terrainMult * aimMult * survival.getMoveSpeedMult();
      speedRatio = moveMult;
      const step = state.speed * moveMult * sprintMult * dt;
    if (hungryPackBlocked && needWarnCd <= 0) {
      needWarnCd = 9;
      showToast('Нет сил тащить рюкзак из-за голода — поешь или сними рюкзак');
    }
      resolveMove(state.x + moveX * step, state.z + moveZ * step);
      state.rotY = aimingBow ? Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw)) : Math.atan2(moveX, moveZ);

      const fitBonus = Math.max(0.55, 1 - (getSkillLevel(state.skills.fitness) - 1) * 0.05);
      const coldMult = state.wetness > 50 ? 1.35 : 1;
      const sprintDrain = sprinting ? 2.6 : 1;
      state.stats.stamina = clamp(state.stats.stamina - dt * 1.4 * fitBonus * coldMult * sprintDrain * survival.getStaminaDrainMult());
      state.skills.fitness += dt * (sprinting ? 0.055 : 0.025);
    } else {
      if (aimingBow) state.rotY = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
      const recRate = state.wetness > 55 ? 2.1 : 3.5;
      state.stats.stamina = clamp(state.stats.stamina + dt * recRate);
    }

    playerAnim.update(dt, now, {
      x: state.x,
      z: state.z,
      rotY: state.rotY,
      moving,
      sprinting,
      crouching: !!(keys.KeyC || keys.ControlLeft || (state.stats.stamina < 12 && !moving)),
      aimingBow,
      speedRatio,
      fishing: !!state.fishing,
      wetness: state.wetness,
    });
    raft.update(dt, now, null);
  }

  fishingSys.update(dt, now);
  updateArrows(dt);
  updateBowAimVisual();
  updatePerishables(dt);
  updateActiveTorches(dt, now);

  const lookY = camMode === 'third' ? playerMesh.position.y + 1.48 : camTargetY;
  positionCamera(playerMesh.position.x, lookY, playerMesh.position.z);
  bowAim.update(dt, now, {
    thirdPos: camera.position,
    thirdLook: { x: playerMesh.position.x, y: lookY, z: playerMesh.position.z },
  });

  world.updateCampfires(dt, now, state.x, state.z);
  gfx.tickFps(dt, renderer);
cullTimer -= dt;
if (cullTimer <= 0) {
  cullTimer = 0.15;
  const gp = gfx.getPreset();
  world.updateVisibility(state.x, state.z, gp.viewDist, gp.detailDist);
}
  world.updateWater(dt);
  weather.update(dt, now, false);
  visuals.update(dt, {
    rainIntensity: weather.getRainIntensity(),
    playerX: playerMesh.position.x,
    playerY: playerMesh.position.y,
    playerZ: playerMesh.position.z,
    campfires: world.campfires,
  });
  wildlife.update(dt, now);
  fauna.update(dt, now);
  tracking.update(dt, now);
  traps.update(dt, now);
  camp.update(dt);
  forestry.update(dt, weather.getRainIntensity());
  survival.update(dt);
  navigation.update(dt);
  hudCtrl.update(dt);
  saveSys.update(dt);

  // Яд гадюки, голод/жажда и естественное восстановление HP
  if (state.venomTimer > 0) {
    state.venomTimer = Math.max(0, state.venomTimer - dt);
    state.stats.health = clamp(state.stats.health - dt * 1.15);
    state.stats.stamina = clamp(state.stats.stamina - dt * 1.2);
    if (state.stats.health <= 0) damagePlayer(1, 'Яд гадюки свалил тебя с ног...');
  } else if (state.stats.hunger <= 1 || state.stats.thirst <= 1) {
    state.stats.health = clamp(state.stats.health - dt * 0.65);
    if (state.stats.health <= 0) damagePlayer(1, 'Истощение...');
  } else if (state.stats.hunger > 65 && state.stats.thirst > 65 && state.stats.health < 100) {
    state.stats.health = clamp(state.stats.health + dt * 0.22);
  }

  state.timeMinutes += dt * 1.0;
  if (state.timeMinutes >= 24 * 60) {
    state.timeMinutes -= 24 * 60;
    state.day++;
  }
  // Голод ~7 игровых дней (100 / 10080с ≈ 0.01), жажда ~3 игровых дня (100 / 4320с ≈ 0.023)
  state.stats.hunger = clamp(state.stats.hunger - dt * 0.01 * survival.getHungerDrainMult());
  state.stats.thirst = clamp(state.stats.thirst - dt * 0.023);
  state.stats.sleep = clamp(state.stats.sleep - dt * 0.075);
  state.stats.toilet = clamp(state.stats.toilet - dt * 0.09);

  // Контекстная кнопка «Снять рюкзак», когда голоден 1–2 дня
  if (btnDropPack) {
    btnDropPack.classList.toggle('hidden', !hungryPackBlocked || climbing.isClimbing() || raft.isSailing());
  }

  // Контекстная кнопка «Подобрать» рядом с лежащим предметом или рюкзаком
  if (btnPickup) {
    if (climbing.isClimbing() || state.fishing || raft.isSailing()) { btnPickup.classList.add('hidden'); }
    else {
      let nearest = null;
      let bestD = 2.8;
      for (const p of world.pickups) {
        const d = Math.hypot(p.x - state.x, p.z - state.z);
        if (d < bestD) {
          bestD = d;
          nearest = p;
        }
      }
      if (!nearest) {
        for (const dp of packStash.droppedPacks) {
          const d = Math.hypot(dp.x - state.x, dp.z - state.z);
          if (d < bestD) {
            bestD = d;
            nearest = dp;
          }
        }
      }
      if (!nearest) {
        for (const it of world.interactables) {
          if (it.kind !== 'poi_loot') continue;
          const d = Math.hypot(it.x - state.x, it.z - state.z);
          if (d < bestD) {
            bestD = d;
            nearest = it;
          }
        }
      }
      if (nearest) {
        const q = nearest.qty > 1 ? ` ×${nearest.qty}` : '';
        btnPickup.textContent =
          nearest.kind === 'dropped_pack'
            ? `Открыть: ${nearest.name}`
            : nearest.kind === 'poi_loot'
              ? `Обыскать: ${nearest.name}`
              : `Подобрать: ${nearest.name}${q}`;
        btnPickup.classList.remove('hidden');
      } else {
        btnPickup.classList.add('hidden');
      }
    }
  }

  const biome = world.getBiomeAt(state.x, state.z);
  const soil = world.getSoilAt(state.x, state.z);
  soilPill.textContent = `${biome.shortName} · ${soil.name}`;
  if (lastBiomeId && lastBiomeId !== biome.id) {
    showToast(`Локация: ${biome.name}`);
  }
  lastBiomeId = biome.id;
  updateDayNight();
  updateBars();
const curHour = (state.timeMinutes / 60) % 24;
  audio.updateAmbient(dt, {
    rainIntensity: weather.getRainIntensity(),
    windStrength: weather.getWindStrength(),
    nearFire: hasBurningCampfireNearby(7.5),
    isNight: curHour < 5.5 || curHour > 20.5,
    paused: false,
  });
  renderer.render(scene, camera);
}

syncPlayerVisuals();
updateDayNight();
updateBars();

const assets = createAssetLoader();
const envModels = createEnvModelsManager({ scene, gfx, worldMaterials: world.materials });
runGraphicsPreload({ renderer, scene, camera, world, visuals, assets, fauna, wildlife, playerAnim, playerModel, animalModels, envModels }).then(() => {
  syncPlayerVisuals();
  lastTime = performance.now();
  requestAnimationFrame(animate);
});