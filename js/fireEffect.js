import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';

/**
 * Единый модуль живого огня для костров, факельных стоек и ручных факелов.
 * Переиспользует общие процедурные CanvasTexture (мягкое пламя, угли, круглые искры, дым)
 * и объединённые геометрии (минимум draw calls, 0 квадратных частиц).
 */

let sharedCache = null;

function mergeNonIndexed(geos) {
  const prepared = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    return ni;
  });
  const merged = mergeGeometries(prepared, false);
  for (const p of prepared) p.dispose();
  return merged;
}

function createSoftFlameTexture(size = 128) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const cx = size * 0.5;

  ctx.save();
  const outerGrad = ctx.createRadialGradient(cx, size * 0.70, size * 0.04, cx, size * 0.58, size * 0.46);
  outerGrad.addColorStop(0.0, 'rgba(255, 250, 210, 0.98)');
  outerGrad.addColorStop(0.24, 'rgba(255, 198, 72, 0.92)');
  outerGrad.addColorStop(0.55, 'rgba(246, 102, 22, 0.58)');
  outerGrad.addColorStop(0.82, 'rgba(195, 42, 8, 0.16)');
  outerGrad.addColorStop(1.0, 'rgba(140, 20, 0, 0.0)');
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.06);
  ctx.bezierCurveTo(cx + size * 0.34, size * 0.34, cx + size * 0.44, size * 0.80, cx, size * 0.94);
  ctx.bezierCurveTo(cx - size * 0.44, size * 0.80, cx - size * 0.34, size * 0.34, cx, size * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  const coreGrad = ctx.createRadialGradient(cx, size * 0.76, 1, cx, size * 0.72, size * 0.26);
  coreGrad.addColorStop(0.0, 'rgba(255, 255, 242, 1.0)');
  coreGrad.addColorStop(0.45, 'rgba(255, 234, 150, 0.82)');
  coreGrad.addColorStop(1.0, 'rgba(255, 160, 40, 0.0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.ellipse(cx, size * 0.73, size * 0.20, size * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  const tongueGrad = ctx.createRadialGradient(
    cx - size * 0.08,
    size * 0.54,
    1,
    cx - size * 0.05,
    size * 0.50,
    size * 0.22
  );
  tongueGrad.addColorStop(0.0, 'rgba(255, 210, 95, 0.65)');
  tongueGrad.addColorStop(0.55, 'rgba(245, 105, 22, 0.26)');
  tongueGrad.addColorStop(1.0, 'rgba(200, 40, 5, 0.0)');
  ctx.fillStyle = tongueGrad;
  ctx.beginPath();
  ctx.ellipse(cx - size * 0.04, size * 0.50, size * 0.14, size * 0.26, -0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.globalCompositeOperation = 'destination-in';
  const maskGrad = ctx.createRadialGradient(cx, size * 0.56, size * 0.10, cx, size * 0.52, size * 0.48);
  maskGrad.addColorStop(0.0, 'rgba(255,255,255,1)');
  maskGrad.addColorStop(0.72, 'rgba(255,255,255,0.85)');
  maskGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = maskGrad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEmberBedTexture(size = 128) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const base = ctx.createRadialGradient(half, half, 2, half, half, half * 0.94);
  base.addColorStop(0.0, 'rgba(255, 196, 86, 0.95)');
  base.addColorStop(0.32, 'rgba(245, 96, 20, 0.78)');
  base.addColorStop(0.68, 'rgba(145, 28, 8, 0.36)');
  base.addColorStop(1.0, 'rgba(50, 8, 0, 0.0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 14; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 14) * half * 0.56;
    const gx = half + Math.cos(a) * r;
    const gy = half + Math.sin(a) * r;
    const cr = 3 + (i % 4) * 1.6;
    const cg = ctx.createRadialGradient(gx, gy, 0.5, gx, gy, cr);
    cg.addColorStop(0.0, 'rgba(255, 240, 175, 0.85)');
    cg.addColorStop(0.6, 'rgba(255, 118, 28, 0.35)');
    cg.addColorStop(1.0, 'rgba(255, 60, 10, 0.0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(gx, gy, cr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftSparkTexture(size = 64) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0.5, half, half, half);
  g.addColorStop(0.0, 'rgba(255, 252, 226, 1.0)');
  g.addColorStop(0.32, 'rgba(255, 186, 64, 0.90)');
  g.addColorStop(0.65, 'rgba(245, 92, 18, 0.32)');
  g.addColorStop(1.0, 'rgba(200, 32, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftSmokeTexture(size = 128) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const blobs = [
    [0, 0, 0.44, 0.55],
    [-0.14, 0.06, 0.30, 0.38],
    [0.15, -0.05, 0.28, 0.34],
    [0.04, 0.14, 0.26, 0.32],
  ];
  for (const [ox, oy, rad, alpha] of blobs) {
    const bx = half + ox * size;
    const by = half + oy * size;
    const br = rad * size;
    const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
    g.addColorStop(0.0, `rgba(195, 200, 198, ${alpha})`);
    g.addColorStop(0.55, `rgba(145, 152, 150, ${(alpha * 0.45).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(110, 118, 116, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCrossedFlameGeo(width, height, yBase, planesCount, rotOffset = 0, tintHex = 0xffffff) {
  const col = new THREE.Color(tintHex);
  const parts = [];
  for (let i = 0; i < planesCount; i++) {
    const p = new THREE.PlaneGeometry(width, height);
    p.translate(0, yBase, 0);
    p.rotateY((i / planesCount) * Math.PI + rotOffset);
    const count = p.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let k = 0; k < count; k++) {
      colors[k * 3] = col.r;
      colors[k * 3 + 1] = col.g;
      colors[k * 3 + 2] = col.b;
    }
    p.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(p);
  }
  return mergeNonIndexed(parts);
}

function getSharedFlameResources() {
  if (sharedCache) return sharedCache;

  const flameTex = createSoftFlameTexture(128);
  const emberTex = createEmberBedTexture(128);
  const sparkTex = createSoftSparkTexture(64);
  const smokeTex = createSoftSmokeTexture(128);

  // Объединяем внешние языки и яркое ядро в 1 единую геометрию с vertexColors (1 draw call вместо 2 на каждый огонь)
  const outerGeo = buildCrossedFlameGeo(0.64, 0.84, 0.38, 3, 0, 0xffb86c);
  const innerGeo = buildCrossedFlameGeo(0.38, 0.54, 0.24, 2, Math.PI / 6, 0xfff5cc);
  const flameCombinedGeo = mergeNonIndexed([outerGeo, innerGeo]);
  const emberBedGeo = new THREE.PlaneGeometry(0.76, 0.76);
  emberBedGeo.rotateX(-Math.PI / 2);

  const flameCombinedMat = new THREE.MeshBasicMaterial({
    map: flameTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const emberBedMat = new THREE.MeshBasicMaterial({
    map: emberTex,
    color: 0xff9a3c,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  sharedCache = {
    flameTex,
    emberTex,
    sparkTex,
    smokeTex,
    flameCombinedGeo,
    emberBedGeo,
    flameCombinedMat,
    emberBedMat,
  };
  return sharedCache;
}

/**
 * Создаёт единый мягкий объёмный огонь (объединённые пересекающиеся плоскости + ядро в 1 draw call,
 * опционально угли, круглые мягкие искорки, клубы дыма и PointLight без теней).
 *
 * @param {object} [opts]
 * @param {number} [opts.scale=1.0]         Общий масштаб пламени (1.0 костёр, 0.44 стойка, 0.32 ручной факел)
 * @param {number} [opts.intensity=4.2]     Базовая яркость PointLight
 * @param {boolean} [opts.withSmoke=false]  Мягкие полупрозрачные клубы дыма
 * @param {boolean} [opts.withEmbers=false] Светящийся круг углей в основании (для костра)
 * @param {boolean} [opts.withSparks=true]  Мелкие круглые живые искорки (THREE.Points)
 * @param {boolean} [opts.withLight=true]   Точечный свет огня
 * @param {number} [opts.lightDistance=15]  Дальность освещения PointLight
 * @param {number} [opts.lightDecay=1.6]    Затухание PointLight
 * @param {number} [opts.lightY=0.65]       Высота PointLight внутри эффекта (до scale)
 */
export function createFlameEffect({
  scale = 1.0,
  intensity = 4.2,
  withSmoke = false,
  withEmbers = false,
  withSparks = true,
  withLight = true,
  lightDistance = 15,
  lightDecay = 1.6,
  lightY = 0.65,
} = {}) {
  const res = getSharedFlameResources();
  const group = new THREE.Group();
  group.name = 'unified_flame_effect';

  const NO_RAYCAST = () => {};
  const disableRay = (obj) => {
    if (!obj) return;
    obj.raycast = NO_RAYCAST;
    obj.userData.noRaycast = true;
  };

  let emberBed = null;
  if (withEmbers) {
    emberBed = new THREE.Mesh(res.emberBedGeo, res.emberBedMat);
    emberBed.position.y = 0.015;
    emberBed.scale.setScalar(scale);
    disableRay(emberBed);
    group.add(emberBed);
  }

  const flameOuter = new THREE.Mesh(res.flameCombinedGeo, res.flameCombinedMat);
  flameOuter.position.y = 0.015 * scale;
  flameOuter.scale.setScalar(scale);
  flameOuter.renderOrder = 3;
  disableRay(flameOuter);
  group.add(flameOuter);

  // Мелкие живые круглые искорки (1 draw call, без жёлтых квадратов)
  let sparkPoints = null;
  let sparkPos = null;
  let sparkSeeds = null;
  const sparkCount = withSparks ? (scale >= 0.7 ? 7 : 5) : 0;
  if (sparkCount > 0) {
    sparkPos = new Float32Array(sparkCount * 3);
    sparkSeeds = new Float32Array(sparkCount * 4);
    for (let i = 0; i < sparkCount; i++) {
      sparkSeeds[i * 4] = (i / sparkCount) + Math.random() * 0.15; // phase 0..1
      sparkSeeds[i * 4 + 1] = 0.55 + Math.random() * 0.55; // speed
      sparkSeeds[i * 4 + 2] = Math.random() * Math.PI * 2; // angle
      sparkSeeds[i * 4 + 3] = 0.06 + Math.random() * 0.14; // radial spread
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      map: res.sparkTex,
      color: 0xffd27a,
      size: Math.max(0.055, 0.11 * scale),
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    sparkPoints = new THREE.Points(sparkGeo, sparkMat);
    sparkPoints.frustumCulled = false;
    sparkPoints.renderOrder = 5;
    disableRay(sparkPoints);
    group.add(sparkPoints);
  }

  const smokePuffs = [];
  let smokePoints = null;
  let smokePos = null;
  let smokeColors = null;
  const SMOKE_COUNT = 12;
  const smokePhases = [];
  if (withSmoke) {
    const smokeGeo = new THREE.BufferGeometry();
    smokePos = new Float32Array(SMOKE_COUNT * 3);
    smokeColors = new Float32Array(SMOKE_COUNT * 3);
    for (let i = 0; i < SMOKE_COUNT; i++) {
      smokePhases.push(i / SMOKE_COUNT);
      smokeColors[i * 3] = 0.72;
      smokeColors[i * 3 + 1] = 0.76;
      smokeColors[i * 3 + 2] = 0.78;
    }
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
    smokeGeo.setAttribute('color', new THREE.BufferAttribute(smokeColors, 3));
    const smokeMat = new THREE.PointsMaterial({
      map: res.smokeTex,
      vertexColors: true,
      size: 2.35 * scale,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    smokePoints = new THREE.Points(smokeGeo, smokeMat);
    smokePoints.frustumCulled = false;
    disableRay(smokePoints);
    group.add(smokePoints);
  }

  let light = null;
  if (withLight) {
    light = new THREE.PointLight(0xff8f3d, intensity, lightDistance, lightDecay);
    light.castShadow = false;
    light.position.y = lightY * scale;
    group.add(light);
  }

  const basePhase = Math.random() * 62.8;

  function setVisible(on) {
    flameOuter.visible = on;
    if (emberBed) emberBed.visible = on;
    if (sparkPoints) sparkPoints.visible = on;
    if (smokePoints) smokePoints.visible = on;
    if (light && !on) light.intensity = 0;
  }

  function update(dt, now, { active = true, fuelRatio = 1, phaseOffset = basePhase, lightEnabled = true, windX = 0.08 } = {}) {
    setVisible(active);
    if (!active) return;

    const tSec = now * 0.001;
    const flickA =
      0.90 + Math.sin(tSec * 11.5 + phaseOffset) * 0.09 + Math.sin(tSec * 19.3 + phaseOffset * 1.4) * 0.05;
    const flickB = 0.92 + Math.cos(tSec * 14.2 + phaseOffset * 0.8) * 0.10;
    const sizeFactor = scale * Math.max(0.45, Math.min(1.06, 0.48 + fuelRatio * 0.58));

    flameOuter.scale.set(
      sizeFactor * (0.94 + (flickB - 0.92) * 0.6),
      sizeFactor * flickA,
      sizeFactor * (0.94 - (flickB - 0.92) * 0.4)
    );
    flameOuter.rotation.z = Math.sin(tSec * 6.4 + phaseOffset) * 0.075;
    flameOuter.rotation.x = Math.cos(tSec * 5.2 + phaseOffset) * 0.055;

    if (emberBed) {
      const emberPulse = 0.92 + Math.sin(tSec * 5.4 + phaseOffset) * 0.08;
      emberBed.scale.setScalar(sizeFactor * emberPulse);
    }

    if (sparkPoints && sparkPos && sparkSeeds) {
      const maxH = 1.45 * sizeFactor;
      for (let i = 0; i < sparkCount; i++) {
        let ph = (sparkSeeds[i * 4] + dt * sparkSeeds[i * 4 + 1]) % 1;
        sparkSeeds[i * 4] = ph;
        const ang = sparkSeeds[i * 4 + 2] + tSec * 1.6;
        const rad = sparkSeeds[i * 4 + 3] * sizeFactor * (0.5 + ph * 1.4);
        sparkPos[i * 3] = Math.cos(ang) * rad + ph * windX * sizeFactor;
        sparkPos[i * 3 + 1] = 0.15 * sizeFactor + ph * maxH;
        sparkPos[i * 3 + 2] = Math.sin(ang) * rad;
      }
      sparkPoints.geometry.attributes.position.needsUpdate = true;
    }

    if (smokePoints && smokePos && smokeColors) {
      // Высокий тонкий столб дыма (~24 м над кронами) как ориентир лагеря издалека (1 draw call)
      const plumeH = (18 + Math.min(1, fuelRatio + 0.2) * 6.5) * scale;
      for (let i = 0; i < SMOKE_COUNT; i++) {
        smokePhases[i] = (smokePhases[i] + dt * 0.095) % 1;
        const p = smokePhases[i];
        const sway = (0.18 + p * 1.35) * scale;
        smokePos[i * 3] = (Math.sin(p * 6.2 + tSec * 0.55 + phaseOffset) * sway + p * p * (windX * 14)) * scale;
        smokePos[i * 3 + 1] = (0.95 + p * plumeH);
        smokePos[i * 3 + 2] = Math.cos(p * 5.1 + tSec * 0.45 + phaseOffset) * sway * 0.85;
        const fade = Math.sin(Math.min(1, p * 4.5) * (Math.PI / 2)) * (1 - p * 0.78);
        smokeColors[i * 3] = 0.78 * fade;
        smokeColors[i * 3 + 1] = 0.82 * fade;
        smokeColors[i * 3 + 2] = 0.85 * fade;
      }
      smokePoints.geometry.attributes.position.needsUpdate = true;
      smokePoints.geometry.attributes.color.needsUpdate = true;
    }

    if (light) {
      light.castShadow = false;
      light.intensity = lightEnabled ? intensity * (0.62 + 0.45 * Math.min(1, fuelRatio + 0.15)) * flickA : 0;
    }
  }

  return {
    group,
    flameOuter,
    flameInner: flameOuter,
    emberBed,
    sparkPoints,
    smokePuffs,
    smokePoints,
    light,
    setVisible,
    update,
  };
}
