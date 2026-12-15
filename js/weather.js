import * as THREE from 'three';
import { getBiomeAt } from './world.js';

const ORDER = ['clear', 'cloudy', 'fog', 'rain', 'storm', 'thunderstorm'];

const PRESETS = {
  clear: {
    label: 'Ясно',
    rain: 0,
    wind: 0.12,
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
    wind: 0.28,
    fog: 0.016,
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
    wind: 0.08,
    fog: 0.052,
    sunMult: 0.48,
    hemiMult: 0.92,
    tint: new THREE.Color(0x9eaba7),
    tintMix: 0.68,
    minDur: 75,
    maxDur: 135,
  },
  rain: {
    label: 'Дождь',
    rain: 0.58,
    wind: 0.48,
    fog: 0.025,
    sunMult: 0.52,
    hemiMult: 0.8,
    tint: new THREE.Color(0x637578),
    tintMix: 0.48,
    minDur: 75,
    maxDur: 140,
  },
  storm: {
    label: 'Ливень',
    rain: 0.94,
    wind: 0.76,
    fog: 0.034,
    sunMult: 0.36,
    hemiMult: 0.68,
    tint: new THREE.Color(0x47575c),
    tintMix: 0.64,
    minDur: 55,
    maxDur: 100,
  },
  thunderstorm: {
    label: 'Гроза',
    rain: 1.0,
    wind: 0.92,
    fog: 0.039,
    sunMult: 0.26,
    hemiMult: 0.58,
    tint: new THREE.Color(0x36434c),
    tintMix: 0.74,
    minDur: 55,
    maxDur: 95,
  },
};

