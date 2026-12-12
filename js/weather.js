import * as THREE from 'three';

const ORDER = ['clear', 'cloudy', 'fog', 'rain', 'storm'];

const PRESETS = {
  clear: {
    label: 'Ясно',
    rain: 0,
    fog: 0.011,
    sunMult: 1.04,
    hemiMult: 1.0,
    tint: new THREE.Color(0x9cb3a6),
    tintMix: 0.0,
    minDur: 130,
    maxDur: 220,
  },
  cloudy: {
    label: 'Пасмурно',
    rain: 0,
    fog: 0.015,
    sunMult: 0.72,
    hemiMult: 0.92,
    tint: new THREE.Color(0x7c8a88),
    tintMix: 0.32,
    minDur: 90,
    maxDur: 160,
  },
  fog: {
    label: 'Туман',
    rain: 0,
    fog: 0.036,
    sunMult: 0.62,
    hemiMult: 0.95,
    tint: new THREE.Color(0xa6b3ae),
    tintMix: 0.52,
    minDur: 75,
    maxDur: 135,
  },
  rain: {
    label: 'Дождь',
    rain: 0.58,
    fog: 0.024,
    sunMult: 0.52,
    hemiMult: 0.8,
    tint: new THREE.Color(0x637578),
    tintMix: 0.48,
    minDur: 75,
    maxDur: 140,
  },
  storm: {
    label: 'Ливень',
    rain: 1.0,
    fog: 0.033,
    sunMult: 0.36,
    hemiMult: 0.68,
    tint: new THREE.Color(0x47575c),
    tintMix: 0.64,
    minDur: 55,
    maxDur: 100,
  },
};

