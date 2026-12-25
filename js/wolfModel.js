import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import * as SkeletonUtils from './lib/SkeletonUtils.js';

export const WOLF_MODEL_CONFIG = {
  // Строго относительный путь с заглавной W (критично для GitHub Pages и Capacitor)
  url: './assets/Wolf.glb',
  // Модель экспортирована из Blender с +Y Up и мордой вдоль +Z,
  // что совпадает с направлением движения волков в js/fauna.js (rotY = atan2(dx, dz)).
  // Если понадобится развернуть на 180°, достаточно поменять на Math.PI.
  rotationY: 0,
  alphaScale: 1.2,
  fadeDuration: 0.18,
  actionFadeDuration: 0.12,
  maxDelta: 0.05,
};

function findClipExactOrPattern(clips, exactName, fallbackRegex) {
  if (!clips || !clips.length) return null;
  const exact = clips.find((c) => c.name === exactName);
  if (exact) return exact;
  if (fallbackRegex) return clips.find((c) => fallbackRegex.test(c.name)) || null;
  return null;
}

export function createWolfModelManager({
  gfx = null,
  modelUrl = WOLF_MODEL_CONFIG.url,
  modelRotationY = WOLF_MODEL_CONFIG.rotationY,
} = {}) {
  const loader = new GLTFLoader();

  let loadPromise = null;
  let template = null; // { scene, animations }
  let shadowsEnabled = gfx ? !!gfx.getPreset().shadows : true;
  const activeControllers = new Set();

  function applyGraphicsPreset(preset) {
    shadowsEnabled = preset ? !!preset.shadows : true;
    for (const ctrl of activeControllers) {
      ctrl.setShadows(shadowsEnabled);
    }
  }

  if (gfx && typeof gfx.onChange === 'function') {
    gfx.onChange(applyGraphicsPreset);
  }

  function preload() {
    if (loadPromise) return loadPromise;

    loadPromise = new Promise((resolve) => {
      loader.load(
        modelUrl,
        (gltf) => {
          try {
            const sceneRoot = gltf.scene;
            let meshCount = 0;

            // Оптимизируем материалы один раз на шаблоне — клоны разделяют геометрии и материалы
            sceneRoot.traverse((obj) => {
              if (!obj.isMesh) return;
              meshCount++;
              obj.frustumCulled = false;

              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (let i = 0; i < mats.length; i++) {
                const m = mats[i];
                if (!m) continue;
                if (m.map) m.map.anisotropy = 4;
                if (m.normalMap) m.normalMap.anisotropy = 4;
              }
            });

            const animations = gltf.animations || [];
            template = { scene: sceneRoot, animations };

            const clipNames = animations.map((c) => c.name);
            console.info(
              `[WolfModel] ✓ Загружен ${modelUrl} (${meshCount} меш., анимации: [${clipNames.join(', ')}])`
            );
            resolve(true);
          } catch (err) {
            console.warn(
              `[WolfModel] Ошибка инициализации ${modelUrl} — используется процедурная модель волка:`,
              err
            );
            template = null;
            resolve(false);
          }
        },
        undefined,
        (err) => {
          console.warn(
            `[WolfModel] Не удалось загрузить ${modelUrl} — используется процедурная модель волка:`,
            err
          );
          template = null;
          resolve(false);
        }
      );
    });

    return loadPromise;
  }

  function createInstance({ isAlpha = false } = {}) {
    if (!template) return null;

    // Клонируем строго через SkeletonUtils.clone для независимых скелетов каждого волка
    const clonedScene = SkeletonUtils.clone(template.scene);
    const root = new THREE.Group();
    root.name = 'Wolf_ModelRoot';
    if (modelRotationY) root.rotation.y = modelRotationY;
    if (isAlpha) root.scale.setScalar(WOLF_MODEL_CONFIG.alphaScale);
    root.add(clonedScene);

    const meshes = [];
    clonedScene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.frustumCulled = false;
      obj.castShadow = shadowsEnabled;
      obj.receiveShadow = shadowsEnabled;
      meshes.push(obj);
    });

    const mixer = new THREE.AnimationMixer(clonedScene);
    const clips = template.animations;

    const idleClip = findClipExactOrPattern(clips, 'Idle', /idle/i) || clips[0] || null;
    const walkClip = findClipExactOrPattern(clips, 'Walk', /walk|trot/i) || idleClip;
    const runClip = findClipExactOrPattern(clips, 'Run', /run|gallop/i) || walkClip;
    const attackClip = findClipExactOrPattern(clips, 'Attack', /attack|bite|lunge/i);

    const actions = {
      Idle: idleClip ? mixer.clipAction(idleClip) : null,
      Walk: walkClip ? mixer.clipAction(walkClip) : null,
      Run: runClip ? mixer.clipAction(runClip) : null,
      Attack: attackClip ? mixer.clipAction(attackClip) : null,
    };

    for (const loopName of ['Idle', 'Walk', 'Run']) {
      if (actions[loopName]) {
        actions[loopName].setLoop(THREE.LoopRepeat, Infinity);
        actions[loopName].clampWhenFinished = false;
      }
    }

    if (actions.Attack) {
      actions.Attack.setLoop(THREE.LoopOnce, 1);
      actions.Attack.clampWhenFinished = true;
    }

    let currentAction = null;
    let currentName = null;
    let locomotionName = 'Idle';
    let oneShotAction = null;
    let dead = false;
    let disposed = false;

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

    function transitionTo(name, fadeDuration = WOLF_MODEL_CONFIG.fadeDuration) {
      if (dead || disposed) return;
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

    function onMixerFinished(event) {
      if (dead || disposed) return;
      if (event.action && event.action === oneShotAction) {
        oneShotAction = null;
        transitionTo(locomotionName, WOLF_MODEL_CONFIG.fadeDuration);
      }
    }

    mixer.addEventListener('finished', onMixerFinished);

    if (actions.Idle) {
      actions.Idle.reset();
      actions.Idle.setEffectiveWeight(1);
      actions.Idle.play();
      currentAction = actions.Idle;
      currentName = 'Idle';
    }

    function setShadows(enabled) {
      for (let i = 0; i < meshes.length; i++) {
        meshes[i].castShadow = enabled;
        meshes[i].receiveShadow = enabled;
      }
    }

    function playAttack() {
      if (dead || disposed) return false;
      const next = actions.Attack;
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
        prev.crossFadeTo(next, WOLF_MODEL_CONFIG.actionFadeDuration, false);
      }
      fadeOutOtherActions(prev, next, WOLF_MODEL_CONFIG.actionFadeDuration);

      oneShotAction = next;
      currentAction = next;
      currentName = 'Attack';
      return true;
    }

    function update(dt, { state = null, speed = 0, walkSpeed = 1.9, runSpeed = 5.1 } = {}) {
      if (dead || disposed) return;
      const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), WOLF_MODEL_CONFIG.maxDelta);

      if (state === 'Idle' || state === 'Walk' || state === 'Run') {
        locomotionName = state;
      } else if (speed < 0.1) {
        locomotionName = 'Idle';
      } else if (speed > walkSpeed + 0.8) {
        locomotionName = 'Run';
      } else {
        locomotionName = 'Walk';
      }

      if (actions.Walk && walkSpeed > 0.01) {
        actions.Walk.timeScale = THREE.MathUtils.clamp(speed / walkSpeed, 0.65, 1.4);
      }
      if (actions.Run && runSpeed > 0.01) {
        actions.Run.timeScale = THREE.MathUtils.clamp(speed / runSpeed, 0.85, 1.3);
      }

      if (!oneShotAction && currentName !== locomotionName) {
        transitionTo(locomotionName, WOLF_MODEL_CONFIG.fadeDuration);
      }

      mixer.update(safeDt);

      // Страховка, чтобы одноразовый Attack не залипал после паузы или скрытия вкладки
      if (oneShotAction) {
        const clip = oneShotAction.getClip();
        const finished = !oneShotAction.isRunning() || (clip && oneShotAction.time >= clip.duration - 0.001);
        if (finished) {
          oneShotAction = null;
          transitionTo(locomotionName, WOLF_MODEL_CONFIG.fadeDuration);
        }
      }
    }

    function stopForDeath() {
      if (disposed) return;
      dead = true;
      oneShotAction = null;
      mixer.stopAllAction();
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      dead = true;
      oneShotAction = null;
      mixer.removeEventListener('finished', onMixerFinished);
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedScene);
      if (root.parent) root.parent.remove(root);
      activeControllers.delete(controller);
    }

    const controller = {
      root,
      clonedScene,
      mixer,
      actions,
      getCurrentName: () => currentName,
      isDead: () => dead,
      isDisposed: () => disposed,
      update,
      playAttack,
      stopForDeath,
      setShadows,
      dispose,
    };

    activeControllers.add(controller);
    return controller;
  }

  return {
    preload,
    isLoaded: () => template !== null,
    createInstance,
    applyGraphicsPreset,
    getActiveCount: () => activeControllers.size,
  };
}
