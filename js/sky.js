import * as THREE from 'three';

export function createSkyDome(scene) {
  const geo = new THREE.SphereGeometry(240, 32, 20);

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSkyTop: { value: new THREE.Color(0x28568a) },
    uSkyHorizon: { value: new THREE.Color(0xaec8d6) },
    uGroundColor: { value: new THREE.Color(0x1f2b22) },
    uDaylight: { value: 1.0 },
    uRain: { value: 0.0 },
    uQuality: { value: 1.0 },
    uLightning: { value: 0.0 },
    uFog: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uGroundColor;
      uniform float uDaylight;
      uniform float uRain;
      uniform float uQuality;
      uniform float uLightning;
      uniform float uFog;

      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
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

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += noise2(p) * a;
          p = p * 2.04 + vec2(7.1, 3.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;

        // Градиент купола неба
        vec3 col;
        if (h >= 0.0) {
          float zen = pow(clamp(h, 0.0, 1.0), 0.52);
          col = mix(uSkyHorizon, uSkyTop, zen);
        } else {
          col = mix(uSkyHorizon, uGroundColor, clamp(-h * 3.5, 0.0, 1.0));
        }

        // Солнце, тёплое рассеивание и закатный ореол
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);
        float fogBlock = 1.0 - uFog * 0.72;
        float sunVis = smoothstep(0.02, 0.25, uDaylight) * (1.0 - uRain * 0.82) * fogBlock;

        float halo = pow(sunDot, 7.0) * 0.38 + pow(sunDot, 48.0) * 0.55;
        col += uSunColor * halo * sunVis;

        float disc = smoothstep(0.9982, 0.9994, sunDot);
        col += uSunColor * disc * 2.8 * sunVis;

        // Плывущие облака
        if (h > 0.02 && uQuality > 0.25) {
          vec2 cloudUV = dir.xz / (h + 0.16) * 1.15;
          cloudUV += vec2(uTime * 0.012, uTime * 0.007);
          float c1 = uQuality > 1.5 ? fbm(cloudUV) : (noise2(cloudUV) * 0.65 + noise2(cloudUV * 2.1) * 0.35);
          float c2 = uQuality > 1.5 ? fbm(cloudUV * 2.3 - vec2(uTime * 0.018, -uTime * 0.01)) : noise2(cloudUV * 2.3 - vec2(uTime * 0.015, 0.0));
          float cloudRaw = c1 * 0.72 + c2 * 0.28;

          float cover = mix(0.50, 0.22, uRain);
          float cloudMask = smoothstep(cover, cover + 0.28, cloudRaw);
          cloudMask *= smoothstep(0.02, 0.20, h);

          vec3 cloudBright = mix(vec3(0.18, 0.24, 0.34), vec3(0.98, 0.96, 0.92), uDaylight);
          cloudBright = mix(cloudBright, uSunColor * 1.15, pow(sunDot, 3.0) * 0.55 * sunVis);
          vec3 cloudDark = mix(vec3(0.08, 0.12, 0.18), vec3(0.52, 0.58, 0.62), uDaylight);
          cloudDark = mix(cloudDark, vec3(0.22, 0.26, 0.30), uRain * 0.78);

          float lit = smoothstep(0.35, 0.8, c2) * (1.0 - uRain * 0.65);
          vec3 cloudCol = mix(cloudDark, cloudBright, lit);
          col = mix(col, cloudCol, cloudMask * mix(0.76, 0.95, uRain));
        }

        // Звёзды ясной ночью
        float nightAmt = clamp(1.0 - uDaylight * 2.4, 0.0, 1.0) * (1.0 - uRain * 0.9) * fogBlock;
        if (nightAmt > 0.02 && h > 0.08) {
          vec2 starGrid = floor(dir.xz / (h + 0.25) * 140.0);
          float s = hash21(starGrid);
          if (s > 0.993) {
            float tw = 0.55 + 0.45 * sin(uTime * 2.4 + s * 200.0);
            col += vec3(0.85, 0.92, 1.0) * tw * nightAmt * smoothstep(0.08, 0.35, h);
          }
        }

        // Вспышка молнии в грозовом небе
        if (uLightning > 0.005) {
          vec3 flashCol = vec3(0.84, 0.91, 1.0);
          float domeGlow = smoothstep(-0.04, 0.62, h);
          col = mix(col, flashCol, clamp(uLightning * 0.62 * domeGlow, 0.0, 0.84));
          col += flashCol * uLightning * 0.42 * domeGlow;
        }

        // Плотная пелена тумана у горизонта
        if (uFog > 0.01) {
          float fogVeil = smoothstep(0.58, 0.01, h) * clamp(uFog, 0.0, 1.0);
          col = mix(col, uSkyHorizon, fogVeil * 0.88);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  scene.add(mesh);

  const topDay = new THREE.Color(0x285a8f);
  const topGolden = new THREE.Color(0x4b4c6e);
  const topNight = new THREE.Color(0x09111c);
  const topRain = new THREE.Color(0x3a464d);

  function update({
    dt,
    sunDir,
    daylight,
    rainIntensity,
    playerX,
    playerZ,
    horizonColor,
    sunColor,
    quality = 1,
    lightning = 0,
    fogAmount = 0,
  }) {
    uniforms.uTime.value += dt;
    uniforms.uQuality.value = quality;
    uniforms.uSunDir.value.copy(sunDir).normalize();
    uniforms.uSunColor.value.copy(sunColor);
    uniforms.uSkyHorizon.value.copy(horizonColor);
    uniforms.uDaylight.value = daylight;
    uniforms.uRain.value = rainIntensity;
    uniforms.uLightning.value = lightning;
    uniforms.uFog.value = fogAmount;

    const golden = Math.max(0, 1 - Math.abs(daylight - 0.28) / 0.28);
    uniforms.uSkyTop.value.copy(topNight).lerp(topDay, daylight);
    if (golden > 0.02) uniforms.uSkyTop.value.lerp(topGolden, golden * 0.5);
    if (rainIntensity > 0.02) uniforms.uSkyTop.value.lerp(topRain, rainIntensity * 0.72);

    mesh.position.set(playerX, 0, playerZ);
  }

  return { mesh, update };
}