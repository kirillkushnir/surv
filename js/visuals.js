import * as THREE from 'three';
import {
  WATER_LEVEL,
  getHeightAt,
  getSoilAt,
  getBiomeAt,
  getPondFactor,
} from './world.js';
import { hash2, HALF_WORLD } from './biomes.js';
import { createSkyDome } from './sky.js';
import { loadRealPbrTextures } from './pbrTextures.js';

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapIndex(v, n) {
  return ((v % n) + n) % n;
}

// === 1. МУЛЬТИТЕКСТУРНЫЙ PBR-ШЕЙДЕР ЗЕМЛИ (5 биомов + фотосканы + бесшовный dual-scale + мокрота) ===
function enhanceGroundMaterial(mat, sharedUniforms) {
  mat.customProgramCacheKey = () => 'wild_ground_photo_pbr_v4_biomes';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = sharedUniforms.uWetness;
    shader.uniforms.uTexForest = sharedUniforms.uTexForest;
    shader.uniforms.uTexSand = sharedUniforms.uTexSand;
    shader.uniforms.uTexRock = sharedUniforms.uTexRock;
    shader.uniforms.uTexClay = sharedUniforms.uTexClay;
    shader.uniforms.uRealFlags = sharedUniforms.uRealFlags;
    shader.uniforms.uShaderLevel = sharedUniforms.uShaderLevel;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWildWPos;
         varying vec3 vWildWNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vWildWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vWildWNorm = normalize(mat3(modelMatrix) * normal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWetness;
         uniform sampler2D uTexForest;
         uniform sampler2D uTexSand;
         uniform sampler2D uTexRock;
         uniform sampler2D uTexClay;
         uniform vec4 uRealFlags;
         uniform float uShaderLevel;
         varying vec3 vWildWPos;
         varying vec3 vWildWNorm;

         float wHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
         }
         float wNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
             mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }
         vec3 sampleSeamless(sampler2D tex, vec2 xz, float scale, float blendNoise) {
           vec2 uv1 = xz * scale;
           if (uShaderLevel < 0.5) return texture2D(tex, uv1).rgb;
           mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
           vec2 uv2 = (rot * xz) * (scale * 0.43) + vec2(3.7, 1.9);
           return mix(texture2D(tex, uv1).rgb, texture2D(tex, uv2).rgb, blendNoise * 0.55);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `vec2 xz = vWildWPos.xz;
         float nMacro = wNoise(xz * 0.055);
         float nMid = wNoise(xz * 0.22 + 11.4);
         float nTile = wNoise(xz * 0.14 - 4.2);

         vec3 biomeVCol = vec3(0.35, 0.45, 0.26);
         #ifdef USE_COLOR
           biomeVCol = vColor.rgb;
         #endif

         // Оттенок биома из вершин чанка: для фототекстур мягко тонируем, для фоллбэка берём напрямую
         vec3 photoTint = clamp(biomeVCol / vec3(0.35, 0.44, 0.26), vec3(0.60), vec3(1.32));

         vec3 sForest = sampleSeamless(uTexForest, xz, 0.25, nTile);
         vec3 cForest = mix(sForest * biomeVCol * 1.12, sForest * photoTint, uRealFlags.x);

         vec3 sSand = sampleSeamless(uTexSand, xz, 0.28, nTile);
         vec3 cSand = mix(sSand * vec3(0.58, 0.52, 0.35), sSand, uRealFlags.y);

         vec3 sRock = sampleSeamless(uTexRock, xz, 0.21, nTile);
         vec3 cRock = mix(sRock * vec3(0.36, 0.37, 0.35), sRock, uRealFlags.z);

         vec3 sClay = sampleSeamless(uTexClay, xz, 0.26, nTile);
         vec3 cClay = mix(sClay * vec3(0.42, 0.29, 0.19), sClay, uRealFlags.w);

         float clayN = sin(xz.x * 0.045 + 1.5) * sin(xz.y * 0.045 - 0.8);
         float rockN = cos(xz.x * 0.042 - 2.1) * cos(xz.y * 0.040 + 1.4);
         float wClay = smoothstep(0.32, 0.58, clayN + (nMid - 0.5) * 0.18);
         float wRockSoil = smoothstep(0.36, 0.62, rockN + (nMid - 0.5) * 0.18);
         float slope = 1.0 - clamp(vWildWNorm.y, 0.0, 1.0);
         float highRock = smoothstep(2.6, 4.6, vWildWPos.y + (nMacro - 0.5) * 1.2);
         float wRock = clamp(max(max(wRockSoil, highRock * 0.85), smoothstep(0.07, 0.24, slope)), 0.0, 1.0);

         // Песок у кромки воды (относительно WATER_LEVEL = -0.32)
         float hAboveWater = vWildWPos.y - (${WATER_LEVEL.toFixed(2)});
         float sandMask = (1.0 - smoothstep(0.02, 0.58, hAboveWater + (nMid - 0.5) * 0.16))
                        * smoothstep(-0.25, 0.08, hAboveWater);
         // В болоте меньше яркого песка — там тёмный торф/глина
         float sandyBiome = smoothstep(0.30, 0.48, biomeVCol.r + biomeVCol.g * 0.35);
         float wSand = clamp(sandMask * mix(0.35, 1.0, sandyBiome), 0.0, 1.0);

         vec3 groundCol = mix(cForest, cClay, wClay * 0.72);
         groundCol = mix(groundCol, cRock, wRock);
         groundCol = mix(groundCol, cSand, wSand);

         // Природная вариативность яркости и влажность берега/дождя/болотных низин
         groundCol *= 0.84 + nMacro * 0.26 + (nMid - 0.5) * 0.10;
         float shoreWet = 1.0 - smoothstep(-0.06, 0.42, hAboveWater);
         float puddleMask = smoothstep(0.46, 0.72, nMid * 0.7 + nMacro * 0.3) * uWetness;
         float wetAmt = clamp(max(shoreWet, uWetness * 0.68 + puddleMask * 0.35), 0.0, 1.0);
         groundCol *= mix(1.0, 0.58, wetAmt);

         diffuseColor.rgb = groundCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float rH = vWildWPos.y - (${WATER_LEVEL.toFixed(2)});
         float rShore = 1.0 - smoothstep(-0.06, 0.42, rH);
         float rPuddle = smoothstep(0.50, 0.72, wNoise(vWildWPos.xz * 0.22 + 11.4)) * uWetness;
         float rSlope = smoothstep(0.07, 0.24, 1.0 - clamp(vWildWNorm.y, 0.0, 1.0));
         roughnessFactor = mix(0.90, 0.74, rSlope);
         roughnessFactor = mix(roughnessFactor, 0.18, clamp(max(rShore * 0.88, rPuddle * 0.94 + uWetness * 0.32), 0.0, 0.94));`
      );
  };
  mat.needsUpdate = true;
}

