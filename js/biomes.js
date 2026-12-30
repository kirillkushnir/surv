// === БОЛЬШОЙ МИР 1280×1280 (площадь ×4), 5 БИОМОВ, РЕКА С БРОДАМИ, ОЗЕРО И ТОЧКИ ИНТЕРЕСА ===

export const WORLD_SIZE = 1280;
export const HALF_WORLD = WORLD_SIZE / 2; // 640
export const CHUNK_SIZE = 40;
export const MIN_CHUNK = -16; // -16 * 40 = -640
export const MAX_CHUNK = 15;  // (15 + 1) * 40 = +640
export const WATER_LEVEL = -0.32;

// Единые границы доступной зоны для игрока, плота, фауны и лута
export const PLAYABLE_HALF_LIMIT = HALF_WORLD - 24; // 616 м — граница игрока и плота
export const ANIMAL_HALF_LIMIT = PLAYABLE_HALF_LIMIT - 9; // 607 м — животные и лут всегда на 9 м ближе к центру

export function clampToPlayable(x, z, margin = 0) {
  const lim = Math.max(20, PLAYABLE_HALF_LIMIT - margin);
  return {
    x: Math.max(-lim, Math.min(lim, x)),
    z: Math.max(-lim, Math.min(lim, z)),
  };
}

export function clampToAnimalBounds(x, z) {
  const lim = ANIMAL_HALF_LIMIT;
  return {
    x: Math.max(-lim, Math.min(lim, x)),
    z: Math.max(-lim, Math.min(lim, z)),
  };
}

/**
 * Если животное приближается к границе доступного мира ближе чем на warnDist (15–16 м),
 * плавно разворачивает вектор движения вдоль границы или внутрь карты, чтобы добыча не убегала за барьер.
 */
export function steerAwayFromWorldEdge(x, z, desiredAngle, warnDist = 16) {
  const lim = ANIMAL_HALF_LIMIT;
  const soft = lim - warnDist;
  const absX = Math.abs(x);
  const absZ = Math.abs(z);
  if (absX <= soft && absZ <= soft) return desiredAngle;

  let vx = Math.sin(desiredAngle);
  let vz = Math.cos(desiredAngle);

  if (absX > soft) {
    const t = Math.min(1, (absX - soft) / warnDist);
    const inwardX = -Math.sign(x);
    // Убираем составляющую, направленную наружу, и добавляем плавный разворот внутрь карты
    if (vx * inwardX < 0) vx *= 1 - t;
    vx += inwardX * (0.45 + t * 1.35);
    // Лёгкий сдвиг вдоль границы, чтобы зверь естественно уходил в сторону, а не бился в стенку
    if (Math.abs(vz) < 0.25) vz += (z >= 0 ? -0.45 : 0.45) * t;
  }

  if (absZ > soft) {
    const t = Math.min(1, (absZ - soft) / warnDist);
    const inwardZ = -Math.sign(z);
    if (vz * inwardZ < 0) vz *= 1 - t;
    vz += inwardZ * (0.45 + t * 1.35);
    if (Math.abs(vx) < 0.25) vx += (x >= 0 ? -0.45 : 0.45) * t;
  }

  if (vx * vx + vz * vz < 1e-6) {
    return Math.atan2(-x, -z);
  }
  return Math.atan2(vx, vz);
}

