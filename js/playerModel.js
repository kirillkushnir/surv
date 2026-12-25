import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { createToolMesh, createResourceMesh, createRaftPaddleMesh } from './models.js';

export const PLAYER_MODEL_CONFIG = {
  url: './assets/survivor.glb',
  // Модель экспортирована из Blender с +Y Up и смотрит вдоль +Z,
  // что совпадает с направлением движения игрока (rotY = atan2(dx, dz)).
  // Если понадобится развернуть на 180°, достаточно поменять на Math.PI.
  rotationY: 0,
  fadeDuration: 0.18,
  actionFadeDuration: 0.14,
  maxDelta: 0.05,
};

/**
 * Локальные смещения и повороты предметов внутри Weapon_Socket (и зеркального LeftHand_Socket).
 * В локальных координатах Weapon_Socket модели survivor.glb:
 *   +Y — вдоль вытянутого предмета вперёд из кулака,
 *   +Z — вверх (тыльная сторона большого пальца),
 *   -Z — вниз (направление рубящего удара),
 *   +X — наружу вправо от персонажа.
 *
 * Ключи соответствуют tool.toolType из js/models.js или 'resource' для ресурсов в руке.
 */
export const WEAPON_SOCKET_TRANSFORMS = {
  axe: {
    position: [0, 0.04, 0],
    rotation: [0, Math.PI / 2, 0],
    scale: 1,
  },
  spear: {
    position: [0, -0.1, 0],
    rotation: [0, 0, 0],
    scale: 1,
  },
  knife: {
    position: [0, 0.02, 0],
    rotation: [0, 0, 0],
    scale: 1,
  },
  bow: {
    position: [0, -0.05, 0],
    rotation: [-Math.PI / 2, 0, 0],
    scale: 1,
  },
  torch: {
    position: [0, 0.02, 0.02],
    rotation: [0.85, 0, 0],
    scale: 1,
  },
  rod: {
    position: [0, 0.02, 0],
    rotation: [0.35, 0, 0],
    scale: 1,
  },
  vessel: {
    position: [0, 0.02, 0.06],
    rotation: [Math.PI / 2, 0, 0],
    scale: 1,
  },
  filter: {
    position: [0, 0.02, 0.04],
    rotation: [Math.PI / 2, 0, 0],
    scale: 1,
  },
  resource: {
    position: [0, 0.03, 0],
    rotation: [0, 0, 0],
    scale: 0.9,
  },
  // Точечные переопределения для отдельных ресурсов (по имени из inventory)
  resources: {
    'Ветка': { position: [0, 0.08, 0], rotation: [0, 0, 0], scale: 0.95 },
    'Дрова': { position: [0, 0.05, 0], rotation: [0, 0, 0], scale: 0.9 },
    'Стрела': { position: [0, 0.06, 0], rotation: [0, 0, 0], scale: 1 },
    'Отравленная стрела': { position: [0, 0.06, 0], rotation: [0, 0, 0], scale: 1 },
    'Сложенный шалаш': { position: [0, 0.04, 0], rotation: [0.4, 0, 0], scale: 0.85 },
  },
};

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
};

