import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { DRACOLoader } from './lib/DRACOLoader.js';
import { createToolMesh, createResourceMesh } from './models.js';
import { isMixamoRig, buildMixamoProceduralClips } from './mixamoAnimBuilder.js';

export const PLAYER_MODEL_CONFIG = {
  url: './assets/tressa-pin-small.glb',
  fallbackUrl: './assets/survivor.glb',
  dracoDecoderPath: './js/lib/draco/',
  targetHeight: 1.78,
  // Mixamo / Blender +Y Up персонаж смотрит вдоль +Z, что совпадает с rotY = atan2(dx, dz).
  rotationY: 0,
  fadeDuration: 0.18,
  actionFadeDuration: 0.14,
  maxDelta: 0.05,
};

/**
 * Локальные смещения и повороты предметов внутри сокета кисти для survivor.glb (Weapon_Socket).
 */
export const WEAPON_SOCKET_TRANSFORMS = {
  axe: { position: [0, 0.04, 0], rotation: [0, Math.PI / 2, 0], scale: 1 },
  spear: { position: [0, -0.1, 0], rotation: [0, 0, 0], scale: 1 },
  knife: { position: [0, 0.02, 0], rotation: [0, 0, 0], scale: 1 },
  bow: { position: [0, -0.05, 0], rotation: [-Math.PI / 2, 0, 0], scale: 1 },
  torch: { position: [0, 0.02, 0.02], rotation: [0.85, 0, 0], scale: 1 },
  rod: { position: [0, 0.02, 0], rotation: [0.35, 0, 0], scale: 1 },
  vessel: { position: [0, 0.02, 0.06], rotation: [Math.PI / 2, 0, 0], scale: 1 },
  filter: { position: [0, 0.02, 0.04], rotation: [Math.PI / 2, 0, 0], scale: 1 },
  resource: { position: [0, 0.03, 0], rotation: [0, 0, 0], scale: 0.9 },
  resources: {
    'Ветка': { position: [0, 0.08, 0], rotation: [0, 0, 0], scale: 0.95 },
    'Дрова': { position: [0, 0.05, 0], rotation: [0, 0, 0], scale: 0.9 },
    'Стрела': { position: [0, 0.06, 0], rotation: [0, 0, 0], scale: 1 },
    'Отравленная стрела': { position: [0, 0.06, 0], rotation: [0, 0, 0], scale: 1 },
    'Сложенный шалаш': { position: [0, 0.04, 0], rotation: [0.4, 0, 0], scale: 0.85 },
  },
};

/**
 * Откалиброванные трансформы для Mixamo-сокетов (tressa-pin-small.glb):
 * В канонической системе сокета: +Y = вперёд-вверх по направлению кулака, +X = вверх, (0,0,0) = центр ладони.
 */
export const MIXAMO_WEAPON_SOCKET_TRANSFORMS = {
  axe: { position: [0, -0.02, 0], rotation: [0, Math.PI, 0], scale: 0.95 },
  spear: { position: [0, -0.34, 0], rotation: [0, 0, 0], scale: 0.95 },
  knife: { position: [0, 0.0, 0], rotation: [0, 0, 0], scale: 0.95 },
  bow: { position: [0, -0.08, 0], rotation: [-Math.PI / 2, 0, -Math.PI / 2], scale: 0.92 },
  torch: { position: [0, -0.04, 0], rotation: [0, 0, -0.38], scale: 0.95 },
  rod: { position: [0, -0.05, 0], rotation: [0, 0, -0.22], scale: 0.95 },
  vessel: { position: [0.02, 0.04, 0], rotation: [0, 0, -Math.PI / 2], scale: 0.92 },
  filter: { position: [0.02, 0.03, 0], rotation: [0, 0, -Math.PI / 2], scale: 0.92 },
  resource: { position: [0, 0.02, 0], rotation: [0, 0, 0], scale: 0.85 },
  resources: {
    'Ветка': { position: [0, -0.06, 0], rotation: [0, 0, 0], scale: 0.92 },
    'Дрова': { position: [0, -0.04, 0], rotation: [0, 0, 0], scale: 0.88 },
    'Стрела': { position: [0, -0.10, 0], rotation: [0, 0, 0], scale: 0.95 },
    'Отравленная стрела': { position: [0, -0.10, 0], rotation: [0, 0, 0], scale: 0.95 },
    'Сложенный шалаш': { position: [0, 0.02, 0], rotation: [0, 0, -0.35], scale: 0.82 },
  },
};

