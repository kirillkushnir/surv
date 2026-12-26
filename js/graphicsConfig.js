import * as THREE from 'three';

const GFX_KEY = 'wild_gfx_v2';

export const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Низкая',
    desc: 'Максимум FPS: без теней, лёгкие шейдеры, дальность 50м',
    pixelRatioCap: 0.85,
    shadows: false,
    shadowSize: 512,
    shadowRadius: 1,
    viewDist: 52,
    detailDist: 26,
    shaderLevel: 0,
    grassRatio: 0.14,
    fernRatio: 0.12,
    flowerRatio: 0.0,
    pebbleRatio: 0.2,
    waterQuality: 0,
    wind: false,
    particles: false,
    rainLens: false,
    envIntensityMult: 0.85,
  },
  medium: {
    id: 'medium',
    label: 'Средняя',
    desc: 'Баланс для смартфонов и ноутбуков: тени 1024, живая вода, ветер',
    pixelRatioCap: 1.0,
    shadows: true,
    shadowSize: 1024,
    shadowRadius: 2.0,
    viewDist: 72,
    detailDist: 40,
    shaderLevel: 1,
    grassRatio: 0.42,
    fernRatio: 0.45,
    flowerRatio: 0.4,
    pebbleRatio: 0.5,
    waterQuality: 1,
    wind: true,
    particles: true,
    rainLens: true,
    envIntensityMult: 0.9,
  },
  high: {
    id: 'high',
    label: 'Высокая',
    desc: 'Для мощных смартфонов и ПК: тени 1536, каустика, дальность 95м',
    pixelRatioCap: 1.35,
    shadows: true,
    shadowSize: 1536,
    shadowRadius: 2.4,
    viewDist: 96,
    detailDist: 56,
    shaderLevel: 2,
    grassRatio: 0.72,
    fernRatio: 0.78,
    flowerRatio: 0.8,
    pebbleRatio: 0.8,
    waterQuality: 2,
    wind: true,
    particles: true,
    rainLens: true,
    envIntensityMult: 0.95,
  },
  ultra: {
    id: 'ultra',
    label: 'Ультра',
    desc: 'Максимум картинки (флагманы и ПК): чёткие мягкие тени, дальность 94м, сочная трава',
    pixelRatioCap: 1.75,
    shadows: true,
    shadowSize: 2048,
    shadowRadius: 2.8,
    viewDist: 94,
    detailDist: 54,
    shaderLevel: 2,
    grassRatio: 0.9,
    fernRatio: 0.9,
    flowerRatio: 0.95,
    pebbleRatio: 0.9,
    waterQuality: 2,
    wind: true,
    particles: true,
    rainLens: true,
    envIntensityMult: 1.0,
  },
};

function detectIsMobile() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    try {
      if (window.matchMedia('(pointer: coarse)').matches) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

function detectDefaultPreset() {
  const isMobile = detectIsMobile();
  const cores = navigator.hardwareConcurrency || 4;
  if (!isMobile) return 'medium';
  return cores >= 6 ? 'medium' : 'low';
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(GFX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && GRAPHICS_PRESETS[parsed.preset]) {
        return { preset: parsed.preset, showFps: !!parsed.showFps };
      }
    }
  } catch {
    // ignore
  }
  return { preset: detectDefaultPreset(), showFps: false };
}

export function createGraphicsConfig({ renderer, scene, sunLight }) {
  const state = loadConfig();
  const listeners = [];
  const isMobile = detectIsMobile();

  const fpsPill = document.getElementById('fps-pill');
  let fpsFrames = 0;
  let fpsAcc = 0;

  function save() {
    try {
      localStorage.setItem(GFX_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }

  function getPreset() {
    const base = GRAPHICS_PRESETS[state.preset] || GRAPHICS_PRESETS.medium;
    if (!isMobile || base.id !== 'ultra') return base;
    // Мобильный профиль для Ультра: чёткие мягкие тени 1536 и стабильные ~60 FPS
    return {
      ...base,
      pixelRatioCap: 1.5,
      shadowSize: 1536,
      viewDist: 96,
      detailDist: 54,
      grassRatio: 0.78,
      fernRatio: 0.82,
    };
  }

  function apply() {
    const p = getPreset();

    document.body.classList.toggle('gfx-low', p.id === 'low');

    const mobileCap = p.id === 'ultra' ? 1.5 : p.id === 'high' ? 1.25 : p.pixelRatioCap;
    const effectiveCap = isMobile ? Math.min(1.5, mobileCap) : p.pixelRatioCap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, effectiveCap));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const targetShadowType = THREE.PCFSoftShadowMap;
    const shadowsChanged = renderer.shadowMap.enabled !== p.shadows || renderer.shadowMap.type !== targetShadowType;
    renderer.shadowMap.enabled = p.shadows;
    renderer.shadowMap.type = targetShadowType;

    sunLight.castShadow = p.shadows;
    if (p.shadows) {
      // Компактный фрустум ±38–44 м вокруг игрока с привязкой к текселям в updateDayNight
      const sCam = p.id === 'ultra' ? (isMobile ? 40 : 44) : p.id === 'high' ? 38 : 30;
      sunLight.shadow.camera.left = -sCam;
      sunLight.shadow.camera.right = sCam;
      sunLight.shadow.camera.top = sCam;
      sunLight.shadow.camera.bottom = -sCam;
      sunLight.shadow.camera.near = 2;
      sunLight.shadow.camera.far = 165;
      sunLight.shadow.camera.updateProjectionMatrix();
      sunLight.shadow.radius = p.shadowRadius;
      sunLight.shadow.bias = -0.00045;
      sunLight.shadow.normalBias = 0.032;

      const targetShadowSize = isMobile ? Math.min(1536, p.shadowSize) : p.shadowSize;
      if (sunLight.shadow.mapSize.width !== targetShadowSize) {
        sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
      }
      sunLight.shadow.needsUpdate = true;
    }

    if (shadowsChanged) {
      scene.traverse((obj) => {
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => (m.needsUpdate = true));
          else obj.material.needsUpdate = true;
        }
      });
    }

    if (fpsPill) {
      fpsPill.classList.toggle('hidden', !state.showFps);
    }

    for (const cb of listeners) cb(p);
  }

  function setPreset(id) {
    if (!GRAPHICS_PRESETS[id]) return;
    state.preset = id;
    save();
    apply();
  }

  function setShowFps(flag) {
    state.showFps = !!flag;
    save();
    if (fpsPill) fpsPill.classList.toggle('hidden', !state.showFps);
  }

  function onChange(cb) {
    listeners.push(cb);
  }

  function tickFps(dt, ren = renderer) {
    if (!state.showFps || !fpsPill) return;
    fpsFrames++;
    fpsAcc += dt;
    if (fpsAcc >= 0.45) {
      const fps = Math.round(fpsFrames / fpsAcc);
      const dc = ren && ren.info && ren.info.render ? ren.info.render.calls : 0;
      fpsPill.textContent = dc ? `${fps} FPS · ${dc} dc` : `${fps} FPS`;
      fpsPill.style.color = fps >= 50 ? '#b7eb94' : fps >= 30 ? '#f0cf7a' : '#f28b7c';
      fpsFrames = 0;
      fpsAcc = 0;
    }
  }

  apply();

  return {
    settings: state,
    presets: GRAPHICS_PRESETS,
    getPreset,
    setPreset,
    setShowFps,
    onChange,
    apply,
    tickFps,
  };
}