function findClipExactOrPattern(clips, exactName, fallbackRegex) {
  if (!clips || !clips.length) return null;
  const exact = clips.find((c) => c.name === exactName);
  if (exact) return exact;
  if (fallbackRegex) return clips.find((c) => fallbackRegex.test(c.name)) || null;
  return null;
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

function getTransformForHandState(handState) {
  if (!handState || !handState.occupied) return WEAPON_SOCKET_TRANSFORMS.resource;
  if (handState.kind === 'tool' && handState.tool) {
    const tt = handState.tool.toolType;
    return WEAPON_SOCKET_TRANSFORMS[tt] || WEAPON_SOCKET_TRANSFORMS.filter;
  }
  if (handState.itemName && WEAPON_SOCKET_TRANSFORMS.resources[handState.itemName]) {
    return WEAPON_SOCKET_TRANSFORMS.resources[handState.itemName];
  }
  return WEAPON_SOCKET_TRANSFORMS.resource;
}

function disposeTransientGeometries(root) {
  // Материалы из models.js разделяются между всеми предметами — их не удаляем,
  // освобождаем только временные геометрии удаляемого меша из сокета.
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
  modelRotationY = PLAYER_MODEL_CONFIG.rotationY,
} = {}) {
  const loader = new GLTFLoader();

  let loaded = false;
  let loadPromise = null;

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
  let raftBlend = 0;
  let raftRowBlend = 0;
  const raftBones = {
    spine: null,
    chest: null,
    upperArmR: null,
    forearmR: null,
    upperArmL: null,
    forearmL: null,
  };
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

    const chest = gltfScene.getObjectByName('Chest') || gltfScene.getObjectByName('Spine');
    const hips = gltfScene.getObjectByName('Hips');
    attachedSlots.length = 0;

    const bindSlot = (parent, slot, pos, rot) => {
      if (!parent || !slot) return;
      parent.add(slot);
      slot.position.set(pos[0], pos[1], pos[2]);
      slot.rotation.set(rot[0], rot[1], rot[2]);
      applyShadowsToSubtree(slot, shadowsEnabled);
      attachedSlots.push(slot);
    };

    if (chest) {
      // Компактная нагрудная сумка плотно прижата к груди и движется вместе с костью Chest
      bindSlot(chest, ud.frontPack, [0, -0.05, 0.145], [0.06, 0, 0]);
      bindSlot(chest, ud.shelterRoll, [0, 0.34, -0.25], [0, 0, Math.PI / 2]);
      bindSlot(chest, ud.bowBackSlot, [0, -0.05, -0.23], [0, Math.PI / 2, -0.52]);
      bindSlot(chest, ud.shoulderSlotA, [-0.14, -0.1, -0.22], [0.15, 0, -0.45]);
      bindSlot(chest, ud.shoulderSlotB, [0.14, -0.1, -0.22], [0.15, 0, 0.45]);
      bindSlot(chest, ud.furCloak, [0, -1.2, 0], [0, 0, 0]);
    }

    if (hips) {
      bindSlot(hips, ud.beltSlotR, [-0.22, -0.02, 0.02], [0.15, 0, -0.2]);
      bindSlot(hips, ud.beltSlotL, [0.22, -0.02, 0.02], [0.15, 0, 0.2]);
    }
  }

  function setupSockets() {
    weaponSocketR = gltfScene.getObjectByName('Weapon_Socket') || null;
    if (!weaponSocketR) {
      const handR =
        gltfScene.getObjectByName('Hand_R') ||
        (() => {
          let found = null;
          gltfScene.traverse((o) => {
            if (!found && o.isBone && /hand[._-]?r/i.test(o.name)) found = o;
          });
          return found;
        })();

      if (handR) {
        weaponSocketR = new THREE.Group();
        weaponSocketR.name = 'Weapon_Socket_Fallback';
        weaponSocketR.position.set(0, 0.08, 0);
        weaponSocketR.rotation.set(Math.PI / 2, 0, 0);
        handR.add(weaponSocketR);
      }
    }

    const handL = gltfScene.getObjectByName('Hand_L') || null;
    if (handL) {
      weaponSocketL = new THREE.Group();
      weaponSocketL.name = 'LeftHand_Socket';
      weaponSocketL.position.set(0, 0.08, 0);
      weaponSocketL.rotation.set(Math.PI / 2, 0, 0);
      handL.add(weaponSocketL);
    }

    // Кэшируем кости торса и рук для процедурной гребли и балансировки на плоту
    raftBones.spine = gltfScene.getObjectByName('Spine') || null;
    raftBones.chest = gltfScene.getObjectByName('Chest') || null;
    raftBones.upperArmR = gltfScene.getObjectByName('UpperArm_R') || null;
    raftBones.forearmR = gltfScene.getObjectByName('Forearm_R') || null;
    raftBones.upperArmL = gltfScene.getObjectByName('UpperArm_L') || null;
    raftBones.forearmL = gltfScene.getObjectByName('Forearm_L') || null;

    // Создаём активное весло в Weapon_Socket (показывается только во время плавания на плоту)
    if (weaponSocketR) {
      raftPaddleObj = createRaftPaddleMesh();
      raftPaddleObj.position.set(0.02, -0.02, -0.02);
      raftPaddleObj.rotation.set(1.12, 0.12, -0.22);
      raftPaddleObj.visible = false;
      applyShadowsToSubtree(raftPaddleObj, shadowsEnabled);
      weaponSocketR.add(raftPaddleObj);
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

  function setupAnimations(clips) {
    mixer = new THREE.AnimationMixer(gltfScene);

    const idleClip = findClipExactOrPattern(clips, 'Idle', /idle/i) || clips[0] || null;
    const walkClip = findClipExactOrPattern(clips, 'Walk', /walk/i) || idleClip;
    const runClip = findClipExactOrPattern(clips, 'Run', /run|sprint/i) || walkClip;
    const attackClip = findClipExactOrPattern(clips, 'Attack', /attack|chop|swing/i);
    const gatherClip = findClipExactOrPattern(clips, 'Gather', /gather|pick/i);

    actions = {
      Idle: idleClip ? mixer.clipAction(idleClip) : null,
      Walk: walkClip ? mixer.clipAction(walkClip) : null,
      Run: runClip ? mixer.clipAction(runClip) : null,
      Attack: attackClip ? mixer.clipAction(attackClip) : null,
      Gather: gatherClip ? mixer.clipAction(gatherClip) : null,
    };

    for (const loopName of ['Idle', 'Walk', 'Run']) {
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
      // На случай сторонних вложенных объектов гарантируем чистоту сокета (кроме активного весла плота)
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

    const tf = getTransformForHandState(handState);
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

  function applyRaftPoseOverlay(dt, raftState) {
    const active = !!(raftState && raftState.sailing && !raftState.fishing);
    const rowing = active && !!raftState.rowing;

    setRaftPaddleActive(active);

    const blendStep = Math.min(1, dt * 7.5);
    raftBlend += ((active ? 1 : 0) - raftBlend) * blendStep;
    raftRowBlend += ((rowing ? 1 : 0) - raftRowBlend) * blendStep;

    if (raftBlend < 0.002) {
      raftBlend = 0;
      raftRowBlend = 0;
      return;
    }

    const { spine, chest, upperArmR, forearmR, upperArmL, forearmL } = raftBones;
    const roll = raftState ? raftState.roll || 0 : 0;
    const pitch = raftState ? raftState.pitch || 0 : 0;
    const phase = raftState ? raftState.rowPhase || 0 : 0;
    const intensity = raftState && raftState.rowIntensity !== undefined ? raftState.rowIntensity : 1;

    const idleW = raftBlend * (1 - raftRowBlend);
    const rowW = raftBlend * raftRowBlend;
    const amp = 0.72 + 0.28 * THREE.MathUtils.clamp(intensity, 0.3, 1.2);
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    // 1. Покой на плоту: мягкая балансировка корпуса и рук в противофазе качке волн
    if (idleW > 0.001) {
      if (spine) {
        spine.rotation.z -= roll * 0.75 * idleW;
        spine.rotation.x -= pitch * 0.5 * idleW;
      }
      if (chest) {
        chest.rotation.z -= roll * 0.65 * idleW;
        chest.rotation.x -= pitch * 0.55 * idleW;
        chest.rotation.y -= 0.06 * idleW;
      }
      if (upperArmR) {
        upperArmR.rotation.x -= (0.34 - pitch * 0.5) * idleW;
        upperArmR.rotation.z -= (0.14 + roll * 0.6) * idleW;
      }
      if (forearmR) {
        forearmR.rotation.x += 0.48 * idleW;
      }
      if (upperArmL) {
        upperArmL.rotation.x -= (0.24 + pitch * 0.4) * idleW;
        upperArmL.rotation.z += (0.12 - roll * 0.9) * idleW;
      }
      if (forearmL) {
        forearmL.rotation.x += 0.34 * idleW;
      }
    }

    // 2. Движение на плоту: ритмичная гребля веслом двумя руками с работой торса
    if (rowW > 0.001) {
      if (spine) {
        spine.rotation.x += (0.08 + s * 0.10 * amp) * rowW;
        spine.rotation.z -= roll * 0.45 * rowW;
      }
      if (chest) {
        chest.rotation.x += (0.08 + s * 0.12 * amp) * rowW;
        chest.rotation.y += (-0.12 + c * 0.18 * amp) * rowW;
        chest.rotation.z -= roll * 0.35 * rowW;
      }
      if (upperArmR) {
        upperArmR.rotation.x += (-0.50 - s * 0.42 * amp) * rowW;
        upperArmR.rotation.z += (-0.22 - c * 0.16 * amp) * rowW;
      }
      if (forearmR) {
        forearmR.rotation.x += (0.60 + c * 0.28 * amp) * rowW;
      }
      if (upperArmL) {
        upperArmL.rotation.x += (-0.66 - s * 0.28 * amp) * rowW;
        upperArmL.rotation.z += (-0.26 + c * 0.10 * amp) * rowW;
      }
      if (forearmL) {
        forearmL.rotation.x += (0.82 - s * 0.20 * amp) * rowW;
      }
    }

    // Лёгкий дополнительный доворот весла в кисти в фазе гребка
    if (raftPaddleObj) {
      raftPaddleObj.rotation.set(
        1.12 + (c * 0.22 * amp) * rowW,
        0.12 + (s * 0.18 * amp) * rowW,
        -0.22 - (s * 0.14 * amp) * rowW
      );
    }
  }

  function update(dt, { moving = false, sprinting = false, speedRatio = 1, raftState = null } = {}) {
    if (!loaded || !mixer) return;
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), PLAYER_MODEL_CONFIG.maxDelta);

    locomotionName = moving ? (sprinting ? 'Run' : 'Walk') : 'Idle';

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

    // Процедурный слой гребли / балансировки поверх Idle (при сходе на берег чисто затухает в 0)
    applyRaftPoseOverlay(safeDt, raftState);

    // Страховка на случай, если событие finished не сработало (например, после паузы/сворачивания)
    if (oneShotAction) {
      const clip = oneShotAction.getClip();
      const finished = !oneShotAction.isRunning() || (clip && oneShotAction.time >= clip.duration - 0.001);
      if (finished) {
        oneShotAction = null;
        transitionTo(locomotionName, PLAYER_MODEL_CONFIG.fadeDuration);
      }
    }
  }

  function load() {
    if (loadPromise) return loadPromise;

    loadPromise = new Promise((resolve) => {
      loader.load(
        modelUrl,
        (gltf) => {
          try {
            gltfScene = gltf.scene;
            modelRoot = new THREE.Group();
            modelRoot.name = 'Survivor_ModelRoot';
            if (modelRotationY) modelRoot.rotation.y = modelRotationY;
            modelRoot.add(gltfScene);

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
                if (m.map) m.map.anisotropy = 4;
                if (m.normalMap) m.normalMap.anisotropy = 4;
              }
            });

            hideProceduralBody();
            playerMesh.add(modelRoot);
            playerMesh.updateMatrixWorld(true);

            backpackNode = gltfScene.getObjectByName('Survivor_Backpack') || null;
            if (backpackNode) {
              backpackNode.visible = desiredBackpackVisible;
            }

            setupSockets();
            attachSecondaryGearSlots();
            setupAnimations(gltf.animations || []);

            loaded = true;

            // Применяем состояние рук, запрошенное до завершения загрузки
            equipHand('R', pendingRightHand);
            equipHand('L', pendingLeftHand);

            const clipNames = (gltf.animations || []).map((c) => c.name);
            console.info(
              `[PlayerModel] ✓ Загружен ${modelUrl} (${modelMeshes.length} меш., анимации: [${clipNames.join(', ')}], Weapon_Socket: ${weaponSocketR ? weaponSocketR.name : 'нет'}, Backpack: ${backpackNode ? 'да' : 'нет'})`
            );
            resolve(true);
          } catch (err) {
            console.warn(
              `[PlayerModel] Ошибка инициализации ${modelUrl} — используется процедурная модель:`,
              err
            );
            resolve(false);
          }
        },
        undefined,
        (err) => {
          console.warn(
            `[PlayerModel] Не удалось загрузить ${modelUrl} — используется процедурная модель:`,
            err
          );
          resolve(false);
        }
      );
    });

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
  };
}