function isMobileBrowser() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

/**
 * Ужимает сверхтяжёлые текстуры (например, 4096×4096 из tressa-pin-small.glb = ~200 МБ VRAM)
 * до 1024×1024 на мобильных устройствах (iOS Safari / Android) ДО первой загрузки в GPU,
 * чтобы предотвратить аварийную перезагрузку вкладки по лимиту памяти WebKit.
 */
function clampTextureResolutionForMobile(tex, maxDim) {
  if (!tex || !tex.image || typeof document === 'undefined') return;
  const img = tex.image;
  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (w <= maxDim && h <= maxDim) return;
  const scale = maxDim / Math.max(w, h);
  const nw = Math.max(64, Math.round(w * scale));
  const nh = Math.max(64, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = nw;
  canvas.height = nh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(img, 0, 0, nw, nh);
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap && typeof img.close === 'function') {
    try {
      img.close();
    } catch {
      // ignore
    }
  }
  tex.image = canvas;
  tex.needsUpdate = true;
}

const ACTION_ALIASES = {
  Attack: 'Attack',
  attack: 'Attack',
  chop: 'Attack',
  shoot: 'Attack',
  build: 'Attack',
  Gather: 'Gather',
  gather: 'Gather',
  dig: 'Gather',
  relief: 'Gather',
  eat: 'Gather',
  drink: 'Gather',
};

// Шаблоны поиска встроенных клипов (поддерживает как 5-клиповый survivor.glb, так и 168-клиповые Mixamo-библиотеки)
const CLIP_MATCHERS = {
  Idle: ['Idle', [/^idle$/i, /breathing.*idle|standing.*idle|neutral.*idle/i, /idle/i]],
  Walk: ['Walk', [/^walk$/i, /walking(?!.*back|.*left|.*right|.*crouch)/i, /walk/i]],
  Run: ['Run', [/^run$/i, /running(?!.*back|.*jump)|sprint/i, /run|jog/i]],
  Crouch: ['Crouch', [/^crouch$/i, /crouch.*idle|crouching/i, /crouch|sneak/i]],
  Attack: ['Attack', [/^attack$/i, /chop|axe|melee|slash|swing|punch/i, /attack|hit/i]],
  BowAim: ['BowAim', [/^bowaim$/i, /bow.*aim|bow.*draw|archery|aim.*idle/i, /bow|aim/i]],
  Gather: ['Gather', [/^gather$/i, /pick.*up|pickup|gathering|forage|kneel/i, /gather|pick/i]],
  Raft: ['Raft', [/^raft$/i, /paddle|rowing|swim|tread.*water|sit/i, /raft|swim/i]],
};

function findClipForState(clips, stateKey) {
  if (!clips || !clips.length) return null;
  const spec = CLIP_MATCHERS[stateKey];
  if (!spec) return null;
  const [exactName, patterns] = spec;
  const exact = clips.find((c) => c.name === exactName);
  if (exact) return exact;
  for (const rx of patterns) {
    const found = clips.find((c) => rx.test(c.name));
    if (found) return found;
  }
  return null;
}

function findBoneByPatterns(root, exactNames, regexes = []) {
  for (const name of exactNames) {
    const obj = root.getObjectByName(name);
    if (obj) return obj;
  }
  let found = null;
  root.traverse((o) => {
    if (found || !o.isBone) return;
    for (const rx of regexes) {
      if (rx.test(o.name)) {
        found = o;
        break;
      }
    }
  });
  return found;
}

