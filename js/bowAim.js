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
    .bow-draw-hint {
      position: absolute;
      top: 34px;
      left: 50%;
      transform: translateX(-50%);
      font: 600 11px/1 system-ui, -apple-system, sans-serif;
      color: rgba(246, 242, 228, 0.88);
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
      white-space: nowrap;
      letter-spacing: 0.02em;
    }

    .bow-cancel-btn {
      position: fixed;
      left: 50%;
      bottom: calc(env(safe-area-inset-bottom, 14px) + 190px);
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
        bottom: calc(env(safe-area-inset-bottom, 10px) + 22px);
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

  const tmpDir = new THREE.Vector3();
  const tmpUp = new THREE.Vector3(0, 1, 0);
  const tmpEye = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  const tmpThirdPos = new THREE.Vector3();
  const tmpThirdLook = new THREE.Vector3();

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

    if (boundBtn) boundBtn.classList.add('aiming');
    if (cancelBtnEl) {
      cancelBtnEl.classList.remove('hidden', 'hot');
    }
    return true;
  }

  function cancelAim(silent = false) {
    if (mode === 'idle') return;
    mode = 'idle';
    draw = 0;
    releaseTimer = 0;
    activePointerId = null;
    cancelHovered = false;
    if (boundBtn) boundBtn.classList.remove('aiming');
    if (cancelBtnEl) cancelBtnEl.classList.add('hidden', 'hot');
    if (!silent) showToast('Выстрел отменён');
  }

  function releaseAim(clientX, clientY) {
    if (mode !== 'drawing') return;
    activePointerId = null;
    if (boundBtn) boundBtn.classList.remove('aiming');
    if (cancelBtnEl) cancelBtnEl.classList.add('hidden', 'hot');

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

    // Выпускаем стрелу строго по центральному лучу камеры
    const yaw = getCameraYaw();
    const cosP = Math.cos(aimPitch);
    tmpDir.set(-Math.sin(yaw) * cosP, Math.sin(aimPitch), -Math.cos(yaw) * cosP).normalize();
    const eyeY = playerMesh.position.y + 1.62;
    const origin = new THREE.Vector3(
      playerMesh.position.x + tmpDir.x * 0.45,
      eyeY + tmpDir.y * 0.45 - 0.04,
      playerMesh.position.z + tmpDir.z * 0.45
    );

    const power = THREE.MathUtils.clamp(draw, MIN_DRAW_TO_FIRE, 1.0);
    fpBow.arrowGroup.visible = false;
    recoil = 1.0;
    mode = 'released';
    releaseTimer = RELEASE_HOLD;
    draw = 0;

    if (typeof onFire === 'function') {
      onFire({ bow, power, origin, dir: tmpDir.clone() });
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

  function updateReticle() {
    if (!reticleEl) return;
    const show = mode === 'drawing' || (mode === 'released' && blend > 0.45);
    reticleEl.classList.toggle('active', show);
    if (!show) return;

    const isPoison = !!(isPoisonArrowNext && isPoisonArrowNext());
    const full = mode === 'drawing' && draw >= 0.99;
    reticleEl.classList.toggle('full', full);
    reticleEl.classList.toggle('poison', isPoison);

    // Боковые скобки плавно сходятся к центральной точке по мере натяжения (28px -> 7px)
    const gap = Math.round(28 - draw * 21);
    if (bracketL) bracketL.style.transform = `translateX(${-gap - 11}px)`;
    if (bracketR) bracketR.style.transform = `translateX(${gap}px)`;
    if (drawHintEl) {
      drawHintEl.textContent =
        mode === 'drawing'
          ? cancelHovered
            ? 'Отпусти для отмены'
            : `${Math.round(draw * 100)}%`
          : '';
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
    // Прерываем прицеливание, если игрока переключили в сон/рыбалку/убрали лук
    if (mode === 'drawing' && ((isBlocked && isBlocked()) || !getHandBow() || !hasArrows())) {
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
  };
}