// === 2. GPU-ВЕТЕР ДЛЯ КРОН ДЕРЕВЬЕВ И КУСТОВ ===
function enhanceFoliageWind(mat, sharedUniforms, amp = 0.11) {
  mat.customProgramCacheKey = () => `wild_foliage_wind_${amp}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uWind = sharedUniforms.uWind;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uWind;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wFPos = modelMatrix * vec4(transformed, 1.0);
         float wPhase = uTime * (1.35 + uWind * 0.65) + wFPos.x * 0.38 + wFPos.z * 0.31;
         float gust = sin(wPhase) + 0.45 * cos(wPhase * 1.9 + wFPos.y * 0.6);
         float sway = gust * ${amp.toFixed(3)} * uWind;
         transformed.x += sway;
         transformed.z += sway * 0.62;`
      );
  };
  mat.needsUpdate = true;
}

// === 3. ЖИВАЯ ШЕЙДЕРНАЯ ВОДА ДЛЯ ЧАНКОВ (река с течением, озеро, пруд, броды, болота) ===
function createWaterNormalTexture(size = 256) {
  // Бесшовная периодическая карта нормалей (только целые гармоники на [0, 2π] => 0 швов при тайлинге)
  const waves = [
    { kx: 1, ky: 2, amp: 0.24, ph: 0.4 },
    { kx: -2, ky: 1, amp: 0.22, ph: 1.9 },
    { kx: 3, ky: -2, amp: 0.16, ph: 3.1 },
    { kx: -3, ky: -3, amp: 0.14, ph: 0.8 },
    { kx: 5, ky: 2, amp: 0.11, ph: 2.4 },
    { kx: -4, ky: 5, amp: 0.095, ph: 4.7 },
    { kx: 7, ky: -4, amp: 0.07, ph: 1.2 },
    { kx: -6, ky: -7, amp: 0.06, ph: 5.3 },
    { kx: 9, ky: 5, amp: 0.045, ph: 2.9 },
    { kx: -8, ky: 9, amp: 0.038, ph: 0.3 },
    { kx: 13, ky: -7, amp: 0.024, ph: 3.8 },
    { kx: -11, ky: -12, amp: 0.02, ph: 5.8 },
  ];

  const heights = new Float32Array(size * size);
  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * twoPi;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * twoPi;
      let h = 0;
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        h += Math.sin(tx * w.kx + ty * w.ky + w.ph) * w.amp;
      }
      heights[y * size + x] = h;
    }
  }

  const strength = 2.6;
  const mask = size - 1;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      rgba[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      rgba[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      rgba[idx + 3] = 255;
    }
  }

  let tex;
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      img.data.set(rgba);
      ctx.putImageData(img, 0, 0);
      tex = new THREE.CanvasTexture(canvas);
    }
  }
  if (!tex) {
    tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createLivingWaterMaterial(sharedUniforms) {
  const waterNormalTex = createWaterNormalTexture(256);
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uRain: sharedUniforms.uRain,
      uQuality: sharedUniforms.uWaterQuality,
      uSunDir: sharedUniforms.uSunDir,
      uSunColor: sharedUniforms.uSunColor,
      uSkyColor: sharedUniforms.uSkyColor,
      uHorizonColor: sharedUniforms.uHorizonColor,
      uFogColor: sharedUniforms.uFogColor,
      uFogDensity: sharedUniforms.uFogDensity,
      uWaterNormal: { value: waterNormalTex },
    },
    vertexShader: `
      attribute float aDepth;
      attribute vec2 aFlow;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      varying float vDepth;
      varying vec2 vFlow;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vDepth = aDepth;
        vFlow = aFlow;
        vec4 mv = viewMatrix * wp;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uRain;
      uniform float uQuality;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform sampler2D uWaterNormal;

      varying vec3 vWorldPos;
      varying float vFogDepth;
      varying float vDepth;
      varying vec2 vFlow;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        float depth = vDepth;
        if (depth <= 0.004) discard;

        vec2 xz = vWorldPos.xz;
        float flowSpeed = length(vFlow);
        float t = uTime;

        // Два слоя бесшовной карты нормалей под разными углами, масштабами и скоростями
        vec2 uv1 = (xz - vFlow * t * 1.45) * 0.145 + vec2(t * 0.026, t * 0.015);
        mat2 rotCross = mat2(0.80, -0.60, 0.60, 0.80);
        vec2 rXz = rotCross * xz;
        vec2 rFlow = rotCross * vFlow;
        vec2 uv2 = (rXz - rFlow * t * 0.95) * 0.245 + vec2(-t * 0.034, t * 0.022);

        vec3 n1 = texture2D(uWaterNormal, uv1).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(uWaterNormal, uv2).xyz * 2.0 - 1.0;
        vec2 dN = n1.xy * 0.60 + n2.xy * 0.45;

        // Мелкая высокочастотная рябь вблизи на High/Ultra (с затуханием вдали без мерцания)
        if (uQuality > 1.5 && vFogDepth < 55.0) {
          vec2 uv3 = (xz - vFlow * t * 1.9) * 0.52 + vec2(t * 0.048, -t * 0.039);
          vec2 n3 = texture2D(uWaterNormal, uv3).xy * 2.0 - 1.0;
          float closeFade = 1.0 - smoothstep(18.0, 55.0, vFogDepth);
          dN += n3 * 0.22 * closeFade;
        }

        // Круги от капель дождя на воде
        if (uRain > 0.05 && uQuality > 0.5 && vFogDepth < 42.0) {
          vec2 cell = floor(xz * 1.15);
          vec2 local = fract(xz * 1.15) - 0.5;
          float rnd = hash21(cell);
          float phase = fract(t * 0.95 + rnd * 6.28);
          float dist = length(local) + 0.001;
          float ring = cos((dist - phase * 0.44) * 32.0) * exp(-dist * 7.5) * (1.0 - phase);
          dN += (local / dist) * ring * uRain * 0.32 * (1.0 - smoothstep(20.0, 42.0, vFogDepth));
        }

        // Мягкое затухание силы нормалей вдали и у самой кромки берега
        float distDamp = 1.0 - 0.45 * smoothstep(25.0, 95.0, vFogDepth);
        float shallowCalm = mix(0.45, 1.0, smoothstep(0.02, 0.25, depth));
        float normalStr = mix(0.28, 0.44, clamp(uQuality * 0.5, 0.0, 1.0))
          * (1.0 + flowSpeed * 0.35) * distDamp * shallowCalm;

        vec3 N = normalize(vec3(dN.x * normalStr, 1.0, dN.y * normalStr));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Реалистичный цвет глубины (экспоненциальное поглощение света)
        vec3 shallowCol = vec3(0.18, 0.39, 0.34);
        vec3 midCol = vec3(0.06, 0.23, 0.26);
        vec3 deepCol = vec3(0.02, 0.10, 0.16);
        float absorb = 1.0 - exp(-depth * 1.65);
        vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.0, 0.55, absorb));
        waterCol = mix(waterCol, deepCol, smoothstep(0.35, 1.0, absorb));

        // Мягкая подводная каустика на мелководье без лишних шумов (из интерференции двух слоёв нормалей)
        float sunUp = smoothstep(0.05, 0.45, L.y);
        if (uQuality > 0.5) {
          float caust = pow(clamp(1.0 - abs(n1.x - n2.y) * 2.35, 0.0, 1.0), 3.0);
          waterCol += uSunColor * caust * (1.0 - absorb) * 0.28 * sunUp;
        }

        // Френель (Шлик) + отражение градиента неба и тёплого ореола солнца
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
        vec3 R = reflect(-V, N);
        vec3 reflSky = mix(uHorizonColor, uSkyColor, smoothstep(0.0, 0.65, max(R.y, 0.0)));
        float sunVis = smoothstep(0.02, 0.25, L.y) * (1.0 - uRain * 0.68);
        float skyGlow = pow(max(dot(R, L), 0.0), 14.0) * 0.26 * sunVis;
        reflSky += uSunColor * skyGlow;

        float reflWeight = clamp(fresnel * 0.92, 0.05, 0.90) * mix(0.42, 1.0, smoothstep(0.02, 0.22, depth));
        vec3 col = mix(waterCol, reflSky, reflWeight);

        // Мягкий солнечный блик (широкий отблеск + чёткие искорки по гребням ряби)
        vec3 H = normalize(L + V);
        float NdotH = max(dot(N, H), 0.0);
        float specBroad = pow(NdotH, 36.0) * 0.24;
        float specSharp = pow(NdotH, uQuality > 1.5 ? 180.0 : 96.0) * 1.95;
        col += uSunColor * (specBroad + specSharp) * sunVis;

        // Аккуратная береговая пена и буруны на мелких речных перекатах
        float rippleSignal = (n1.x + n2.y) * 0.5;
        float foamWave = sin(depth * 22.0 - t * 2.2 + rippleSignal * 3.8);
        float foamLine = smoothstep(0.22, 0.02, depth) * smoothstep(0.20, 0.80, foamWave * 0.5 + 0.5);
        float foamRim = smoothstep(0.068, 0.008, depth);
        float fordRipple = flowSpeed * smoothstep(0.32, 0.05, depth) * smoothstep(0.05, 0.42, abs(rippleSignal)) * 0.62;
        float foam = clamp(foamLine * 0.45 + foamRim * 0.68 + fordRipple, 0.0, 0.88);
        vec3 foamColor = mix(vec3(0.78, 0.86, 0.84), uHorizonColor * 1.12, 0.35);
        col = mix(col, foamColor, foam * (0.45 + 0.55 * smoothstep(0.0, 0.4, L.y + 0.25)));

        // Плавная прозрачность у берега и плотность в глубине
        float shoreFade = smoothstep(0.004, 0.16, depth);
        float alpha = shoreFade * mix(0.48, 0.93, absorb);
        alpha = clamp(alpha + fresnel * 0.18 * shoreFade + foam * 0.26, 0.0, 0.96);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// === 4. ГЕОМЕТРИИ ПОДЛЕСКА ===
function createRichGrassGeometry() {
  const positions = [];
  const normals = [];
  const colors = [];
  const blades = [
    { a: 0.0, lean: 0.07, h: 0.42, w: 0.06, ox: 0.0, oz: 0.0 },
    { a: 1.08, lean: 0.09, h: 0.35, w: 0.055, ox: 0.03, oz: -0.02 },
    { a: 2.15, lean: 0.08, h: 0.39, w: 0.055, ox: -0.03, oz: 0.02 },
    { a: 3.7, lean: 0.1, h: 0.29, w: 0.05, ox: 0.02, oz: 0.03 },
  ];

  for (const b of blades) {
    const c = Math.cos(b.a);
    const s = Math.sin(b.a);
    const nx = -s;
    const nz = c;
    const midH = b.h * 0.52;
    const midW = b.w * 0.58;
    const midLean = b.lean * 0.38;

    const p0x = b.ox - b.w * c, p0z = b.oz - b.w * s;
    const p1x = b.ox + b.w * c, p1z = b.oz + b.w * s;
    const m0x = b.ox - midW * c + nx * midLean, m0z = b.oz - midW * s + nz * midLean;
    const m1x = b.ox + midW * c + nx * midLean, m1z = b.oz + midW * s + nz * midLean;
    const tx = b.ox + nx * b.lean, tz = b.oz + nz * b.lean;

    const rootC = [0.36, 0.42, 0.32];
    const midC = [0.80, 0.86, 0.74];
    const tipC = [1.14, 1.18, 0.94];

    positions.push(
      p0x, 0, p0z, p1x, 0, p1z, m1x, midH, m1z,
      p0x, 0, p0z, m1x, midH, m1z, m0x, midH, m0z,
      m0x, midH, m0z, m1x, midH, m1z, tx, b.h, tz
    );
    for (let k = 0; k < 9; k++) normals.push(0, 1, 0);
    colors.push(
      ...rootC, ...rootC, ...midC,
      ...rootC, ...midC, ...midC,
      ...midC, ...midC, ...tipC
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function createFernGeometry() {
  const positions = [];
  const normals = [];
  const colors = [];
  const fronds = 6;

  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + (i % 2) * 0.22;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const px = -s;
    const pz = c;
    const len = 0.65 + (i % 2) * 0.16;
    const w = 0.16;

    const r0 = [0.34, 0.44, 0.30];
    const mC = [0.76, 0.90, 0.64];
    const tC = [1.0, 1.12, 0.80];

    const mL = [c * len * 0.48 - px * w, 0.22, s * len * 0.48 - pz * w];
    const mR = [c * len * 0.48 + px * w, 0.22, s * len * 0.48 + pz * w];
    const tip = [c * len, 0.14, s * len];

    positions.push(0, 0.02, 0, ...mR, ...mL, ...mL, ...mR, ...tip);
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
    colors.push(...r0, ...mC, ...mC, ...mC, ...mC, ...tC);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function makeWindInstancedMaterial(sharedUniforms, maxH, swayAmp, roughness = 0.85) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => `wild_inst_wind_trample_${maxH}_${swayAmp}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uWind = sharedUniforms.uWind;
    shader.uniforms.uPlayerPos = sharedUniforms.uPlayerPos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uWind;
         uniform vec3 uPlayerPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float tipMask = pow(clamp(position.y / ${maxH.toFixed(2)}, 0.0, 1.0), 1.5);
         vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float wave = sin(uTime * (2.1 + uWind * 0.9) + instOrigin.x * 0.42 + instOrigin.z * 0.34);
         float gust = cos(uTime * 0.85 + instOrigin.x * 0.11 - instOrigin.z * 0.09);
         float bend = (wave * 0.72 + gust * 0.28) * ${swayAmp.toFixed(3)} * uWind * tipMask;
         transformed.x += bend;
         transformed.z += bend * 0.55;

         // Приминание травы под ногами игрока
         vec2 toGrass = instOrigin.xz - uPlayerPos.xz;
         float d = length(toGrass);
         float push = smoothstep(1.25, 0.15, d) * tipMask;
         transformed.y -= push * 0.20;
         transformed.x += (d > 0.001 ? toGrass.x / d : 1.0) * push * 0.24;
         transformed.z += (d > 0.001 ? toGrass.y / d : 0.0) * push * 0.24;`
      );
  };
  return mat;
}

// === 5. ЧАСТИЦЫ АТМОСФЕРЫ (ПЫЛЬЦА / СВЕТЛЯЧКИ / ИСКРЫ) ===
function createAtmosphereParticles(scene, renderer) {
  const COUNT = 160;
  const offsets = new Float32Array(COUNT * 3);
  const seeds = new Float32Array(COUNT);
  const rng = createRng(99441);

  for (let i = 0; i < COUNT; i++) {
    offsets[i * 3] = (rng() - 0.5) * 36;
    offsets[i * 3 + 1] = 0.5 + rng() * 4.2;
    offsets[i * 3 + 2] = (rng() - 0.5) * 36;
    seeds[i] = rng() * 6.283;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uNightFactor: { value: 0 },
      uRain: { value: 0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uNightFactor;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vNight;
      void main() {
        vec3 p = position;
        p.x = mod(p.x - uCenter.x + 18.0, 36.0) - 18.0 + uCenter.x;
        p.z = mod(p.z - uCenter.z + 18.0, 36.0) - 18.0 + uCenter.z;
        p.x += sin(uTime * 0.65 + aSeed) * 0.85;
        p.z += cos(uTime * 0.55 + aSeed * 1.3) * 0.85;
        p.y += sin(uTime * 0.9 + aSeed * 2.1) * 0.35 + uCenter.y;

        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float pulse = 0.45 + 0.55 * sin(uTime * (1.8 + uNightFactor * 1.4) + aSeed * 3.0);
        vAlpha = pulse * mix(0.28, 0.95, uNightFactor);
        vNight = uNightFactor;
        float distAtt = clamp(18.0 / max(2.0, -mv.z), 0.5, 2.2);
        gl_PointSize = mix(4.0, 8.5, uNightFactor) * uPixelRatio * distAtt;
      }
    `,
    fragmentShader: `
      uniform float uRain;
      varying float vAlpha;
      varying float vNight;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.04, d);
        vec3 dayCol = vec3(1.0, 0.95, 0.78);
        vec3 nightCol = vec3(0.76, 1.0, 0.44);
        vec3 col = mix(dayCol, nightCol, vNight);
        float a = glow * vAlpha * (1.0 - uRain * 0.75);
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  function createSparkTexture(size = 64) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      if (ctx) {
        const half = size * 0.5;
        const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
        grad.addColorStop(0.0, 'rgba(255, 252, 232, 1.0)');
        grad.addColorStop(0.24, 'rgba(255, 214, 118, 0.92)');
        grad.addColorStop(0.55, 'rgba(255, 120, 32, 0.38)');
        grad.addColorStop(1.0, 'rgba(255, 70, 10, 0.0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }
    }
    return null;
  }

  const EMBER_MAX = 56;
  const ePos = new Float32Array(EMBER_MAX * 3);
  const eCol = new Float32Array(EMBER_MAX * 3);
  const eLife = new Float32Array(EMBER_MAX);
  const eVel = [];
  for (let i = 0; i < EMBER_MAX; i++) {
    ePos[i * 3 + 1] = -999;
    eLife[i] = 0;
    eVel.push({ vx: 0, vy: 0, vz: 0, max: 1 });
  }
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  eGeo.setAttribute('color', new THREE.BufferAttribute(eCol, 3));
  const sparkTex = createSparkTexture(64);
  const eMat = new THREE.PointsMaterial({
    color: 0xffffff,
    map: sparkTex,
    size: 0.052,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.Points(eGeo, eMat);
  embers.frustumCulled = false;
  scene.add(embers);

  let emberCursor = 0;
  let spawnCd = 0;

  function updateEmbers(dt, campfires, windStrength = 0.2) {
    spawnCd -= dt;
    if (spawnCd <= 0 && campfires.length) {
      spawnCd = 0.075;
      for (const f of campfires) {
        if (f.fuel <= 0) continue;
        const i = emberCursor;
        emberCursor = (emberCursor + 1) % EMBER_MAX;
        const y0 = getHeightAt(f.x, f.z) + 0.20 + Math.random() * 0.14;
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * 0.18;
        ePos[i * 3] = f.x + Math.cos(ang) * rad;
        ePos[i * 3 + 1] = y0;
        ePos[i * 3 + 2] = f.z + Math.sin(ang) * rad;
        eLife[i] = 0.001;
        eVel[i] = {
          vx: (Math.random() - 0.5) * 0.28 + windStrength * 0.26,
          vy: 0.85 + Math.random() * 0.95,
          vz: (Math.random() - 0.5) * 0.28 + windStrength * 0.14,
          max: 0.85 + Math.random() * 0.85,
        };
      }
    }

    let dirty = false;
    for (let i = 0; i < EMBER_MAX; i++) {
      if (eLife[i] <= 0) continue;
      eLife[i] += dt;
      const ratio = eLife[i] / eVel[i].max;
      if (ratio >= 1.0) {
        eLife[i] = 0;
        ePos[i * 3 + 1] = -999;
        eCol[i * 3] = 0;
        eCol[i * 3 + 1] = 0;
        eCol[i * 3 + 2] = 0;
      } else {
        const flutter = 1.0 - ratio * 0.35;
        ePos[i * 3] += (eVel[i].vx + Math.sin(eLife[i] * 8.5 + i * 1.7) * 0.16) * dt;
        ePos[i * 3 + 1] += eVel[i].vy * flutter * dt;
        ePos[i * 3 + 2] += (eVel[i].vz + Math.cos(eLife[i] * 7.2 + i * 1.3) * 0.16) * dt;
        // Плавное затухание от бело-золотого к оранжево-красному и в 0 (в AdditiveBlending)
        const fadeIn = Math.min(1, ratio * 6.0);
        const fadeOut = Math.pow(1.0 - ratio, 1.45);
        const lum = fadeIn * fadeOut;
        eCol[i * 3] = 1.0 * lum;
        eCol[i * 3 + 1] = (0.82 - ratio * 0.55) * lum;
        eCol[i * 3 + 2] = (0.38 - ratio * 0.36) * lum;
      }
      dirty = true;
    }
    if (dirty) {
      eGeo.attributes.position.needsUpdate = true;
      eGeo.attributes.color.needsUpdate = true;
    }
  }

  return { points, mat, embers, updateEmbers };
}

// === 6. КАПЛИ ДОЖДЯ НА ЭКРАНЕ ===
function createRainLensOverlay() {
  const canvas = document.getElementById('rain-lens');
  if (!canvas) return { update: () => {}, clear: () => {} };
  const ctx = canvas.getContext('2d');
  const drops = [];

  function resize() {
    canvas.width = Math.max(1, Math.floor(window.innerWidth * 0.5));
    canvas.height = Math.max(1, Math.floor(window.innerHeight * 0.5));
  }
  resize();
  window.addEventListener('resize', resize);

  function clear() {
    drops.length = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function update(dt, rainIntensity, enabled) {
    if (!enabled || rainIntensity < 0.12) {
      if (drops.length) clear();
      return;
    }
    const target = Math.floor(rainIntensity * 28);
    if (drops.length < target && Math.random() < rainIntensity * 0.55) {
      drops.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height * 0.85,
        r: 2.0 + Math.random() * 3.8,
        vy: 14 + Math.random() * 26,
        life: 0,
        maxLife: 1.6 + Math.random() * 2.2,
      });
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.life += dt;
      d.y += d.vy * dt * (0.4 + rainIntensity);
      if (d.life >= d.maxLife || d.y > canvas.height + 10) {
        drops.splice(i, 1);
        continue;
      }
      const fade = Math.sin((d.life / d.maxLife) * Math.PI);
      const grad = ctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, 0.5, d.x, d.y, d.r);
      grad.addColorStop(0, `rgba(235, 248, 255, ${(0.38 * fade).toFixed(3)})`);
      grad.addColorStop(0.7, `rgba(170, 210, 228, ${(0.14 * fade).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(170, 210, 228, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * 0.82, d.r * 1.18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return { update, clear };
}

// === 7. СКОЛЬЗЯЩИЙ ПУЛ ПОДЛЕСКА ВОКРУГ ИГРОКА (4 DRAW CALLS НА ВСЮ КАРТУ 640×640) ===
function createSlidingDetailPool(scene, shared) {
  const POOL_N = 18;           // 18×18 клеток
  const HALF_N = POOL_N / 2;   // 9 клеток в каждую сторону
  const CELL = 4;              // 4 м на клетку -> 72×72 м плотного подлеска вокруг игрока
  const TOTAL_CELLS = POOL_N * POOL_N; // 324 клетки

  const GRASS_PER = 16;  // 5184 макс. (Ultra)
  const FERN_PER = 3;    // 972 макс.
  const FLOWER_PER = 2;  // 648 макс.
  const PEBBLE_PER = 3;  // 972 макс.

  const grassMax = TOTAL_CELLS * GRASS_PER;
  const fernsMax = TOTAL_CELLS * FERN_PER;
  const flowersMax = TOTAL_CELLS * FLOWER_PER;
  const pebblesMax = TOTAL_CELLS * PEBBLE_PER;

  const grassMesh = new THREE.InstancedMesh(
    createRichGrassGeometry(),
    makeWindInstancedMaterial(shared, 0.42, 0.16, 0.84),
    grassMax
  );
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  grassMesh.frustumCulled = false;
  scene.add(grassMesh);

  const fernMesh = new THREE.InstancedMesh(
    createFernGeometry(),
    makeWindInstancedMaterial(shared, 0.24, 0.08, 0.82),
    fernsMax
  );
  fernMesh.castShadow = false;
  fernMesh.receiveShadow = true;
  fernMesh.frustumCulled = false;
  scene.add(fernMesh);

  const flowerMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.055, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }),
    flowersMax
  );
  flowerMesh.castShadow = false;
  flowerMesh.frustumCulled = false;
  scene.add(flowerMesh);

  const pebbleMesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.05 }),
    pebblesMax
  );
  pebbleMesh.castShadow = false;
  pebbleMesh.receiveShadow = true;
  pebbleMesh.frustumCulled = false;
  scene.add(pebbleMesh);

  const cellWorldX = new Int32Array(TOTAL_CELLS).fill(999999);
  const cellWorldZ = new Int32Array(TOTAL_CELLS).fill(999999);

  const dummy = new THREE.Object3D();
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const col = new THREE.Color();

  // Биомные палитры травы и папоротников
  const cBirchA = new THREE.Color(0x527a34);
  const cBirchB = new THREE.Color(0x84823e);
  const cTaigaA = new THREE.Color(0x2f532a);
  const cTaigaB = new THREE.Color(0x475e31);
  const cSwampA = new THREE.Color(0x5b642c);
  const cSwampB = new THREE.Color(0x736b32);
  const cRockyA = new THREE.Color(0x6e733b);
  const cRockyB = new THREE.Color(0x888147);

  const cFern1 = new THREE.Color(0x32632d);
  const cFern2 = new THREE.Color(0x4b7834);
  const cFernSwamp = new THREE.Color(0x4d5f29);

  const flowerPalette = [
    new THREE.Color(0xf2ecc8),
    new THREE.Color(0xebd26a),
    new THREE.Color(0x9cbbe3),
    new THREE.Color(0xe8a7b8),
  ];

  function cellRnd(cx, cz, salt) {
    return hash2(cx * 31 + salt * 17, cz * 37 - salt * 23);
  }

  const DETAIL_EDGE = HALF_WORLD - 3.5;

  function fillCell(cx, cz, slot) {
    const x0 = cx * CELL;
    const z0 = cz * CELL;

    // Жёсткий клиппинг по границам карты: за пределами террейна (с запасом 3.5 м внутрь) ничего не спавним
    if (
      x0 + CELL < -DETAIL_EDGE ||
      x0 > DETAIL_EDGE ||
      z0 + CELL < -DETAIL_EDGE ||
      z0 > DETAIL_EDGE
    ) {
      for (let k = 0; k < GRASS_PER; k++) grassMesh.setMatrixAt(k * TOTAL_CELLS + slot, zeroMat);
      for (let k = 0; k < FERN_PER; k++) fernMesh.setMatrixAt(k * TOTAL_CELLS + slot, zeroMat);
      for (let k = 0; k < FLOWER_PER; k++) flowerMesh.setMatrixAt(k * TOTAL_CELLS + slot, zeroMat);
      for (let k = 0; k < PEBBLE_PER; k++) pebbleMesh.setMatrixAt(k * TOTAL_CELLS + slot, zeroMat);
      return;
    }

    const centerBiome = getBiomeAt(x0 + CELL * 0.5, z0 + CELL * 0.5);
    const bId = centerBiome.id;

    // 1. ТРАВА (чередуемые индексы: k * TOTAL_CELLS + slot для плавного масштабирования пресетов)
    for (let k = 0; k < GRASS_PER; k++) {
      const idx = k * TOTAL_CELLS + slot;
      const r1 = cellRnd(cx, cz, k * 5 + 1);
      const r2 = cellRnd(cx, cz, k * 5 + 2);
      const r3 = cellRnd(cx, cz, k * 5 + 3);
      const r4 = cellRnd(cx, cz, k * 5 + 4);

      const x = x0 + r1 * CELL;
      const z = z0 + r2 * CELL;
      if (Math.abs(x) > DETAIL_EDGE || Math.abs(z) > DETAIL_EDGE) {
        grassMesh.setMatrixAt(idx, zeroMat);
        grassMesh.setColorAt(idx, cBirchA);
        continue;
      }
      const y = getHeightAt(x, z);
      const wf = getPondFactor(x, z);

      let skip = y < WATER_LEVEL + 0.06 || wf < 10.1;
      if (!skip) {
        const soil = getSoilAt(x, z);
        if (soil.id === 'water' || soil.id === 'sand') skip = true;
        else if (soil.id === 'rocky' && r3 < 0.68) skip = true;
        else if (bId === 'rocky_hills' && r3 < 0.45) skip = true;
        else if (soil.id === 'clay' && bId !== 'swamp' && r3 < 0.35) skip = true;
      }

      if (skip) {
        grassMesh.setMatrixAt(idx, zeroMat);
        grassMesh.setColorAt(idx, cBirchA);
        continue;
      }

      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set((r3 - 0.5) * 0.14, r4 * Math.PI * 2, (r1 - 0.5) * 0.14);
      const sc = (bId === 'swamp' ? 0.92 : 0.72) + r3 * 0.85;
      const hMult = bId === 'swamp' ? 1.15 : bId === 'rocky_hills' ? 0.72 : 0.85;
      dummy.scale.set(sc, sc * (hMult + r4 * 0.55), sc);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(idx, dummy.matrix);

      if (bId === 'taiga') col.copy(cTaigaA).lerp(cTaigaB, r4);
      else if (bId === 'swamp') col.copy(cSwampA).lerp(cSwampB, r4);
      else if (bId === 'rocky_hills') col.copy(cRockyA).lerp(cRockyB, r4);
      else col.copy(cBirchA).lerp(cBirchB, r4 * 0.7);
      col.multiplyScalar(0.84 + r3 * 0.28);
      grassMesh.setColorAt(idx, col);
    }

    // 2. ПАПОРОТНИКИ (гуще в тайге и болоте)
    const fernChance = bId === 'taiga' ? 0.85 : bId === 'swamp' ? 0.75 : bId === 'birch_grove' ? 0.42 : 0.12;
    for (let k = 0; k < FERN_PER; k++) {
      const idx = k * TOTAL_CELLS + slot;
      const r1 = cellRnd(cx, cz, 200 + k * 4 + 1);
      const r2 = cellRnd(cx, cz, 200 + k * 4 + 2);
      const r3 = cellRnd(cx, cz, 200 + k * 4 + 3);

      const x = x0 + r1 * CELL;
      const z = z0 + r2 * CELL;
      if (Math.abs(x) > DETAIL_EDGE || Math.abs(z) > DETAIL_EDGE) {
        fernMesh.setMatrixAt(idx, zeroMat);
        fernMesh.setColorAt(idx, cFern1);
        continue;
      }
      const y = getHeightAt(x, z);
      const wf = getPondFactor(x, z);

      if (r3 > fernChance || y < WATER_LEVEL + 0.08 || wf < 10.8) {
        fernMesh.setMatrixAt(idx, zeroMat);
        fernMesh.setColorAt(idx, cFern1);
        continue;
      }

      dummy.position.set(x, y - 0.01, z);
      dummy.rotation.set(0, r3 * Math.PI * 2, 0);
      const sc = 0.76 + r1 * 0.84;
      dummy.scale.set(sc, sc * (0.85 + r2 * 0.42), sc);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(idx, dummy.matrix);

      if (bId === 'swamp') col.copy(cFernSwamp).lerp(cFern1, r2);
      else col.copy(cFern1).lerp(cFern2, r2);
      col.multiplyScalar(0.85 + r3 * 0.25);
      fernMesh.setColorAt(idx, col);
    }

    // 3. ПОЛЕВЫЕ ЦВЕТЫ (в основном в берёзовой роще и на речных полянах)
    const flowerChance = bId === 'birch_grove' ? 0.62 : bId === 'river_lake' ? 0.45 : bId === 'taiga' ? 0.18 : 0.08;
    for (let k = 0; k < FLOWER_PER; k++) {
      const idx = k * TOTAL_CELLS + slot;
      const r1 = cellRnd(cx, cz, 350 + k * 4 + 1);
      const r2 = cellRnd(cx, cz, 350 + k * 4 + 2);
      const r3 = cellRnd(cx, cz, 350 + k * 4 + 3);

      const x = x0 + r1 * CELL;
      const z = z0 + r2 * CELL;
      if (Math.abs(x) > DETAIL_EDGE || Math.abs(z) > DETAIL_EDGE) {
        flowerMesh.setMatrixAt(idx, zeroMat);
        flowerMesh.setColorAt(idx, flowerPalette[0]);
        continue;
      }
      const y = getHeightAt(x, z);
      const wf = getPondFactor(x, z);

      if (r3 > flowerChance || y < WATER_LEVEL + 0.14 || wf < 10.8) {
        flowerMesh.setMatrixAt(idx, zeroMat);
        flowerMesh.setColorAt(idx, flowerPalette[0]);
        continue;
      }

      dummy.position.set(x, y + 0.16 + r3 * 0.12, z);
      dummy.rotation.set(r1 * 3, r2 * 3, r3 * 3);
      dummy.scale.setScalar(0.75 + r1 * 0.65);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(idx, dummy.matrix);
      flowerMesh.setColorAt(idx, flowerPalette[Math.floor(r3 * flowerPalette.length) % flowerPalette.length]);
    }

    // 4. ГАЛЬКА И МЕЛКИЕ КАМНИ (много на холмах, берегах и бродах)
    for (let k = 0; k < PEBBLE_PER; k++) {
      const idx = k * TOTAL_CELLS + slot;
      const r1 = cellRnd(cx, cz, 500 + k * 4 + 1);
      const r2 = cellRnd(cx, cz, 500 + k * 4 + 2);
      const r3 = cellRnd(cx, cz, 500 + k * 4 + 3);

      const x = x0 + r1 * CELL;
      const z = z0 + r2 * CELL;
      if (Math.abs(x) > DETAIL_EDGE || Math.abs(z) > DETAIL_EDGE) {
        pebbleMesh.setMatrixAt(idx, zeroMat);
        pebbleMesh.setColorAt(idx, col.setRGB(0.5, 0.5, 0.48));
        continue;
      }
      const y = getHeightAt(x, z);
      const wf = getPondFactor(x, z);
      const soil = getSoilAt(x, z);

      let chance = 0.20;
      if (soil.subId === 'ford' || bId === 'rocky_hills' || soil.id === 'rocky') chance = 0.88;
      else if (soil.id === 'sand' || bId === 'river_lake') chance = 0.65;

      if (r3 > chance || wf < 7.3) {
        pebbleMesh.setMatrixAt(idx, zeroMat);
        pebbleMesh.setColorAt(idx, col.setRGB(0.5, 0.5, 0.48));
        continue;
      }

      dummy.position.set(x, y + 0.02, z);
      dummy.rotation.set(r1 * 3, r2 * 3, r3 * 3);
      dummy.scale.set(0.6 + r1 * 1.1, 0.35 + r2 * 0.45, 0.6 + r3 * 1.1);
      dummy.updateMatrix();
      pebbleMesh.setMatrixAt(idx, dummy.matrix);

      const shade = 0.40 + r3 * 0.34;
      col.setRGB(shade, shade * 0.99, shade * 0.95);
      pebbleMesh.setColorAt(idx, col);
    }
  }

  let lastPcx = 999999;
  let lastPcz = 999999;

  function updateCenter(px, pz, force = false) {
    const pcx = Math.floor(px / CELL);
    const pcz = Math.floor(pz / CELL);
    if (!force && pcx === lastPcx && pcz === lastPcz) return;
    lastPcx = pcx;
    lastPcz = pcz;

    let anyUpdated = false;
    for (let dz = -HALF_N; dz < HALF_N; dz++) {
      const cz = pcz + dz;
      const sz = wrapIndex(cz, POOL_N) * POOL_N;
      for (let dx = -HALF_N; dx < HALF_N; dx++) {
        const cx = pcx + dx;
        const slot = sz + wrapIndex(cx, POOL_N);
        if (!force && cellWorldX[slot] === cx && cellWorldZ[slot] === cz) continue;
        cellWorldX[slot] = cx;
        cellWorldZ[slot] = cz;
        fillCell(cx, cz, slot);
        anyUpdated = true;
      }
    }

    if (anyUpdated) {
      grassMesh.instanceMatrix.needsUpdate = true;
      fernMesh.instanceMatrix.needsUpdate = true;
      flowerMesh.instanceMatrix.needsUpdate = true;
      pebbleMesh.instanceMatrix.needsUpdate = true;
      if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
      if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
      if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
      if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
    }
  }

  function applyPreset(p) {
    grassMesh.count = Math.floor(grassMax * p.grassRatio);
    fernMesh.count = Math.floor(fernsMax * p.fernRatio);
    const flCount = Math.floor(flowersMax * p.flowerRatio);
    flowerMesh.count = flCount;
    flowerMesh.visible = flCount > 0;
    pebbleMesh.count = Math.floor(pebblesMax * p.pebbleRatio);
  }

  return { updateCenter, applyPreset };
}