function buildHandItemKey(handState) {
  if (!handState || !handState.occupied) return 'empty';
  if (handState.kind === 'tool' && handState.tool) {
    const t = handState.tool;
    return `tool:${t.uid || t.name || t.toolType}:${t.toolType}:${t.materialTag || ''}:${t.lit ? 1 : 0}:${t.waterAmount || 0}:${t.waterType || ''}:${t.poisonCharges || 0}`;
  }
  if (handState.itemName) return `res:${handState.itemName}`;
  return 'empty';
}

function getTransformForHandState(handState, useMixamo = false) {
  const table = useMixamo ? MIXAMO_WEAPON_SOCKET_TRANSFORMS : WEAPON_SOCKET_TRANSFORMS;
  if (!handState || !handState.occupied) return table.resource;
  if (handState.kind === 'tool' && handState.tool) {
    const tt = handState.tool.toolType;
    return table[tt] || table.filter;
  }
  if (handState.itemName && table.resources[handState.itemName]) {
    return table.resources[handState.itemName];
  }
  return table.resource;
}

function disposeTransientGeometries(root) {
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      obj.geometry.dispose();
    }
  });
}

function applyShadowsToSubtree(root, enabled) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = false;
    obj.castShadow = enabled;
    obj.receiveShadow = enabled;
  });
}

