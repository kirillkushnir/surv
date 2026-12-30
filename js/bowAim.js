import * as THREE from 'three';

/**
 * Система прицеливания из лука от 1-го лица (в стиле Skyrim) с удобным управлением на телефоне и ПК:
 * - Удержание кнопки «Выстрел» плавно переводит камеру в 1-е лицо, сужает FOV и натягивает тетиву.
 * - Движение этого же пальца (или второго пальца по экрану) плавно наводит прицел.
 * - Отпускание выпускает стрелу строго по центральному лучу камеры с силой пропорционально натяжению.
 * - Свайп на кнопку «Отмена» или слабое нажатие (< 15%) отменяют выстрел без траты стрелы.
 */

const DRAW_DURATION = 0.95; // время полного натяжения (сек)
const MIN_DRAW_TO_FIRE = 0.15;
const AIM_FOV = 46;
const RELEASE_HOLD = 0.35; // пауза в 1-м лице после выстрела, чтобы видеть полёт стрелы
const BLEND_SPEED = 4.6; // ~0.22–0.25 с вход/выход

// Единая физика полёта стрелы (используется и в превью-дуге, и в реальном полёте в main.js)
export const ARROW_GRAVITY = 12.0;
export const ARROW_ZERO_DIST = 28.0; // пристрелка на 28 м при 100% натяжении -> точно в точку прицела
const TRAJ_DOT_COUNT = 18;
const TRAJ_SIM_DT = 0.016;
const TRAJ_MAX_STEPS = 150; // ~2.4 с полёта

export function computeArrowSpeed(power, bowQuality = 100) {
  const p = THREE.MathUtils.clamp(power ?? 1, MIN_DRAW_TO_FIRE, 1.0);
  const qualMult = 1 + ((bowQuality ?? 100) - 100) * 0.0022;
  return (18.0 + p * 34.0) * qualMult; // при 100% натяжении и качестве 100 -> 52 м/с
}

export function computeArrowOrigin(playerPos, dir, out = new THREE.Vector3()) {
  const eyeY = playerPos.y + 1.62;
  return out.set(
    playerPos.x + dir.x * 0.45,
    eyeY + dir.y * 0.45 - 0.04,
    playerPos.z + dir.z * 0.45
  );
}

export function computeArrowVelocity(dir, power, bowQuality = 100, out = new THREE.Vector3()) {
  const speed = computeArrowSpeed(power, bowQuality);
  const speedFull = computeArrowSpeed(1.0, bowQuality);
  const tZero = Math.max(0.1, (ARROW_ZERO_DIST - 0.45) / speedFull);
  const zeroVy = (0.5 * ARROW_GRAVITY * tZero * tZero + 0.04) / tZero;
  const zeroAngle = Math.asin(Math.min(0.24, zeroVy / speedFull));

  const horizLen = Math.hypot(dir.x, dir.z);
  const basePitch = Math.atan2(dir.y, horizLen);
  const pitched = Math.min(Math.PI * 0.47, basePitch + zeroAngle);
  const cosP = Math.cos(pitched);
  const sinP = Math.sin(pitched);

  if (horizLen > 1e-5) {
    const invH = 1 / horizLen;
    return out.set(dir.x * invH * cosP * speed, sinP * speed, dir.z * invH * cosP * speed);
  }
  return out.set(0, sinP * speed, 0);
}

let cachedTrajDotTex = null;
function createTrajDotTexture(size = 64) {
  if (cachedTrajDotTex) return cachedTrajDotTex;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const h = size * 0.5;
  const g = ctx.createRadialGradient(h, h, 1, h, h, h);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.45, 'rgba(255, 248, 224, 0.85)');
  g.addColorStop(1.0, 'rgba(255, 240, 200, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedTrajDotTex = tex;
  return tex;
}

