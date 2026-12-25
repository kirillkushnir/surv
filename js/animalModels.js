import * as THREE from 'three';
import { GLTFLoader } from './lib/GLTFLoader.js';
import * as SkeletonUtils from './lib/SkeletonUtils.js';

/**
 * Единый конфиг 3D-моделей всей фауны.
 * Все пути строго относительные (./assets/...) с точным регистром файлов
 * для GitHub Pages и Capacitor.
 *
 * Все 6 моделей экспортированы из Blender (+Y Up, морда вдоль +Z),
 * что совпадает с направлением движения в js/fauna.js и js/wildlife.js
 * (rotY = Math.atan2(dx, dz)), поэтому базовая поправка rotY = 0.
 * При необходимости подгонки масштаба, высоты или разворота — правятся поля здесь.
 */
export const ANIMAL_MODEL_CONFIG = {
  wolf: {
    url: './assets/Wolf.glb',
    scale: 1.0,
    alphaScale: 1.2,
    yOffset: 0.0,
    rotY: 0,
    runThresholdOffset: 0.8,
  },
  deer: {
    url: './assets/Deer.glb',
    scale: 1.12,
    yOffset: 0.0,
    rotY: 0,
    runThresholdOffset: 0.8,
  },
  hare: {
    url: './assets/Rabbit.glb',
    scale: 1.0,
    yOffset: 0.0,
    rotY: 0,
    runThresholdOffset: 0.8,
  },
  snake: {
    url: './assets/Snake.glb',
    scale: 1.0,
    yOffset: 0.01,
    rotY: 0,
    runThresholdOffset: 0.7,
  },
  boar: {
    url: './assets/Boar.glb',
    scale: 1.0,
    yOffset: 0.025,
    rotY: 0,
    runThresholdOffset: 0.8,
  },
  bear: {
    url: './assets/Bear.glb',
    scale: 1.0,
    yOffset: 0.015,
    rotY: 0,
    runThresholdOffset: 0.8,
  },
};