export function createWeatherSystem(ctx) {
  const { scene, state, world, showToast, getHandTorch, weatherPill } = ctx;

  let currentType = 'clear';
  let timer = 150;

  let rainIntensity = 0;
  let fogDensity = PRESETS.clear.fog;
  let sunMult = PRESETS.clear.sunMult;
  let hemiMult = PRESETS.clear.hemiMult;
  let tintMix = 0;
  let surfaceWetness = 0;
  let warnedWet = false;
  let lastPillText = '';

  const currentTint = PRESETS.clear.tint.clone();

  // Лёгкий 3D-дождь: 1 draw-call (400 капель-штрихов вокруг игрока)
  const DROP_COUNT = 400;
  const AREA = 34;
  const HEIGHT = 22;
  const drops = [];
  const positions = new Float32Array(DROP_COUNT * 2 * 3);

  for (let i = 0; i < DROP_COUNT; i++) {
    drops.push({
      ox: (Math.random() - 0.5) * AREA,
      oy: Math.random() * HEIGHT,
      oz: (Math.random() - 0.5) * AREA,
      speed: 14 + Math.random() * 7,
      len: 0.55 + Math.random() * 0.45,
    });
  }

  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xcde0e8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  scene.add(rainLines);

  function pickNextWeather() {
    const r = Math.random();
    let next = 'clear';
    if (currentType === 'clear') {
      next = r < 0.45 ? 'cloudy' : r < 0.72 ? 'fog' : 'rain';
    } else if (currentType === 'cloudy') {
      next = r < 0.35 ? 'clear' : r < 0.78 ? 'rain' : r < 0.92 ? 'fog' : 'storm';
    } else if (currentType === 'fog') {
      next = r < 0.55 ? 'clear' : r < 0.85 ? 'cloudy' : 'rain';
    } else if (currentType === 'rain') {
      next = r < 0.42 ? 'cloudy' : r < 0.7 ? 'clear' : r < 0.88 ? 'storm' : 'fog';
    } else {
      next = r < 0.65 ? 'rain' : 'cloudy';
    }
    setWeather(next, true);
  }

  function setWeather(type, announce = true) {
    if (!PRESETS[type]) return;
    currentType = type;
    const p = PRESETS[type];
    timer = p.minDur + Math.random() * (p.maxDur - p.minDur);

    if (announce) {
      if (type === 'rain') showToast('Начинается дождь — слабый костёр может погаснуть');
      else if (type === 'storm') showToast('Поднялся сильный ливень! Укройся у костра или в шалаше');
      else if (type === 'fog') showToast('На лес опускается густой туман');
      else if (type === 'clear') showToast('Погода прояснилась');
    }
    refreshPill();
  }

  function cycleWeather() {
    const idx = ORDER.indexOf(currentType);
    const next = ORDER[(idx + 1) % ORDER.length];
    setWeather(next, false);
    showToast(`Погода: ${PRESETS[next].label}`);
  }

  function refreshPill() {
    if (!weatherPill) return;
    const wet = Math.round(state.wetness || 0);
    const label = PRESETS[currentType].label;
    const text = wet >= 15 ? `${label} · 💧${wet}%` : label;
    if (text !== lastPillText) {
      weatherPill.textContent = text;
      weatherPill.classList.toggle('wet-warn', wet >= 55);
      lastPillText = text;
    }
  }

  let lastPillTap = 0;
  if (weatherPill) {
    weatherPill.addEventListener('click', () => {
      const now = performance.now();
      if (now - lastPillTap < 420) {
        cycleWeather();
        lastPillTap = 0;
      } else {
        lastPillTap = now;
        const wet = Math.round(state.wetness || 0);
        showToast(`Погода: ${PRESETS[currentType].label} · Сырость: ${wet}% (2× тап — сменить)`);
      }
    });
  }

  function updateRainMesh(dt) {
    if (rainIntensity < 0.03) {
      rainLines.visible = false;
      return;
    }
    rainLines.visible = true;
    rainMat.opacity = Math.min(0.62, rainIntensity * 0.56);

    const activeDrops = Math.floor(DROP_COUNT * (0.35 + rainIntensity * 0.65));
    const windX = 1.1 + rainIntensity * 2.4;
    const windZ = 0.6 + rainIntensity * 1.1;
    const baseY = world.getHeightAt(state.x, state.z);
    const posArr = rainGeo.attributes.position.array;

    for (let i = 0; i < DROP_COUNT; i++) {
      const baseIdx = i * 6;
      if (i >= activeDrops) {
        posArr[baseIdx + 1] = -999;
        posArr[baseIdx + 4] = -999;
        continue;
      }
      const d = drops[i];
      d.oy -= d.speed * (0.85 + rainIntensity * 0.55) * dt;
      d.ox += windX * dt;
      d.oz += windZ * dt;

      if (d.oy < -1) {
        d.oy = HEIGHT - Math.random() * 2;
        d.ox = (Math.random() - 0.5) * AREA;
        d.oz = (Math.random() - 0.5) * AREA;
      }
      if (d.ox > AREA / 2) d.ox -= AREA;
      if (d.oz > AREA / 2) d.oz -= AREA;

      const x = state.x + d.ox;
      const y = baseY + d.oy;
      const z = state.z + d.oz;

      posArr[baseIdx] = x;
      posArr[baseIdx + 1] = y;
      posArr[baseIdx + 2] = z;
      posArr[baseIdx + 3] = x - windX * 0.045 * d.len;
      posArr[baseIdx + 4] = y + d.len;
      posArr[baseIdx + 5] = z - windZ * 0.045 * d.len;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  function update(dt, now, isSleeping = false) {
    timer -= dt;
    if (timer <= 0 && !isSleeping) {
      pickNextWeather();
    }

    const target = PRESETS[currentType];
    const blend = Math.min(1, dt * 0.55);
    rainIntensity += (target.rain - rainIntensity) * blend;
    fogDensity += (target.fog - fogDensity) * blend;
    sunMult += (target.sunMult - sunMult) * blend;
    hemiMult += (target.hemiMult - hemiMult) * blend;
    tintMix += (target.tintMix - tintMix) * blend;
    currentTint.lerp(target.tint, blend);

    // Поверхностная влажность PBR-материалов (мокрая земля и камни)
    const wetTarget = rainIntensity > 0.1 ? Math.min(1, surfaceWetness + dt * 0.14) : Math.max(0, surfaceWetness - dt * 0.04);
    surfaceWetness = wetTarget;

    const m = world.materials;
    if (m) {
      m.ground.roughness = 0.92 - surfaceWetness * 0.34;
      m.rocks.granite.roughness = 0.86 - surfaceWetness * 0.36;
      m.rocks.flint.roughness = 0.7 - surfaceWetness * 0.32;
      m.rocks.limestone.roughness = 0.9 - surfaceWetness * 0.3;
      m.water.roughness = 0.16 + rainIntensity * 0.16;
    }

    updateRainMesh(dt);
    if (isSleeping) return;

    // Влияние дождя на костры
    if (rainIntensity > 0.12) {
      for (const f of world.campfires) {
        if (f.fuel <= 0) continue;
        f.fuel = Math.max(0, f.fuel - dt * rainIntensity * 1.15);
        if (rainIntensity > 0.65 && f.fuel > 0 && f.fuel < 22) {
          f.fuel = 0;
          showToast('Ливень залил слабый костёр! В дождь нужно больше дров');
        }
      }
    }

    // Ливень чуть быстрее сжигает горящий факел
    const litTorch = getHandTorch ? getHandTorch(true) : null;
    if (litTorch && rainIntensity > 0.7) {
      litTorch.fuel = Math.max(0.1, litTorch.fuel - dt * 0.32);
    }

    // Намокание и согревание персонажа
    const nearFire = world.campfires.some(
      (f) => f.fuel > 0 && Math.hypot(f.x - state.x, f.z - state.z) <= 4.5
    );
    const inShelter = world.interactables.some(
      (o) => o.kind === 'shelter' && Math.hypot(o.x - state.x, o.z - state.z) <= 2.3
    );

    if (rainIntensity > 0.15 && !nearFire && !inShelter) {
      const torchShield = litTorch ? 0.45 : 1.0;
      state.wetness = Math.min(100, (state.wetness || 0) + dt * rainIntensity * 4.0 * torchShield);
      if (state.wetness >= 60 && !warnedWet) {
        warnedWet = true;
        showToast('Ты промок и мёрзнешь — силы тратятся быстрее. Согрейся у костра или с факелом');
      }
    } else {
      const dryRate = nearFire ? 15 : litTorch ? 5.5 : inShelter ? 4.5 : 2.4;
      state.wetness = Math.max(0, (state.wetness || 0) - dt * dryRate);
      if (state.wetness < 25) warnedWet = false;
    }

    refreshPill();
  }

  function getAtmosphere(hour) {
    // Лёгкая утренняя дымка с 05:00 до 08:30
    const morningMist = hour >= 5 && hour <= 8.5 ? Math.sin(((hour - 5) / 3.5) * Math.PI) * 0.007 : 0;
    return {
      sunMult,
      hemiMult,
      fogDensity: fogDensity + morningMist,
      tintColor: currentTint,
      tintMix,
    };
  }

  refreshPill();

  return {
    update,
    getAtmosphere,
    cycleWeather,
    isRaining: () => rainIntensity > 0.3,
    getRainIntensity: () => rainIntensity,
    getStateName: () => PRESETS[currentType].label,
  };
}