// === БЫСТРЫЙ ДЕТЕРМИНИРОВАННЫЙ 2D-ШУМ (без аллокаций) ===
export function hash2(ix, iz) {
  let n = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += noise2D(x * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return val / norm;
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// === ВОДНЫЕ ОБЪЕКТЫ: СТАРТОВЫЙ ПРУД, БОЛЬШОЕ ОЗЕРО, РЕКА И 2 БРОДА ===
export const PONDS = [
  { x: 16, z: 14, scale: 0.95, kind: 'pond', name: 'Лесной пруд' },
];

export const BIG_LAKE = {
  x: -138,
  z: -118,
  rx: 58,
  rz: 46,
  name: 'Большое озеро',
};

export const FORDS = [
  { id: 'ford_central', z: -22, halfLen: 9.5, name: 'Каменный брод' },
  { id: 'ford_south', z: 152, halfLen: 10.5, name: 'Южный брод' },
];

export function getRiverCenterX(z) {
  return 68 + Math.sin(z * 0.0095) * 44 + Math.cos(z * 0.021 + 0.7) * 14;
}

export function getRiverSlope(z) {
  return Math.cos(z * 0.0095) * (44 * 0.0095) - Math.sin(z * 0.021 + 0.7) * (14 * 0.021);
}

export function getRiverHalfWidth(z) {
  return 10.2 + Math.sin(z * 0.017) * 2.1;
}

export function getFordStrength(x, z) {
  const rx = getRiverCenterX(z);
  const rw = getRiverHalfWidth(z);
  if (Math.abs(x - rx) > rw + 10) return 0;

  let best = 0;
  for (let i = 0; i < FORDS.length; i++) {
    const f = FORDS[i];
    const dz = Math.abs(z - f.z);
    if (dz < f.halfLen + 4) {
      const s = 1 - smoothstep(f.halfLen * 0.45, f.halfLen + 3.5, dz);
      if (s > best) best = s;
    }
  }
  return best;
}

export function isFordAt(x, z) {
  const rx = getRiverCenterX(z);
  const rw = getRiverHalfWidth(z);
  const slope = getRiverSlope(z);
  const perpDist = Math.abs(x - rx) / Math.hypot(1, slope);
  return perpDist <= rw + 2.0 && getFordStrength(x, z) > 0.35;
}

function starterPondFactor(x, z) {
  const p = PONDS[0];
  const dx = (x - p.x) / p.scale;
  const dz = (z - p.z) / p.scale;
  const angle = Math.atan2(dz, dx);
  const wobble = Math.sin(angle * 3) * 1.35 + Math.cos(angle * 2) * 1.05;
  return Math.hypot(dx, dz) + wobble;
}

function bigLakeFactor(x, z) {
  const dx = x - BIG_LAKE.x;
  const dz = z - BIG_LAKE.z;
  // Быстрый ранний выход для удалённых точек
  if (Math.abs(dx) > 105 || Math.abs(dz) > 95) return 999;

  const angle = Math.atan2(dz, dx);
  const wobble =
    1 +
    Math.sin(angle * 3 + 0.5) * 0.14 +
    Math.cos(angle * 5 - 0.8) * 0.075 +
    Math.sin(angle * 2 + 1.2) * 0.09;

  const effR = Math.hypot(dx / (BIG_LAKE.rx * wobble), dz / (BIG_LAKE.rz * wobble));
  const distFromShore = (effR - 1.0) * 52; // метры: <0 в воде, >0 на суше
  return Math.max(0, 8.4 + distFromShore * 0.56);
}

function riverRawFactor(x, z) {
  const rx = getRiverCenterX(z);
  const dx = Math.abs(x - rx);
  if (dx > 46) return 999;

  const slope = getRiverSlope(z);
  const perpDist = dx / Math.hypot(1, slope);
  const rw = getRiverHalfWidth(z);
  const distFromShore = perpDist - rw;
  return Math.max(0, 8.4 + distFromShore * 0.58);
}

/**
 * Единая метрика близости к воде (совместима со всеми модулями v1.3.2):
 *  < 7.2  — глубокая непроходимая вода
 *  7.2..8.5 — мелководье / брод (проходимо!)
 *  8.5..11.2 — песчано-галечный берег
 *  > 11.2 — суша
 */
export function getPondFactor(x, z) {
  const pf = starterPondFactor(x, z);
  const lf = bigLakeFactor(x, z);
  let rf = riverRawFactor(x, z);

  // В зоне брода дно приподнято — можно перейти реку вброд
  if (rf < 8.4) {
    const ford = getFordStrength(x, z);
    if (ford > 0.2) {
      const fordFloor = 7.45 + ford * 0.65;
      rf = Math.max(rf, fordFloor);
    }
  }
  return Math.min(pf, lf, rf);
}

export function getWaterFlowAt(x, z) {
  const rf = riverRawFactor(x, z);
  if (rf < 10.5) {
    const slope = getRiverSlope(z);
    const len = Math.hypot(slope, 1);
    const strength = 1 - smoothstep(6.5, 10.5, rf);
    return { vx: (slope / len) * strength, vz: (1 / len) * strength };
  }
  return { vx: 0, vz: 0 };
}

/**
 * Возвращает ближайшую точку в воде для рыбалки (совместимо с fishing.js).
 */
export function getNearestPondCenter(x, z) {
  const pf = starterPondFactor(x, z);
  const lf = bigLakeFactor(x, z);
  const rf = riverRawFactor(x, z);

  if (rf <= pf && rf <= lf) {
    return { x: getRiverCenterX(z), z, scale: 1.0, kind: 'river' };
  }
  if (lf <= pf) {
    // Нацеливаемся на точку в 10 м от берега вглубь озера, а не в центр за 60 м
    const dx = BIG_LAKE.x - x;
    const dz = BIG_LAKE.z - z;
    const d = Math.hypot(dx, dz) || 1;
    const step = Math.min(d, 14);
    return {
      x: x + (dx / d) * step,
      z: z + (dz / d) * step,
      scale: 1.4,
      kind: 'lake',
    };
  }
  return PONDS[0];
}

// === 5 БИОМОВ ===
export const BIOMES = {
  birch_grove: {
    id: 'birch_grove',
    name: 'Берёзовая роща',
    shortName: 'Роща',
    mapColor: [92, 132, 68],
    fadedColor: [68, 86, 58],
    treeTarget: 7,
    rockTarget: 2,
    bushTarget: 3,
    mushTarget: 2,
    treeWeights: [
      ['birch', 0.60],
      ['apple', 0.24],
      ['pine', 0.16],
    ],
    rockWeights: [
      ['granite', 0.45],
      ['flint', 0.35],
      ['limestone', 0.20],
    ],
    bushWeights: [
      ['strawberry', 0.78],
      ['wolfberry', 0.22],
    ],
    mushWeights: [
      ['porcini', 0.45],
      ['russula', 0.45],
      ['amanita', 0.10],
    ],
  },
  taiga: {
    id: 'taiga',
    name: 'Хвойная тайга',
    shortName: 'Тайга',
    mapColor: [48, 84, 52],
    fadedColor: [44, 62, 48],
    treeTarget: 10,
    rockTarget: 3,
    bushTarget: 2,
    mushTarget: 4,
    treeWeights: [
      ['pine', 0.84],
      ['birch', 0.12],
      ['apple', 0.04],
    ],
    rockWeights: [
      ['granite', 0.55],
      ['flint', 0.30],
      ['limestone', 0.15],
    ],
    bushWeights: [
      ['strawberry', 0.45],
      ['wolfberry', 0.55],
    ],
    mushWeights: [
      ['porcini', 0.42],
      ['russula', 0.33],
      ['amanita', 0.25],
    ],
  },
  rocky_hills: {
    id: 'rocky_hills',
    name: 'Каменистые холмы',
    shortName: 'Холмы',
    mapColor: [116, 118, 108],
    fadedColor: [84, 86, 80],
    treeTarget: 4,
    rockTarget: 8,
    bushTarget: 1,
    mushTarget: 1,
    treeWeights: [
      ['pine', 0.75],
      ['birch', 0.20],
      ['apple', 0.05],
    ],
    rockWeights: [
      ['flint', 0.42],
      ['granite', 0.38],
      ['limestone', 0.20],
    ],
    bushWeights: [
      ['strawberry', 0.40],
      ['wolfberry', 0.60],
    ],
    mushWeights: [
      ['russula', 0.55],
      ['porcini', 0.30],
      ['amanita', 0.15],
    ],
  },
  swamp: {
    id: 'swamp',
    name: 'Топкое болото',
    shortName: 'Болото',
    mapColor: [74, 88, 54],
    fadedColor: [56, 64, 48],
    treeTarget: 5,
    rockTarget: 1,
    bushTarget: 3,
    mushTarget: 4,
    treeWeights: [
      ['birch', 0.52],
      ['pine', 0.48],
    ],
    rockWeights: [
      ['limestone', 0.55],
      ['flint', 0.30],
      ['granite', 0.15],
    ],
    bushWeights: [
      ['wolfberry', 0.76],
      ['strawberry', 0.24],
    ],
    mushWeights: [
      ['amanita', 0.52],
      ['russula', 0.36],
      ['porcini', 0.12],
    ],
  },
  river_lake: {
    id: 'river_lake',
    name: 'Речная долина',
    shortName: 'Берег',
    mapColor: [148, 138, 96],
    fadedColor: [98, 94, 76],
    treeTarget: 4,
    rockTarget: 4,
    bushTarget: 2,
    mushTarget: 1,
    treeWeights: [
      ['birch', 0.58],
      ['apple', 0.22],
      ['pine', 0.20],
    ],
    rockWeights: [
      ['flint', 0.48],
      ['granite', 0.32],
      ['limestone', 0.20],
    ],
    bushWeights: [
      ['strawberry', 0.65],
      ['wolfberry', 0.35],
    ],
    mushWeights: [
      ['russula', 0.50],
      ['porcini', 0.35],
      ['amanita', 0.15],
    ],
  },
};

/**
 * Плавные веса 4 сухопутных биомов (сумма = 1) для бесшовных границ рельефа и цвета.
 */
export function getLandBiomeWeights(x, z) {
  // Органичное искривление координат, чтобы границы биомов не были прямыми
  const wx = x + (fbm2D(x * 0.0055 + 3.1, z * 0.0055 - 1.7, 2) - 0.5) * 90;
  const wz = z + (fbm2D(x * 0.0055 - 7.4, z * 0.0055 + 4.9, 2) - 0.5) * 90;

  const macroA = fbm2D(wx * 0.0038 + 11.2, wz * 0.0038 + 5.6, 2);
  const macroB = fbm2D(wx * 0.0041 - 8.3, wz * 0.0041 + 17.1, 2);

  // Базовые притяжения к регионам карты (чтобы все 5 биомов гарантированно присутствовали)
  const spawnCalm = 1 - smoothstep(28, 88, Math.hypot(x, z));

  // Берёзовая роща: центр вокруг старта + солнечные поляны
  let wBirch = 0.25 + spawnCalm * 1.9 + smoothstep(0.45, 0.72, macroA) * 0.65;

  // Хвойная тайга: север и северо-восток
  let wTaiga =
    0.18 +
    smoothstep(-20, -140, wz) * 1.15 +
    smoothstep(70, 210, wx) * 0.95 +
    smoothstep(0.50, 0.78, 1 - macroA) * 0.55;

  // Каменистые холмы: запад и юго-запад
  let wRocky =
    0.05 +
    smoothstep(-45, -185, wx) * 1.45 +
    smoothstep(0.56, 0.80, macroB) * 0.75;

  // Топкое болото: юг и юго-восток
  let wSwamp =
    0.02 +
    smoothstep(65, 185, wz) * 1.45 +
    smoothstep(10, 140, wx) * smoothstep(40, 150, wz) * 0.65;

  // Не даём холмам и болоту лезть прямо на стартовую поляну
  wRocky *= 1 - spawnCalm * 0.92;
  wSwamp *= 1 - spawnCalm * 0.96;

  const sum = wBirch + wTaiga + wRocky + wSwamp || 1;
  return {
    birch_grove: wBirch / sum,
    taiga: wTaiga / sum,
    rocky_hills: wRocky / sum,
    swamp: wSwamp / sum,
  };
}

export function getBiomeAt(x, z) {
  const wf = getPondFactor(x, z);
  const land = getLandBiomeWeights(x, z);

  // Береговая зона реки и большого озера
  if (wf < 12.2 && (riverRawFactor(x, z) < 12.2 || bigLakeFactor(x, z) < 12.2)) {
    return {
      ...BIOMES.river_lake,
      weights: land,
      waterFactor: wf,
      isFord: isFordAt(x, z),
    };
  }

  let bestId = 'birch_grove';
  let bestW = land.birch_grove;
  if (land.taiga > bestW) { bestId = 'taiga'; bestW = land.taiga; }
  if (land.rocky_hills > bestW) { bestId = 'rocky_hills'; bestW = land.rocky_hills; }
  if (land.swamp > bestW) { bestId = 'swamp'; bestW = land.swamp; }

  return {
    ...BIOMES[bestId],
    weights: land,
    waterFactor: wf,
    isFord: false,
  };
}

// === РЕЛЬЕФ И НОРМАЛИ ===
export function getHeightAt(x, z) {
  const w = getLandBiomeWeights(x, z);

  const gentle =
    Math.sin(x * 0.036) * Math.cos(z * 0.036) * 0.85 +
    (fbm2D(x * 0.024 + 4.2, z * 0.024 - 2.1, 2) - 0.5) * 1.1;

  // Сухопутные биомы не проваливаются ниже WATER_LEVEL (-0.32)
  const taigaH = Math.max(
    0.28,
    1.65 +
      gentle * 1.05 +
      (fbm2D(x * 0.015 - 9.1, z * 0.015 + 6.4, 3) - 0.5) * 2.6
  );

  const birchH = Math.max(0.24, 0.95 + gentle * 0.65);

  const ridge = Math.abs(fbm2D(x * 0.014 + 2.7, z * 0.014 + 8.3, 3) - 0.5) * 2;
  const rockyH = Math.max(1.2, 2.3 + (1 - ridge) * 5.6 + gentle * 0.8);

  // Только в болоте допустимы мелкие лужи чуть ниже уровня воды
  const bogNoise = fbm2D(x * 0.055 - 3.3, z * 0.055 + 1.9, 2);
  const swampH = -0.44 + bogNoise * 0.98;

  let h =
    birchH * w.birch_grove +
    taigaH * w.taiga +
    rockyH * w.rocky_hills +
    swampH * w.swamp;

  // Ровная стартовая поляна вокруг (0, 0)
  const spawnFlat = 1 - smoothstep(5, 16, Math.hypot(x, z));
  h = h * (1 - spawnFlat * 0.65) + 0.55 * (spawnFlat * 0.65);

  // Сухая приподнятая площадка под сухопутными POI (руины, лагеря, гроты, стволы)
  if (typeof POIS !== 'undefined') {
    for (let i = 0; i < POIS.length; i++) {
      const p = POIS[i];
      if (p.type === 'ford') continue;
      const dx = x - p.x;
      const dz = z - p.z;
      const rOuter = p.radius + 6;
      if (Math.abs(dx) > rOuter || Math.abs(dz) > rOuter) continue;
      const d = Math.hypot(dx, dz);
      if (d < rOuter) {
        const flat = 1 - smoothstep(p.radius * 0.55, rOuter, d);
        const dryY = Math.max(h, WATER_LEVEL + 0.72);
        h = h * (1 - flat) + dryY * flat;
      }
    }
  }

  // Вырезаем русло реки, чашу большого озера и стартового пруда
  const rawWater = Math.min(starterPondFactor(x, z), bigLakeFactor(x, z), riverRawFactor(x, z));
  if (rawWater < 14.5) {
    const bankBlend = smoothstep(7.2, 14.5, rawWater);
    let bedY = WATER_LEVEL - 0.1;

    if (rawWater < 9.5) {
      const depth = (1 - rawWater / 9.5) * 1.65;
      bedY = WATER_LEVEL - 0.05 - depth;
    } else {
      bedY = WATER_LEVEL + ((rawWater - 9.5) / 5.0) * 0.65;
    }

    // Приподнимаем дно на каменных бродах (по щиколотку в воде)
    const ford = getFordStrength(x, z);
    if (ford > 0.05 && riverRawFactor(x, z) < 12.0) {
      const fordY = WATER_LEVEL - 0.11 + Math.sin(x * 0.9 + z * 0.7) * 0.04;
      bedY = bedY * (1 - ford) + Math.max(bedY, fordY) * ford;
    }

    h = bedY * (1 - bankBlend) + h * bankBlend;
  }

  return h;
}

/**
 * Аналитическая нормаль по конечным разностям — убирает швы между чанками 40×40.
 */
export function getNormalAt(x, z, out = { x: 0, y: 1, z: 0 }) {
  const eps = 0.6;
  const hL = getHeightAt(x - eps, z);
  const hR = getHeightAt(x + eps, z);
  const hD = getHeightAt(x, z - eps);
  const hU = getHeightAt(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const inv = 1 / Math.hypot(nx, ny, nz);
  out.x = nx * inv;
  out.y = ny * inv;
  out.z = nz * inv;
  return out;
}

export function getSoilAt(x, z) {
  if (isFordAt(x, z)) return { id: 'rocky', subId: 'ford', name: 'Каменистый брод' };

  const wf = getPondFactor(x, z);
  if (wf < 7.2) return { id: 'water', name: 'Вода' };
  if (wf < 11.2) return { id: 'sand', name: 'Песчаный берег' };

  const biome = getBiomeAt(x, z);
  const h = getHeightAt(x, z);

  if (biome.id === 'swamp') {
    if (h < WATER_LEVEL + 0.04) return { id: 'clay', subId: 'bog', name: 'Болотная топь' };
    return { id: 'clay', subId: 'peat', name: 'Торфяник' };
  }

  if (biome.id === 'rocky_hills') {
    const n = fbm2D(x * 0.05 + 1.1, z * 0.05 - 2.3, 2);
    if (h > 2.4 || n > 0.42) return { id: 'rocky', name: 'Каменистый склон' };
  }

  const clayNoise = Math.sin(x * 0.045 + 1.5) * Math.sin(z * 0.045 - 0.8);
  if (clayNoise > 0.46) return { id: 'clay', name: 'Глинистая почва' };

  const rockNoise = Math.cos(x * 0.042 - 2.1) * Math.cos(z * 0.040 + 1.4);
  if (rockNoise > 0.50) return { id: 'rocky', name: 'Каменистый грунт' };

  if (biome.id === 'taiga') return { id: 'loam', subId: 'moss', name: 'Хвойная подстилка' };
  return { id: 'loam', name: 'Чернозём' };
}

/**
 * Быстрая проверка, нужна ли чанку (cx, cz) водная плоскость.
 */
export function chunkHasWater(cx, cz) {
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  const step = CHUNK_SIZE / 4;
  for (let iz = 0; iz <= 4; iz++) {
    const z = z0 + iz * step;
    for (let ix = 0; ix <= 4; ix++) {
      const x = x0 + ix * step;
      if (getHeightAt(x, z) < WATER_LEVEL + 0.12) return true;
    }
  }
  return false;
}

// === ТОЧКИ ИНТЕРЕСА (POI): РУИНЫ, ГРОТЫ, ПОВАЛЕННЫЕ СТВОЛЫ, СТАРЫЙ ЛАГЕРЬ, БРОДЫ ===
function buildPoiList() {
  const raw = [
    // Старые лагеря
    {
      id: 'poi_old_camp_1',
      type: 'old_camp',
      name: 'Заброшенный лагерь',
      desc: 'Старое кострище и сгнивший навес — среди вещей можно найти припасы',
      x: -54,
      z: 36,
      radius: 7.5,
      rotY: 0.7,
      loot: [
        { item: 'Кремень', qty: 2 },
        { item: 'Хорошая береста', qty: 2 },
        { item: 'Ветка', qty: 3 },
      ],
    },
    {
      id: 'poi_old_camp_2',
      type: 'old_camp',
      name: 'Стоянка охотника',
      desc: 'Давняя таёжная стоянка — у костра осталась связка припасов',
      x: 158,
      z: -112,
      radius: 7.5,
      rotY: 2.3,
      loot: [
        { item: 'Стрела', qty: 4 },
        { item: 'Древесный уголь', qty: 3 },
        { item: 'Кремень', qty: 2 },
      ],
    },
    // Каменные руины
    {
      id: 'poi_ruins_1',
      type: 'ruins',
      name: 'Заросшие руины',
      desc: 'Обветшалые каменные стены, поросшие мхом',
      x: -62,
      z: -168,
      radius: 9.0,
      rotY: 0.35,
      loot: [
        { item: 'Гранит', qty: 3 },
        { item: 'Кремень', qty: 2 },
        { item: 'Белый гриб', qty: 2 },
      ],
    },
    {
      id: 'poi_ruins_2',
      type: 'ruins',
      name: 'Руины сторожки',
      desc: 'Остатки древней кладки на границе болота и рощи',
      x: 145,
      z: 108,
      radius: 9.0,
      rotY: 1.9,
      loot: [
        { item: 'Кремень', qty: 3 },
        { item: 'Острый скол камня', qty: 2 },
      ],
    },
    // Гроты в каменистых холмах
    {
      id: 'poi_grotto_1',
      type: 'grotto',
      name: 'Скальный грот',
      desc: 'Глубокий каменный козырёк в холме — внутри много кремня и сухого мха',
      x: -178,
      z: 42,
      radius: 8.5,
      rotY: 1.1,
      loot: [
        { item: 'Кремень', qty: 4 },
        { item: 'Гранит', qty: 2 },
        { item: 'Древесный уголь', qty: 2 },
      ],
    },
    {
      id: 'poi_grotto_2',
      type: 'grotto',
      name: 'Медвежий грот',
      desc: 'Холодная расщелина под утёсом — пахнет сыростью и камнем',
      x: -210,
      z: 158,
      radius: 8.5,
      rotY: -0.6,
      loot: [
        { item: 'Острый скол камня', qty: 3 },
        { item: 'Кремень', qty: 3 },
      ],
    },
    // Поваленные гигантские стволы
    {
      id: 'poi_log_1',
      type: 'fallen_log',
      name: 'Поваленный великан',
      desc: 'Огромный замшелый ствол — под корой полно личинок и сухой древесины',
      x: 112,
      z: -28,
      radius: 5.5,
      rotY: 0.45,
      loot: [
        { item: 'Дрова', qty: 3 },
        { item: 'Личинка', qty: 3 },
        { item: 'Хорошая кора', qty: 2 },
      ],
    },
    {
      id: 'poi_log_2',
      type: 'fallen_log',
      name: 'Трухлявый ствол',
      desc: 'Старая поваленная сосна, обросшая грибами',
      x: -18,
      z: -98,
      radius: 5.5,
      rotY: 1.8,
      loot: [
        { item: 'Дрова', qty: 2 },
        { item: 'Белый гриб', qty: 2 },
        { item: 'Личинка', qty: 2 },
      ],
    },
    {
      id: 'poi_log_3',
      type: 'fallen_log',
      name: 'Болотный валежник',
      desc: 'Упавший ствол на кочке среди топи',
      x: 24,
      z: 144,
      radius: 5.5,
      rotY: -0.9,
      loot: [
        { item: 'Хорошая кора', qty: 3 },
        { item: 'Личинка', qty: 3 },
        { item: 'Ветка', qty: 3 },
      ],
    },
    {
      id: 'poi_log_4',
      type: 'fallen_log',
      name: 'Буреломный ствол',
      desc: 'Вывороченный с корнем ствол в глухой тайге',
      x: 205,
      z: -195,
      radius: 5.5,
      rotY: 2.6,
      loot: [
        { item: 'Дрова', qty: 4 },
        { item: 'Сосновая шишка', qty: 3 },
      ],
    },
    // Речные броды как ориентиры
    ...FORDS.map((f) => ({
      id: `poi_${f.id}`,
      type: 'ford',
      name: f.name,
      desc: 'Мелкое каменистое место — здесь можно перейти реку пешком',
      x: Math.round(getRiverCenterX(f.z)),
      z: f.z,
      radius: 10.0,
      rotY: 0,
      loot: null,
    })),
  ];

  return raw.map((p) => {
    const cx = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, Math.floor(p.x / CHUNK_SIZE)));
    const cz = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, Math.floor(p.z / CHUNK_SIZE)));
    return { ...p, chunkX: cx, chunkZ: cz };
  });
}

export const POIS = buildPoiList();

export function getPoisInChunk(cx, cz) {
  return POIS.filter((p) => p.chunkX === cx && p.chunkZ === cz);
}

export function isNearPoi(x, z, extraPad = 1.5) {
  for (let i = 0; i < POIS.length; i++) {
    const p = POIS[i];
    const r = p.radius + extraPad;
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}