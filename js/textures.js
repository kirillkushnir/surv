import * as THREE from 'three';

function hash2(ix, iy, seed) {
  let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoiseXY(u, v, px, py, seed) {
  const x = u * px;
  const y = v * py;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % px) + px) % px;
  const iy0 = ((y0 % py) + py) % py;
  const ix1 = (ix0 + 1) % px;
  const iy1 = (iy0 + 1) % py;

  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmXY(u, v, px, py, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let cx = px;
  let cy = py;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoiseXY(u, v, cx, cy, seed + o * 37) * amp;
    norm += amp;
    amp *= 0.5;
    cx *= 2;
    cy *= 2;
  }
  return sum / norm;
}

function makeCanvasTex(canvas, isColor = true, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildNormalFromHeight(heights, size, strength = 2.4, rx = 1, ry = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hU = heights[ym * size + x];
      const hD = heights[yp * size + x];

      let dx = (hL - hR) * strength;
      let dy = (hD - hU) * strength;
      let dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      dx *= inv;
      dy *= inv;
      dz *= inv;

      const i = (y * size + x) * 4;
      d[i] = Math.round((dx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((dy * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((dz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return makeCanvasTex(canvas, false, rx, ry);
}

function createProceduralPair(size, rx, ry, normalStrength, pixelFn) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const res = pixelFn(u, v);
      const idx = y * size + x;
      heights[idx] = res.h;
      const p = idx * 4;
      d[p] = Math.max(0, Math.min(255, Math.round(res.r)));
      d[p + 1] = Math.max(0, Math.min(255, Math.round(res.g)));
      d[p + 2] = Math.max(0, Math.min(255, Math.round(res.b)));
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: makeCanvasTex(canvas, true, rx, ry),
    normalMap: buildNormalFromHeight(heights, size, normalStrength, rx, ry),
  };
}

let cachedCoreMaps = null;

function getCoreMaps() {
  if (cachedCoreMaps) return cachedCoreMaps;

  // 1. Бесшовная фактура земли, мха и травы (нейтрально-светлая под vertexColors)
  const ground = createProceduralPair(256, 40, 40, 2.2, (u, v) => {
    const macro = fbmXY(u, v, 8, 8, 3, 11);
    const grain = fbmXY(u, v, 32, 32, 2, 73);
    const moss = fbmXY(u, v, 16, 16, 2, 139);
    const h = macro * 0.55 + grain * 0.45;
    const base = 196 + h * 58;
    const mossShift = moss > 0.58 ? (moss - 0.58) * 32 : 0;
    return {
      r: base - mossShift * 0.65,
      g: base + mossShift * 0.25,
      b: base - mossShift * 0.85,
      h,
    };
  });

  // 2. Кора хвойных/лиственных с вертикальными бороздами и лёгким мхом
  const bark = createProceduralPair(128, 2, 2, 3.4, (u, v) => {
    const ridge = fbmXY(u, v, 16, 4, 3, 211);
    const fine = fbmXY(u, v, 32, 8, 2, 307);
    const moss = fbmXY(u, v, 6, 6, 2, 419);
    const h = ridge * 0.72 + fine * 0.28;
    const m = moss > 0.64 ? (moss - 0.64) * 1.6 : 0;
    const shade = 0.52 + h * 0.58;
    return {
      r: 170 * shade * (1 - m * 0.4) + 64 * m,
      g: 152 * shade * (1 - m * 0.2) + 108 * m,
      b: 134 * shade * (1 - m * 0.5) + 46 * m,
      h,
    };
  });

  // 3. Берёзовая кора с контрастными тёмными горизонтальными чечевичками
  const birch = createProceduralPair(256, 2, 2, 2.4, (u, v) => {
    const baseN = fbmXY(u, v, 8, 8, 3, 503);
    const lenticel = fbmXY(u, v, 3, 28, 2, 617);
    const fineBand = fbmXY(u, v, 6, 48, 2, 673);
    const isMark = lenticel > 0.63 ? (lenticel - 0.63) / 0.37 : 0;
    const isFine = fineBand > 0.72 ? (fineBand - 0.72) / 0.28 : 0;
    const dark = Math.min(1, isMark * 2.6 + isFine * 1.4);
    const paper = 232 + baseN * 22;
    return {
      r: paper * (1 - dark * 0.88) + 22 * dark,
      g: (paper - 3) * (1 - dark * 0.88) + 20 * dark,
      b: (paper - 10) * (1 - dark * 0.88) + 18 * dark,
      h: 0.78 - dark * 0.55 + baseN * 0.18,
    };
  });

  // 4. Листва / хвоя (нейтрально-светлая под тонировку цветом)
  const foliage = createProceduralPair(128, 3, 3, 2.5, (u, v) => {
    const cluster = fbmXY(u, v, 14, 14, 3, 733);
    const leaf = fbmXY(u, v, 28, 28, 2, 829);
    const h = cluster * 0.55 + leaf * 0.45;
    const vCol = 158 + h * 96;
    return { r: vCol * 0.96, g: vCol, b: vCol * 0.92, h };
  });

  // 5. Камень с минеральной зернистостью и трещинами
  const rock = createProceduralPair(128, 2, 2, 3.0, (u, v) => {
    const crag = fbmXY(u, v, 8, 8, 3, 941);
    const speck = tileNoiseXY(u, v, 32, 32, 1021);
    const h = crag * 0.75 + speck * 0.25;
    const c = 155 + h * 95;
    return { r: c, g: c, b: c * 0.98, h };
  });

  // 6. Древесина (волокна для инструментов, веток, брёвен)
  const wood = createProceduralPair(128, 1, 2, 1.9, (u, v) => {
    const fiber = fbmXY(u, v, 18, 4, 3, 1117);
    const ring = 0.5 + 0.5 * Math.sin((u * 12 + fiber * 2.4) * Math.PI * 2);
    const h = fiber * 0.65 + ring * 0.35;
    const c = 165 + h * 84;
    return { r: c, g: c * 0.93, b: c * 0.84, h };
  });

  // 6б. Торцевой спил пенька с годовыми кольцами и радиальными трещинками
  const woodRings = createProceduralPair(128, 1, 1, 1.4, (u, v) => {
    const dx = u - 0.5;
    const dy = v - 0.5;
    const dist = Math.hypot(dx, dy) * 2.0; // 0..1 от центра к коре
    const ang = Math.atan2(dy, dx);
    const wobble = fbmXY(u, v, 6, 6, 2, 1361) * 0.06;
    const r = dist + wobble;
    const rings = 0.5 + 0.5 * Math.sin(r * 44.0);
    const fineRings = 0.5 + 0.5 * Math.sin(r * 92.0);
    const crack = Math.abs(Math.sin(ang * 3.0 + 0.6)) < 0.035 && dist > 0.12 && dist < 0.86 ? 0.45 : 0;
    const coreDark = dist < 0.22 ? (0.22 - dist) * 0.6 : 0;
    const barkRim = dist > 0.89 ? Math.min(1, (dist - 0.89) / 0.11) : 0;
    const tone = (0.78 + rings * 0.18 + fineRings * 0.06 - coreDark - crack) * (1 - barkRim * 0.62);
    return {
      r: 224 * tone,
      g: 186 * tone,
      b: 132 * tone,
      h: 0.55 + rings * 0.25 - crack * 0.5,
    };
  });

  // 7. Карта нормалей ряби для воды
  const wSize = 128;
  const wHeights = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) {
    const v = y / wSize;
    for (let x = 0; x < wSize; x++) {
      const u = x / wSize;
      const w1 = Math.sin((u * 3 + v * 2) * Math.PI * 2) * 0.28;
      const w2 = Math.cos((u * 2 - v * 4) * Math.PI * 2) * 0.24;
      const rip = fbmXY(u, v, 10, 10, 3, 1277) * 0.6;
      wHeights[y * wSize + x] = 0.5 + w1 + w2 + rip;
    }
  }
  const waterNormal = buildNormalFromHeight(wHeights, wSize, 1.8, 5, 5);

  cachedCoreMaps = { ground, bark, birch, foliage, rock, wood, woodRings, waterNormal };
  return cachedCoreMaps;
}

export function getItemPbrMaps() {
  const m = getCoreMaps();
  return {
    wood: m.wood,
    bark: m.bark,
    birch: m.birch,
    rock: m.rock,
    foliage: m.foliage,
  };
}

export function createWorldMaterials() {
  const m = getCoreMaps();

  return {
    waterNormal: m.waterNormal,

    ground: new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: m.ground.map,
      normalMap: m.ground.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.02,
    }),

    water: new THREE.MeshStandardMaterial({
      color: 0x2d6e7d,
      normalMap: m.waterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      transparent: true,
      opacity: 0.84,
      roughness: 0.16,
      metalness: 0.12,
    }),

    bark: {
      pine: new THREE.MeshStandardMaterial({
        color: 0x6b4e39,
        map: m.bark.map,
        normalMap: m.bark.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.92,
      }),
      birch: new THREE.MeshStandardMaterial({
        color: 0xf2efe6,
        map: m.birch.map,
        normalMap: m.birch.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.84,
      }),
      apple: new THREE.MeshStandardMaterial({
        color: 0x735641,
        map: m.bark.map,
        normalMap: m.bark.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.9,
      }),
    },

    foliage: {
      pine: new THREE.MeshStandardMaterial({
        color: 0x325c3c,
        map: m.foliage.map,
        normalMap: m.foliage.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.84,
      }),
      birch: new THREE.MeshStandardMaterial({
        color: 0x749c48,
        map: m.foliage.map,
        normalMap: m.foliage.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.82,
      }),
      apple: new THREE.MeshStandardMaterial({
        color: 0x4f803f,
        map: m.foliage.map,
        normalMap: m.foliage.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.82,
      }),
    },

    bush: {
      strawberry: new THREE.MeshStandardMaterial({
        color: 0x437538,
        map: m.foliage.map,
        normalMap: m.foliage.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.84,
      }),
      wolfberry: new THREE.MeshStandardMaterial({
        color: 0x35523d,
        map: m.foliage.map,
        normalMap: m.foliage.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughness: 0.86,
      }),
    },

    berry: {
      strawberry: new THREE.MeshStandardMaterial({ color: 0xc93636, roughness: 0.42 }),
      wolfberry: new THREE.MeshStandardMaterial({ color: 0x3e2a5c, roughness: 0.36 }),
    },

    appleFruit: new THREE.MeshStandardMaterial({ color: 0xbd4235, roughness: 0.42 }),

    rocks: {
      flint: new THREE.MeshStandardMaterial({
        color: 0x45494e,
        map: m.rock.map,
        normalMap: m.rock.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 0.7,
        metalness: 0.08,
      }),
      granite: new THREE.MeshStandardMaterial({
        color: 0x8a8e8c,
        map: m.rock.map,
        normalMap: m.rock.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.86,
      }),
      limestone: new THREE.MeshStandardMaterial({
        color: 0xc2bba8,
        map: m.rock.map,
        normalMap: m.rock.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.9,
      }),
    },

    mushStem: new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78 }),
    mushCap: {
      porcini: new THREE.MeshStandardMaterial({ color: 0x82522f, roughness: 0.62 }),
      russula: new THREE.MeshStandardMaterial({ color: 0xcf8e5d, roughness: 0.58 }),
      amanita: new THREE.MeshStandardMaterial({ color: 0xcf3838, roughness: 0.5 }),
    },
    mushDot: new THREE.MeshStandardMaterial({ color: 0xf5f3ec, roughness: 0.8 }),

    woodCut: new THREE.MeshStandardMaterial({
      color: 0xf4e4c4,
      map: m.woodRings.map,
      normalMap: m.woodRings.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.84,
    }),
    woodBare: new THREE.MeshStandardMaterial({
      color: 0xc99c6b,
      map: m.wood.map,
      normalMap: m.wood.normalMap,
      roughness: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    woodNotch: new THREE.MeshStandardMaterial({
      color: 0xe6c88e,
      emissive: 0x2a1d0a,
      map: m.wood.map,
      normalMap: m.wood.normalMap,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),

    shelterPole: new THREE.MeshStandardMaterial({
      color: 0x6b4b32,
      map: m.wood.map,
      normalMap: m.wood.normalMap,
      roughness: 0.88,
    }),
    shelterRoof: new THREE.MeshStandardMaterial({
      color: 0x4f6336,
      map: m.foliage.map,
      normalMap: m.foliage.normalMap,
      roughness: 0.9,
    }),
    shelterBed: new THREE.MeshStandardMaterial({
      color: 0x7d6b47,
      map: m.foliage.map,
      roughness: 0.94,
    }),

    campfireLog: new THREE.MeshStandardMaterial({
      color: 0x523724,
      map: m.bark.map,
      normalMap: m.bark.normalMap,
      roughness: 0.94,
    }),
    flameOuter: new THREE.MeshBasicMaterial({ color: 0xf26d21 }),
    flameInner: new THREE.MeshBasicMaterial({ color: 0xffd15c }),
    smoke: new THREE.MeshStandardMaterial({
      color: 0x3d423f,
      transparent: true,
      opacity: 0.62,
      roughness: 1,
    }),

    dig: {
      loam: new THREE.MeshStandardMaterial({ color: 0x453628, map: m.ground.map, normalMap: m.ground.normalMap, roughness: 0.95 }),
      clay: new THREE.MeshStandardMaterial({ color: 0x825537, map: m.ground.map, normalMap: m.ground.normalMap, roughness: 0.88 }),
      sand: new THREE.MeshStandardMaterial({ color: 0xb39b66, map: m.ground.map, normalMap: m.ground.normalMap, roughness: 0.92 }),
      rocky: new THREE.MeshStandardMaterial({ color: 0x636660, map: m.rock.map, normalMap: m.rock.normalMap, roughness: 0.9 }),
    },
  };
}