// === 8. ГЛАВНЫЙ МОДУЛЬ ВИЗУАЛА v1.4 ===
export function createVisualsSystem({ renderer, scene, camera, world, sunLight, hemiLight, gfx }) {
  const skyDome = createSkyDome(scene);

  const shared = {
    uTime: { value: 0 },
    uWind: { value: 1.0 },
    uRain: { value: 0.0 },
    uWetness: { value: 0.0 },
    uWaterQuality: { value: 1.0 },
    uShaderLevel: { value: 1.0 },
    uPlayerPos: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSkyColor: { value: new THREE.Color(0x2d6096) },
    uHorizonColor: { value: new THREE.Color(0xb2cad6) },
    uFogColor: { value: new THREE.Color(0x8fa89b) },
    uFogDensity: { value: 0.0085 },
    uTexForest: { value: world.materials.ground.map },
    uTexSand: { value: world.materials.ground.map },
    uTexRock: { value: world.materials.rocks.granite.map },
    uTexClay: { value: world.materials.ground.map },
    uRealFlags: { value: new THREE.Vector4(0, 0, 0, 0) },
  };

  // Подгружаем реальные 1K фото-PBR текстуры из assets/textures/ (если положены в проект)
  const pbrMaps = loadRealPbrTextures(world.materials, () => {
    shared.uTexForest.value = pbrMaps.forest;
    shared.uTexSand.value = pbrMaps.sand;
    shared.uTexRock.value = pbrMaps.rock;
    shared.uTexClay.value = pbrMaps.clay;
    shared.uRealFlags.value.set(
      pbrMaps.flags.forest,
      pbrMaps.flags.sand,
      pbrMaps.flags.rock,
      pbrMaps.flags.clay
    );
  });

  enhanceGroundMaterial(world.materials.ground, shared);
  enhanceFoliageWind(world.materials.foliage.pine, shared, 0.085);
  enhanceFoliageWind(world.materials.foliage.birch, shared, 0.13);
  enhanceFoliageWind(world.materials.foliage.apple, shared, 0.11);
  enhanceFoliageWind(world.materials.bush.strawberry, shared, 0.055);
  enhanceFoliageWind(world.materials.bush.wolfberry, shared, 0.055);

  const livingWaterMat = createLivingWaterMaterial(shared);
  if (world.setWaterMaterial) {
    world.setWaterMaterial(livingWaterMat);
  } else {
    world.waterMesh.traverse((child) => {
      if (child.isMesh) {
        child.material = livingWaterMat;
        child.receiveShadow = false;
      }
    });
  }

  const atmo = createAtmosphereParticles(scene, renderer);
  const rainLens = createRainLensOverlay();

  let detailPool = null;

  function buildGroundDetail() {
    if (!detailPool) {
      detailPool = createSlidingDetailPool(scene, shared);
    }
    detailPool.updateCenter(shared.uPlayerPos.value.x, shared.uPlayerPos.value.z, true);
    applyPreset(gfx.getPreset());
  }

  function applyPreset(p) {
    shared.uWaterQuality.value = p.waterQuality;
    shared.uShaderLevel.value = p.shaderLevel;
    atmo.points.visible = p.particles;
    atmo.embers.visible = p.particles;
    atmo.mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    if (!p.rainLens) rainLens.clear();
    if (detailPool) detailPool.applyPreset(p);
  }

  gfx.onChange(applyPreset);

  const colSunNoon = new THREE.Color(0xfff4de);
  const colSunGold = new THREE.Color(0xff9b4a);
  const colSunMoon = new THREE.Color(0x88b4e6);
  const colHemiSkyDay = new THREE.Color(0xbcdaf0);
  const colHemiSkyGold = new THREE.Color(0xd99b7c);
  const colHemiSkyNight = new THREE.Color(0x263b54);
  const colHemiGndDay = new THREE.Color(0x36462e);
  const colHemiGndNight = new THREE.Color(0x111816);
  const colSkyDay = new THREE.Color(0x9abccb);
  const colSkyGold = new THREE.Color(0xcf845e);
  const colSkyNight = new THREE.Color(0x121d2b);
  const tmpSunDir = new THREE.Vector3();

 const colLightning = new THREE.Color(0xdbe8ff);
  let wetSmooth = 0;
  let lastDaylight = 1.0;
  let lastLightning = 0;
  let lastFogAmount = 0;
  let lastWindStrength = 0.12;

  function updateAtmosphere({ hour, daylight, atm, playerX, playerZ }) {
    lastDaylight = daylight;
    lastLightning = atm.lightningFlash || 0;
    lastFogAmount = atm.fogAmount || 0;
    lastWindStrength = atm.windStrength ?? 0.12;

    const p = gfx.getPreset();
    const golden = Math.max(0, 1 - Math.abs(daylight - 0.28) / 0.28);
    const night = 1 - daylight;

    sunLight.color.copy(colSunMoon).lerp(colSunNoon, daylight);
    if (golden > 0.02) sunLight.color.lerp(colSunGold, golden * 0.74);

    hemiLight.color.copy(colHemiSkyNight).lerp(colHemiSkyDay, daylight);
    if (golden > 0.02) hemiLight.color.lerp(colHemiSkyGold, golden * 0.45);
    hemiLight.groundColor.copy(colHemiGndNight).lerp(colHemiGndDay, daylight);

    if (lastLightning > 0.01) {
      sunLight.color.lerp(colLightning, Math.min(0.85, lastLightning * 0.85));
      hemiLight.color.lerp(colLightning, Math.min(0.75, lastLightning * 0.75));
    }

    sunLight.intensity = (0.34 + daylight * 1.55) * atm.sunMult;
    hemiLight.intensity = (0.32 + daylight * 0.56) * atm.hemiMult;
    scene.environmentIntensity = (0.15 + daylight * 0.58) * atm.hemiMult * p.envIntensityMult;

    const skyCol = colSkyNight.clone().lerp(colSkyDay, daylight);
    if (golden > 0.02) skyCol.lerp(colSkyGold, golden * 0.55);
    if (atm.tintMix > 0.01) skyCol.lerp(atm.tintColor, atm.tintMix * (0.35 + daylight * 0.65));
    if (lastLightning > 0.01) skyCol.lerp(colLightning, Math.min(0.55, lastLightning * 0.55));

    scene.background.copy(skyCol);
    scene.fog.color.copy(skyCol);
    scene.fog.density = atm.fogDensity * 0.76;

    tmpSunDir.set(sunLight.position.x - playerX, sunLight.position.y, sunLight.position.z - playerZ).normalize();
    shared.uSunDir.value.copy(tmpSunDir);
    shared.uSunColor.value.copy(sunLight.color);
    shared.uSkyColor.value.copy(hemiLight.color);
    shared.uHorizonColor.value.copy(skyCol);
    shared.uFogColor.value.copy(scene.fog.color);
    shared.uFogDensity.value = scene.fog.density;

    const duskNight = THREE.MathUtils.clamp((0.36 - daylight) / 0.36, 0, 1);
    atmo.mat.uniforms.uNightFactor.value = Math.max(duskNight, night);
  }

  function update(dt, { rainIntensity = 0, playerX = 0, playerY = 0, playerZ = 0, campfires = [] } = {}) {
    const p = gfx.getPreset();
    shared.uTime.value += dt;
    shared.uRain.value = rainIntensity;
    shared.uPlayerPos.value.set(playerX, playerY, playerZ);

    if (detailPool) {
      detailPool.updateCenter(playerX, playerZ, false);
    }

    const targetWet = rainIntensity > 0.05 ? Math.min(1, rainIntensity * 1.15) : 0;
    wetSmooth += (targetWet - wetSmooth) * Math.min(1, dt * (targetWet > wetSmooth ? 0.55 : 0.14));
    shared.uWetness.value = wetSmooth;

    shared.uWind.value = p.wind
      ? 0.55 + Math.max(rainIntensity * 0.9, lastWindStrength * 1.95)
      : 0.0;

    skyDome.update({
      dt,
      sunDir: shared.uSunDir.value,
      daylight: lastDaylight,
      rainIntensity,
      playerX,
      playerZ,
      horizonColor: shared.uHorizonColor.value,
      sunColor: shared.uSunColor.value,
      quality: p.shaderLevel,
      lightning: lastLightning,
      fogAmount: lastFogAmount,
    });

    if (p.particles) {
      atmo.mat.uniforms.uTime.value = shared.uTime.value;
      atmo.mat.uniforms.uRain.value = rainIntensity;
      atmo.mat.uniforms.uCenter.value.set(playerX, playerY, playerZ);
      atmo.updateEmbers(dt, campfires, lastWindStrength);
    }

    rainLens.update(dt, rainIntensity, p.rainLens);
  }

  return {
    buildGroundDetail,
    applyPreset,
    updateAtmosphere,
    update,
  };
}