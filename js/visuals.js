import * as THREE from 'three';
import { getHeightAt, getSoilAt, getPondFactor, PONDS } from './world.js';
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

// === 1. МУЛЬТИТЕКСТУРНЫЙ PBR-ШЕЙДЕР ЗЕМЛИ (фотосканы + бесшовный dual-scale + мокрота) ===
function enhanceGroundMaterial(mat, sharedUniforms) {
  mat.customProgramCacheKey = () => 'wild_ground_photo_pbr_v3';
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
         // Двухмасштабное чтение с поворотом — полностью убирает «плитку» на фототекстурах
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
         float nMacro = wNoise(xz * 0.065);
         float nMid = wNoise(xz * 0.24 + 11.4);
         float nTile = wNoise(xz * 0.14 - 4.2);

         // Читаем 4 слоя (если фото ещё не загружено — подкрашиваем фоллбэк реалистичной палитрой)
         vec3 sForest = sampleSeamless(uTexForest, xz, 0.26, nTile);
         vec3 cForest = mix(sForest * vec3(0.24, 0.34, 0.16), sForest, uRealFlags.x);

         vec3 sSand = sampleSeamless(uTexSand, xz, 0.28, nTile);
         vec3 cSand = mix(sSand * vec3(0.58, 0.51, 0.34), sSand, uRealFlags.y);

         vec3 sRock = sampleSeamless(uTexRock, xz, 0.22, nTile);
         vec3 cRock = mix(sRock * vec3(0.32, 0.33, 0.31), sRock, uRealFlags.z);

         vec3 sClay = sampleSeamless(uTexClay, xz, 0.26, nTile);
         vec3 cClay = mix(sClay * vec3(0.42, 0.28, 0.18), sClay, uRealFlags.w);

         // Плавные веса почв (совпадают с getSoilAt из world.js)
         float clayN = sin(xz.x * 0.065 + 1.5) * sin(xz.y * 0.065 - 0.8);
         float rockN = cos(xz.x * 0.058 - 2.1) * cos(xz.y * 0.055 + 1.4);
         float wClay = smoothstep(0.28, 0.54, clayN + (nMid - 0.5) * 0.18);
         float wRockSoil = smoothstep(0.34, 0.58, rockN + (nMid - 0.5) * 0.18);
         float slope = 1.0 - clamp(vWildWNorm.y, 0.0, 1.0);
         float wRock = clamp(max(wRockSoil, smoothstep(0.08, 0.28, slope)), 0.0, 1.0);
         float wSand = 1.0 - smoothstep(-0.28, 0.32, vWildWPos.y + (nMid - 0.5) * 0.16);

         vec3 groundCol = mix(cForest, cClay, wClay);
         groundCol = mix(groundCol, cRock, wRock);
         groundCol = mix(groundCol, cSand, wSand);

         // Природная вариативность яркости и влажность берега/дождя
         groundCol *= 0.82 + nMacro * 0.28 + (nMid - 0.5) * 0.10;
         float shoreWet = 1.0 - smoothstep(-0.34, 0.14, vWildWPos.y);
         float puddleMask = smoothstep(0.46, 0.72, nMid * 0.7 + nMacro * 0.3) * uWetness;
         float wetAmt = clamp(max(shoreWet, uWetness * 0.68 + puddleMask * 0.35), 0.0, 1.0);
         groundCol *= mix(1.0, 0.60, wetAmt);

         diffuseColor.rgb = groundCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float rShore = 1.0 - smoothstep(-0.34, 0.14, vWildWPos.y);
         float rPuddle = smoothstep(0.50, 0.72, wNoise(vWildWPos.xz * 0.24 + 11.4)) * uWetness;
         float rSlope = smoothstep(0.08, 0.28, 1.0 - clamp(vWildWNorm.y, 0.0, 1.0));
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

// === 3. ЖИВАЯ ШЕЙДЕРНАЯ ВОДА С ПЕРСПЕКТИВНЫМ ФРЕНЕЛЕМ И СОЛНЕЧНОЙ ДОРОЖКОЙ ===
function createLivingWaterMaterial(sharedUniforms) {
  const p0 = PONDS[0];
  const p1 = PONDS[1];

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
      uPond0: { value: new THREE.Vector3(p0.x, p0.z, p0.scale) },
      uPond1: { value: new THREE.Vector3(p1.x, p1.z, p1.scale) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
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
      uniform vec3 uPond0;
      uniform vec3 uPond1;

      varying vec3 vWorldPos;
      varying float vFogDepth;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float pondDistOne(vec2 xz, vec3 p) {
        vec2 d = (xz - p.xy) / p.z;
        float a = atan(d.y, d.x);
        float wobble = sin(a * 3.0) * 1.4 + cos(a * 2.0) * 1.1;
        return length(d) + wobble;
      }

      float groundHeight(vec2 xz) {
        float pd = min(pondDistOne(xz, uPond0), pondDistOne(xz, uPond1));
        float hills = sin(xz.x * 0.045) * cos(xz.y * 0.045) * 1.15
                    + sin(xz.x * 0.12 + xz.y * 0.09) * 0.3;
        if (pd < 9.5) {
          float depth = (1.0 - pd / 9.5) * 1.65;
          return hills * 0.2 - depth;
        }
        return hills;
      }

      float waveHeight(vec2 p, float t) {
        float w = 0.0;
        w += sin(p.x * 1.35 + t * 1.45 + p.y * 0.45) * 0.30;
        w += cos(p.y * 1.65 - t * 1.15 + p.x * 0.6) * 0.26;
        w += (noise2(p * 1.4 + vec2(t * 0.45, -t * 0.32)) - 0.5) * 0.52;
        if (uQuality > 0.5) {
          w += (noise2(p * 3.5 - vec2(t * 0.72, t * 0.55)) - 0.5) * 0.25;
        }
        if (uRain > 0.05 && uQuality > 0.5) {
          vec2 cell = floor(p * 1.15);
          vec2 local = fract(p * 1.15) - 0.5;
          float rnd = hash21(cell);
          float phase = fract(t * 0.95 + rnd * 6.28);
          float dist = length(local);
          float ring = sin((dist - phase * 0.45) * 34.0) * exp(-dist * 7.0) * (1.0 - phase);
          w += ring * uRain * 0.42;
        }
        return w;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float gY = groundHeight(xz);
        float depth = -0.32 - gY;
        if (depth <= 0.0) discard;

        float t = uTime;
        float eps = 0.13;
        float hC = waveHeight(xz, t);
        float hX = waveHeight(xz + vec2(eps, 0.0), t);
        float hZ = waveHeight(xz + vec2(0.0, eps), t);

        float normalStr = mix(0.24, 0.40, clamp(uQuality * 0.5, 0.0, 1.0));
        vec3 N = normalize(vec3((hC - hX) * normalStr, 1.0, (hC - hZ) * normalStr));
        // Настоящий перспективный вектор взгляда на каждый пиксель воды!
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        vec3 shallowCol = vec3(0.20, 0.38, 0.34);
        vec3 deepCol = vec3(0.03, 0.13, 0.18);
        float depthFactor = smoothstep(0.04, 1.15, depth);
        vec3 waterCol = mix(shallowCol, deepCol, depthFactor);

        if (uQuality > 0.5) {
          float c1 = noise2(xz * 2.4 + vec2(t * 0.55, t * 0.32));
          float c2 = noise2(xz * 3.6 - vec2(t * 0.42, -t * 0.6));
          float caust = pow(clamp(1.0 - abs(c1 - c2) * 3.1, 0.0, 1.0), 3.0);
          float sunUp = smoothstep(0.05, 0.45, L.y);
          waterCol += uSunColor * caust * (1.0 - depthFactor) * 0.30 * sunUp;
        }

        // Реалистичное отражение неба по углу взгляда (Френель)
        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.0);
        vec3 R = reflect(-V, N);
        vec3 reflSky = mix(uHorizonColor, uSkyColor, clamp(R.y * 1.4, 0.0, 1.0));
        vec3 col = mix(waterCol, reflSky, clamp(fresnel * 0.92, 0.08, 0.92));

        // Искристая солнечная дорожка по волнам
        vec3 H = normalize(L + V);
        float specPow = uQuality > 1.5 ? 160.0 : 80.0;
        float spec = pow(max(dot(N, H), 0.0), specPow);
        float sunVis = smoothstep(0.02, 0.25, L.y) * (1.0 - uRain * 0.7);
        col += uSunColor * spec * 2.1 * sunVis;

        // Береговая пена
        float foamWave = sin(depth * 22.0 - t * 2.4 + noise2(xz * 2.2) * 4.5);
        float foamLine = smoothstep(0.24, 0.02, depth) * smoothstep(0.15, 0.75, foamWave * 0.5 + 0.5);
        float foamRim = smoothstep(0.08, 0.01, depth);
        float foam = clamp(foamLine * 0.55 + foamRim * 0.78, 0.0, 0.9);
        vec3 foamColor = mix(vec3(0.76, 0.84, 0.82), uHorizonColor * 1.12, 0.35);
        col = mix(col, foamColor, foam * (0.45 + 0.55 * smoothstep(0.0, 0.4, L.y + 0.25)));

        float alpha = smoothstep(0.0, 0.14, depth) * mix(0.62, 0.94, depthFactor);
        alpha = clamp(alpha + foam * 0.28, 0.0, 0.96);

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

  const EMBER_MAX = 48;
  const ePos = new Float32Array(EMBER_MAX * 3);
  const eLife = new Float32Array(EMBER_MAX);
  const eVel = [];
  for (let i = 0; i < EMBER_MAX; i++) {
    ePos[i * 3 + 1] = -999;
    eLife[i] = 0;
    eVel.push({ vx: 0, vy: 0, vz: 0, max: 1 });
  }
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  const eMat = new THREE.PointsMaterial({
    color: 0xffb347,
    size: 0.14,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.Points(eGeo, eMat);
  embers.frustumCulled = false;
  scene.add(embers);

  let emberCursor = 0;
  let spawnCd = 0;

  function updateEmbers(dt, campfires) {
    spawnCd -= dt;
    if (spawnCd <= 0 && campfires.length) {
      spawnCd = 0.08;
      for (const f of campfires) {
        if (f.fuel <= 0) continue;
        const i = emberCursor;
        emberCursor = (emberCursor + 1) % EMBER_MAX;
        const y0 = getHeightAt(f.x, f.z) + 0.42;
        ePos[i * 3] = f.x + (Math.random() - 0.5) * 0.32;
        ePos[i * 3 + 1] = y0;
        ePos[i * 3 + 2] = f.z + (Math.random() - 0.5) * 0.32;
        eLife[i] = 0.001;
        eVel[i] = {
          vx: (Math.random() - 0.5) * 0.45,
          vy: 1.15 + Math.random() * 1.1,
          vz: (Math.random() - 0.5) * 0.45,
          max: 0.9 + Math.random() * 0.9,
        };
      }
    }

    let dirty = false;
    for (let i = 0; i < EMBER_MAX; i++) {
      if (eLife[i] <= 0) continue;
      eLife[i] += dt;
      if (eLife[i] >= eVel[i].max) {
        eLife[i] = 0;
        ePos[i * 3 + 1] = -999;
      } else {
        ePos[i * 3] += (eVel[i].vx + Math.sin(eLife[i] * 7 + i) * 0.2) * dt;
        ePos[i * 3 + 1] += eVel[i].vy * dt;
        ePos[i * 3 + 2] += (eVel[i].vz + Math.cos(eLife[i] * 6 + i) * 0.2) * dt;
      }
      dirty = true;
    }
    if (dirty) eGeo.attributes.position.needsUpdate = true;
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

// === 7. ГЛАВНЫЙ МОДУЛЬ ВИЗУАЛА v1.2 ===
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
  world.waterMesh.traverse((child) => {
    if (child.isMesh) {
      child.material = livingWaterMat;
      child.receiveShadow = false;
    }
  });

  const atmo = createAtmosphereParticles(scene, renderer);
  const rainLens = createRainLensOverlay();

  const detailMeshes = {
    grass: null,
    grassMax: 0,
    ferns: null,
    fernsMax: 0,
    flowers: null,
    flowersMax: 0,
    pebbles: null,
    pebblesMax: 0,
  };

  function buildGroundDetail() {
    const rng = createRng(202612);
    const half = world.WORLD_SIZE / 2 - 8;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    const GRASS_MAX = 14000;
    const grassGeo = createRichGrassGeometry();
    const grassMat = makeWindInstancedMaterial(shared, 0.42, 0.16, 0.84);
    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_MAX);
    grassMesh.castShadow = false;
    grassMesh.receiveShadow = true;

    const cBase = new THREE.Color(0x4b6e30);
    const cDry = new THREE.Color(0x7d7a3c);
    const cLush = new THREE.Color(0x345c27);

    let gCount = 0;
    for (let i = 0; i < GRASS_MAX * 2 && gCount < GRASS_MAX; i++) {
      const x = (rng() - 0.5) * half * 2;
      const z = (rng() - 0.5) * half * 2;
      if (getPondFactor(x, z) < 10.6) continue;
      const soil = getSoilAt(x, z);
      if (soil.id === 'water' || soil.id === 'sand') continue;
      if (soil.id === 'rocky' && rng() < 0.72) continue;
      if (soil.id === 'clay' && rng() < 0.42) continue;

      const y = getHeightAt(x, z);
      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      const s = 0.75 + rng() * 0.85;
      dummy.scale.set(s, s * (0.8 + rng() * 0.65), s);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(gCount, dummy.matrix);

      const t = rng();
      if (t < 0.55) col.copy(cBase).lerp(cLush, rng() * 0.65);
      else col.copy(cBase).lerp(cDry, rng() * 0.62);
      col.multiplyScalar(0.84 + rng() * 0.28);
      grassMesh.setColorAt(gCount, col);
      gCount++;
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    scene.add(grassMesh);
    detailMeshes.grass = grassMesh;
    detailMeshes.grassMax = gCount;

    const FERN_MAX = 1300;
    const fernGeo = createFernGeometry();
    const fernMat = makeWindInstancedMaterial(shared, 0.24, 0.08, 0.82);
    const fernMesh = new THREE.InstancedMesh(fernGeo, fernMat, FERN_MAX);
    fernMesh.castShadow = false;
    fernMesh.receiveShadow = true;

    const cFern1 = new THREE.Color(0x32632d);
    const cFern2 = new THREE.Color(0x4b7834);
    let fCount = 0;
    for (let i = 0; i < FERN_MAX * 3 && fCount < FERN_MAX; i++) {
      const x = (rng() - 0.5) * half * 2;
      const z = (rng() - 0.5) * half * 2;
      if (getPondFactor(x, z) < 11.2) continue;
      if (getSoilAt(x, z).id !== 'loam') continue;

      const y = getHeightAt(x, z);
      dummy.position.set(x, y - 0.01, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = 0.78 + rng() * 0.88;
      dummy.scale.set(s, s * (0.85 + rng() * 0.45), s);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(fCount, dummy.matrix);

      col.copy(cFern1).lerp(cFern2, rng()).multiplyScalar(0.85 + rng() * 0.25);
      fernMesh.setColorAt(fCount, col);
      fCount++;
    }
    fernMesh.instanceMatrix.needsUpdate = true;
    if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
    scene.add(fernMesh);
    detailMeshes.ferns = fernMesh;
    detailMeshes.fernsMax = fCount;

    const FLOWER_MAX = 550;
    const flowerGeo = new THREE.DodecahedronGeometry(0.055, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, FLOWER_MAX);
    const flowerPalette = [
      new THREE.Color(0xf2ecc8),
      new THREE.Color(0xebd26a),
      new THREE.Color(0x9cbbe3),
      new THREE.Color(0xe8a7b8),
    ];
    let flCount = 0;
    for (let i = 0; i < FLOWER_MAX * 3 && flCount < FLOWER_MAX; i++) {
      const x = (rng() - 0.5) * half * 2;
      const z = (rng() - 0.5) * half * 2;
      if (getPondFactor(x, z) < 11.0) continue;
      if (getSoilAt(x, z).id !== 'loam') continue;
      const y = getHeightAt(x, z);
      dummy.position.set(x, y + 0.16 + rng() * 0.12, z);
      dummy.rotation.set(rng(), rng() * 3, rng());
      dummy.scale.setScalar(0.75 + rng() * 0.65);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(flCount, dummy.matrix);
      flowerMesh.setColorAt(flCount, flowerPalette[Math.floor(rng() * flowerPalette.length)]);
      flCount++;
    }
    flowerMesh.instanceMatrix.needsUpdate = true;
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
    scene.add(flowerMesh);
    detailMeshes.flowers = flowerMesh;
    detailMeshes.flowersMax = flCount;

    const PEBBLE_MAX = 1100;
    const pebbleGeo = new THREE.OctahedronGeometry(0.09, 0);
    const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.05 });
    const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, PEBBLE_MAX);
    pebbleMesh.castShadow = false;
    pebbleMesh.receiveShadow = true;

    let pCount = 0;
    for (let i = 0; i < PEBBLE_MAX * 3 && pCount < PEBBLE_MAX; i++) {
      const x = (rng() - 0.5) * half * 2;
      const z = (rng() - 0.5) * half * 2;
      if (getPondFactor(x, z) < 7.6) continue;
      if (getSoilAt(x, z).id === 'loam' && rng() < 0.78) continue;

      const y = getHeightAt(x, z);
      dummy.position.set(x, y + 0.02, z);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      dummy.scale.set(0.6 + rng() * 1.1, 0.35 + rng() * 0.45, 0.6 + rng() * 1.1);
      dummy.updateMatrix();
      pebbleMesh.setMatrixAt(pCount, dummy.matrix);

      const shade = 0.4 + rng() * 0.34;
      col.setRGB(shade, shade * 0.99, shade * 0.95);
      pebbleMesh.setColorAt(pCount, col);
      pCount++;
    }
    pebbleMesh.instanceMatrix.needsUpdate = true;
    if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
    scene.add(pebbleMesh);
    detailMeshes.pebbles = pebbleMesh;
    detailMeshes.pebblesMax = pCount;

    applyPreset(gfx.getPreset());
  }

  function applyPreset(p) {
    shared.uWaterQuality.value = p.waterQuality;
    shared.uShaderLevel.value = p.shaderLevel;
    atmo.points.visible = p.particles;
    atmo.embers.visible = p.particles;
    atmo.mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    if (!p.rainLens) rainLens.clear();

    if (detailMeshes.grass) detailMeshes.grass.count = Math.floor(detailMeshes.grassMax * p.grassRatio);
    if (detailMeshes.ferns) detailMeshes.ferns.count = Math.floor(detailMeshes.fernsMax * p.fernRatio);
    if (detailMeshes.flowers) {
      const c = Math.floor(detailMeshes.flowersMax * p.flowerRatio);
      detailMeshes.flowers.count = c;
      detailMeshes.flowers.visible = c > 0;
    }
    if (detailMeshes.pebbles) detailMeshes.pebbles.count = Math.floor(detailMeshes.pebblesMax * p.pebbleRatio);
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

  let wetSmooth = 0;
  let lastDaylight = 1.0;

  function updateAtmosphere({ hour, daylight, atm, playerX, playerZ }) {
    lastDaylight = daylight;
    const p = gfx.getPreset();
    const golden = Math.max(0, 1 - Math.abs(daylight - 0.28) / 0.28);
    const night = 1 - daylight;

    sunLight.color.copy(colSunMoon).lerp(colSunNoon, daylight);
    if (golden > 0.02) sunLight.color.lerp(colSunGold, golden * 0.74);

    hemiLight.color.copy(colHemiSkyNight).lerp(colHemiSkyDay, daylight);
    if (golden > 0.02) hemiLight.color.lerp(colHemiSkyGold, golden * 0.45);
    hemiLight.groundColor.copy(colHemiGndNight).lerp(colHemiGndDay, daylight);

    sunLight.intensity = (0.34 + daylight * 1.55) * atm.sunMult;
    hemiLight.intensity = (0.32 + daylight * 0.56) * atm.hemiMult;
    scene.environmentIntensity = (0.15 + daylight * 0.58) * atm.hemiMult * p.envIntensityMult;

    const skyCol = colSkyNight.clone().lerp(colSkyDay, daylight);
    if (golden > 0.02) skyCol.lerp(colSkyGold, golden * 0.55);
    if (atm.tintMix > 0.01) skyCol.lerp(atm.tintColor, atm.tintMix * (0.35 + daylight * 0.65));

    scene.background.copy(skyCol);
    scene.fog.color.copy(skyCol);
    // В перспективной камере делаем туман чуть воздушнее, чтобы виднелась глубина леса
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

    const targetWet = rainIntensity > 0.05 ? Math.min(1, rainIntensity * 1.15) : 0;
    wetSmooth += (targetWet - wetSmooth) * Math.min(1, dt * (targetWet > wetSmooth ? 0.55 : 0.14));
    shared.uWetness.value = wetSmooth;

    shared.uWind.value = p.wind ? 0.85 + rainIntensity * 1.45 : 0.0;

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
    });

    if (p.particles) {
      atmo.mat.uniforms.uTime.value = shared.uTime.value;
      atmo.mat.uniforms.uRain.value = rainIntensity;
      atmo.mat.uniforms.uCenter.value.set(playerX, playerY, playerZ);
      atmo.updateEmbers(dt, campfires);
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