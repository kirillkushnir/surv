import * as THREE from 'three';
import { mergeGroupByMaterial } from './meshMerge.js';
import {
  WATER_LEVEL,
  getHeightAt,
  getPondFactor,
  getNearestPondCenter,
} from './world.js';

// === ДЕРЕВЯННЫЙ ПЛОТ ДЛЯ РЕКИ И ОЗЕРА (v1.8) ===

const CARGO_MAX_ITEMS = 20;
const CARGO_MAX_TOOLS = 2;

const MATS = {
  log: new THREE.MeshStandardMaterial({ color: 0x62442c, roughness: 0.92, flatShading: true }),
  logDark: new THREE.MeshStandardMaterial({ color: 0x4c3422, roughness: 0.94, flatShading: true }),
  rope: new THREE.MeshStandardMaterial({ color: 0xc8b082, roughness: 0.85 }),
  crate: new THREE.MeshStandardMaterial({ color: 0x735235, roughness: 0.9, flatShading: true }),
  crateTrim: new THREE.MeshStandardMaterial({ color: 0x4f3823, roughness: 0.92, flatShading: true }),
  paddle: new THREE.MeshStandardMaterial({ color: 0x856040, roughness: 0.86, flatShading: true }),
  hitbox: new THREE.MeshBasicMaterial({ visible: false }),
};

const GEO = {
  log: new THREE.CylinderGeometry(0.16, 0.17, 2.75, 7),
  beam: new THREE.CylinderGeometry(0.085, 0.085, 1.88, 6),
  rope: new THREE.BoxGeometry(1.94, 0.06, 0.08),
  box: new THREE.BoxGeometry(1, 1, 1),
  paddleShaft: new THREE.CylinderGeometry(0.032, 0.032, 1.75, 6),
  paddleBlade: new THREE.BoxGeometry(0.24, 0.035, 0.56),
  hit: new THREE.BoxGeometry(2.15, 0.85, 2.9),
};

function injectRaftStyles() {
  if (document.getElementById('wild-raft-styles')) return;
  const st = document.createElement('style');
  st.id = 'wild-raft-styles';
  st.textContent = `
    .raft-hud-bar {
      position: fixed;
      left: 50%;
      bottom: calc(var(--safe-bottom, 0px) + 18px);
      transform: translateX(-50%);
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: center;
      flex-wrap: nowrap;
      gap: 8px;
      max-width: calc(100vw - var(--safe-left, 0px) - var(--safe-right, 0px) - 24px);
      z-index: 14;
      pointer-events: auto;
    }
    .raft-hud-bar.hidden,
    body.in-main-menu .raft-hud-bar { display: none !important; }
    .raft-hud-btn {
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid rgba(182, 224, 152, 0.45);
      background: rgba(24, 34, 28, 0.88);
      color: #edf5e8;
      font: 600 12px/1.15 system-ui, -apple-system, sans-serif;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .raft-hud-btn.accent {
      background: rgba(86, 134, 66, 0.92);
      border-color: rgba(169, 228, 128, 0.72);
      color: #f4faef;
    }
    .raft-hud-btn:active { transform: scale(0.96); }

    /* Портретная ориентация и узкие телефоны (375–430px): поднимаем строго НАД джойстиком, «Бег» и слотами рук (включая доп. кнопки «Попить»/«Факел») */
    @media (orientation: portrait), (max-width: 640px) {
      .raft-hud-bar {
        bottom: calc(var(--safe-bottom, 0px) + 230px);
        gap: 8px;
      }
      .raft-hud-btn {
        padding: 8px 12px;
        font-size: 12px;
      }
    }

    /* Альбомная ориентация: аккуратно по центру между джойстиком/«Бег» слева и правым блоком кнопок */
    @media (orientation: landscape) {
      .raft-hud-bar {
        bottom: calc(var(--safe-bottom, 0px) + 18px);
        gap: 8px;
      }
      .raft-hud-btn {
        padding: 7px 13px;
        font-size: 12px;
      }
    }
  `;
  document.head.appendChild(st);
}