export function createWeatherSystem(ctx) {
  const { scene, state, world, showToast, getHandTorch, weatherPill, audio = null } = ctx;

  let currentType = 'clear';
  let timer = 150;

  let rainIntensity = 0;
  let windBase = PRESETS.clear.wind;
  let fogDensity = PRESETS.clear.fog;
  let biomeFogBonus = 0;
  let sunMult = PRESETS.clear.sunMult;
  let hemiMult = PRESETS.clear.hemiMult;
  let tintMix = 0;
  let surfaceWetness = 0;
  let warnedWet = false;
  let lastPillText = '';

  // Порывы ветра
  let gustTarget = 0;
  let gustCurrent = 0;
  let gustTimer = 6;
  let gustSoundCd = 0;

  // Молнии и гром
  let lightningTimer = 8;
  let lightningFlash = 0;
  let lightningPulseTimer = 0;
  let lightningSecondPeak = false;
  let boltVisibleTimer = 0;
  const pendingThunders = [];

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

  // 3D-молния в небе (видна только ~0.18 сек при разряде, 0 аллокаций)
  const BOLT_SEGS = 9;
  const boltPositions = new Float32Array(BOLT_SEGS * 3);
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
  const boltMat = new THREE.LineBasicMaterial({
    color: 0xeaf4ff,
    transparent: true,
    opacity: 0.95,
    fog: false,
  });
  const boltLine = new THREE.Line(boltGeo, boltMat);
  boltLine.frustumCulled = false;
  boltLine.visible = false;
  scene.add(boltLine);

  function isUnderCanopy(x, z) {
    return world.interactables.some(
      (o) =>
        o.kind === 'camp_struct' &&
        (o.structType === 'canopy' || /навес/i.test(o.name || '')) &&
        Math.hypot(o.x - x, o.z - z) <= 3.4
    );
  }

  function triggerLightning() {
    const ang = Math.random() * Math.PI * 2;
    const dist = 48 + Math.random() * 88;
    const distNorm = Math.min(1, (dist - 45) / 95);

    const bx = state.x + Math.cos(ang) * dist;
    const bz = state.z + Math.sin(ang) * dist;
    const groundY = world.getHeightAt(bx, bz);
    const topY = groundY + 72 + Math.random() * 25;

    const arr = boltGeo.attributes.position.array;
    for (let i = 0; i < BOLT_SEGS; i++) {
      const t = i / (BOLT_SEGS - 1);
      const jitter = i === 0 || i === BOLT_SEGS - 1 ? 0 : (1 - t * 0.4) * 5.2;
      arr[i * 3] = bx + (Math.random() - 0.5) * jitter;
      arr[i * 3 + 1] = topY * (1 - t) + groundY * t;
      arr[i * 3 + 2] = bz + (Math.random() - 0.5) * jitter;
    }
    boltGeo.attributes.position.needsUpdate = true;
    boltLine.visible = true;
    boltVisibleTimer = 0.16;

    lightningFlash = 0.95 - distNorm * 0.35;
    lightningPulseTimer = 0.11;
    lightningSecondPeak = true;

    pendingThunders.push({
      delay: 0.35 + distNorm * 1.55,
      intensity: 1.05 - distNorm * 0.45,
      distance: distNorm,
    });
  }

  function pickNextWeather() {
    const r = Math.random();
    let next = 'clear';
    if (currentType === 'clear') {
      next = r < 0.44 ? 'cloudy' : r < 0.72 ? 'fog' : 'rain';
    } else if (currentType === 'cloudy') {
      next = r < 0.34 ? 'clear' : r < 0.74 ? 'rain' : r < 0.88 ? 'fog' : r < 0.96 ? 'storm' : 'thunderstorm';
    } else if (currentType === 'fog') {
      next = r < 0.52 ? 'clear' : r < 0.84 ? 'cloudy' : 'rain';
    } else if (currentType === 'rain') {
      next = r < 0.36 ? 'cloudy' : r < 0.60 ? 'clear' : r < 0.80 ? 'storm' : r < 0.92 ? 'thunderstorm' : 'fog';
    } else if (currentType === 'storm') {
      next = r < 0.42 ? 'rain' : r < 0.68 ? 'thunderstorm' : 'cloudy';
    } else {
      next = r < 0.58 ? 'storm' : r < 0.88 ? 'rain' : 'cloudy';
    }
    setWeather(next, true);
  }

  function setWeather(type, announce = true) {
    if (!PRESETS[type]) return;
    currentType = type;
    const p = PRESETS[type];
    timer = p.minDur + Math.random() * (p.maxDur - p.minDur);

    if (type === 'thunderstorm') {
      lightningTimer = 2.5 + Math.random() * 4.5;
    } else if (type === 'storm') {
      lightningTimer = 14 + Math.random() * 14;
    }

    if (announce) {
      if (type === 'rain') showToast('Начинается дождь — слабый костёр без навеса может погаснуть');
      else if (type === 'storm') showToast('Поднялся сильный ливень и ветер! Укройся под навесом или в шалаше');
      else if (type === 'thunderstorm') showToast('Надвигается гроза! Молнии, шквальный ветер и проливной дождь');
      else if (type === 'fog') showToast('На лес опускается густой туман — следи за компасом и следами');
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

  function getTotalWind() {
    return Math.min(1, windBase + gustCurrent);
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
        const windPct = Math.round(getTotalWind() * 100);
        showToast(`Погода: ${PRESETS[currentType].label} · Ветер: ${windPct}% · Сырость: ${wet}% (2× тап — сменить)`);
      }
    });
  }

  function updateRainMesh(dt, totalWind) {
    if (rainIntensity < 0.03) {
      rainLines.visible = false;
      return;
    }
    rainLines.visible = true;
    rainMat.opacity = Math.min(0.66, rainIntensity * 0.58 + lightningFlash * 0.2);

    const activeDrops = Math.floor(DROP_COUNT * (0.35 + rainIntensity * 0.65));
    const windX = 0.8 + totalWind * 4.6;
    const windZ = 0.4 + totalWind * 2.1;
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
      posArr[baseIdx + 3] = x - windX * 0.05 * d.len;
      posArr[baseIdx + 4] = y + d.len;
      posArr[baseIdx + 5] = z - windZ * 0.05 * d.len;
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
    windBase += (target.wind - windBase) * blend;
    fogDensity += (target.fog - fogDensity) * blend;
    sunMult += (target.sunMult - sunMult) * blend;
    hemiMult += (target.hemiMult - hemiMult) * blend;
    tintMix += (target.tintMix - tintMix) * blend;
    currentTint.lerp(target.tint, blend);

    // Плотный туман в биоме «Топкое болото»
    const biome = getBiomeAt ? getBiomeAt(state.x, state.z) : null;
    const targetBiomeFog = biome && biome.id === 'swamp' ? 0.025 : 0;
    biomeFogBonus += (targetBiomeFog - biomeFogBonus) * Math.min(1, dt * 0.75);

    // Порывы ветра
    if (gustSoundCd > 0) gustSoundCd -= dt;
    gustTimer -= dt;
    if (gustTimer <= 0) {
      if (gustTarget > 0.05) {
        gustTarget = 0;
        gustTimer = 5 + Math.random() * 9;
      } else {
        const gustChance = currentType === 'thunderstorm' ? 0.85 : currentType === 'storm' ? 0.65 : currentType === 'rain' ? 0.4 : 0.22;
        if (Math.random() < gustChance) {
          gustTarget = (0.18 + Math.random() * 0.28) * (0.4 + windBase);
          gustTimer = 2.6 + Math.random() * 2.8;
          if (!isSleeping && audio && gustSoundCd <= 0 && windBase + gustTarget > 0.45) {
            audio.playSfx('gust', { intensity: Math.min(1, windBase + gustTarget) });
            gustSoundCd = 7;
          }
        } else {
          gustTimer = 4 + Math.random() * 7;
        }
      }
    }
    gustCurrent += (gustTarget - gustCurrent) * Math.min(1, dt * 1.4);
    const totalWind = getTotalWind();

    // Молнии и отложенный гром
    if (boltVisibleTimer > 0) {
      boltVisibleTimer -= dt;
      if (boltVisibleTimer <= 0) boltLine.visible = false;
    }
    if (lightningSecondPeak) {
      lightningPulseTimer -= dt;
      if (lightningPulseTimer <= 0) {
        lightningSecondPeak = false;
        lightningFlash = Math.max(lightningFlash, 0.72);
      }
    }
    if (lightningFlash > 0) {
      lightningFlash = Math.max(0, lightningFlash - dt * 2.8);
    }

    for (let i = pendingThunders.length - 1; i >= 0; i--) {
      pendingThunders[i].delay -= dt;
      if (pendingThunders[i].delay <= 0) {
        const th = pendingThunders.splice(i, 1)[0];
        if (!isSleeping && audio) {
          audio.playSfx('thunder', { intensity: th.intensity, distance: th.distance });
        }
      }
    }

    if (!isSleeping && (currentType === 'thunderstorm' || currentType === 'storm')) {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        triggerLightning();
        lightningTimer =
          currentType === 'thunderstorm'
            ? 7 + Math.random() * 11
            : 22 + Math.random() * 18;
      }
    }

    // Поверхностная влажность PBR-материалов
    const wetTarget =
      rainIntensity > 0.1
        ? Math.min(1, surfaceWetness + dt * 0.14)
        : Math.max(0, surfaceWetness - dt * 0.04);
    surfaceWetness = wetTarget;

    const m = world.materials;
    if (m) {
      m.ground.roughness = 0.92 - surfaceWetness * 0.34;
      m.rocks.granite.roughness = 0.86 - surfaceWetness * 0.36;
      m.rocks.flint.roughness = 0.7 - surfaceWetness * 0.32;
      m.rocks.limestone.roughness = 0.9 - surfaceWetness * 0.3;
      m.water.roughness = 0.16 + rainIntensity * 0.16;
    }

    updateRainMesh(dt, totalWind);
    if (isSleeping) return;

    // Влияние дождя и порывов ветра на костры (Навес от дождя защищает костёр)
    if (rainIntensity > 0.1 || totalWind > 0.45) {
      for (const f of world.campfires) {
        if (f.fuel <= 0) continue;
        const covered = isUnderCanopy(f.x, f.z);
        if (covered) {
          // Под навесом лишь минимальный перерасход в сильный ветер
          if (totalWind > 0.7) f.fuel = Math.max(0, f.fuel - dt * 0.18);
          continue;
        }

        const rainDrain = rainIntensity > 0.12 ? rainIntensity * 1.18 : 0;
        const windDrain = totalWind > 0.45 ? (totalWind - 0.45) * 1.45 : 0;
        f.fuel = Math.max(0, f.fuel - dt * (rainDrain + windDrain));

        if (rainIntensity > 0.65 && f.fuel > 0 && f.fuel < 24) {
          f.fuel = 0;
          showToast('Ливень залил открытый костёр! Построй над ним Навес от дождя');
        } else if (totalWind > 0.82 && gustCurrent > 0.12 && f.fuel > 0 && f.fuel < 30) {
          f.fuel = 0;
          showToast('Шквальный порыв ветра задул открытый костёр! Нужен Навес от дождя');
        }
      }
    }

    // Сильный ливень и ветер быстрее сжигают факел в руке
    const litTorch = getHandTorch ? getHandTorch(true) : null;
    if (litTorch && (rainIntensity > 0.7 || totalWind > 0.78)) {
      litTorch.fuel = Math.max(0.1, litTorch.fuel - dt * (0.28 + totalWind * 0.2));
    }

    // Намокание и согревание персонажа (Навес тоже защищает от дождя)
    const nearFire = world.campfires.some(
      (f) => f.fuel > 0 && Math.hypot(f.x - state.x, f.z - state.z) <= 4.5
    );
    const inShelter =
      world.interactables.some(
        (o) => o.kind === 'shelter' && Math.hypot(o.x - state.x, o.z - state.z) <= 2.3
      ) || isUnderCanopy(state.x, state.z);

    if (rainIntensity > 0.15 && !nearFire && !inShelter) {
      const torchShield = litTorch ? 0.45 : 1.0;
      const cloakShield = state.hasFurCloak ? 0.58 : 1.0;
      const stormMult = currentType === 'thunderstorm' ? 1.25 : 1.0;
      state.wetness = Math.min(
        100,
        (state.wetness || 0) + dt * rainIntensity * 4.0 * torchShield * cloakShield * stormMult
      );
      if (state.wetness >= 60 && !warnedWet) {
        warnedWet = true;
        showToast('Ты промок и мёрзнешь — силы тратятся быстрее. Укройся у костра или под навесом');
      }
    } else {
      const dryRate = nearFire ? 15 : litTorch ? 5.5 : inShelter ? 4.8 : 2.4;
      state.wetness = Math.max(0, (state.wetness || 0) - dt * dryRate);
      if (state.wetness < 25) warnedWet = false;
    }

    refreshPill();
  }

  function getAtmosphere(hour) {
    // Густая утренняя дымка с 05:00 до 07:45
    const morningMist =
      hour >= 5.0 && hour <= 7.75
        ? Math.sin(((hour - 5.0) / 2.75) * Math.PI) * 0.015
        : 0;
    const totalFog = fogDensity + morningMist + biomeFogBonus;
    const fogAmount = Math.min(1, Math.max(0, (totalFog - 0.016) / 0.044));

    return {
      sunMult: sunMult + lightningFlash * 1.45,
      hemiMult: hemiMult + lightningFlash * 1.15,
      fogDensity: totalFog,
      fogAmount,
      tintColor: currentTint,
      tintMix,
      lightningFlash,
      windStrength: getTotalWind(),
    };
  }

  refreshPill();

  return {
    update,
    getAtmosphere,
    cycleWeather,
    setWeather,
    isRaining: () => rainIntensity > 0.3,
    getRainIntensity: () => rainIntensity,
    getWindStrength: getTotalWind,
    getLightningFlash: () => lightningFlash,
    getStateName: () => PRESETS[currentType].label,
    getWeatherType: () => currentType,
  };
}