export const ANIMAL_ANIM_DEFAULTS = {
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

export function createAnimalModelsManager({
  gfx = null,
  config = ANIMAL_MODEL_CONFIG,
} = {}) {
  const loader = new GLTFLoader();
  // Защита от пустых слотов текстур (например, после UDIM-экспорта из Blender)
  loader.register((parser) => ({
    name: 'WILD_safe_empty_texture',
    loadTexture(textureIndex) {
      const texDef = parser.json && parser.json.textures && parser.json.textures[textureIndex];
      if (!texDef) return Promise.resolve(null);
      const exts = texDef.extensions || {};
      const hasExtSource = Object.values(exts).some((e) => e && e.source !== undefined);
      if (texDef.source === undefined && !hasExtSource) {
        return Promise.resolve(null);
      }
      return null;
    },
  }));

  const loadPromises = new Map(); // species -> Promise<boolean>
  const templates = new Map(); // species -> { scene, animations, cfg }
  const activeControllers = new Set();
  let shadowsEnabled = gfx ? !!gfx.getPreset().shadows : true;

  function applyGraphicsPreset(preset) {
    shadowsEnabled = preset ? !!preset.shadows : true;
    for (const ctrl of activeControllers) {
      ctrl.setShadows(shadowsEnabled);
    }
  }

  if (gfx && typeof gfx.onChange === 'function') {
    gfx.onChange(applyGraphicsPreset);
  }

  function preload(species) {
    if (loadPromises.has(species)) return loadPromises.get(species);
    const cfg = config[species];
    if (!cfg || !cfg.url) return Promise.resolve(false);

    const promise = new Promise((resolve) => {
      loader.load(
        cfg.url,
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
            templates.set(species, { scene: sceneRoot, animations, cfg });

            const clipNames = animations.map((c) => c.name);
            console.info(
              `[AnimalModels] ✓ ${species} (${cfg.url}): ${meshCount} меш., анимации: [${clipNames.join(', ')}]`
            );
            resolve(true);
          } catch (err) {
            console.warn(
              `[AnimalModels] Ошибка инициализации ${species} (${cfg.url}) — используется процедурная модель:`,
              err
            );
            templates.delete(species);
            resolve(false);
          }
        },
        undefined,
        (err) => {
          console.warn(
            `[AnimalModels] Не удалось загрузить ${species} (${cfg.url}) — используется процедурная модель:`,
            err
          );
          templates.delete(species);
          resolve(false);
        }
      );
    });

    loadPromises.set(species, promise);
    return promise;
  }

  async function preloadAll(speciesList = null) {
    const keys = Array.isArray(speciesList) ? speciesList : Object.keys(config);
    const results = await Promise.all(keys.map((k) => preload(k)));
    const loaded = [];
    for (let i = 0; i < keys.length; i++) {
      if (results[i]) loaded.push(keys[i]);
    }
    return loaded;
  }

  function isLoaded(species) {
    return templates.has(species);
  }

  function createInstance(species, { isAlpha = false } = {}) {
    const entry = templates.get(species);
    if (!entry) return null;

    const { scene: templateScene, animations: clips, cfg } = entry;

    // Клонируем строго через SkeletonUtils.clone для независимых скелетов каждой особи
    const clonedScene = SkeletonUtils.clone(templateScene);
    const root = new THREE.Group();
    root.name = `Animal_ModelRoot_${species}`;

    const baseScale = cfg.scale || 1.0;
    const finalScale = isAlpha && cfg.alphaScale ? baseScale * cfg.alphaScale : baseScale;
    if (finalScale !== 1.0) root.scale.setScalar(finalScale);
    if (cfg.yOffset) root.position.y = cfg.yOffset * finalScale;
    if (cfg.rotY) root.rotation.y = cfg.rotY;
    root.add(clonedScene);

    const allowSpeciesShadow = species !== 'hare' && species !== 'snake';
    const meshes = [];
    clonedScene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.frustumCulled = false;
      const geo = obj.geometry;
      const triCount = geo
        ? Math.round((geo.index ? geo.index.count : geo.attributes.position ? geo.attributes.position.count : 0) / 3)
        : 0;
      const isMainShadowPart = allowSpeciesShadow && triCount >= 200;
      obj.userData._castShadowPart = isMainShadowPart;
      obj.castShadow = shadowsEnabled && isMainShadowPart;
      obj.receiveShadow = shadowsEnabled;
      meshes.push(obj);
    });

    const mixer = new THREE.AnimationMixer(clonedScene);

    const idleClip = findClipExactOrPattern(clips, 'Idle', /idle/i) || clips[0] || null;
    const walkClip = findClipExactOrPattern(clips, 'Walk', /walk|trot|slither/i) || idleClip;
    const runClip = findClipExactOrPattern(clips, 'Run', /run|gallop|hop/i) || walkClip;
    const attackClip = findClipExactOrPattern(clips, 'Attack', /attack|bite|strike|lunge/i);
    const grazeClip = findClipExactOrPattern(clips, 'Graze', /graze|eat|browse/i);

    const actions = {
      Idle: idleClip ? mixer.clipAction(idleClip) : null,
      Walk: walkClip ? mixer.clipAction(walkClip) : null,
      Run: runClip ? mixer.clipAction(runClip) : null,
      Attack: attackClip ? mixer.clipAction(attackClip) : null,
      Graze: grazeClip ? mixer.clipAction(grazeClip) : null,
    };

    for (const loopName of ['Idle', 'Walk', 'Run', 'Graze']) {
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

    const fadeDur = cfg.fadeDuration || ANIMAL_ANIM_DEFAULTS.fadeDuration;
    const actionFadeDur = cfg.actionFadeDuration || ANIMAL_ANIM_DEFAULTS.actionFadeDuration;
    const maxDelta = cfg.maxDelta || ANIMAL_ANIM_DEFAULTS.maxDelta;
    const runOffset = cfg.runThresholdOffset !== undefined ? cfg.runThresholdOffset : 0.8;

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

    function transitionTo(name, duration = fadeDur) {
      if (dead || disposed) return;
      const resolvedName = actions[name] ? name : 'Idle';
      const next = actions[resolvedName];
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
        prev.crossFadeTo(next, duration, false);
      }
      fadeOutOtherActions(prev, next, duration);

      currentAction = next;
      currentName = resolvedName;
    }

    function onMixerFinished(event) {
      if (dead || disposed) return;
      if (event.action && event.action === oneShotAction) {
        oneShotAction = null;
        transitionTo(locomotionName, fadeDur);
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
        meshes[i].castShadow = enabled && !!meshes[i].userData._castShadowPart;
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
        prev.crossFadeTo(next, actionFadeDur, false);
      }
      fadeOutOtherActions(prev, next, actionFadeDur);

      oneShotAction = next;
      currentAction = next;
      currentName = 'Attack';
      return true;
    }

    function update(dt, { state = null, speed = 0, walkSpeed = 1.6, runSpeed = 4.8 } = {}) {
      if (dead || disposed) return;
      const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), maxDelta);

      if (state === 'Graze' && actions.Graze) {
        locomotionName = 'Graze';
      } else if (state === 'Idle' || state === 'Walk' || state === 'Run') {
        locomotionName = state;
      } else if (speed < 0.1) {
        locomotionName = 'Idle';
      } else if (speed > walkSpeed + runOffset) {
        locomotionName = 'Run';
      } else {
        locomotionName = 'Walk';
      }

      if (actions.Walk && walkSpeed > 0.01) {
        actions.Walk.timeScale = THREE.MathUtils.clamp(speed / walkSpeed, 0.65, 1.45);
      }
      if (actions.Run && runSpeed > 0.01) {
        actions.Run.timeScale = THREE.MathUtils.clamp(speed / runSpeed, 0.8, 1.35);
      }

      if (!oneShotAction && currentName !== locomotionName) {
        transitionTo(locomotionName, fadeDur);
      }

      mixer.update(safeDt);

      // Страховка на случай, если событие finished не сработало (сворачивание вкладки / пауза)
      if (oneShotAction) {
        const clip = oneShotAction.getClip();
        const finished = !oneShotAction.isRunning() || (clip && oneShotAction.time >= clip.duration - 0.001);
        if (finished) {
          oneShotAction = null;
          transitionTo(locomotionName, fadeDur);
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
      species,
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

  function getActiveCount(species = null) {
    if (!species) return activeControllers.size;
    let n = 0;
    for (const c of activeControllers) {
      if (c.species === species) n++;
    }
    return n;
  }

  return {
    config,
    preload,
    preloadAll,
    isLoaded,
    createInstance,
    applyGraphicsPreset,
    getActiveCount,
  };
}