function buildRaftMesh() {
  const g = new THREE.Group();

  // 5 связанных брёвен корпуса
  for (let i = -2; i <= 2; i++) {
    const log = new THREE.Mesh(GEO.log, i % 2 === 0 ? MATS.log : MATS.logDark);
    log.rotation.x = Math.PI / 2;
    const lenScale = 1 - Math.abs(i) * 0.045;
    log.scale.set(1, lenScale, 1);
    log.position.set(i * 0.34, 0.02, 0);
    log.castShadow = true;
    log.receiveShadow = true;
    g.add(log);
  }

  // 2 поперечные балки и верёвочная обвязка
  for (const bz of [-0.88, 0.88]) {
    const beam = new THREE.Mesh(GEO.beam, MATS.logDark);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(0, 0.16, bz);
    beam.castShadow = true;
    g.add(beam);

    const rope = new THREE.Mesh(GEO.rope, MATS.rope);
    rope.position.set(0, 0.19, bz);
    g.add(rope);
  }

  // Бортовой грузовой ящик на корме
  const crate = new THREE.Group();
  crate.position.set(0, 0.38, -0.78);
  const cBody = new THREE.Mesh(GEO.box, MATS.crate);
  cBody.scale.set(0.86, 0.44, 0.56);
  cBody.castShadow = true;
  cBody.receiveShadow = true;
  crate.add(cBody);

  const cLid = new THREE.Mesh(GEO.box, MATS.crateTrim);
  cLid.scale.set(0.9, 0.07, 0.6);
  cLid.position.y = 0.24;
  cLid.castShadow = true;
  crate.add(cLid);
  g.add(crate);

  // Весло, лежащее на левом борту (видно, когда игрок не плывёт или рыбачит)
  const paddle = new THREE.Group();
  paddle.position.set(0.74, 0.24, 0.18);
  const shaft = new THREE.Mesh(GEO.paddleShaft, MATS.paddle);
  shaft.rotation.x = Math.PI / 2;
  paddle.add(shaft);
  const blade = new THREE.Mesh(GEO.paddleBlade, MATS.paddle);
  blade.position.set(0, 0, -0.82);
  paddle.add(blade);
  g.add(paddle);

  // Активное весло для гребли в локальных координатах плота (справа перед игроком, лопастью вниз в воду)
  const oarPivot = new THREE.Group();
  oarPivot.position.set(-0.34, 1.04, 0.28);
  oarPivot.rotation.set(0, 0, -0.52);
  const oarShaft = new THREE.Mesh(GEO.paddleShaft, MATS.paddle);
  oarShaft.position.set(0, -0.45, 0);
  oarShaft.castShadow = true;
  oarPivot.add(oarShaft);
  const oarGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.14, 6), MATS.crateTrim);
  oarGrip.rotation.z = Math.PI / 2;
  oarGrip.position.set(0, 0.41, 0);
  oarPivot.add(oarGrip);
  const oarBlade = new THREE.Mesh(GEO.paddleBlade, MATS.paddle);
  oarBlade.rotation.x = Math.PI / 2;
  oarBlade.position.set(0, -1.26, 0);
  oarBlade.castShadow = true;
  oarPivot.add(oarBlade);
  oarPivot.visible = false;
  g.add(oarPivot);

  const hit = new THREE.Mesh(GEO.hit, MATS.hitbox);
  hit.position.y = 0.32;
  g.add(hit);

  mergeGroupByMaterial(g, { skipSet: new Set([paddle, oarPivot, hit]) });
  mergeGroupByMaterial(paddle);
  mergeGroupByMaterial(oarPivot);

  g.userData.paddle = paddle;
  g.userData.oarPivot = oarPivot;
  return g;
}