function injectBowAimStyles() {
  if (typeof document === 'undefined' || document.getElementById('wild-bow-aim-styles')) return;
  const st = document.createElement('style');
  st.id = 'wild-bow-aim-styles';
  st.textContent = `
    .bow-reticle {
      position: fixed;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      width: 96px;
      height: 44px;
      pointer-events: none;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transition: opacity 0.14s ease;
    }
    .bow-reticle.active { opacity: 1; }
    .bow-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: rgba(250, 246, 232, 0.95);
      box-shadow: 0 0 4px rgba(0, 0, 0, 0.85);
      transition: transform 0.12s ease, background-color 0.12s ease, box-shadow 0.12s ease;
    }
    .bow-bracket {
      position: absolute;
      top: 50%;
      width: 11px;
      height: 16px;
      margin-top: -8px;
      border-top: 1.8px solid rgba(250, 246, 232, 0.9);
      border-bottom: 1.8px solid rgba(250, 246, 232, 0.9);
      filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.85));
      transition: border-color 0.12s ease;
    }
    .bow-bracket.left {
      left: 50%;
      border-left: 1.8px solid rgba(250, 246, 232, 0.9);
      border-radius: 3px 0 0 3px;
    }
    .bow-bracket.right {
      left: 50%;
      border-right: 1.8px solid rgba(250, 246, 232, 0.9);
      border-radius: 0 3px 3px 0;
    }
    .bow-reticle.full .bow-dot {
      transform: scale(1.45);
      background: #ffe08a;
      box-shadow: 0 0 10px rgba(255, 218, 110, 0.95);
    }
    .bow-reticle.full .bow-bracket {
      border-color: #ffe08a;
    }
    .bow-reticle.poison.full .bow-dot {
      background: #7cf28a;
      box-shadow: 0 0 10px rgba(104, 232, 120, 0.95);
    }
    .bow-reticle.poison.full .bow-bracket {
      border-color: #7cf28a;
    }
    .bow-reticle.on-target .bow-dot {
      background: #ff7e52;
      box-shadow: 0 0 10px rgba(255, 118, 72, 0.95);
    }
    .bow-draw-hint {
      position: absolute;
      top: 34px;
      left: 50%;
      transform: translateX(-50%);
      font: 600 11px/1 system-ui, -apple-system, sans-serif;
      color: rgba(246, 242, 228, 0.92);
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.92);
      white-space: nowrap;
      letter-spacing: 0.02em;
    }

    .bow-cancel-btn {
      position: fixed;
      left: 50%;
      bottom: calc(var(--safe-bottom, 0px) + 190px);
      transform: translateX(-50%);
      padding: 8px 18px;
      border-radius: 999px;
      border: 1px solid rgba(255, 164, 142, 0.55);
      background: rgba(34, 20, 18, 0.86);
      color: #ffded6;
      font: 600 12px/1.1 system-ui, -apple-system, sans-serif;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      z-index: 24;
      cursor: pointer;
      user-select: none;
      touch-action: none;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
      transition: transform 0.1s ease, background-color 0.12s ease;
    }
    .bow-cancel-btn.hidden { display: none !important; }
    .bow-cancel-btn.hot {
      background: rgba(188, 56, 44, 0.95);
      border-color: #ffb8a8;
      color: #fff;
      transform: translateX(-50%) scale(1.08);
    }
    @media (orientation: landscape) {
      .bow-cancel-btn {
        bottom: calc(var(--safe-bottom, 0px) + 22px);
      }
    }
    .shoot-btn.aiming {
      background: rgba(196, 148, 54, 0.95) !important;
      border-color: #ffe29a !important;
      color: #1a160c !important;
      box-shadow: 0 0 16px rgba(242, 198, 92, 0.65);
    }
  `;
  document.head.appendChild(st);
}