export function createPlayerModel({
  playerMesh,
  gfx = null,
  modelUrl = PLAYER_MODEL_CONFIG.url,
  fallbackUrl = PLAYER_MODEL_CONFIG.fallbackUrl,
  modelRotationY = PLAYER_MODEL_CONFIG.rotationY,
} = {}) {
  const loader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(PLAYER_MODEL_CONFIG.dracoDecoderPath);
  dracoLoader.setWorkerLimit(1);
  loader.setDRACOLoader(dracoLoader);

  let loaded = false;
  let loadPromise = null;
  let usingMixamoRig = false;
  let activeModelUrl = modelUrl;
  let animSourceKind = 'none';
  let boundClipNames = {};

  let modelRoot = null;
  let gltfScene = null;
  let mixer = null;
  let actions = {};
  let currentAction = null;
  let currentName = null;
  let locomotionName = 'Idle';
  let oneShotAction = null;

  let backpackNode = null;
  let weaponSocketR = null;
  let weaponSocketL = null;
  let raftPaddleObj = null;
  let raftPaddleActive = false;

  const modelMeshes = [];
  const attachedSlots = [];

  let shadowsEnabled = gfx ? !!gfx.getPreset().shadows : true;
  let desiredBackpackVisible = false;
  let pendingRightHand = null;
  let pendingLeftHand = null;
  let equippedRightKey = 'empty';
  let equippedLeftKey = 'empty';
  let equippedRightObj = null;
  let equippedLeftObj = null;

  function applyGraphicsPreset(preset) {
    shadowsEnabled = preset ? !!preset.shadows : true;
    for (let i = 0; i < modelMeshes.length; i++) {
      modelMeshes[i].castShadow = shadowsEnabled;
      modelMeshes[i].receiveShadow = shadowsEnabled;
    }
    for (let i = 0; i < attachedSlots.length; i++) {
      applyShadowsToSubtree(attachedSlots[i], shadowsEnabled);
    }
    if (equippedRightObj) applyShadowsToSubtree(equippedRightObj, shadowsEnabled);
    if (equippedLeftObj) applyShadowsToSubtree(equippedLeftObj, shadowsEnabled);
    if (raftPaddleObj) applyShadowsToSubtree(raftPaddleObj, shadowsEnabled);
  }

  if (gfx && typeof gfx.onChange === 'function') {
    gfx.onChange(applyGraphicsPreset);
  }

  function hideProceduralBody() {
    const ud = playerMesh && playerMesh.userData;
    if (!ud) return;
    const parts = [
      ud.body,
      ud.head,
      ud.legL,
      ud.legR,
      ud.beltMesh,
      ud.slingStrap,
      ud.pack,
      ud.bigPack,
      ud.sticksL,
      ud.sticksR,
    ];
    for (const part of parts) {
      if (part) part.visible = false;
    }
    for (const arm of [ud.armL, ud.armR]) {
      if (!arm) continue;
      for (const ch of arm.children) {
        if (ch.isMesh) ch.visible = false;
      }
    }
    if (ud.handSlotR) ud.handSlotR.clear();
    if (ud.handSlotL) ud.handSlotL.clear();
  }

  function attachSecondaryGearSlots() {
    const ud = playerMesh && playerMesh.userData;
    if (!ud || !gltfScene) return;

    const chest = findBoneByPatterns(
      gltfScene,
      ['Chest', 'mixamorig:Spine2', 'mixamorigSpine2', 'Spine2', 'mixamorig:Spine1', 'Spine'],
      [/spine2/i, /chest/i, /spine1/i, /spine/i]
    );
    const hips = findBoneByPatterns(
      gltfScene,
      ['Hips', 'mixamorig:Hips', 'mixamorigHips'],
      [/hips|pelvis/i]
    );
    attachedSlots.length = 0;

    const isMixamo = isMixamoRig(gltfScene);
    usingMixamoRig = isMixamo;

    const bindSlot = (parent, slot, pos, rot, scaleVal = 1) => {
      if (!parent || !slot) return;
      parent.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3(1, 1, 1);
      parent.getWorldScale(ws);
      const invX = ws.x > 0.001 ? 1 / ws.x : 1;
      const invY = ws.y > 0.001 ? 1 / ws.y : 1;
      const invZ = ws.z > 0.001 ? 1 / ws.z : 1;
      parent.add(slot);
      slot.position.set(pos[0] * invX, pos[1] * invY, pos[2] * invZ);
      slot.rotation.set(rot[0], rot[1], rot[2]);
      slot.scale.set(scaleVal * invX, scaleVal * invY, scaleVal * invZ);
      applyShadowsToSubtree(slot, shadowsEnabled);
      attachedSlots.push(slot);
    };

    if (chest) {
      if (isMixamo) {
        // Откалибровано под реальные оси mixamorig:Spine2 и габариты tressa-pin-small.glb (прилегает вплотную к спине/разгрузке)
        bindSlot(chest, ud.frontPack, [0, -0.02, 0.135], [0.04, 0, 0], 0.84);
        bindSlot(chest, ud.shelterRoll, [0, 0.20, -0.155], [0, 0, Math.PI / 2], 0.82);
        bindSlot(chest, ud.bowBackSlot, [0.0, -0.02, -0.19], [0, 0.28, -0.48], 0.80);
        bindSlot(chest, ud.shoulderSlotA, [0.14, -0.34, -0.145], [0.02, 0, 0.44], 0.78);
        bindSlot(chest, ud.shoulderSlotB, [0.19, -0.36, -0.16], [0.02, 0, 0.44], 0.78);
        bindSlot(chest, ud.furCloak, [0, -1.16, 0], [0, 0, 0], 1);
      } else {
        bindSlot(chest, ud.frontPack, [0, -0.05, 0.145], [0.06, 0, 0], 1);
        bindSlot(chest, ud.shelterRoll, [0, 0.34, -0.25], [0, 0, Math.PI / 2], 1);
        bindSlot(chest, ud.bowBackSlot, [0.02, -0.04, -0.26], [0, Math.PI / 2, -0.36], 0.88);
        bindSlot(chest, ud.shoulderSlotA, [-0.07, -0.22, -0.25], [0.06, 0, -0.30], 0.84);
        bindSlot(chest, ud.shoulderSlotB, [-0.13, -0.25, -0.27], [0.06, 0, -0.30], 0.84);
        bindSlot(chest, ud.furCloak, [0, -1.2, 0], [0, 0, 0], 1);
      }
    }

    if (hips) {
      bindSlot(hips, ud.beltSlotR, [-0.17, -0.04, 0.01], [0.04, 0, -0.06], 0.68);
      bindSlot(hips, ud.beltSlotL, [0.17, -0.04, 0.01], [0.04, 0, 0.06], 0.68);
    }
  }

  function setupSockets() {
    const isMixamo = isMixamoRig(gltfScene);
    usingMixamoRig = isMixamo;

    weaponSocketR = gltfScene.getObjectByName('Weapon_Socket') || null;
    if (!weaponSocketR) {
      const handR = findBoneByPatterns(
        gltfScene,
        ['Hand_R', 'mixamorig:RightHand', 'mixamorigRightHand', 'RightHand'],
        [/righthand$/i, /hand[._-]?r/i]
      );
      if (handR) {
        handR.updateWorldMatrix(true, false);
        const ws = new THREE.Vector3(1, 1, 1);
        handR.getWorldScale(ws);
        weaponSocketR = new THREE.Group();
        weaponSocketR.name = 'Weapon_Socket_HandR';
        if (isMixamo) {
          // В Mixamo RightHand: +X = вперёд, +Y = вдоль ладони к пальцам, +Z = внутрь ладони.
          // Поворот Z = -PI/2 переводит +Y сокета (древко) строго вперёд по сжатому кулаку, +X сокета = вверх.
          weaponSocketR.position.set(0.01 / (ws.x || 1), 0.078 / (ws.y || 1), 0.028 / (ws.z || 1));
          weaponSocketR.rotation.set(0, 0, -Math.PI / 2);
        } else {
          weaponSocketR.position.set(0, 0.08 / (ws.y || 1), 0.02 / (ws.z || 1));
          weaponSocketR.rotation.set(Math.PI / 2, 0, 0);
        }
        weaponSocketR.scale.set(1 / (ws.x || 1), 1 / (ws.y || 1), 1 / (ws.z || 1));
        handR.add(weaponSocketR);
      }
    }

    const handL = findBoneByPatterns(
      gltfScene,
      ['Hand_L', 'mixamorig:LeftHand', 'mixamorigLeftHand', 'LeftHand'],
      [/lefthand$/i, /hand[._-]?l/i]
    );
    if (handL) {
      handL.updateWorldMatrix(true, false);
      const ws = new THREE.Vector3(1, 1, 1);
      handL.getWorldScale(ws);
      weaponSocketL = new THREE.Group();
      weaponSocketL.name = 'LeftHand_Socket';
      if (isMixamo) {
        // Зеркальная канонизация для mixamorig:LeftHand (+X в Mixamo смотрит назад, поэтому X=PI, Z=+PI/2)
        weaponSocketL.position.set(-0.01 / (ws.x || 1), 0.078 / (ws.y || 1), 0.028 / (ws.z || 1));
        weaponSocketL.rotation.set(Math.PI, 0, Math.PI / 2);
      } else {
        weaponSocketL.position.set(0, 0.08 / (ws.y || 1), 0.02 / (ws.z || 1));
        weaponSocketL.rotation.set(Math.PI / 2, 0, 0);
      }
      weaponSocketL.scale.set(1 / (ws.x || 1), 1 / (ws.y || 1), 1 / (ws.z || 1));
      handL.add(weaponSocketL);
    }
  }

  function fadeOutOtherActions(keepA, keepB, duration) {
    const list = Object.values(actions);
    for (let i = 0; i < list.length; i++) {
      const act = list[i];
      if (!act || act === keepA || act === keepB) continue;
      if (act.isRunning() && act.getEffectiveWeight() > 0) {
        act.fadeOut(duration);
      }
    }
  }

  function transitionTo(name, fadeDuration = PLAYER_MODEL_CONFIG.fadeDuration) {
    const next = actions[name];
    if (!next) return;
    if (currentAction === next && next.isRunning()) return;

    const prev = currentAction;
    next.stopFading();
    next.enabled = true;
    next.reset();
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.setEffectiveWeight(1);
    next.play();

    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeDuration, false);
    }
    fadeOutOtherActions(prev, next, fadeDuration);

    currentAction = next;
    currentName = name;
  }

  function setupAnimations(embeddedClips) {
    mixer = new THREE.AnimationMixer(gltfScene);

    let sourceClips = Array.isArray(embeddedClips) && embeddedClips.length ? embeddedClips : [];
    if (sourceClips.length > 0) {
      animSourceKind = `embedded (${sourceClips.length})`;
    } else if (isMixamoRig(gltfScene)) {
      sourceClips = buildMixamoProceduralClips(gltfScene);
      animSourceKind = `mixamo-procedural (${sourceClips.length})`;
    } else {
      animSourceKind = 'none';
    }

    const idleClip = findClipForState(sourceClips, 'Idle') || sourceClips[0] || null;
    const walkClip = findClipForState(sourceClips, 'Walk') || idleClip;
    const runClip = findClipForState(sourceClips, 'Run') || walkClip;
    const crouchClip = findClipForState(sourceClips, 'Crouch') || idleClip;
    const attackClip = findClipForState(sourceClips, 'Attack');
    const bowAimClip = findClipForState(sourceClips, 'BowAim') || idleClip;
    const gatherClip = findClipForState(sourceClips, 'Gather') || attackClip;
    const raftClip = findClipForState(sourceClips, 'Raft') || idleClip;

    const clipMap = {
      Idle: idleClip,
      Walk: walkClip,
      Run: runClip,
      Crouch: crouchClip,
      Attack: attackClip,
      BowAim: bowAimClip,
      Gather: gatherClip,
      Raft: raftClip,
    };

    boundClipNames = {};
    actions = {};
    for (const [stateKey, clip] of Object.entries(clipMap)) {
      boundClipNames[stateKey] = clip ? clip.name : null;
      actions[stateKey] = clip ? mixer.clipAction(clip) : null;
    }

    for (const loopName of ['Idle', 'Walk', 'Run', 'Crouch', 'BowAim', 'Raft']) {
      if (actions[loopName]) {
        actions[loopName].setLoop(THREE.LoopRepeat, Infinity);
        actions[loopName].clampWhenFinished = false;
      }
    }

    for (const onceName of ['Attack', 'Gather']) {
      if (actions[onceName]) {
        actions[onceName].setLoop(THREE.LoopOnce, 1);
        actions[onceName].clampWhenFinished = true;
      }
    }

    mixer.addEventListener('finished', (event) => {
      if (event.action && event.action === oneShotAction) {
        oneShotAction = null;
        transitionTo(locomotionName, PLAYER_MODEL_CONFIG.fadeDuration);
      }
    });

    if (actions.Idle) {
      actions.Idle.reset();
      actions.Idle.setEffectiveWeight(1);
      actions.Idle.play();
      currentAction = actions.Idle;
      currentName = 'Idle';
    }
  }

  function clearSocket(side) {
    const socket = side === 'R' ? weaponSocketR : weaponSocketL;
    const prevObj = side === 'R' ? equippedRightObj : equippedLeftObj;
    if (prevObj) {
      if (prevObj.parent) prevObj.parent.remove(prevObj);
      disposeTransientGeometries(prevObj);
    }
    if (socket) {
      for (let i = socket.children.length - 1; i >= 0; i--) {
        const ch = socket.children[i];
        if (ch === raftPaddleObj) continue;
        socket.remove(ch);
        if (ch !== prevObj) disposeTransientGeometries(ch);
      }
    }
    if (side === 'R') {
      equippedRightObj = null;
      equippedRightKey = 'empty';
    } else {
      equippedLeftObj = null;
      equippedLeftKey = 'empty';
    }
  }

  function setRaftPaddleActive(active) {
    const next = !!active;
    if (raftPaddleActive === next) return;
    raftPaddleActive = next;
    if (raftPaddleObj) raftPaddleObj.visible = next;
    if (equippedRightObj) equippedRightObj.visible = !next;
  }

  function equipHand(side, handState) {
    if (side === 'R') pendingRightHand = handState;
    else pendingLeftHand = handState;

    if (!loaded) return;
    const socket = side === 'R' ? weaponSocketR : weaponSocketL;
    if (!socket) return;

    const nextKey = buildHandItemKey(handState);
    const curKey = side === 'R' ? equippedRightKey : equippedLeftKey;
    if (nextKey === curKey) return;

    clearSocket(side);
    if (nextKey === 'empty') return;

    let mesh = null;
    if (handState.kind === 'tool' && handState.tool) {
      mesh = createToolMesh(handState.tool);
    } else if (handState.occupied && handState.itemName) {
      mesh = createResourceMesh(handState.itemName);
    }
    if (!mesh) return;

    const tf = getTransformForHandState(handState, usingMixamoRig);
    mesh.position.set(tf.position[0], tf.position[1], tf.position[2]);
    mesh.rotation.set(tf.rotation[0], tf.rotation[1], tf.rotation[2]);
    if (typeof tf.scale === 'number') mesh.scale.setScalar(tf.scale);
    else if (Array.isArray(tf.scale)) mesh.scale.set(tf.scale[0], tf.scale[1], tf.scale[2]);

    applyShadowsToSubtree(mesh, shadowsEnabled);
    if (side === 'R' && raftPaddleActive) mesh.visible = false;
    socket.add(mesh);

    if (side === 'R') {
      equippedRightObj = mesh;
      equippedRightKey = nextKey;
    } else {
      equippedLeftObj = mesh;
      equippedLeftKey = nextKey;
    }
  }

  function setBackpackVisible(visible) {
    desiredBackpackVisible = !!visible;
    if (backpackNode) {
      backpackNode.visible = desiredBackpackVisible;
    }
  }

  function playAction(actionType) {
    if (!loaded || !mixer) return false;
    const clipName = ACTION_ALIASES[actionType];
    if (!clipName) return false;
    const next = actions[clipName];
    if (!next) return false;

    const prev = currentAction;
    next.stopFading();
    next.enabled = true;
    next.reset();
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();

    if (prev && prev !== next) {
      prev.crossFadeTo(next, PLAYER_MODEL_CONFIG.actionFadeDuration, false);
    }
    fadeOutOtherActions(prev, next, PLAYER_MODEL_CONFIG.actionFadeDuration);

    oneShotAction = next;
    currentAction = next;
    currentName = clipName;
    return true;
  }

  function update(
    dt,
    {
      moving = false,
      sprinting = false,
      crouching = false,
      aimingBow = false,
      speedRatio = 1,
      raftState = null,
    } = {}
  ) {
    if (!loaded || !mixer) return;
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), PLAYER_MODEL_CONFIG.maxDelta);

    const sailing = !!(raftState && raftState.sailing && !raftState.fishing);
    setRaftPaddleActive(sailing);

    if (sailing && actions.Raft) {
      locomotionName = 'Raft';
      const rowing = !!(raftState && raftState.moving);
      actions.Raft.timeScale = rowing ? THREE.MathUtils.clamp(raftState.speedRatio || 1.15, 0.75, 1.6) : 0.25;
    } else if (aimingBow && actions.BowAim) {
      locomotionName = 'BowAim';
    } else if (moving) {
      locomotionName = sprinting ? 'Run' : 'Walk';
    } else if (crouching && actions.Crouch) {
      locomotionName = 'Crouch';
    } else {
      locomotionName = 'Idle';
    }

    if (actions.Walk) {
      actions.Walk.timeScale = THREE.MathUtils.clamp(speedRatio, 0.65, 1.35);
    }
    if (actions.Run) {
      actions.Run.timeScale = THREE.MathUtils.clamp(speedRatio, 0.8, 1.25);
    }

    if (!oneShotAction && currentName !== locomotionName) {
      transitionTo(locomotionName, PLAYER_MODEL_CONFIG.fadeDuration);
    }

    mixer.update(safeDt);

    if (oneShotAction) {
      const clip = oneShotAction.getClip();
      const finished = !oneShotAction.isRunning() || (clip && oneShotAction.time >= clip.duration - 0.001);
      if (finished) {
        oneShotAction = null;
        transitionTo(locomotionName, PLAYER_MODEL_CONFIG.fadeDuration);
      }
    }
  }

  function normalizeModelTransform(root, sceneObj) {
    sceneObj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(sceneObj);
    const size = new THREE.Vector3();
    box.getSize(size);
    const rawH = size.y > 0.05 ? size.y : PLAYER_MODEL_CONFIG.targetHeight;
    const s = PLAYER_MODEL_CONFIG.targetHeight / rawH;
    if (Math.abs(s - 1) > 0.025) {
      sceneObj.scale.multiplyScalar(s);
    }
    root.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(sceneObj);
    if (Number.isFinite(box2.min.y)) {
      sceneObj.position.y -= box2.min.y;
    }
  }

  function mountLoadedGltf(gltf, urlUsed) {
    activeModelUrl = urlUsed;
    gltfScene = gltf.scene;
    modelRoot = new THREE.Group();
    modelRoot.name = 'Survivor_ModelRoot';
    if (modelRotationY) modelRoot.rotation.y = modelRotationY;
    modelRoot.add(gltfScene);

    const mobile = isMobileBrowser();
    const maxTexDim = mobile ? 1024 : 2048;
    const aniso = mobile ? 2 : 4;
    const processedTex = new Set();

    modelMeshes.length = 0;
    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.frustumCulled = false;
      obj.castShadow = shadowsEnabled;
      obj.receiveShadow = shadowsEnabled;
      modelMeshes.push(obj);

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
          const tex = m[key];
          if (!tex || processedTex.has(tex)) continue;
          processedTex.add(tex);
          clampTextureResolutionForMobile(tex, maxTexDim);
          tex.anisotropy = aniso;
        }
      }
    });

    normalizeModelTransform(modelRoot, gltfScene);
    hideProceduralBody();
    playerMesh.add(modelRoot);
    playerMesh.updateMatrixWorld(true);

    // Если рюкзак в модели вынесен отдельным мешем — привязываем видимость к сбросу;
    // если запечён в единый меш (tressa-pin-small.glb), оставляем null без поломки логики сброса.
    backpackNode =
      gltfScene.getObjectByName('Survivor_Backpack') ||
      gltfScene.getObjectByName('Backpack') ||
      null;
    if (backpackNode) {
      backpackNode.visible = desiredBackpackVisible;
    }

    setupSockets();
    attachSecondaryGearSlots();
    setupAnimations(gltf.animations || []);

    loaded = true;

    equipHand('R', pendingRightHand);
    equipHand('L', pendingLeftHand);

    console.info(
      `[PlayerModel] ✓ Загружен ${urlUsed} (${modelMeshes.length} меш., источник анимаций: ${animSourceKind}, клипы: ${JSON.stringify(boundClipNames)}, SocketR: ${weaponSocketR ? weaponSocketR.name : 'нет'}, BackpackMesh: ${backpackNode ? backpackNode.name : 'запечён в тело'})`
    );
  }

  function loadUrl(url) {
    return new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });
  }

  function load() {
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      const urlsToTry = [modelUrl];
      if (fallbackUrl && fallbackUrl !== modelUrl) urlsToTry.push(fallbackUrl);

      try {
        for (const url of urlsToTry) {
          try {
            const gltf = await loadUrl(url);
            mountLoadedGltf(gltf, url);
            return true;
          } catch (err) {
            console.warn(`[PlayerModel] Не удалось загрузить ${url}:`, err);
          }
        }
        console.warn('[PlayerModel] Используется процедурная модель игрока (фоллбэк)');
        return false;
      } finally {
        // Освобождаем WASM-воркер Draco после загрузки, чтобы не держать десятки МБ RAM в iOS Safari
        try {
          dracoLoader.dispose();
        } catch {
          // ignore
        }
      }
    })();

    return loadPromise;
  }

  function getActiveHandSockets() {
    if (loaded) {
      const list = [];
      if (weaponSocketL) list.push(weaponSocketL);
      if (weaponSocketR) list.push(weaponSocketR);
      return list;
    }
    const ud = playerMesh && playerMesh.userData;
    return ud ? [ud.handSlotL, ud.handSlotR].filter(Boolean) : [];
  }

  return {
    load,
    isLoaded: () => loaded,
    update,
    playAction,
    setBackpackVisible,
    equipRightHand: (handState) => equipHand('R', handState),
    equipLeftHand: (handState) => equipHand('L', handState),
    clearRightHand: () => clearSocket('R'),
    clearLeftHand: () => clearSocket('L'),
    applyGraphicsPreset,
    getActiveHandSockets,
    getWeaponSocket: () => weaponSocketR,
    getBackpackNode: () => backpackNode,
    getAnimationInfo: () => ({ url: activeModelUrl, source: animSourceKind, clips: { ...boundClipNames } }),
  };
}