export function createRaftSystem(ctx) {
  const {
    scene,
    world,
    state,
    playerMesh,
    showToast,
    addItem,
    consumeOldestRawFish,
    placeToolIntoBestSlot,
    getTotalResources,
    getResourceCapacity,
    updateInventoryBadge,
    syncPlayerVisuals,
    openActionMenu,
    playerAnim,
    gainSkill,
    getBestTool,
    startFishing,
    clamp,
    isClimbing,
    isSleeping,
  } = ctx;

  injectRaftStyles();

  const rafts = [];
  let activeRaft = null;
  let rowPhase = 0;
  let prevRowSin = 0;
  let wakeTimer = 0;
  let edgeWarnCd = 0;

  const motionState = {
    sailing: false,
    rowing: false,
    rowPhase: 0,
    rowIntensity: 0,
    roll: 0,
    pitch: 0,
    fishing: false,
  };

  // === МЯГКИЕ ПУЛЫ ПЕНЫ (КИЛЬВАТЕР) И БРЫЗГ ВЕСЛА (0 кубиков, макс. 2 draw calls) ===
  function createFoamTexture(size = 128) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const half = size * 0.5;
    const blobs = [
      [0, 0, 0.44, 0.52],
      [-0.16, 0.08, 0.28, 0.36],
      [0.15, -0.1, 0.26, 0.34],
      [0.08, 0.16, 0.22, 0.28],
    ];
    for (const [ox, oy, rad, a] of blobs) {
      const bx = half + ox * size;
      const by = half + oy * size;
      const br = rad * size;
      const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
      g.addColorStop(0.0, `rgba(244, 252, 255, ${a})`);
      g.addColorStop(0.55, `rgba(204, 234, 242, ${(a * 0.45).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(180, 222, 236, 0.0)');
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

  function createDropletTexture(size = 64) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const half = size * 0.5;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, 'rgba(248, 254, 255, 0.96)');
    g.addColorStop(0.42, 'rgba(196, 234, 246, 0.72)');
    g.addColorStop(0.78, 'rgba(145, 206, 228, 0.24)');
    g.addColorStop(1.0, 'rgba(130, 196, 220, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // 1. Кильватерный след пены за кормой (1 InstancedMesh)
  const WAKE_MAX = 40;
  const wakeGeo = new THREE.PlaneGeometry(0.92, 0.92);
  wakeGeo.rotateX(-Math.PI / 2);
  const wakeAlphas = new Float32Array(WAKE_MAX);
  const wakeAlphaAttr = new THREE.InstancedBufferAttribute(wakeAlphas, 1);
  wakeGeo.setAttribute('aAlpha', wakeAlphaAttr);
  const wakeFoamTex = createFoamTexture(128);
  const wakeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: wakeFoamTex } },
    vertexShader: `
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a * vAlpha;
        if (a <= 0.01) discard;
        gl_FragColor = vec4(tex.rgb, a);
      }
    `,
  });
  const wakeMesh = new THREE.InstancedMesh(wakeGeo, wakeMat, WAKE_MAX);
  wakeMesh.count = 0;
  wakeMesh.visible = false;
  wakeMesh.frustumCulled = false;
  wakeMesh.renderOrder = 2;
  wakeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(wakeMesh);

  const wakePool = [];
  for (let i = 0; i < WAKE_MAX; i++) {
    wakePool.push({ x: 0, z: 0, vx: 0, vz: 0, rot: 0, scale: 0.5, life: 0, max: 1.5 });
  }
  let wakeCursor = 0;
  const wakeDummy = new THREE.Object3D();

  function spawnWakePair(r, speedFactor) {
    const fwdX = Math.sin(r.rotY);
    const fwdZ = Math.cos(r.rotY);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    for (const side of [-1, 1]) {
      const w = wakePool[wakeCursor];
      wakeCursor = (wakeCursor + 1) % WAKE_MAX;
      w.x = r.x - fwdX * 1.18 + rightX * side * 0.58 + (Math.random() - 0.5) * 0.14;
      w.z = r.z - fwdZ * 1.18 + rightZ * side * 0.58 + (Math.random() - 0.5) * 0.14;
      w.vx = (rightX * side * 0.42 - fwdX * 0.25) * speedFactor;
      w.vz = (rightZ * side * 0.42 - fwdZ * 0.25) * speedFactor;
      w.rot = Math.random() * Math.PI * 2;
      w.scale = 0.42 + Math.random() * 0.16;
      w.life = 0.001;
      w.max = 1.35 + Math.random() * 0.45;
    }
  }

  // 2. Мягкие мелкие брызги в точке входа весла в воду (1 Points)
  const SPRAY_MAX = 48;
  const spPos = new Float32Array(SPRAY_MAX * 3);
  const spAlpha = new Float32Array(SPRAY_MAX);
  const spSize = new Float32Array(SPRAY_MAX);
  const spLife = new Float32Array(SPRAY_MAX);
  const spVel = [];
  for (let i = 0; i < SPRAY_MAX; i++) {
    spPos[i * 3 + 1] = -999;
    spVel.push({ vx: 0, vy: 0, vz: 0, max: 0.5, baseSize: 0.1 });
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('aAlpha', new THREE.BufferAttribute(spAlpha, 1));
  spGeo.setAttribute('aSize', new THREE.BufferAttribute(spSize, 1));
  const spTex = createDropletTexture(64);
  const spMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uMap: { value: spTex } },
    vertexShader: `
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * (270.0 / max(1.5, -mv.z)), 2.0, 34.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a <= 0.01) discard;
        gl_FragColor = vec4(tex.rgb, a);
      }
    `,
  });
  const sprayPoints = new THREE.Points(spGeo, spMat);
  sprayPoints.frustumCulled = false;
  sprayPoints.visible = false;
  scene.add(sprayPoints);
  let sprayCursor = 0;

  function spawnPaddleSpray(x, z, r, count = 7) {
    const fwdX = Math.sin(r.rotY);
    const fwdZ = Math.cos(r.rotY);
    for (let i = 0; i < count; i++) {
      const idx = sprayCursor;
      sprayCursor = (sprayCursor + 1) % SPRAY_MAX;
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.35 + Math.random() * 0.85;
      spPos[idx * 3] = x + (Math.random() - 0.5) * 0.22;
      spPos[idx * 3 + 1] = WATER_LEVEL + 0.04 + Math.random() * 0.08;
      spPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.22;
      spLife[idx] = 0.001;
      const baseSize = 0.1 + Math.random() * 0.12;
      spSize[idx] = baseSize;
      spAlpha[idx] = 0.78;
      spVel[idx] = {
        vx: Math.cos(ang) * spd - fwdX * 0.45,
        vy: 0.95 + Math.random() * 1.05,
        vz: Math.sin(ang) * spd - fwdZ * 0.45,
        max: 0.36 + Math.random() * 0.22,
        baseSize,
      };
    }
    sprayPoints.visible = true;
    spGeo.attributes.position.needsUpdate = true;
    spGeo.attributes.aAlpha.needsUpdate = true;
    spGeo.attributes.aSize.needsUpdate = true;
  }

  function updateWaterEffects(dt) {
    // Обновляем кильватерную пену
    let wakeWrite = 0;
    let wakeDirty = false;
    for (let i = 0; i < WAKE_MAX; i++) {
      const w = wakePool[i];
      if (w.life <= 0) continue;
      wakeDirty = true;
      w.life += dt;
      const ratio = w.life / w.max;
      if (ratio >= 1) {
        w.life = 0;
        continue;
      }
      w.x += w.vx * dt;
      w.z += w.vz * dt;
      const curScale = w.scale + ratio * 1.45;
      wakeDummy.position.set(w.x, WATER_LEVEL + 0.025, w.z);
      wakeDummy.rotation.set(0, w.rot, 0);
      wakeDummy.scale.set(curScale, 1, curScale);
      wakeDummy.updateMatrix();
      wakeMesh.setMatrixAt(wakeWrite, wakeDummy.matrix);
      const fadeIn = Math.min(1, ratio * 5.0);
      const fadeOut = (1 - ratio) * (1 - ratio);
      wakeAlphas[wakeWrite] = fadeIn * fadeOut * 0.56;
      wakeWrite++;
    }
    wakeMesh.count = wakeWrite;
    wakeMesh.visible = wakeWrite > 0;
    if (wakeDirty && wakeWrite > 0) {
      wakeMesh.instanceMatrix.needsUpdate = true;
      wakeAlphaAttr.needsUpdate = true;
    }

    // Обновляем мягкие капли брызг
    let sprayActive = 0;
    let sprayDirty = false;
    for (let i = 0; i < SPRAY_MAX; i++) {
      if (spLife[i] <= 0) continue;
      sprayDirty = true;
      spLife[i] += dt;
      const ratio = spLife[i] / spVel[i].max;
      if (ratio >= 1) {
        spLife[i] = 0;
        spAlpha[i] = 0;
        spPos[i * 3 + 1] = -999;
      } else {
        sprayActive++;
        spVel[i].vy -= 5.2 * dt;
        spPos[i * 3] += spVel[i].vx * dt;
        spPos[i * 3 + 1] += spVel[i].vy * dt;
        spPos[i * 3 + 2] += spVel[i].vz * dt;
        spSize[i] = spVel[i].baseSize * (1 + ratio * 0.55);
        spAlpha[i] = (1 - ratio) * (1 - ratio) * 0.8;
      }
    }
    sprayPoints.visible = sprayActive > 0;
    if (sprayDirty) {
      spGeo.attributes.position.needsUpdate = true;
      spGeo.attributes.aAlpha.needsUpdate = true;
      spGeo.attributes.aSize.needsUpdate = true;
    }
  }

  // Компактная панель управления, появляющаяся только во время плавания
  const hudBar = document.createElement('div');
  hudBar.className = 'raft-hud-bar hidden';
  hudBar.innerHTML = `
    <button type="button" id="raft-btn-land" class="raft-hud-btn accent">Сойти на берег</button>
    <button type="button" id="raft-btn-menu" class="raft-hud-btn">Плот / Ящик</button>
  `;
  document.body.appendChild(hudBar);

  hudBar.querySelector('#raft-btn-land').onclick = () => {
    if (activeRaft) tryDisembark(activeRaft);
  };
  hudBar.querySelector('#raft-btn-menu').onclick = () => {
    if (activeRaft) interactWithRaft(activeRaft);
  };

  function hasOpenOverlay() {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false;
    if (document.body && document.body.classList && document.body.classList.contains('in-main-menu')) {
      return true;
    }
    return !!document.querySelector(
      '.radial-overlay:not(.hidden), .menu-overlay:not(.hidden), #sleep-overlay:not(.hidden)'
    );
  }

  function syncHudBar() {
    const show = !!activeRaft && !(isSleeping && isSleeping()) && !hasOpenOverlay();
    hudBar.classList.toggle('hidden', !show);
  }

  // Невидимый барьер края карты — на 22 м до конца геометрии (320 м), чтобы край полностью растворялся в тумане
  const EDGE_LIMIT = world.PLAYABLE_HALF_LIMIT ?? world.WORLD_SIZE / 2 - 24;
  const HARD_EDGE = world.WORLD_SIZE / 2 - 3;

  function isWaterPoint(x, z, margin = 0.04) {
    if (Math.abs(x) > HARD_EDGE || Math.abs(z) > HARD_EDGE) return false;
    return getHeightAt(x, z) <= WATER_LEVEL + margin;
  }

  // Раздельный кламп по одной оси: никогда не блокирует движение в сторону центра карты,
  // даже если плот оказался за барьером (например, из старого сохранения)
  function clampStepAxis(cur, next) {
    if (Math.abs(next) <= EDGE_LIMIT) return { val: next, blocked: false };
    if (Math.abs(next) < Math.abs(cur)) return { val: next, blocked: false };
    if (Math.abs(cur) <= EDGE_LIMIT) {
      return { val: Math.sign(next) * EDGE_LIMIT, blocked: true };
    }
    return { val: cur, blocked: true };
  }

  // Авто-спасение плота, оказавшегося за границей карты (в т.ч. при загрузке старых сохранений)
  function rescueWaterPoint(x, z) {
    const safeLimit = EDGE_LIMIT - 4;
    if (
      Math.abs(x) <= EDGE_LIMIT - 1 &&
      Math.abs(z) <= EDGE_LIMIT - 1 &&
      getHeightAt(x, z) <= WATER_LEVEL + 0.05
    ) {
      return { x, z, rescued: false };
    }
    const bx = THREE.MathUtils.clamp(x, -safeLimit, safeLimit);
    const bz = THREE.MathUtils.clamp(z, -safeLimit, safeLimit);
    if (getHeightAt(bx, bz) <= WATER_LEVEL - 0.06) {
      return { x: bx, z: bz, rescued: true };
    }
    for (let rad = 2; rad <= 56; rad += 2.5) {
      let best = null;
      let bestDepth = -Infinity;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const tx = bx + Math.cos(ang) * rad;
        const tz = bz + Math.sin(ang) * rad;
        if (Math.abs(tx) > safeLimit || Math.abs(tz) > safeLimit) continue;
        const depth = WATER_LEVEL - getHeightAt(tx, tz);
        if (depth >= 0.06 && depth > bestDepth) {
          bestDepth = depth;
          best = { x: tx, z: tz, rescued: true };
        }
      }
      if (best) return best;
    }
    return { x: bx, z: bz, rescued: true };
  }

  function isWalkableShore(x, z, edgeCap = EDGE_LIMIT) {
    if (Math.abs(x) > edgeCap || Math.abs(z) > edgeCap) return false;
    if (getPondFactor(x, z) < 7.35 || getHeightAt(x, z) < WATER_LEVEL + 0.02) return false;
    for (let i = 0; i < world.colliders.length; i++) {
      const c = world.colliders[i];
      if (Math.hypot(x - c.x, z - c.z) < c.radius + 0.42) return false;
    }
    return true;
  }

  // Поиск точки на воде перед игроком или у ближайшего берега для спуска плота
  function getPlacementSpot() {
    const dirs = [
      state.rotY,
      state.rotY + 0.45,
      state.rotY - 0.45,
      state.rotY + 0.9,
      state.rotY - 0.9,
    ];
    const pond = getNearestPondCenter ? getNearestPondCenter(state.x, state.z) : null;
    if (pond && Number.isFinite(pond.x)) {
      dirs.push(Math.atan2(pond.x - state.x, pond.z - state.z));
    }

    for (const ang of dirs) {
      for (let d = 2.0; d <= 5.6; d += 0.6) {
        const wx = state.x + Math.sin(ang) * d;
        const wz = state.z + Math.cos(ang) * d;
        if (Math.abs(wx) <= EDGE_LIMIT && Math.abs(wz) <= EDGE_LIMIT && getHeightAt(wx, wz) < WATER_LEVEL - 0.06) {
          const overlaps = rafts.some((r) => Math.hypot(r.x - wx, r.z - wz) < 2.6);
          if (!overlaps) {
            return { ok: true, x: wx, z: wz, rotY: ang };
          }
        }
      }
    }
    return { ok: false, x: state.x, z: state.z, rotY: state.rotY };
  }

  function validateSpot(spot) {
    if (!spot || !spot.ok) {
      showToast('Подойди ближе к воде (реке или озеру), чтобы спустить плот');
      return false;
    }
    return true;
  }

  function createRaft(x, z, rotY = 0, extra = null) {
    const mesh = buildRaftMesh();
    mesh.position.set(x, WATER_LEVEL, z);
    mesh.rotation.y = rotY;

    const data = {
      id: `raft_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'raft',
      name: 'Деревянный плот',
      mesh,
      x,
      z,
      rotY,
      radius: 1.45,
      bobSeed: Math.random() * Math.PI * 2,
      cargoItems: extra?.cargoItems ? { ...extra.cargoItems } : {},
      cargoTools: Array.isArray(extra?.cargoTools) ? extra.cargoTools.map((t) => ({ ...t })) : [],
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    rafts.push(data);
    return data;
  }

  function removeRaft(raft) {
    if (activeRaft === raft) {
      activeRaft = null;
      syncHudBar();
    }
    const idx = rafts.indexOf(raft);
    if (idx !== -1) rafts.splice(idx, 1);
    world.removeInteractable(raft);
  }

  function getCargoCount(raft) {
    return Object.values(raft.cargoItems || {}).reduce((a, b) => a + Math.max(0, b), 0);
  }

  function findDisembarkPoint(raft) {
    const radii = [1.6, 2.3, 3.0, 3.8, 4.6, 5.5, 6.4, 7.2];
    const caps = [EDGE_LIMIT, HARD_EDGE];

    for (const cap of caps) {
      let best = null;
      let bestScore = Infinity;
      for (const r of radii) {
        for (let i = 0; i < 20; i++) {
          const ang = raft.rotY + (i / 20) * Math.PI * 2;
          const tx = raft.x + Math.sin(ang) * r;
          const tz = raft.z + Math.cos(ang) * r;
          if (!isWalkableShore(tx, tz, cap)) continue;
          const score = r + Math.abs(Math.atan2(Math.sin(ang - state.rotY), Math.cos(ang - state.rotY))) * 0.3;
          if (score < bestScore) {
            bestScore = score;
            best = { x: tx, z: tz };
          }
        }
        if (best) return best;
      }
    }
    return null;
  }

  function boardRaft(raft) {
    if (isClimbing && isClimbing()) return showToast('Сначала слезь с дерева');
    if (state.fishing) return showToast('Сначала смотай удочку');
    activeRaft = raft;
    state.x = raft.x;
    state.z = raft.z;
    state.rotY = raft.rotY;
    playerMesh.position.set(raft.x, WATER_LEVEL + 0.18, raft.z);
    playerMesh.rotation.y = state.rotY;
    syncHudBar();
    showToast('Ты на плоту! Управляй джойстиком/WASD — на воде хищники не достанут');
  }

  function tryDisembark(raft) {
    if (state.fishing) return showToast('Сначала смотай удочку');
    const pt = findDisembarkPoint(raft);
    if (!pt) {
      showToast('Подплыви ближе к сухому берегу, чтобы сойти с плота');
      return false;
    }
    activeRaft = null;
    state.x = pt.x;
    state.z = pt.z;
    const py = getHeightAt(pt.x, pt.z);
    playerMesh.position.set(pt.x, py, pt.z);
    playerMesh.rotation.set(0, state.rotY, 0);
    syncHudBar();
    showToast('Ты пристал к берегу и сошёл с плота');
    return true;
  }

  function forceExit() {
    if (!activeRaft) return;
    activeRaft = null;
    syncHudBar();
  }

  // === БОРТОВОЙ ЯЩИК ПЛОТА ===
  function openCargoDeposit(raft) {
    const used = getCargoCount(raft);
    const free = Math.max(0, CARGO_MAX_ITEMS - used);
    const actions = [];

    const entries = Object.entries(state.inventory).filter(([, c]) => c > 0);
    for (const [name, cnt] of entries) {
      if (free <= 0) break;
      const moveAllCount = Math.min(cnt, free);
      const act = {
        label: `Положить: ${name} (${cnt})`,
        hint: '1 шт в ящик',
        run: () => {
          if (name === 'Сырая рыба') consumeOldestRawFish();
          else state.inventory[name]--;
          raft.cargoItems[name] = (raft.cargoItems[name] || 0) + 1;
          updateInventoryBadge();
          syncPlayerVisuals();
          openCargoDeposit(raft);
        },
      };
      if (moveAllCount > 1) {
        act.allLabel = `Всё ×${moveAllCount}`;
        act.runAll = () => {
          const curCnt = state.inventory[name] || 0;
          const curFree = Math.max(0, CARGO_MAX_ITEMS - getCargoCount(raft));
          const qty = Math.min(curCnt, curFree);
          if (qty <= 0) return;
          if (name === 'Сырая рыба') {
            for (let k = 0; k < qty; k++) consumeOldestRawFish();
          } else {
            state.inventory[name] = Math.max(0, curCnt - qty);
          }
          raft.cargoItems[name] = (raft.cargoItems[name] || 0) + qty;
          updateInventoryBadge();
          syncPlayerVisuals();
          openCargoDeposit(raft);
        };
      }
      actions.push(act);
    }

    if (raft.cargoTools.length < CARGO_MAX_TOOLS) {
      for (const tool of state.tools) {
        if (tool.toolType === 'torch' && tool.lit) continue;
        actions.push({
          label: `Положить инструмент: ${tool.name}`,
          hint: `кач. ${tool.quality}%`,
          run: () => {
            state.tools = state.tools.filter((t) => t.uid !== tool.uid);
            raft.cargoTools.push({ ...tool, slot: 'raft' });
            updateInventoryBadge();
            syncPlayerVisuals();
            openCargoDeposit(raft);
          },
        });
      }
    }

    actions.push({
      label: '← Назад к плоту',
      hint: `${used}/${CARGO_MAX_ITEMS}`,
      run: () => interactWithRaft(raft),
    });

    openActionMenu(
      'Загрузить на плот',
      `Ящик: ${used}/${CARGO_MAX_ITEMS} · Инструменты: ${raft.cargoTools.length}/${CARGO_MAX_TOOLS}`,
      actions
    );
  }

  function openCargoWithdraw(raft) {
    const actions = [];

    for (const [name, cnt] of Object.entries(raft.cargoItems || {})) {
      if (cnt <= 0) continue;
      const act = {
        label: `Забрать: ${name} ×${cnt}`,
        hint: 'взять 1 шт',
        accent: true,
        run: () => {
          if (getTotalResources() >= getResourceCapacity()) {
            return showToast('В руках и рюкзаке нет места');
          }
          raft.cargoItems[name]--;
          if (raft.cargoItems[name] <= 0) delete raft.cargoItems[name];
          addItem(name, 1);
          openCargoWithdraw(raft);
        },
      };
      if (cnt > 1) {
        act.allLabel = 'Всё';
        act.runAll = () => {
          const freeCap = Math.max(0, getResourceCapacity() - getTotalResources());
          if (freeCap <= 0) {
            return showToast('В руках и рюкзаке нет места');
          }
          const avail = raft.cargoItems[name] || 0;
          const qty = Math.min(avail, freeCap);
          if (qty <= 0) return;
          raft.cargoItems[name] = avail - qty;
          if (raft.cargoItems[name] <= 0) delete raft.cargoItems[name];
          addItem(name, qty);
          openCargoWithdraw(raft);
        };
      }
      actions.push(act);
    }

    for (let i = 0; i < raft.cargoTools.length; i++) {
      const tool = raft.cargoTools[i];
      actions.push({
        label: `Забрать: ${tool.name}`,
        hint: `кач. ${tool.quality}%`,
        accent: true,
        run: () => {
          const ok = placeToolIntoBestSlot({ ...tool }, false);
          if (ok) {
            raft.cargoTools.splice(i, 1);
            openCargoWithdraw(raft);
          }
        },
      });
    }

    actions.push({
      label: '← Назад к плоту',
      hint: 'закрыть ящик',
      run: () => interactWithRaft(raft),
    });

    openActionMenu('Бортовой ящик плота', 'Перевози припасы по реке и озеру', actions);
  }

  function interactWithRaft(raft) {
    const used = getCargoCount(raft);
    const tCount = raft.cargoTools.length;
    const onThis = activeRaft === raft;
    const actions = [];

    if (onThis) {
      actions.push({
        label: 'Сойти на берег',
        hint: 'пристать к суше',
        accent: true,
        run: () => tryDisembark(raft),
      });

      const rod = getBestTool ? getBestTool('rod') : null;
      const hasBait =
        (state.inventory['Дождевой червь'] || 0) > 0 ||
        (state.inventory['Личинка'] || 0) > 0 ||
        (state.inventory['Испорченная рыба'] || 0) > 0;
      if (rod && hasBait && startFishing) {
        actions.push({
          label: 'Закинуть удочку с плота',
          hint: 'рыбалка на глубине',
          accent: true,
          staminaCost: 7,
          run: () => startFishing(rod),
        });
      }
    } else {
      actions.push({
        label: 'Встать на плот и отплыть',
        hint: 'плавание и рыбалка',
        accent: true,
        run: () => boardRaft(raft),
      });
    }

    actions.push({
      label: 'Положить груз в ящик',
      hint: `мест: ${CARGO_MAX_ITEMS - used}`,
      run: () => openCargoDeposit(raft),
    });

    if (used > 0 || tCount > 0) {
      actions.push({
        label: 'Забрать груз из ящика',
        hint: `вещей: ${used}, орудий: ${tCount}`,
        accent: true,
        run: () => openCargoWithdraw(raft),
      });
    }

    if (!onThis) {
      actions.push({
        label: 'Разобрать плот',
        hint: used + tCount > 0 ? 'сначала разгрузи ящик' : '+Дрова ×4, Верёвка ×2',
        staminaCost: 8,
        run: () => {
          if (used > 0 || tCount > 0) return showToast('Сначала забери всё из бортового ящика');
          removeRaft(raft);
          addItem('Дрова', 4);
          addItem('Верёвка', 2);
          playerAnim.play('gather');
          showToast('Плот разобран (+Дрова ×4, Верёвка ×2)');
        },
      });
    }

    const sub = onThis
      ? `На воде · Ящик: ${used}/${CARGO_MAX_ITEMS}, орудий: ${tCount}/${CARGO_MAX_TOOLS}`
      : `У берега · Ящик: ${used}/${CARGO_MAX_ITEMS}, орудий: ${tCount}/${CARGO_MAX_TOOLS}`;

    openActionMenu(raft.name, sub, actions);
  }

  let rowVisualBlend = 0;

  // === ДВИЖЕНИЕ ПЛОТА И ПОКАЧИВАНИЕ НА ВОЛНАХ ===
  function update(dt, now, move = null) {
    syncHudBar();
    updateWaterEffects(dt);
    if (edgeWarnCd > 0) edgeWarnCd -= dt;

    const t = now * 0.001;
    let isRowing = false;
    let rowIntensity = 0;

    if (activeRaft && move) {
      const r = activeRaft;
      const mag = Math.hypot(move.moveX, move.moveZ);
      if (mag > 0.05 && !state.fishing) {
        isRowing = true;
        const sprintingOnRaft = move.sprinting && state.stats.stamina > 8;
        const speed = sprintingOnRaft ? 5.6 : 3.6;
        rowIntensity = sprintingOnRaft ? 1.15 : THREE.MathUtils.clamp(mag, 0.45, 1.0);
        const step = speed * dt;
        const rawNx = r.x + move.moveX * step;
        const rawNz = r.z + move.moveZ * step;

        const cx = clampStepAxis(r.x, rawNx);
        const cz = clampStepAxis(r.z, rawNz);
        const nx = cx.val;
        const nz = cz.val;
        const blockedByEdge = cx.blocked || cz.blocked;

        const prevX = r.x;
        const prevZ = r.z;
        let moved = false;
        if (isWaterPoint(nx, nz, 0.03)) {
          r.x = nx;
          r.z = nz;
          moved = Math.hypot(r.x - prevX, r.z - prevZ) > 1e-4;
        } else if (Math.abs(nx - prevX) > 1e-4 && isWaterPoint(nx, r.z, 0.03)) {
          r.x = nx;
          moved = true;
        } else if (Math.abs(nz - prevZ) > 1e-4 && isWaterPoint(r.x, nz, 0.03)) {
          r.z = nz;
          moved = true;
        }

        if (blockedByEdge && edgeWarnCd <= 0) {
          edgeWarnCd = 5.0;
          showToast('Дальше сильное течение — поверни обратно к центру');
        }

        const targetAng = Math.atan2(move.moveX, move.moveZ);
        const twoPi = Math.PI * 2;
        const diff = ((((targetAng - r.rotY + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
        r.rotY += THREE.MathUtils.clamp(diff, -dt * 4.5, dt * 4.5);

        const rowRate = (sprintingOnRaft ? 7.6 : 5.0) * (0.7 + 0.3 * Math.min(1, mag));
        rowPhase += dt * rowRate;

        if (moved) {
          const drain = sprintingOnRaft ? 1.6 : 0.75;
          state.stats.stamina = clamp(state.stats.stamina - dt * drain);
          gainSkill('fitness', dt * 0.03);

          // Мягкий расходящийся след пены (кильватер) за кормой
          wakeTimer -= dt;
          if (wakeTimer <= 0) {
            wakeTimer = sprintingOnRaft ? 0.085 : 0.13;
            spawnWakePair(r, sprintingOnRaft ? 1.25 : 0.9);
          }

          // Мягкие капли брызг ровно в момент погружения лопасти весла справа от борта
          const curSin = Math.sin(rowPhase);
          if (prevRowSin <= 0.15 && curSin > 0.15) {
            const fwdX = Math.sin(r.rotY);
            const fwdZ = Math.cos(r.rotY);
            const rightX = -fwdZ;
            const rightZ = fwdX;
            const oarX = r.x + rightX * 0.96 + fwdX * 0.32;
            const oarZ = r.z + rightZ * 0.96 + fwdZ * 0.32;
            spawnPaddleSpray(oarX, oarZ, r, sprintingOnRaft ? 10 : 7);
          }
          prevRowSin = curSin;
        }
      } else {
        state.stats.stamina = clamp(state.stats.stamina + dt * 3.0);
        prevRowSin = Math.sin(rowPhase);
      }

      rowVisualBlend += ((isRowing ? 1 : 0) - rowVisualBlend) * Math.min(1, dt * 7);

      const bob = Math.sin(t * 2.1 + r.bobSeed) * 0.04;
      const roll = Math.sin(t * 1.6 + r.bobSeed) * 0.035;
      const pitch = Math.cos(t * 1.4 + r.bobSeed) * 0.025;
      // Очень мягкое, безопасное покачивание самого персонажа (±3–4°) без перегиба костей
      const rowTiltX = Math.sin(rowPhase) * 0.048 * rowVisualBlend;
      const rowYaw = Math.cos(rowPhase) * 0.055 * rowVisualBlend;

      state.x = r.x;
      state.z = r.z;
      state.rotY = r.rotY;
      playerMesh.position.set(r.x, WATER_LEVEL + 0.18 + bob, r.z);
      playerMesh.rotation.set(pitch * 0.4 + rowTiltX, r.rotY + rowYaw, roll * 0.45);

      motionState.sailing = true;
      motionState.rowing = isRowing;
      motionState.rowPhase = rowPhase;
      motionState.rowIntensity = rowIntensity;
      motionState.roll = roll;
      motionState.pitch = pitch;
      motionState.fishing = !!state.fishing;

      // Фоллбэк-анимация для процедурного меша (если survivor.glb не загружен)
      const ud = playerMesh.userData;
      if (ud && ud.legL && ud.legR) {
        ud.legL.rotation.x *= 0.8;
        ud.legR.rotation.x *= 0.8;
        if (ud.armR && !state.fishing) {
          ud.armR.rotation.x = isRowing ? -0.35 + Math.sin(rowPhase) * 0.28 : ud.armR.rotation.x * 0.85;
        }
      }
    } else {
      rowVisualBlend += (0 - rowVisualBlend) * Math.min(1, dt * 8);
      motionState.sailing = false;
      motionState.rowing = false;
      motionState.rowIntensity = 0;
      motionState.roll = 0;
      motionState.pitch = 0;
      motionState.fishing = !!state.fishing;
    }

    // Покачивание плотов на волнах и плавный цикл гребка активного весла в воде
    for (let i = 0; i < rafts.length; i++) {
      const r = rafts[i];
      const bob = Math.sin(t * 2.1 + r.bobSeed) * 0.04;
      r.mesh.position.set(r.x, WATER_LEVEL + bob, r.z);
      r.mesh.rotation.y = r.rotY;
      r.mesh.rotation.z = Math.sin(t * 1.6 + r.bobSeed) * 0.035;
      r.mesh.rotation.x = Math.cos(t * 1.4 + r.bobSeed) * 0.025;

      const paddle = r.mesh.userData.paddle;
      const oarPivot = r.mesh.userData.oarPivot;
      const playerOnRaftWithOar = r === activeRaft && !state.fishing;

      if (paddle) {
        paddle.visible = !playerOnRaftWithOar;
      }
      if (oarPivot) {
        oarPivot.visible = playerOnRaftWithOar;
        if (playerOnRaftWithOar) {
          // Эллиптический цикл гребка:
          // cos(phase) > 0: лопасть впереди (+Z) → опускается в воду → протяжка назад (-Z) → подъём и возврат вперёд
          const s = Math.sin(rowPhase);
          const c = Math.cos(rowPhase);
          const sweepX = -c * 0.42 * rowVisualBlend;
          const dipY = -s * 0.14 * rowVisualBlend + (1 - rowVisualBlend) * 0.08;
          const outwardZ = -0.52 - s * 0.07 * rowVisualBlend;
          oarPivot.position.set(-0.34, 1.04 + dipY, 0.28 + c * 0.08 * rowVisualBlend);
          oarPivot.rotation.set(sweepX, 0, outwardZ);
        }
      }
    }
  }

  function clear() {
    activeRaft = null;
    for (const r of [...rafts]) removeRaft(r);
    syncHudBar();
  }

  function serialize() {
    return {
      activeIndex: activeRaft ? rafts.indexOf(activeRaft) : -1,
      list: rafts.map((r) => ({
        x: r.x,
        z: r.z,
        rotY: r.rotY,
        cargoItems: { ...(r.cargoItems || {}) },
        cargoTools: (r.cargoTools || []).map((t) => ({ ...t })),
      })),
    };
  }

  function restore(payload) {
    clear();
    if (!payload) return;
    const list = Array.isArray(payload) ? payload : payload.list || [];
    for (const item of list) {
      const safe = rescueWaterPoint(item.x, item.z);
      createRaft(safe.x, safe.z, item.rotY || 0, item);
    }
    const idx = !Array.isArray(payload) ? payload.activeIndex : -1;
    if (idx >= 0 && rafts[idx]) {
      activeRaft = rafts[idx];
      state.x = activeRaft.x;
      state.z = activeRaft.z;
      state.rotY = activeRaft.rotY;
      playerMesh.position.set(activeRaft.x, WATER_LEVEL + 0.18, activeRaft.z);
      playerMesh.rotation.set(0, activeRaft.rotY, 0);
    }
    syncHudBar();
  }

  return {
    rafts,
    isSailing: () => activeRaft !== null,
    getActiveRaft: () => activeRaft,
    getMotionState: () => motionState,
    getPlacementSpot,
    validateSpot,
    createRaft,
    interactWithRaft,
    tryDisembark,
    forceExit,
    update,
    clear,
    serialize,
    restore,
  };
}