function buildFirstPersonBow() {
  const root = new THREE.Group();
  root.name = 'first_person_bow';
  root.visible = false;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4b2e, roughness: 0.8 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3f2c1c, roughness: 0.88 });
  const stringMat = new THREE.LineBasicMaterial({ color: 0xdccaa4 });
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.82 });
  const flintMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.48, metalness: 0.15 });
  const venomMat = new THREE.MeshStandardMaterial({
    color: 0x1a5e28,
    emissive: 0x0b2a12,
    emissiveIntensity: 0.7,
    roughness: 0.16,
  });
  const fletchMat = new THREE.MeshStandardMaterial({ color: 0xebe5d5, roughness: 0.85, side: THREE.DoubleSide });

  // Рукоять лука
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.2, 7), gripMat);
  root.add(grip);

  // Верхнее и нижнее плечи (слегка сгибаются при натяжении)
  const upperPivot = new THREE.Group();
  upperPivot.position.set(0, 0.09, 0);
  const upperLimb = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.34, 6), woodMat);
  upperLimb.position.set(0, 0.16, 0.045);
  upperLimb.rotation.x = 0.28;
  upperPivot.add(upperLimb);
  root.add(upperPivot);

  const lowerPivot = new THREE.Group();
  lowerPivot.position.set(0, -0.09, 0);
  const lowerLimb = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.008, 0.34, 6), woodMat);
  lowerLimb.position.set(0, -0.16, 0.045);
  lowerLimb.rotation.x = -0.28;
  lowerPivot.add(lowerLimb);
  root.add(lowerPivot);

  // Динамическая тетива (3 вершины: верхний кончик -> пятка стрелы -> нижний кончик)
  const strPositions = new Float32Array([
    0, 0.41, 0.105,
    0, 0.0, 0.105,
    0, -0.41, 0.105,
  ]);
  const strGeo = new THREE.BufferGeometry();
  strGeo.setAttribute('position', new THREE.BufferAttribute(strPositions, 3));
  const bowString = new THREE.Line(strGeo, stringMat);
  bowString.frustumCulled = false;
  root.add(bowString);

  // Стрела на тетиве (направлена строго вперёд по -Z камеры)
  const arrowGroup = new THREE.Group();
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.56, 6), shaftMat);
  arrowShaft.rotation.x = Math.PI / 2;
  arrowShaft.position.set(0.016, 0.01, -0.17);
  arrowGroup.add(arrowShaft);

  const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.072, 4), flintMat);
  arrowHead.rotation.x = -Math.PI / 2;
  arrowHead.scale.set(1, 1, 0.4);
  arrowHead.position.set(0.016, 0.01, -0.475);
  arrowGroup.add(arrowHead);

  const arrowVenom = new THREE.Mesh(new THREE.ConeGeometry(0.010, 0.038, 4), venomMat);
  arrowVenom.rotation.x = -Math.PI / 2;
  arrowVenom.scale.set(1.05, 1, 0.46);
  arrowVenom.position.set(0.016, 0.01, -0.495);
  arrowVenom.visible = false;
  arrowGroup.add(arrowVenom);

  const fletchA = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.075), fletchMat);
  fletchA.rotation.x = Math.PI / 2;
  fletchA.position.set(0.016, 0.01, 0.06);
  arrowGroup.add(fletchA);
  const fletchB = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.075), fletchMat);
  fletchB.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  fletchB.position.set(0.016, 0.01, 0.06);
  arrowGroup.add(fletchB);

  root.add(arrowGroup);

  return {
    root,
    upperPivot,
    lowerPivot,
    strGeo,
    arrowGroup,
    arrowVenom,
  };
}

export function createBowAimSystem(ctx) {
  const {
    scene,
    camera,
    playerMesh,
    getHandBow,
    hasArrows,
    isPoisonArrowNext,
    getCameraYaw,
    setCameraYaw,
    getBaseFov,
    getHeightAt = null,
    probeTarget = null,
    isBlocked,
    onFire,
    showToast,
  } = ctx;

  injectBowAimStyles();

  // Чтобы 1st-person лук (привязанный к камере) рендерился Three.js, камера должна быть в сцене
  if (scene && camera && !camera.parent) {
    scene.add(camera);
  }

  const fpBow = buildFirstPersonBow();
  if (camera) camera.add(fpBow.root);

  // Превью-траектория (18 мягких затухающих точек + колечко в расчётной точке попадания)
  const trajPosArr = new Float32Array(TRAJ_DOT_COUNT * 3);
  const trajColArr = new Float32Array(TRAJ_DOT_COUNT * 3);
  const trajGeo = new THREE.BufferGeometry();
  trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPosArr, 3));
  trajGeo.setAttribute('color', new THREE.BufferAttribute(trajColArr, 3));
  const trajMat = new THREE.PointsMaterial({
    map: createTrajDotTexture(64),
    size: 0.24,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const trajPoints = new THREE.Points(trajGeo, trajMat);
  trajPoints.visible = false;
  trajPoints.frustumCulled = false;
  trajPoints.renderOrder = 6;
  if (scene) scene.add(trajPoints);

  const impactRingGeo = new THREE.RingGeometry(0.16, 0.27, 20);
  const impactRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe49c,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const impactRing = new THREE.Mesh(impactRingGeo, impactRingMat);
  impactRing.visible = false;
  impactRing.frustumCulled = false;
  impactRing.renderOrder = 7;
  if (scene) scene.add(impactRing);

  // Буфер для симуляции пути без аллокаций на кадр
  const simPathX = new Float32Array(TRAJ_MAX_STEPS + 1);
  const simPathY = new Float32Array(TRAJ_MAX_STEPS + 1);
  const simPathZ = new Float32Array(TRAJ_MAX_STEPS + 1);

  // HUD-прицел в стиле Skyrim + кнопка «Отмена»
  let reticleEl = null;
  let bracketL = null;
  let bracketR = null;
  let drawHintEl = null;
  let cancelBtnEl = null;

  if (typeof document !== 'undefined' && document.body) {
    reticleEl = document.createElement('div');
    reticleEl.className = 'bow-reticle';
    reticleEl.innerHTML = `
      <span class="bow-bracket left"></span>
      <span class="bow-dot"></span>
      <span class="bow-bracket right"></span>
      <span class="bow-draw-hint"></span>
    `;
    document.body.appendChild(reticleEl);
    bracketL = reticleEl.querySelector('.bow-bracket.left');
    bracketR = reticleEl.querySelector('.bow-bracket.right');
    drawHintEl = reticleEl.querySelector('.bow-draw-hint');

    cancelBtnEl = document.createElement('button');
    cancelBtnEl.type = 'button';
    cancelBtnEl.className = 'bow-cancel-btn hidden';
    cancelBtnEl.textContent = '✕ Отмена';
    cancelBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelAim(true);
    });
    document.body.appendChild(cancelBtnEl);
  }

  let mode = 'idle'; // 'idle' | 'drawing' | 'released'
  let blend = 0; // 0 = 3rd-person, 1 = 1st-person
  let draw = 0; // 0..1 натяжение тетивы
  let releaseTimer = 0;
  let recoil = 0;
  let fullDrawVibrated = false;
  let aimPitch = -0.04; // угол вертикального прицела (рад, + вверх, - вниз)
  let activePointerId = null;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let cancelHovered = false;
  let boundBtn = null;
  let lastImpactDist = 0;
  let lastImpactHitTarget = false;

  const tmpDir = new THREE.Vector3();
  const tmpOrigin = new THREE.Vector3();
  const tmpVel = new THREE.Vector3();
  const tmpUp = new THREE.Vector3(0, 1, 0);
  const tmpEye = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const tmpThirdPos = new THREE.Vector3();
  const tmpThirdLook = new THREE.Vector3();
  const colArcBase = new THREE.Color();

  function isPointOverCancel(clientX, clientY) {
    if (!cancelBtnEl || cancelBtnEl.classList.contains('hidden')) return false;
    const rect = cancelBtnEl.getBoundingClientRect();
    const pad = 12;
    return (
      clientX >= rect.left - pad &&
      clientX <= rect.right + pad &&
      clientY >= rect.top - pad &&
      clientY <= rect.bottom + pad
    );
  }

  function hideTrajectory() {
    trajPoints.visible = false;
    impactRing.visible = false;
    lastImpactDist = 0;
    lastImpactHitTarget = false;
  }

  function syncBodyAimingState(active) {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('is-bow-aiming', !!active);
    }
  }

  function startAim(pointerId, clientX, clientY) {
    if (isBlocked && isBlocked()) return false;
    const bow = getHandBow();
    if (!bow) return false;
    if (!hasArrows()) {
      showToast('Нет стрел — скрафти стрелы в меню «Крафт»');
      return false;
    }

    mode = 'drawing';
    draw = 0;
    releaseTimer = 0;
    recoil = 0;
    fullDrawVibrated = false;
    cancelHovered = false;
    aimPitch = THREE.MathUtils.clamp(aimPitch, -0.35, 0.35);
    if (blend < 0.05) aimPitch = -0.04;
    activePointerId = pointerId;
    lastPtrX = clientX;
    lastPtrY = clientY;

    fpBow.arrowGroup.visible = true;
    fpBow.arrowVenom.visible = !!(isPoisonArrowNext && isPoisonArrowNext());

    syncBodyAimingState(true);
    if (boundBtn) boundBtn.classList.add('aiming');
    if (cancelBtnEl) {
      cancelBtnEl.classList.remove('hidden', 'hot');
    }
    return true;
  }

  function cancelAim(silent = false) {
    if (mode === 'idle') {
      syncBodyAimingState(false);
      return;
    }
    mode = 'idle';
    draw = 0;
    releaseTimer = 0;
    activePointerId = null;
    cancelHovered = false;
    hideTrajectory();
    syncBodyAimingState(false);
    if (boundBtn) boundBtn.classList.remove('aiming');
    if (cancelBtnEl) {
      cancelBtnEl.classList.add('hidden');
      cancelBtnEl.classList.remove('hot');
    }
    if (!silent) showToast('Выстрел отменён');
  }

  function releaseAim(clientX, clientY) {
    if (mode !== 'drawing') return;
    activePointerId = null;
    hideTrajectory();
    syncBodyAimingState(false);
    if (boundBtn) boundBtn.classList.remove('aiming');
    if (cancelBtnEl) {
      cancelBtnEl.classList.add('hidden');
      cancelBtnEl.classList.remove('hot');
    }

    if (cancelHovered || (Number.isFinite(clientX) && isPointOverCancel(clientX, clientY))) {
      cancelHovered = false;
      mode = 'idle';
      draw = 0;
      showToast('Выстрел отменён');
      return;
    }

    if (draw < MIN_DRAW_TO_FIRE) {
      mode = 'idle';
      draw = 0;
      showToast('Удерживай кнопку выстрела, чтобы натянуть тетиву');
      return;
    }

    const bow = getHandBow();
    if (!bow || !hasArrows()) {
      mode = 'idle';
      draw = 0;
      return;
    }

    // Выпускаем стрелу строго по той же формуле, что и превью-дуга
    const yaw = getCameraYaw();
    const cosP = Math.cos(aimPitch);
    tmpDir.set(-Math.sin(yaw) * cosP, Math.sin(aimPitch), -Math.cos(yaw) * cosP).normalize();
    const origin = computeArrowOrigin(playerMesh.position, tmpDir, new THREE.Vector3());
    const power = THREE.MathUtils.clamp(draw, MIN_DRAW_TO_FIRE, 1.0);
    const velocity = computeArrowVelocity(tmpDir, power, bow.quality, new THREE.Vector3());

    fpBow.arrowGroup.visible = false;
    recoil = 1.0;
    mode = 'released';
    releaseTimer = RELEASE_HOLD;
    draw = 0;

    if (typeof onFire === 'function') {
      onFire({ bow, power, origin, dir: tmpDir.clone(), velocity });
    }
  }

  function applyAimDelta(dx, dy) {
    setCameraYaw(getCameraYaw() - dx * 0.0052);
    aimPitch = THREE.MathUtils.clamp(aimPitch - dy * 0.0046, -0.62, 0.72);
  }

  function bindShootButton(btn) {
    if (!btn) return;
    boundBtn = btn;
    btn.style.touchAction = 'none';
    btn.style.userSelect = 'none';

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (startAim(e.pointerId, e.clientX, e.clientY)) {
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    });

    btn.addEventListener('pointermove', (e) => {
      if (mode !== 'drawing' || e.pointerId !== activePointerId) return;
      e.preventDefault();
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      applyAimDelta(dx, dy);

      cancelHovered = isPointOverCancel(e.clientX, e.clientY);
      if (cancelBtnEl) cancelBtnEl.classList.toggle('hot', cancelHovered);
    });

    const onEnd = (e) => {
      if (mode !== 'drawing' || e.pointerId !== activePointerId) return;
      e.preventDefault();
      releaseAim(e.clientX, e.clientY);
    };
    btn.addEventListener('pointerup', onEnd);
    btn.addEventListener('pointercancel', () => cancelAim(true));
  }

  function handleExtraTouchDelta(dx, dy) {
    if (mode !== 'drawing') return false;
    applyAimDelta(dx, dy);
    return true;
  }

  function updateTrajectoryPreview(bow) {
    if (mode !== 'drawing' || blend < 0.25 || !playerMesh || !bow) {
      hideTrajectory();
      return;
    }

    const yaw = getCameraYaw();
    const cosP = Math.cos(aimPitch);
    tmpDir.set(-Math.sin(yaw) * cosP, Math.sin(aimPitch), -Math.cos(yaw) * cosP).normalize();
    computeArrowOrigin(playerMesh.position, tmpDir, tmpOrigin);

    const effPower = Math.max(MIN_DRAW_TO_FIRE, draw);
    computeArrowVelocity(tmpDir, effPower, bow.quality, tmpVel);

    let px = tmpOrigin.x;
    let py = tmpOrigin.y;
    let pz = tmpOrigin.z;
    let vx = tmpVel.x;
    let vy = tmpVel.y;
    let vz = tmpVel.z;

    simPathX[0] = px;
    simPathY[0] = py;
    simPathZ[0] = pz;

    let stepCount = 0;
    let hitTarget = false;
    let hitGround = false;

    for (let s = 1; s <= TRAJ_MAX_STEPS; s++) {
      vy -= ARROW_GRAVITY * TRAJ_SIM_DT;
      px += vx * TRAJ_SIM_DT;
      py += vy * TRAJ_SIM_DT;
      pz += vz * TRAJ_SIM_DT;

      simPathX[s] = px;
      simPathY[s] = py;
      simPathZ[s] = pz;
      stepCount = s;

      if (probeTarget && probeTarget(px, py, pz)) {
        hitTarget = true;
        break;
      }
      if (getHeightAt) {
        const gy = getHeightAt(px, pz);
        if (py <= gy + 0.08) {
          simPathY[s] = gy + 0.09;
          hitGround = true;
          break;
        }
      }
    }

    const endX = simPathX[stepCount];
    const endY = simPathY[stepCount];
    const endZ = simPathZ[stepCount];
    lastImpactDist = Math.hypot(endX - tmpOrigin.x, endZ - tmpOrigin.z);
    lastImpactHitTarget = hitTarget;

    const isPoison = !!(isPoisonArrowNext && isPoisonArrowNext());
    if (hitTarget) colArcBase.setHex(0xff8e5c);
    else if (isPoison) colArcBase.setHex(0x88f098);
    else colArcBase.setHex(0xffe8b0);

    // Пропускаем первые ~1.8 м прямо перед лицом, чтобы точки начинались аккуратно впереди
    const startIdx = Math.min(stepCount, Math.max(2, Math.round(stepCount * 0.08)));
    const span = Math.max(1, stepCount - startIdx);

    for (let i = 0; i < TRAJ_DOT_COUNT; i++) {
      const frac = i / (TRAJ_DOT_COUNT - 1);
      const exactIdx = startIdx + frac * span;
      const i0 = Math.min(stepCount, Math.floor(exactIdx));
      const i1 = Math.min(stepCount, i0 + 1);
      const t = exactIdx - i0;

      trajPosArr[i * 3] = simPathX[i0] + (simPathX[i1] - simPathX[i0]) * t;
      trajPosArr[i * 3 + 1] = simPathY[i0] + (simPathY[i1] - simPathY[i0]) * t;
      trajPosArr[i * 3 + 2] = simPathZ[i0] + (simPathZ[i1] - simPathZ[i0]) * t;

      // Плавное появление вблизи и мягкое затухание вдоль дуги (с акцентом у конца)
      const fadeIn = Math.min(1, i / 2.2);
      const fadeAlong = 1.0 - frac * 0.58;
      const bright = fadeIn * fadeAlong * (0.45 + draw * 0.55);
      trajColArr[i * 3] = colArcBase.r * bright;
      trajColArr[i * 3 + 1] = colArcBase.g * bright;
      trajColArr[i * 3 + 2] = colArcBase.b * bright;
    }
    trajGeo.attributes.position.needsUpdate = true;
    trajGeo.attributes.color.needsUpdate = true;
    trajPoints.visible = stepCount >= 2;

    if (hitTarget || hitGround) {
      impactRing.visible = true;
      impactRing.position.set(endX, endY + (hitGround ? 0.04 : 0), endZ);
      if (hitTarget && camera) {
        impactRing.quaternion.copy(camera.quaternion);
        impactRing.scale.setScalar(1.25);
        impactRingMat.color.setHex(0xff7448);
        impactRingMat.opacity = 0.92;
      } else {
        impactRing.rotation.set(-Math.PI / 2, 0, 0);
        impactRing.scale.setScalar(THREE.MathUtils.clamp(0.85 + lastImpactDist * 0.014, 0.85, 1.55));
        impactRingMat.color.setHex(isPoison ? 0x7ef28d : 0xffe296);
        impactRingMat.opacity = 0.72;
      }
    } else {
      impactRing.visible = false;
    }
  }

  function updateReticle() {
    if (!reticleEl) return;
    const show = mode === 'drawing' || (mode === 'released' && blend > 0.45);
    reticleEl.classList.toggle('active', show);
    if (!show) return;

    const isPoison = !!(isPoisonArrowNext && isPoisonArrowNext());
    const full = mode === 'drawing' && draw >= 0.99;
    reticleEl.classList.toggle('full', full);
    reticleEl.classList.toggle('poison', isPoison);
    reticleEl.classList.toggle('on-target', mode === 'drawing' && lastImpactHitTarget);

    // Боковые скобки плавно сходятся к центральной точке по мере натяжения (28px -> 7px)
    const gap = Math.round(28 - draw * 21);
    if (bracketL) bracketL.style.transform = `translateX(${-gap - 11}px)`;
    if (bracketR) bracketR.style.transform = `translateX(${gap}px)`;
    if (drawHintEl) {
      if (mode === 'drawing') {
        if (cancelHovered) {
          drawHintEl.textContent = 'Отпусти для отмены';
        } else {
          const pct = Math.round(draw * 100);
          const distText = lastImpactDist >= 2 ? ` · ${Math.round(lastImpactDist)} м` : '';
          const hitMark = lastImpactHitTarget ? ' 🎯' : '';
          drawHintEl.textContent = `${pct}%${distText}${hitMark}`;
        }
      } else {
        drawHintEl.textContent = '';
      }
    }
  }

  function updateFirstPersonBowVisual(dt, now) {
    const showBow = blend > 0.35;
    fpBow.root.visible = showBow;
    if (!showBow) return;

    const t = now * 0.001;
    const swayX = Math.sin(t * 1.9) * (0.003 + draw * 0.0025);
    const swayY = Math.cos(t * 2.5) * (0.0025 + draw * 0.002);
    recoil = Math.max(0, recoil - dt * 5.2);

    // Плавный выезд лука справа снизу и лёгкий подъём при натяжении
    const lift = THREE.MathUtils.smoothstep(blend, 0.35, 1.0);
    fpBow.root.position.set(
      0.19 - draw * 0.045 + swayX,
      -0.19 + lift * 0.055 + draw * 0.02 + swayY - recoil * 0.02,
      -0.44 - (1 - lift) * 0.12 + recoil * 0.045
    );
    fpBow.root.rotation.set(
      0.04 + recoil * 0.14,
      -0.06 + draw * 0.04,
      0.22 - draw * 0.08
    );

    // Гибкий изгиб плеч и оттягивание тетивы со стрелой
    const pull = draw * 0.23;
    fpBow.upperPivot.rotation.x = draw * 0.18;
    fpBow.lowerPivot.rotation.x = -draw * 0.18;

    const strPos = fpBow.strGeo.attributes.position;
    const tipZ = 0.105 + draw * 0.04;
    const tipY = 0.41 - draw * 0.025;
    strPos.setXYZ(0, 0, tipY, tipZ);
    strPos.setXYZ(1, 0, 0, 0.105 + pull);
    strPos.setXYZ(2, 0, -tipY, tipZ);
    strPos.needsUpdate = true;

    fpBow.arrowGroup.position.set(0, 0, pull);
  }

  function update(dt, now, { thirdPos, thirdLook }) {
    const bow = getHandBow();
    // Прерываем прицеливание, если игрока переключили в сон/рыбалку/убрали лук
    if (mode === 'drawing' && ((isBlocked && isBlocked()) || !bow || !hasArrows())) {
      cancelAim(true);
    }

    if (mode === 'drawing') {
      draw = Math.min(1, draw + dt / DRAW_DURATION);
      if (draw >= 0.99 && !fullDrawVibrated) {
        fullDrawVibrated = true;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(15);
          } catch {
            // ignore
          }
        }
      }
    } else if (mode === 'released') {
      releaseTimer -= dt;
      if (releaseTimer <= 0) {
        mode = 'idle';
      }
    }

    const targetBlend = mode === 'idle' ? 0 : 1;
    blend += (targetBlend - blend) * Math.min(1, dt * BLEND_SPEED);
    if (targetBlend === 0 && blend < 0.004) blend = 0;

    // Скрываем меш самого игрока и рюкзак в 1-м лице, чтобы ничто не перекрывало обзор
    const hidePlayer = blend > 0.35;
    if (playerMesh) playerMesh.visible = !hidePlayer;

    // Плавное сужение FOV: базовый -> 46°
    const baseFov = getBaseFov();
    const targetFov = THREE.MathUtils.lerp(baseFov, AIM_FOV, blend * (0.72 + draw * 0.28));
    if (camera && Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    updateTrajectoryPreview(bow);
    updateReticle();
    updateFirstPersonBowVisual(dt, now);

    if (blend <= 0.001) return false;

    // Интерполируем камеру между 3-м лицом и точкой глаз персонажа (1-е лицо)
    const yaw = getCameraYaw();
    const cosP = Math.cos(aimPitch);
    tmpDir.set(-Math.sin(yaw) * cosP, Math.sin(aimPitch), -Math.cos(yaw) * cosP).normalize();
    tmpEye.set(playerMesh.position.x, playerMesh.position.y + 1.62, playerMesh.position.z);
    tmpLook.copy(tmpEye).addScaledVector(tmpDir, 24);

    if (thirdPos && thirdLook) {
      tmpThirdPos.copy(thirdPos);
      tmpThirdLook.copy(thirdLook);
      const t = blend * blend * (3 - 2 * blend); // smoothstep
      camera.position.lerpVectors(tmpThirdPos, tmpEye, t);
      tmpThirdLook.lerp(tmpLook, t);
      camera.up.copy(tmpUp);
      camera.lookAt(tmpThirdLook);
    } else {
      camera.position.copy(tmpEye);
      camera.up.copy(tmpUp);
      camera.lookAt(tmpLook);
    }
    return true;
  }

  return {
    bindShootButton,
    handleExtraTouchDelta,
    startAim,
    releaseAim,
    cancelAim,
    update,
    isDrawing: () => mode === 'drawing',
    isActive: () => mode !== 'idle' || blend > 0.005,
    getDraw: () => draw,
    getAimPitch: () => aimPitch,
    getLastImpactDist: () => lastImpactDist,
    isImpactOnTarget: () => lastImpactHitTarget,
  };
}
